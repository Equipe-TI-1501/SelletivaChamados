import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const CUSTO = 12;

export const gerarHashSenha = (senha) => bcrypt.hash(String(senha), CUSTO);

export async function conferirSenha(senha, hash) {
  if (!hash) return false;
  return bcrypt.compare(String(senha), hash);
}

/** Política mínima: 10+ caracteres, com letras e números. Retorna a mensagem de erro ou null. */
export function problemaNaSenha(senha) {
  const s = String(senha || '');
  if (s.length < 10) return 'A senha deve ter pelo menos 10 caracteres.';
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/\d/.test(s)) return 'A senha deve conter letras e números.';
  return null;
}

/** Senha temporária legível (sem caracteres ambíguos como 0/O, 1/l). */
export function gerarSenhaTemporaria(tamanho = 14) {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(tamanho);
  let s = '';
  for (let i = 0; i < tamanho; i++) s += alfabeto[bytes[i] % alfabeto.length];
  // garante ao menos um dígito
  return /\d/.test(s) ? s : `${s.slice(0, -1)}7`;
}

export const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
