/**
 * Autenticação:
 *  - Login local (e-mail + senha com bcrypt) — habilitado por AUTH_LOCAL_ENABLED
 *  - Login com Microsoft (Entra ID, OAuth 2.0 authorization code + PKCE) — habilitado por SSO_ENABLED
 *  - Primeiro acesso / esqueci a senha: link de uso único por e-mail (1 hora)
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db, transacao } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { ErroApp, invalido, naoAutenticado } from '../../lib/erros.js';
import { conferirSenha, gerarHashSenha, hashToken, problemaNaSenha } from '../../lib/senha.js';
import { normalizarEmail } from '../../lib/roteamento-email.js';
import { dominioPermitido, obterOuCriarPorEmail, obterRegistroPorEmail, obterUsuario } from '../usuarios/usuarios.servico.js';
import { enviarEmail } from '../../integracoes/email.js';
import { emailRedefinicaoSenha } from '../notificacoes/modelos-email.js';

// Hash fictício para igualar o tempo de resposta quando o e-mail não existe
const HASH_FICTICIO = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO5Y4Zr3dP5wqZ1C1vM3vS7l6aVnW8xXK';

export async function entrar(email, senha) {
  if (!config.auth.loginLocalHabilitado) {
    throw new ErroApp('O login com senha está desabilitado. Use "Entrar com Microsoft".', 403, 'LOGIN_LOCAL_DESABILITADO');
  }
  const registro = await obterRegistroPorEmail(email);
  const senhaConfere = await conferirSenha(senha, registro?.SenhaHash || HASH_FICTICIO);
  if (!registro || !registro.Ativo || !registro.SenhaHash || !senhaConfere) {
    throw naoAutenticado('E-mail ou senha inválidos. Se é o seu primeiro acesso, use "Primeiro acesso / esqueci a senha".');
  }
  await (await db()).executar('UPDATE dbo.Usuario SET UltimoLoginEm = SYSUTCDATETIME() WHERE Id = @id', { id: registro.Id });
  return obterUsuario(registro.Id);
}

export async function trocarSenha(usuario, { senhaAtual, novaSenha }) {
  const registro = await obterRegistroPorEmail(usuario.email);
  if (registro.SenhaHash && !(await conferirSenha(senhaAtual ?? '', registro.SenhaHash))) {
    throw invalido('Senha atual incorreta.', { senhaAtual: 'Senha atual incorreta.' });
  }
  const problema = problemaNaSenha(novaSenha);
  if (problema) throw invalido(problema, { novaSenha: problema });
  if (senhaAtual && senhaAtual === novaSenha) throw invalido('A nova senha deve ser diferente da atual.', { novaSenha: 'Use uma senha diferente da atual.' });
  await (await db()).executar(
    `UPDATE dbo.Usuario SET SenhaHash = @hash, DeveTrocarSenha = 0, VersaoSessao = VersaoSessao + 1, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id`,
    { id: usuario.id, hash: await gerarHashSenha(novaSenha) },
  );
  return obterUsuario(usuario.id);
}

/** Envia link de definição de senha. Não revela se o e-mail existe. */
export async function solicitarRedefinicao(email) {
  const registro = await obterRegistroPorEmail(email);
  if (!registro || !registro.Ativo) return;
  const token = crypto.randomBytes(32).toString('base64url');
  const exec = await db();
  await exec.executar('UPDATE dbo.TokenSenha SET UsadoEm = SYSUTCDATETIME() WHERE UsuarioId = @u AND UsadoEm IS NULL', { u: registro.Id });
  await exec.executar(
    'INSERT INTO dbo.TokenSenha (UsuarioId, TokenHash, ExpiraEm) VALUES (@u, @h, DATEADD(HOUR, 1, SYSUTCDATETIME()))',
    { u: registro.Id, h: hashToken(token) },
  );
  const { assunto, html } = emailRedefinicaoSenha(registro.Nome, `${config.appUrl}/redefinir-senha?token=${token}`);
  await enviarEmail({ para: [registro.Email], assunto, html, incluirLogo: true });
}

export async function redefinirComToken(token, novaSenha) {
  const problema = problemaNaSenha(novaSenha);
  if (problema) throw invalido(problema, { novaSenha: problema });
  const hash = await gerarHashSenha(novaSenha);
  await transacao(async (tx) => {
    const t = await tx.obter(
      'SELECT Id, UsuarioId FROM dbo.TokenSenha WITH (UPDLOCK) WHERE TokenHash = @h AND UsadoEm IS NULL AND ExpiraEm > SYSUTCDATETIME()',
      { h: hashToken(String(token || '')) },
    );
    if (!t) throw invalido('Link inválido ou expirado. Solicite um novo link.');
    await tx.executar('UPDATE dbo.TokenSenha SET UsadoEm = SYSUTCDATETIME() WHERE Id = @id', { id: t.Id });
    await tx.executar(
      `UPDATE dbo.Usuario SET SenhaHash = @hash, DeveTrocarSenha = 0, VersaoSessao = VersaoSessao + 1, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @u AND Ativo = 1`,
      { u: t.UsuarioId, hash },
    );
  });
}

