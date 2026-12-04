import { Router } from 'express';
import { idDoParametro } from '../../lib/erros.js';
import { autenticar } from '../../middlewares/autenticacao.js';
import { contarNaoLidas, listarNotificacoes, marcarComoLida, marcarTodasComoLidas } from './notificacoes.servico.js';

const router = Router();
router.use(autenticar);

/** Sino de notificações: ?naoLidas=1&limite=20 */
router.get('/', async (req, res) => {
  const [itens, naoLidas] = await Promise.all([
    listarNotificacoes(req.usuario.id, { somenteNaoLidas: req.query.naoLidas === '1', limite: req.query.limite }),
    contarNaoLidas(req.usuario.id),
  ]);
  res.json({ itens, naoLidas });
});

/** Consulta leve usada pelo polling do sino (a cada 30 s). */
router.get('/contagem', async (req, res) => {
  res.json({ naoLidas: await contarNaoLidas(req.usuario.id) });
});

router.post('/lidas', async (req, res) => {
  await marcarTodasComoLidas(req.usuario.id);
  res.json({ ok: true });
});

router.post('/:id/lida', async (req, res) => {
  await marcarComoLida(req.usuario.id, idDoParametro(req.params.id));
  res.json({ ok: true });
});

export default router;
