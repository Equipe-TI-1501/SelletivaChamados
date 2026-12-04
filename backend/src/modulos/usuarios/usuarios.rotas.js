import { Router } from 'express';
import { z } from 'zod';
import { idDoParametro, naoEncontrado, validar } from '../../lib/erros.js';
import { logger } from '../../lib/logger.js';
import { autenticar, exigirAdmin } from '../../middlewares/autenticacao.js';
import { solicitarRedefinicao } from '../auth/auth.servico.js';
import { atualizarPerfilProprio, atualizarUsuario, criarUsuario, listarSetores, listarUsuarios, obterUsuario, redefinirSenhaPeloAdmin } from './usuarios.servico.js';

const router = Router();
router.use(autenticar);

const PERFIS = ['USUARIO', 'TECNICO', 'ADMIN'];
const textoOpcional = (max) => z.string().trim().max(max).optional().nullable();
const listaDeIds = z.array(z.coerce.number().int().positive()).max(50);

const esquemaNovo = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo.').max(150),
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(254),
  perfil: z.enum(PERFIS, { error: 'Selecione o perfil.' }),
  setor: textoOpcional(100),
  ramal: textoOpcional(30),
  departamentos: listaDeIds.optional().default([]),
  definirSenha: z.boolean().optional().default(true),
  enviarConvite: z.boolean().optional().default(false),
});

const esquemaEdicao = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo.').max(150).optional(),
  perfil: z.enum(PERFIS).optional(),
  setor: textoOpcional(100),
  ramal: textoOpcional(30),
  ativo: z.boolean().optional(),
  departamentos: listaDeIds.optional(),
});

const esquemaPerfilProprio = z.object({
  nome: z.string().trim().min(3, 'Informe o nome completo.').max(150).optional(),
  setor: textoOpcional(100),
  ramal: textoOpcional(30),
});

/* ---- Rotas para qualquer usuário autenticado ---- */

/** Setores já usados (sugestões no campo "Setor" da abertura). */
router.get('/setores', async (req, res) => res.json(await listarSetores()));

router.patch('/me', async (req, res) => {
  res.json({ usuario: await atualizarPerfilProprio(req.usuario.id, validar(esquemaPerfilProprio, req.body ?? {})) });
});

/* ---- Administração ---- */

router.get('/', exigirAdmin, async (req, res) => {
  res.json(await listarUsuarios({ busca: req.query.busca, perfil: PERFIS.includes(req.query.perfil) ? req.query.perfil : undefined, situacao: req.query.situacao }));
});

router.get('/:id', exigirAdmin, async (req, res) => {
  const usuario = await obterUsuario(idDoParametro(req.params.id, 'Usuário não encontrado.'));
  if (!usuario) throw naoEncontrado('Usuário não encontrado.');
  res.json(usuario);
});

router.post('/', exigirAdmin, async (req, res) => {
  const { enviarConvite, ...dados } = validar(esquemaNovo, req.body ?? {});
  const resultado = await criarUsuario(dados);
  let conviteEnviado = false;
  if (enviarConvite) {
    try {
      await solicitarRedefinicao(resultado.usuario.email);
      conviteEnviado = true;
    } catch (erro) {
      logger.error('Falha ao enviar o convite de primeiro acesso', erro);
    }
  }
  res.status(201).json({ ...resultado, conviteEnviado });
});

router.put('/:id', exigirAdmin, async (req, res) => {
  res.json(await atualizarUsuario(idDoParametro(req.params.id, 'Usuário não encontrado.'), validar(esquemaEdicao, req.body ?? {}), req.usuario));
});

router.post('/:id/redefinir-senha', exigirAdmin, async (req, res) => {
  res.json({ senhaTemporaria: await redefinirSenhaPeloAdmin(idDoParametro(req.params.id, 'Usuário não encontrado.')) });
});

router.post('/:id/enviar-convite', exigirAdmin, async (req, res) => {
  const usuario = await obterUsuario(idDoParametro(req.params.id, 'Usuário não encontrado.'));
  if (!usuario) throw naoEncontrado('Usuário não encontrado.');
  await solicitarRedefinicao(usuario.email);
  res.json({ ok: true });
});

export default router;
