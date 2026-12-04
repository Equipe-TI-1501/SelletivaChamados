/**
 * Administração > Integrações: situação do fluxo WTI, caixa monitorada, fila e Microsoft Planner.
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config, graphConfigurado } from '../../config/env.js';
import { db } from '../../db/pool.js';
import { idDoParametro, invalido, naoEncontrado, validar } from '../../lib/erros.js';
import { normalizarEmail } from '../../lib/roteamento-email.js';
import { autenticar, exigirAdmin } from '../../middlewares/autenticacao.js';
import { lerCaixaDeEntrada, listarEmailsRecentes, processarMensagem, situacaoCaixaEntrada } from '../../integracoes/caixa-entrada.js';
import { dispararProcessamento, enfileirar, processarFila, processarItemAgora, resumoFila } from '../../integracoes/fila.js';
import { chamarGraph, obterTokenAplicativo } from '../../integracoes/graph.js';
import { listarPlanosDoGrupo } from '../../integracoes/planner.js';

const router = Router();
router.use(autenticar, exigirAdmin);

router.get('/status', async (req, res) => {
  res.json({
    ambiente: config.ambiente,
    graphConfigurado: graphConfigurado(),
    wti: { modo: config.wti.modo, email: config.wti.email, modoRemetente: config.wti.modoRemetente, limiteAnexosMb: config.wti.limiteAnexosMb },
    email: { modo: config.email.modo, remetente: config.email.remetente || null },
    caixaEntrada: situacaoCaixaEntrada(),
    planner: { habilitado: config.planner.habilitado },
    sso: { habilitado: config.sso.habilitado },
    fila: await resumoFila(),
  });
});

/* ---------------- Caixa monitorada (fluxo de e-mail obrigatório) ---------------- */

router.post('/caixa-entrada/ler', async (req, res) => {
  if (!config.caixaEntrada.habilitada) throw invalido('A leitura da caixa monitorada está desabilitada (INBOX_ENABLED=false).');
  res.json(await lerCaixaDeEntrada());
});

router.get('/emails', async (req, res) => {
  res.json(await listarEmailsRecentes(Math.min(Math.max(Number(req.query.limite) || 30, 1), 200)));
});

/**
 * Simula a chegada de um e-mail enviado pelo Outlook para chamados@wticorp.com.br
 * (desenvolvimento e homologação). Percorre exatamente o mesmo código da leitura real.
 */
router.post('/simular-email', async (req, res) => {
  if (config.ehProducao) throw invalido('A simulação de e-mail não está disponível em produção.');
  const dados = validar(
    z.object({
      remetenteEmail: z.string().trim().toLowerCase().email('Informe o e-mail do remetente.'),
      remetenteNome: z.string().trim().max(150).optional().default(''),
      assunto: z.string().trim().min(1, 'Informe o assunto.').max(300),
      corpo: z.string().trim().max(20000).optional().default(''),
      para: z.string().trim().toLowerCase().optional(),
    }),
    req.body ?? {},
  );
  const agora = new Date();
  const mensagem = {
    graphId: null,
    internetMessageId: `<simulado-${crypto.randomUUID()}@central-chamados.local>`,
    conversationId: null,
    assunto: dados.assunto,
    de: { nome: dados.remetenteNome, email: normalizarEmail(dados.remetenteEmail) },
    para: (dados.para || config.wti.email).split(/[;,]/).map(normalizarEmail).filter(Boolean),
    cc: [],
    recebidoEm: agora,
    enviadoEm: agora,
    corpoTexto: dados.corpo,
    cabecalhos: {},
  };
  res.json(await processarMensagem(mensagem));
});

