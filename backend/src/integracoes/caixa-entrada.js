/**
 * Leitura da caixa monitorada (INBOX_MAILBOX) — é aqui que o fluxo OBRIGATÓRIO de e-mail chega à Central.
 *
 * Como funciona:
 *  1. O usuário continua enviando o e-mail pelo Outlook para chamados@wticorp.com.br (com ou sem [SMART]).
 *  2. A WTI recebe e abre o chamado dela normalmente (nada muda para a WTI nem para o usuário).
 *  3. Uma regra de fluxo de e-mail do Exchange Online copia (Cco) a mensagem para a caixa monitorada.
 *  4. Este módulo lê a caixa pelo Microsoft Graph e cria o chamado na Central, na categoria configurada
 *     (padrão para e-mails sem tag; categoria da tag para [SMART]).
 *  5. A mensagem é movida para a pasta "Processados".
 *
 * Também trata: respostas a chamados existentes (viram comentários) e "ecos" dos e-mails que a
 * própria Central enviou à WTI (ignorados, para não duplicar).
 */
import { db } from '../db/pool.js';
import { config } from '../config/env.js';
import { logger } from '../lib/logger.js';
import {
  destinatarioContem,
  extrairMessageIds,
  normalizarEmail,
  numeroChamadoNoAssunto,
  resolverCategoriaPorAssunto,
  tituloAPartirDoAssunto,
} from '../lib/roteamento-email.js';
import { htmlParaTexto, textoDaResposta } from '../lib/texto-email.js';
import { salvarConteudo } from '../middlewares/anexos.js';
import { abrirChamado, comentar } from '../modulos/chamados/chamados.servico.js';
import { obterOuCriarPorEmail } from '../modulos/usuarios/usuarios.servico.js';
import { chamarGraph } from './graph.js';
import { CABECALHO_CHAMADO, CABECALHO_ORIGEM, VALOR_ORIGEM } from './wti.js';

let lendo = false;
let ultimaLeitura = null;
const pastas = new Map();

export const situacaoCaixaEntrada = () => ({
  habilitada: config.caixaEntrada.habilitada,
  caixa: config.caixaEntrada.caixa || null,
  intervaloSegundos: config.caixaEntrada.intervaloSegundos,
  ultimaLeitura,
});

/** Converte a mensagem do Graph para o formato interno. */
export function normalizarMensagemGraph(m) {
  const corpo = m.body?.contentType === 'html' ? htmlParaTexto(m.body?.content) : String(m.body?.content ?? '');
  return {
    graphId: m.id,
    internetMessageId: m.internetMessageId,
    conversationId: m.conversationId,
    assunto: m.subject ?? '',
    de: { nome: m.from?.emailAddress?.name ?? '', email: normalizarEmail(m.from?.emailAddress?.address) },
    para: (m.toRecipients ?? []).map((r) => normalizarEmail(r.emailAddress?.address)),
    cc: (m.ccRecipients ?? []).map((r) => normalizarEmail(r.emailAddress?.address)),
    recebidoEm: m.receivedDateTime ? new Date(m.receivedDateTime) : new Date(),
    enviadoEm: m.sentDateTime ? new Date(m.sentDateTime) : m.receivedDateTime ? new Date(m.receivedDateTime) : new Date(),
    corpoTexto: corpo.replace(/\r\n/g, '\n').trim(),
    cabecalhos: Object.fromEntries((m.internetMessageHeaders ?? []).map((h) => [String(h.name).toLowerCase(), h.value])),
  };
}

async function registrarIgnorado(msg, acao, chamadoId = null) {
  const exec = await db();
  await exec.executar("DELETE FROM dbo.EmailEntrada WHERE InternetMessageId = @m AND Status = 'ERRO'", { m: msg.internetMessageId });
  await exec.executar(
    `INSERT INTO dbo.EmailEntrada (InternetMessageId, GraphMessageId, ConversationId, Remetente, Assunto, RecebidoEm, Status, Acao, ChamadoId, Tentativas)
     VALUES (@m, @g, @c, @r, @a, @rec, 'IGNORADO', @acao, @ch, 1)`,
    { m: msg.internetMessageId, g: msg.graphId ?? null, c: msg.conversationId ?? null, r: msg.de.email || null, a: String(msg.assunto).slice(0, 400), rec: msg.recebidoEm, acao, ch: chamadoId },
  );
}

