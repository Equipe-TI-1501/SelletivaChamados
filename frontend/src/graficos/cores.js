/**
 * Cores dos gráficos (paleta de dados neutra, validada com o validador de paletas do método de dataviz:
 * contraste, separação para daltonismo e ordem fixa). O vermelho da marca fica para a interface,
 * nunca para dados: assim "Atrasado" (vermelho de dados) não se confunde com botões e destaques.
 *
 * Validações (modo claro, superfície #ffffff):
 *  - Progresso, na ordem dos blocos: #f2a600, #257de0, #ec4647, #008a17 -> PASS (pior ΔE CVD 8,3; visão normal 34).
 *    O amarelo tem contraste 2,05 (aviso): por isso todo gráfico tem legenda com nomes e visão em tabela.
 *  - Série temporal: #6a4ce2 (abertos) x #008a17 (concluídos) -> PASS.
 *  - Rampas ordinais (azul, do claro ao escuro) -> PASS com --ordinal.
 */

/** Situação no estilo do Planner (mesma ordem do gráfico de status do Planner). */
export const PROGRESSO = [
  { chave: 'NAO_INICIADO', rotulo: 'Não iniciado', cor: '#f2a600', tinta: '#0b0b0b' },
  { chave: 'EM_ANDAMENTO', rotulo: 'Em andamento', cor: '#257de0', tinta: '#ffffff' },
  { chave: 'ATRASADO', rotulo: 'Atrasado', cor: '#ec4647', tinta: '#ffffff' },
  { chave: 'CONCLUIDO', rotulo: 'Concluído', cor: '#008a17', tinta: '#ffffff' },
  { chave: 'CANCELADO', rotulo: 'Cancelado', cor: '#c2c2c2', tinta: '#0b0b0b' },
];

/** Campos das linhas agrupadas (por departamento, responsável...) na mesma ordem de PROGRESSO. */
export const CAMPO_PROGRESSO = {
  NAO_INICIADO: 'naoIniciados',
  EM_ANDAMENTO: 'emAndamento',
  ATRASADO: 'atrasados',
  CONCLUIDO: 'concluidos',
  CANCELADO: 'cancelados',
};

export const SERIES_TEMPO = {
  abertos: { rotulo: 'Abertos', cor: '#6a4ce2' },
  concluidos: { rotulo: 'Concluídos', cor: '#008a17' },
};

/** Barras nominais (uma única série). */
export const COR_BARRA = '#257de0';
/** "Outros" (cauda agrupada) e itens sem destaque. */
export const COR_NEUTRA = '#c2c2c2';

/** Prioridade, da menor para a maior (rampa ordinal azul). */
export const RAMPA_PRIORIDADE = { BAIXA: '#84b9f3', MEDIA: '#338ced', IMPORTANTE: '#1b64be', URGENTE: '#0e3d7e' };

/** Faixas de idade do backlog, da mais nova para a mais antiga (rampa ordinal azul). */
export const RAMPA_IDADE = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96'];

/** Tintas do "chrome" dos gráficos. */
export const TINTA = {
  primaria: '#191919',
  secundaria: '#666666',
  grade: '#e7e7e7',
  base: '#c2c2c2',
  superficie: '#ffffff',
};
