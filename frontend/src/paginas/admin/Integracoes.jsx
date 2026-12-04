import { useState } from 'react';
import { Link } from 'react-router';
import { CircleAlert, CircleCheck, CircleX, Inbox, Play, Plug, RefreshCw, Send, Server, Trash2, Wrench } from 'lucide-react';
import { api, post } from '../../api.js';
import { useAvisos } from '../../avisos.jsx';
import { useSessao } from '../../sessao.jsx';
import { usarDados } from '../../usarDados.js';
import { dataHora, relativo } from '../../formatos.js';
import { Alerta, Botao, CabecalhoPagina, Campo, Carregando, ErroCarga } from '../../componentes/ui.jsx';

const ACOES_EMAIL = {
  CHAMADO_CRIADO: 'Chamado criado',
  COMENTARIO_ADICIONADO: 'Resposta adicionada ao chamado',
  DUPLICADO: 'Já processado antes (ignorado)',
  ECO_PLATAFORMA: 'Enviado pela própria Central (ignorado)',
  FORA_DO_ESCOPO: 'Não foi enviado à WTI (ignorado)',
};
const MODOS_WTI = {
  simulado: 'Simulado: grava o e-mail em arquivo .eml, nada sai para a WTI',
  real: 'Real: envia para a WTI pelo Microsoft 365',
};
const MODOS_EMAIL = {
  arquivo: 'Arquivo (.eml em disco, para testes)',
  graph: 'Microsoft 365 (Graph)',
  desativado: 'Desativadas',
};
const TIPOS_FILA = {
  WTI_ENVIAR: 'Envio à WTI',
  EMAIL: 'E-mail de notificação',
  PLANNER_SINCRONIZAR: 'Tarefa no Planner',
};
const STATUS_FILA = {
  PENDENTE: 'na fila',
  PROCESSANDO: 'processando',
  CONCLUIDO: 'concluídos',
  ERRO: 'com erro (nova tentativa)',
  FALHOU: 'falharam',
  DESCARTADO: 'descartados',
};

function Situacao({ ok, texto, alerta }) {
  const Icone = ok ? CircleCheck : alerta ? CircleAlert : CircleX;
  return (
    <span className={`situacao ${ok ? 'situacao-bom' : alerta ? 'situacao-alerta' : 'situacao-neutra'}`}>
      <Icone size={14} aria-hidden="true" /> {texto}
    </span>
  );
}

