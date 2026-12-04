import { Router } from 'express';
import { config } from '../../config/env.js';
import { invalido } from '../../lib/erros.js';
import { autenticar, exigirAdmin, exigirEquipe } from '../../middlewares/autenticacao.js';
import { csvChamados, csvHistorico, gerarXlsx } from './exportacao.js';
import { gerarPdfRelatorio } from './pdf-relatorio.js';
import { calcularIndicadores, descreverFiltros, hojeLocal, linhasChamados, linhasHistoricoStatus, obterPainel } from './relatorios.servico.js';

const router = Router();
router.use(autenticar);

/** Painel de indicadores (equipe de atendimento). Filtros: de, ate, departamentoId, categoriaId, responsavelId, prioridade, origem, setor. */
router.get('/painel', exigirEquipe, async (req, res) => {
  res.json(await obterPainel(req.query, req.usuario));
});

/**
 * Exportação com os MESMOS filtros da lista de chamados.
 *   formato = csv | xlsx | pdf
 *   separador (csv) = br (Excel pt-BR: ";" e ",") | intl (Power BI: "," e ".")
 *   conteudo (csv) = chamados | historico
 * Usuários comuns exportam apenas os próprios chamados (o filtro de perfil é aplicado no servidor).
 */
router.get('/exportar', async (req, res) => {
  const filtros = { ...req.query };
  const formato = String(filtros.formato || 'xlsx').toLowerCase();
  const sufixo = `${hojeLocal()}`;

  if (formato === 'csv') {
    const separador = filtros.separador === 'intl' ? 'intl' : 'br';
    const historico = filtros.conteudo === 'historico';
    const conteudo = historico
      ? csvHistorico(await linhasHistoricoStatus(filtros, req.usuario), separador)
      : csvChamados(await linhasChamados(filtros, req.usuario), separador);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.attachment(`${historico ? 'historico-status' : 'chamados'}-selletiva-${sufixo}${separador === 'intl' ? '-powerbi' : ''}.csv`);
    return res.send(conteudo);
  }

  if (formato === 'xlsx' || formato === 'pdf') {
    const [chamados, indicadores, descricao] = await Promise.all([
      linhasChamados(filtros, req.usuario),
      calcularIndicadores(filtros, req.usuario),
      descreverFiltros(filtros, req.usuario),
    ]);
    res.setHeader('Cache-Control', 'private, no-store');
    if (formato === 'xlsx') {
      const historico = await linhasHistoricoStatus(filtros, req.usuario);
      const arquivo = await gerarXlsx({ chamados, historico, indicadores, filtros: descricao, geradoPor: req.usuario.nome });
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment(`chamados-selletiva-${sufixo}.xlsx`);
      return res.send(arquivo);
    }
    const pdf = await gerarPdfRelatorio({ indicadores, chamados, filtros: descricao, geradoPor: req.usuario.nome });
    res.setHeader('Content-Type', 'application/pdf');
    res.attachment(`relatorio-chamados-selletiva-${sufixo}.pdf`);
    return res.send(pdf);
  }

  throw invalido('Formato de exportação inválido. Use csv, xlsx ou pdf.');
});

/** Como conectar o Power BI (tela Relatórios > Power BI). */
router.get('/powerbi', exigirAdmin, (req, res) => {
  res.json({
    servidor: config.db.instancia ? `${config.db.servidor}\\${config.db.instancia}` : `${config.db.servidor}${config.db.porta && config.db.porta !== 1433 ? `,${config.db.porta}` : ''}`,
    banco: config.db.banco,
    views: [
      { nome: 'dbo.vw_PowerBI_Chamados', descricao: 'Uma linha por chamado: datas (horário de Brasília), tempos em horas úteis, indicadores de SLA, progresso no estilo do Planner, setor, responsável e integrações.' },
      { nome: 'dbo.vw_PowerBI_HistoricoStatus', descricao: 'Linha do tempo de status (uma linha por mudança), com minutos no status anterior.' },
    ],
    documentacao: 'docs/07-relatorios-e-power-bi.md',
  });
});

export default router;
