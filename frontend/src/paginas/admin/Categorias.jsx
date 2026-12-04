import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CirclePlus, Mail, Pencil, Plus, Save, Send, Tags, Trash2 } from 'lucide-react';
import { api, post, put } from '../../api.js';
import { useAvisos } from '../../avisos.jsx';
import { useSessao } from '../../sessao.jsx';
import { usarDados } from '../../usarDados.js';
import { PRIORIDADES } from '../../formatos.js';
import { Alerta, Botao, CabecalhoPagina, Campo, Carregando, ChipPrioridade, ErroCarga, Modal, Vazio, erroDoCampo } from '../../componentes/ui.jsx';

const nomeCompleto = (c) => (c ? `${c.departamentoNome} › ${c.nome}` : '—');

/* ------------------------------------------------------------------ */
/* Roteamento do e-mail da WTI (fluxo obrigatório)                     */
/* ------------------------------------------------------------------ */

function SeletorCategoria({ categorias, valor, onMudar, id, vazio = 'Selecione…' }) {
  const grupos = useMemo(() => {
    const mapa = new Map();
    for (const c of categorias.filter((x) => x.ativo)) {
      if (!mapa.has(c.departamentoNome)) mapa.set(c.departamentoNome, []);
      mapa.get(c.departamentoNome).push(c);
    }
    return [...mapa.entries()];
  }, [categorias]);
  return (
    <select id={id} value={valor} onChange={(e) => onMudar(e.target.value)}>
      <option value="">{vazio}</option>
      {grupos.map(([departamento, lista]) => (
        <optgroup key={departamento} label={departamento}>
          {lista.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function CartaoRoteamento({ categorias, onAlterado }) {
  const avisar = useAvisos();
  const { dados, erro, recarregar, definirDados } = usarDados((sinal) => api('/cadastros/roteamento-email', { sinal }), []);
  const [padrao, setPadrao] = useState('');
  const [novaTag, setNovaTag] = useState('[SMART]');
  const [categoriaTag, setCategoriaTag] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [erroTag, setErroTag] = useState('');

  useEffect(() => setPadrao(dados?.categoriaPadrao ? String(dados.categoriaPadrao.id) : ''), [dados?.categoriaPadrao]);

  const salvar = async (chave, corpo, mensagem) => {
    setOcupado(chave);
    try {
      const novo = await put('/cadastros/roteamento-email', corpo);
      definirDados(novo);
      onAlterado();
      avisar(mensagem);
      return true;
    } catch (falha) {
      avisar(falha.message, 'erro');
      return false;
    } finally {
      setOcupado('');
    }
  };

  const adicionarRegra = async (e) => {
    e.preventDefault();
    const tag = novaTag.trim();
    if (tag.length < 3) return setErroTag('Informe a tag, com pelo menos 3 caracteres. Ex.: [SMART]');
    if (!categoriaTag) return setErroTag('Escolha a categoria de destino.');
    setErroTag('');
    const ok = await salvar('tag', { tag, categoriaTagId: Number(categoriaTag) }, `Regra criada: e-mails com ${tag} no assunto vão para a categoria escolhida.`);
    if (ok) {
      setNovaTag('');
      setCategoriaTag('');
    }
  };

  if (erro) return <ErroCarga erro={erro} onTentar={recarregar} />;
  if (!dados) return <Carregando />;

  const tagMinuscula = novaTag.trim() && novaTag.trim() !== novaTag.trim().toUpperCase();

  return (
    <section className="cartao cartao-destaque" aria-labelledby="titulo-roteamento">
      <h2 id="titulo-roteamento">
        <Mail size={18} aria-hidden="true" /> Fluxo do e-mail para a WTI
      </h2>
      <p>
        Quem envia e-mail pelo Outlook para <strong>{dados.emailWti}</strong> continua abrindo o chamado na WTI exatamente como hoje. Uma cópia desse e-mail chega à
        caixa monitorada {dados.caixaMonitorada ? <strong>{dados.caixaMonitorada}</strong> : <em>(caixa ainda não configurada)</em>} e vira chamado aqui, na
        categoria definida pelas regras abaixo.
      </p>
      {!dados.leituraHabilitada && (
        <Alerta tipo="aviso" titulo="Leitura automática desligada neste ambiente">
          Os e-mails reais ainda não estão sendo lidos (INBOX_ENABLED=false). Para testar as regras, use <strong>Integrações › Simular e-mail</strong>.
        </Alerta>
      )}

      <ol className="regras">
        <li className="regra">
          <span className="regra-condicao">
            <span className="regra-rotulo">Para: só {dados.emailWti}</span>
            <span className="texto-suave">sem tag no assunto</span>
          </span>
          <ArrowRight size={18} aria-hidden="true" className="regra-seta" />
          <form
            className="regra-destino"
            onSubmit={(e) => {
              e.preventDefault();
              if (padrao) salvar('padrao', { categoriaPadraoId: Number(padrao) }, 'Categoria padrão dos e-mails atualizada.');
            }}
          >
            <label className="visualmente-oculto" htmlFor="categoria-padrao">
              Categoria padrão
            </label>
            <SeletorCategoria id="categoria-padrao" categorias={categorias} valor={padrao} onMudar={setPadrao} vazio="Escolha a categoria padrão" />
            <Botao type="submit" variante="secundario" tamanho="pequeno" icone={Save} carregando={ocupado === 'padrao'} disabled={!padrao || padrao === String(dados.categoriaPadrao?.id ?? '')}>
              Salvar
            </Botao>
          </form>
        </li>
        {dados.regrasPorTag.map((r) => (
          <li key={r.tag} className="regra">
            <span className="regra-condicao">
              <span className="regra-rotulo">
                Assunto com <code className="tag-assunto">{r.tag}</code>
              </span>
              <span className="texto-suave">exatamente assim, em qualquer posição do assunto</span>
            </span>
            <ArrowRight size={18} aria-hidden="true" className="regra-seta" />
            <span className="regra-destino">
              <strong>{nomeCompleto(r.categoria)}</strong>
              {!r.categoria.ativo && <span className="chip chip-neutro">inativa</span>}
              <Botao
                variante="fantasma"
                tamanho="pequeno"
                icone={Trash2}
                carregando={ocupado === `remover-${r.categoria.id}`}
                onClick={() => {
                  if (window.confirm(`Remover a regra ${r.tag}? E-mails com essa tag passarão a cair na categoria padrão.`)) {
                    salvar(`remover-${r.categoria.id}`, { removerTagDaCategoriaId: r.categoria.id }, `Regra ${r.tag} removida.`);
                  }
                }}
              >
                Remover
              </Botao>
            </span>
          </li>
        ))}
      </ol>

      <form className="nova-regra" onSubmit={adicionarRegra} noValidate>
        <h3>
          <Plus size={16} aria-hidden="true" /> Nova regra por tag no assunto
        </h3>
        <div className="nova-regra-campos">
          <Campo rotulo="Tag no assunto" dica="O texto exato que o usuário coloca no assunto do e-mail, como já é feito com [SMART] na WTI." erro={erroTag && !novaTag.trim() ? erroTag : undefined}>
            <input value={novaTag} onChange={(e) => setNovaTag(e.target.value)} maxLength={30} placeholder="[SMART]" spellCheck={false} />
          </Campo>
          <Campo rotulo="Vai para a categoria" erro={erroTag && novaTag.trim() ? erroTag : undefined}>
            <SeletorCategoria categorias={categorias} valor={categoriaTag} onMudar={setCategoriaTag} />
          </Campo>
          <Botao type="submit" icone={CirclePlus} carregando={ocupado === 'tag'}>
            Adicionar regra
          </Botao>
        </div>
        <p className="campo-ajuda">
          A tag diferencia maiúsculas de minúsculas, como na WTI: <code>[SMART]</code> segue a regra; <code>[smart]</code> ou <code>[Smart]</code> vão para a
          categoria padrão.
          {tagMinuscula && <strong> Atenção: a tag digitada tem letras minúsculas.</strong>}
        </p>
      </form>

      {dados.categoriasIntegradas.length > 0 && (
        <p className="texto-suave regra-rodape">
          <Send size={14} aria-hidden="true" /> Abertos pelo portal, os chamados destas categorias também são enviados à WTI (com a tag no assunto, quando houver):{' '}
          {dados.categoriasIntegradas.map(nomeCompleto).join('; ')}.
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Cadastro de categorias                                              */
/* ------------------------------------------------------------------ */

const VAZIA = {
  departamentoId: '',
  nome: '',
  descricao: '',
  prioridadePadrao: 'MEDIA',
  slaPrimeiraRespostaHoras: '',
  slaResolucaoHoras: '',
  integrarWti: false,
  tagAssuntoWti: '',
  padraoEmailWti: false,
  ativo: true,
};

function validarCategoria(f) {
  const campos = {};
  if (!f.departamentoId) campos.departamentoId = 'Selecione o departamento.';
  if (f.nome.trim().length < 2) campos.nome = 'Informe o nome da categoria.';
  const h1 = f.slaPrimeiraRespostaHoras === '' ? null : Number(f.slaPrimeiraRespostaHoras);
  const h2 = f.slaResolucaoHoras === '' ? null : Number(f.slaResolucaoHoras);
  if (h1 !== null && !(h1 > 0)) campos.slaPrimeiraRespostaHoras = 'Informe horas maiores que zero.';
  if (h2 !== null && !(h2 > 0)) campos.slaResolucaoHoras = 'Informe horas maiores que zero.';
  if (h1 && h2 && h2 < h1) campos.slaResolucaoHoras = 'Deve ser maior ou igual ao prazo de 1ª resposta.';
  if (f.tagAssuntoWti.trim() && f.tagAssuntoWti.trim().length < 3) campos.tagAssuntoWti = 'A tag deve ter pelo menos 3 caracteres.';
  return Object.keys(campos).length ? { message: 'Verifique os campos destacados.', campos } : null;
}

function FormCategoria({ categoria, departamentos, onFechar, onSalvo }) {
  const avisar = useAvisos();
  const nova = !categoria?.id;
  const [f, setF] = useState(VAZIA);
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!categoria) return;
    setErro(null);
    setF(
      nova
        ? { ...VAZIA, departamentoId: categoria.departamentoId ? String(categoria.departamentoId) : '' }
        : {
            departamentoId: String(categoria.departamentoId),
            nome: categoria.nome,
            descricao: categoria.descricao ?? '',
            prioridadePadrao: categoria.prioridadePadrao ?? 'MEDIA',
            slaPrimeiraRespostaHoras: categoria.slaPrimeiraRespostaHoras ?? '',
            slaResolucaoHoras: categoria.slaResolucaoHoras ?? '',
            integrarWti: categoria.integrarWti,
            tagAssuntoWti: categoria.tagAssuntoWti ?? '',
            padraoEmailWti: categoria.padraoEmailWti,
            ativo: categoria.ativo,
          },
    );
  }, [categoria, nova]);

  const alterar = (campo) => (e) => setF((x) => ({ ...x, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const salvar = async (e) => {
    e.preventDefault();
    const invalido = validarCategoria(f);
    if (invalido) return setErro(invalido);
    setSalvando(true);
    setErro(null);
    const corpo = {
      ...f,
      departamentoId: Number(f.departamentoId),
      nome: f.nome.trim(),
      descricao: f.descricao.trim() || null,
      tagAssuntoWti: f.tagAssuntoWti.trim() || null,
      slaPrimeiraRespostaHoras: f.slaPrimeiraRespostaHoras === '' ? null : Number(f.slaPrimeiraRespostaHoras),
      slaResolucaoHoras: f.slaResolucaoHoras === '' ? null : Number(f.slaResolucaoHoras),
    };
    try {
      if (nova) await post('/cadastros/categorias', corpo);
      else await put(`/cadastros/categorias/${categoria.id}`, corpo);
      avisar(nova ? 'Categoria criada.' : 'Categoria atualizada.');
      onSalvo();
    } catch (falha) {
      setErro(falha);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      aberto={Boolean(categoria)}
      titulo={nova ? 'Nova categoria' : `Editar categoria: ${categoria?.nome ?? ''}`}
      onFechar={onFechar}
      largura={680}
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar}>
            Cancelar
          </Botao>
          <Botao type="submit" form="form-categoria" icone={Save} carregando={salvando}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="form-categoria" className="formulario" onSubmit={salvar} noValidate>
        {erro && <Alerta tipo="erro">{erro.message}</Alerta>}
        <div className="grade-2">
          <Campo rotulo="Departamento" obrigatorio erro={erroDoCampo(erro, 'departamentoId')}>
            <select name="departamentoId" value={f.departamentoId} onChange={alterar('departamentoId')}>
              <option value="">Selecione…</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                  {d.ativo ? '' : ' (inativo)'}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Nome" obrigatorio erro={erroDoCampo(erro, 'nome')}>
            <input name="nome" value={f.nome} onChange={alterar('nome')} maxLength={100} placeholder="Ex.: Chamados Smart" />
          </Campo>
        </div>
        <Campo rotulo="Descrição" ajuda="Aparece como dica para quem abre o chamado. Diga quando usar esta categoria." erro={erroDoCampo(erro, 'descricao')}>
          <textarea name="descricao" rows={2} value={f.descricao} onChange={alterar('descricao')} maxLength={500} />
        </Campo>
        <div className="grade-3">
          <Campo rotulo="Prioridade sugerida" dica="Pré-selecionada na abertura; o solicitante e a equipe podem mudar.">
            <select value={f.prioridadePadrao} onChange={alterar('prioridadePadrao')}>
              {Object.entries(PRIORIDADES).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="SLA de 1ª resposta (h)" dica="Em branco: usa o prazo da prioridade (Administração › SLA e expediente)." erro={erroDoCampo(erro, 'slaPrimeiraRespostaHoras')}>
            <input name="slaPrimeiraRespostaHoras" type="number" min="0.25" step="0.25" inputMode="decimal" value={f.slaPrimeiraRespostaHoras} onChange={alterar('slaPrimeiraRespostaHoras')} placeholder="da prioridade" />
          </Campo>
          <Campo rotulo="SLA de solução (h)" dica="Horas úteis do expediente. Em branco: usa o prazo da prioridade." erro={erroDoCampo(erro, 'slaResolucaoHoras')}>
            <input name="slaResolucaoHoras" type="number" min="0.25" step="0.25" inputMode="decimal" value={f.slaResolucaoHoras} onChange={alterar('slaResolucaoHoras')} placeholder="da prioridade" />
          </Campo>
        </div>

        <fieldset className="grupo-campos">
          <legend>Integração com a WTI</legend>
          <label className="opcao">
            <input type="checkbox" checked={f.integrarWti} onChange={alterar('integrarWti')} />
            <span>
              <strong>Enviar à WTI quando aberto pelo portal</strong>
              <small>O chamado é criado primeiro na WTI (e-mail para o endereço da WTI, como o Outlook faz hoje) e depois aqui.</small>
            </span>
          </label>
          <Campo
            rotulo="Tag no assunto"
            dica="E-mails com esta tag no assunto caem nesta categoria. Chamados abertos pelo portal nesta categoria vão à WTI com a tag no assunto."
            ajuda="Diferencia maiúsculas de minúsculas. Ex.: [SMART]"
            erro={erroDoCampo(erro, 'tagAssuntoWti')}
          >
            <input name="tagAssuntoWti" value={f.tagAssuntoWti} onChange={alterar('tagAssuntoWti')} maxLength={30} placeholder="[SMART]" spellCheck={false} />
          </Campo>
          <label className="opcao">
            <input type="checkbox" checked={f.padraoEmailWti} onChange={alterar('padraoEmailWti')} />
            <span>
              <strong>Categoria padrão dos e-mails sem tag</strong>
              <small>Recebe os e-mails enviados só para o endereço da WTI (hoje, a categoria “Deshboard” da Infraestrutura). Só uma categoria pode ser a padrão.</small>
            </span>
          </label>
          {erroDoCampo(erro, 'padraoEmailWti') && <div className="campo-erro">{erroDoCampo(erro, 'padraoEmailWti')}</div>}
        </fieldset>

        {!nova && (
          <label className="opcao">
            <input type="checkbox" checked={f.ativo} onChange={alterar('ativo')} />
            <span>
              <strong>Ativa</strong>
              <small>Categorias inativas somem da abertura de chamados, mas continuam nos relatórios.</small>
            </span>
          </label>
        )}
      </form>
    </Modal>
  );
}

export default function Categorias() {
  const { configuracao } = useSessao();
  const [departamentoId, setDepartamentoId] = useState('');
  const [mostrarInativas, setMostrarInativas] = useState(false);
  const [edicao, setEdicao] = useState(null);
  const departamentos = usarDados((sinal) => api('/cadastros/departamentos?todos=1', { sinal }), []);
  const todas = usarDados((sinal) => api('/cadastros/categorias?todas=1', { sinal }), []);

  const lista = (todas.dados ?? []).filter((c) => (!departamentoId || String(c.departamentoId) === departamentoId) && (mostrarInativas || c.ativo));

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Categorias e e-mail WTI"
        subtitulo={`Categorias de cada departamento, prazos próprios de SLA e para onde vão os e-mails enviados a ${configuracao.emailWti}.`}
        acoes={
          <Botao icone={CirclePlus} onClick={() => setEdicao({ departamentoId })}>
            Nova categoria
          </Botao>
        }
      />

      {todas.dados && <CartaoRoteamento categorias={todas.dados} onAlterado={todas.recarregar} />}

      <section className="cartao" aria-labelledby="titulo-categorias">
        <header className="cartao-grafico-cabecalho">
          <h2 id="titulo-categorias">
            <Tags size={18} aria-hidden="true" /> Categorias
          </h2>
          <div className="filtros-inline">
            <label className="filtro">
              <span>Departamento</span>
              <select value={departamentoId} onChange={(e) => setDepartamentoId(e.target.value)}>
                <option value="">Todos</option>
                {departamentos.dados?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="opcao opcao-inline">
              <input type="checkbox" checked={mostrarInativas} onChange={(e) => setMostrarInativas(e.target.checked)} />
              <span>Mostrar inativas</span>
            </label>
          </div>
        </header>
        {todas.erro && <ErroCarga erro={todas.erro} onTentar={todas.recarregar} />}
        {!todas.dados && !todas.erro && <Carregando />}
        {todas.dados && lista.length === 0 && (
          <Vazio icone={Tags} titulo="Nenhuma categoria aqui">
            Crie a primeira categoria deste departamento.
          </Vazio>
        )}
        {lista.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela tabela-responsiva">
              <thead>
                <tr>
                  <th scope="col">Categoria</th>
                  <th scope="col">Departamento</th>
                  <th scope="col">Prioridade sugerida</th>
                  <th scope="col">SLA (1ª resposta / solução)</th>
                  <th scope="col">WTI</th>
                  <th scope="col">Situação</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <tr key={c.id} className={c.ativo ? undefined : 'linha-inativa'}>
                    <td data-rotulo="Categoria">
                      <strong>{c.nome}</strong>
                      {c.descricao && <span className="texto-suave quebra">{c.descricao}</span>}
                    </td>
                    <td data-rotulo="Departamento">{c.departamentoNome}</td>
                    <td data-rotulo="Prioridade sugerida">
                      <ChipPrioridade prioridade={c.prioridadePadrao} />
                    </td>
                    <td data-rotulo="SLA">
                      {c.slaPrimeiraRespostaHoras || c.slaResolucaoHoras ? (
                        `${c.slaPrimeiraRespostaHoras ?? '—'} h / ${c.slaResolucaoHoras ?? '—'} h`
                      ) : (
                        <span className="texto-suave">da prioridade</span>
                      )}
                    </td>
                    <td data-rotulo="WTI">
                      <div className="chips">
                        {c.padraoEmailWti && <span className="chip chip-destaque">Padrão dos e-mails</span>}
                        {c.tagAssuntoWti && <code className="tag-assunto">{c.tagAssuntoWti}</code>}
                        {c.integrarWti && <span className="chip chip-neutro">Envia à WTI</span>}
                        {!c.padraoEmailWti && !c.tagAssuntoWti && !c.integrarWti && <span className="texto-suave">—</span>}
                      </div>
                    </td>
                    <td data-rotulo="Situação">{c.ativo ? 'Ativa' : <span className="texto-suave">Inativa</span>}</td>
                    <td className="celula-acoes">
                      <Botao variante="fantasma" tamanho="pequeno" icone={Pencil} onClick={() => setEdicao(c)} aria-label={`Editar ${c.nome}`}>
                        Editar
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FormCategoria
        categoria={edicao}
        departamentos={departamentos.dados ?? []}
        onFechar={() => setEdicao(null)}
        onSalvo={() => {
          setEdicao(null);
          todas.recarregar();
        }}
      />
    </div>
  );
}
