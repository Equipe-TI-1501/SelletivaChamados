/**
 * Geração de CSV pensada para o Excel em português e para o Power BI.
 *  - formato "br"  : separador ";", decimal ",", Sim/Não e cabeçalhos amigáveis (abre direto no Excel pt-BR)
 *  - formato "intl": separador ",", decimal ".", 1/0 e cabeçalhos técnicos sem acento (ideal para Power BI)
 * Sempre UTF-8 com BOM (acentuação correta no Excel) e quebras de linha CRLF.
 */

const FORMATOS = {
  br: { separador: ';', decimal: ',', verdadeiro: 'Sim', falso: 'Não', cabecalho: 'titulo', rotulos: true },
  intl: { separador: ',', decimal: '.', verdadeiro: '1', falso: '0', cabecalho: 'chave', rotulos: false },
};

const TIPOS_NUMERICOS = new Set(['numero', 'inteiro', 'decimal', 'percentual']);

/** As datas que chegam aqui já estão no horário de Brasília (views) — o relógio UTC do Date representa a hora local. */
function dataLocalIso(valor) {
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * @param {{chave:string, titulo:string, tipo?:'texto'|'numero'|'inteiro'|'decimal'|'percentual'|'data'|'datahora'|'booleano', mapa?:Record<string,string>}[]} colunas
 * @param {object[]} linhas
 * @param {'br'|'intl'} [formato]
 */
export function gerarCsv(colunas, linhas, formato = 'br') {
  const f = FORMATOS[formato] ?? FORMATOS.br;

  const escapar = (valor, coluna = {}) => {
    if (valor === null || valor === undefined) return '';
    const tipo = coluna.tipo;
    let s;
    if (tipo === 'booleano') s = Number(valor) === 1 || valor === true ? f.verdadeiro : f.falso;
    else if (TIPOS_NUMERICOS.has(tipo) && typeof valor === 'number') s = f.decimal === ',' ? String(valor).replace('.', ',') : String(valor);
    else if (tipo === 'data') s = dataLocalIso(valor).slice(0, 10);
    else if (tipo === 'datahora' || valor instanceof Date) s = dataLocalIso(valor);
    else {
      s = String(f.rotulos && coluna.mapa ? (coluna.mapa[valor] ?? valor) : valor);
      // Proteção contra "CSV injection": texto iniciando com = + - @ seria interpretado como fórmula
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    }
    if (s.includes('"') || s.includes(f.separador) || /[\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const cabecalho = colunas.map((c) => escapar(f.cabecalho === 'chave' ? c.chave : c.titulo)).join(f.separador);
  const corpo = linhas.map((linha) => colunas.map((c) => escapar(linha[c.chave], c)).join(f.separador));
  return `﻿${[cabecalho, ...corpo].join('\r\n')}\r\n`;
}
