/**
 * Ponto de entrada da API.
 *   desenvolvimento: npm run dev           (backend/.env.desenvolvimento)
 *   homologação ...: npm run start:hml     (backend/.env.homologacao ou variáveis do serviço)
 *   produção ......: npm run start:prd     (backend/.env.producao ou variáveis do serviço)
 */
import { config, validarConfiguracao, ARQUIVO_ENV } from './config/env.js';
import { logger } from './lib/logger.js';
import { fecharPools, obterPool } from './db/pool.js';
import { migracoesPendentes } from './db/migracoes.js';
import './integracoes/index.js';
import { criarApp } from './app.js';
import { iniciarAgendador, pararAgendador } from './jobs/agendador.js';

async function iniciar() {
  const { erros, avisos } = validarConfiguracao();
  for (const aviso of avisos) logger.warn(aviso);
  if (erros.length) {
    for (const erro of erros) logger.error(`Configuração: ${erro}`);
    if (!config.ehDesenvolvimento) throw new Error(`Configuração inválida (${ARQUIVO_ENV}). Corrija os itens acima.`);
  }

  logger.info(`Central de Chamados Selletiva — ambiente ${config.ambiente.toUpperCase()}`);
  logger.info(`Banco: ${config.db.banco} em ${config.db.servidor}${config.db.instancia ? `\\${config.db.instancia}` : `:${config.db.porta}`} (driver ${config.db.driver})`);
  logger.info(`WTI: modo ${config.wti.modo.toUpperCase()} (${config.wti.email}) · e-mails: ${config.email.modo} · Planner: ${config.planner.habilitado ? 'ativo' : 'desativado'}`);

  const pool = await obterPool();
  const pendentes = await migracoesPendentes(pool);
  if (pendentes.length) {
    const lista = pendentes.join(', ');
    if (config.ehDesenvolvimento) logger.warn(`Migrações pendentes: ${lista}. Rode "npm run db:migrate".`);
    else throw new Error(`Migrações pendentes no banco ${config.db.banco}: ${lista}. Rode "npm run db:migrate -- --env=${config.ambiente}" antes de iniciar.`);
  }

  const app = criarApp();
  // Express 5 chama este callback também em caso de erro (tratado no 'error' abaixo).
  const aoOuvir = (erro) => {
    if (erro) return;
    const endereco = config.host ? `http://${config.host}:${config.porta}` : `http://localhost:${config.porta} (todas as interfaces de rede)`;
    logger.info(`API ouvindo em ${endereco} (${config.servirFrontend ? 'servindo o frontend compilado' : `frontend em ${config.appUrl}`})`);
  };
  const servidor = config.host ? app.listen(config.porta, config.host, aoOuvir) : app.listen(config.porta, aoOuvir);
  servidor.on('error', async (erro) => {
    if (erro.code === 'EADDRINUSE') {
      logger.error(`A porta ${config.porta} já está em uso: provavelmente outra cópia da API continua aberta (outro terminal ou uma execução anterior).`);
      logger.error(`Feche o outro terminal ou, no PowerShell: Get-NetTCPConnection -LocalPort ${config.porta} -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess }`);
    } else {
      logger.error(`Não foi possível abrir a porta ${config.porta}: ${erro.message}`);
    }
    pararAgendador();
    await fecharPools().catch(() => null);
    process.exit(1);
  });
  iniciarAgendador();

  let encerrando = false;
  const encerrar = async (sinal) => {
    if (encerrando) return;
    encerrando = true;
    logger.info(`Encerrando (${sinal})...`);
    pararAgendador();
    servidor.close();
    setTimeout(() => process.exit(0), 8000).unref();
    await fecharPools().catch(() => null);
    process.exit(0);
  };
  process.on('SIGINT', () => encerrar('SIGINT'));
  process.on('SIGTERM', () => encerrar('SIGTERM'));
}

process.on('unhandledRejection', (erro) => logger.error('Promessa rejeitada sem tratamento', erro));

iniciar().catch(async (erro) => {
  logger.error(`Falha ao iniciar: ${erro.message}`);
  if (/ECONNREFUSED|ESOCKET|Failed to connect|getaddrinfo|ETIMEOUT/i.test(erro.message)) {
    logger.error('Dica: confira se o SQL Server aceita conexões TCP (porta 1433) — veja docs/04-ambientes-e-banco-de-dados.md.');
  }
  if (/Login failed/i.test(erro.message)) logger.error('Dica: confira DB_USER/DB_PASSWORD e se o SQL Server está em modo de autenticação misto.');
  await fecharPools().catch(() => null);
  process.exit(1);
});
