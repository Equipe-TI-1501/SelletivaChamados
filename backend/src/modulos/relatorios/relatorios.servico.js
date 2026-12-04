/**
 * Indicadores e relatórios — substituem a cópia manual WTI -> Microsoft Planner -> exportação.
 *
 * Equivalência com os gráficos do Planner ("Gráficos"/"Charts"):
 *   Status (Não iniciado, Em andamento, Atrasado, Concluído) -> progresso
 *   Buckets                                                   -> por departamento / categoria
 *   Prioridade (Urgente, Importante, Média, Baixa)            -> por prioridade
 *   Membros                                                   -> por responsável
 * E o que o Planner NÃO entrega sem trabalho manual: SLA (1ª resposta e solução) em horas úteis,
 * tempo de execução, chamados por setor solicitante, origem (portal x e-mail), reaberturas,
 * envelhecimento do backlog e evolução abertos x concluídos.
 *
 * Todos os números usam montarFiltro() — o mesmo filtro da lista de chamados e das exportações.
 */
import { db } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { diaIso, paraLocal, paraUtc } from '../../lib/expediente.js';
import { formatarData, minutosParaHoras, ORIGENS, PRIORIDADES, STATUS } from '../../lib/formatos.js';
import { montarFiltro } from '../chamados/chamados.servico.js';

const DIA_MS = 86_400_000;
const ABERTOS = "c.Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO')";

/** Métricas padrão (mesma semântica dos indicadores da view vw_PowerBI_Chamados). */
const METRICAS = `
  COUNT(*) AS Total,
  SUM(CASE WHEN c.Status = 'NOVO' AND c.PrazoResolucao >= SYSUTCDATETIME() THEN 1 ELSE 0 END) AS NaoIniciados,
  SUM(CASE WHEN c.Status IN ('EM_ANDAMENTO', 'AGUARDANDO') AND c.PrazoResolucao >= SYSUTCDATETIME() THEN 1 ELSE 0 END) AS EmAndamento,
  SUM(CASE WHEN ${ABERTOS} AND c.PrazoResolucao < SYSUTCDATETIME() THEN 1 ELSE 0 END) AS Atrasados,
  SUM(CASE WHEN c.Status = 'CONCLUIDO' THEN 1 ELSE 0 END) AS Concluidos,
  SUM(CASE WHEN c.Status = 'CANCELADO' THEN 1 ELSE 0 END) AS Cancelados,
  SUM(CASE WHEN c.Status = 'CONCLUIDO' AND c.ConcluidoEm > c.PrazoResolucao THEN 1 ELSE 0 END) AS ConcluidosComAtraso,
  SUM(CASE WHEN c.Status <> 'CANCELADO' AND c.PrimeiraRespostaEm IS NOT NULL AND c.PrimeiraRespostaEm <= c.PrazoPrimeiraResposta THEN 1 ELSE 0 END) AS Sla1Cumprido,
  SUM(CASE WHEN c.Status <> 'CANCELADO' AND COALESCE(c.PrimeiraRespostaEm, SYSUTCDATETIME()) > c.PrazoPrimeiraResposta THEN 1 ELSE 0 END) AS Sla1Violado,
  SUM(CASE WHEN c.Status = 'CONCLUIDO' AND c.ConcluidoEm <= c.PrazoResolucao THEN 1 ELSE 0 END) AS Sla2Cumprido,
  SUM(CASE WHEN c.Status <> 'CANCELADO' AND COALESCE(c.ConcluidoEm, SYSUTCDATETIME()) > c.PrazoResolucao THEN 1 ELSE 0 END) AS Sla2Violado,
  AVG(CAST(c.MinutosUteisPrimeiraResposta AS FLOAT)) AS MediaMinPrimeiraResposta,
  AVG(CAST(c.MinutosUteisResolucao AS FLOAT)) AS MediaMinResolucao,
  AVG(CAST(c.MinutosUteisExecucao AS FLOAT)) AS MediaMinExecucao`;

