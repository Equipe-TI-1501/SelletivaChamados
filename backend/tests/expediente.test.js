/**
 * Horário útil (expediente) usado no cálculo de SLA.
 * Datas em UTC; São Paulo = UTC-3 (sem horário de verão desde 2019).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCalendario, deslocamentoMinutos } from '../src/lib/expediente.js';

const utc = (iso) => new Date(iso);
const cal = criarCalendario({ inicio: '08:00', fim: '18:00', dias: [1, 2, 3, 4, 5], feriados: ['2026-12-25'] });

test('fuso de São Paulo é UTC-3', () => {
  assert.equal(deslocamentoMinutos(utc('2026-12-07T12:00:00Z'), 'America/Sao_Paulo'), -180);
  assert.equal(deslocamentoMinutos(utc('2026-07-07T12:00:00Z'), 'America/Sao_Paulo'), -180);
});

test('prazo dentro do mesmo dia', () => {
  // segunda 07/12/2026 10:00 (13:00Z) + 4h úteis = 14:00 (17:00Z)
  assert.equal(cal.somarHorasUteis(utc('2026-12-07T13:00:00Z'), 4).toISOString(), '2026-12-07T17:00:00.000Z');
});

test('prazo que passa do fim do expediente continua no dia útil seguinte', () => {
  // segunda 17:00 (20:00Z) + 2h úteis = terça 09:00 (12:00Z)
  assert.equal(cal.somarHorasUteis(utc('2026-12-07T20:00:00Z'), 2).toISOString(), '2026-12-08T12:00:00.000Z');
});

test('fim de semana não conta', () => {
  // sexta 11/12 17:00 (20:00Z) + 2h úteis = segunda 14/12 09:00 (12:00Z)
  assert.equal(cal.somarHorasUteis(utc('2026-12-11T20:00:00Z'), 2).toISOString(), '2026-12-14T12:00:00.000Z');
});

test('feriado não conta', () => {
  // quinta 24/12 17:00 + 2h úteis: 1h na quinta; sexta 25/12 é feriado; termina segunda 28/12 09:00
  assert.equal(cal.somarHorasUteis(utc('2026-12-24T20:00:00Z'), 2).toISOString(), '2026-12-28T12:00:00.000Z');
  assert.equal(cal.ehDiaUtil(utc('2026-12-25T15:00:00Z')), false);
  assert.equal(cal.ehDiaUtil(utc('2026-12-28T15:00:00Z')), true);
});

test('chamado aberto antes do expediente começa a contar na abertura', () => {
  // segunda 06:00 (09:00Z) + 1h útil = 09:00 (12:00Z)
  assert.equal(cal.somarHorasUteis(utc('2026-12-07T09:00:00Z'), 1).toISOString(), '2026-12-07T12:00:00.000Z');
});

test('aberto no sábado: prazo conta a partir de segunda 08:00', () => {
  // sábado 12/12 10:00 + 8h úteis (prioridade Importante) = segunda 14/12 16:00 (19:00Z)
  assert.equal(cal.somarHorasUteis(utc('2026-12-12T13:00:00Z'), 8).toISOString(), '2026-12-14T19:00:00.000Z');
});

test('minutos úteis entre dois instantes', () => {
  // sexta 17:00 -> segunda 09:00 = 60 + 60 minutos úteis
  assert.equal(cal.minutosUteisEntre(utc('2026-12-11T20:00:00Z'), utc('2026-12-14T12:00:00Z')), 120);
  // noite inteira fora do expediente = 0
  assert.equal(cal.minutosUteisEntre(utc('2026-12-07T22:00:00Z'), utc('2026-12-08T10:00:00Z')), 0);
  // fim antes do início = 0; sem data = null
  assert.equal(cal.minutosUteisEntre(utc('2026-12-08T10:00:00Z'), utc('2026-12-07T10:00:00Z')), 0);
  assert.equal(cal.minutosUteisEntre(null, utc('2026-12-07T10:00:00Z')), null);
});

test('somar e medir são inversos', () => {
  const inicio = utc('2026-12-03T19:37:00Z'); // quinta 16:37
  for (const horas of [1, 4, 8, 16, 40]) {
    const fim = cal.somarHorasUteis(inicio, horas);
    assert.equal(cal.minutosUteisEntre(inicio, fim), horas * 60, `${horas}h`);
  }
});

test('minutos por dia refletem o expediente', () => {
  assert.equal(cal.minutosPorDia, 600);
  assert.equal(criarCalendario({ inicio: '09:00', fim: '17:30' }).minutosPorDia, 510);
});

test('configuração inválida é recusada', () => {
  assert.throws(() => criarCalendario({ inicio: '18:00', fim: '08:00' }), /depois do início/);
  assert.throws(() => criarCalendario({ inicio: '8h', fim: '18:00' }), /inválido/);
  assert.throws(() => criarCalendario({ dias: [] }), /dia útil/);
});
