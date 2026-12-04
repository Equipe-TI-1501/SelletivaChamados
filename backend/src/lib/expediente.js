/**
 * Cálculo de horário útil (expediente) para SLA.
 *
 * - Considera dias da semana úteis, horário de início/fim e feriados.
 * - Trabalha no fuso configurado (padrão America/Sao_Paulo), recebendo e devolvendo datas em UTC.
 * - Internamente usa "datas locais" cujo relógio UTC representa o horário de parede local.
 */
const MINUTO = 60_000;
const formatadores = new Map();

/** Deslocamento (em minutos) do fuso em relação ao UTC para um instante. Ex.: São Paulo = -180. */
export function deslocamentoMinutos(data, timeZone) {
  if (!formatadores.has(timeZone)) {
    formatadores.set(timeZone, new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset', year: 'numeric' }));
  }
  const parte = formatadores.get(timeZone).formatToParts(data).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /GMT(?:([+-])(\d{1,2})(?::?(\d{2}))?)?/.exec(parte);
  if (!m || !m[1]) return 0;
  const sinal = m[1] === '-' ? -1 : 1;
  return sinal * (Number(m[2]) * 60 + Number(m[3] || 0));
}

export function paraLocal(dataUtc, timeZone) {
  return new Date(dataUtc.getTime() + deslocamentoMinutos(dataUtc, timeZone) * MINUTO);
}

export function paraUtc(dataLocal, timeZone) {
  // primeira aproximação usando o deslocamento do próprio instante; refina uma vez (horário de verão)
  let utc = new Date(dataLocal.getTime() - deslocamentoMinutos(dataLocal, timeZone) * MINUTO);
  utc = new Date(dataLocal.getTime() - deslocamentoMinutos(utc, timeZone) * MINUTO);
  return utc;
}

/** 'YYYY-MM-DD' do dia local representado por uma data local */
export const diaIso = (dataLocal) => dataLocal.toISOString().slice(0, 10);

function horaParaMinutos(hhmm, nome) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error(`${nome} inválido: "${hhmm}" (use HH:mm)`);
  return Number(m[1]) * 60 + Number(m[2]);
}

const inicioDoDiaSeguinte = (local) => new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1));
const noMinutoDoDia = (local, minutos) => new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, minutos));

/**
 * Cria um calendário de expediente.
 * @param {object} opcoes
 * @param {string} [opcoes.inicio='08:00']
 * @param {string} [opcoes.fim='18:00']
 * @param {number[]} [opcoes.dias=[1,2,3,4,5]] 0 = domingo ... 6 = sábado
 * @param {Array<string|Date>} [opcoes.feriados=[]] datas 'YYYY-MM-DD'
 * @param {string} [opcoes.timeZone='America/Sao_Paulo']
 */
export function criarCalendario({ inicio = '08:00', fim = '18:00', dias = [1, 2, 3, 4, 5], feriados = [], timeZone = 'America/Sao_Paulo' } = {}) {
  const abreMin = horaParaMinutos(inicio, 'Início do expediente');
  const fechaMin = horaParaMinutos(fim, 'Fim do expediente');
  if (fechaMin <= abreMin) throw new Error('O fim do expediente deve ser depois do início.');
  const diasUteis = new Set(dias.map(Number));
  if (diasUteis.size === 0) throw new Error('Informe pelo menos um dia útil.');
  const conjuntoFeriados = new Set(feriados.map((f) => (f instanceof Date ? f.toISOString().slice(0, 10) : String(f).slice(0, 10))));

  const ehDiaUtilLocal = (local) => diasUteis.has(local.getUTCDay()) && !conjuntoFeriados.has(diaIso(local));

  /** Soma minutos úteis a partir de um instante UTC e devolve o instante UTC resultante. */
  function somarMinutosUteis(inicioUtc, minutos) {
    let atual = paraLocal(new Date(inicioUtc), timeZone);
    let restante = Math.max(0, Math.round(minutos));
    for (let guarda = 0; guarda < 20000; guarda++) {
      if (!ehDiaUtilLocal(atual)) {
        atual = inicioDoDiaSeguinte(atual);
        continue;
      }
      const abre = noMinutoDoDia(atual, abreMin);
      const fecha = noMinutoDoDia(atual, fechaMin);
      if (atual < abre) atual = abre;
      if (atual >= fecha) {
        atual = inicioDoDiaSeguinte(atual);
        continue;
      }
      const disponivel = (fecha - atual) / MINUTO;
      if (restante <= disponivel) {
        atual = new Date(atual.getTime() + restante * MINUTO);
        return paraUtc(atual, timeZone);
      }
      restante -= disponivel;
      atual = inicioDoDiaSeguinte(atual);
    }
    throw new Error('Não foi possível calcular o prazo: verifique dias úteis e feriados configurados.');
  }

  /** Minutos úteis entre dois instantes UTC (0 se fim <= início). */
  function minutosUteisEntre(inicioUtc, fimUtc) {
    if (!inicioUtc || !fimUtc) return null;
    const a = new Date(inicioUtc);
    const b = new Date(fimUtc);
    if (b <= a) return 0;
    let atual = paraLocal(a, timeZone);
    const fimLocal = paraLocal(b, timeZone);
    let total = 0;
    for (let guarda = 0; atual < fimLocal && guarda < 20000; guarda++) {
      if (ehDiaUtilLocal(atual)) {
        const abre = noMinutoDoDia(atual, abreMin);
        const fecha = noMinutoDoDia(atual, fechaMin);
        const ini = atual > abre ? atual : abre;
        const fim = fimLocal < fecha ? fimLocal : fecha;
        if (fim > ini) total += (fim - ini) / MINUTO;
      }
      atual = inicioDoDiaSeguinte(atual);
    }
    return Math.round(total);
  }

  return {
    somarMinutosUteis,
    somarHorasUteis: (inicioUtc, horas) => somarMinutosUteis(inicioUtc, Number(horas) * 60),
    minutosUteisEntre,
    ehDiaUtil: (dataUtc) => ehDiaUtilLocal(paraLocal(new Date(dataUtc), timeZone)),
    minutosPorDia: fechaMin - abreMin,
  };
}
