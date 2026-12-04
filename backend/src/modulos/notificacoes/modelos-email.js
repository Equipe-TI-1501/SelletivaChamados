/**
 * Modelos HTML dos e-mails (compatíveis com Outlook: tabelas + estilos inline).
 * Identidade visual Selletiva: vermelho #AB322B, degradê #870102 -> #5A0201, cinza #575656.
 */
import { config } from '../../config/env.js';
import { escaparHtml, formatarDataHora, PRIORIDADES, STATUS, textoParaHtml } from '../../lib/formatos.js';

const VERMELHO = '#AB322B';

export const linkChamado = (id) => `${config.appUrl}/chamados/${id}`;

/** Prefixo padrão do assunto: permite responder o e-mail e cair no chamado certo. */
export const assuntoChamado = (id, texto) => `[Chamado #${id}] ${texto}`;

export function layoutEmail({ titulo, preTexto = '', conteudo, botao, rodape }) {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escaparHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#2b2b2b;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escaparHtml(preTexto)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0;"><tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;overflow:hidden;">
    <tr><td style="background:#870102;background-image:linear-gradient(135deg,${VERMELHO} 0%,#870102 55%,#5A0201 100%);padding:18px 28px;">
      <img src="cid:logo-selletiva" alt="Selletiva Assessoria em Seguros" width="170" style="display:block;border:0;outline:none;">
    </td></tr>
    <tr><td style="padding:28px 28px 8px;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:${VERMELHO};font-weight:700;">Central de Chamados</p>
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;color:#1f1f1f;font-weight:700;">${escaparHtml(titulo)}</h1>
      ${conteudo}
      ${
        botao
          ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr><td style="background:${VERMELHO};border-radius:999px;">
               <a href="${escaparHtml(botao.url)}" style="display:inline-block;padding:12px 28px;color:#ffffff;text-decoration:none;font-weight:700;font-size:12px;letter-spacing:.8px;text-transform:uppercase;">${escaparHtml(botao.texto)}</a>
             </td></tr></table>`
          : ''
      }
    </td></tr>
    <tr><td style="padding:16px 28px 20px;border-top:1px solid #f0f0f0;background:#fafafa;font-size:12px;line-height:1.5;color:#6b6b6b;">
      ${rodape ?? 'Mensagem automática da Central de Chamados Selletiva. Você pode responder este e-mail: mantenha o código <strong>[Chamado #N]</strong> no assunto para que a resposta entre no chamado.'}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

/** Tabela-resumo do chamado */
export function resumoChamadoHtml(c) {
  const linhas = [
    ['Chamado', `#${c.id}`],
    ['Título', c.titulo],
    ['Departamento', c.departamentoNome],
    ['Categoria', c.categoriaNome],
    ['Prioridade', PRIORIDADES[c.prioridade] ?? c.prioridade],
    ['Status', STATUS[c.status] ?? c.status],
    ['Aberto em', formatarDataHora(c.criadoEm)],
    ['Prazo de solução (SLA)', formatarDataHora(c.prazoResolucao)],
    ...(c.responsavelNome ? [['Responsável', c.responsavelNome]] : []),
  ];
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;font-size:14px;margin:8px 0;">
${linhas
  .map(
    ([rotulo, valor]) => `<tr>
  <td style="padding:7px 10px;border-bottom:1px solid #f0f0f0;color:#6b6b6b;width:42%;">${escaparHtml(rotulo)}</td>
  <td style="padding:7px 10px;border-bottom:1px solid #f0f0f0;color:#1f1f1f;font-weight:600;">${escaparHtml(valor ?? '')}</td></tr>`,
  )
  .join('')}
</table>`;
}

const paragrafo = (html) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;">${html}</p>`;
const primeiroNome = (nome) => escaparHtml(String(nome || '').split(' ')[0] || 'olá');

export function emailAbertura(c) {
  return {
    assunto: assuntoChamado(c.id, `Recebemos sua solicitação: ${c.titulo}`),
    html: layoutEmail({
      titulo: 'Seu chamado foi aberto',
      preTexto: `Chamado #${c.id} registrado com sucesso.`,
      conteudo:
        paragrafo(`Olá, ${primeiroNome(c.solicitanteNome)}! Recebemos o seu chamado e ele já está na fila da equipe de <strong>${escaparHtml(c.departamentoNome)}</strong>.`) +
        resumoChamadoHtml(c),
      botao: { texto: 'Acompanhar chamado', url: linkChamado(c.id) },
    }),
  };
}

export function emailNovoParaEquipe(c) {
  return {
    assunto: assuntoChamado(c.id, `Novo chamado: ${c.titulo}`),
    html: layoutEmail({
      titulo: `Novo chamado em ${c.departamentoNome}`,
      preTexto: `${c.solicitanteNome} abriu o chamado #${c.id}.`,
      conteudo: paragrafo(`<strong>${escaparHtml(c.solicitanteNome)}</strong> abriu um novo chamado.`) + resumoChamadoHtml(c),
      botao: { texto: 'Atender chamado', url: linkChamado(c.id) },
      rodape: 'Mensagem automática da Central de Chamados Selletiva (cópia para a equipe do departamento).',
    }),
  };
}

const TEXTOS_STATUS = {
  EM_ANDAMENTO: { titulo: 'Seu chamado está em andamento', frase: 'a equipe de TI já está trabalhando no seu chamado.' },
  AGUARDANDO: { titulo: 'Precisamos do seu retorno', frase: 'a equipe de TI aguarda uma informação sua para continuar. Responda pelo portal ou por este e-mail.' },
  CONCLUIDO: { titulo: 'Seu chamado foi concluído', frase: 'o seu chamado foi concluído. Se o problema persistir, responda este e-mail ou comente no chamado.' },
  CANCELADO: { titulo: 'Seu chamado foi cancelado', frase: 'o seu chamado foi cancelado. Se ainda precisar de ajuda, responda este e-mail ou abra um novo chamado.' },
};

export function emailMudancaStatus(c, status, comentario) {
  const t = TEXTOS_STATUS[status];
  if (!t) return null;
  return {
    assunto: assuntoChamado(c.id, `${t.titulo}: ${c.titulo}`),
    html: layoutEmail({
      titulo: t.titulo,
      preTexto: `Chamado #${c.id}: ${STATUS[status]}`,
      conteudo:
        paragrafo(`Olá, ${primeiroNome(c.solicitanteNome)}! Informamos que ${t.frase}`) +
        (comentario
          ? `<div style="margin:0 0 14px;padding:12px 14px;background:#fbf2f1;border-left:3px solid ${VERMELHO};border-radius:6px;font-size:14px;line-height:1.6;">${textoParaHtml(comentario)}</div>`
          : '') +
        resumoChamadoHtml({ ...c, status }),
      botao: { texto: 'Ver chamado', url: linkChamado(c.id) },
    }),
  };
}

export function emailNovoComentario(c, autorNome, texto) {
  return {
    assunto: assuntoChamado(c.id, `Nova resposta da equipe de TI: ${c.titulo}`),
    html: layoutEmail({
      titulo: 'Nova resposta no seu chamado',
      preTexto: `${autorNome} respondeu o chamado #${c.id}.`,
      conteudo:
        paragrafo(`<strong>${escaparHtml(autorNome)}</strong> respondeu o seu chamado <strong>#${c.id} — ${escaparHtml(c.titulo)}</strong>:`) +
        `<div style="margin:0 0 14px;padding:12px 14px;background:#fbf2f1;border-left:3px solid ${VERMELHO};border-radius:6px;font-size:14px;line-height:1.6;">${textoParaHtml(texto)}</div>`,
      botao: { texto: 'Responder no portal', url: linkChamado(c.id) },
    }),
  };
}

export function emailRedefinicaoSenha(nome, link) {
  return {
    assunto: 'Central de Chamados Selletiva — definição de senha',
    html: layoutEmail({
      titulo: 'Defina sua senha de acesso',
      preTexto: 'Link válido por 1 hora.',
      conteudo:
        paragrafo(`Olá, ${primeiroNome(nome)}! Recebemos um pedido para definir/redefinir a sua senha da Central de Chamados.`) +
        paragrafo('O link abaixo é válido por <strong>1 hora</strong> e só pode ser usado uma vez. Se você não fez esse pedido, ignore este e-mail.'),
      botao: { texto: 'Definir minha senha', url: link },
      rodape: 'Mensagem automática da Central de Chamados Selletiva.',
    }),
  };
}

/**
 * E-mail enviado à WTI quando o chamado é aberto pelo portal — imita o e-mail que o usuário
 * enviaria pelo Outlook (mesmo destinatário e mesma tag [SMART] no assunto).
 */
export function emailParaWti(c, { anexosOmitidos = [], enviadoPelaCaixaDeServico = false } = {}) {
  const linhas = [
    ['Solicitante', `${c.solicitanteNome} <${c.solicitanteEmail}>`],
    ['Setor', c.setorSolicitante || 'Não informado'],
    ['Ramal/telefone', c.ramalContato || 'Não informado'],
    ['Categoria', `${c.departamentoNome} / ${c.categoriaNome}`],
    ['Prioridade', PRIORIDADES[c.prioridade] ?? c.prioridade],
    ['Data/hora da ocorrência', formatarDataHora(c.dataOcorrencia)],
  ];
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"></head>
<body style="font-family:Calibri,'Segoe UI',Arial,sans-serif;font-size:11pt;color:#1f1f1f;">
${enviadoPelaCaixaDeServico ? `<p><em>Chamado aberto por ${escaparHtml(c.solicitanteNome)} (${escaparHtml(c.solicitanteEmail)}) na Central de Chamados Selletiva. Responder para o solicitante.</em></p>` : ''}
<div>${textoParaHtml(c.descricao)}</div>
<br>
<table cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-size:10pt;color:#444;">
${linhas.map(([r, v]) => `<tr><td style="color:#777;padding-right:12px;">${escaparHtml(r)}:</td><td>${escaparHtml(v)}</td></tr>`).join('')}
</table>
${anexosOmitidos.length ? `<p style="font-size:10pt;color:#777;">Anexos grandes não incluídos neste e-mail (limite do envio): ${anexosOmitidos.map(escaparHtml).join(', ')}.</p>` : ''}
<p style="font-size:9pt;color:#999;">Registrado também na Central de Chamados Selletiva sob o nº ${c.id}.</p>
</body></html>`;
}
