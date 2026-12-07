/**
 * Cores dos gráficos (paleta de dados neutra, validada com o validador de paletas do método de dataviz:
 * contraste, separação para daltonismo e ordem fixa). O vermelho da marca fica para a interface,
 * nunca para dados: assim "Atrasado" (vermelho de dados) não se confunde com botões e destaques.
 *
 * Os valores são variáveis CSS definidas em graficos.css, uma para cada tema (claro e escuro):
 * trocar o tema repinta os gráficos sem recalcular nada no React. Por isso, nos SVGs as cores vão
 * em `style` (atributos como fill/stroke não aceitam var()).
 *
 * Validações, tema claro (superfície #ffffff):
 *  - Progresso, na ordem dos blocos: #f2a600, #257de0, #ec4647, #008a17 -> PASS (pior ΔE CVD 8,3; visão normal 34).
 *    O amarelo tem contraste 2,05 (aviso): por isso todo gráfico tem legenda com nomes e visão em tabela.
 *  - Série temporal: #6a4ce2 (abertos) x #008a17 (concluídos) -> PASS.
 *  - Rampas ordinais (azul, do claro ao escuro) -> PASS com --ordinal.
 * Validações, tema escuro (superfície #1c1a1a):
 *  - Progresso: #d28e05, #338ced, #eb6263, #008a17 -> PASS (pior ΔE CVD 8,2; visão normal 30,7).
 *    O verde fica #008a17 nos dois temas: o verde claro (#0aac23) se confundia com o vermelho (ΔE 4,7, deuteranopia).
 *  - Série temporal: #9887ef x #008a17 -> PASS.
 *  - Rampas ordinais: no escuro a ordem se inverte (mais claro = mais urgente/mais antigo) -> PASS com --ordinal.
 */

/** Situação no estilo do Planner (mesma ordem do gráfico de status do Planner). */
export const PROGRESSO = [
  { chave: 'NAO_INICIADO', rotulo: 'Não iniciado', cor: 'var(--dado-nao-iniciado)', tinta: 'var(--dado-nao-iniciado-tinta)' },
  { chave: 'EM_ANDAMENTO', rotulo: 'Em andamento', cor: 'var(--dado-em-andamento)', tinta: 'var(--dado-em-andamento-tinta)' },
  { chave: 'ATRASADO', rotulo: 'Atrasado', cor: 'var(--dado-atrasado)', tinta: 'var(--dado-atrasado-tinta)' },
  { chave: 'CONCLUIDO', rotulo: 'Concluído', cor: 'var(--dado-concluido)', tinta: 'var(--dado-concluido-tinta)' },
  { chave: 'CANCELADO', rotulo: 'Cancelado', cor: 'var(--dado-neutro)', tinta: 'var(--dado-neutro-tinta)' },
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
  abertos: { rotulo: 'Abertos', cor: 'var(--dado-abertos)' },
  concluidos: { rotulo: 'Concluídos', cor: 'var(--dado-concluido)' },
};

/** Barras nominais (uma única série). */
export const COR_BARRA = 'var(--dado-barra)';
/** "Outros" (cauda agrupada) e itens sem destaque. */
export const COR_NEUTRA = 'var(--dado-neutro)';

/** Prioridade, da menor para a maior (rampa ordinal azul). */
export const RAMPA_PRIORIDADE = {
  BAIXA: 'var(--dado-prioridade-1)',
  MEDIA: 'var(--dado-prioridade-2)',
  IMPORTANTE: 'var(--dado-prioridade-3)',
  URGENTE: 'var(--dado-prioridade-4)',
};

/** Faixas de idade do backlog, da mais nova para a mais antiga (rampa ordinal azul). */
export const RAMPA_IDADE = ['var(--dado-idade-1)', 'var(--dado-idade-2)', 'var(--dado-idade-3)', 'var(--dado-idade-4)', 'var(--dado-idade-5)'];

/** Tintas do "chrome" dos gráficos. */
export const TINTA = {
  primaria: 'var(--grafico-tinta)',
  secundaria: 'var(--grafico-tinta-suave)',
  grade: 'var(--grafico-grade)',
  base: 'var(--grafico-base)',
  superficie: 'var(--grafico-superficie)',
};
