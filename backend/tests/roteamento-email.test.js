/**
 * Fluxo OBRIGATÓRIO da WTI (chamados@wticorp.com.br):
 *   sem tag            -> categoria padrão (Dashboard / Infraestrutura)
 *   [SMART] maiúsculo  -> Chamados Smart
 *   [smart] minúsculo  -> NÃO casa (vai para a padrão), igual à WTI
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  destinatarioContem,
  encontrarTag,
  extrairMessageIds,
  montarAssuntoWti,
  numeroChamadoNoAssunto,
  resolverCategoriaPorAssunto,
  tituloAPartirDoAssunto,
} from '../src/lib/roteamento-email.js';

const CATEGORIAS = [
  { Id: 1, Nome: 'Dashboard', PadraoEmailWti: 1, TagAssuntoWti: null, Ativo: 1 },
  { Id: 2, Nome: 'Chamados Smart', PadraoEmailWti: 0, TagAssuntoWti: '[SMART]', Ativo: 1 },
  { Id: 3, Nome: 'Rede', PadraoEmailWti: 0, TagAssuntoWti: null, Ativo: 1 },
];

test('e-mail sem tag vai para a categoria padrão (Dashboard)', () => {
  const r = resolverCategoriaPorAssunto('Impressora sem toner', CATEGORIAS);
  assert.equal(r.categoria.Nome, 'Dashboard');
  assert.equal(r.motivo, 'PADRAO');
  assert.equal(r.tag, null);
});

test('[SMART] no assunto vai para Chamados Smart (em qualquer posição)', () => {
  for (const assunto of ['[SMART] Proposta não grava', 'RE: proposta [SMART] urgente', 'Erro no sistema[SMART]']) {
    const r = resolverCategoriaPorAssunto(assunto, CATEGORIAS);
    assert.equal(r.categoria.Nome, 'Chamados Smart', assunto);
    assert.equal(r.motivo, 'TAG');
    assert.equal(r.tag, '[SMART]');
  }
});

test('a tag é sensível a maiúsculas: [smart] e [Smart] vão para a padrão', () => {
  assert.equal(resolverCategoriaPorAssunto('[smart] proposta', CATEGORIAS).categoria.Nome, 'Dashboard');
  assert.equal(resolverCategoriaPorAssunto('[Smart] proposta', CATEGORIAS).categoria.Nome, 'Dashboard');
  assert.equal(resolverCategoriaPorAssunto('SMART sem colchetes', CATEGORIAS).categoria.Nome, 'Dashboard');
});

test('categoria inativa não recebe e-mails', () => {
  const categorias = CATEGORIAS.map((c) => (c.Id === 2 ? { ...c, Ativo: 0 } : c));
  assert.equal(resolverCategoriaPorAssunto('[SMART] teste', categorias).categoria.Nome, 'Dashboard');
});

test('sem categoria padrão configurada o processamento falha com mensagem clara', () => {
  const semPadrao = CATEGORIAS.map((c) => ({ ...c, PadraoEmailWti: 0 }));
  assert.throws(() => resolverCategoriaPorAssunto('qualquer', semPadrao), /categoria padrão/);
});

test('com duas tags no assunto vence a que aparece primeiro', () => {
  const regras = [
    { id: 2, tag: '[SMART]' },
    { id: 4, tag: '[RH]' },
  ];
  assert.equal(encontrarTag('[RH] acesso ao [SMART]', regras).id, 4);
  assert.equal(encontrarTag('[SMART] acesso [RH]', regras).id, 2);
  assert.equal(encontrarTag('nenhuma', regras), null);
});

test('destinatário da WTI é reconhecido sem diferenciar maiúsculas', () => {
  assert.ok(destinatarioContem([{ email: 'Chamados@WTICorp.com.br' }], 'chamados@wticorp.com.br'));
  assert.ok(destinatarioContem(['outra@selletiva.com.br', ' chamados@wticorp.com.br '], 'chamados@wticorp.com.br'));
  assert.ok(!destinatarioContem([{ email: 'ti@selletivaseguros.com.br' }], 'chamados@wticorp.com.br'));
  assert.ok(!destinatarioContem(undefined, 'chamados@wticorp.com.br'));
});

test('assunto enviado à WTI recebe a tag da categoria (sem duplicar)', () => {
  assert.equal(montarAssuntoWti('Proposta não grava', '[SMART]'), '[SMART] Proposta não grava');
  assert.equal(montarAssuntoWti('[SMART] Proposta', '[SMART]'), '[SMART] Proposta');
  assert.equal(montarAssuntoWti('  Impressora  ', null), 'Impressora');
});

test('título do chamado vem do assunto sem a tag', () => {
  assert.equal(tituloAPartirDoAssunto('[SMART]   Proposta  não grava', '[SMART]'), 'Proposta não grava');
  assert.equal(tituloAPartirDoAssunto('Impressora sem toner', null), 'Impressora sem toner');
  assert.equal(tituloAPartirDoAssunto('[SMART]', '[SMART]'), '(sem assunto)');
  assert.equal(tituloAPartirDoAssunto('', null), '(sem assunto)');
});

test('respostas são ligadas ao chamado pelo número no assunto', () => {
  assert.equal(numeroChamadoNoAssunto('RE: [Chamado #123] Impressora sem toner'), 123);
  assert.equal(numeroChamadoNoAssunto('ENC: [chamado #7] teste'), 7);
  assert.equal(numeroChamadoNoAssunto('Impressora sem toner'), null);
});

test('Message-IDs de In-Reply-To/References', () => {
  assert.deepEqual(extrairMessageIds('<a1@selletiva>', '<b2@outlook.com> <a1@selletiva>'), ['<a1@selletiva>', '<b2@outlook.com>']);
  assert.deepEqual(extrairMessageIds(undefined, ''), []);
});
