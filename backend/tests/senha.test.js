import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferirSenha, gerarHashSenha, gerarSenhaTemporaria, hashToken, problemaNaSenha } from '../src/lib/senha.js';

test('política de senha: 10+ caracteres com letras e números', () => {
  assert.match(problemaNaSenha('Abc12345'), /10 caracteres/);
  assert.match(problemaNaSenha('somenteletras'), /letras e números/);
  assert.match(problemaNaSenha('1234567890'), /letras e números/);
  assert.equal(problemaNaSenha('Selletiva2026'), null);
  assert.equal(problemaNaSenha('ação segura 2026'), null);
});

test('senha temporária: tamanho, ao menos um dígito e sem caracteres ambíguos', () => {
  for (let i = 0; i < 200; i++) {
    const s = gerarSenhaTemporaria(14);
    assert.equal(s.length, 14);
    assert.match(s, /\d/);
    assert.doesNotMatch(s, /[0O1lI]/);
  }
});

test('hash de senha (bcrypt) confere apenas a senha correta', async () => {
  const hash = await gerarHashSenha('Selletiva2026');
  assert.ok(hash.startsWith('$2'));
  assert.equal(await conferirSenha('Selletiva2026', hash), true);
  assert.equal(await conferirSenha('selletiva2026', hash), false);
  assert.equal(await conferirSenha('qualquer', null), false);
});

test('token de redefinição é guardado só como SHA-256', () => {
  assert.match(hashToken('abc'), /^[0-9a-f]{64}$/);
  assert.equal(hashToken('abc'), hashToken('abc'));
  assert.notEqual(hashToken('abc'), hashToken('abd'));
});
