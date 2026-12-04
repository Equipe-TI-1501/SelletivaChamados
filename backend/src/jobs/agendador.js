/**
 * Tarefas em segundo plano (dentro do próprio processo da API):
 *  - fila de integrações (WTI, Planner, e-mails) a cada QUEUE_POLL_SECONDS;
 *  - leitura da caixa monitorada (cópia dos e-mails para chamados@wticorp.com.br) a cada INBOX_POLL_SECONDS;
 *  - limpeza diária de dados técnicos antigos.
 *
 * Com mais de uma instância da API, a fila continua segura (bloqueio READPAST no SQL) e um mesmo e-mail
 * nunca gera dois chamados (InternetMessageId é único em dbo.EmailEntrada).
 */
import { config } from '../config/env.js';
import { db } from '../db/pool.js';
import { logger } from '../lib/logger.js';
import { lerCaixaDeEntrada } from '../integracoes/caixa-entrada.js';
import { processarFila } from '../integracoes/fila.js';

const temporizadores = [];

function aCada(segundos, nome, tarefa, { atrasoInicial = 5 } = {}) {
  let executando = false;
  const executar = async () => {
    if (executando) return;
    executando = true;
    try {
      await tarefa();
    } catch (erro) {
      logger.error(`Tarefa agendada "${nome}" falhou`, erro);
    } finally {
      executando = false;
    }
  };
  const inicial = setTimeout(executar, atrasoInicial * 1000);
  const intervalo = setInterval(executar, Math.max(5, segundos) * 1000);
  inicial.unref?.();
  intervalo.unref?.();
  temporizadores.push(inicial, intervalo);
}

/** Remove dados técnicos que não têm valor histórico (o histórico dos chamados NUNCA é apagado). */
export async function limpezaDiaria() {
  const exec = await db();
  const r1 = await exec.executar("DELETE FROM dbo.FilaIntegracao WHERE Status IN ('CONCLUIDO', 'DESCARTADO') AND AtualizadoEm < DATEADD(DAY, -90, SYSUTCDATETIME())");
  const r2 = await exec.executar('DELETE FROM dbo.Notificacao WHERE Lida = 1 AND CriadoEm < DATEADD(DAY, -180, SYSUTCDATETIME())');
  const r3 = await exec.executar('DELETE FROM dbo.TokenSenha WHERE ExpiraEm < DATEADD(DAY, -7, SYSUTCDATETIME())');
  const total = [r1, r2, r3].reduce((soma, r) => soma + (r.rowsAffected?.[0] ?? 0), 0);
  if (total) logger.info(`Limpeza diária: ${total} registro(s) técnico(s) removido(s).`);
}

export function iniciarAgendador() {
  aCada(config.fila.intervaloSegundos, 'fila de integrações', () => processarFila(), { atrasoInicial: 3 });
  if (config.caixaEntrada.habilitada) {
    aCada(config.caixaEntrada.intervaloSegundos, 'leitura da caixa monitorada', () => lerCaixaDeEntrada(), { atrasoInicial: 10 });
    logger.info(`Leitura da caixa ${config.caixaEntrada.caixa} a cada ${config.caixaEntrada.intervaloSegundos}s (fluxo ${config.wti.email}).`);
  } else {
    logger.info('Leitura da caixa monitorada DESABILITADA (INBOX_ENABLED=false). Use Administração > Integrações > Simular e-mail para testar o fluxo.');
  }
  aCada(24 * 3600, 'limpeza diária', limpezaDiaria, { atrasoInicial: 120 });
}

export function pararAgendador() {
  for (const t of temporizadores.splice(0)) {
    clearTimeout(t);
    clearInterval(t);
  }
}
