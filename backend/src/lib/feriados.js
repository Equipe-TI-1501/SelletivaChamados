/**
 * Feriados nacionais (Brasil) + estadual/municipal de São Paulo, gerados por ano.
 * São apenas uma sugestão inicial: o administrador pode incluir/remover datas no painel
 * (ex.: retirar Carnaval/Corpus Christi se a Selletiva trabalhar nesses dias).
 */

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function domingoDePascoa(ano) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

const iso = (d) => d.toISOString().slice(0, 10);
const somarDias = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));

/** @returns {{data: string, descricao: string}[]} ordenado por data */
export function feriadosDoAno(ano) {
  const pascoa = domingoDePascoa(ano);
  const fixo = (mes, dia, descricao) => ({ data: iso(new Date(Date.UTC(ano, mes - 1, dia))), descricao });
  const lista = [
    fixo(1, 1, 'Confraternização Universal'),
    fixo(1, 25, 'Aniversário de São Paulo (municipal)'),
    { data: iso(somarDias(pascoa, -48)), descricao: 'Carnaval (ponto facultativo)' },
    { data: iso(somarDias(pascoa, -47)), descricao: 'Carnaval (ponto facultativo)' },
    { data: iso(somarDias(pascoa, -2)), descricao: 'Sexta-feira Santa' },
    fixo(4, 21, 'Tiradentes'),
    fixo(5, 1, 'Dia do Trabalho'),
    { data: iso(somarDias(pascoa, 60)), descricao: 'Corpus Christi (ponto facultativo)' },
    fixo(7, 9, 'Revolução Constitucionalista (estadual SP)'),
    fixo(9, 7, 'Independência do Brasil'),
    fixo(10, 12, 'Nossa Senhora Aparecida'),
    fixo(11, 2, 'Finados'),
    fixo(11, 15, 'Proclamação da República'),
    fixo(11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'),
    fixo(12, 25, 'Natal'),
  ];
  return lista.sort((x, y) => x.data.localeCompare(y.data));
}
