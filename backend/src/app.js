/**
 * Aplicação Express: API (/api/*) + frontend compilado (frontend/dist) em homologação/produção.
 */
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { BACKEND_ROOT, config, PROJECT_ROOT } from './config/env.js';
import { db } from './db/pool.js';
import { naoEncontrado } from './lib/erros.js';
import { exigirCabecalhoAjax } from './middlewares/seguranca.js';
import { tratarErros } from './middlewares/erros.js';
import authRotas from './modulos/auth/auth.rotas.js';
import cadastrosRotas from './modulos/cadastros/cadastros.rotas.js';
import chamadosRotas from './modulos/chamados/chamados.rotas.js';
import configuracoesRotas from './modulos/configuracoes/configuracoes.rotas.js';
import integracoesRotas from './modulos/integracoes/integracoes.rotas.js';
import notificacoesRotas from './modulos/notificacoes/notificacoes.rotas.js';
import relatoriosRotas from './modulos/relatorios/relatorios.rotas.js';
import usuariosRotas from './modulos/usuarios/usuarios.rotas.js';

const PASTA_FRONTEND = path.join(PROJECT_ROOT, 'frontend', 'dist');
const VERSAO = JSON.parse(fs.readFileSync(path.join(BACKEND_ROOT, 'package.json'), 'utf8')).version;

export function criarApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.confiarProxy) app.set('trust proxy', 1); // atrás de IIS/ARR, nginx ou Azure App Service

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'font-src': ["'self'", 'data:'],
          'style-src': ["'self'", "'unsafe-inline'"],
          'script-src': ["'self'"],
          'connect-src': ["'self'"],
          'frame-ancestors': ["'none'"],
          'form-action': ["'self'", 'https://login.microsoftonline.com'],
          'upgrade-insecure-requests': config.auth.cookieSeguro ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
      strictTransportSecurity: config.auth.cookieSeguro ? undefined : false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  /* ---------------- API ---------------- */
  const api = express.Router();
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(exigirCabecalhoAjax);

  api.get('/saude', async (req, res) => {
    let banco = 'ok';
    try {
      await (await db()).obter('SELECT 1 AS ok');
    } catch {
      banco = 'indisponivel';
    }
    res.status(banco === 'ok' ? 200 : 503).json({ status: banco === 'ok' ? 'ok' : 'degradado', ambiente: config.ambiente, versao: VERSAO, banco });
  });

  api.use('/auth', authRotas);
  api.use('/cadastros', cadastrosRotas);
  api.use('/chamados', chamadosRotas);
  api.use('/notificacoes', notificacoesRotas);
  api.use('/usuarios', usuariosRotas);
  api.use('/configuracoes', configuracoesRotas);
  api.use('/integracoes', integracoesRotas);
  api.use('/relatorios', relatoriosRotas);
  api.use(() => {
    throw naoEncontrado('Rota não encontrada.');
  });
  app.use('/api', api);

  /* ---------------- Frontend (SPA) ---------------- */
  if (config.servirFrontend && fs.existsSync(path.join(PASTA_FRONTEND, 'index.html'))) {
    app.use(
      '/assets',
      express.static(path.join(PASTA_FRONTEND, 'assets'), { immutable: true, maxAge: '365d', fallthrough: false }),
    );
    app.use(express.static(PASTA_FRONTEND, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(PASTA_FRONTEND, 'index.html'));
    });
  } else if (config.servirFrontend) {
    app.get('/', (req, res) => res.status(503).send('Frontend não compilado. Execute "npm run build" na raiz do projeto.'));
  }

  app.use(tratarErros);
  return app;
}