async function registrarErro(msg, erro) {
  const exec = await db();
  const r = await exec.obter(
    `MERGE dbo.EmailEntrada AS alvo
     USING (SELECT @m AS InternetMessageId) AS origem ON alvo.InternetMessageId = origem.InternetMessageId
     WHEN MATCHED THEN UPDATE SET Status = 'ERRO', Erro = @erro, Tentativas = alvo.Tentativas + 1, AtualizadoEm = SYSUTCDATETIME()
     WHEN NOT MATCHED THEN INSERT (InternetMessageId, GraphMessageId, Remetente, Assunto, RecebidoEm, Status, Erro, Tentativas)
                           VALUES (@m, @g, @r, @a, @rec, 'ERRO', @erro, 1)
     OUTPUT inserted.Tentativas;`,
    { m: msg.internetMessageId, g: msg.graphId ?? null, r: msg.de?.email || null, a: String(msg.assunto ?? '').slice(0, 400), rec: msg.recebidoEm ?? null, erro: String(erro.message).slice(0, 2000) },
  );
  return r?.Tentativas ?? 1;
}

/** Procura o chamado ao qual a mensagem responde: "[Chamado #N]" no assunto ou cabeçalhos In-Reply-To/References. */
async function localizarChamadoReferenciado(msg) {
  const exec = await db();
  const numero = numeroChamadoNoAssunto(msg.assunto);
  if (numero) {
    const c = await exec.obter('SELECT Id FROM dbo.Chamado WHERE Id = @id', { id: numero });
    if (c) return c.Id;
  }
  const ids = extrairMessageIds(msg.cabecalhos['in-reply-to'], msg.cabecalhos.references);
  if (ids.length) {
    const parametros = Object.fromEntries(ids.map((id, i) => [`m${i}`, id]));
    const lista = ids.map((_, i) => `@m${i}`).join(', ');
    const c = await exec.obter(
      `SELECT TOP 1 ChamadoId AS Id FROM (
         SELECT Id AS ChamadoId FROM dbo.Chamado WHERE EmailInternetMessageId IN (${lista})
         UNION ALL SELECT ChamadoId FROM dbo.EmailEntrada WHERE ChamadoId IS NOT NULL AND InternetMessageId IN (${lista})
       ) x`,
      parametros,
    );
    if (c) return c.Id;
  }
  return null;
}

/** Salva anexos do e-mail (ignora imagens pequenas embutidas — normalmente logos de assinatura). */
async function salvarAnexosDoEmail(anexos) {
  const salvos = [];
  for (const a of anexos) {
    if (a.inline && a.conteudo.length < config.caixaEntrada.anexoInlineMinKb * 1024) continue;
    if (a.conteudo.length > config.uploads.maxArquivoMb * 1024 * 1024) continue;
    const salvo = await salvarConteudo(a);
    if (salvo) salvos.push(salvo);
  }
  return salvos;
}

/**
 * Decide o que fazer com uma mensagem. Exportada para testes e para a simulação em DEV/HML.
 * @returns {Promise<{acao: string, chamadoId?: number, categoria?: string, tag?: string|null}>}
 */
