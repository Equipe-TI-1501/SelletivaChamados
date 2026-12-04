/** Erros de negócio com status HTTP associado. O middleware de erro converte em resposta JSON. */
export class ErroApp extends Error {
  constructor(mensagem, status = 400, codigo = 'ERRO', detalhes = undefined) {
    super(mensagem);
    this.name = 'ErroApp';
    this.status = status;
    this.codigo = codigo;
    this.detalhes = detalhes;
  }
}

export const naoEncontrado = (mensagem = 'Registro não encontrado.') => new ErroApp(mensagem, 404, 'NAO_ENCONTRADO');
export const proibido = (mensagem = 'Você não tem permissão para esta ação.') => new ErroApp(mensagem, 403, 'PROIBIDO');
export const naoAutenticado = (mensagem = 'Sessão expirada. Faça login novamente.') => new ErroApp(mensagem, 401, 'NAO_AUTENTICADO');
export const invalido = (mensagem, detalhes) => new ErroApp(mensagem, 400, 'VALIDACAO', detalhes);
export const conflito = (mensagem) => new ErroApp(mensagem, 409, 'CONFLITO');

/** Converte o resultado de um schema zod em ErroApp com a lista de campos inválidos. */
export function validar(schema, dados) {
  const r = schema.safeParse(dados);
  if (r.success) return r.data;
  const campos = {};
  for (const issue of r.error.issues) {
    const chave = issue.path.join('.') || '_';
    if (!campos[chave]) campos[chave] = issue.message;
  }
  throw invalido('Verifique os campos destacados.', campos);
}

/** Converte um parâmetro de rota em id inteiro positivo (404 quando inválido). */
export function idDoParametro(valor, mensagem = 'Registro não encontrado.') {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw naoEncontrado(mensagem);
  return id;
}
