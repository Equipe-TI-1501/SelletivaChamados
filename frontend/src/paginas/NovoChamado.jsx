import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Send } from 'lucide-react';
import { api } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { useSessao } from '../sessao.jsx';
import { usarDados } from '../usarDados.js';
import { agoraLocal } from '../formatos.js';
import { Alerta, Botao, CabecalhoPagina, Campo, Carregando, Dica, ErroCarga } from '../componentes/ui.jsx';
import SeletorAnexos, { validarArquivos } from '../componentes/Anexos.jsx';

const UM_ANO_MS = 366 * 24 * 3600 * 1000;
const fmtHoras = (h) => `${String(h).replace('.', ',')} h útil${Number(h) === 1 ? '' : 's'}`;

/** Regras de preenchimento — as mesmas do servidor (o servidor confere de novo). */
function validar(form, arquivos) {
  const e = {};
  if (!form.departamentoId) e.departamentoId = 'Selecione o departamento.';
  if (!form.categoriaId) e.categoriaId = 'Selecione a categoria.';
  if (!form.prioridade) e.prioridade = 'Selecione a prioridade.';
  const titulo = form.titulo.trim();
  if (titulo.length < 5) e.titulo = 'O título deve ter pelo menos 5 caracteres.';
  else if (titulo.length > 200) e.titulo = 'O título pode ter no máximo 200 caracteres.';
  const descricao = form.descricao.trim();
  if (descricao.length < 10) e.descricao = 'Descreva o problema com pelo menos 10 caracteres.';
  else if (descricao.length > 20000) e.descricao = 'A descrição pode ter no máximo 20.000 caracteres.';
  const ocorrencia = form.dataOcorrencia ? new Date(form.dataOcorrencia) : null;
  if (!ocorrencia || Number.isNaN(ocorrencia.getTime())) e.dataOcorrencia = 'Informe a data e a hora da ocorrência.';
  else if (ocorrencia.getTime() > Date.now() + 5 * 60 * 1000) e.dataOcorrencia = 'A data da ocorrência não pode estar no futuro.';
  else if (ocorrencia.getTime() < Date.now() - UM_ANO_MS) e.dataOcorrencia = 'A data da ocorrência deve estar nos últimos 12 meses.';
  if (form.setorSolicitante.trim().length < 2) e.setorSolicitante = 'Informe o seu setor.';
  if (form.ramalContato.trim().length > 30) e.ramalContato = 'Ramal/telefone muito longo.';
  const erroAnexos = validarArquivos(arquivos);
  if (erroAnexos) e.anexos = erroAnexos;
  return e;
}

const ORDEM_CAMPOS = ['departamentoId', 'categoriaId', 'prioridade', 'titulo', 'descricao', 'dataOcorrencia', 'setorSolicitante', 'ramalContato', 'anexos'];

