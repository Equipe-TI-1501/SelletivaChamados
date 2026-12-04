import { Router } from 'express';
import { z } from 'zod';
import { config } from '../../config/env.js';
import { validar } from '../../lib/erros.js';
import { logger } from '../../lib/logger.js';
import { autenticar, emitirSessao, encerrarSessao } from '../../middlewares/autenticacao.js';
import { limitarTentativasLogin } from '../../middlewares/seguranca.js';
import { concluirSso, entrar, iniciarSso, redefinirComToken, solicitarRedefinicao, trocarSenha } from './auth.servico.js';

const router = Router();

const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
  senha: z.string().min(1, 'Informe a senha.'),
});
const esquemaTroca = z.object({ senhaAtual: z.string().optional(), novaSenha: z.string().min(1, 'Informe a nova senha.') });
const esquemaEsqueci = z.object({ email: z.string().trim().toLowerCase().email('Informe um e-mail válido.') });
const esquemaRedefinir = z.object({ token: z.string().min(10, 'Link inválido.'), novaSenha: z.string().min(1, 'Informe a nova senha.') });

/** Informações públicas para a tela de login. */
router.get('/config', (req, res) => {
  res.json({
    ambiente: config.ambiente,
    ssoHabilitado: config.sso.habilitado,
    loginLocalHabilitado: config.auth.loginLocalHabilitado,
    emailWti: config.wti.email,
  });
});

router.post('/login', limitarTentativasLogin, async (req, res) => {
  const { email, senha } = validar(esquemaLogin, req.body);
  const usuario = await entrar(email, senha);
  emitirSessao(res, usuario);
  res.json({ usuario });
});

router.post('/logout', (req, res) => {
  encerrarSessao(res);
  res.json({ ok: true });
});

router.get('/me', autenticar, (req, res) => res.json({ usuario: req.usuario }));

router.post('/trocar-senha', autenticar, async (req, res) => {
  const usuario = await trocarSenha(req.usuario, validar(esquemaTroca, req.body));
  emitirSessao(res, usuario); // a versão da sessão mudou: renova o cookie desta sessão
  res.json({ usuario });
});

router.post('/esqueci-senha', limitarTentativasLogin, async (req, res) => {
  const { email } = validar(esquemaEsqueci, req.body);
  try {
    await solicitarRedefinicao(email);
  } catch (erro) {
    logger.error('Falha ao enviar o e-mail de definição de senha', erro);
  }
  res.json({ ok: true, mensagem: 'Se o e-mail estiver cadastrado, você receberá um link para definir a senha em instantes.' });
});

router.post('/redefinir-senha', limitarTentativasLogin, async (req, res) => {
  const { token, novaSenha } = validar(esquemaRedefinir, req.body);
  await redefinirComToken(token, novaSenha);
  res.json({ ok: true });
});

router.get('/sso/entrar', (req, res) => {
  if (!config.sso.habilitado) return res.redirect(`${config.appUrl}/login?erro=${encodeURIComponent('Login com Microsoft não está habilitado.')}`);
  return res.redirect(iniciarSso(res));
});

router.get('/sso/retorno', async (req, res) => {
  try {
    const usuario = await concluirSso(req, res);
    emitirSessao(res, usuario);
    res.redirect(`${config.appUrl}/`);
  } catch (erro) {
    logger.warn(`SSO: ${erro.message}`);
    res.redirect(`${config.appUrl}/login?erro=${encodeURIComponent(erro.message)}`);
  }
});

export default router;
