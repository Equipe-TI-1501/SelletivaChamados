/**
 * Fila de integrações (padrão "outbox").
 *
 * Toda ação externa (enviar à WTI, sincronizar Planner, enviar e-mail) é gravada na tabela
 * dbo.FilaIntegracao NA MESMA TRANSAÇÃO do chamado. Depois é processada:
 *   - imediatamente (processarItemAgora / dispararProcessamento), e
 *   - pelo agendador a cada QUEUE_POLL_SECONDS, com novas tentativas e espera exponencial
 *     (2, 4, 8, 16, 32, 60 min...) até QUEUE_MAX_ATTEMPTS. Depois disso o item fica como FALHOU
 *     e aparece em Administração > Integrações para reprocessamento manual.
 */
import { db } from '../db/pool.js';
import { config } from '../config/env.js';
import { logger } from '../lib/logger.js';

const manipuladores = new Map();
const aoFalharDefinitivamente = new Map();

/** Registra a função que executa um tipo de item. */
export function registrarManipulador(tipo, executar, { aoFalhar } = {}) {
  manipuladores.set(tipo, executar);
  if (aoFalhar) aoFalharDefinitivamente.set(tipo, aoFalhar);
}

/** Erro que não adianta tentar de novo (ex.: chamado inexistente). */
export class ErroDefinitivo extends Error {}

export async function enfileirar(exec, tipo, { chamadoId = null, payload = null, atrasoSegundos = 0 } = {}) {
  const linha = await exec.obter(
    `INSERT INTO dbo.FilaIntegracao (Tipo, ChamadoId, Payload, ProximaTentativaEm)
     OUTPUT inserted.Id
     VALUES (@tipo, @chamadoId, @payload, DATEADD(SECOND, @atraso, SYSUTCDATETIME()))`,
    { tipo, chamadoId, payload: payload ? JSON.stringify(payload) : null, atraso: atrasoSegundos },
  );
  return linha.Id;
}

async function executarItem(item) {
  const exec = await db();
  const executar = manipuladores.get(item.Tipo);
  try {
    if (!executar) throw new ErroDefinitivo(`Nenhum manipulador registrado para ${item.Tipo}.`);
    const resultado = await executar({
      id: item.Id,
      chamadoId: item.ChamadoId,
      payload: item.Payload ? JSON.parse(item.Payload) : null,
      tentativa: item.Tentativas,
    });
    await exec.executar(
      `UPDATE dbo.FilaIntegracao SET Status = 'CONCLUIDO', UltimoErro = NULL, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id`,
      { id: item.Id },
    );
    return { ok: true, resultado };
  } catch (erro) {
    const definitivo = erro instanceof ErroDefinitivo || item.Tentativas >= config.fila.maxTentativas;
    const atrasoMinutos = Math.min(60, 2 ** Math.min(item.Tentativas, 6));
    await exec.executar(
      `UPDATE dbo.FilaIntegracao
          SET Status = @status, UltimoErro = @erro,
              ProximaTentativaEm = DATEADD(MINUTE, @atraso, SYSUTCDATETIME()), AtualizadoEm = SYSUTCDATETIME()
        WHERE Id = @id`,
      { id: item.Id, status: definitivo ? 'FALHOU' : 'ERRO', erro: String(erro?.message || erro).slice(0, 2000), atraso: atrasoMinutos },
    );
    logger.warn(`Fila: ${item.Tipo} #${item.Id} falhou (tentativa ${item.Tentativas})${definitivo ? ' — DEFINITIVO' : ''}: ${erro?.message}`);
    const aoFalhar = aoFalharDefinitivamente.get(item.Tipo);
    if (aoFalhar) {
      await Promise.resolve(aoFalhar({ item, erro, definitivo })).catch((e) => logger.error('Falha no tratamento de erro da fila', e));
    }
    return { ok: false, erro };
  }
}

let processando = false;
let agendado = false;

export async function processarFila({ limite = 20 } = {}) {
  if (processando) return { emAndamento: true };
  processando = true;
  try {
    const exec = await db();
    // Itens "presos" (servidor caiu durante o processamento) voltam para nova tentativa
    await exec.executar(
      `UPDATE dbo.FilaIntegracao SET Status = 'ERRO', UltimoErro = N'Processamento interrompido', AtualizadoEm = SYSUTCDATETIME()
        WHERE Status = 'PROCESSANDO' AND AtualizadoEm < DATEADD(MINUTE, -10, SYSUTCDATETIME())`,
    );
    const itens = await exec.listar(
      `WITH proximos AS (
         SELECT TOP (@limite) * FROM dbo.FilaIntegracao WITH (ROWLOCK, UPDLOCK, READPAST)
          WHERE Status IN ('PENDENTE', 'ERRO') AND ProximaTentativaEm <= SYSUTCDATETIME()
          ORDER BY Id)
       UPDATE proximos SET Status = 'PROCESSANDO', Tentativas = Tentativas + 1, AtualizadoEm = SYSUTCDATETIME()
       OUTPUT inserted.Id, inserted.Tipo, inserted.ChamadoId, inserted.Payload, inserted.Tentativas;`,
      { limite },
    );
    let falhas = 0;
    for (const item of itens) {
      const r = await executarItem(item);
      if (!r.ok) falhas++;
    }
    return { processados: itens.length, falhas };
  } finally {
    processando = false;
  }
}

/** Processa um item específico imediatamente (ex.: envio à WTI durante a abertura do chamado). */
export async function processarItemAgora(id) {
  const exec = await db();
  const item = await exec.obter(
    `UPDATE dbo.FilaIntegracao SET Status = 'PROCESSANDO', Tentativas = Tentativas + 1, AtualizadoEm = SYSUTCDATETIME()
     OUTPUT inserted.Id, inserted.Tipo, inserted.ChamadoId, inserted.Payload, inserted.Tentativas
     WHERE Id = @id AND Status IN ('PENDENTE', 'ERRO', 'FALHOU')`,
    { id },
  );
  return item ? executarItem(item) : null;
}

/** Agenda um processamento assíncrono da fila (sem bloquear a resposta HTTP). */
export function dispararProcessamento() {
  if (agendado) return;
  agendado = true;
  setTimeout(() => {
    agendado = false;
    processarFila().catch((erro) => logger.error('Falha ao processar a fila de integrações', erro));
  }, 50).unref?.();
}

export async function resumoFila() {
  const exec = await db();
  const porStatus = await exec.listar(
    `SELECT Tipo, Status, COUNT(*) AS Qtde FROM dbo.FilaIntegracao
      WHERE Status <> 'CONCLUIDO' OR AtualizadoEm > DATEADD(DAY, -7, SYSUTCDATETIME())
      GROUP BY Tipo, Status`,
  );
  const problemas = await exec.listar(
    `SELECT TOP 50 Id, Tipo, ChamadoId, Status, Tentativas, UltimoErro, ProximaTentativaEm, AtualizadoEm
       FROM dbo.FilaIntegracao WHERE Status IN ('ERRO', 'FALHOU') ORDER BY AtualizadoEm DESC`,
  );
  return { porStatus, problemas };
}