router.post('/testar-graph', async (req, res) => {
  if (!graphConfigurado()) throw invalido('Configure AZURE_TENANT_ID, AZURE_CLIENT_ID e AZURE_CLIENT_SECRET no arquivo .env do ambiente.');
  const resultado = { token: false, caixas: [] };
  try {
    await obterTokenAplicativo();
    resultado.token = true;
  } catch (erro) {
    return res.json({ ...resultado, erro: `Falha ao obter token no Entra ID: ${erro.message}` });
  }
  const caixas = [...new Set([config.caixaEntrada.caixa, config.email.remetente].filter(Boolean))];
  for (const caixa of caixas) {
    try {
      const r = await chamarGraph('GET', `/users/${encodeURIComponent(caixa)}/mailFolders/inbox?$select=id,totalItemCount,unreadItemCount`, { tentativas: 1 });
      resultado.caixas.push({ caixa, ok: true, itens: r.dados.totalItemCount, naoLidos: r.dados.unreadItemCount });
    } catch (erro) {
      resultado.caixas.push({ caixa, ok: false, erro: erro.message });
    }
  }
  return res.json(resultado);
});

/* ---------------- Fila de integrações ---------------- */

router.post('/fila/processar', async (req, res) => {
  res.json(await processarFila({ limite: 50 }));
});

router.post('/fila/:id/reprocessar', async (req, res) => {
  const id = idDoParametro(req.params.id, 'Item da fila não encontrado.');
  const exec = await db();
  const r = await exec.executar(
    `UPDATE dbo.FilaIntegracao SET Status = 'PENDENTE', Tentativas = 0, ProximaTentativaEm = SYSUTCDATETIME(), AtualizadoEm = SYSUTCDATETIME()
      WHERE Id = @id AND Status IN ('ERRO', 'FALHOU', 'DESCARTADO')`,
    { id },
  );
  if (!r.rowsAffected?.[0]) throw naoEncontrado('Item não encontrado ou não está com erro.');
  const resultado = await processarItemAgora(id);
  res.json({ ok: Boolean(resultado?.ok), erro: resultado?.erro?.message ?? null, fila: await resumoFila() });
});

router.post('/fila/:id/descartar', async (req, res) => {
  const id = idDoParametro(req.params.id, 'Item da fila não encontrado.');
  const r = await (await db()).executar(
    `UPDATE dbo.FilaIntegracao SET Status = 'DESCARTADO', AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id AND Status IN ('PENDENTE', 'ERRO', 'FALHOU')`,
    { id },
  );
  if (!r.rowsAffected?.[0]) throw naoEncontrado('Item não encontrado ou já processado.');
  res.json({ ok: true, fila: await resumoFila() });
});

/* ---------------- Microsoft Planner ---------------- */

router.get('/planner/planos', async (req, res) => {
  if (!graphConfigurado()) throw invalido('Configure o aplicativo do Entra ID (AZURE_*) para consultar o Planner.');
  const grupoId = String(req.query.grupoId ?? '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(grupoId)) throw invalido('Informe o ID (GUID) do grupo do Microsoft 365 dono do plano.');
  res.json(await listarPlanosDoGrupo(grupoId));
});

/** Cria/atualiza no Planner as tarefas dos chamados em aberto (e dos concluídos recentes ainda sem tarefa). */
router.post('/planner/sincronizar-tudo', async (req, res) => {
  if (!config.planner.habilitado) throw invalido('A integração com o Planner está desabilitada (PLANNER_ENABLED=false).');
  const exec = await db();
  const chamados = await exec.listar(
    `SELECT TOP 2000 c.Id FROM dbo.Chamado c JOIN dbo.Departamento d ON d.Id = c.DepartamentoId
      WHERE d.Ativo = 1 AND d.PlannerPlanId IS NOT NULL
        AND (c.Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO') OR (c.PlannerTaskId IS NULL AND c.CriadoEm > DATEADD(DAY, -90, SYSUTCDATETIME())))
        AND NOT EXISTS (SELECT 1 FROM dbo.FilaIntegracao f WHERE f.ChamadoId = c.Id AND f.Tipo = 'PLANNER_SINCRONIZAR' AND f.Status IN ('PENDENTE', 'PROCESSANDO'))
      ORDER BY c.Id`,
  );
  for (const c of chamados) await enfileirar(exec, 'PLANNER_SINCRONIZAR', { chamadoId: c.Id });
  dispararProcessamento();
  res.json({ enfileirados: chamados.length });
});

export default router;