/** Dimensões de agrupamento (os "gráficos" do painel e as abas da exportação). */
export const DIMENSOES = {
  departamento: { titulo: 'Departamento', join: 'JOIN dbo.Departamento d ON d.Id = c.DepartamentoId', chave: 'd.Id', rotulo: 'd.Nome' },
  categoria: {
    titulo: 'Categoria',
    join: 'JOIN dbo.Categoria cat ON cat.Id = c.CategoriaId JOIN dbo.Departamento d ON d.Id = c.DepartamentoId',
    chave: 'cat.Id',
    rotulo: 'cat.Nome',
    extra: 'd.Nome',
  },
  responsavel: { titulo: 'Responsável', join: 'LEFT JOIN dbo.Usuario r ON r.Id = c.ResponsavelId', chave: 'c.ResponsavelId', rotulo: "COALESCE(r.Nome, N'Não atribuído')" },
  setor: { titulo: 'Setor solicitante', join: '', chave: "COALESCE(NULLIF(c.SetorSolicitante, N''), N'Não informado')" },
  prioridade: { titulo: 'Prioridade', join: 'JOIN dbo.SlaPrioridade sp ON sp.Prioridade = c.Prioridade', chave: 'c.Prioridade', rotulo: 'sp.Rotulo', ordem: 'MIN(sp.Ordem)' },
  origem: { titulo: 'Origem', join: '', chave: 'c.Origem' },
};

const e = (where) => (where ? `${where} AND` : 'WHERE');
const percentual = (parte, total) => (total ? Math.round((parte / total) * 1000) / 10 : null);
const horas = (minutos) => (minutos === null || minutos === undefined ? null : minutosParaHoras(minutos));

function mapearMetricas(r) {
  const n = (v) => Number(v ?? 0);
  return {
    total: n(r.Total),
    naoIniciados: n(r.NaoIniciados),
    emAndamento: n(r.EmAndamento),
    atrasados: n(r.Atrasados),
    concluidos: n(r.Concluidos),
    cancelados: n(r.Cancelados),
    concluidosComAtraso: n(r.ConcluidosComAtraso),
    slaPrimeiraResposta: { cumpridos: n(r.Sla1Cumprido), violados: n(r.Sla1Violado), percentual: percentual(n(r.Sla1Cumprido), n(r.Sla1Cumprido) + n(r.Sla1Violado)) },
    slaResolucao: { cumpridos: n(r.Sla2Cumprido), violados: n(r.Sla2Violado), percentual: percentual(n(r.Sla2Cumprido), n(r.Sla2Cumprido) + n(r.Sla2Violado)) },
    mediaHorasPrimeiraResposta: horas(r.MediaMinPrimeiraResposta),
    mediaHorasResolucao: horas(r.MediaMinResolucao),
    mediaHorasExecucao: horas(r.MediaMinExecucao),
  };
}

const mediana = (valores) => {
  const v = valores.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!v.length) return null;
  const meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
};

/* ---------------- Período ---------------- */

const dataIsoValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? '')) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const somarDias = (iso, dias) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
export const hojeLocal = () => diaIso(paraLocal(new Date(), config.timeZone));

/** Período do painel: padrão = últimos 30 dias (no fuso da empresa). */
export function normalizarPeriodo({ de, ate } = {}, padraoDias = 30) {
  let fim = dataIsoValida(ate) ? ate : hojeLocal();
  let inicio = dataIsoValida(de) ? de : somarDias(fim, -(padraoDias - 1));
  if (inicio > fim) [inicio, fim] = [fim, inicio];
  const dias = Math.round((Date.parse(fim) - Date.parse(inicio)) / DIA_MS) + 1;
  return { de: inicio, ate: fim, dias, granularidade: dias <= 45 ? 'dia' : dias <= 210 ? 'semana' : 'mes' };
}