/* ---------------- Login com Microsoft (Entra ID) ---------------- */

const URL_LOGIN = 'https://login.microsoftonline.com';
const ESCOPOS_SSO = 'openid profile email User.Read';
export const COOKIE_SSO = 'sel_sso';

export function iniciarSso(res) {
  const state = crypto.randomBytes(16).toString('hex');
  const verificador = crypto.randomBytes(32).toString('base64url');
  const desafio = crypto.createHash('sha256').update(verificador).digest('base64url');
  res.cookie(COOKIE_SSO, jwt.sign({ state, verificador }, config.auth.jwtSegredo, { expiresIn: '10m' }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.auth.cookieSeguro,
    maxAge: 10 * 60 * 1000,
    path: '/api/auth/sso',
  });
  const url = new URL(`${URL_LOGIN}/${encodeURIComponent(config.entra.tenantId)}/oauth2/v2.0/authorize`);
  url.search = new URLSearchParams({
    client_id: config.entra.clientId,
    response_type: 'code',
    redirect_uri: config.sso.redirectUri,
    response_mode: 'query',
    scope: ESCOPOS_SSO,
    state,
    code_challenge: desafio,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return url.toString();
}

export async function concluirSso(req, res) {
  const { code, state, error, error_description: descricaoErro } = req.query;
  if (error) throw new Error(descricaoErro || error);
  let dados;
  try {
    dados = jwt.verify(req.cookies?.[COOKIE_SSO] ?? '', config.auth.jwtSegredo);
  } catch {
    throw new Error('A tentativa de login expirou. Tente novamente.');
  }
  res.clearCookie(COOKIE_SSO, { path: '/api/auth/sso' });
  if (!code || dados.state !== state) throw new Error('Resposta de login inválida (state).');

  const respostaToken = await fetch(`${URL_LOGIN}/${encodeURIComponent(config.entra.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.entra.clientId,
      client_secret: config.entra.clientSecret,
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: config.sso.redirectUri,
      code_verifier: dados.verificador,
      scope: ESCOPOS_SSO,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const token = await respostaToken.json().catch(() => ({}));
  if (!respostaToken.ok) throw new Error(token.error_description || 'Falha ao validar o login na Microsoft.');

  const respostaPerfil = await fetch('https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName,department,businessPhones', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(20_000),
  });
  const perfil = await respostaPerfil.json().catch(() => ({}));
  if (!respostaPerfil.ok) throw new Error('Não foi possível ler o seu perfil na Microsoft.');

  const email = normalizarEmail(perfil.mail || perfil.userPrincipalName);
  if (!dominioPermitido(email)) throw new Error(`O domínio de ${email} não tem acesso a esta Central.`);
  let registro = await obterRegistroPorEmail(email);
  if (!registro) {
    if (!config.sso.criarUsuarioAutomaticamente) throw new Error('Seu usuário ainda não foi cadastrado. Procure o administrador da Central.');
    await obterOuCriarPorEmail({ email, nome: perfil.displayName, origem: 'SSO', setor: perfil.department, entraObjectId: perfil.id });
    registro = await obterRegistroPorEmail(email);
  }
  if (!registro.Ativo) throw new Error('Seu usuário está desativado. Procure o administrador da Central.');
  await (await db()).executar(
    `UPDATE dbo.Usuario SET
        EntraObjectId = @entra, UltimoLoginEm = SYSUTCDATETIME(),
        Setor = COALESCE(Setor, NULLIF(@setor, '')), Ramal = COALESCE(Ramal, NULLIF(@ramal, '')),
        Nome = CASE WHEN OrigemCadastro = 'EMAIL' AND NULLIF(@nome, '') IS NOT NULL THEN @nome ELSE Nome END,
        -- quem entra pela Microsoft não precisa trocar a senha temporária local
        SenhaHash = CASE WHEN DeveTrocarSenha = 1 THEN NULL ELSE SenhaHash END,
        DeveTrocarSenha = 0, AtualizadoEm = SYSUTCDATETIME()
      WHERE Id = @id`,
    { id: registro.Id, entra: perfil.id, setor: perfil.department ?? '', ramal: perfil.businessPhones?.[0] ?? '', nome: perfil.displayName ?? '' },
  );
  return obterUsuario(registro.Id);
}
