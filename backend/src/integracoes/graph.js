/**
 * Cliente mínimo do Microsoft Graph com autenticação de aplicativo (client credentials).
 * Permissões de APLICATIVO usadas (registro no Microsoft Entra ID):
 *   - Mail.Send            envio das notificações e do e-mail para a WTI
 *   - Mail.ReadWrite       leitura/movimentação da caixa monitorada (cópia dos e-mails à WTI)
 *   - Tasks.ReadWrite.All  criação/atualização de tarefas no Microsoft Planner
 *   - User.Read.All        localizar o id do usuário no Entra (atribuição no Planner, setor)
 * Restrinja Mail.* às caixas necessárias com "RBAC for Applications" do Exchange Online
 * (veja docs/05-fluxo-email-wti.md).
 */
import { config, graphConfigurado } from '../config/env.js';

const BASE = 'https://graph.microsoft.com/v1.0';
let tokenAtual = null;
let tokenExpiraEm = 0;

export class ErroGraph extends Error {
  constructor(mensagem, status, codigo, corpo) {
    super(mensagem);
    this.name = 'ErroGraph';
    this.status = status;
    this.codigo = codigo;
    this.corpo = corpo;
  }
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function obterTokenAplicativo() {
  if (!graphConfigurado()) {
    throw new ErroGraph('Microsoft Graph não configurado (AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET).', 0, 'NAO_CONFIGURADO');
  }
  if (tokenAtual && Date.now() < tokenExpiraEm - 120_000) return tokenAtual;
  const resposta = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(config.entra.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.entra.clientId,
      client_secret: config.entra.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const corpo = await resposta.json().catch(() => ({}));
  if (!resposta.ok) {
    throw new ErroGraph(`Falha ao obter token do Entra ID: ${corpo.error_description || corpo.error || resposta.status}`, resposta.status, corpo.error, corpo);
  }
  tokenAtual = corpo.access_token;
  tokenExpiraEm = Date.now() + Number(corpo.expires_in || 3600) * 1000;
  return tokenAtual;
}

/**
 * Chama o Graph com novas tentativas para 429/503/504 (respeitando Retry-After).
 * @param {string} metodo
 * @param {string} caminho  ex.: /users/x@y.com/sendMail
 * @param {object} [opcoes]
 * @param {any} [opcoes.corpo]            objeto JSON
 * @param {Record<string,string>} [opcoes.cabecalhos]
 * @param {boolean} [opcoes.idsImutaveis] envia Prefer: IdType="ImmutableId" (ids de e-mail estáveis ao mover)
 * @param {boolean} [opcoes.corpoEmTexto] envia Prefer: outlook.body-content-type="text"
 * @param {boolean} [opcoes.binario]      devolve Buffer (ex.: /attachments/{id}/$value)
 */
export async function chamarGraph(metodo, caminho, { corpo, cabecalhos = {}, idsImutaveis = false, corpoEmTexto = false, binario = false, tentativas = 4 } = {}) {
  const url = caminho.startsWith('https://') ? caminho : `${BASE}${caminho}`;
  const preferencias = [];
  if (idsImutaveis) preferencias.push('IdType="ImmutableId"');
  if (corpoEmTexto) preferencias.push('outlook.body-content-type="text"');

  for (let tentativa = 1; ; tentativa++) {
    const resposta = await fetch(url, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${await obterTokenAplicativo()}`,
        ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(preferencias.length ? { Prefer: preferencias.join(', ') } : {}),
        ...cabecalhos,
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(60_000),
    });

    if ([429, 503, 504].includes(resposta.status) && tentativa < tentativas) {
      const segundos = Math.min(60, Number(resposta.headers.get('retry-after')) || 2 ** tentativa);
      await esperar(segundos * 1000);
      continue;
    }
    if (resposta.status === 401 && tentativa === 1) {
      tokenAtual = null; // token expirado/revogado: renova uma vez
      continue;
    }
    if (binario && resposta.ok) {
      return { status: resposta.status, dados: Buffer.from(await resposta.arrayBuffer()), cabecalhos: resposta.headers };
    }
    const texto = await resposta.text();
    let json = null;
    try {
      json = texto ? JSON.parse(texto) : null;
    } catch {
      json = null;
    }
    if (!resposta.ok) {
      const erro = json?.error;
      throw new ErroGraph(
        `Graph ${metodo} ${caminho.split('?')[0]} -> ${resposta.status}: ${erro?.message || texto.slice(0, 300) || resposta.statusText}`,
        resposta.status,
        erro?.code,
        json,
      );
    }
    return { status: resposta.status, dados: json, cabecalhos: resposta.headers };
  }
}

const endereco = (e) => (typeof e === 'string' ? { address: e } : { address: e.email, ...(e.nome ? { name: e.nome } : {}) });

/**
 * Envia e-mail pelo Graph (POST /users/{remetente}/sendMail). O Graph responde 202 (aceito para entrega).
 * Cabeçalhos personalizados devem começar com "x-" (máx. ~5 por mensagem).
 */
export async function enviarEmailGraph({ remetente, para, cc = [], responderPara = [], assunto, html, anexos = [], cabecalhos = {}, salvarEmItensEnviados = true }) {
  const message = {
    subject: assunto,
    body: { contentType: 'HTML', content: html },
    toRecipients: para.map((e) => ({ emailAddress: endereco(e) })),
    ...(cc.length ? { ccRecipients: cc.map((e) => ({ emailAddress: endereco(e) })) } : {}),
    ...(responderPara.length ? { replyTo: responderPara.map((e) => ({ emailAddress: endereco(e) })) } : {}),
    ...(anexos.length
      ? {
          attachments: anexos.map((a) => ({
            '@odata.type': '#microsoft.graph.fileAttachment',
            name: a.nome,
            contentType: a.tipo || 'application/octet-stream',
            contentBytes: a.conteudo.toString('base64'),
            ...(a.contentId ? { contentId: a.contentId, isInline: true } : {}),
          })),
        }
      : {}),
    ...(Object.keys(cabecalhos).length
      ? { internetMessageHeaders: Object.entries(cabecalhos).map(([name, value]) => ({ name, value: String(value) })) }
      : {}),
  };
  const remetenteEmail = typeof remetente === 'string' ? remetente : remetente.email;
  await chamarGraph('POST', `/users/${encodeURIComponent(remetenteEmail)}/sendMail`, { corpo: { message, saveToSentItems: salvarEmItensEnviados } });
}