/* ---------------- Indicadores ---------------- */

async function agrupar(exec, dimensao, where, parametros) {
  const d = DIMENSOES[dimensao];
  const rotulo = d.rotulo ?? d.chave;
  const grupos = [...new Set([d.chave, rotulo, d.extra].filter(Boolean))];
  const linhas = await exec.listar(
    `SELECT ${d.chave} AS Chave, ${rotulo} AS Rotulo${d.extra ? `, ${d.extra} AS Extra` : ''}${d.ordem ? `, ${d.ordem} AS Ordem` : ''}, ${METRICAS}
       FROM dbo.Chamado c ${d.join} ${where}
      GROUP BY ${grupos.join(', ')}
      ORDER BY ${d.ordem ? 'Ordem' : 'Total DESC, Rotulo'}`,
    parametros,
  );
  return linhas.map((l) => ({
    chave: l.Chave,
    rotulo: dimensao === 'origem' ? (ORIGENS[l.Rotulo] ?? l.Rotulo) : l.Rotulo,
    ...(d.extra ? { extra: l.Extra } : {}),
    ...mapearMetricas(l),
  }));
}

/**
 * Indicadores para um conjunto de filtros (sem impor período).
 * Usado pelo painel e pelas exportações (Excel/PDF).
 */
export async function calcularIndicadores(filtros, usuario) {
  const exec = await db();
  const { where, parametros } = montarFiltro(filtros, usuario);
  const [resumo, reabertos, tempos, ...grupos] = await Promise.all([
    exec.obter(`SELECT ${METRICAS} FROM dbo.Chamado c ${where}`, parametros),
    exec.obter(
      `SELECT COUNT(DISTINCT h.ChamadoId) AS Qtde FROM dbo.ChamadoHistorico h JOIN dbo.Chamado c ON c.Id = h.ChamadoId
        ${e(where)} h.Tipo = 'STATUS_ALTERADO' AND h.ValorAnterior IN ('CONCLUIDO', 'CANCELADO') AND h.ValorNovo NOT IN ('CONCLUIDO', 'CANCELADO')`,
      parametros,
    ),
    exec.listar(`SELECT c.MinutosUteisPrimeiraResposta AS P, c.MinutosUteisResolucao AS R FROM dbo.Chamado c ${e(where)} (c.MinutosUteisPrimeiraResposta IS NOT NULL OR c.MinutosUteisResolucao IS NOT NULL)`, parametros),
    ...Object.keys(DIMENSOES).map((dim) => agrupar(exec, dim, where, parametros)),
  ]);
  const metricas = mapearMetricas(resumo);
  const porDimensao = Object.fromEntries(Object.keys(DIMENSOES).map((dim, i) => [dim, grupos[i]]));
  return {
    resumo: {
      ...metricas,
      emAberto: metricas.naoIniciados + metricas.emAndamento + metricas.atrasados,
      reabertos: Number(reabertos?.Qtde ?? 0),
      taxaReabertura: percentual(Number(reabertos?.Qtde ?? 0), metricas.concluidos + metricas.cancelados),
      medianaHorasPrimeiraResposta: horas(mediana(tempos.map((t) => t.P))),
      medianaHorasResolucao: horas(mediana(tempos.map((t) => t.R))),
    },
    // Mesmo agrupamento do gráfico de status do Planner (categorias mutuamente exclusivas)
    progresso: [
      { chave: 'NAO_INICIADO', rotulo: 'Não iniciado', qtde: metricas.naoIniciados },
      { chave: 'EM_ANDAMENTO', rotulo: 'Em andamento', qtde: metricas.emAndamento },
      { chave: 'ATRASADO', rotulo: 'Atrasado', qtde: metricas.atrasados },
      { chave: 'CONCLUIDO', rotulo: 'Concluído', qtde: metricas.concluidos },
      { chave: 'CANCELADO', rotulo: 'Cancelado', qtde: metricas.cancelados },
    ],
    porDepartamento: porDimensao.departamento,
    porCategoria: porDimensao.categoria,
    porResponsavel: porDimensao.responsavel,
    porSetor: porDimensao.setor,
    porPrioridade: porDimensao.prioridade,
    porOrigem: porDimensao.origem,
  };
}