/** Simula a chegada de um e-mail do Outlook à WTI: percorre o mesmo código da leitura real. */
function SimularEmail({ emailWti, onProcessado }) {
  const avisar = useAvisos();
  const { usuario } = useSessao();
  const [f, setF] = useState({ remetenteEmail: usuario.email, remetenteNome: usuario.nome, para: emailWti, assunto: '[SMART] Erro ao emitir apólice no sistema', corpo: 'Bom dia, ao emitir a apólice aparece a mensagem "erro 500". Desde as 9h.' });
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const alterar = (campo) => (e) => setF((x) => ({ ...x, [campo]: e.target.value }));

  const enviar = async (e) => {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const r = await post('/integracoes/simular-email', f);
      setResultado(r);
      avisar(ACOES_EMAIL[r.acao] ?? r.acao, r.acao === 'CHAMADO_CRIADO' || r.acao === 'COMENTARIO_ADICIONADO' ? 'sucesso' : 'info');
      onProcessado();
    } catch (falha) {
      setErro(falha);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="cartao formulario" onSubmit={enviar} noValidate aria-labelledby="titulo-simular">
      <h2 id="titulo-simular">
        <Send size={18} aria-hidden="true" /> Simular e-mail do Outlook
      </h2>
      <p className="campo-ajuda">
        Testa as regras de categoria sem mexer na caixa real: o e-mail percorre exatamente o mesmo caminho da leitura automática. Indisponível em produção. Para
        responder a um chamado, use o assunto “RE: [Chamado #N] …”.
      </p>
      {erro && <Alerta tipo="erro">{erro.message}</Alerta>}
      <div className="grade-2">
        <Campo rotulo="Remetente (e-mail)" obrigatorio>
          <input type="email" value={f.remetenteEmail} onChange={alterar('remetenteEmail')} />
        </Campo>
        <Campo rotulo="Remetente (nome)">
          <input value={f.remetenteNome} onChange={alterar('remetenteNome')} />
        </Campo>
      </div>
      <Campo rotulo="Para" ajuda="Separe vários destinatários com ponto e vírgula. Sem o endereço da WTI, o e-mail é ignorado (fora do escopo).">
        <input value={f.para} onChange={alterar('para')} />
      </Campo>
      <Campo rotulo="Assunto" obrigatorio>
        <input value={f.assunto} onChange={alterar('assunto')} maxLength={300} />
      </Campo>
      <Campo rotulo="Corpo">
        <textarea rows={3} value={f.corpo} onChange={alterar('corpo')} />
      </Campo>
      <div className="formulario-acoes">
        <Botao type="submit" icone={Play} carregando={enviando}>
          Processar e-mail
        </Botao>
      </div>
      {resultado && (
        <Alerta tipo={resultado.chamadoId ? 'sucesso' : 'info'} titulo={ACOES_EMAIL[resultado.acao] ?? resultado.acao}>
          {resultado.categoria && (
            <p>
              Categoria: <strong>{resultado.categoria}</strong>
              {resultado.tag ? ` (tag ${resultado.tag})` : ' (categoria padrão, sem tag)'}
            </p>
          )}
          {resultado.chamadoId && <Link to={`/chamados/${resultado.chamadoId}`}>Abrir o chamado #{resultado.chamadoId}</Link>}
        </Alerta>
      )}
    </form>
  );
}

export default function Integracoes() {
  const avisar = useAvisos();
  const { configuracao } = useSessao();
  const status = usarDados((sinal) => api('/integracoes/status', { sinal }), []);
  const emails = usarDados((sinal) => api('/integracoes/emails?limite=30', { sinal }), []);
  const [ocupado, setOcupado] = useState('');
  const [teste, setTeste] = useState(null);

  const acao = async (chave, fn, mensagem) => {
    setOcupado(chave);
    try {
      const r = await fn();
      if (mensagem) avisar(typeof mensagem === 'function' ? mensagem(r) : mensagem, r?.erro || r?.ok === false ? 'erro' : 'sucesso');
      status.recarregar();
      emails.recarregar();
      return r;
    } catch (falha) {
      avisar(falha.message, 'erro');
      return null;
    } finally {
      setOcupado('');
    }
  };

  const s = status.dados;
  const pendentes = s?.fila.porStatus.filter((x) => x.Status === 'PENDENTE' || x.Status === 'PROCESSANDO').reduce((t, x) => t + x.Qtde, 0) ?? 0;

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Integrações"
        subtitulo="WTI, caixa monitorada, notificações por e-mail e Microsoft Planner."
        acoes={
          <Botao
            variante="fantasma"
            icone={RefreshCw}
            carregando={status.carregando && Boolean(s)}
            onClick={() => {
              status.recarregar();
              emails.recarregar();
            }}
          >
            Atualizar
          </Botao>
        }
      />
      {status.erro && <ErroCarga erro={status.erro} onTentar={status.recarregar} />}
      {!s && !status.erro && <Carregando />}
      {s && (
        <>
          <div className="grade-integracoes">
            <section className="cartao" aria-labelledby="titulo-wti">
              <h2 id="titulo-wti">
                <Send size={18} aria-hidden="true" /> Envio à WTI
              </h2>
              <dl className="lista-detalhes">
                <div className="linha-detalhe">
                  <dt>Endereço</dt>
                  <dd>{s.wti.email}</dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Modo</dt>
                  <dd>
                    <Situacao ok={s.wti.modo === 'real'} alerta={s.wti.modo === 'simulado'} texto={MODOS_WTI[s.wti.modo] ?? s.wti.modo} />
                  </dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Remetente</dt>
                  <dd>{s.wti.modoRemetente === 'solicitante' ? 'Em nome do solicitante (como se ele tivesse enviado pelo Outlook)' : 'Caixa de serviço, com resposta para o solicitante'}</dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Anexos</dt>
                  <dd>até {s.wti.limiteAnexosMb} MB por e-mail</dd>
                </div>
              </dl>
            </section>

            <section className="cartao" aria-labelledby="titulo-caixa">
              <h2 id="titulo-caixa">
                <Inbox size={18} aria-hidden="true" /> Caixa monitorada
              </h2>
              <dl className="lista-detalhes">
                <div className="linha-detalhe">
                  <dt>Leitura automática</dt>
                  <dd>
                    <Situacao ok={s.caixaEntrada.habilitada} texto={s.caixaEntrada.habilitada ? `Ligada, a cada ${s.caixaEntrada.intervaloSegundos} s` : 'Desligada neste ambiente'} />
                  </dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Caixa</dt>
                  <dd>{s.caixaEntrada.caixa ?? <span className="texto-suave">não configurada</span>}</dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Última leitura</dt>
                  <dd>
                    {s.caixaEntrada.ultimaLeitura ? (
                      <>
                        {relativo(s.caixaEntrada.ultimaLeitura.em)}
                        {s.caixaEntrada.ultimaLeitura.erro ? (
                          <span className="campo-erro">{s.caixaEntrada.ultimaLeitura.erro}</span>
                        ) : (
                          <span className="texto-suave quebra">
                            {s.caixaEntrada.ultimaLeitura.resumo.lidas} lidos · {s.caixaEntrada.ultimaLeitura.resumo.chamadosCriados} chamados ·{' '}
                            {s.caixaEntrada.ultimaLeitura.resumo.comentarios} respostas · {s.caixaEntrada.ultimaLeitura.resumo.erros} erros
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="texto-suave">nenhuma desde que o servidor iniciou</span>
                    )}
                  </dd>
                </div>
              </dl>
              {s.caixaEntrada.habilitada && (
                <Botao variante="secundario" tamanho="pequeno" icone={Inbox} carregando={ocupado === 'ler'} onClick={() => acao('ler', () => post('/integracoes/caixa-entrada/ler'), (r) => (r.emAndamento ? 'Uma leitura já está em andamento.' : `${r.lidas} e-mail(s) lidos, ${r.chamadosCriados} chamado(s) criados.`))}>
                  Ler agora
                </Botao>
              )}
            </section>

            <section className="cartao" aria-labelledby="titulo-m365">
              <h2 id="titulo-m365">
                <Server size={18} aria-hidden="true" /> Microsoft 365
              </h2>
              <dl className="lista-detalhes">
                <div className="linha-detalhe">
                  <dt>App do Entra ID</dt>
                  <dd>
                    <Situacao ok={s.graphConfigurado} texto={s.graphConfigurado ? 'Configurado' : 'Não configurado (AZURE_*)'} />
                  </dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Notificações</dt>
                  <dd>
                    {MODOS_EMAIL[s.email.modo] ?? s.email.modo}
                    {s.email.remetente && <span className="texto-suave quebra">de {s.email.remetente}</span>}
                  </dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Login Microsoft</dt>
                  <dd>
                    <Situacao ok={s.sso.habilitado} texto={s.sso.habilitado ? 'Habilitado' : 'Desabilitado'} />
                  </dd>
                </div>
                <div className="linha-detalhe">
                  <dt>Planner</dt>
                  <dd>
                    <Situacao ok={s.planner.habilitado} texto={s.planner.habilitado ? 'Sincronização ligada' : 'Desligada'} />
                  </dd>
                </div>
              </dl>
              <div className="acoes-secundarias">
                {s.graphConfigurado && (
                  <Botao variante="secundario" tamanho="pequeno" icone={Plug} carregando={ocupado === 'graph'} onClick={async () => setTeste(await acao('graph', () => post('/integracoes/testar-graph')))}>
                    Testar conexão
                  </Botao>
                )}
                {s.planner.habilitado && (
                  <Botao variante="secundario" tamanho="pequeno" icone={RefreshCw} carregando={ocupado === 'planner'} onClick={() => acao('planner', () => post('/integracoes/planner/sincronizar-tudo'), (r) => `${r.enfileirados} chamado(s) enviados para sincronizar com o Planner.`)}>
                    Sincronizar Planner
                  </Botao>
                )}
              </div>
              {teste && (
                <Alerta tipo={teste.erro || teste.caixas.some((c) => !c.ok) ? 'erro' : 'sucesso'} titulo={teste.token ? 'Token obtido no Entra ID' : 'Falha no token'}>
                  {teste.erro && <p>{teste.erro}</p>}
                  <ul className="lista-simples">
                    {teste.caixas.map((c) => (
                      <li key={c.caixa}>
                        {c.caixa}: {c.ok ? `acessível (${c.itens} itens, ${c.naoLidos} não lidos)` : c.erro}
                      </li>
                    ))}
                  </ul>
                </Alerta>
              )}
            </section>
          </div>

          <section className="cartao" aria-labelledby="titulo-fila">
            <header className="cartao-grafico-cabecalho">
              <div>
                <h2 id="titulo-fila">
                  <Wrench size={18} aria-hidden="true" /> Fila de integrações
                </h2>
                <p className="cartao-grafico-subtitulo">Envios à WTI, e-mails e Planner são feitos em segundo plano, com novas tentativas automáticas.</p>
              </div>
              <Botao variante="secundario" tamanho="pequeno" icone={Play} carregando={ocupado === 'fila'} onClick={() => acao('fila', () => post('/integracoes/fila/processar'), (r) => (r.emAndamento ? 'O processamento já está em andamento.' : `${r.processados} item(ns) processados, ${r.falhas} com falha.`))}>
                Processar agora{pendentes ? ` (${pendentes})` : ''}
              </Botao>
            </header>
            {s.fila.porStatus.length > 0 && (
              <ul className="resumo-fila">
                {s.fila.porStatus.map((x) => (
                  <li key={`${x.Tipo}-${x.Status}`}>
                    <strong>{x.Qtde}</strong> {TIPOS_FILA[x.Tipo] ?? x.Tipo} · {STATUS_FILA[x.Status] ?? x.Status.toLowerCase()}
                  </li>
                ))}
              </ul>
            )}
            {s.fila.problemas.length === 0 ? (
              <p className="grafico-vazio">Nenhum item com erro.</p>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela tabela-responsiva">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Chamado</th>
                      <th scope="col">Situação</th>
                      <th scope="col">Erro</th>
                      <th scope="col">
                        <span className="visualmente-oculto">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.fila.problemas.map((p) => (
                      <tr key={p.Id}>
                        <td data-rotulo="Item">
                          {TIPOS_FILA[p.Tipo] ?? p.Tipo}
                          <span className="texto-suave quebra">
                            #{p.Id} · {p.Tentativas} tentativa(s) · {relativo(p.AtualizadoEm)}
                          </span>
                        </td>
                        <td data-rotulo="Chamado">{p.ChamadoId ? <Link to={`/chamados/${p.ChamadoId}`}>#{p.ChamadoId}</Link> : '—'}</td>
                        <td data-rotulo="Situação">
                          {p.Status.toLowerCase()}
                          {p.ProximaTentativaEm && p.Status === 'ERRO' && <span className="texto-suave quebra">nova tentativa {dataHora(p.ProximaTentativaEm)}</span>}
                        </td>
                        <td data-rotulo="Erro" className="celula-erro">
                          {p.UltimoErro}
                        </td>
                        <td className="celula-acoes">
                          <Botao variante="fantasma" tamanho="pequeno" icone={RefreshCw} carregando={ocupado === `r${p.Id}`} onClick={() => acao(`r${p.Id}`, () => post(`/integracoes/fila/${p.Id}/reprocessar`), (r) => (r.ok ? 'Reprocessado com sucesso.' : `Falhou de novo: ${r.erro}`))}>
                            Reprocessar
                          </Botao>
                          <Botao
                            variante="fantasma"
                            tamanho="pequeno"
                            icone={Trash2}
                            carregando={ocupado === `d${p.Id}`}
                            onClick={() => window.confirm('Descartar este item? Ele não será mais tentado.') && acao(`d${p.Id}`, () => post(`/integracoes/fila/${p.Id}/descartar`), 'Item descartado.')}
                          >
                            Descartar
                          </Botao>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {s.ambiente !== 'producao' && <SimularEmail emailWti={configuracao.emailWti} onProcessado={() => emails.recarregar()} />}

          <section className="cartao" aria-labelledby="titulo-emails">
            <h2 id="titulo-emails">
              <Inbox size={18} aria-hidden="true" /> Últimos e-mails recebidos
            </h2>
            {emails.erro && <ErroCarga erro={emails.erro} onTentar={emails.recarregar} />}
            {emails.dados && emails.dados.length === 0 && <p className="grafico-vazio">Nenhum e-mail processado ainda.</p>}
            {emails.dados && emails.dados.length > 0 && (
              <div className="tabela-rolagem">
                <table className="tabela tabela-responsiva">
                  <thead>
                    <tr>
                      <th scope="col">Recebido</th>
                      <th scope="col">Remetente</th>
                      <th scope="col">Assunto</th>
                      <th scope="col">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emails.dados.map((m) => (
                      <tr key={m.id}>
                        <td data-rotulo="Recebido">{dataHora(m.recebidoEm)}</td>
                        <td data-rotulo="Remetente" className="quebra-palavra">
                          {m.remetente}
                        </td>
                        <td data-rotulo="Assunto">{m.assunto}</td>
                        <td data-rotulo="Resultado">
                          {m.status === 'ERRO' ? (
                            <span className="campo-erro">
                              Erro ({m.tentativas} tentativa{m.tentativas === 1 ? '' : 's'}): {m.erro}
                            </span>
                          ) : (
                            <>
                              {ACOES_EMAIL[m.acao] ?? m.acao ?? m.status}
                              {m.chamadoId && (
                                <>
                                  {' · '}
                                  <Link to={`/chamados/${m.chamadoId}`}>#{m.chamadoId}</Link>
                                </>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
