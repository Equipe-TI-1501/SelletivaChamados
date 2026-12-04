import rateLimit from 'express-rate-limit';
import { ErroApp } from '../lib/erros.js';

/**
 * Proteção CSRF simples e eficaz para API same-origin:
 * requisições que alteram dados precisam do cabeçalho X-Requested-With, que um site
 * de terceiros não consegue enviar sem uma pré-checagem CORS (que esta API não autoriza).
 * Somado ao cookie SameSite=Lax, bloqueia envios forjados.
 */
export function exigirCabecalhoAjax(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'XMLHttpRequest') {
    return next(new ErroApp('Requisição bloqueada por segurança (cabeçalho ausente).', 403, 'CSRF'));
  }
  return next();
}

/** Limite de tentativas de login/recuperação de senha por IP. */
export const limitarTentativasLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.', codigo: 'MUITAS_TENTATIVAS' }),
});
