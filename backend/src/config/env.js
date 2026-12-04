/**
 * Carrega e valida a configuração da aplicação.
 *
 * O ambiente é escolhido por (nesta ordem):
 *   1. argumento de linha de comando  --env=homologacao
 *   2. variável de ambiente APP_ENV
 *   3. padrão: desenvolvimento
 *
 * Em seguida é lido o arquivo backend/.env.<ambiente> (se existir).
 * Variáveis já definidas no sistema operacional/serviço TÊM PRECEDÊNCIA sobre o arquivo,
 * o que permite configurar homologação/produção sem gravar segredos em disco.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
export const PROJECT_ROOT = path.resolve(BACKEND_ROOT, '..');

export const AMBIENTES = ['desenvolvimento', 'homologacao', 'producao'];

function ambienteDaLinhaDeComando() {
  const arg = process.argv.find((a) => a.startsWith('--env='));
  return arg ? arg.slice('--env='.length) : undefined;
}

export const APP_ENV = (ambienteDaLinhaDeComando() || process.env.APP_ENV || 'desenvolvimento').trim().toLowerCase();
if (!AMBIENTES.includes(APP_ENV)) {
  throw new Error(`Ambiente inválido: "${APP_ENV}". Valores aceitos: ${AMBIENTES.join(', ')}.`);
}
process.env.APP_ENV = APP_ENV;

export const ARQUIVO_ENV = path.join(BACKEND_ROOT, `.env.${APP_ENV}`);
if (fs.existsSync(ARQUIVO_ENV)) {
  process.loadEnvFile(ARQUIVO_ENV);
}

const e = process.env;

const bool = (valor, padrao = false) => {
  if (valor === undefined || valor === null || String(valor).trim() === '') return padrao;
  return ['1', 'true', 'sim', 's', 'yes', 'y', 'on'].includes(String(valor).trim().toLowerCase());
};
const int = (valor, padrao) => {
  const n = Number.parseInt(valor, 10);
  return Number.isFinite(n) ? n : padrao;
};
const lista = (valor) =>
  String(valor || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
const texto = (valor, padrao = '') => (valor === undefined || valor === null ? padrao : String(valor).trim());

const appUrl = texto(e.APP_URL, 'http://localhost:5173').replace(/\/+$/, '');
const avisos = [];

let jwtSegredo = texto(e.JWT_SECRET);
if (!jwtSegredo) {
  if (APP_ENV === 'desenvolvimento') {
    jwtSegredo = crypto.randomBytes(48).toString('hex');
    avisos.push('JWT_SECRET não definido: usando segredo temporário (as sessões caem a cada reinício).');
  }
}

export const config = Object.freeze({
  ambiente: APP_ENV,
  ehDesenvolvimento: APP_ENV === 'desenvolvimento',
  ehHomologacao: APP_ENV === 'homologacao',
  ehProducao: APP_ENV === 'producao',
  porta: int(e.PORT, 3333),
  // Interface de rede da API. 127.0.0.1 = só este computador (padrão em DEV); vazio = todas as interfaces.
  host: texto(e.HOST, APP_ENV === 'desenvolvimento' ? '127.0.0.1' : ''),
  appUrl,
  timeZone: texto(e.APP_TIMEZONE, 'America/Sao_Paulo'),
  confiarProxy: bool(e.TRUST_PROXY, false),
  servirFrontend: bool(e.SERVE_FRONTEND, APP_ENV !== 'desenvolvimento'),
  logNivel: texto(e.LOG_LEVEL, 'info').toLowerCase(),

  db: Object.freeze({
    driver: texto(e.DB_DRIVER, 'tedious').toLowerCase(), // tedious | msnodesqlv8
    servidor: texto(e.DB_SERVER, 'localhost'),
    porta: int(e.DB_PORT, 1433),
    instancia: texto(e.DB_INSTANCE),
    banco: texto(e.DB_NAME, 'Banco_Selletiva_Chamados_DEV'),
    usuario: texto(e.DB_USER),
    senha: e.DB_PASSWORD ?? '',
    criptografar: bool(e.DB_ENCRYPT, false),
    confiarCertificado: bool(e.DB_TRUST_SERVER_CERTIFICATE, true),
    connectionString: texto(e.DB_CONNECTION_STRING), // usado apenas com msnodesqlv8
    usuarioMigracao: texto(e.DB_MIGRATION_USER),
    senhaMigracao: e.DB_MIGRATION_PASSWORD ?? '',
    poolMax: int(e.DB_POOL_MAX, 10),
  }),

  auth: Object.freeze({
    jwtSegredo,
    sessaoHoras: int(e.SESSION_HOURS, 10),
    cookieNome: 'sel_sessao',
    cookieSeguro: bool(e.COOKIE_SECURE, APP_ENV !== 'desenvolvimento'),
    loginLocalHabilitado: bool(e.AUTH_LOCAL_ENABLED, true),
    dominiosPermitidos: lista(e.AUTH_ALLOWED_DOMAINS || 'selletivaseguros.com.br').map((d) => d.toLowerCase()),
  }),

  // Registro de aplicativo no Microsoft Entra ID (usado por SSO, Graph: e-mail e Planner)
  entra: Object.freeze({
    tenantId: texto(e.AZURE_TENANT_ID),
    clientId: texto(e.AZURE_CLIENT_ID),
    clientSecret: e.AZURE_CLIENT_SECRET ?? '',
  }),

  sso: Object.freeze({
    habilitado: bool(e.SSO_ENABLED, false),
    redirectUri: texto(e.SSO_REDIRECT_URI, `${appUrl}/api/auth/sso/retorno`),
    criarUsuarioAutomaticamente: bool(e.SSO_AUTO_PROVISION, true),
  }),

  email: Object.freeze({
    modo: texto(e.EMAIL_MODE, 'arquivo').toLowerCase(), // arquivo | graph | desativado
    remetente: texto(e.EMAIL_SENDER).toLowerCase(), // caixa de serviço que envia as notificações
    pastaArquivos: path.resolve(BACKEND_ROOT, texto(e.EMAIL_FILE_DIR, 'tmp/emails')),
  }),

  wti: Object.freeze({
    modo: texto(e.WTI_MODE, 'simulado').toLowerCase(), // simulado | real
    email: texto(e.WTI_EMAIL, 'chamados@wticorp.com.br').toLowerCase(),
    modoRemetente: texto(e.WTI_SENDER_MODE, 'solicitante').toLowerCase(), // solicitante | caixa_servico
    // sendMail do Graph aceita ~4 MB por requisição; base64 infla 33% => 2 MB de anexos é o limite seguro
    limiteAnexosMb: Number.parseFloat(e.WTI_ATTACHMENTS_MAX_MB) > 0 ? Number.parseFloat(e.WTI_ATTACHMENTS_MAX_MB) : 2,
  }),

  caixaEntrada: Object.freeze({
    habilitada: bool(e.INBOX_ENABLED, false),
    caixa: texto(e.INBOX_MAILBOX).toLowerCase(),
    pastaProcessados: texto(e.INBOX_PROCESSED_FOLDER, 'Processados'),
    pastaErros: texto(e.INBOX_ERROR_FOLDER, 'Erros-Processamento'),
    intervaloSegundos: int(e.INBOX_POLL_SECONDS, 60),
    exigirDestinatarioWti: bool(e.INBOX_REQUIRE_WTI_RECIPIENT, true),
    anexoInlineMinKb: int(e.INBOX_INLINE_MIN_KB, 15),
    maxTentativas: int(e.INBOX_MAX_ATTEMPTS, 5),
  }),

  planner: Object.freeze({
    habilitado: bool(e.PLANNER_ENABLED, false),
  }),

  uploads: Object.freeze({
    pasta: path.resolve(BACKEND_ROOT, texto(e.UPLOAD_DIR, 'uploads')),
    maxArquivoMb: int(e.UPLOAD_MAX_FILE_MB, 10),
    maxArquivos: int(e.UPLOAD_MAX_FILES, 5),
  }),

  fila: Object.freeze({
    intervaloSegundos: int(e.QUEUE_POLL_SECONDS, 15),
    maxTentativas: int(e.QUEUE_MAX_ATTEMPTS, 8),
  }),

  admin: Object.freeze({
    email: texto(e.ADMIN_EMAIL, 'admin@selletiva.local').toLowerCase(),
    nome: texto(e.ADMIN_NAME, 'Administrador da Central'),
    senhaInicial: e.ADMIN_INITIAL_PASSWORD ?? '',
  }),
});

export function graphConfigurado() {
  return Boolean(config.entra.tenantId && config.entra.clientId && config.entra.clientSecret);
}

/** Valida a configuração mínima. Em homologação/produção, problemas impedem a inicialização. */
export function validarConfiguracao() {
  const erros = [];
  if (!config.auth.jwtSegredo || (!config.ehDesenvolvimento && config.auth.jwtSegredo.length < 32)) {
    erros.push('JWT_SECRET deve ter pelo menos 32 caracteres.');
  }
  const exemplos = Object.entries({ JWT_SECRET: config.auth.jwtSegredo, DB_SERVER: config.db.servidor, DB_PASSWORD: config.db.senha, ADMIN_EMAIL: config.admin.email })
    .filter(([, valor]) => /[<>]/.test(String(valor ?? '')))
    .map(([nome]) => nome);
  if (exemplos.length) erros.push(`Substitua os textos de exemplo (<...>) em: ${exemplos.join(', ')}.`);
  if (config.db.driver === 'tedious' && (!config.db.usuario || !config.db.senha)) {
    erros.push('DB_USER e DB_PASSWORD são obrigatórios para o driver tedious (login SQL).');
  }
  if (!['tedious', 'msnodesqlv8'].includes(config.db.driver)) erros.push('DB_DRIVER deve ser "tedious" ou "msnodesqlv8".');
  if (!['arquivo', 'graph', 'desativado'].includes(config.email.modo)) erros.push('EMAIL_MODE deve ser arquivo, graph ou desativado.');
  if (!['simulado', 'real'].includes(config.wti.modo)) erros.push('WTI_MODE deve ser simulado ou real.');
  if (!['solicitante', 'caixa_servico'].includes(config.wti.modoRemetente)) erros.push('WTI_SENDER_MODE deve ser solicitante ou caixa_servico.');

  const precisaGraph = config.email.modo === 'graph' || config.wti.modo === 'real' || config.caixaEntrada.habilitada || config.planner.habilitado || config.sso.habilitado;
  if (precisaGraph && !graphConfigurado()) {
    erros.push('AZURE_TENANT_ID, AZURE_CLIENT_ID e AZURE_CLIENT_SECRET são obrigatórios quando e-mail/WTI real/caixa de entrada/Planner/SSO estão habilitados.');
  }
  if ((config.email.modo === 'graph' || config.wti.modoRemetente === 'caixa_servico') && !config.email.remetente) {
    erros.push('EMAIL_SENDER (caixa de serviço) é obrigatório quando EMAIL_MODE=graph ou WTI_SENDER_MODE=caixa_servico.');
  }
  if (config.caixaEntrada.habilitada && !config.caixaEntrada.caixa) erros.push('INBOX_MAILBOX é obrigatório quando INBOX_ENABLED=true.');
  if (config.wti.modo === 'real' && config.ehDesenvolvimento) {
    avisos.push('ATENÇÃO: WTI_MODE=real em DESENVOLVIMENTO — chamados de teste serão enviados de verdade para a WTI.');
  }
  return { erros, avisos };
}
