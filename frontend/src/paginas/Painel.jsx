import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Download, FileSpreadsheet, FileText, FilterX, RefreshCw, X } from 'lucide-react';
import { api, consulta, urlApi } from '../api.js';
import { usarDados } from '../usarDados.js';
import { ORIGENS, PRIORIDADES, dataHora, dataIso, hojeIso, horas, numero, percentual, relativo, somarDiasIso } from '../formatos.js';
import { Botao, CabecalhoPagina, Carregando, ChipPrioridade, ChipStatus, ErroCarga } from '../componentes/ui.jsx';
import { CartaoGrafico, TabelaDados, participacao } from '../graficos/base.jsx';
import { CAMPO_PROGRESSO, PROGRESSO, RAMPA_IDADE, RAMPA_PRIORIDADE, SERIES_TEMPO } from '../graficos/cores.js';
import BarraSegmentada from '../graficos/BarraSegmentada.jsx';
import BarrasEmpilhadas from '../graficos/BarrasEmpilhadas.jsx';
import BarrasHorizontais from '../graficos/BarrasHorizontais.jsx';
import GraficoLinhas from '../graficos/GraficoLinhas.jsx';
import Indicador from '../graficos/Indicador.jsx';

const PERIODOS = [
  { valor: '7', rotulo: 'Últimos 7 dias' },
  { valor: '30', rotulo: 'Últimos 30 dias' },
  { valor: '90', rotulo: 'Últimos 90 dias' },
  { valor: '365', rotulo: 'Últimos 12 meses' },
  { valor: 'ano', rotulo: 'Este ano' },
  { valor: 'personalizado', rotulo: 'Período personalizado' },
];
const CHAVES = ['periodo', 'de', 'ate', 'departamentoId', 'categoriaId', 'responsavelId', 'prioridade', 'origem', 'setor'];
const GRANULARIDADE = { dia: 'por dia', semana: 'por semana', mes: 'por mês' };

function intervalo(periodo, de, ate) {
  const hoje = hojeIso();
  if (periodo === 'personalizado') return { de: de || somarDiasIso(hoje, -29), ate: ate || hoje };
  if (periodo === 'ano') return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje };
  const dias = Number(periodo) || 30;
  return { de: somarDiasIso(hoje, -(dias - 1)), ate: hoje };
}

const emAberto = (l) => l.naoIniciados + l.emAndamento + l.atrasados;

/** Linhas agrupadas da API -> linhas das barras empilhadas por situação. */
const paraPilhas = (grupos) =>
  grupos.map((g) => ({
    chave: g.chave ?? 'nenhum',
    rotulo: g.rotulo,
    valores: Object.fromEntries(PROGRESSO.map((p) => [p.chave, g[CAMPO_PROGRESSO[p.chave]]])),
  }));

const detalhesDoGrupo = (g) => [
  { rotulo: 'em aberto', valor: numero(emAberto(g)) },
  { rotulo: 'SLA de solução', valor: percentual(g.slaResolucao.percentual) },
  { rotulo: 'tempo médio de solução', valor: horas(g.mediaHorasResolucao) },
];

/** Visão em tabela com as métricas completas de cada grupo (o que o Planner mostra e um pouco mais). */
function TabelaMetricas({ grupos, primeira }) {
  const colunas = [
    { chave: 'rotulo', rotulo: primeira },
    { chave: 'total', rotulo: 'Total', numerica: true, formatar: numero },
    { chave: 'aberto', rotulo: 'Em aberto', numerica: true, formatar: (_, l) => numero(emAberto(l)) },
    { chave: 'atrasados', rotulo: 'Atrasados', numerica: true, formatar: numero },
    { chave: 'concluidos', rotulo: 'Concluídos', numerica: true, formatar: numero },
    { chave: 'cancelados', rotulo: 'Cancelados', numerica: true, formatar: numero },
    { chave: 'sla1', rotulo: 'SLA 1ª resposta', numerica: true, formatar: (_, l) => percentual(l.slaPrimeiraResposta.percentual) },
    { chave: 'sla2', rotulo: 'SLA solução', numerica: true, formatar: (_, l) => percentual(l.slaResolucao.percentual) },
    { chave: 'm1', rotulo: 'Média 1ª resposta', numerica: true, formatar: (_, l) => horas(l.mediaHorasPrimeiraResposta) },
    { chave: 'm2', rotulo: 'Média solução', numerica: true, formatar: (_, l) => horas(l.mediaHorasResolucao) },
    { chave: 'm3', rotulo: 'Média execução', numerica: true, formatar: (_, l) => horas(l.mediaHorasExecucao) },
  ];
  return <TabelaDados colunas={colunas} linhas={grupos.map((g) => ({ ...g, chave: g.chave ?? 'nenhum' }))} />;
}

