/**
 * Logger simples (console), com níveis. Em homologação/produção as linhas saem em JSON,
 * o que facilita a coleta por ferramentas de log (ex.: arquivo de serviço do Windows, Azure Monitor).
 */
import { config } from '../config/env.js';

const NIVEIS = { debug: 10, info: 20, warn: 30, error: 40 };
const nivelMinimo = NIVEIS[config.logNivel] ?? NIVEIS.info;
const emJson = !config.ehDesenvolvimento;

function serializarErro(valor) {
  if (valor instanceof Error) {
    return { mensagem: valor.message, nome: valor.name, codigo: valor.code, stack: valor.stack };
  }
  return valor;
}

function escrever(nivel, mensagem, dados) {
  if (NIVEIS[nivel] < nivelMinimo) return;
  const quando = new Date().toISOString();
  const extra = dados === undefined ? undefined : serializarErro(dados);
  const saida = nivel === 'error' || nivel === 'warn' ? console.error : console.log;
  if (emJson) {
    saida(JSON.stringify({ quando, nivel, mensagem, ...(extra !== undefined ? { dados: extra } : {}) }));
  } else {
    const rotulo = nivel.toUpperCase().padEnd(5);
    if (extra === undefined) saida(`[${quando}] ${rotulo} ${mensagem}`);
    else saida(`[${quando}] ${rotulo} ${mensagem}`, extra);
  }
}

export const logger = {
  debug: (mensagem, dados) => escrever('debug', mensagem, dados),
  info: (mensagem, dados) => escrever('info', mensagem, dados),
  warn: (mensagem, dados) => escrever('warn', mensagem, dados),
  error: (mensagem, dados) => escrever('error', mensagem, dados),
};
