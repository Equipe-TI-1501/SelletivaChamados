import { Router } from 'express';
import { z } from 'zod';
import { idDoParametro, validar } from '../../lib/erros.js';
import { autenticar, exigirEquipe } from '../../middlewares/autenticacao.js';
import { arquivosDoUpload, receberAnexos, removerArquivos } from '../../middlewares/anexos.js';
import { gerarPdfChamado } from '../relatorios/pdf-chamado.js';
import {
  abrirChamado,
  alterarStatus,
  atribuirResponsavel,
  atualizarChamado,
  comentar,
  listarChamados,
  obterAnexo,
  obterDetalhe,
  reenviarParaWti,
} from './chamados.servico.js';

const router = Router();
router.use(autenticar);

const PRIORIDADES = ['URGENTE', 'IMPORTANTE', 'MEDIA', 'BAIXA'];
const UM_ANO_MS = 366 * 24 * 3600 * 1000;

/** Campos obrigatórios da abertura (RF "Campos obrigatórios"). */
const esquemaAbertura = z.object({
  titulo: z.string({ error: 'Informe o título.' }).trim().min(5, 'O título deve ter pelo menos 5 caracteres.').max(200, 'O título pode ter no máximo 200 caracteres.'),
  descricao: z
    .string({ error: 'Descreva o problema.' })
    .trim()
    .min(10, 'Descreva o problema com pelo menos 10 caracteres.')
    .max(20000, 'A descrição pode ter no máximo 20.000 caracteres.'),
  departamentoId: z.coerce.number({ error: 'Selecione o departamento.' }).int().positive('Selecione o departamento.'),
  categoriaId: z.coerce.number({ error: 'Selecione a categoria.' }).int().positive('Selecione a categoria.'),
  prioridade: z.enum(PRIORIDADES, { error: 'Selecione a prioridade.' }),
  dataOcorrencia: z.coerce
    .date({ error: 'Informe a data e a hora da ocorrência.' })
    .refine((d) => d.getTime() <= Date.now() + 5 * 60 * 1000, 'A data da ocorrência não pode estar no futuro.')
    .refine((d) => d.getTime() >= Date.now() - UM_ANO_MS, 'A data da ocorrência deve estar nos últimos 12 meses.'),
  setorSolicitante: z.string({ error: 'Informe o seu setor.' }).trim().min(2, 'Informe o seu setor.').max(100),
  ramalContato: z.string().trim().max(30, 'Ramal/telefone muito longo.').optional().or(z.literal('')),
});

const booleanoDeFormulario = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'on', ''])])
  .optional()
  .transform((v) => v === true || v === 'true' || v === '1' || v === 'on');

const esquemaComentario = z.object({
  texto: z.string().trim().max(20000, 'A mensagem pode ter no máximo 20.000 caracteres.').optional().default(''),
  interno: booleanoDeFormulario,
});

const esquemaStatus = z.object({
  status: z.enum(['EM_ANDAMENTO', 'AGUARDANDO', 'CONCLUIDO', 'CANCELADO'], { error: 'Status inválido.' }),
  comentario: z.string().trim().max(20000).optional(),
});

const esquemaEdicao = z.object({
  prioridade: z.enum(PRIORIDADES).optional(),
  categoriaId: z.coerce.number().int().positive().optional(),
  wtiNumeroChamado: z.string().trim().max(50, 'Número muito longo.').optional().nullable(),
});

const esquemaResponsavel = z.object({
  responsavelId: z.union([z.coerce.number().int().positive(), z.null(), z.literal('')]).transform((v) => (v ? v : null)),
});

/** Valida o corpo de uma requisição multipart; se inválido, apaga os arquivos já gravados em disco. */
async function validarComAnexos(esquema, req) {
  const arquivos = arquivosDoUpload(req.files);
  try {
    return { dados: validar(esquema, req.body ?? {}), arquivos };
  } catch (erro) {
    await removerArquivos(arquivos);
    throw erro;
  }
}

const idDe = (req) => idDoParametro(req.params.id, 'Chamado não encontrado.');

/* Listagem com filtros: status, prioridade, departamentoId, categoriaId, responsavelId, origem, setor,
   atrasados, de, ate, busca, escopo (meus|atribuidos|equipe), ordenar, pagina, tamanho */
router.get('/', async (req, res) => {
  res.json(await listarChamados(req.query, req.usuario));
});

router.post('/', receberAnexos, async (req, res) => {
  const { dados, arquivos } = await validarComAnexos(esquemaAbertura, req);
  const chamado = await abrirChamado({ dados, solicitante: req.usuario, origem: 'PORTAL', arquivos });
  res.status(201).json(chamado);
});

router.get('/:id', async (req, res) => {
  res.json(await obterDetalhe(idDe(req), req.usuario));
});

router.get('/:id/pdf', async (req, res) => {
  const id = idDe(req);
  const detalhe = await obterDetalhe(id, req.usuario);
  const pdf = await gerarPdfChamado(detalhe, req.usuario);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'private, no-store');
  res.attachment(`chamado-${id}.pdf`);
  res.send(pdf);
});

router.patch('/:id', exigirEquipe, async (req, res) => {
  res.json(await atualizarChamado(idDe(req), validar(esquemaEdicao, req.body ?? {}), req.usuario));
});

router.post('/:id/status', exigirEquipe, async (req, res) => {
  res.json(await alterarStatus(idDe(req), validar(esquemaStatus, req.body ?? {}), req.usuario));
});

router.post('/:id/responsavel', exigirEquipe, async (req, res) => {
  res.json(await atribuirResponsavel(idDe(req), validar(esquemaResponsavel, req.body ?? {}), req.usuario));
});

router.post('/:id/assumir', exigirEquipe, async (req, res) => {
  res.json(await atribuirResponsavel(idDe(req), { responsavelId: req.usuario.id }, req.usuario));
});

router.post('/:id/comentarios', receberAnexos, async (req, res) => {
  const id = idDe(req);
  const { dados, arquivos } = await validarComAnexos(esquemaComentario, req);
  await comentar(id, dados, req.usuario, { arquivos, origem: 'PORTAL' });
  res.status(201).json(await obterDetalhe(id, req.usuario));
});

router.get('/:id/anexos/:anexoId', async (req, res) => {
  const anexo = await obterAnexo(idDe(req), idDoParametro(req.params.anexoId, 'Anexo não encontrado.'), req.usuario);
  // Sempre como download (nunca exibido inline) e sem "sniffing" do tipo pelo navegador
  res.download(anexo.caminho, anexo.nome, {
    headers: { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" },
  });
});

router.post('/:id/reenviar-wti', exigirEquipe, async (req, res) => {
  res.json(await reenviarParaWti(idDe(req), req.usuario));
});

export default router;