/* ---------------- Série temporal (abertos x concluídos) ---------------- */

const ROTULO_MES = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' });

function chaveDoPeriodo(dataUtc, granularidade) {
  const local = paraLocal(new Date(dataUtc), config.timeZone);
  const iso = diaIso(local);
  if (granularidade === 'dia') return iso;
  if (granularidade === 'mes') return `${iso.slice(0, 7)}-01`;
  return somarDias(iso, -((local.getUTCDay() + 6) % 7)); // semana começando na segunda-feira
}

function periodosEntre(de, ate, granularidade) {
  const lista = [];
  let atual = granularidade === 'mes' ? `${de.slice(0, 7)}-01` : granularidade === 'semana' ? chaveDoPeriodo(paraUtc(new Date(`${de}T12:00:00Z`), config.timeZone), 'semana') : de;
  for (let guarda = 0; atual <= ate && guarda < 1000; guarda++) {
    const d = new Date(`${atual}T00:00:00Z`);
    const rotulo =
      granularidade === 'mes' ? ROTULO_MES.format(d).replace('.', '').replace(' de ', '/') : `${atual.slice(8, 10)}/${atual.slice(5, 7)}`;
    lista.push({ chave: atual, rotulo, abertos: 0, concluidos: 0 });
    if (granularidade === 'mes') {
      atual = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
    } else {
      atual = somarDias(atual, granularidade === 'semana' ? 7 : 1);
    }
  }
  return lista;
}

async function serieTemporal(exec, filtros, usuario, periodo) {
  const { where, parametros } = montarFiltro(filtros, usuario);
  const semPeriodo = montarFiltro({ ...filtros, de: undefined, ate: undefined }, usuario);
  const inicio = paraUtc(new Date(`${periodo.de}T00:00:00Z`), config.timeZone);
  const fim = paraUtc(new Date(`${somarDias(periodo.ate, 1)}T00:00:00Z`), config.timeZone);
  const [criados, concluidos] = await Promise.all([
    exec.listar(`SELECT c.CriadoEm AS Em FROM dbo.Chamado c ${where}`, parametros),
    exec.listar(`SELECT c.ConcluidoEm AS Em FROM dbo.Chamado c ${e(semPeriodo.where)} c.Status = 'CONCLUIDO' AND c.ConcluidoEm >= @serieInicio AND c.ConcluidoEm < @serieFim`, {
      ...semPeriodo.parametros,
      serieInicio: inicio,
      serieFim: fim,
    }),
  ]);
  const serie = periodosEntre(periodo.de, periodo.ate, periodo.granularidade);
  const indice = new Map(serie.map((p) => [p.chave, p]));
  for (const { Em } of criados) {
    const p = indice.get(chaveDoPeriodo(Em, periodo.granularidade));
    if (p) p.abertos++;
  }
  for (const { Em } of concluidos) {
    const p = indice.get(chaveDoPeriodo(Em, periodo.granularidade));
    if (p) p.concluidos++;
  }
  return serie;
}

/* ---------------- Backlog atual (independe do período) ---------------- */

