/**
 * Integração com o Microsoft Planner (Graph v1.0 — planos "básicos").
 * Substitui a cópia manual WTI -> Planner: cada chamado de um departamento com plano configurado
 * vira uma tarefa, mantida em sincronia (título, prioridade, progresso, prazo e responsável).
 *
 *   Status da Central      -> percentComplete do Planner
 *   NOVO                    -> 0   (Não iniciada)
 *   EM_ANDAMENTO/AGUARDANDO -> 50  (Em andamento)
 *   CONCLUIDO/CANCELADO     -> 100 (Concluída)
 *   Prioridade: Urgente 1, Importante 3, Média 5, Baixa 9 (escala do Planner)
 *
 * Permissão de aplicativo: Tasks.ReadWrite.All (+ User.Read.All para localizar o responsável no Entra ID).
 * A Central é a fonte da verdade: alterações feitas direto no Planner são sobrescritas na próxima sincronização.
 */
import { db } from '../db/pool.js';
import { config } from '../config/env.js';
import { formatarDataHora, PRIORIDADES, STATUS } from '../lib/formatos.js';
import { logger } from '../lib/logger.js';
import { atualizarCampos, registrarHistorico } from '../modulos/chamados/chamados.servico.js';
import { chamarGraph } from './graph.js';
import { registrarManipulador } from './fila.js';

const ATRIBUICAO = { '@odata.type': '#microsoft.graph.plannerAssignment', orderHint: ' !' };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export const percentualPlanner = (status) => (status === 'NOVO' ? 0 : ['CONCLUIDO', 'CANCELADO'].includes(status) ? 100 : 50);

async function carregar(chamadoId) {
  return (await db()).obter(
    `SELECT c.Id, c.Titulo, c.Descricao, c.Status, c.Prioridade, c.CriadoEm, c.PrazoResolucao, c.PlannerTaskId, c.SetorSolicitante,
            d.PlannerPlanId, d.PlannerBucketId, d.Nome AS Departamento, cat.Nome AS Categoria, sp.PlannerPrioridade,
            sol.Nome AS SolicitanteNome, sol.Email AS SolicitanteEmail,
            c.ResponsavelId, resp.Email AS ResponsavelEmail, resp.EntraObjectId AS ResponsavelEntraId
       FROM dbo.Chamado c
       JOIN dbo.Departamento d ON d.Id = c.DepartamentoId
       JOIN dbo.Categoria cat ON cat.Id = c.CategoriaId
       JOIN dbo.SlaPrioridade sp ON sp.Prioridade = c.Prioridade
       JOIN dbo.Usuario sol ON sol.Id = c.SolicitanteId
       LEFT JOIN dbo.Usuario resp ON resp.Id = c.ResponsavelId
      WHERE c.Id = @id`,
    { id: chamadoId },
  );
}

/** Id do usuário no Entra ID (necessário para atribuir a tarefa). Guardado em Usuario.EntraObjectId. */
async function resolverEntraId(usuarioId, email, conhecido) {
  if (conhecido) return conhecido;
  try {
    const r = await chamarGraph('GET', `/users/${encodeURIComponent(email)}?$select=id`);
    await (await db()).executar('UPDATE dbo.Usuario SET EntraObjectId = @e WHERE Id = @id', { e: r.dados.id, id: usuarioId });
    return r.dados.id;
  } catch (erro) {
    logger.warn(`Planner: não foi possível localizar ${email} no Entra ID (${erro.status ?? ''}). A tarefa ficará sem responsável.`);
    return null;
  }
}

function descricaoTarefa(c) {
  return [
    `Chamado #${c.Id} — Central de Chamados Selletiva`,
    `Link: ${config.appUrl}/chamados/${c.Id}`,
    `Solicitante: ${c.SolicitanteNome} (${c.SolicitanteEmail})${c.SetorSolicitante ? ` — ${c.SetorSolicitante}` : ''}`,
    `Departamento/Categoria: ${c.Departamento} / ${c.Categoria}`,
    `Prioridade: ${PRIORIDADES[c.Prioridade]} | Status: ${STATUS[c.Status]}`,
    `Aberto em: ${formatarDataHora(c.CriadoEm)} | Prazo (SLA): ${formatarDataHora(c.PrazoResolucao)}`,
    '',
    String(c.Descricao || '').slice(0, 20000),
  ].join('\n');
}

async function atualizarDescricao(tarefaId, texto) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const detalhes = await chamarGraph('GET', `/planner/tasks/${tarefaId}/details`);
      await chamarGraph('PATCH', `/planner/tasks/${tarefaId}/details`, {
        corpo: { description: texto, previewType: 'description' },
        cabecalhos: { 'If-Match': detalhes.dados['@odata.etag'] },
      });
      return;
    } catch (erro) {
      if (tentativa === 3) logger.warn(`Planner: descrição da tarefa ${tarefaId} não atualizada: ${erro.message}`);
      else await esperar(1500 * tentativa); // os detalhes podem demorar alguns segundos para existir após a criação
    }
  }
}

