/**
 * Relatório gerencial em PDF (paisagem): indicadores, agrupamentos no estilo do Planner e a lista de chamados.
 */
import { cartoesIndicadores, CORES, criarDocumento, gradeDeCampos, paragrafo, tabela, tituloSecao } from '../../lib/pdf.js';

const LIMITE_LINHAS = 500;
const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const h = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} h`);
const corPct = (v) => (v === null || v === undefined ? CORES.suave : v >= 90 ? CORES.verde : v >= 75 ? CORES.ambar : CORES.vermelho);

const colunasGrupo = (titulo, { comExtra = false } = {}) => [
  { titulo, largura: comExtra ? 3.2 : 4, valor: (g) => g.rotulo, negrito: true },
  ...(comExtra ? [{ titulo: 'Departamento', largura: 2.4, valor: (g) => g.extra }] : []),
  { titulo: 'Total', largura: 1, alinhamento: 'right', valor: (g) => g.total },
  { titulo: 'Não iniciados', largura: 1.3, alinhamento: 'right', valor: (g) => g.naoIniciados },
  { titulo: 'Em andamento', largura: 1.3, alinhamento: 'right', valor: (g) => g.emAndamento },
  { titulo: 'Atrasados', largura: 1.2, alinhamento: 'right', valor: (g) => g.atrasados, cor: (g) => (g.atrasados ? CORES.vermelho : CORES.texto) },
  { titulo: 'Concluídos', largura: 1.2, alinhamento: 'right', valor: (g) => g.concluidos },
  { titulo: 'SLA 1ª resp.', largura: 1.3, alinhamento: 'right', valor: (g) => pct(g.slaPrimeiraResposta.percentual), cor: (g) => corPct(g.slaPrimeiraResposta.percentual) },
  { titulo: 'SLA solução', largura: 1.3, alinhamento: 'right', valor: (g) => pct(g.slaResolucao.percentual), cor: (g) => corPct(g.slaResolucao.percentual) },
  { titulo: 'Média solução (h úteis)', largura: 1.6, alinhamento: 'right', valor: (g) => h(g.mediaHorasResolucao) },
];

/**
 * @param {object} dados { indicadores, chamados (linhas da view), filtros: [{rotulo, valor}], geradoPor }
 */
export async function gerarPdfRelatorio({ indicadores, chamados, filtros, geradoPor }) {
  const periodo = filtros.find((f) => f.rotulo === 'Período de abertura')?.valor;
  const { doc, concluir } = criarDocumento({
    titulo: 'Relatório de chamados',
    subtitulo: periodo ? `Abertos de ${periodo}` : 'Todos os períodos',
    paisagem: true,
    geradoPor,
  });
  const r = indicadores.resumo;

  tituloSecao(doc, 'Filtros aplicados');
  gradeDeCampos(doc, filtros, { colunas: 4 });

  tituloSecao(doc, 'Indicadores');
  cartoesIndicadores(doc, [
    { rotulo: 'Chamados', valor: String(r.total), detalhe: `${r.emAberto} em aberto` },
    { rotulo: 'Concluídos', valor: String(r.concluidos), detalhe: `${r.cancelados} cancelado(s)`, cor: CORES.verde },
    { rotulo: 'Atrasados', valor: String(r.atrasados), detalhe: `${r.concluidosComAtraso} concluído(s) com atraso`, cor: CORES.vinho },
    { rotulo: 'SLA 1ª resposta', valor: pct(r.slaPrimeiraResposta.percentual), detalhe: `${r.slaPrimeiraResposta.violados} violado(s)`, cor: corPct(r.slaPrimeiraResposta.percentual) },
    { rotulo: 'SLA de solução', valor: pct(r.slaResolucao.percentual), detalhe: `${r.slaResolucao.violados} violado(s)`, cor: corPct(r.slaResolucao.percentual) },
    { rotulo: 'Média de solução', valor: h(r.mediaHorasResolucao), detalhe: `mediana ${h(r.medianaHorasResolucao)}`, cor: CORES.cinza },
    { rotulo: 'Reabertos', valor: String(r.reabertos), detalhe: r.taxaReabertura !== null ? `${pct(r.taxaReabertura)} dos finalizados` : '', cor: CORES.cinza },
  ]);

  tituloSecao(doc, 'Progresso (mesmo agrupamento do Microsoft Planner)');
  const totalProgresso = indicadores.progresso.reduce((a, p) => a + p.qtde, 0);
  tabela(
    doc,
    [
      { titulo: 'Situação', largura: 3, valor: (p) => p.rotulo, negrito: true },
      { titulo: 'Quantidade', largura: 1.2, alinhamento: 'right', valor: (p) => p.qtde },
      { titulo: '% do total', largura: 1.2, alinhamento: 'right', valor: (p) => (totalProgresso ? pct(Math.round((p.qtde / totalProgresso) * 1000) / 10) : '—') },
      { titulo: '', largura: 6, valor: () => '' },
    ],
    indicadores.progresso,
  );

  tituloSecao(doc, 'Por departamento');
  tabela(doc, colunasGrupo('Departamento'), indicadores.porDepartamento);
  tituloSecao(doc, 'Por categoria');
  tabela(doc, colunasGrupo('Categoria', { comExtra: true }), indicadores.porCategoria);
  tituloSecao(doc, 'Por responsável');
  tabela(doc, colunasGrupo('Responsável'), indicadores.porResponsavel);
  tituloSecao(doc, 'Por setor solicitante');
  tabela(doc, colunasGrupo('Setor'), indicadores.porSetor);
  tituloSecao(doc, 'Por prioridade');
  tabela(doc, colunasGrupo('Prioridade'), indicadores.porPrioridade);
  tituloSecao(doc, 'Por origem');
  tabela(doc, colunasGrupo('Origem'), indicadores.porOrigem);

  doc.addPage();
  doc.y = doc.page.margins.top;
  tituloSecao(doc, `Chamados (${chamados.length})`);
  if (chamados.length > LIMITE_LINHAS) {
    paragrafo(doc, `Exibindo os ${LIMITE_LINHAS} mais recentes. Para a lista completa, exporte em Excel ou CSV.`, { cor: CORES.suave, tamanho: 8 });
    doc.moveDown(0.4);
  }
  tabela(
    doc,
    [
      { titulo: 'Nº', largura: 0.8, valor: (c) => `#${c.Numero}`, negrito: true },
      { titulo: 'Título', largura: 5, valor: (c) => c.Titulo },
      { titulo: 'Departamento / categoria', largura: 3.2, valor: (c) => `${c.Departamento} › ${c.Categoria}` },
      { titulo: 'Prioridade', largura: 1.4, valor: (c) => c.PrioridadeDescricao },
      { titulo: 'Situação', largura: 1.6, valor: (c) => c.ProgressoPlanner, cor: (c) => (c.ProgressoPlanner === 'Atrasado' ? CORES.vermelho : CORES.texto) },
      { titulo: 'Solicitante', largura: 2.6, valor: (c) => `${c.Solicitante}${c.SetorSolicitante ? ` (${c.SetorSolicitante})` : ''}` },
      { titulo: 'Responsável', largura: 2.2, valor: (c) => c.Responsavel },
      { titulo: 'Aberto em', largura: 1.8, valor: (c) => formatarLocal(c.CriadoEm) },
      { titulo: 'Concluído em', largura: 1.8, valor: (c) => formatarLocal(c.ConcluidoEm) },
      {
        titulo: 'SLA solução',
        largura: 1.4,
        valor: (c) => (c.Status === 'CANCELADO' ? '—' : c.SlaResolucaoCumprido === null || c.SlaResolucaoCumprido === undefined ? 'No prazo' : Number(c.SlaResolucaoCumprido) === 1 ? 'Cumprido' : 'Violado'),
        cor: (c) => (Number(c.SlaResolucaoCumprido) === 0 && c.SlaResolucaoCumprido !== null ? CORES.vermelho : CORES.texto),
      },
    ],
    chamados.slice(0, LIMITE_LINHAS),
    { tamanhoFonte: 7.5, vazio: 'Nenhum chamado encontrado com os filtros aplicados.' },
  );

  return concluir();
}

/** As datas da view já estão no horário de Brasília: formata sem converter de novo. */
function formatarLocal(valor) {
  if (!valor) return '';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

