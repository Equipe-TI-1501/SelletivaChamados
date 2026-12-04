/**
 * Utilitário de banco de dados.
 *
 *   npm run db:criar      -> cria o banco (se não existir) — requer permissão CREATE DATABASE
 *   npm run db:migrate    -> aplica as migrações pendentes (database/migrations)
 *   npm run db:status     -> mostra quais migrações já foram aplicadas
 *   npm run db:seed       -> dados iniciais (SLA, expediente, feriados, departamentos/categorias WTI, admin)
 *   npm run db:seed:demo  -> dados de demonstração (NUNCA em produção)
 *
 * Para outro ambiente:  npm run db:migrate -- --env=homologacao
 * Para migrar com um login diferente do da aplicação, defina DB_MIGRATION_USER / DB_MIGRATION_PASSWORD.
 */
import { config } from '../config/env.js';
import { obterPool, fecharPools, executorDoPool } from './pool.js';
import { aplicarMigracoes, situacaoMigracoes } from './migracoes.js';
import { executarSeedBase } from './seed.js';

const comando = process.argv[2];
const log = (mensagem) => console.log(`  ${mensagem}`);

const credenciaisMigracao = () =>
  config.db.usuarioMigracao ? { usuario: config.db.usuarioMigracao, senha: config.db.senhaMigracao } : {};

const destino = () => {
  const servidor = config.db.instancia ? `${config.db.servidor}\\${config.db.instancia}` : `${config.db.servidor}:${config.db.porta}`;
  return `${config.db.banco} em ${servidor} (driver ${config.db.driver})`;
};

async function main() {
  console.log(`\nCentral de Chamados Selletiva — ambiente: ${config.ambiente.toUpperCase()}`);
  console.log(`Banco: ${destino()}\n`);

  switch (comando) {
    case 'criar': {
      if (!/^[A-Za-z0-9_]+$/.test(config.db.banco)) throw new Error(`Nome de banco inválido: ${config.db.banco}`);
      const pool = await obterPool({ banco: 'master', ...credenciaisMigracao() });
      const existe = await pool.request().input('nome', config.db.banco).query('SELECT DB_ID(@nome) AS Id');
      if (existe.recordset[0].Id) {
        log('O banco já existe. Nada a fazer.');
      } else {
        await pool.request().batch(`CREATE DATABASE [${config.db.banco}]`);
        log('Banco criado com sucesso.');
      }
      break;
    }
    case 'migrar': {
      const pool = await obterPool(credenciaisMigracao());
      const n = await aplicarMigracoes(pool, log);
      log(n ? `${n} migração(ões) aplicada(s).` : 'O banco já está atualizado.');
      break;
    }
    case 'status': {
      const pool = await obterPool(credenciaisMigracao());
      for (const m of await situacaoMigracoes(pool)) {
        const situacao = m.aplicada ? `aplicada em ${m.aplicadaEm.toISOString()}` : 'PENDENTE';
        log(`${m.arquivo.padEnd(40)} ${situacao}${m.alteradaDepois ? '  (ATENÇÃO: arquivo alterado após aplicar)' : ''}`);
      }
      break;
    }
    case 'seed': {
      const pool = await obterPool(credenciaisMigracao());
      const { senhaAdminGerada } = await executarSeedBase(executorDoPool(pool), log);
      if (senhaAdminGerada) {
        console.log('\n  ==============================================================');
        console.log(`  Login do administrador: ${config.admin.email}`);
        console.log(`  Senha temporária .....: ${senhaAdminGerada}`);
        console.log('  (anote agora: ela não será exibida novamente; a troca é obrigatória no 1º acesso)');
        console.log('  ==============================================================');
      }
      break;
    }
    case 'seed-demo': {
      if (config.ehProducao) throw new Error('Dados de demonstração não podem ser gerados em PRODUÇÃO.');
      const { executarSeedDemo } = await import('./seed-demo.js');
      const pool = await obterPool(credenciaisMigracao());
      await executarSeedDemo(executorDoPool(pool), log);
      break;
    }
    default:
      console.log('Uso: node src/db/cli.js <criar | migrar | status | seed | seed-demo> [--env=desenvolvimento|homologacao|producao]');
      process.exitCode = 1;
  }
}

main()
  .then(() => console.log(''))
  .catch((erro) => {
    console.error(`\n  ERRO: ${erro.message}`);
    if (/ECONNREFUSED|ESOCKET|Failed to connect|getaddrinfo/i.test(erro.message)) {
      console.error('  Dica: o SQL Server aceita conexões TCP nessa porta? Veja docs/04-ambientes-e-banco-de-dados.md');
    }
    if (/Login failed/i.test(erro.message)) {
      console.error('  Dica: confira DB_USER/DB_PASSWORD e se o SQL Server está em modo de autenticação misto.');
    }
    process.exitCode = 1;
  })
  .finally(fecharPools);
