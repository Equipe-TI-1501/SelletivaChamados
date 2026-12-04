/**
 * Cliente da API.
 * - Sessão por cookie httpOnly (o JavaScript nunca vê o token).
 * - Todo pedido leva X-Requested-With: XMLHttpRequest — o backend recusa escritas sem ele (proteção CSRF).
 * - Erros chegam como { erro, codigo, campos } e viram ErroApi.
 */
export class ErroApi extends Error {
  constructor(mensagem, status, codigo, campos) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
    this.codigo = codigo;
    this.campos = campos ?? {};
  }
}

const ouvintes = { naoAutenticado: null, trocaSenha: null };

/** A sessão registra aqui o que fazer quando a API responde 401 ou pede troca de senha. */
export function configurarApi({ naoAutenticado, trocaSenha }) {
  ouvintes.naoAutenticado = naoAutenticado;
  ouvintes.trocaSenha = trocaSenha;
}

export async function api(caminho, { metodo = 'GET', corpo, formulario, sinal } = {}) {
  const cabecalhos = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
  let body;
  if (formulario) body = formulario;
  else if (corpo !== undefined) {
    cabecalhos['Content-Type'] = 'application/json';
    body = JSON.stringify(corpo);
  }

  let resposta;
  try {
    resposta = await fetch(`/api${caminho}`, { method: metodo, headers: cabecalhos, body, credentials: 'same-origin', signal: sinal });
  } catch (erro) {
    if (erro?.name === 'AbortError') throw erro;
    throw new ErroApi('Não foi possível falar com o servidor. Verifique sua conexão e tente novamente.', 0, 'SEM_CONEXAO');
  }

  const tipo = resposta.headers.get('content-type') || '';
  const dados = tipo.includes('application/json') ? await resposta.json().catch(() => null) : null;

  if (!resposta.ok) {
    const erro = new ErroApi(
      dados?.erro || (resposta.status >= 500 ? 'O servidor encontrou um erro. Tente novamente em instantes.' : `Falha na requisição (${resposta.status}).`),
      resposta.status,
      dados?.codigo,
      dados?.campos,
    );
    if (resposta.status === 401 && !caminho.startsWith('/auth/login')) ouvintes.naoAutenticado?.(erro);
    if (resposta.status === 403 && dados?.codigo === 'TROCA_SENHA_OBRIGATORIA') ouvintes.trocaSenha?.(erro);
    throw erro;
  }
  return dados;
}

export const enviar = (metodo) => (caminho, corpo, opcoes = {}) => api(caminho, { ...opcoes, metodo, corpo });
export const post = enviar('POST');
export const put = enviar('PUT');
export const patch = enviar('PATCH');
export const excluir = (caminho) => api(caminho, { metodo: 'DELETE' });

/** Monta "?a=1&b=2" ignorando valores vazios. */
export function consulta(parametros = {}) {
  const busca = new URLSearchParams();
  for (const [chave, valor] of Object.entries(parametros)) {
    if (valor === undefined || valor === null || valor === '' || valor === false) continue;
    busca.set(chave, valor === true ? '1' : String(valor));
  }
  const texto = busca.toString();
  return texto ? `?${texto}` : '';
}

/** URL de download (PDF/Excel/CSV): o navegador baixa com o cookie da sessão; o servidor força "attachment". */
export const urlApi = (caminho) => `/api${caminho}`;