export default function NovoChamado() {
  const { usuario, configuracao } = useSessao();
  const avisar = useAvisos();
  const navegar = useNavigate();
  const formRef = useRef(null);
  const [form, setForm] = useState(() => ({
    departamentoId: '',
    categoriaId: '',
    prioridade: '',
    titulo: '',
    descricao: '',
    dataOcorrencia: agoraLocal(),
    setorSolicitante: usuario.setor ?? '',
    ramalContato: usuario.ramal ?? '',
  }));
  const [prioridadeTocada, setPrioridadeTocada] = useState(false);
  const [arquivos, setArquivos] = useState([]);
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState('');
  const [enviando, setEnviando] = useState(false);

  const base = usarDados(async (sinal) => {
    const [departamentos, prioridades, setores] = await Promise.all([
      api('/cadastros/departamentos', { sinal }),
      api('/cadastros/prioridades', { sinal }),
      api('/usuarios/setores', { sinal }).catch(() => []),
    ]);
    return { departamentos, prioridades, setores };
  }, []);
  const categorias = usarDados((sinal) => (form.departamentoId ? api(`/cadastros/categorias?departamentoId=${form.departamentoId}`, { sinal }) : Promise.resolve([])), [form.departamentoId]);

  // Com um único departamento, já vem selecionado
  useEffect(() => {
    const lista = base.dados?.departamentos;
    if (lista?.length === 1 && !form.departamentoId) setForm((f) => ({ ...f, departamentoId: String(lista[0].id) }));
  }, [base.dados, form.departamentoId]);

  const departamento = base.dados?.departamentos.find((d) => String(d.id) === form.departamentoId);
  const categoria = categorias.dados?.find((c) => String(c.id) === form.categoriaId);
  const prioridades = base.dados?.prioridades ?? [];

  const mudar = (campo) => (e) => {
    const valor = e?.target ? e.target.value : e;
    setForm((f) => ({ ...f, [campo]: valor }));
    if (erros[campo]) setErros((x) => ({ ...x, [campo]: undefined }));
  };

  const escolherDepartamento = (e) => {
    setForm((f) => ({ ...f, departamentoId: e.target.value, categoriaId: '' }));
    setErros((x) => ({ ...x, departamentoId: undefined, categoriaId: undefined }));
  };

  const escolherCategoria = (e) => {
    const id = e.target.value;
    const c = categorias.dados?.find((x) => String(x.id) === id);
    setForm((f) => ({ ...f, categoriaId: id, prioridade: !prioridadeTocada && c?.prioridadePadrao ? c.prioridadePadrao : f.prioridade }));
    setErros((x) => ({ ...x, categoriaId: undefined }));
  };

  const slaDaCategoria = useMemo(() => {
    if (!categoria || (categoria.slaPrimeiraRespostaHoras === null && categoria.slaResolucaoHoras === null)) return null;
    return categoria;
  }, [categoria]);

  const aoEnviar = async (e) => {
    e.preventDefault();
    const encontrados = validar(form, arquivos);
    setErros(encontrados);
    if (Object.keys(encontrados).length) {
      setErroGeral('Confira os campos destacados.');
      const primeiro = ORDEM_CAMPOS.find((c) => encontrados[c]);
      formRef.current?.querySelector(`[name="${primeiro}"]`)?.focus();
      return;
    }
    setErroGeral('');
    setEnviando(true);
    const dados = new FormData();
    for (const [chave, valor] of Object.entries(form)) dados.append(chave, chave === 'dataOcorrencia' ? new Date(valor).toISOString() : String(valor).trim());
    for (const f of arquivos) dados.append('anexos', f, f.name);
    try {
      const chamado = await api('/chamados', { metodo: 'POST', formulario: dados });
      const wti = chamado.wti?.status;
      const complemento =
        wti === 'ENVIADO'
          ? ' Também foi registrado na WTI.'
          : wti === 'SIMULADO'
            ? ' Envio à WTI simulado (ambiente de testes).'
            : wti === 'PENDENTE' || wti === 'ERRO'
              ? ' O registro na WTI será concluído automaticamente em instantes.'
              : '';
      avisar(`Chamado #${chamado.id} aberto com sucesso.${complemento}`);
      navegar(`/chamados/${chamado.id}`);
    } catch (falha) {
      setErros(falha.campos ?? {});
      setErroGeral(falha.message);
      setEnviando(false);
    }
  };

  if (base.erro) return <ErroCarga erro={base.erro} onTentar={base.recarregar} />;
  if (!base.dados) return <Carregando />;

  return (
    <div className="pagina pagina-estreita">
      <CabecalhoPagina
        titulo="Abrir chamado"
        subtitulo="Conte o que aconteceu. Campos com * são obrigatórios."
        voltar={
          <Link to="/chamados" className="link-voltar">
            <ArrowLeft size={14} aria-hidden="true" /> Chamados
          </Link>
        }
      />
      <form ref={formRef} className="cartao formulario" onSubmit={aoEnviar} noValidate>
        {erroGeral && <Alerta tipo="erro">{erroGeral}</Alerta>}

        <fieldset className="grupo-campos">
          <legend>Para quem é o chamado</legend>
          <div className="grade-2">
            <Campo
              rotulo="Departamento"
              obrigatorio
              erro={erros.departamentoId}
              dica="A área que vai atender: Infraestrutura (computadores, rede, internet, e-mail, impressoras), Smart (sistema Smart) ou Sistemas (outros sistemas e relatórios)."
              ajuda={departamento?.descricao}
            >
              <select name="departamentoId" value={form.departamentoId} onChange={escolherDepartamento}>
                <option value="">Selecione…</option>
                {base.dados.departamentos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo
              rotulo="Categoria"
              obrigatorio
              erro={erros.categoriaId}
              dica="O tipo de problema ou pedido. Ajuda a encaminhar para a pessoa certa e a calcular o prazo."
              ajuda={categoria?.descricao}
            >
              <select name="categoriaId" value={form.categoriaId} onChange={escolherCategoria} disabled={!form.departamentoId || categorias.carregando}>
                <option value="">{form.departamentoId ? 'Selecione…' : 'Escolha o departamento primeiro'}</option>
                {categorias.dados?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
          {categoria?.integrarWti && (
            <Alerta tipo="info" titulo="Este chamado também será registrado na WTI">
              Ele será enviado automaticamente para <strong>{configuracao.emailWti}</strong>
              {categoria.tagAssuntoWti ? (
                <>
                  {' '}
                  com <strong>{categoria.tagAssuntoWti}</strong> no assunto
                </>
              ) : null}
              , exatamente como um e-mail enviado pelo Outlook. Você acompanha tudo por aqui.
            </Alerta>
          )}
        </fieldset>

        <fieldset className="grupo-campos" aria-describedby="ajuda-prioridade">
          <legend>
            Prioridade <span className="obrigatorio">*</span>
            <Dica texto="Escolha pelo impacto no trabalho. O prazo (SLA) conta apenas horas úteis do expediente." rotulo="Ajuda: prioridade" />
          </legend>
          <p id="ajuda-prioridade" className="campo-ajuda">
            {slaDaCategoria
              ? `Esta categoria tem prazo próprio: 1ª resposta em até ${fmtHoras(slaDaCategoria.slaPrimeiraRespostaHoras ?? '-')} e solução em até ${fmtHoras(slaDaCategoria.slaResolucaoHoras ?? '-')}.`
              : 'Prazos contados em horas úteis.'}
          </p>
          <div className="opcoes-prioridade" role="radiogroup" aria-label="Prioridade">
            {prioridades.map((p) => (
              <label key={p.prioridade} className={form.prioridade === p.prioridade ? 'opcao-prioridade selecionada' : 'opcao-prioridade'}>
                <input
                  type="radio"
                  name="prioridade"
                  value={p.prioridade}
                  checked={form.prioridade === p.prioridade}
                  onChange={() => {
                    setPrioridadeTocada(true);
                    mudar('prioridade')(p.prioridade);
                  }}
                />
                <span className={`opcao-prioridade-titulo chip-prio-${p.prioridade.toLowerCase()}`}>{p.rotulo}</span>
                {p.descricao && <span className="opcao-prioridade-descricao">{p.descricao}</span>}
                {!slaDaCategoria && (
                  <span className="opcao-prioridade-sla">
                    1ª resposta: {fmtHoras(p.primeiraRespostaHoras)} · Solução: {fmtHoras(p.resolucaoHoras)}
                  </span>
                )}
              </label>
            ))}
          </div>
          {erros.prioridade && <div className="campo-erro">{erros.prioridade}</div>}
        </fieldset>

        <fieldset className="grupo-campos">
          <legend>O que aconteceu</legend>
          <Campo
            rotulo="Título"
            obrigatorio
            erro={erros.titulo}
            contador={`${form.titulo.length}/200`}
            dica="Um resumo curto, como o assunto de um e-mail. Ex.: “Impressora do 2º andar não imprime”."
          >
            <input name="titulo" value={form.titulo} onChange={mudar('titulo')} maxLength={200} placeholder="Resumo do problema ou pedido" />
          </Campo>
          <Campo
            rotulo="Descrição"
            obrigatorio
            erro={erros.descricao}
            dica="Quanto mais detalhes, mais rápido o atendimento: o que você estava fazendo, a mensagem de erro, desde quando acontece e se afeta outras pessoas."
          >
            <textarea
              name="descricao"
              rows={7}
              value={form.descricao}
              onChange={mudar('descricao')}
              maxLength={20000}
              placeholder={'O que aconteceu?\nQual mensagem de erro apareceu?\nDesde quando acontece? Afeta outras pessoas?'}
            />
          </Campo>
          <div className="grade-3">
            <Campo
              rotulo="Data e hora da ocorrência"
              obrigatorio
              erro={erros.dataOcorrencia}
              dica="Quando o problema começou (ou quando você percebeu). Pode ser diferente do momento em que o chamado está sendo aberto."
            >
              <input name="dataOcorrencia" type="datetime-local" value={form.dataOcorrencia} max={agoraLocal()} onChange={mudar('dataOcorrencia')} />
            </Campo>
            <Campo rotulo="Seu setor" obrigatorio erro={erros.setorSolicitante} dica="Setor em que você trabalha (ex.: Sinistros, Comercial). Usado nos relatórios por setor.">
              <input name="setorSolicitante" value={form.setorSolicitante} onChange={mudar('setorSolicitante')} list="lista-setores" maxLength={100} autoComplete="off" />
            </Campo>
            <Campo rotulo="Ramal ou telefone" erro={erros.ramalContato} dica="Opcional: para a equipe falar com você rapidamente, se precisar.">
              <input name="ramalContato" value={form.ramalContato} onChange={mudar('ramalContato')} maxLength={30} inputMode="tel" />
            </Campo>
          </div>
          <datalist id="lista-setores">
            {base.dados.setores.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </fieldset>

        <fieldset className="grupo-campos">
          <legend>
            Anexos
            <Dica texto="Prints da tela, fotos do equipamento, planilhas ou o e-mail com o erro ajudam muito no diagnóstico." rotulo="Ajuda: anexos" />
          </legend>
          <SeletorAnexos
            arquivos={arquivos}
            onMudar={(lista) => {
              setArquivos(lista);
              setErros((x) => ({ ...x, anexos: validarArquivos(lista) || undefined }));
            }}
            erro={erros.anexos}
          />
        </fieldset>

        <div className="formulario-acoes">
          <Link to="/chamados" className="botao botao-fantasma">
            Cancelar
          </Link>
          <Botao type="submit" icone={Send} carregando={enviando}>
            Abrir chamado
          </Botao>
        </div>
      </form>
    </div>
  );
}
