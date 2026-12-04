import multer from 'multer';
import { ErroApp } from '../lib/erros.js';
import { logger } from '../lib/logger.js';
import { config } from '../config/env.js';

const numeroErroSql = (erro) => erro?.number ?? erro?.originalError?.info?.number ?? erro?.originalError?.number;

// eslint-disable-next-line no-unused-vars
export function tratarErros(erro, req, res, next) {
  if (res.headersSent) return undefined;

  if (erro instanceof ErroApp) {
    return res.status(erro.status).json({ erro: erro.message, codigo: erro.codigo, campos: erro.detalhes });
  }

  if (erro instanceof multer.MulterError) {
    const mensagens = {
      LIMIT_FILE_SIZE: `Cada anexo pode ter no máximo ${config.uploads.maxArquivoMb} MB.`,
      LIMIT_FILE_COUNT: `Envie no máximo ${config.uploads.maxArquivos} anexos por vez.`,
      LIMIT_UNEXPECTED_FILE: 'Campo de anexo inesperado.',
    };
    return res.status(400).json({ erro: mensagens[erro.code] ?? 'Falha no envio do anexo.', codigo: 'ANEXO_INVALIDO' });
  }

  if (erro?.type === 'entity.too.large') {
    return res.status(413).json({ erro: 'Conteúdo muito grande.', codigo: 'MUITO_GRANDE' });
  }
  if (erro?.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON inválido.', codigo: 'JSON_INVALIDO' });
  }

  if (erro?.code === 'ENOENT') {
    return res.status(404).json({ erro: 'Arquivo não encontrado no servidor.', codigo: 'ARQUIVO_NAO_ENCONTRADO' });
  }
  // Erros HTTP de bibliotecas (ex.: arquivo estático inexistente, requisição malformada)
  const statusHttp = erro?.status ?? erro?.statusCode;
  if (Number.isInteger(statusHttp) && statusHttp >= 400 && statusHttp < 500) {
    return res.status(statusHttp).json({ erro: statusHttp === 404 ? 'Recurso não encontrado.' : 'Requisição inválida.', codigo: `HTTP_${statusHttp}` });
  }

  const numero = numeroErroSql(erro);
  if (numero === 2627 || numero === 2601) {
    return res.status(409).json({ erro: 'Já existe um registro com esses dados (valor duplicado).', codigo: 'DUPLICADO' });
  }
  if (numero === 547) {
    return res.status(409).json({ erro: 'Operação não permitida: o registro está em uso ou referencia dados inexistentes.', codigo: 'RESTRICAO' });
  }

  logger.error(`Erro não tratado em ${req.method} ${req.originalUrl}`, erro);
  return res.status(500).json({
    erro: 'Erro interno. Tente novamente; se persistir, contate o administrador da Central.',
    codigo: 'ERRO_INTERNO',
    ...(config.ehDesenvolvimento ? { detalhe: erro?.message } : {}),
  });
}
