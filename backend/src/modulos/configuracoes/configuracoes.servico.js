import { db, transacao } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { criarCalendario } from '../../lib/expediente.js';
import { feriadosDoAno } from '../../lib/feriados.js';
import { invalido, naoEncontrado } from '../../lib/erros.js';

let calendarioEmCache = null;
let cacheExpiraEm = 0;

export function limparCacheCalendario() {
  calendarioEmCache = null;
  cacheExpiraEm = 0;
}

export async function obterExpediente() {
  const linhas = await (await db()).listar("SELECT Chave, Valor FROM dbo.Configuracao WHERE Chave LIKE 'EXPEDIENTE[_]%'");
  const mapa = Object.fromEntries(linhas.map((l) => [l.Chave, l.Valor]));
  return {
    inicio: mapa.EXPEDIENTE_INICIO || '08:00',
    fim: mapa.EXPEDIENTE_FIM || '18:00',
    dias: String(mapa.EXPEDIENTE_DIAS || '1,2,3,4,5')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6),
  };
}

/** Calendário de expediente (com feriados) usado no SLA. Cache de 60 segundos. */
export async function obterCalendario() {
  if (calendarioEmCache && Date.now() < cacheExpiraEm) return calendarioEmCache;
  const expediente = await obterExpediente();
  const feriados = (await (await db()).listar('SELECT CONVERT(CHAR(10), Data, 23) AS Data FROM dbo.Feriado')).map((f) => f.Data);
  calendarioEmCache = criarCalendario({ ...expediente, feriados, timeZone: config.timeZone });
  cacheExpiraEm = Date.now() + 60_000;
  return calendarioEmCache;
}

export async function atualizarExpediente({ inicio, fim, dias }, usuarioId) {
  criarCalendario({ inicio, fim, dias, timeZone: config.timeZone }); // valida antes de gravar
  await transacao(async (tx) => {
    for (const [chave, valor] of [
      ['EXPEDIENTE_INICIO', inicio],
      ['EXPEDIENTE_FIM', fim],
      ['EXPEDIENTE_DIAS', [...new Set(dias)].sort().join(',')],
    ]) {
      await tx.executar(
        `UPDATE dbo.Configuracao SET Valor = @valor, AtualizadoEm = SYSUTCDATETIME(), AtualizadoPorId = @u WHERE Chave = @chave;
         IF @@ROWCOUNT = 0 INSERT INTO dbo.Configuracao (Chave, Valor, AtualizadoPorId) VALUES (@chave, @valor, @u);`,
        { chave, valor, u: usuarioId },
      );
    }
  });
  limparCacheCalendario();
  return obterExpediente();
}

export async function listarSla() {
  const linhas = await (await db()).listar('SELECT * FROM dbo.SlaPrioridade ORDER BY Ordem');
  return linhas.map((s) => ({
    prioridade: s.Prioridade,
    rotulo: s.Rotulo,
    ordem: s.Ordem,
    primeiraRespostaHoras: Number(s.PrimeiraRespostaHoras),
    resolucaoHoras: Number(s.ResolucaoHoras),
    plannerPrioridade: s.PlannerPrioridade,
    descricao: s.Descricao,
  }));
}

export async function obterSlaPrioridade(prioridade, exec) {
  const linha = await (exec ?? (await db())).obter('SELECT * FROM dbo.SlaPrioridade WHERE Prioridade = @p', { p: prioridade });
  if (!linha) throw invalido(`Prioridade inválida: ${prioridade}`);
  return linha;
}

/** Os prazos já calculados não mudam; o novo SLA vale para chamados abertos a partir de agora. */
export async function atualizarSla(lista) {
  await transacao(async (tx) => {
    for (const s of lista) {
      if (!(s.primeiraRespostaHoras > 0 && s.resolucaoHoras > 0)) throw invalido('As horas de SLA devem ser maiores que zero.');
      if (s.resolucaoHoras < s.primeiraRespostaHoras) throw invalido(`Em ${s.prioridade}, o prazo de solução deve ser maior ou igual ao de primeira resposta.`);
      const r = await tx.executar(
        `UPDATE dbo.SlaPrioridade SET PrimeiraRespostaHoras = @pr, ResolucaoHoras = @re, Descricao = COALESCE(@d, Descricao), AtualizadoEm = SYSUTCDATETIME()
          WHERE Prioridade = @p`,
        { p: s.prioridade, pr: Number(s.primeiraRespostaHoras), re: Number(s.resolucaoHoras), d: s.descricao ?? null },
      );
      if (!r.rowsAffected?.[0]) throw naoEncontrado(`Prioridade ${s.prioridade} não encontrada.`);
    }
  });
  return listarSla();
}

export async function listarFeriados() {
  const linhas = await (await db()).listar('SELECT CONVERT(CHAR(10), Data, 23) AS Data, Descricao FROM dbo.Feriado ORDER BY Data');
  return linhas.map((f) => ({ data: f.Data, descricao: f.Descricao }));
}

export async function adicionarFeriado({ data, descricao }) {
  await (await db()).executar(
    `IF EXISTS (SELECT 1 FROM dbo.Feriado WHERE Data = @data) UPDATE dbo.Feriado SET Descricao = @descricao WHERE Data = @data
     ELSE INSERT INTO dbo.Feriado (Data, Descricao) VALUES (@data, @descricao)`,
    { data, descricao },
  );
  limparCacheCalendario();
}

export async function removerFeriado(data) {
  await (await db()).executar('DELETE FROM dbo.Feriado WHERE Data = @data', { data });
  limparCacheCalendario();
}

export async function gerarFeriadosDoAno(ano) {
  let incluidos = 0;
  for (const f of feriadosDoAno(ano)) {
    const r = await (await db()).executar(
      'IF NOT EXISTS (SELECT 1 FROM dbo.Feriado WHERE Data = @data) INSERT INTO dbo.Feriado (Data, Descricao) VALUES (@data, @descricao)',
      { data: f.data, descricao: f.descricao },
    );
    incluidos += r.rowsAffected?.reduce((a, b) => a + b, 0) ?? 0;
  }
  limparCacheCalendario();
  return incluidos;
}
