/**
 * Registra os manipuladores da fila de integrações.
 * Deve ser importado UMA vez na inicialização (server.js) antes de processar a fila.
 *
 *   WTI_ENVIAR          -> wti.js      (fluxo obrigatório chamados@wticorp.com.br)
 *   PLANNER_SINCRONIZAR -> planner.js  (substitui a cópia manual para o Microsoft Planner)
 *   EMAIL               -> email.js    (notificações pelo Outlook)
 */
import { ErroDefinitivo, registrarManipulador } from './fila.js';
import { enviarEmail } from './email.js';
import './wti.js';
import './planner.js';

registrarManipulador('EMAIL', async ({ payload }) => {
  if (!payload?.para?.length) throw new ErroDefinitivo('E-mail sem destinatário.');
  return enviarEmail(payload);
});
