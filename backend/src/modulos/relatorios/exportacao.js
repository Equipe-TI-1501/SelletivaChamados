/**
 * Exportação de chamados e indicadores: CSV (Excel pt-BR ou Power BI) e Excel (.xlsx com várias abas).
 * As colunas espelham a view dbo.vw_PowerBI_Chamados — o mesmo conteúdo que o Power BI lê direto do banco.
 */
import ExcelJS from 'exceljs';
import { gerarCsv } from '../../lib/csv.js';
import { formatarDataHora, WTI_STATUS } from '../../lib/formatos.js';

export const COLUNAS_CHAMADOS = [
  { chave: 'Numero', titulo: 'Nº', tipo: 'inteiro', largura: 8 },
  { chave: 'Titulo', titulo: 'Título', largura: 42 },
  { chave: 'Departamento', titulo: 'Departamento', largura: 18 },
  { chave: 'Categoria', titulo: 'Categoria', largura: 22 },
  { chave: 'StatusDescricao', titulo: 'Status', largura: 14 },
  { chave: 'ProgressoPlanner', titulo: 'Progresso (Planner)', largura: 15 },
  { chave: 'PrioridadeDescricao', titulo: 'Prioridade', largura: 12 },
  { chave: 'OrigemDescricao', titulo: 'Origem', largura: 16 },
  { chave: 'Solicitante', titulo: 'Solicitante', largura: 24 },
  { chave: 'SolicitanteEmail', titulo: 'E-mail do solicitante', largura: 30 },
  { chave: 'SetorSolicitante', titulo: 'Setor do solicitante', largura: 20 },
  { chave: 'Responsavel', titulo: 'Responsável', largura: 22 },
  { chave: 'ConcluidoPor', titulo: 'Concluído por', largura: 22 },
  { chave: 'CriadoEm', titulo: 'Aberto em', tipo: 'datahora', largura: 17 },
  { chave: 'DataCriacao', titulo: 'Data de abertura', tipo: 'data', largura: 13 },
  { chave: 'DataOcorrencia', titulo: 'Data da ocorrência', tipo: 'datahora', largura: 17 },
  { chave: 'PrimeiraRespostaEm', titulo: '1ª resposta em', tipo: 'datahora', largura: 17 },
  { chave: 'IniciadoEm', titulo: 'Iniciado em', tipo: 'datahora', largura: 17 },
  { chave: 'ConcluidoEm', titulo: 'Concluído em', tipo: 'datahora', largura: 17 },
  { chave: 'DataConclusao', titulo: 'Data de conclusão', tipo: 'data', largura: 13 },
  { chave: 'CanceladoEm', titulo: 'Cancelado em', tipo: 'datahora', largura: 17 },
  { chave: 'PrazoPrimeiraResposta', titulo: 'Prazo da 1ª resposta', tipo: 'datahora', largura: 17 },
  { chave: 'PrazoResolucao', titulo: 'Prazo de solução', tipo: 'datahora', largura: 17 },
  { chave: 'HorasUteisPrimeiraResposta', titulo: 'Horas úteis até a 1ª resposta', tipo: 'decimal', largura: 13 },
  { chave: 'HorasUteisResolucao', titulo: 'Horas úteis de solução', tipo: 'decimal', largura: 13 },
  { chave: 'HorasUteisExecucao', titulo: 'Horas úteis de execução', tipo: 'decimal', largura: 13 },
  { chave: 'HorasCorridasResolucao', titulo: 'Horas corridas de solução', tipo: 'decimal', largura: 13 },
  { chave: 'IdadeDias', titulo: 'Idade (dias)', tipo: 'decimal', largura: 10 },
  { chave: 'SlaPrimeiraRespostaCumprido', titulo: 'SLA 1ª resposta cumprido', tipo: 'booleano', largura: 12 },
  { chave: 'SlaResolucaoCumprido', titulo: 'SLA de solução cumprido', tipo: 'booleano', largura: 12 },
  { chave: 'Atrasado', titulo: 'Atrasado', tipo: 'booleano', largura: 10 },
  { chave: 'ConcluidoComAtraso', titulo: 'Concluído com atraso', tipo: 'booleano', largura: 12 },
  { chave: 'WtiEnvioStatus', titulo: 'Situação na WTI', largura: 18, mapa: WTI_STATUS },
  { chave: 'WtiNumeroChamado', titulo: 'Nº na WTI', largura: 12 },
  { chave: 'SincronizadoPlanner', titulo: 'Sincronizado no Planner', tipo: 'booleano', largura: 12 },
  { chave: 'QtdeComentarios', titulo: 'Comentários', tipo: 'inteiro', largura: 11 },
  { chave: 'QtdeAnexos', titulo: 'Anexos', tipo: 'inteiro', largura: 9 },
  { chave: 'QtdeReaberturas', titulo: 'Reaberturas', tipo: 'inteiro', largura: 11 },
  { chave: 'Descricao', titulo: 'Descrição', largura: 60 },
];

