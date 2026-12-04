import { Router } from 'express';
import { z } from 'zod';
import { invalido, validar } from '../../lib/erros.js';
import { autenticar, exigirAdmin } from '../../middlewares/autenticacao.js';
import {
  adicionarFeriado,
  atualizarExpediente,
  atualizarSla,
  gerarFeriadosDoAno,
  listarFeriados,
  listarSla,
  obterExpediente,
  removerFeriado,
} from './configuracoes.servico.js';

const router = Router();
router.use(autenticar, exigirAdmin);

const hora = z.string().regex(/^([01]?\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:mm.');
const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.');

router.get('/expediente', async (req, res) => res.json(await obterExpediente()));
router.put('/expediente', async (req, res) => {
  const dados = validar(
    z.object({
      inicio: hora,
      fim: hora,
      dias: z.array(z.coerce.number().int().min(0).max(6)).min(1, 'Selecione pelo menos um dia útil.'),
    }),
    req.body ?? {},
  );
  try {
    res.json(await atualizarExpediente(dados, req.usuario.id));
  } catch (erro) {
    if (erro.status) throw erro;
    throw invalido(erro.message);
  }
});

router.get('/sla', async (req, res) => res.json(await listarSla()));
router.put('/sla', async (req, res) => {
  const lista = validar(
    z.array(
      z.object({
        prioridade: z.enum(['URGENTE', 'IMPORTANTE', 'MEDIA', 'BAIXA']),
        primeiraRespostaHoras: z.coerce.number().positive('Informe horas maiores que zero.').max(2000),
        resolucaoHoras: z.coerce.number().positive('Informe horas maiores que zero.').max(5000),
        descricao: z.string().trim().max(300).optional(),
      }),
    ).min(1),
    req.body ?? [],
  );
  res.json(await atualizarSla(lista));
});

router.get('/feriados', async (req, res) => res.json(await listarFeriados()));
router.post('/feriados', async (req, res) => {
  const dados = validar(z.object({ data: dataIso, descricao: z.string().trim().min(3, 'Informe a descrição.').max(120) }), req.body ?? {});
  await adicionarFeriado(dados);
  res.status(201).json(await listarFeriados());
});
router.post('/feriados/gerar', async (req, res) => {
  const { ano } = validar(z.object({ ano: z.coerce.number().int().min(2020).max(2100) }), req.body ?? {});
  const incluidos = await gerarFeriadosDoAno(ano);
  res.json({ incluidos, feriados: await listarFeriados() });
});
router.delete('/feriados/:data', async (req, res) => {
  const data = validar(dataIso, req.params.data);
  await removerFeriado(data);
  res.json(await listarFeriados());
});

export default router;
