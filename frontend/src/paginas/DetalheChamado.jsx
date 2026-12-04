import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  CircleCheck,
  CircleX,
  Download,
  FileText,
  History,
  Lock,
  Mail,
  MessageSquare,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  UserCheck,
} from 'lucide-react';
import { api, patch, post, urlApi } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { useSessao } from '../sessao.jsx';
import { usarDados } from '../usarDados.js';
import { ORIGENS, PERFIS, PRIORIDADES, STATUS, WTI_STATUS, dataHora, duracao, relativo, tamanho } from '../formatos.js';
import { Alerta, Avatar, Botao, Campo, Carregando, ChipAtrasado, ChipPrioridade, ChipStatus, Dica, ErroCarga, Modal, SituacaoSla, Vazio } from '../componentes/ui.jsx';
import SeletorAnexos, { validarArquivos } from '../componentes/Anexos.jsx';

/* ------------------------------------------------------------------ */
/* Ações de status                                                     */
/* ------------------------------------------------------------------ */

const ACOES_STATUS = {
  EM_ANDAMENTO: { rotulo: 'Iniciar atendimento', icone: Play, variante: 'primario', pergunta: 'Mensagem ao solicitante (opcional)', placeholder: 'Ex.: Já estou verificando o seu equipamento.' },
  AGUARDANDO: { rotulo: 'Aguardar retorno', icone: Pause, variante: 'secundario', pergunta: 'O que está sendo aguardado?', placeholder: 'Ex.: Aguardando o solicitante informar o número de série.' },
  CONCLUIDO: { rotulo: 'Concluir', icone: CircleCheck, variante: 'primario', pergunta: 'Solução aplicada (enviada ao solicitante)', placeholder: 'Descreva o que foi feito para resolver.' },
  CANCELADO: { rotulo: 'Cancelar chamado', icone: CircleX, variante: 'perigo', pergunta: 'Motivo do cancelamento', placeholder: 'Ex.: Chamado duplicado do #123.' },
  REABRIR: { rotulo: 'Reabrir', icone: RotateCcw, variante: 'secundario', status: 'EM_ANDAMENTO', pergunta: 'Por que o chamado está sendo reaberto?', placeholder: 'Ex.: O problema voltou a acontecer.' },
  RETOMAR: { rotulo: 'Retomar atendimento', icone: Play, variante: 'primario', status: 'EM_ANDAMENTO', pergunta: 'Mensagem ao solicitante (opcional)', placeholder: '' },
};

function acoesDisponiveis(status) {
  if (status === 'NOVO') return ['EM_ANDAMENTO', 'AGUARDANDO', 'CONCLUIDO', 'CANCELADO'];
  if (status === 'EM_ANDAMENTO') return ['AGUARDANDO', 'CONCLUIDO', 'CANCELADO'];
  if (status === 'AGUARDANDO') return ['RETOMAR', 'CONCLUIDO', 'CANCELADO'];
  return ['REABRIR'];
}

function ModalStatus({ acao, onFechar, onConfirmar }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const definicao = acao ? ACOES_STATUS[acao] : null;
  const exigeTexto = acao === 'CONCLUIDO' || acao === 'CANCELADO' || acao === 'REABRIR';

  useEffect(() => {
    setTexto('');
    setErro('');
    setEnviando(false);
  }, [acao]);

  const confirmar = async () => {
    if (exigeTexto && texto.trim().length < 3) {
      setErro('Escreva uma mensagem: ela fica no histórico e vai para o solicitante.');
      return;
    }
    setEnviando(true);
    try {
      await onConfirmar(definicao.status ?? acao, texto.trim());
    } catch (falha) {
      setErro(falha.message);
      setEnviando(false);
    }
  };

  return (
    <Modal
      aberto={Boolean(acao)}
      titulo={definicao?.rotulo}
      descricao={acao ? `A situação passará para "${STATUS[definicao.status ?? acao]}" e o solicitante será avisado.` : ''}
      onFechar={onFechar}
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar}>
            Voltar
          </Botao>
          <Botao variante={definicao?.variante === 'perigo' ? 'perigo' : 'primario'} icone={definicao?.icone} carregando={enviando} onClick={confirmar}>
            {definicao?.rotulo}
          </Botao>
        </>
      }
    >
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      <Campo rotulo={definicao?.pergunta ?? ''} obrigatorio={exigeTexto}>
        <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={definicao?.placeholder} autoFocus />
      </Campo>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Conversa                                                            */
