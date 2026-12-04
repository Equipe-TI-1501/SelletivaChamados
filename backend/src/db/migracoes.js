/**
 * Executor de migrações SQL.
 * - Lê backend/database/migrations/NNNN_descricao.sql em ordem.
 * - Divide cada arquivo em lotes pelo separador "GO" (mesma regra do SSMS/sqlcmd).
 * - Cada arquivo roda numa transação; o controle fica na tabela dbo.__Migracoes.
 * - Se um arquivo já aplicado for alterado, emite aviso (nunca reaplica): crie uma nova migração.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { BACKEND_ROOT } from '../config/env.js';
import { sql } from './pool.js';

export const PASTA_MIGRACOES = path.join(BACKEND_ROOT, 'database', 'migrations');

export function listarArquivosMigracao() {
  return fs
    .readdirSync(PASTA_MIGRACOES)
    .filter((f) => /^\d{4}_[\w.-]+\.sql$/i.test(f))
    .sort();
}

export function dividirEmLotes(texto) {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/);
  const lotes = [];
  let atual = [];
  const fechar = () => {
    const lote = atual.join('\n');
    if (lote.replace(/--.*$/gm, '').trim()) lotes.push(lote);
    atual = [];
  };
  for (const linha of linhas) {
    if (/^\s*GO\s*;?\s*(--.*)?$/i.test(linha)) fechar();
    else atual.push(linha);
  }
  fechar();
  return lotes;
}

const checksum = (texto) => crypto.createHash('sha256').update(texto.replace(/\r\n/g, '\n')).digest('hex');

const SQL_CONTROLE = `
IF OBJECT_ID('dbo.__Migracoes', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.__Migracoes (
        Id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK___Migracoes PRIMARY KEY,
        Arquivo     NVARCHAR(200) NOT NULL CONSTRAINT UQ___Migracoes_Arquivo UNIQUE,
        Checksum    CHAR(64) NOT NULL,
        AplicadaEm  DATETIME2(0) NOT NULL CONSTRAINT DF___Migracoes_AplicadaEm DEFAULT (SYSUTCDATETIME())
    );
END`;

export async function situacaoMigracoes(pool) {
  await pool.request().batch(SQL_CONTROLE);
  const aplicadas = (await pool.request().query('SELECT Arquivo, Checksum, AplicadaEm FROM dbo.__Migracoes ORDER BY Arquivo')).recordset;
  const porArquivo = new Map(aplicadas.map((r) => [r.Arquivo, r]));
  return listarArquivosMigracao().map((arquivo) => {
    const conteudo = fs.readFileSync(path.join(PASTA_MIGRACOES, arquivo), 'utf8');
    const registro = porArquivo.get(arquivo);
    return {
      arquivo,
      aplicada: Boolean(registro),
      aplicadaEm: registro?.AplicadaEm ?? null,
      alteradaDepois: Boolean(registro && registro.Checksum !== checksum(conteudo)),
      conteudo,
    };
  });
}

export async function aplicarMigracoes(pool, log = console.log) {
  const situacao = await situacaoMigracoes(pool);
  let aplicadas = 0;
  for (const item of situacao) {
    if (item.aplicada) {
      if (item.alteradaDepois) log(`AVISO: ${item.arquivo} foi alterada depois de aplicada. Crie uma nova migração em vez de editar esta.`);
      continue;
    }
    log(`Aplicando ${item.arquivo} ...`);
    const tx = pool.transaction();
    await tx.begin();
    try {
      for (const lote of dividirEmLotes(item.conteudo)) {
        await tx.request().batch(lote);
      }
      await tx
        .request()
        .input('arquivo', sql.NVarChar(200), item.arquivo)
        .input('checksum', sql.Char(64), checksum(item.conteudo))
        .query('INSERT INTO dbo.__Migracoes (Arquivo, Checksum) VALUES (@arquivo, @checksum)');
      await tx.commit();
      aplicadas++;
    } catch (erro) {
      try {
        await tx.rollback();
      } catch {
        /* ignorado */
      }
      throw new Error(`Falha ao aplicar ${item.arquivo}: ${erro.message}`);
    }
  }
  return aplicadas;
}

/** Lista as migrações ainda não aplicadas sem criar nada no banco (usado na inicialização da API). */
export async function migracoesPendentes(pool) {
  const { Id: existe } = (await pool.request().query("SELECT OBJECT_ID('dbo.__Migracoes', 'U') AS Id")).recordset[0];
  const aplicadas = existe ? new Set((await pool.request().query('SELECT Arquivo FROM dbo.__Migracoes')).recordset.map((r) => r.Arquivo)) : new Set();
  return listarArquivosMigracao().filter((arquivo) => !aplicadas.has(arquivo));
}