export async function processarMensagem(msg, { obterAnexos = async () => [] } = {}) {
  const exec = await db();
  if (!msg.internetMessageId) msg.internetMessageId = `<sem-message-id-${msg.graphId ?? Date.now()}@central-chamados>`;

  const jaProcessada = await exec.obter('SELECT Status, Acao, ChamadoId FROM dbo.EmailEntrada WHERE InternetMessageId = @m', { m: msg.internetMessageId });
  if (jaProcessada && jaProcessada.Status !== 'ERRO') return { acao: 'DUPLICADO', chamadoId: jaProcessada.ChamadoId };

  // 1) Eco de um e-mail que a própria Central enviou à WTI
  if (String(msg.cabecalhos[CABECALHO_ORIGEM] ?? '').toLowerCase() === VALOR_ORIGEM.toLowerCase()) {
    const chamadoId = Number(msg.cabecalhos[CABECALHO_CHAMADO]) || null;
    await registrarIgnorado(msg, 'ECO_PLATAFORMA', chamadoId);
    return { acao: 'ECO_PLATAFORMA', chamadoId };
  }
  const remetente = msg.de.email;
  const caixasDaCentral = [config.caixaEntrada.caixa, config.email.remetente].filter(Boolean);
  if (!remetente || caixasDaCentral.includes(remetente)) {
    await registrarIgnorado(msg, 'ECO_PLATAFORMA');
    return { acao: 'ECO_PLATAFORMA' };
  }

  // 2) Resposta a um chamado existente -> comentário
  const chamadoReferenciado = await localizarChamadoReferenciado(msg);
  if (chamadoReferenciado) {
    const autor = await obterOuCriarPorEmail({ email: remetente, nome: msg.de.nome, origem: 'EMAIL' });
    const arquivos = await salvarAnexosDoEmail(await obterAnexos());
    await comentar(
      chamadoReferenciado,
      { texto: textoDaResposta(msg.corpoTexto), interno: false },
      autor,
      { arquivos, origem: 'EMAIL', email: { ...msg, remetente } },
    );
    return { acao: 'COMENTARIO_ADICIONADO', chamadoId: chamadoReferenciado };
  }

  // 3) Novo chamado: só para mensagens enviadas à WTI (cópia feita pela regra do Exchange)
  const enviadaParaWti = destinatarioContem([...msg.para, ...msg.cc], config.wti.email);
  if (!enviadaParaWti && config.caixaEntrada.exigirDestinatarioWti) {
    await registrarIgnorado(msg, 'FORA_DO_ESCOPO');
    return { acao: 'FORA_DO_ESCOPO' };
  }

  const categorias = await exec.listar('SELECT Id, Nome, DepartamentoId, TagAssuntoWti, PadraoEmailWti, Ativo, PrioridadePadrao FROM dbo.Categoria WHERE Ativo = 1');
  const { categoria, tag } = resolverCategoriaPorAssunto(msg.assunto, categorias);
  const solicitante = await obterOuCriarPorEmail({ email: remetente, nome: msg.de.nome, origem: 'EMAIL' });
  const arquivos = await salvarAnexosDoEmail(await obterAnexos());
  const chamado = await abrirChamado({
    dados: {
      titulo: tituloAPartirDoAssunto(msg.assunto, tag).slice(0, 200),
      descricao: msg.corpoTexto || '(e-mail sem texto)',
      categoriaId: categoria.Id,
      prioridade: categoria.PrioridadePadrao,
      dataOcorrencia: msg.enviadoEm,
      setorSolicitante: solicitante.setor,
    },
    solicitante,
    origem: 'EMAIL',
    arquivos,
    email: { ...msg, remetente, tag },
  });
  return { acao: 'CHAMADO_CRIADO', chamadoId: chamado.id, categoria: categoria.Nome, tag };
}

/* ---------------- Microsoft Graph ---------------- */

const caixaUrl = () => `/users/${encodeURIComponent(config.caixaEntrada.caixa)}`;

async function garantirPasta(nome) {
  if (pastas.has(nome)) return pastas.get(nome);
  const filtro = encodeURIComponent(`displayName eq '${nome.replace(/'/g, "''")}'`);
  const busca = await chamarGraph('GET', `${caixaUrl()}/mailFolders?$filter=${filtro}&$select=id,displayName`, { idsImutaveis: true });
  let id = busca.dados.value?.[0]?.id;
  if (!id) {
    const criada = await chamarGraph('POST', `${caixaUrl()}/mailFolders`, { corpo: { displayName: nome }, idsImutaveis: true });
    id = criada.dados.id;
  }
  pastas.set(nome, id);
  return id;
}