const ROTULO_STATUS = { NOVO: 'Novo', EM_ANDAMENTO: 'Em andamento', AGUARDANDO: 'Aguardando', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado' };

export const COLUNAS_HISTORICO = [
  { chave: 'Numero', titulo: 'Nº do chamado', tipo: 'inteiro', largura: 12 },
  { chave: 'StatusAnterior', titulo: 'Status anterior', largura: 16, mapa: ROTULO_STATUS },
  { chave: 'StatusNovo', titulo: 'Novo status', largura: 16, mapa: ROTULO_STATUS },
  { chave: 'AlteradoPor', titulo: 'Alterado por', largura: 24 },
  { chave: 'AlteradoEm', titulo: 'Alterado em', tipo: 'datahora', largura: 17 },
  { chave: 'MinutosNoStatusAnterior', titulo: 'Minutos no status anterior', tipo: 'inteiro', largura: 14 },
];

/** Colunas das abas agrupadas (por departamento, categoria, responsável...). */
const colunasAgrupadas = (tituloDimensao, comExtra = false) => [
  { chave: 'rotulo', titulo: tituloDimensao, largura: 28 },
  ...(comExtra ? [{ chave: 'extra', titulo: 'Departamento', largura: 20 }] : []),
  { chave: 'total', titulo: 'Total', tipo: 'inteiro', largura: 9 },
  { chave: 'naoIniciados', titulo: 'Não iniciados', tipo: 'inteiro', largura: 11 },
  { chave: 'emAndamento', titulo: 'Em andamento', tipo: 'inteiro', largura: 11 },
  { chave: 'atrasados', titulo: 'Atrasados', tipo: 'inteiro', largura: 10 },
  { chave: 'concluidos', titulo: 'Concluídos', tipo: 'inteiro', largura: 10 },
  { chave: 'cancelados', titulo: 'Cancelados', tipo: 'inteiro', largura: 10 },
  { chave: 'sla1', titulo: 'SLA 1ª resposta (%)', tipo: 'decimal', largura: 12 },
  { chave: 'sla2', titulo: 'SLA de solução (%)', tipo: 'decimal', largura: 12 },
  { chave: 'mediaHorasPrimeiraResposta', titulo: 'Média h úteis 1ª resposta', tipo: 'decimal', largura: 13 },
  { chave: 'mediaHorasResolucao', titulo: 'Média h úteis de solução', tipo: 'decimal', largura: 13 },
  { chave: 'mediaHorasExecucao', titulo: 'Média h úteis de execução', tipo: 'decimal', largura: 13 },
];

const achatarGrupo = (g) => ({ ...g, sla1: g.slaPrimeiraResposta?.percentual ?? null, sla2: g.slaResolucao?.percentual ?? null });

/* ---------------- CSV ---------------- */

export function csvChamados(linhas, formato) {
  return gerarCsv(COLUNAS_CHAMADOS, linhas, formato);
}

export function csvHistorico(linhas, formato) {
  return gerarCsv(COLUNAS_HISTORICO, linhas, formato);
}

/* ---------------- Excel ---------------- */

const VERMELHO = 'FFAB322B';
const VINHO = 'FF870102';
const FORMATO_NUMERICO = { datahora: 'dd/mm/yyyy hh:mm', data: 'dd/mm/yyyy', inteiro: '0', decimal: '0.00' };

function valorCelula(valor, coluna) {
  if (valor === null || valor === undefined) return null;
  if (coluna.tipo === 'booleano') return Number(valor) === 1 || valor === true ? 'Sim' : 'Não';
  if (coluna.mapa) return coluna.mapa[valor] ?? valor;
  if (typeof valor === 'string' && valor.length > 32000) return `${valor.slice(0, 32000)}…`; // limite de célula do Excel
  return valor;
}

/** Aba com uma Tabela do Excel (ideal para Power BI: Obter dados > Pasta de trabalho do Excel > Tabela). */
function adicionarAbaTabela(wb, nomeAba, nomeTabela, colunas, linhas) {
  const ws = wb.addWorksheet(nomeAba, { views: [{ state: 'frozen', ySplit: 1 }] });
  colunas.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.largura ?? 14;
  });
  const valores = linhas.map((l) => colunas.map((c) => valorCelula(l[c.chave], c)));
  ws.addTable({
    name: nomeTabela,
    ref: 'A1',
    headerRow: true,
    style: { theme: 'TableStyleLight1', showRowStripes: true },
    columns: colunas.map((c) => ({ name: c.titulo, filterButton: true })),
    rows: valores.length ? valores : [colunas.map(() => null)],
  });
  colunas.forEach((c, i) => {
    const formato = FORMATO_NUMERICO[c.tipo];
    if (!formato) return;
    ws.getColumn(i + 1).eachCell({ includeEmpty: false }, (celula, linha) => {
      if (linha > 1) celula.numFmt = formato;
    });
  });
  const cabecalho = ws.getRow(1);
  cabecalho.height = 32;
  cabecalho.eachCell((celula) => {
    celula.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    celula.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VINHO } };
    celula.alignment = { vertical: 'middle', wrapText: true };
  });
  return ws;
}

