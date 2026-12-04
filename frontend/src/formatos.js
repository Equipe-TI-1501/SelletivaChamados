/** Rótulos e formatação (pt-BR, horário de Brasília). Os mesmos textos usados pelo backend. */

export const STATUS = { NOVO: 'Novo', EM_ANDAMENTO: 'Em andamento', AGUARDANDO: 'Aguardando', CONCLUIDO: 'Concluído', CANCELADO: 'Cancelado' };
export const STATUS_ABERTOS = ['NOVO', 'EM_ANDAMENTO', 'AGUARDANDO'];
export const STATUS_FINAIS = ['CONCLUIDO', 'CANCELADO'];
export const PRIORIDADES = { URGENTE: 'Urgente', IMPORTANTE: 'Importante', MEDIA: 'Média', BAIXA: 'Baixa' };
export const ORIGENS = { PORTAL: 'Portal', EMAIL: 'E-mail (Outlook)' };
export const PERFIS = { USUARIO: 'Usuário', TECNICO: 'Técnico', ADMIN: 'Administrador' };
export const WTI_STATUS = {
  NAO_APLICA: 'Não se aplica',
  PENDENTE: 'Envio pendente',
  ENVIADO: 'Enviado à WTI',
  SIMULADO: 'Simulado (ambiente de testes)',
  ERRO: 'Erro no envio',
  RECEBIDO_EMAIL: 'Aberto por e-mail na WTI',
};
export const SLA_SITUACAO = { CUMPRIDO: 'Cumprido', VIOLADO: 'Violado', NO_PRAZO: 'No prazo', EM_RISCO: 'Em risco', NAO_APLICA: 'Não se aplica' };
export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const FUSO = 'America/Sao_Paulo';
const fmtDataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtData = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtNumero = new Intl.NumberFormat('pt-BR');
const fmtDecimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const fmtCompacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

const valida = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(new Date(v).getTime());

export const dataHora = (v) => (valida(v) ? fmtDataHora.format(new Date(v)) : '—');
export const data = (v) => (valida(v) ? fmtData.format(new Date(v)) : '—');

/** Data 'AAAA-MM-DD' (sem fuso) para dd/mm/aaaa. */
export const dataIso = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

export function relativo(v) {
  if (!valida(v)) return '—';
  const segundos = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (segundos < 45) return 'agora há pouco';
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.round(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.round(horas / 24);
  if (dias === 1) return 'ontem';
  if (dias < 7) return `há ${dias} dias`;
  return data(v);
}

export const numero = (n) => (n === null || n === undefined ? '—' : fmtNumero.format(n));
export const compacto = (n) => (n === null || n === undefined ? '—' : Math.abs(n) < 10000 ? fmtNumero.format(n) : fmtCompacto.format(n));
export const percentual = (p) => (p === null || p === undefined ? '—' : `${fmtDecimal.format(p)}%`);
export const horas = (h) => (h === null || h === undefined ? '—' : `${fmtDecimal.format(h)} h`);

export function duracao(minutos) {
  if (minutos === null || minutos === undefined) return '—';
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

export function tamanho(bytes) {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${fmtDecimal.format(bytes / 1024)} KB`;
  return `${fmtDecimal.format(bytes / 1024 / 1024)} MB`;
}

export function iniciais(nome) {
  const partes = String(nome || '?').trim().split(/\s+/);
  return ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}

/** Data/hora local atual no formato do <input type="datetime-local">. */
export function agoraLocal() {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Data de hoje (AAAA-MM-DD) no horário de Brasília. */
export function hojeIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function somarDiasIso(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Extensões aceitas pelo servidor (backend/src/middlewares/anexos.js). */
export const EXTENSOES_ANEXO = [
  '.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp', '.pdf', '.txt', '.log', '.csv', '.xml', '.json',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.odt', '.ods', '.zip', '.7z', '.rar', '.msg', '.eml',
];
export const extensao = (nome) => {
  const i = String(nome).lastIndexOf('.');
  return i >= 0 ? String(nome).slice(i).toLowerCase() : '';
};
