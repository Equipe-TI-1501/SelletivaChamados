/**
 * Sessão por cookie httpOnly com JWT assinado.
 * - O token guarda só o id do usuário e a "versão da sessão" (VersaoSessao).
 * - A cada requisição o usuário é recarregado do banco: desativar o usuário ou trocar a senha
 *   derruba imediatamente todas as sessões abertas.
 */
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { ErroApp, naoAutenticado, proibido } from '../lib/erros.js';
import { obterUsuarioSessao } from '../modulos/usuarios/usuarios.servico.js';

const opcoesCookie = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.auth.cookieSeguro,
  path: '/',
});

export function emitirSessao(res, usuario) {
  const token = jwt.sign({ sub: String(usuario.id), sv: usuario.versaoSessao ?? 0 }, config.auth.jwtSegredo, {
    expiresIn: `${config.auth.sessaoHoras}h`,
  });
  res.cookie(config.auth.cookieNome, token, { ...opcoesCookie(), maxAge: config.auth.sessaoHoras * 3_600_000 });
}

export function encerrarSessao(res) {
  res.clearCookie(config.auth.cookieNome, opcoesCookie());
}

// Rotas permitidas enquanto a troca de senha obrigatória estiver pendente
const ROTAS_DURANTE_TROCA_DE_SENHA = ['/api/auth/'];

export async function autenticar(req, res, next) {
  const token = req.cookies?.[config.auth.cookieNome];
  if (!token) throw naoAutenticado('Faça login para continuar.');
  let payload;
  try {
    payload = jwt.verify(token, config.auth.jwtSegredo);
  } catch {
    encerrarSessao(res);
    throw naoAutenticado();
  }
  const usuario = await obterUsuarioSessao(Number(payload.sub));
  if (!usuario || !usuario.ativo || usuario.versaoSessao !== payload.sv) {
    encerrarSessao(res);
    throw naoAutenticado();
  }
  req.usuario = usuario;
  if (usuario.deveTrocarSenha && !ROTAS_DURANTE_TROCA_DE_SENHA.some((r) => req.originalUrl.startsWith(r))) {
    throw new ErroApp('Defina uma nova senha para continuar.', 403, 'TROCA_SENHA_OBRIGATORIA');
  }
  next();
}

/** Restringe a rota a determinados perfis (USUARIO, TECNICO, ADMIN). */
export const exigirPerfil =
  (...perfis) =>
  (req, res, next) => {
    if (!req.usuario || !perfis.includes(req.usuario.perfil)) return next(proibido());
    return next();
  };

/** Atalho: técnicos e administradores (equipe de atendimento). */
export const exigirEquipe = exigirPerfil('TECNICO', 'ADMIN');
export const exigirAdmin = exigirPerfil('ADMIN');