async function backlogAtual(exec, filtros, usuario) {
  const { where, parametros } = montarFiltro({ ...filtros, de: undefined, ate: undefined, status: 'ABERTOS', atrasados: undefined }, usuario);
  const idadeHoras = 'DATEDIFF(HOUR, c.CriadoEm, SYSUTCDATETIME())';
  const [r, atrasados] = await Promise.all([
    exec.obter(
      `SELECT COUNT(*) AS Total,
              SUM(CASE WHEN c.Status = 'NOVO' THEN 1 ELSE 0 END) AS Novos,
              SUM(CASE WHEN c.Status = 'EM_ANDAMENTO' THEN 1 ELSE 0 END) AS EmAndamento,
              SUM(CASE WHEN c.Status = 'AGUARDANDO' THEN 1 ELSE 0 END) AS Aguardando,
              SUM(CASE WHEN c.PrazoResolucao < SYSUTCDATETIME() THEN 1 ELSE 0 END) AS Atrasados,
              SUM(CASE WHEN c.ResponsavelId IS NULL THEN 1 ELSE 0 END) AS SemResponsavel,
              SUM(CASE WHEN ${idadeHoras} < 24 THEN 1 ELSE 0 END) AS Ate1Dia,
              SUM(CASE WHEN ${idadeHoras} >= 24 AND ${idadeHoras} < 72 THEN 1 ELSE 0 END) AS De1a3Dias,
              SUM(CASE WHEN ${idadeHoras} >= 72 AND ${idadeHoras} < 168 THEN 1 ELSE 0 END) AS De3a7Dias,
              SUM(CASE WHEN ${idadeHoras} >= 168 AND ${idadeHoras} < 360 THEN 1 ELSE 0 END) AS De7a15Dias,
              SUM(CASE WHEN ${idadeHoras} >= 360 THEN 1 ELSE 0 END) AS Mais15Dias
         FROM dbo.Chamado c ${where}`,
      parametros,
    ),
    exec.listar(
      `SELECT TOP 10 c.Id, c.Titulo, c.Prioridade, c.Status, c.PrazoResolucao, d.Nome AS Departamento, r.Nome AS Responsavel
         FROM dbo.Chamado c JOIN dbo.Departamento d ON d.Id = c.DepartamentoId LEFT JOIN dbo.Usuario r ON r.Id = c.ResponsavelId
        ${e(where)} c.PrazoResolucao < SYSUTCDATETIME()
        ORDER BY c.PrazoResolucao, c.Id`,
      parametros,
    ),
  ]);
  const n = (v) => Number(v ?? 0);
  return {
    total: n(r.Total),
    novos: n(r.Novos),
    emAndamento: n(r.EmAndamento),
    aguardando: n(r.Aguardando),
    atrasados: n(r.Atrasados),
    semResponsavel: n(r.SemResponsavel),
    idade: [
      { faixa: 'Até 1 dia', qtde: n(r.Ate1Dia) },
      { faixa: '1 a 3 dias', qtde: n(r.De1a3Dias) },
      { faixa: '3 a 7 dias', qtde: n(r.De3a7Dias) },
      { faixa: '7 a 15 dias', qtde: n(r.De7a15Dias) },
      { faixa: 'Mais de 15 dias', qtde: n(r.Mais15Dias) },
    ],
    maisAtrasados: atrasados.map((a) => ({
      id: a.Id,
      titulo: a.Titulo,
      prioridade: a.Prioridade,
      status: a.Status,
      prazoResolucao: a.PrazoResolucao,
      departamento: a.Departamento,
      responsavel: a.Responsavel,
    })),
  };
}

/** Painel de indicadores (tela "Painel"). */
export async function obterPainel(filtrosEntrada, usuario) {
  const periodo = normalizarPeriodo(filtrosEntrada);
  const filtros = { ...filtrosEntrada, de: periodo.de, ate: periodo.ate };
  const exec = await db();
  const [indicadores, serie, backlog] = await Promise.all([
    calcularIndicadores(filtros, usuario),
    serieTemporal(exec, filtros, usuario, periodo),
    backlogAtual(exec, filtros, usuario),
  ]);
  return { periodo, ...indicadores, serie, backlog, geradoEm: new Date() };
}

/* ---------------- Exportação ---------------- */

