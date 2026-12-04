/**
 * Acesso ao Microsoft SQL Server.
 *
 * Drivers suportados (DB_DRIVER):
 *  - tedious (padrão): login SQL (usuário/senha) via TCP. Usado em desenvolvimento, homologação e produção.
 *  - msnodesqlv8 (opcional): autenticação Windows via ODBC (ex.: conta de serviço do Windows).
 *
 * Todas as consultas são parametrizadas (proteção contra SQL injection).
 * Datas são gravadas e lidas em UTC (SYSUTCDATETIME / useUTC do driver).
 */
import sql from 'mssql';
import { config } from '../config/env.js';
import { logger } from '../lib/logger.js';

export { sql };

const pools = new Map();
let executorPadrao = null;

function montarConfiguracao({ banco = config.db.banco, usuario = config.db.usuario, senha = config.db.senha } = {}) {
  if (config.db.driver === 'msnodesqlv8') {
    let connectionString = config.db.connectionString;
    if (!connectionString) {
      const servidor = config.db.instancia ? `${config.db.servidor}\\${config.db.instancia}` : `${config.db.servidor},${config.db.porta}`;
      connectionString = `Driver={ODBC Driver 18 for SQL Server};Server=${servidor};Trusted_Connection=yes;TrustServerCertificate=yes;`;
    }
    // Substitui/insere o banco desejado na string de conexão
    connectionString = connectionString.replace(/Database=[^;]*;?/i, '');
    if (!connectionString.endsWith(';')) connectionString += ';';
    connectionString += `Database=${banco};`;
    return {
      connectionString,
      pool: { max: config.db.poolMax, min: 0, idleTimeoutMillis: 30000 },
      connectionTimeout: 15000,
      requestTimeout: 60000,
    };
  }

  return {
    server: config.db.servidor,
    port: config.db.instancia ? undefined : config.db.porta,
    database: banco,
    user: usuario,
    password: senha,
    pool: { max: config.db.poolMax, min: 0, idleTimeoutMillis: 30000 },
    options: {
      encrypt: config.db.criptografar,
      trustServerCertificate: config.db.confiarCertificado,
      instanceName: config.db.instancia || undefined,
      enableArithAbort: true,
      useUTC: true,
    },
    connectionTimeout: 15000,
    requestTimeout: 60000,
  };
}

async function classePool() {
  if (config.db.driver === 'msnodesqlv8') {
    try {
      const mod = await import('mssql/msnodesqlv8.js');
      return (mod.default ?? mod).ConnectionPool;
    } catch (erro) {
      throw new Error(`Driver msnodesqlv8 indisponível (${erro.message}). Instale-o com "npm i msnodesqlv8 -w backend" ou use DB_DRIVER=tedious.`);
    }
  }
  return sql.ConnectionPool;
}

/**
 * Retorna (e reaproveita) um pool de conexões.
 * @param {object} [opcoes] banco/usuario/senha alternativos (ex.: master para criar o banco, login de migração)
 */
export function obterPool(opcoes = {}) {
  const chave = JSON.stringify({ b: opcoes.banco ?? config.db.banco, u: opcoes.usuario ?? config.db.usuario });
  if (!pools.has(chave)) {
    const promessa = (async () => {
      const Pool = await classePool();
      const pool = new Pool(montarConfiguracao(opcoes));
      pool.on('error', (erro) => logger.error('Erro no pool do SQL Server', erro));
      await pool.connect();
      return pool;
    })();
    promessa.catch(() => pools.delete(chave));
    pools.set(chave, promessa);
  }
  return pools.get(chave);
}

export async function fecharPools() {
  const lista = [...pools.values()];
  pools.clear();
  executorPadrao = null;
  await Promise.allSettled(lista.map(async (p) => (await p).close()));
}

/** Infere o tipo SQL de um valor JS. Use { tipo, valor } para forçar um tipo específico. */
function tipoDe(valor) {
  if (valor === null || valor === undefined) return sql.NVarChar(sql.MAX);
  if (valor instanceof Date) return sql.DateTime2(0);
  if (Buffer.isBuffer(valor)) return sql.VarBinary(sql.MAX);
  switch (typeof valor) {
    case 'boolean':
      return sql.Bit;
    case 'number':
      if (Number.isInteger(valor)) return Math.abs(valor) > 2147483647 ? sql.BigInt : sql.Int;
      return sql.Decimal(18, 4);
    default:
      return sql.NVarChar(sql.MAX);
  }
}

function vincular(request, parametros = {}) {
  for (const [nome, valor] of Object.entries(parametros)) {
    if (valor && typeof valor === 'object' && !(valor instanceof Date) && !Buffer.isBuffer(valor) && 'tipo' in valor) {
      request.input(nome, valor.tipo, valor.valor ?? null);
    } else {
      request.input(nome, tipoDe(valor), valor === undefined ? null : valor);
    }
  }
  return request;
}

function criarExecutor(fabricaRequest) {
  const executar = async (texto, parametros) => vincular(fabricaRequest(), parametros).query(texto);
  return {
    /** Executa e retorna o resultado completo do driver */
    executar,
    /** Retorna todas as linhas do primeiro conjunto de resultados */
    async listar(texto, parametros) {
      return (await executar(texto, parametros)).recordset ?? [];
    },
    /** Retorna a primeira linha (ou null) */
    async obter(texto, parametros) {
      return (await executar(texto, parametros)).recordset?.[0] ?? null;
    },
  };
}

/** Executor padrão (fora de transação). */
export async function db() {
  if (!executorPadrao) {
    const pool = await obterPool();
    executorPadrao = criarExecutor(() => pool.request());
  }
  return executorPadrao;
}

/**
 * Executa `fn` dentro de uma transação. Em caso de erro faz rollback e relança.
 * @param {(tx: ReturnType<typeof criarExecutor>) => Promise<any>} fn
 */
export async function transacao(fn) {
  const pool = await obterPool();
  const tx = pool.transaction();
  await tx.begin();
  const executor = criarExecutor(() => tx.request());
  try {
    const resultado = await fn(executor);
    await tx.commit();
    return resultado;
  } catch (erro) {
    try {
      await tx.rollback();
    } catch {
      /* transação já abortada pelo servidor */
    }
    throw erro;
  }
}

/** Monta o executor a partir de um pool específico (usado pelos scripts de banco). */
export function executorDoPool(pool) {
  return criarExecutor(() => pool.request());
}
