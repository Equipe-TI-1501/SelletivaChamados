/** Rótulos e formatações compartilhados (e-mails, PDFs, exportações). */
import { config } from '../config/env.js';

export const STATUS = Object.freeze({
  NOVO: 'Novo',
  EM_ANDAMENTO: 'Em andamento',
  AGUARDANDO: 'Aguardando',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
});
export const STATUS_ABERTOS = Object.freeze(['NOVO', 'EM_ANDAMENTO', 'AGUARDANDO']);
export const STATUS_FINAIS = Object.freeze(['CONCLUIDO', 'CANCELADO']);

export const PRIORIDADES = Object.freeze({
  URGENTE: 'Urgente',
  IMPORTANTE: 'Importante',
  MEDIA: 'Média',
  BAIXA: 'Baixa',
});

export const ORIGENS = Object.freeze({ PORTAL: 'Portal', EMAIL: 'E-mail (Outlook)' });

export const PERFIS = Object.freeze({ USUARIO: 'Usuário', TECNICO: 'Técnico', ADMIN: 'Administrador' });

const formatoDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: config.timeZone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatoData = new Intl.DateTimeFormat('pt-BR', { timeZone: config.timeZone, day: '2-digit', month: '2-digit', year: 'numeric' });

/** "02/12/2026 15:30" no fuso da aplicação */
export function formatarDataHora(valor) {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return formatoDataHora.format(d).replace(',', '');
}

export function formatarData(valor) {
  if (!valor) return '';
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? '' : formatoData.format(d);
}

/** Converte minutos em "3h 20min" / "2d 4h" (dias de 24h corridas) */
export function formatarDuracao(minutos) {
  if (minutos === null || minutos === undefined) return '';
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h}h ${resto}min` : `${h}h`;
}

export function formatarTamanho(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export const numeroChamado = (id) => `#${id}`;

export function escaparHtml(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Texto simples -> HTML seguro preservando quebras de linha */
export const textoParaHtml = (texto) => escaparHtml(texto).replace(/\r?\n/g, '<br>');

export const SITUACAO_SLA = Object.freeze({
  CUMPRIDO: 'Cumprido',
  VIOLADO: 'Violado',
  NO_PRAZO: 'No prazo',
  EM_RISCO: 'Em risco',
  NAO_APLICA: 'Não se aplica',
});

export const WTI_STATUS = Object.freeze({
  NAO_APLICA: 'Não se aplica',
  PENDENTE: 'Envio pendente',
  ENVIADO: 'Enviado à WTI',
  SIMULADO: 'Simulado (ambiente de testes)',
  ERRO: 'Erro no envio',
  RECEBIDO_EMAIL: 'Aberto por e-mail na WTI',
});

/** Horas (decimal, 1 casa) a partir de minutos: 150 -> 2.5 */
export const minutosParaHoras = (minutos) =>
  minutos === null || minutos === undefined ? null : Math.round((Number(minutos) / 60) * 10) / 10;
