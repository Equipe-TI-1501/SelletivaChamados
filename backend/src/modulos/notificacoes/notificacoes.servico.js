/**
 * Notificações:
 *  - na plataforma (sino no topo da tela) -> tabela dbo.Notificacao
 *  - por e-mail/Outlook -> itens EMAIL na fila de integrações (enviados pelo Graph ou gravados em .eml)
 */
import { db } from '../../db/pool.js';
import { enfileirar } from '../../integracoes/fila.js';
import { listarEquipeDoDepartamento } from '../usuarios/usuarios.servico.js';
import { STATUS } from '../../lib/formatos.js';
import { emailAbertura, emailMudancaStatus, emailNovoComentario, emailNovoParaEquipe } from './modelos-email.js';

export async function notificar(exec, { usuarioIds, chamadoId = null, tipo, titulo, mensagem }) {
  const destinos = [...new Set((usuarioIds || []).filter(Boolean))];
  for (const usuarioId of destinos) {
    await exec.executar(
      `INSERT INTO dbo.Notificacao (UsuarioId, ChamadoId, Tipo, Titulo, Mensagem) VALUES (@usuarioId, @chamadoId, @tipo, @titulo, @mensagem)`,
      { usuarioId, chamadoId, tipo, titulo: titulo.slice(0, 200), mensagem: mensagem.slice(0, 500) },
    );
  }
}

export async function enfileirarEmail(exec, { chamadoId = null, para, cc = [], assunto, html }) {
  const destinatarios = (para || []).filter(Boolean);
  if (!destinatarios.length) return null;
  return enfileirar(exec, 'EMAIL', { chamadoId, payload: { para: destinatarios, cc, assunto, html, incluirLogo: true } });
}

/* ---------- Eventos do chamado (chamados no meio da transação) ---------- */

export async function aoAbrirChamado(exec, c) {
  await notificar(exec, {
    usuarioIds: [c.solicitanteId],
    chamadoId: c.id,
    tipo: 'CHAMADO_CRIADO',
    titulo: `Chamado #${c.id} aberto`,
    mensagem: `Recebemos o seu chamado "${c.titulo}". Você será avisado a cada atualização.`,
  });
  const equipe = await listarEquipeDoDepartamento(c.departamentoId, exec);
  await notificar(exec, {
    usuarioIds: equipe.map((u) => u.id).filter((id) => id !== c.solicitanteId),
    chamadoId: c.id,
    tipo: 'NOVO_CHAMADO_EQUIPE',
    titulo: `Novo chamado #${c.id} — ${c.departamentoNome}`,
    mensagem: `${c.solicitanteNome}: ${c.titulo}`,
  });
  await enfileirarEmail(exec, { chamadoId: c.id, para: [c.solicitanteEmail], ...emailAbertura(c) });
  if (c.departamentoEmail) {
    await enfileirarEmail(exec, { chamadoId: c.id, para: [c.departamentoEmail], ...emailNovoParaEquipe(c) });
  }
}

/**
 * @param {boolean} enviarEmail  regra de e-mail: criada / em andamento (1ª vez ou reabertura) / concluída
 *                                + aguardando retorno do usuário e cancelado
 */
export async function aoMudarStatus(exec, c, { de, para, autor, comentario, enviarEmail }) {
  if (autor.id !== c.solicitanteId) {
    await notificar(exec, {
      usuarioIds: [c.solicitanteId],
      chamadoId: c.id,
      tipo: `STATUS_${para}`,
      titulo: `Chamado #${c.id}: ${STATUS[para]}`,
      mensagem: `${autor.nome} alterou o status de "${STATUS[de]}" para "${STATUS[para]}".`,
    });
  }
  if (enviarEmail) {
    const email = emailMudancaStatus(c, para, comentario);
    if (email) await enfileirarEmail(exec, { chamadoId: c.id, para: [c.solicitanteEmail], ...email });
  }
}