/* ------------------------------------------------------------------ */

function ListaArquivos({ anexos, chamadoId }) {
  if (!anexos?.length) return null;
  return (
    <ul className="lista-anexos">
      {anexos.map((a) => (
        <li key={a.id}>
          <Paperclip size={14} aria-hidden="true" />
          <a className="anexo-nome" href={urlApi(`/chamados/${chamadoId}/anexos/${a.id}`)} download>
            {a.nome}
          </a>
          <span className="texto-suave">{tamanho(a.tamanho)}</span>
        </li>
      ))}
    </ul>
  );
}

function Mensagem({ autor, perfil, quando, texto, interno, origem, anexos, chamadoId, destaque }) {
  const daEquipe = perfil === 'TECNICO' || perfil === 'ADMIN';
  return (
    <article className={`mensagem ${interno ? 'mensagem-interna' : ''} ${daEquipe ? 'mensagem-equipe' : ''} ${destaque ? 'mensagem-abertura' : ''}`}>
      <Avatar nome={autor} />
      <div className="mensagem-corpo">
        <header className="mensagem-cabecalho">
          <strong>{autor}</strong>
          {daEquipe && <span className="selo">Equipe de TI</span>}
          {interno && (
            <span className="selo selo-interno">
              <Lock size={12} aria-hidden="true" /> Nota interna — só a equipe vê
            </span>
          )}
          {origem === 'EMAIL' && (
            <span className="selo selo-email" title="Recebido por e-mail">
              <Mail size={12} aria-hidden="true" /> por e-mail
            </span>
          )}
          <time dateTime={new Date(quando).toISOString()} title={dataHora(quando)}>
            {relativo(quando)}
          </time>
        </header>
        {texto && <div className="mensagem-texto">{texto}</div>}
        <ListaArquivos anexos={anexos} chamadoId={chamadoId} />
      </div>
    </article>
  );
}

