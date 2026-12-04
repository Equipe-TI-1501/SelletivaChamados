/**
 * Upload e armazenamento de anexos.
 * - Arquivos ficam em UPLOAD_DIR/AAAA-MM/<uuid>.<ext> (nome aleatório: sem risco de path traversal).
 * - Só extensões de uma lista de permissões são aceitas (executáveis/scripts são bloqueados).
 * - O download é sempre "attachment" + nosniff (o navegador não executa o conteúdo).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { config } from '../config/env.js';
import { invalido } from '../lib/erros.js';

export const EXTENSOES_PERMITIDAS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp',
  '.pdf', '.txt', '.log', '.csv', '.xml', '.json',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods',
  '.zip', '.7z', '.rar', '.msg', '.eml',
]);

/** Corrige nomes UTF-8 que chegam decodificados como latin1 ("relatÃ³rio.pdf") e remove caracteres inválidos. */
export function corrigirNomeArquivo(nome) {
  let n = String(nome || 'arquivo');
  if (/[\u0080-ÿ]/.test(n)) {
    const convertido = Buffer.from(n, 'latin1').toString('utf8');
    if (!convertido.includes('�')) n = convertido;
  }
  n = n.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return (n || 'arquivo').slice(0, 200);
}

const subpastaDoMes = () => {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

/** Caminho absoluto do anexo, garantindo que está dentro da pasta de uploads. */
export function caminhoAnexo(nomeArmazenado) {
  const base = path.resolve(config.uploads.pasta);
  const completo = path.resolve(base, nomeArmazenado);
  if (!completo.startsWith(base + path.sep)) throw invalido('Caminho de anexo inválido.');
  return completo;
}

const armazenamento = multer.diskStorage({
  destination(req, file, cb) {
    const destino = path.join(config.uploads.pasta, subpastaDoMes());
    fs.mkdir(destino, { recursive: true }, (erro) => cb(erro, destino));
  },
  filename(req, file, cb) {
    cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`);
  },
});

/** Middleware: recebe até N arquivos no campo "anexos" (multipart/form-data). */
export const receberAnexos = multer({
  storage: armazenamento,
  limits: {
    fileSize: config.uploads.maxArquivoMb * 1024 * 1024,
    files: config.uploads.maxArquivos,
    fields: 30,
    fieldSize: 200 * 1024,
  },
  fileFilter(req, file, cb) {
    const nome = corrigirNomeArquivo(file.originalname);
    if (!EXTENSOES_PERMITIDAS.has(path.extname(nome).toLowerCase())) {
      return cb(invalido(`Tipo de arquivo não permitido: "${nome}". Envie imagens, PDF, documentos do Office, TXT, CSV ou ZIP.`));
    }
    file.originalname = nome;
    return cb(null, true);
  },
}).array('anexos', config.uploads.maxArquivos);

/** Converte os arquivos recebidos pelo multer no formato usado pelos serviços. */
export const arquivosDoUpload = (files = []) =>
  files.map((f) => ({
    nomeOriginal: f.originalname,
    nomeArmazenado: path.relative(config.uploads.pasta, f.path).split(path.sep).join('/'),
    tipoMime: f.mimetype || 'application/octet-stream',
    tamanho: f.size,
  }));

/** Grava um conteúdo em memória (ex.: anexo vindo de e-mail) e devolve o descritor. */
export async function salvarConteudo({ nome, tipo, conteudo }) {
  const nomeCorrigido = corrigirNomeArquivo(nome);
  const ext = path.extname(nomeCorrigido).toLowerCase();
  if (!EXTENSOES_PERMITIDAS.has(ext)) return null; // ignorado silenciosamente (ex.: .exe anexado ao e-mail)
  const sub = subpastaDoMes();
  await fs.promises.mkdir(path.join(config.uploads.pasta, sub), { recursive: true });
  const nomeArmazenado = `${sub}/${crypto.randomUUID()}${ext}`;
  await fs.promises.writeFile(caminhoAnexo(nomeArmazenado), conteudo);
  return { nomeOriginal: nomeCorrigido, nomeArmazenado, tipoMime: tipo || 'application/octet-stream', tamanho: conteudo.length };
}

/** Remove arquivos do disco (usado quando a gravação no banco falha). */
export async function removerArquivos(arquivos = []) {
  await Promise.allSettled(arquivos.map((a) => fs.promises.rm(caminhoAnexo(a.nomeArmazenado), { force: true })));
}