async function excluirTarefa(tarefaId) {
  try {
    const t = await chamarGraph('GET', `/planner/tasks/${tarefaId}`);
    await chamarGraph('DELETE', `/planner/tasks/${tarefaId}`, { cabecalhos: { 'If-Match': t.dados['@odata.etag'] } });
  } catch (erro) {
    if (erro.status !== 404) throw erro;
  }
}

export async function sincronizarChamadoPlanner(chamadoId, payload = null) {
  if (!config.planner.habilitado) return { ignorado: 'Planner desabilitado (PLANNER_ENABLED=false)' };
  if (payload?.tarefaAnterior) await excluirTarefa(payload.tarefaAnterior);
  const c = await carregar(chamadoId);
  if (!c) return { ignorado: 'chamado inexistente' };
  if (!c.PlannerPlanId) return { ignorado: 'departamento sem plano do Planner' };

  const titulo = `#${c.Id} · ${c.Titulo}`.slice(0, 255);
  const percentComplete = percentualPlanner(c.Status);
  const responsavelEntraId = c.ResponsavelId ? await resolverEntraId(c.ResponsavelId, c.ResponsavelEmail, c.ResponsavelEntraId) : null;
  const exec = await db();

  if (!c.PlannerTaskId) {
    const criada = await chamarGraph('POST', '/planner/tasks', {
      corpo: {
        planId: c.PlannerPlanId,
        ...(c.PlannerBucketId ? { bucketId: c.PlannerBucketId } : {}),
        title: titulo,
        priority: c.PlannerPrioridade,
        percentComplete,
        startDateTime: new Date(c.CriadoEm).toISOString(),
        dueDateTime: new Date(c.PrazoResolucao).toISOString(),
        ...(responsavelEntraId ? { assignments: { [responsavelEntraId]: ATRIBUICAO } } : {}),
      },
    });
    await atualizarCampos(exec, chamadoId, { PlannerTaskId: criada.dados.id, PlannerSincronizadoEm: new Date() });
    await registrarHistorico(exec, { chamadoId, tipo: 'PLANNER_SINCRONIZADO', descricao: 'Tarefa criada no Microsoft Planner', interno: true });
    await atualizarDescricao(criada.dados.id, descricaoTarefa(c));
    return { criada: criada.dados.id };
  }

  let tarefa;
  try {
    tarefa = (await chamarGraph('GET', `/planner/tasks/${c.PlannerTaskId}`)).dados;
  } catch (erro) {
    if (erro.status === 404) {
      // tarefa apagada no Planner: recria
      await atualizarCampos(exec, chamadoId, { PlannerTaskId: null });
      return sincronizarChamadoPlanner(chamadoId);
    }
    throw erro;
  }
  const atribuicoes = {};
  for (const idUsuario of Object.keys(tarefa.assignments || {})) {
    if (idUsuario !== responsavelEntraId) atribuicoes[idUsuario] = null; // remove quem não é mais o responsável
  }
  if (responsavelEntraId && !tarefa.assignments?.[responsavelEntraId]) atribuicoes[responsavelEntraId] = ATRIBUICAO;

  await chamarGraph('PATCH', `/planner/tasks/${c.PlannerTaskId}`, {
    corpo: {
      title: titulo,
      priority: c.PlannerPrioridade,
      percentComplete,
      dueDateTime: new Date(c.PrazoResolucao).toISOString(),
      ...(Object.keys(atribuicoes).length ? { assignments: atribuicoes } : {}),
    },
    cabecalhos: { 'If-Match': tarefa['@odata.etag'] },
  });
  await atualizarCampos(exec, chamadoId, { PlannerSincronizadoEm: new Date() });
  return { atualizada: c.PlannerTaskId };
}

registrarManipulador('PLANNER_SINCRONIZAR', ({ chamadoId, payload }) => sincronizarChamadoPlanner(chamadoId, payload), {
  aoFalhar: async ({ item, erro, definitivo }) => {
    if (!definitivo || !item.ChamadoId) return;
    await registrarHistorico(await db(), {
      chamadoId: item.ChamadoId,
      tipo: 'PLANNER_ERRO',
      interno: true,
      descricao: `Falha ao sincronizar com o Microsoft Planner: ${String(erro.message).slice(0, 300)}`,
    });
  },
});

/** Lista planos e buckets de um grupo do Microsoft 365 (ajuda o admin a configurar o departamento). */
export async function listarPlanosDoGrupo(grupoId) {
  const planos = await chamarGraph('GET', `/groups/${encodeURIComponent(grupoId)}/planner/plans?$select=id,title`);
  const resultado = [];
  for (const plano of planos.dados.value) {
    const buckets = await chamarGraph('GET', `/planner/plans/${plano.id}/buckets?$select=id,name`);
    resultado.push({ id: plano.id, titulo: plano.title, buckets: buckets.dados.value.map((b) => ({ id: b.id, nome: b.name })) });
  }
  return resultado;
}
