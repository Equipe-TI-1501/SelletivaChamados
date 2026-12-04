/** Utilitários para o conteúdo de e-mails recebidos. */

const ENTIDADES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };

/** Converte HTML simples em texto (fallback quando o Graph não devolve o corpo em texto). */
export function htmlParaTexto(html) {
  return String(html || '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e) => {
      if (e[0] === '#') {
        const cod = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(cod) ? String.fromCodePoint(cod) : m;
      }
      return ENTIDADES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Marcadores de início do texto citado (respostas) no Outlook/Gmail em português e inglês
const MARCADORES_CITACAO = [
  /^-{2,}\s*(Mensagem original|Original Message)\s*-{2,}/im,
  /^_{10,}\s*$/m, // separador do Outlook
  /^(De|From):\s.+\r?\n(.+\r?\n){0,2}?(Enviado|Enviada|Sent|Data|Date)(\s+em)?:\s/im,
  /^Em .{5,120}escreveu:\s*$/im,
  /^On .{5,120}wrote:\s*$/im,
];

/** Mantém apenas o texto novo de uma resposta, removendo o histórico citado. */
export function textoDaResposta(texto) {
  let corpo = String(texto || '').replace(/\r\n/g, '\n');
  let corte = corpo.length;
  for (const marcador of MARCADORES_CITACAO) {
    const m = marcador.exec(corpo);
    if (m && m.index < corte) corte = m.index;
  }
  corpo = corpo.slice(0, corte);
  corpo = corpo
    .split('\n')
    .filter((linha) => !/^\s*>/.test(linha))
    .join('\n')
    .trim();
  return corpo || String(texto || '').trim();
}
