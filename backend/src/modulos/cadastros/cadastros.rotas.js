import { Router } from 'express';
import { z } from 'zod';
import { idDoParametro, validar } from '../../lib/erros.js';
import { autenticar, exigirAdmin, exigirEquipe } from '../../middlewares/autenticacao.js';
import { listarEquipeDoDepartamento } from '../usuarios/usuarios.servico.js';
import { listarSla } from '../configuracoes/configuracoes.servico.js';
import {
  atualizarRoteamento,
  listarCategorias,
  listarDepartamentos,
  obterRoteamento,
  salvarCategoria,
  salvarDepartamento,
} from './cadastros.servico.js';

const router = Router();
router.use(autenticar);

const idDe = (req) => idDoParametro(req.params.id);

const textoOpcional = (max) => z.string().trim().max(max).optional().nullable();
const horasOpcionais = z.union([z.coerce.number().positive('Informe horas maiores que zero.').max(2000), z.literal(''), z.null()]).optional().transform((v) => (v === '' || v === undefined ? null : v));

const esquemaDepartamento = z.object({
  nome: z.string().trim().min(2, 'Informe o nome do departamento.').max(100),
  descricao: textoOpcional(500),
  emailNotificacao: z.union([z.string().trim().toLowerCase().email('E-mail inválido.'), z.literal(''), z.null()]).optional(),
  plannerPlanId: textoOpcional(100),
  plannerBucketId: textoOpcional(100),
  ativo: z.boolean().optional(),
});

const esquemaCategoria = z.object({
  departamentoId: z.coerce.number().int().positive('Selecione o departamento.'),
  nome: z.string().trim().min(2, 'Informe o nome da categoria.').max(100),
  descricao: textoOpcional(500),
  prioridadePadrao: z.enum(['URGENTE', 'IMPORTANTE', 'MEDIA', 'BAIXA']).optional(),
  slaPrimeiraRespostaHoras: horasOpcionais,
  slaResolucaoHoras: horasOpcionais,
  integrarWti: z.boolean().optional(),
  tagAssuntoWti: textoOpcional(30),
  padraoEmailWti: z.boolean().optional(),
  ativo: z.boolean().optional(),
});

/* Departamentos */
router.get('/departamentos', async (req, res) => {
  res.json(await listarDepartamentos({ incluirInativos: req.usuario.perfil === 'ADMIN' && req.query.todos === '1' }));
});
router.post('/departamentos', exigirAdmin, async (req, res) => {
  const id = await salvarDepartamento(null, validar(esquemaDepartamento, req.body));
  res.status(201).json({ id });
});
router.put('/departamentos/:id', exigirAdmin, async (req, res) => {
  res.json({ id: await salvarDepartamento(idDe(req), validar(esquemaDepartamento, req.body)) });
});
router.get('/departamentos/:id/equipe', exigirEquipe, async (req, res) => {
  res.json(await listarEquipeDoDepartamento(idDe(req)));
});

/* Categorias */
router.get('/categorias', async (req, res) => {
  res.json(await listarCategorias({ departamentoId: req.query.departamentoId, incluirInativas: req.usuario.perfil === 'ADMIN' && req.query.todas === '1' }));
});
router.post('/categorias', exigirAdmin, async (req, res) => {
  res.status(201).json({ id: await salvarCategoria(null, validar(esquemaCategoria, req.body)) });
});
router.put('/categorias/:id', exigirAdmin, async (req, res) => {
  res.json({ id: await salvarCategoria(idDe(req), validar(esquemaCategoria, req.body)) });
});

/* Prioridades (com SLA e dicas) — usado na abertura do chamado */
router.get('/prioridades', async (req, res) => res.json(await listarSla()));

/* Roteamento do fluxo de e-mail da WTI */
router.get('/roteamento-email', exigirAdmin, async (req, res) => res.json(await obterRoteamento()));
router.put('/roteamento-email', exigirAdmin, async (req, res) => {
  const dados = validar(
    z.object({
      categoriaPadraoId: z.coerce.number().int().positive().optional(),
      tag: z.string().trim().min(3, 'Tag muito curta.').max(30).optional(),
      categoriaTagId: z.coerce.number().int().positive().optional(),
      removerTagDaCategoriaId: z.coerce.number().int().positive().optional(),
    }),
    req.body,
  );
  res.json(await atualizarRoteamento(dados));
});

export default router;