const fmtPct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const fmtHoras = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} h`);

/**
 * Pasta de trabalho completa: Resumo, Chamados, Histórico de status e abas por dimensão.
 * @param {object} dados { chamados, historico, indicadores, filtros: [{rotulo, valor}], geradoPor }
 */
export async function gerarXlsx({ chamados, historico, indicadores, filtros = [], geradoPor = '' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Central de Chamados Selletiva';
  wb.company = 'Selletiva Seguros';
  wb.title = 'Relatório de chamados';
  wb.created = new Date();

  const resumo = wb.addWorksheet('Resumo', { properties: { tabColor: { argb: VERMELHO } }, views: [{ showGridLines: false }] });
  resumo.getColumn(1).width = 42;
  resumo.getColumn(2).width = 48;
  resumo.mergeCells('A1:B1');
  resumo.getCell('A1').value = 'Central de Chamados Selletiva — Relatório de chamados';
  resumo.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  resumo.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERMELHO } };
  resumo.getRow(1).height = 30;
  resumo.getCell('A2').value = `Gerado em ${formatarDataHora(new Date())}${geradoPor ? ` por ${geradoPor}` : ''}`;
  resumo.getCell('A2').font = { italic: true, color: { argb: 'FF6E6A6A' } };

  let linha = 4;
  const secao = (titulo) => {
    resumo.getCell(`A${linha}`).value = titulo;
    resumo.getCell(`A${linha}`).font = { bold: true, size: 12, color: { argb: VINHO } };
    linha++;
  };
  const par = (rotulo, valor) => {
    resumo.getCell(`A${linha}`).value = rotulo;
    resumo.getCell(`B${linha}`).value = valor;
    resumo.getCell(`B${linha}`).alignment = { horizontal: 'left' };
    resumo.getCell(`A${linha}`).border = { bottom: { style: 'hair', color: { argb: 'FFE6DEDE' } } };
    resumo.getCell(`B${linha}`).border = { bottom: { style: 'hair', color: { argb: 'FFE6DEDE' } } };
    linha++;
  };

  secao('Filtros aplicados');
  for (const f of filtros) par(f.rotulo, f.valor);
  linha++;

  const r = indicadores.resumo;
  secao('Indicadores');
  par('Chamados', r.total);
  par('Em aberto (não iniciados + em andamento + atrasados)', r.emAberto);
  par('Atrasados (em aberto e com prazo vencido)', r.atrasados);
  par('Concluídos', r.concluidos);
  par('Concluídos com atraso', r.concluidosComAtraso);
  par('Cancelados', r.cancelados);
  par('SLA de 1ª resposta cumprido', `${fmtPct(r.slaPrimeiraResposta.percentual)} (${r.slaPrimeiraResposta.cumpridos} de ${r.slaPrimeiraResposta.cumpridos + r.slaPrimeiraResposta.violados})`);
  par('SLA de solução cumprido', `${fmtPct(r.slaResolucao.percentual)} (${r.slaResolucao.cumpridos} de ${r.slaResolucao.cumpridos + r.slaResolucao.violados})`);
  par('Tempo médio até a 1ª resposta (horas úteis)', fmtHoras(r.mediaHorasPrimeiraResposta));
  par('Mediana até a 1ª resposta (horas úteis)', fmtHoras(r.medianaHorasPrimeiraResposta));
  par('Tempo médio de solução (horas úteis)', fmtHoras(r.mediaHorasResolucao));
  par('Mediana de solução (horas úteis)', fmtHoras(r.medianaHorasResolucao));
  par('Tempo médio de execução (horas úteis)', fmtHoras(r.mediaHorasExecucao));
  par('Chamados reabertos', `${r.reabertos}${r.taxaReabertura !== null ? ` (${fmtPct(r.taxaReabertura)} dos finalizados)` : ''}`);
  linha++;
  secao('Progresso (mesmo agrupamento do Microsoft Planner)');
  for (const p of indicadores.progresso) par(p.rotulo, p.qtde);
  linha++;
  resumo.getCell(`A${linha}`).value =
    'Power BI: para painéis sempre atualizados, conecte direto nas views dbo.vw_PowerBI_Chamados e dbo.vw_PowerBI_HistoricoStatus (docs/07-relatorios-e-power-bi.md).';
  resumo.getCell(`A${linha}`).font = { italic: true, color: { argb: 'FF6E6A6A' } };
  resumo.mergeCells(`A${linha}:B${linha}`);
  resumo.getCell(`A${linha}`).alignment = { wrapText: true };
  resumo.getRow(linha).height = 30;

  adicionarAbaTabela(wb, 'Chamados', 'Chamados', COLUNAS_CHAMADOS, chamados);
  adicionarAbaTabela(wb, 'Histórico de status', 'HistoricoStatus', COLUNAS_HISTORICO, historico);
  const abas = [
    ['Por departamento', 'PorDepartamento', 'Departamento', indicadores.porDepartamento],
    ['Por categoria', 'PorCategoria', 'Categoria', indicadores.porCategoria, true],
    ['Por responsável', 'PorResponsavel', 'Responsável', indicadores.porResponsavel],
    ['Por setor solicitante', 'PorSetor', 'Setor solicitante', indicadores.porSetor],
    ['Por prioridade', 'PorPrioridade', 'Prioridade', indicadores.porPrioridade],
    ['Por origem', 'PorOrigem', 'Origem', indicadores.porOrigem],
  ];
  for (const [aba, tabela, titulo, grupos, extra] of abas) {
    adicionarAbaTabela(wb, aba, tabela, colunasAgrupadas(titulo, extra), grupos.map(achatarGrupo));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