export async function aoAtribuir(exec, c, { responsavel, autor }) {
  if (responsavel && responsavel.id !== autor.id) {
    await notificar(exec, {
      usuarioIds: [responsavel.id],
      chamadoId: c.id,
      tipo: 'ATRIBUIDO',
      titulo: `Chamado #${c.id} atribuído a você`,
      mensagem: `${autor.nome} atribuiu a você: ${c.titulo}`,
    });
  }
}

export async function aoComentar(exec, c, { autor, texto, interno, autorEhEquipe }) {
  const trecho = texto.length > 140 ? `${texto.slice(0, 137)}...` : texto;
  if (interno) {
    const destino = c.responsavelId && c.responsavelId !== autor.id ? [c.responsavelId] : [];
    await notificar(exec, { usuarioIds: destino, chamadoId: c.id, tipo: 'NOTA_INTERNA', titulo: `Nota interna no chamado #${c.id}`, mensagem: `${autor.nome}: ${trecho}` });
    return;
  }
  if (autorEhEquipe && autor.id !== c.solicitanteId) {
    await notificar(exec, { usuarioIds: [c.solicitanteId], chamadoId: c.id, tipo: 'RESPOSTA_EQUIPE', titulo: `Nova resposta no chamado #${c.id}`, mensagem: `${autor.nome}: ${trecho}` });
    await enfileirarEmail(exec, { chamadoId: c.id, para: [c.solicitanteEmail], ...emailNovoComentario(c, autor.nome, texto) });
    return;
  }
  // Solicitante (ou outra pessoa) respondeu: avisa o responsável, ou toda a equipe se ainda não há responsável
  const destino = c.responsavelId ? [c.responsavelId] : (await listarEquipeDoDepartamento(c.departamentoId, exec)).map((u) => u.id);
  await notificar(exec, {
    usuarioIds: destino.filter((id) => id !== autor.id),
    chamadoId: c.id,
    tipo: 'RESPOSTA_SOLICITANTE',
    titulo: `${autor.nome} respondeu o chamado #${c.id}`,
    mensagem: trecho,
  });
}

/* ---------- Consulta (sino de notificações) ---------- */

export async function listarNotificacoes(usuarioId, { somenteNaoLidas = false, limite = 20 } = {}) {
  const linhas = await (await db()).listar(
    `SELECT TOP (@limite) Id, ChamadoId, Tipo, Titulo, Mensagem, Lida, CriadoEm
       FROM dbo.Notificacao WHERE UsuarioId = @u ${somenteNaoLidas ? 'AND Lida = 0' : ''}
      ORDER BY CriadoEm DESC, Id DESC`,
    { u: usuarioId, limite: Math.min(Math.max(Number(limite) || 20, 1), 100) },
  );
  return linhas.map((n) => ({ id: n.Id, chamadoId: n.ChamadoId, tipo: n.Tipo, titulo: n.Titulo, mensagem: n.Mensagem, lida: Boolean(n.Lida), criadoEm: n.CriadoEm }));
}

export async function contarNaoLidas(usuarioId) {
  return (await (await db()).obter('SELECT COUNT(*) AS Qtde FROM dbo.Notificacao WHERE UsuarioId = @u AND Lida = 0', { u: usuarioId })).Qtde;
}

export async function marcarComoLida(usuarioId, id) {
  await (await db()).executar('UPDATE dbo.Notificacao SET Lida = 1, LidaEm = SYSUTCDATETIME() WHERE Id = @id AND UsuarioId = @u AND Lida = 0', { id, u: usuarioId });
}

export async function marcarTodasComoLidas(usuarioId, chamadoId = null) {
  await (await db()).executar(
    `UPDATE dbo.Notificacao SET Lida = 1, LidaEm = SYSUTCDATETIME() WHERE UsuarioId = @u AND Lida = 0 ${chamadoId ? 'AND ChamadoId = @c' : ''}`,
    { u: usuarioId, c: chamadoId },
  );
}
