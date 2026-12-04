/**
 * Regras do fluxo OBRIGATÓRIO de e-mail para a WTI (chamados@wticorp.com.br).
 *
 * Hoje, na WTI:
 *   - e-mail para chamados@wticorp.com.br            -> categoria "Dashboard" (Infraestrutura)
 *   - e-mail com [SMART] (MAIÚSCULAS) no assunto      -> categoria "Chamados Smart"
 *
 * Na Central de Chamados o destino de cada caso é configurável no painel administrativo:
 *   - Categoria.PadraoEmailWti = 1  -> destino dos e-mails sem tag
 *   - Categoria.TagAssuntoWti       -> destino dos e-mails cujo assunto contém a tag
 * A comparação da tag é SENSÍVEL a maiúsculas/minúsculas, igual ao comportamento da WTI.
 */

/** Normaliza um endereço de e-mail para comparação. */
export const normalizarEmail = (email) => String(email || '').trim().toLowerCase();

/** Verifica se algum destinatário (Para/Cc) é o endereço da WTI. */
export function destinatarioContem(destinatarios, enderecoWti) {
  const alvo = normalizarEmail(enderecoWti);
  return (destinatarios || []).some((d) => normalizarEmail(typeof d === 'string' ? d : d?.email) === alvo);
}

/**
 * Procura, no assunto, a tag de alguma categoria. Se houver mais de uma, vence a que aparece primeiro.
 * @param {string} assunto
 * @param {{id:number, tag:string}[]} regras
 * @returns {{id:number, tag:string, posicao:number} | null}
 */
export function encontrarTag(assunto, regras) {
  const texto = String(assunto || '');
  let melhor = null;
  for (const regra of regras || []) {
    if (!regra?.tag) continue;
    const posicao = texto.indexOf(regra.tag); // sensível a maiúsculas: "[smart]" NÃO casa com "[SMART]"
    if (posicao >= 0 && (!melhor || posicao < melhor.posicao || (posicao === melhor.posicao && regra.id < melhor.id))) {
      melhor = { ...regra, posicao };
    }
  }
  return melhor;
}

/**
 * Decide a categoria de um chamado vindo por e-mail.
 * @param {string} assunto
 * @param {Array<{Id:number, TagAssuntoWti?:string|null, PadraoEmailWti?:boolean|number, Ativo?:boolean|number}>} categorias
 * @returns {{ categoria: object, tag: string|null, motivo: 'TAG'|'PADRAO' }}
 */
export function resolverCategoriaPorAssunto(assunto, categorias) {
  const ativas = (categorias || []).filter((c) => c.Ativo === undefined || Boolean(c.Ativo));
  const regras = ativas.filter((c) => c.TagAssuntoWti).map((c) => ({ id: c.Id, tag: c.TagAssuntoWti }));
  const achou = encontrarTag(assunto, regras);
  if (achou) {
    return { categoria: ativas.find((c) => c.Id === achou.id), tag: achou.tag, motivo: 'TAG' };
  }
  const padrao = ativas.find((c) => Boolean(c.PadraoEmailWti));
  if (!padrao) {
    throw new Error('Nenhuma categoria padrão para e-mails da WTI está configurada (Administração > Roteamento de e-mail).');
  }
  return { categoria: padrao, tag: null, motivo: 'PADRAO' };
}

/** Monta o assunto que será enviado à WTI quando o chamado é aberto pelo portal. */
export function montarAssuntoWti(titulo, tag) {
  const limpo = String(titulo || '').trim();
  if (!tag) return limpo;
  return limpo.includes(tag) ? limpo : `${tag} ${limpo}`;
}

/** Remove a tag e espaços extras do assunto para usar como título do chamado. */
export function tituloAPartirDoAssunto(assunto, tag) {
  let titulo = String(assunto || '');
  if (tag) titulo = titulo.split(tag).join(' ');
  titulo = titulo.replace(/\s+/g, ' ').trim();
  return titulo || '(sem assunto)';
}

/** Número do chamado da Central presente no assunto das nossas notificações: "[Chamado #123]" */
export function numeroChamadoNoAssunto(assunto) {
  const m = /\[Chamado #(\d+)\]/i.exec(String(assunto || ''));
  return m ? Number(m[1]) : null;
}

/** Extrai Message-IDs de cabeçalhos In-Reply-To/References. */
export function extrairMessageIds(...cabecalhos) {
  const ids = new Set();
  for (const valor of cabecalhos) {
    for (const m of String(valor || '').matchAll(/<[^<>\s]+>/g)) ids.add(m[0]);
  }
  return [...ids];
}
