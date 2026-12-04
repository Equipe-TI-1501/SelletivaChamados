/**
 * Envio de e-mails da Central.
 * EMAIL_MODE:
 *   - arquivo    (padrão em desenvolvimento): grava .eml em backend/tmp/emails — abra com duplo clique no Outlook
 *   - graph      : envia pelo Microsoft Graph a partir da caixa de serviço (EMAIL_SENDER)
 *   - desativado : não envia nada
 */
import fs from 'node:fs';
import path from 'node:path';
import { config, BACKEND_ROOT } from '../config/env.js';
import { montarEml } from '../lib/eml.js';
import { enviarEmailGraph } from './graph.js';

const ARQUIVO_LOGO = path.join(BACKEND_ROOT, 'assets', 'logo-selletiva-branco.png');
let logoEmCache = null;

/** Logo branco embutido (cid:logo-selletiva) usado no cabeçalho vermelho dos e-mails. */
export function anexoLogo() {
  if (!logoEmCache) {
    logoEmCache = fs.existsSync(ARQUIVO_LOGO) ? fs.readFileSync(ARQUIVO_LOGO) : null;
  }
  return logoEmCache ? { nome: 'selletiva.png', tipo: 'image/png', conteudo: logoEmCache, contentId: 'logo-selletiva' } : null;
}

const paraNomeArquivo = (texto) =>
  String(texto || 'email')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9#]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

async function gravarEml(mensagem) {
  await fs.promises.mkdir(config.email.pastaArquivos, { recursive: true });
  const nome = `${new Date().toISOString().replace(/[:.]/g, '-')}_${paraNomeArquivo(mensagem.assunto)}.eml`;
  const caminho = path.join(config.email.pastaArquivos, nome);
  await fs.promises.writeFile(caminho, montarEml(mensagem));
  return caminho;
}

/**
 * @param {object} mensagem { de?, para[], cc?, responderPara?, assunto, html, anexos?, cabecalhos?, incluirLogo? }
 * @param {object} [opcoes] { modo } para forçar um modo (ex.: WTI simulado grava arquivo)
 */
export async function enviarEmail(mensagem, { modo = config.email.modo } = {}) {
  if (!mensagem.para?.length) return { ignorado: 'sem destinatário' };
  if (modo === 'desativado') return { ignorado: 'e-mail desativado' };

  const anexos = [...(mensagem.anexos || [])];
  if (mensagem.incluirLogo) {
    const logo = anexoLogo();
    if (logo) anexos.push(logo);
  }
  const de = mensagem.de || config.email.remetente || 'central-chamados@selletiva.local';
  const completa = { ...mensagem, de, anexos };

  if (modo === 'arquivo') return { arquivo: await gravarEml(completa) };
  if (modo === 'graph') {
    await enviarEmailGraph({ ...completa, remetente: de });
    return { enviado: true };
  }
  throw new Error(`EMAIL_MODE desconhecido: ${modo}`);
}