/** Linhas da view vw_PowerBI_Chamados respeitando os filtros e o perfil de quem exporta. */
export async function linhasChamados(filtros, usuario, limite = 50_000) {
  const { where, parametros } = montarFiltro(filtros, usuario);
  return (await db()).listar(
    `SELECT TOP (@limiteExportacao) v.* FROM dbo.vw_PowerBI_Chamados v JOIN dbo.Chamado c ON c.Id = v.Numero ${where} ORDER BY v.Numero DESC`,
    { ...parametros, limiteExportacao: limite },
  );
}

/** Linha do tempo de status dos chamados filtrados (view vw_PowerBI_HistoricoStatus). */
export async function linhasHistoricoStatus(filtros, usuario, limite = 200_000) {
  const { where, parametros } = montarFiltro(filtros, usuario);
  return (await db()).listar(
    `SELECT TOP (@limiteExportacao) h.* FROM dbo.vw_PowerBI_HistoricoStatus h JOIN dbo.Chamado c ON c.Id = h.Numero ${where}
      ORDER BY h.Numero DESC, h.AlteradoEmUtc, h.Id`,
    { ...parametros, limiteExportacao: limite },
  );
}

const ESCOPOS = { meus: 'Meus chamados', atribuidos: 'Atribuídos a mim', equipe: 'Chamados da equipe' };

/** Descrição legível dos filtros aplicados (cabeçalho das exportações). */
export async function descreverFiltros(filtros, usuario) {
  const exec = await db();
  const partes = [];
  if (filtros.de || filtros.ate) {
    partes.push({ rotulo: 'Período de abertura', valor: `${filtros.de ? formatarData(`${filtros.de}T12:00:00Z`) : 'início'} a ${filtros.ate ? formatarData(`${filtros.ate}T12:00:00Z`) : 'hoje'}` });
  }
  const nome = async (tabela, id) => (Number(id) ? (await exec.obter(`SELECT Nome FROM dbo.${tabela} WHERE Id = @id`, { id: Number(id) }))?.Nome : null);
  const departamento = await nome('Departamento', filtros.departamentoId);
  if (departamento) partes.push({ rotulo: 'Departamento', valor: departamento });
  const categoria = await nome('Categoria', filtros.categoriaId);
  if (categoria) partes.push({ rotulo: 'Categoria', valor: categoria });
  if (filtros.responsavelId === 'nenhum') partes.push({ rotulo: 'Responsável', valor: 'Sem responsável' });
  else {
    const responsavel = await nome('Usuario', filtros.responsavelId);
    if (responsavel) partes.push({ rotulo: 'Responsável', valor: responsavel });
  }
  const status = String(filtros.status ?? '').split(',').filter(Boolean);
  if (status.length) {
    partes.push({ rotulo: 'Status', valor: status.map((s) => ({ ABERTOS: 'Em aberto', FINALIZADOS: 'Finalizados' })[s] ?? STATUS[s] ?? s).join(', ') });
  }
  const prioridades = String(filtros.prioridade ?? '').split(',').filter(Boolean);
  if (prioridades.length) partes.push({ rotulo: 'Prioridade', valor: prioridades.map((p) => PRIORIDADES[p] ?? p).join(', ') });
  if (ORIGENS[filtros.origem]) partes.push({ rotulo: 'Origem', valor: ORIGENS[filtros.origem] });
  if (filtros.setor) partes.push({ rotulo: 'Setor solicitante', valor: String(filtros.setor) });
  if (filtros.atrasados === '1') partes.push({ rotulo: 'Situação', valor: 'Somente atrasados' });
  if (filtros.busca) partes.push({ rotulo: 'Busca', valor: String(filtros.busca) });
  const escopo = usuario.perfil === 'USUARIO' ? 'meus' : filtros.escopo;
  partes.push({ rotulo: 'Abrangência', valor: ESCOPOS[escopo] ?? (usuario.perfil === 'ADMIN' ? 'Todos os departamentos' : 'Departamentos que você atende') });
  return partes;
}