function MenuExportar({ filtros }) {
  const [aberto, setAberto] = useState(false);
  const opcoes = [
    { formato: 'xlsx', rotulo: 'Excel com indicadores (.xlsx)', icone: FileSpreadsheet },
    { formato: 'pdf', rotulo: 'Relatório em PDF', icone: FileText },
    { formato: 'csv', separador: 'br', rotulo: 'CSV para Excel', icone: FileSpreadsheet },
    { formato: 'csv', separador: 'intl', rotulo: 'CSV para Power BI', icone: FileSpreadsheet },
  ];
  return (
    <div className="menu-acoes">
      <button type="button" className="botao botao-secundario" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <Download size={16} aria-hidden="true" />
        <span>Exportar</span>
      </button>
      {aberto && (
        <div className="menu-suspenso" role="menu" onMouseLeave={() => setAberto(false)}>
          <span className="menu-suspenso-nota">Chamados abertos no período e filtros do painel</span>
          {opcoes.map((o) => (
            <a key={o.rotulo} role="menuitem" href={urlApi(`/relatorios/exportar${consulta({ ...filtros, formato: o.formato, separador: o.separador })}`)} onClick={() => setAberto(false)}>
              <o.icone size={16} aria-hidden="true" /> {o.rotulo}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Painel() {
  const [parametros, setParametros] = useSearchParams();
  const url = useMemo(() => Object.fromEntries(CHAVES.map((k) => [k, parametros.get(k) ?? ''])), [parametros]);
  const periodo = url.periodo || '30';
  const { de, ate } = intervalo(periodo, url.de, url.ate);
  const filtros = { de, ate, departamentoId: url.departamentoId, categoriaId: url.categoriaId, responsavelId: url.responsavelId, prioridade: url.prioridade, origem: url.origem, setor: url.setor };
  const chave = JSON.stringify(filtros);

  const { dados, erro, carregando, recarregar } = usarDados((sinal) => api(`/relatorios/painel${consulta(filtros)}`, { sinal }), [chave]);
  const cadastros = usarDados(
    async (sinal) => {
      const [departamentos, categorias, equipe] = await Promise.all([
        api('/cadastros/departamentos', { sinal }),
        api(`/cadastros/categorias${consulta({ departamentoId: url.departamentoId })}`, { sinal }),
        url.departamentoId ? api(`/cadastros/departamentos/${url.departamentoId}/equipe`, { sinal }) : Promise.resolve([]),
      ]);
      return { departamentos, categorias, equipe };
    },
    [url.departamentoId],
  );

  function alterar(mudancas) {
    const novo = new URLSearchParams(parametros);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v === '' || v === undefined || v === null) novo.delete(k);
      else novo.set(k, String(v));
    }
    setParametros(novo, { replace: true });
  }
  const filtrosAtivos = ['departamentoId', 'categoriaId', 'responsavelId', 'prioridade', 'origem', 'setor'].some((k) => url[k]) || periodo !== '30';
  const nomeSetor = url.setor;

  const listaChamados = (extra) => `/chamados${consulta({ escopo: 'equipe', departamentoId: url.departamentoId, categoriaId: url.categoriaId, responsavelId: url.responsavelId, prioridade: url.prioridade, origem: url.origem, ...extra })}`;

  return (
    <div className="pagina pagina-larga">
      <CabecalhoPagina
        titulo="Painel de indicadores"
        subtitulo="SLA, tempos de atendimento e volume por departamento, categoria e responsável — o que antes era montado no Planner."
        acoes={
          <>
            <Botao variante="fantasma" icone={RefreshCw} carregando={carregando && Boolean(dados)} onClick={recarregar}>
              Atualizar
            </Botao>
            <MenuExportar filtros={filtros} />
          </>
        }
      />

      <form className="barra-filtros" role="search" aria-label="Filtros do painel" onSubmit={(e) => e.preventDefault()}>
        <label className="filtro">
          <span>Período</span>
          <select value={periodo} onChange={(e) => alterar({ periodo: e.target.value === '30' ? '' : e.target.value, de: '', ate: '' })}>
            {PERIODOS.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </label>
        {periodo === 'personalizado' && (
          <>
            <label className="filtro">
              <span>De</span>
              <input type="date" value={de} max={ate} onChange={(e) => alterar({ de: e.target.value })} />
            </label>
            <label className="filtro">
              <span>Até</span>
              <input type="date" value={ate} min={de} max={hojeIso()} onChange={(e) => alterar({ ate: e.target.value })} />
            </label>
          </>
        )}
        <label className="filtro">
          <span>Departamento</span>
          <select value={url.departamentoId} onChange={(e) => alterar({ departamentoId: e.target.value, categoriaId: '', responsavelId: '' })}>
            <option value="">Todos</option>
            {cadastros.dados?.departamentos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="filtro">
          <span>Categoria</span>
          <select value={url.categoriaId} onChange={(e) => alterar({ categoriaId: e.target.value })}>
            <option value="">Todas</option>
            {cadastros.dados?.categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {url.departamentoId ? c.nome : `${c.departamentoNome} › ${c.nome}`}
              </option>
            ))}
          </select>
        </label>
        <label className="filtro">
          <span>Responsável</span>
          <select value={url.responsavelId} onChange={(e) => alterar({ responsavelId: e.target.value })}>
            <option value="">Todos</option>
            <option value="nenhum">Sem responsável</option>
            {cadastros.dados?.equipe.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
            {url.responsavelId && url.responsavelId !== 'nenhum' && !cadastros.dados?.equipe.some((u) => String(u.id) === url.responsavelId) && (
              <option value={url.responsavelId}>{dados?.porResponsavel.find((r) => String(r.chave) === url.responsavelId)?.rotulo ?? 'Selecionado'}</option>
            )}
          </select>
        </label>
        <label className="filtro">
          <span>Prioridade</span>
          <select value={url.prioridade} onChange={(e) => alterar({ prioridade: e.target.value })}>
            <option value="">Todas</option>
            {Object.entries(PRIORIDADES).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="filtro">
          <span>Origem</span>
          <select value={url.origem} onChange={(e) => alterar({ origem: e.target.value })}>
            <option value="">Todas</option>
            {Object.entries(ORIGENS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        {nomeSetor && (
          <span className="chip chip-filtro">
            Setor: {nomeSetor}
            <button type="button" className="botao-icone" aria-label="Remover filtro de setor" onClick={() => alterar({ setor: '' })}>
              <X size={14} aria-hidden="true" />
            </button>
          </span>
        )}
        {filtrosAtivos && (
          <Botao variante="fantasma" tamanho="pequeno" icone={FilterX} onClick={() => setParametros(new URLSearchParams(), { replace: true })}>
            Limpar filtros
          </Botao>
        )}
      </form>

      {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
      {!dados && !erro && <Carregando texto="Calculando indicadores…" />}

      {dados && (
        <div className={carregando ? 'painel atualizando' : 'painel'} aria-busy={carregando || undefined}>
          <p className="painel-periodo">
            Chamados abertos de <strong>{dataIso(dados.periodo.de)}</strong> a <strong>{dataIso(dados.periodo.ate)}</strong> ({numero(dados.periodo.dias)}{' '}
            {dados.periodo.dias === 1 ? 'dia' : 'dias'}). Tempos em horas úteis do expediente. Atualizado {relativo(dados.geradoEm)}.
          </p>

          <div className="indicadores">
            <Indicador
              rotulo="Abertos no período"
              valor={numero(dados.resumo.total)}
              detalhe={`${numero(dados.resumo.emAberto)} ainda em aberto · ${numero(dados.resumo.concluidos)} concluídos`}
              dica="Chamados criados entre as datas do filtro, pelo portal ou por e-mail."
            />
            <Indicador
              rotulo="Fila em aberto agora"
              valor={numero(dados.backlog.total)}
              detalhe={`${numero(dados.backlog.semResponsavel)} sem responsável`}
              dica="Todos os chamados não finalizados neste momento, de qualquer data."
              link={{ para: listaChamados({ status: 'ABERTOS', ordenar: 'prazo' }), texto: 'Ver fila' }}
            />
            <Indicador
              rotulo="Atrasados agora"
              valor={numero(dados.backlog.atrasados)}
              situacao={dados.backlog.atrasados > 0 ? { tipo: 'critico', texto: 'Prazo de solução vencido' } : { tipo: 'bom', texto: 'Nenhum chamado atrasado' }}
              link={dados.backlog.atrasados > 0 ? { para: listaChamados({ status: 'ABERTOS', atrasados: '1', ordenar: 'prazo' }), texto: 'Ver atrasados' } : undefined}
            />
            <Indicador
              rotulo="SLA de 1ª resposta"
              valor={percentual(dados.resumo.slaPrimeiraResposta.percentual)}
              detalhe={`${numero(dados.resumo.slaPrimeiraResposta.cumpridos)} no prazo · ${numero(dados.resumo.slaPrimeiraResposta.violados)} fora`}
              dica="Percentual de chamados respondidos dentro do prazo de 1ª resposta da prioridade (ou da categoria)."
            />
            <Indicador
              rotulo="SLA de solução"
              valor={percentual(dados.resumo.slaResolucao.percentual)}
              detalhe={`${numero(dados.resumo.slaResolucao.cumpridos)} no prazo · ${numero(dados.resumo.slaResolucao.violados)} fora`}
              dica="Percentual de chamados concluídos dentro do prazo de solução. Chamados em aberto já vencidos contam como fora do prazo."
            />
            <Indicador
              rotulo="Tempo médio de 1ª resposta"
              valor={horas(dados.resumo.mediaHorasPrimeiraResposta)}
              detalhe={`Mediana ${horas(dados.resumo.medianaHorasPrimeiraResposta)}`}
              dica="Da abertura até a primeira resposta da equipe, em horas úteis."
            />
            <Indicador
              rotulo="Tempo médio de solução"
              valor={horas(dados.resumo.mediaHorasResolucao)}
              detalhe={`Mediana ${horas(dados.resumo.medianaHorasResolucao)} · execução ${horas(dados.resumo.mediaHorasExecucao)}`}
              dica="Solução: da abertura até a conclusão. Execução: do início do atendimento até a conclusão. Em horas úteis."
            />
            <Indicador
              rotulo="Reabertura"
              valor={percentual(dados.resumo.taxaReabertura)}
              detalhe={`${numero(dados.resumo.reabertos)} ${dados.resumo.reabertos === 1 ? 'chamado reaberto' : 'chamados reabertos'}`}
              dica="Chamados finalizados que voltaram a ser atendidos, sobre o total de finalizados do período."
            />
          </div>

          <CartaoGrafico
            titulo="Situação dos chamados do período"
            subtitulo="Mesmo agrupamento do gráfico de status do Planner. Atrasado = em aberto com o prazo de solução vencido."
            tabela={
              <TabelaDados
                colunas={[
                  { chave: 'rotulo', rotulo: 'Situação' },
                  { chave: 'qtde', rotulo: 'Chamados', numerica: true, formatar: numero },
                  { chave: 'share', rotulo: 'Participação', numerica: true, formatar: (_, l) => participacao(l.qtde, dados.resumo.total) },
                ]}
                linhas={dados.progresso}
                rodape={{ rotulo: 'Total', qtde: dados.resumo.total, share: '100%' }}
              />
            }
          >
            <BarraSegmentada partes={PROGRESSO.map((p) => ({ ...p, valor: dados.progresso.find((x) => x.chave === p.chave)?.qtde ?? 0 }))} />
          </CartaoGrafico>

          <div className="grade-painel">
            <CartaoGrafico
              className="largura-2"
              titulo={`Abertos x concluídos ${GRANULARIDADE[dados.periodo.granularidade]}`}
              subtitulo="Concluídos contam na data de conclusão, mesmo que o chamado tenha sido aberto antes do período."
              tabela={
                <TabelaDados
                  colunas={[
                    { chave: 'periodoLongo', rotulo: 'Período' },
                    { chave: 'abertos', rotulo: 'Abertos', numerica: true, formatar: numero },
                    { chave: 'concluidos', rotulo: 'Concluídos', numerica: true, formatar: numero },
                  ]}
                  linhas={dados.serie.map((p) => ({ ...p, periodoLongo: rotuloDoPeriodo(p, dados.periodo.granularidade) }))}
                  rodape={{ periodoLongo: 'Total', abertos: dados.serie.reduce((s, p) => s + p.abertos, 0), concluidos: dados.serie.reduce((s, p) => s + p.concluidos, 0) }}
                />
              }
            >
              <GraficoLinhas
                rotulos={dados.serie.map((p) => p.rotulo)}
                rotuloLongo={(_, i) => rotuloDoPeriodo(dados.serie[i], dados.periodo.granularidade)}
                series={Object.entries(SERIES_TEMPO).map(([chaveSerie, s]) => ({ chave: chaveSerie, rotulo: s.rotulo, cor: s.cor, valores: dados.serie.map((p) => p[chaveSerie]) }))}
                descricao={`Chamados abertos e concluídos ${GRANULARIDADE[dados.periodo.granularidade]}, de ${dataIso(dados.periodo.de)} a ${dataIso(dados.periodo.ate)}.`}
              />
            </CartaoGrafico>

            <CartaoGrafico
              titulo="Fila em aberto: idade"
              subtitulo="Há quanto tempo os chamados não finalizados estão abertos (independe do período)."
              tabela={<TabelaDados colunas={[{ chave: 'faixa', rotulo: 'Idade' }, { chave: 'qtde', rotulo: 'Chamados', numerica: true, formatar: numero }]} linhas={dados.backlog.idade} />}
            >
              <dl className="mini-numeros">
                <div>
                  <dt>Novos</dt>
                  <dd>{numero(dados.backlog.novos)}</dd>
                </div>
                <div>
                  <dt>Em andamento</dt>
                  <dd>{numero(dados.backlog.emAndamento)}</dd>
                </div>
                <div>
                  <dt>Aguardando</dt>
                  <dd>{numero(dados.backlog.aguardando)}</dd>
                </div>
              </dl>
              <BarrasHorizontais
                dobrar={false}
                vazio="Nenhum chamado em aberto."
                itens={dados.backlog.idade.map((f, i) => ({ chave: f.faixa, rotulo: f.faixa, valor: f.qtde, cor: RAMPA_IDADE[i] }))}
              />
            </CartaoGrafico>

            <CartaoGrafico
              className="largura-2"
              titulo="Por departamento"
              subtitulo="Chamados do período por situação (como o gráfico por bucket do Planner). Clique para filtrar."
              tabela={<TabelaMetricas grupos={dados.porDepartamento} primeira="Departamento" />}
            >
              <BarrasEmpilhadas linhas={paraPilhas(dados.porDepartamento)} series={PROGRESSO} aoEscolher={(l) => alterar({ departamentoId: l.chave, categoriaId: '', responsavelId: '' })} />
            </CartaoGrafico>

            <CartaoGrafico titulo="Por prioridade" subtitulo="Da mais urgente para a mais baixa (tom mais intenso = mais urgente). Clique para filtrar." tabela={<TabelaMetricas grupos={dados.porPrioridade} primeira="Prioridade" />}>
              <BarrasHorizontais
                dobrar={false}
                itens={dados.porPrioridade.map((g) => ({ chave: g.chave, rotulo: g.rotulo, valor: g.total, cor: RAMPA_PRIORIDADE[g.chave], detalhes: detalhesDoGrupo(g) }))}
                aoEscolher={(i) => alterar({ prioridade: i.chave })}
              />
            </CartaoGrafico>

            <CartaoGrafico
              className="largura-2"
              titulo="Por responsável"
              subtitulo="Carga e andamento de cada técnico (como o gráfico por membro do Planner). Clique para filtrar."
              tabela={<TabelaMetricas grupos={dados.porResponsavel} primeira="Responsável" />}
            >
              <BarrasEmpilhadas linhas={paraPilhas(dados.porResponsavel)} series={PROGRESSO} aoEscolher={(l) => alterar({ responsavelId: l.chave === 'nenhum' ? 'nenhum' : l.chave })} />
            </CartaoGrafico>

            <CartaoGrafico titulo="Por origem" subtitulo="Portal ou e-mail para a WTI (Outlook)." tabela={<TabelaMetricas grupos={dados.porOrigem} primeira="Origem" />}>
              <BarrasHorizontais
                itens={dados.porOrigem.map((g) => ({ chave: g.chave, rotulo: g.rotulo, valor: g.total, detalhes: detalhesDoGrupo(g) }))}
                aoEscolher={(i) => alterar({ origem: i.chave })}
              />
            </CartaoGrafico>

            <CartaoGrafico
              className="largura-2"
              titulo="Por categoria"
              subtitulo="As 8 com mais chamados; as demais somadas em “Outros”. Clique para filtrar."
              tabela={<TabelaMetricas grupos={dados.porCategoria.map((g) => ({ ...g, rotulo: `${g.extra} › ${g.rotulo}` }))} primeira="Categoria" />}
            >
              <BarrasHorizontais
                itens={dados.porCategoria.map((g) => ({
                  chave: g.chave,
                  rotulo: url.departamentoId ? g.rotulo : `${g.rotulo} (${g.extra})`,
                  valor: g.total,
                  detalhes: detalhesDoGrupo(g),
                }))}
                aoEscolher={(i) => alterar({ categoriaId: i.chave })}
              />
            </CartaoGrafico>

            <CartaoGrafico titulo="Por setor solicitante" subtitulo="Setores que mais abrem chamados." tabela={<TabelaMetricas grupos={dados.porSetor} primeira="Setor" />}>
              <BarrasHorizontais
                itens={dados.porSetor.map((g) => ({ chave: g.chave, rotulo: g.rotulo, valor: g.total, detalhes: detalhesDoGrupo(g), semFiltro: g.chave === 'Não informado' }))}
                aoEscolher={(i) => alterar({ setor: i.chave })}
              />
            </CartaoGrafico>
          </div>

          <section className="cartao" aria-labelledby="titulo-atrasados">
            <header className="cartao-grafico-cabecalho">
              <div>
                <h2 id="titulo-atrasados">Mais atrasados agora</h2>
                <p className="cartao-grafico-subtitulo">Os 10 chamados em aberto com o prazo de solução vencido há mais tempo.</p>
              </div>
              {dados.backlog.atrasados > 0 && (
                <Link className="botao botao-fantasma botao-pequeno" to={listaChamados({ status: 'ABERTOS', atrasados: '1', ordenar: 'prazo' })}>
                  Ver todos ({numero(dados.backlog.atrasados)})
                </Link>
              )}
            </header>
            {dados.backlog.maisAtrasados.length === 0 ? (
              <p className="grafico-vazio">Nenhum chamado atrasado.</p>
            ) : (
              <div className="tabela-rolagem">
                <table className="tabela tabela-responsiva">
                  <thead>
                    <tr>
                      <th scope="col">Nº</th>
                      <th scope="col">Chamado</th>
                      <th scope="col">Responsável</th>
                      <th scope="col">Prioridade</th>
                      <th scope="col">Situação</th>
                      <th scope="col">Prazo de solução</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dados.backlog.maisAtrasados.map((c) => (
                      <tr key={c.id}>
                        <td data-rotulo="Nº">#{c.id}</td>
                        <td data-rotulo="Chamado">
                          <Link to={`/chamados/${c.id}`} className="link-chamado">
                            {c.titulo}
                          </Link>
                          <span className="texto-suave">{c.departamento}</span>
                        </td>
                        <td data-rotulo="Responsável">{c.responsavel ?? <span className="texto-suave">Não atribuído</span>}</td>
                        <td data-rotulo="Prioridade">
                          <ChipPrioridade prioridade={c.prioridade} />
                        </td>
                        <td data-rotulo="Situação">
                          <ChipStatus status={c.status} />
                        </td>
                        <td data-rotulo="Prazo de solução">
                          {dataHora(c.prazoResolucao)}
                          <span className="texto-suave"> · venceu {relativo(c.prazoResolucao)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function rotuloDoPeriodo(ponto, granularidade) {
  if (!ponto) return '';
  if (granularidade === 'dia') return dataIso(ponto.chave);
  if (granularidade === 'semana') return `Semana de ${dataIso(ponto.chave)}`;
  return ponto.rotulo;
}
