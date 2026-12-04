import { test } from 'node:test';
import assert from 'node:assert/strict';
import { domingoDePascoa, feriadosDoAno } from '../src/lib/feriados.js';

const iso = (d) => d.toISOString().slice(0, 10);

test('domingo de Páscoa', () => {
  assert.equal(iso(domingoDePascoa(2025)), '2025-04-20');
  assert.equal(iso(domingoDePascoa(2026)), '2026-04-05');
  assert.equal(iso(domingoDePascoa(2027)), '2027-03-28');
  assert.equal(iso(domingoDePascoa(2028)), '2028-04-16');
});

test('feriados móveis de 2026', () => {
  const datas = new Map(feriadosDoAno(2026).map((f) => [f.data, f.descricao]));
  assert.match(datas.get('2026-02-16'), /Carnaval/);
  assert.match(datas.get('2026-02-17'), /Carnaval/);
  assert.match(datas.get('2026-04-03'), /Sexta-feira Santa/);
  assert.match(datas.get('2026-06-04'), /Corpus Christi/);
});

test('feriados fixos, sem repetição e em ordem', () => {
  const lista = feriadosDoAno(2027);
  const datas = lista.map((f) => f.data);
  for (const d of ['2027-01-01', '2027-04-21', '2027-05-01', '2027-09-07', '2027-10-12', '2027-11-02', '2027-11-15', '2027-11-20', '2027-12-25']) {
    assert.ok(datas.includes(d), d);
  }
  assert.equal(new Set(datas).size, datas.length);
  assert.deepEqual([...datas].sort(), datas);
});
