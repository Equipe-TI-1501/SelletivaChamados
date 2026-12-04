import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarCsv } from '../src/lib/csv.js';

const COLUNAS = [
  { chave: 'Numero', titulo: 'Nº', tipo: 'inteiro' },
  { chave: 'Titulo', titulo: 'Título' },
  { chave: 'Horas', titulo: 'Horas úteis', tipo: 'decimal' },
  { chave: 'NoPrazo', titulo: 'No prazo', tipo: 'booleano' },
  { chave: 'Wti', titulo: 'Situação na WTI', mapa: { ENVIADO: 'Enviado', ERRO: 'Erro no envio' } },
  { chave: 'CriadoEm', titulo: 'Aberto em', tipo: 'datahora' },
  { chave: 'Dia', titulo: 'Data', tipo: 'data' },
];
// As views devolvem horário local: o relógio UTC do Date já é a hora de Brasília
const LINHA = { Numero: 42, Titulo: 'Impressora; 2º andar', Horas: 3.5, NoPrazo: 1, Wti: 'ENVIADO', CriadoEm: new Date('2026-12-02T09:05:00Z'), Dia: new Date('2026-12-02T00:00:00Z') };

const linhas = (csv) => csv.replace(/^﻿/, '').split('\r\n');

test('formato pt-BR (Excel): ; vírgula decimal, Sim/Não, rótulos e cabeçalhos amigáveis', () => {
  const csv = gerarCsv(COLUNAS, [LINHA], 'br');
  assert.ok(csv.startsWith('﻿'), 'BOM para o Excel reconhecer UTF-8');
  assert.ok(csv.endsWith('\r\n'));
  const [cabecalho, linha] = linhas(csv);
  assert.equal(cabecalho, 'Nº;Título;Horas úteis;No prazo;Situação na WTI;Aberto em;Data');
  assert.equal(linha, '42;"Impressora; 2º andar";3,5;Sim;Enviado;2026-12-02 09:05:00;2026-12-02');
});

test('formato internacional (Power BI): , ponto decimal, 1/0, códigos e chaves técnicas', () => {
  const csv = gerarCsv(COLUNAS, [{ ...LINHA, NoPrazo: 0 }], 'intl');
  const [cabecalho, linha] = linhas(csv);
  assert.equal(cabecalho, 'Numero,Titulo,Horas,NoPrazo,Wti,CriadoEm,Dia');
  assert.equal(linha, '42,Impressora; 2º andar,3.5,0,ENVIADO,2026-12-02 09:05:00,2026-12-02');
});

test('aspas, quebras de linha e vazios', () => {
  const csv = gerarCsv(COLUNAS.slice(0, 2), [{ Numero: null, Titulo: 'Disse "urgente"\nsegunda linha' }], 'br');
  assert.equal(linhas(csv)[1], ';"Disse ""urgente""\nsegunda linha"');
});

test('proteção contra CSV injection', () => {
  const csv = gerarCsv([{ chave: 't', titulo: 't' }], [{ t: '=HYPERLINK("http://x")' }, { t: '+55 11' }, { t: '-1' }, { t: '@SOMA' }], 'intl');
  const [, a, b, c, d] = linhas(csv);
  assert.equal(a, `"'=HYPERLINK(""http://x"")"`);
  assert.equal(b, "'+55 11");
  assert.equal(c, "'-1");
  assert.equal(d, "'@SOMA");
});

test('números negativos em colunas numéricas não são tratados como fórmula', () => {
  const csv = gerarCsv([{ chave: 'v', titulo: 'v', tipo: 'decimal' }], [{ v: -2.5 }], 'br');
  assert.equal(linhas(csv)[1], '-2,5');
});

test('formato desconhecido cai no padrão pt-BR', () => {
  const csv = gerarCsv([{ chave: 'b', titulo: 'B', tipo: 'booleano' }], [{ b: true }], 'xyz');
  assert.deepEqual(linhas(csv).slice(0, 2), ['B', 'Sim']);
});
