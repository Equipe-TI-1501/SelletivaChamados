/**
 * Monta um arquivo .eml (RFC 5322 / MIME) — usado no modo EMAIL_MODE=arquivo e WTI_MODE=simulado.
 * Em desenvolvimento, os e-mails "enviados" ficam em backend/tmp/emails e podem ser abertos no Outlook.
 */
import crypto from 'node:crypto';

const codificarCabecalho = (texto) =>
  /[^\x20-\x7e]/.test(texto) ? `=?UTF-8?B?${Buffer.from(String(texto), 'utf8').toString('base64')}?=` : String(texto);

const base64EmLinhas = (buffer) => buffer.toString('base64').replace(/.{1,76}/g, '$&\r\n').trimEnd();

const formatarEndereco = (e) => (typeof e === 'string' ? e : e?.nome ? `${codificarCabecalho(e.nome)} <${e.email}>` : e?.email ?? '');

/**
 * @param {object} p
 * @param {string|{nome:string,email:string}} p.de
 * @param {Array<string|{nome:string,email:string}>} p.para
 * @param {Array<string|{nome:string,email:string}>} [p.cc]
 * @param {Array<string|{nome:string,email:string}>} [p.responderPara]
 * @param {string} p.assunto
 * @param {string} p.html
 * @param {{nome:string, tipo:string, conteudo:Buffer, contentId?:string}[]} [p.anexos]
 * @param {Record<string,string>} [p.cabecalhos]
 */
export function montarEml({ de, para, cc = [], responderPara = [], assunto, html, anexos = [], cabecalhos = {} }) {
  const limite = `=_sel_${crypto.randomBytes(12).toString('hex')}`;
  const linhas = [
    `From: ${formatarEndereco(de)}`,
    `To: ${para.map(formatarEndereco).join(', ')}`,
    ...(cc.length ? [`Cc: ${cc.map(formatarEndereco).join(', ')}`] : []),
    ...(responderPara.length ? [`Reply-To: ${responderPara.map(formatarEndereco).join(', ')}`] : []),
    `Subject: ${codificarCabecalho(assunto)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@central-chamados.selletiva.local>`,
    'MIME-Version: 1.0',
    ...Object.entries(cabecalhos).map(([k, v]) => `${k}: ${v}`),
    `Content-Type: multipart/related; boundary="${limite}"`,
    '',
    `--${limite}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64EmLinhas(Buffer.from(html, 'utf8')),
  ];
  for (const anexo of anexos) {
    const nome = codificarCabecalho(anexo.nome);
    linhas.push(
      `--${limite}`,
      `Content-Type: ${anexo.tipo || 'application/octet-stream'}; name="${nome}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: ${anexo.contentId ? 'inline' : 'attachment'}; filename="${nome}"`,
      ...(anexo.contentId ? [`Content-ID: <${anexo.contentId}>`] : []),
      '',
      base64EmLinhas(anexo.conteudo),
    );
  }
  linhas.push(`--${limite}--`, '');
  return linhas.join('\r\n');
}