function Compositor({ chamadoId, podeNotaInterna, finalizado, onEnviado }) {
  const avisar = useAvisos();
  const [texto, setTexto] = useState('');
  const [interno, setInterno] = useState(false);
  const [arquivos, setArquivos] = useState([]);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    if (!texto.trim() && !arquivos.length) {
      setErro('Escreva uma mensagem ou anexe um arquivo.');
      return;
    }
    const erroAnexos = validarArquivos(arquivos);
    if (erroAnexos) {
      setErro(erroAnexos);
      return;
    }
    setEnviando(true);
    setErro('');
    const dados = new FormData();
    dados.append('texto', texto.trim());
    dados.append('interno', interno ? 'true' : 'false');
    for (const f of arquivos) dados.append('anexos', f, f.name);
    try {
      const detalhe = await api(`/chamados/${chamadoId}/comentarios`, { metodo: 'POST', formulario: dados });
      setTexto('');
      setArquivos([]);
      setInterno(false);
      onEnviado(detalhe);
      avisar(interno ? 'Nota interna registrada.' : 'Mensagem enviada.');
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className={interno ? 'compositor compositor-interno' : 'compositor'} onSubmit={enviar} noValidate>
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      {finalizado && !interno && (
        <p className="campo-ajuda">Este chamado está finalizado. Se o problema voltou, escreva aqui: a equipe será avisada.</p>
      )}
      <label className="visualmente-oculto" htmlFor="nova-mensagem">
        {interno ? 'Nota interna' : 'Mensagem'}
      </label>
      <textarea
        id="nova-mensagem"
        rows={3}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        maxLength={20000}
        placeholder={interno ? 'Nota visível somente para a equipe de TI…' : 'Escreva uma mensagem…'}
      />
      <div className="compositor-rodape">
        <SeletorAnexos arquivos={arquivos} onMudar={setArquivos} compacto />
        <div className="compositor-acoes">
          {podeNotaInterna && (
            <label className="interruptor">
              <input type="checkbox" checked={interno} onChange={(e) => setInterno(e.target.checked)} />
              <span>
                <Lock size={14} aria-hidden="true" /> Nota interna
              </span>
            </label>
          )}
          <Botao type="submit" icone={Send} carregando={enviando}>
            {interno ? 'Registrar nota' : 'Enviar'}
          </Botao>
        </div>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Painéis laterais                                                    */
/* ------------------------------------------------------------------ */

/** Medidor do prazo consumido: a cor do preenchimento indica a gravidade; o texto diz o valor. */
function MedidorPrazo({ percentual }) {
  if (percentual === null || percentual === undefined) return null;
  const nivel = percentual >= 100 ? 'critico' : percentual >= 75 ? 'alerta' : 'normal';
  return (
    <div className="medidor-bloco">
      <div className={`medidor medidor-${nivel}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percentual, 100)} aria-label="Prazo de solução consumido">
        <span style={{ width: `${Math.min(percentual, 100)}%` }} />
      </div>
      <span className="texto-suave">{percentual}% do prazo útil consumido</span>
    </div>
  );
}

function Linha({ rotulo, children }) {
  return (
    <div className="linha-detalhe">
      <dt>{rotulo}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PainelAtendimento({ detalhe, onAtualizado, categoriasTodas }) {
  const { usuario } = useSessao();
  const avisar = useAvisos();
  const c = detalhe.chamado;
  const [ocupado, setOcupado] = useState('');
  const [numeroWti, setNumeroWti] = useState(c.wti?.numero ?? '');
  useEffect(() => setNumeroWti(c.wti?.numero ?? ''), [c.wti?.numero]);

  const executar = async (chave, fn, mensagem) => {
    setOcupado(chave);
    try {
      const novo = await fn();
      onAtualizado(novo);
      if (mensagem) avisar(mensagem);
    } catch (falha) {
      avisar(falha.message, 'erro');
    } finally {
      setOcupado('');
    }
  };

  const gruposCategorias = useMemo(() => {
    const grupos = new Map();
    for (const cat of categoriasTodas ?? []) {
      if (!grupos.has(cat.departamentoNome)) grupos.set(cat.departamentoNome, []);
      grupos.get(cat.departamentoNome).push(cat);
    }
    return [...grupos.entries()];
  }, [categoriasTodas]);

  return (
    <section className="cartao painel-lateral" aria-labelledby="titulo-atendimento">
      <h2 id="titulo-atendimento">Atendimento</h2>
      <div className="formulario formulario-compacto">
        <Campo rotulo="Responsável">
          <select
            value={c.responsavelId ?? ''}
            disabled={Boolean(ocupado)}
            onChange={(e) => executar('responsavel', () => post(`/chamados/${c.id}/responsavel`, { responsavelId: e.target.value ? Number(e.target.value) : null }), 'Responsável atualizado.')}
          >
            <option value="">Ninguém (sem responsável)</option>
            {detalhe.equipe.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
                {m.id === usuario.id ? ' (eu)' : ''}
              </option>
            ))}
            {c.responsavelId && !detalhe.equipe.some((m) => m.id === c.responsavelId) && <option value={c.responsavelId}>{c.responsavelNome}</option>}
          </select>
        </Campo>
        {c.responsavelId !== usuario.id && (
          <Botao variante="secundario" tamanho="pequeno" icone={UserCheck} carregando={ocupado === 'assumir'} onClick={() => executar('assumir', () => post(`/chamados/${c.id}/assumir`), 'Você assumiu o chamado.')}>
            Assumir este chamado
          </Botao>
        )}
        <Campo rotulo="Prioridade" dica="Mudar a prioridade recalcula os prazos de SLA a partir da abertura.">
          <select
            value={c.prioridade}
            disabled={Boolean(ocupado)}
            onChange={(e) => executar('prioridade', () => patch(`/chamados/${c.id}`, { prioridade: e.target.value }), 'Prioridade alterada e prazos recalculados.')}
          >
            {Object.entries(PRIORIDADES).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Categoria">
          <select
            value={c.categoriaId}
            disabled={Boolean(ocupado) || !categoriasTodas}
            onChange={(e) => executar('categoria', () => patch(`/chamados/${c.id}`, { categoriaId: Number(e.target.value) }), 'Categoria alterada.')}
          >
            {!categoriasTodas && <option value={c.categoriaId}>{c.categoriaNome}</option>}
            {gruposCategorias.map(([departamento, lista]) => (
              <optgroup key={departamento} label={departamento}>
                {lista.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nome}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Campo>
        {(c.categoriaIntegraWti || c.origem === 'EMAIL' || c.wti?.numero) && (
          <div className="campo-com-botao">
            <Campo rotulo="Nº do chamado na WTI" dica="Número que a WTI deu ao chamado. Facilita conferir os dois sistemas.">
              <input value={numeroWti} onChange={(e) => setNumeroWti(e.target.value)} maxLength={50} placeholder="Ex.: 48213" />
            </Campo>
            <Botao
              variante="secundario"
              icone={Save}
              aria-label="Salvar número da WTI"
              title="Salvar número da WTI"
              carregando={ocupado === 'wti'}
              disabled={numeroWti.trim() === (c.wti?.numero ?? '')}
              onClick={() => executar('wti', () => patch(`/chamados/${c.id}`, { wtiNumeroChamado: numeroWti.trim() || null }), 'Número da WTI salvo.')}
            />
          </div>
        )}
        {c.categoriaIntegraWti && ['ERRO', 'PENDENTE'].includes(c.wti?.status) && (
          <Botao variante="secundario" tamanho="pequeno" icone={RefreshCw} carregando={ocupado === 'reenviar'} onClick={() => executar('reenviar', () => post(`/chamados/${c.id}/reenviar-wti`), 'Reenvio à WTI solicitado.')}>
            Reenviar à WTI
          </Botao>
        )}
      </div>
    </section>
  );
}

function PainelSla({ c }) {
  const finalizado = c.status === 'CONCLUIDO' || c.status === 'CANCELADO';
  return (
    <section className="cartao painel-lateral" aria-labelledby="titulo-sla">
      <h2 id="titulo-sla">Prazos (SLA)</h2>
      {c.status === 'CANCELADO' ? (
        <p className="texto-suave">Chamado cancelado: o SLA não se aplica.</p>
      ) : (
        <dl className="lista-detalhes">
          <Linha rotulo="1ª resposta até">
            {dataHora(c.prazoPrimeiraResposta)}
            <SituacaoSla situacao={c.sla?.primeiraResposta} />
          </Linha>
          {c.primeiraRespostaEm && (
            <Linha rotulo="Respondido em">
              {dataHora(c.primeiraRespostaEm)}
              {c.minutosUteisPrimeiraResposta != null && <span className="texto-suave quebra">em {duracao(c.minutosUteisPrimeiraResposta)} úteis</span>}
            </Linha>
          )}
          <Linha rotulo="Solução até">
            {dataHora(c.prazoResolucao)}
            <SituacaoSla situacao={c.sla?.resolucao} percentual={c.sla?.percentualConsumido} />
          </Linha>
          {!finalizado && <MedidorPrazo percentual={c.sla?.percentualConsumido} />}
          {c.concluidoEm && (
            <Linha rotulo="Concluído em">
              {dataHora(c.concluidoEm)}
              {c.concluidoPorNome && <span className="texto-suave quebra">por {c.concluidoPorNome}</span>}
            </Linha>
          )}
          {c.minutosUteisResolucao != null && <Linha rotulo="Tempo de solução">{duracao(c.minutosUteisResolucao)} úteis</Linha>}
          {c.minutosUteisExecucao != null && (
            <Linha rotulo="Tempo de execução">
              {duracao(c.minutosUteisExecucao)} úteis
              <Dica texto="Do início do atendimento até a conclusão, contando só o horário de expediente." rotulo="O que é tempo de execução" />
            </Linha>
          )}
        </dl>
      )}
    </section>
  );
}

function PainelWti({ c }) {
  if (!c.categoriaIntegraWti && c.origem !== 'EMAIL' && (!c.wti?.status || c.wti.status === 'NAO_APLICA')) return null;
  return (
    <section className="cartao painel-lateral" aria-labelledby="titulo-wti">
      <h2 id="titulo-wti">WTI</h2>
      <dl className="lista-detalhes">
        <Linha rotulo="Situação">
          <span className={`selo selo-wti-${String(c.wti?.status ?? '').toLowerCase()}`}>{WTI_STATUS[c.wti?.status] ?? '—'}</span>
        </Linha>
        {c.wti?.enviadoEm && <Linha rotulo="Enviado em">{dataHora(c.wti.enviadoEm)}</Linha>}
        {c.wti?.assunto && <Linha rotulo="Assunto enviado">{c.wti.assunto}</Linha>}
        {c.emailAssuntoOriginal && <Linha rotulo="Assunto do e-mail">{c.emailAssuntoOriginal}</Linha>}
        <Linha rotulo="Nº na WTI">{c.wti?.numero || <span className="texto-suave">não informado</span>}</Linha>
      </dl>
    </section>
  );
}

function PainelDetalhes({ c, ehEquipe }) {
  return (
    <section className="cartao painel-lateral" aria-labelledby="titulo-detalhes">
      <h2 id="titulo-detalhes">Detalhes</h2>
      <dl className="lista-detalhes">
        <Linha rotulo="Solicitante">
          {c.solicitanteNome}
          {ehEquipe && c.solicitanteEmail && (
            <a className="texto-suave quebra" href={`mailto:${c.solicitanteEmail}`}>
              {c.solicitanteEmail}
            </a>
          )}
        </Linha>
        <Linha rotulo="Setor">{c.setorSolicitante || '—'}</Linha>
        {c.ramalContato && <Linha rotulo="Ramal/telefone">{c.ramalContato}</Linha>}
        <Linha rotulo="Departamento">{c.departamentoNome}</Linha>
        <Linha rotulo="Categoria">{c.categoriaNome}</Linha>
        <Linha rotulo="Responsável">{c.responsavelNome ?? 'Não atribuído'}</Linha>
        <Linha rotulo="Origem">{ORIGENS[c.origem] ?? c.origem}</Linha>
        <Linha rotulo="Ocorrência">{dataHora(c.dataOcorrencia)}</Linha>
        <Linha rotulo="Aberto em">{dataHora(c.criadoEm)}</Linha>
        <Linha rotulo="Atualizado">{dataHora(c.atualizadoEm)}</Linha>
        {ehEquipe && c.planner?.tarefaId && <Linha rotulo="Planner">Sincronizado {c.planner.sincronizadoEm ? `em ${dataHora(c.planner.sincronizadoEm)}` : ''}</Linha>}
      </dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Página                                                              */
/* ------------------------------------------------------------------ */

export default function DetalheChamado() {
  const { id } = useParams();
  const { ehEquipe } = useSessao();
  const avisar = useAvisos();
  const { dados, erro, carregando, recarregar, definirDados } = usarDados((sinal) => api(`/chamados/${id}`, { sinal }), [id]);
  const categorias = usarDados((sinal) => (ehEquipe ? api('/cadastros/categorias', { sinal }) : Promise.resolve(null)), [ehEquipe]);
  const [acao, setAcao] = useState(null);
  const [verHistorico, setVerHistorico] = useState(false);

  const c = dados?.chamado;
  useEffect(() => {
    if (c) document.title = `#${c.id} ${c.titulo} · Central de Chamados`;
    return () => {
      document.title = 'Central de Chamados · Selletiva';
    };
  }, [c]);

  const conversa = useMemo(() => {
    const porComentario = new Map();
    if (!dados) return { anexosAbertura: [], porComentario };
    for (const a of dados.anexos) {
      const chave = a.comentarioId ?? 0;
      if (!porComentario.has(chave)) porComentario.set(chave, []);
      porComentario.get(chave).push(a);
    }
    return { anexosAbertura: porComentario.get(0) ?? [], porComentario };
  }, [dados]);

  if (erro) {
    if (erro.status === 404 || erro.status === 403) {
      return (
        <div className="pagina">
          <Vazio icone={FileText} titulo="Chamado não encontrado">
            Ele não existe ou você não tem acesso a ele. <Link to="/chamados">Voltar para a lista</Link>.
          </Vazio>
        </div>
      );
    }
    return <ErroCarga erro={erro} onTentar={recarregar} />;
  }
  if (!dados) return <Carregando />;

  const podeAtender = dados.permissoes?.atender;
  const finalizado = c.status === 'CONCLUIDO' || c.status === 'CANCELADO';

  const mudarStatus = async (status, comentario) => {
    const novo = await post(`/chamados/${c.id}/status`, { status, comentario: comentario || undefined });
    definirDados(novo);
    setAcao(null);
    avisar(`Situação alterada para "${STATUS[status]}".`);
  };

  return (
    <div className={carregando ? 'pagina atualizando' : 'pagina'}>
      <Link to="/chamados" className="link-voltar">
        <ArrowLeft size={14} aria-hidden="true" /> Chamados
      </Link>
      <header className="detalhe-cabecalho">
        <div>
          <p className="detalhe-numero">
            Chamado #{c.id} · {c.departamentoNome} › {c.categoriaNome}
          </p>
          <h1>{c.titulo}</h1>
          <div className="chips">
            <ChipStatus status={c.status} />
            <ChipPrioridade prioridade={c.prioridade} />
            {c.sla?.atrasado && <ChipAtrasado />}
            {c.origem === 'EMAIL' && (
              <span className="chip chip-neutro">
                <Mail size={12} aria-hidden="true" /> Aberto por e-mail
              </span>
            )}
          </div>
        </div>
        <div className="detalhe-acoes">
          <a className="botao botao-fantasma" href={urlApi(`/chamados/${c.id}/pdf`)} download>
            <Download size={16} aria-hidden="true" />
            <span>PDF</span>
          </a>
          {podeAtender &&
            acoesDisponiveis(c.status).map((chave) => {
              const a = ACOES_STATUS[chave];
              return (
                <Botao key={chave} variante={a.variante === 'perigo' ? 'fantasma-perigo' : a.variante} icone={a.icone} onClick={() => setAcao(chave)}>
                  {a.rotulo}
                </Botao>
              );
            })}
        </div>
      </header>

      <div className="detalhe-grade">
        <div className="detalhe-principal">
          <section className="cartao" aria-labelledby="titulo-conversa">
            <h2 id="titulo-conversa" className="titulo-secao">
              <MessageSquare size={18} aria-hidden="true" /> Conversa
            </h2>
            <div className="conversa">
              <Mensagem
                autor={c.solicitanteNome}
                perfil="USUARIO"
                quando={c.criadoEm}
                texto={c.descricao}
                origem={c.origem}
                anexos={conversa.anexosAbertura}
                chamadoId={c.id}
                destaque
              />
              {dados.comentarios.map((m) => (
                <Mensagem
                  key={m.id}
                  autor={m.autor.nome}
                  perfil={m.autor.perfil}
                  quando={m.criadoEm}
                  texto={m.texto}
                  interno={m.interno}
                  origem={m.origem}
                  anexos={conversa.porComentario.get(m.id)}
                  chamadoId={c.id}
                />
              ))}
            </div>
            <Compositor chamadoId={c.id} podeNotaInterna={dados.permissoes?.notaInterna} finalizado={finalizado} onEnviado={definirDados} />
          </section>

          <section className="cartao" aria-labelledby="titulo-historico">
            <h2 id="titulo-historico" className="titulo-secao">
              <button type="button" className="botao-secao" aria-expanded={verHistorico} onClick={() => setVerHistorico((v) => !v)}>
                <History size={18} aria-hidden="true" /> Histórico ({dados.historico.length} {dados.historico.length === 1 ? 'evento' : 'eventos'})
              </button>
            </h2>
            {verHistorico && (
              <ol className="historico">
                {[...dados.historico].reverse().map((h) => (
                  <li key={h.id} className={h.interno ? 'historico-item interno' : 'historico-item'}>
                    <span className="historico-ponto" aria-hidden="true" />
                    <div>
                      <p>
                        {h.descricao}
                        {h.interno && (
                          <span className="selo selo-interno">
                            <Lock size={11} aria-hidden="true" /> interno
                          </span>
                        )}
                      </p>
                      <span className="texto-suave">
                        {h.usuarioNome} · {dataHora(h.criadoEm)}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="detalhe-lateral" aria-label="Informações do chamado">
          {podeAtender && <PainelAtendimento detalhe={dados} onAtualizado={definirDados} categoriasTodas={categorias.dados} />}
          <PainelSla c={c} />
          <PainelWti c={c} />
          <PainelDetalhes c={c} ehEquipe={ehEquipe} />
          {dados.anexos.length > 0 && (
            <section className="cartao painel-lateral" aria-labelledby="titulo-anexos">
              <h2 id="titulo-anexos">Anexos ({dados.anexos.length})</h2>
              <ListaArquivos anexos={dados.anexos} chamadoId={c.id} />
            </section>
          )}
          {!ehEquipe && <p className="texto-suave nota-perfil">Perfil: {PERFIS.USUARIO}. Você recebe por e-mail e no sino cada atualização deste chamado.</p>}
        </aside>
      </div>

      <ModalStatus acao={acao} onFechar={() => setAcao(null)} onConfirmar={mudarStatus} />
    </div>
  );
}