async function baixarAnexos(mensagemId) {
  const lista = await chamarGraph('GET', `${caixaUrl()}/messages/${encodeURIComponent(mensagemId)}/attachments?$select=id,name,contentType,size,isInline`, { idsImutaveis: true });
  const anexos = [];
  for (const a of lista.dados.value ?? []) {
    if (a['@odata.type'] !== '#microsoft.graph.fileAttachment') continue; // itens/links anexados são ignorados
    if (a.size > config.uploads.maxArquivoMb * 1024 * 1024 * 1.4) continue;
    const bruto = await chamarGraph('GET', `${caixaUrl()}/messages/${encodeURIComponent(mensagemId)}/attachments/${encodeURIComponent(a.id)}/$value`, { idsImutaveis: true, binario: true });
    anexos.push({ nome: a.name, tipo: a.contentType, conteudo: bruto.dados, inline: Boolean(a.isInline) });
  }
  return anexos;
}

const CAMPOS_MENSAGEM =
  'id,internetMessageId,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,sentDateTime,body,internetMessageHeaders';

/** Lê a caixa monitorada (chamado pelo agendador a cada INBOX_POLL_SECONDS). */
export async function lerCaixaDeEntrada() {
  if (!config.caixaEntrada.habilitada) return { habilitada: false };
  if (lendo) return { emAndamento: true };
  lendo = true;
  const resumo = { lidas: 0, chamadosCriados: 0, comentarios: 0, ignoradas: 0, erros: 0 };
  try {
    const processados = await garantirPasta(config.caixaEntrada.pastaProcessados);
    const lista = await chamarGraph('GET', `${caixaUrl()}/mailFolders/inbox/messages?$top=25&$orderby=receivedDateTime asc&$select=id`, { idsImutaveis: true });
    for (const { id } of lista.dados.value ?? []) {
      resumo.lidas++;
      let msg = { internetMessageId: `<graph-${id}>`, graphId: id, assunto: '', de: {} };
      try {
        const completa = await chamarGraph('GET', `${caixaUrl()}/messages/${encodeURIComponent(id)}?$select=${CAMPOS_MENSAGEM}`, { idsImutaveis: true, corpoEmTexto: true });
        msg = normalizarMensagemGraph(completa.dados);
        const r = await processarMensagem(msg, { obterAnexos: () => baixarAnexos(id) });
        if (r.acao === 'CHAMADO_CRIADO') resumo.chamadosCriados++;
        else if (r.acao === 'COMENTARIO_ADICIONADO') resumo.comentarios++;
        else resumo.ignoradas++;
        await chamarGraph('POST', `${caixaUrl()}/messages/${encodeURIComponent(id)}/move`, { corpo: { destinationId: processados }, idsImutaveis: true });
      } catch (erro) {
        resumo.erros++;
        logger.error(`Caixa de entrada: falha ao processar "${msg.assunto}"`, erro);
        const tentativas = await registrarErro(msg, erro).catch(() => 1);
        if (tentativas >= config.caixaEntrada.maxTentativas) {
          const pastaErros = await garantirPasta(config.caixaEntrada.pastaErros).catch(() => null);
          if (pastaErros) {
            await chamarGraph('POST', `${caixaUrl()}/messages/${encodeURIComponent(id)}/move`, { corpo: { destinationId: pastaErros }, idsImutaveis: true }).catch(() => null);
          }
        }
      }
    }
    ultimaLeitura = { em: new Date(), resumo };
    return resumo;
  } catch (erro) {
    ultimaLeitura = { em: new Date(), erro: erro.message };
    throw erro;
  } finally {
    lendo = false;
  }
}

/** Últimos e-mails processados (tela de Integrações). */
export async function listarEmailsRecentes(limite = 30) {
  const linhas = await (await db()).listar(
    `SELECT TOP (@limite) Id, Remetente, Assunto, RecebidoEm, Status, Acao, ChamadoId, Erro, Tentativas, AtualizadoEm
       FROM dbo.EmailEntrada ORDER BY Id DESC`,
    { limite },
  );
  return linhas.map((l) => ({
    id: l.Id,
    remetente: l.Remetente,
    assunto: l.Assunto,
    recebidoEm: l.RecebidoEm,
    status: l.Status,
    acao: l.Acao,
    chamadoId: l.ChamadoId,
    erro: l.Erro,
    tentativas: l.Tentativas,
    atualizadoEm: l.AtualizadoEm,
  }));
}
