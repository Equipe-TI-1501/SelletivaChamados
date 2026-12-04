/**
 * Regras de negócio dos chamados.
 *
 * Status: NOVO -> EM_ANDAMENTO <-> AGUARDANDO -> CONCLUIDO | CANCELADO (reabertura volta para EM_ANDAMENTO)
 * SLA (horas úteis): prazo de 1ª resposta e prazo de solução, calculados na abertura a partir da prioridade
 * (ou da categoria, se ela tiver SLA próprio). Recalculados se a prioridade/categoria mudar.
 *  - 1ª resposta = primeira mudança de status OU primeiro comentário público da equipe
 *  - Tempo de solução = abertura -> conclusão; tempo de execução = início do atendimento -> conclusão
 */
import { db, transacao } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { invalido, naoEncontrado, proibido } from '../../lib/erros.js';
import { PRIORIDADES, STATUS, STATUS_FINAIS } from '../../lib/formatos.js';
import { paraUtc } from '../../lib/expediente.js';
import { obterCalendario, obterSlaPrioridade } from '../configuracoes/configuracoes.servico.js';
import { dispararProcessamento, enfileirar, processarItemAgora } from '../../integracoes/fila.js';
import * as eventos from '../notificacoes/notificacoes.servico.js';
import { listarEquipeDoDepartamento, memorizarContato, obterUsuario } from '../usuarios/usuarios.servico.js';
import { caminhoAnexo, removerArquivos } from '../../middlewares/anexos.js';

/* ------------------------------------------------------------------ */
/* Consulta                                                            */
/* ------------------------------------------------------------------ */

const selectChamado = ({ comDescricao = true } = {}) => `
SELECT c.Id, c.Titulo, ${comDescricao ? 'c.Descricao,' : ''} c.DepartamentoId, d.Nome AS DepartamentoNome, d.EmailNotificacao AS DepartamentoEmail,
       d.PlannerPlanId, c.CategoriaId, cat.Nome AS CategoriaNome, cat.IntegrarWti AS CategoriaIntegrarWti, cat.TagAssuntoWti AS CategoriaTagWti,
       c.Prioridade, sp.Rotulo AS PrioridadeRotulo, sp.Ordem AS PrioridadeOrdem, c.Status, c.Origem,
       c.SolicitanteId, sol.Nome AS SolicitanteNome, sol.Email AS SolicitanteEmail, c.SetorSolicitante,
       c.ResponsavelId, resp.Nome AS ResponsavelNome, c.ConcluidoPorId, conc.Nome AS ConcluidoPorNome,
       c.DataOcorrencia, c.RamalContato, c.PrazoPrimeiraResposta, c.PrazoResolucao, c.PrimeiraRespostaEm, c.IniciadoEm,
       c.ConcluidoEm, c.CanceladoEm, c.MinutosUteisPrimeiraResposta, c.MinutosUteisResolucao, c.MinutosUteisExecucao,
       c.WtiEnvioStatus, c.WtiEnviadoEm, c.WtiAssuntoEnviado, c.WtiNumeroChamado, c.EmailAssuntoOriginal,
       c.PlannerTaskId, c.PlannerSincronizadoEm, c.CriadoEm, c.AtualizadoEm
FROM dbo.Chamado c
JOIN dbo.Departamento d    ON d.Id = c.DepartamentoId
JOIN dbo.Categoria cat     ON cat.Id = c.CategoriaId
JOIN dbo.SlaPrioridade sp  ON sp.Prioridade = c.Prioridade
JOIN dbo.Usuario sol       ON sol.Id = c.SolicitanteId
LEFT JOIN dbo.Usuario resp ON resp.Id = c.ResponsavelId
LEFT JOIN dbo.Usuario conc ON conc.Id = c.ConcluidoPorId`;

export function mapearChamado(r) {
  return {
    id: r.Id,
    titulo: r.Titulo,
    descricao: r.Descricao,
    departamentoId: r.DepartamentoId,
    departamentoNome: r.DepartamentoNome,
    departamentoEmail: r.DepartamentoEmail,
    categoriaId: r.CategoriaId,
    categoriaNome: r.CategoriaNome,
    categoriaIntegraWti: Boolean(r.CategoriaIntegrarWti),
    prioridade: r.Prioridade,
    prioridadeRotulo: r.PrioridadeRotulo,
    status: r.Status,
    origem: r.Origem,
    solicitanteId: r.SolicitanteId,
    solicitanteNome: r.SolicitanteNome,
    solicitanteEmail: r.SolicitanteEmail,
    setorSolicitante: r.SetorSolicitante,
    responsavelId: r.ResponsavelId,
    responsavelNome: r.ResponsavelNome,
    concluidoPorNome: r.ConcluidoPorNome,
    dataOcorrencia: r.DataOcorrencia,
    ramalContato: r.RamalContato,
    prazoPrimeiraResposta: r.PrazoPrimeiraResposta,
    prazoResolucao: r.PrazoResolucao,
    primeiraRespostaEm: r.PrimeiraRespostaEm,
    iniciadoEm: r.IniciadoEm,
    concluidoEm: r.ConcluidoEm,
    canceladoEm: r.CanceladoEm,
    minutosUteisPrimeiraResposta: r.MinutosUteisPrimeiraResposta,
    minutosUteisResolucao: r.MinutosUteisResolucao,
    minutosUteisExecucao: r.MinutosUteisExecucao,
    wti: { status: r.WtiEnvioStatus, enviadoEm: r.WtiEnviadoEm, assunto: r.WtiAssuntoEnviado, numero: r.WtiNumeroChamado },
    emailAssuntoOriginal: r.EmailAssuntoOriginal,
    planner: { tarefaId: r.PlannerTaskId, sincronizadoEm: r.PlannerSincronizadoEm, planoId: r.PlannerPlanId },
    criadoEm: r.CriadoEm,
    atualizadoEm: r.AtualizadoEm,
  };
}

/** Situação do SLA para exibição (semáforo). */
export function situacaoSla(c, calendario, agora = new Date()) {
  const finalizado = STATUS_FINAIS.includes(c.status);
  const prazo1 = new Date(c.prazoPrimeiraResposta);
  const prazo2 = new Date(c.prazoResolucao);
  let primeiraResposta;
  if (c.primeiraRespostaEm) primeiraResposta = new Date(c.primeiraRespostaEm) <= prazo1 ? 'CUMPRIDO' : 'VIOLADO';
  else if (c.status === 'CANCELADO') primeiraResposta = 'NAO_APLICA';
  else primeiraResposta = agora > prazo1 ? 'VIOLADO' : 'NO_PRAZO';

  let percentualConsumido = null;
  if (!finalizado && calendario) {
    const total = calendario.minutosUteisEntre(c.criadoEm, prazo2) || 1;
    percentualConsumido = Math.round((calendario.minutosUteisEntre(c.criadoEm, agora) / total) * 100);
  }
  let resolucao;
  if (c.status === 'CANCELADO') resolucao = 'NAO_APLICA';
  else if (c.concluidoEm) resolucao = new Date(c.concluidoEm) <= prazo2 ? 'CUMPRIDO' : 'VIOLADO';
  else if (agora > prazo2) resolucao = 'VIOLADO';
  else resolucao = percentualConsumido !== null && percentualConsumido >= 75 ? 'EM_RISCO' : 'NO_PRAZO';

  return { primeiraResposta, resolucao, atrasado: !finalizado && agora > prazo2, percentualConsumido };
}

export const ehEquipeDoChamado = (c, u) => u.perfil === 'ADMIN' || (u.perfil === 'TECNICO' && u.departamentos.includes(c.departamentoId));
export const podeVerChamado = (c, u) => ehEquipeDoChamado(c, u) || c.solicitanteId === u.id;

async function obterChamadoBruto(id, exec) {
  const linha = await (exec ?? (await db())).obter(`${selectChamado()} WHERE c.Id = @id`, { id });
  return linha ? mapearChamado(linha) : null;
}

async function obterChamadoVisivel(id, usuario) {
  const c = await obterChamadoBruto(id);
  if (!c || !podeVerChamado(c, usuario)) throw naoEncontrado('Chamado não encontrado.');
  return c;
}

/* ------------------------------------------------------------------ */
/* Auxiliares de gravação                                              */
/* ------------------------------------------------------------------ */

const COLUNAS_ATUALIZAVEIS = new Set([
  'Status', 'PrimeiraRespostaEm', 'MinutosUteisPrimeiraResposta', 'IniciadoEm', 'ConcluidoEm', 'ConcluidoPorId', 'CanceladoEm',
  'MinutosUteisResolucao', 'MinutosUteisExecucao', 'ResponsavelId', 'Prioridade', 'CategoriaId', 'DepartamentoId',
  'PrazoPrimeiraResposta', 'PrazoResolucao', 'WtiNumeroChamado', 'WtiEnvioStatus', 'WtiEnviadoEm', 'WtiAssuntoEnviado',
  'PlannerTaskId', 'PlannerSincronizadoEm',
]);

/** UPDATE dinâmico apenas com colunas permitidas (nomes nunca vêm do usuário). */
export async function atualizarCampos(exec, id, campos) {
  const chaves = Object.keys(campos).filter((k) => COLUNAS_ATUALIZAVEIS.has(k));
  if (!chaves.length) return;
  const sets = chaves.map((k) => `${k} = @c_${k}`).join(', ');
  const parametros = Object.fromEntries(chaves.map((k) => [`c_${k}`, campos[k]]));
  await exec.executar(`UPDATE dbo.Chamado SET ${sets}, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id`, { ...parametros, id });
}

export async function registrarHistorico(exec, { chamadoId, usuarioId = null, tipo, descricao, anterior = null, novo = null, interno = false }) {
  await exec.executar(
    `INSERT INTO dbo.ChamadoHistorico (ChamadoId, UsuarioId, Tipo, Descricao, ValorAnterior, ValorNovo, Interno)
     VALUES (@chamadoId, @usuarioId, @tipo, @descricao, @anterior, @novo, @interno)`,
    { chamadoId, usuarioId, tipo, descricao: String(descricao).slice(0, 500), anterior, novo, interno },
  );
}

async function gravarAnexos(exec, { chamadoId, comentarioId = null, arquivos, usuarioId, origem }) {
  for (const a of arquivos) {
    await exec.executar(
      `INSERT INTO dbo.ChamadoAnexo (ChamadoId, ComentarioId, NomeOriginal, NomeArmazenado, TipoMime, TamanhoBytes, EnviadoPorId, Origem)
       VALUES (@chamadoId, @comentarioId, @nome, @armazenado, @tipo, @tamanho, @usuarioId, @origem)`,
      { chamadoId, comentarioId, nome: a.nomeOriginal, armazenado: a.nomeArmazenado, tipo: a.tipoMime.slice(0, 150), tamanho: a.tamanho, usuarioId, origem },
    );
  }
}

async function registrarEmailEntrada(exec, email, { acao, chamadoId }) {
  await exec.executar("DELETE FROM dbo.EmailEntrada WHERE InternetMessageId = @m AND Status = 'ERRO'", { m: email.internetMessageId });
  await exec.executar(
    `INSERT INTO dbo.EmailEntrada (InternetMessageId, GraphMessageId, ConversationId, Remetente, Assunto, RecebidoEm, Status, Acao, ChamadoId, Tentativas)
     VALUES (@m, @g, @conv, @rem, @assunto, @recebido, 'PROCESSADO', @acao, @chamadoId, 1)`,
    {
      m: email.internetMessageId,
      g: email.graphId ?? null,
      conv: email.conversationId ?? null,
      rem: email.remetente ?? null,
      assunto: String(email.assunto ?? '').slice(0, 400),
      recebido: email.recebidoEm ?? null,
      acao,
      chamadoId,
    },
  );
}

const plannerAtivoPara = (c) => config.planner.habilitado && Boolean(c.planner?.planoId ?? c.PlannerPlanId);

/* ------------------------------------------------------------------ */
/* Abertura                                                            */
/* ------------------------------------------------------------------ */

/**
 * Abre um chamado (portal ou e-mail).
 * Fluxo WTI: se a categoria integra com a WTI e o chamado veio do PORTAL, o e-mail para
 * chamados@wticorp.com.br é enviado imediatamente (com [SMART] quando for o caso), "da mesma forma"
 * que o usuário faria pelo Outlook. Se o envio falhar, a fila tenta de novo automaticamente.
 */
export async function abrirChamado({ dados, solicitante, origem = 'PORTAL', arquivos = [], email = null }) {
  try {
    const exec = await db();
    const categoria = await exec.obter(
      `SELECT cat.Id, cat.Nome, cat.DepartamentoId, cat.Ativo, cat.PrioridadePadrao, cat.SlaPrimeiraRespostaHoras, cat.SlaResolucaoHoras,
              cat.IntegrarWti, d.Ativo AS DepartamentoAtivo, d.PlannerPlanId
         FROM dbo.Categoria cat JOIN dbo.Departamento d ON d.Id = cat.DepartamentoId WHERE cat.Id = @id`,
      { id: dados.categoriaId },
    );
    if (!categoria || !categoria.Ativo || !categoria.DepartamentoAtivo) {
      throw invalido('Categoria inválida ou inativa.', { categoriaId: 'Selecione uma categoria ativa.' });
    }
    if (dados.departamentoId && Number(dados.departamentoId) !== categoria.DepartamentoId) {
      throw invalido('A categoria escolhida não pertence ao departamento.', { categoriaId: 'Escolha uma categoria do departamento selecionado.' });
    }
    const prioridade = dados.prioridade || categoria.PrioridadePadrao;
    const sla = await obterSlaPrioridade(prioridade, exec);
    const calendario = await obterCalendario();
    const agora = new Date();
    agora.setMilliseconds(0);
    const horasPrimeira = Number(categoria.SlaPrimeiraRespostaHoras ?? sla.PrimeiraRespostaHoras);
    const horasSolucao = Math.max(Number(categoria.SlaResolucaoHoras ?? sla.ResolucaoHoras), horasPrimeira);
    const integraWti = origem === 'PORTAL' && Boolean(categoria.IntegrarWti);
    const setor = String(dados.setorSolicitante || solicitante.setor || '').trim().slice(0, 100) || null;

    const { id, itemWti } = await transacao(async (tx) => {
      const { Id } = await tx.obter(
        `INSERT INTO dbo.Chamado (Titulo, Descricao, DepartamentoId, CategoriaId, Prioridade, Status, SolicitanteId, SetorSolicitante, Origem,
                                  DataOcorrencia, RamalContato, PrazoPrimeiraResposta, PrazoResolucao, WtiEnvioStatus,
                                  EmailAssuntoOriginal, EmailInternetMessageId, EmailConversationId, CriadoEm, AtualizadoEm)
         OUTPUT inserted.Id
         VALUES (@titulo, @descricao, @departamentoId, @categoriaId, @prioridade, 'NOVO', @solicitanteId, @setor, @origem,
                 @ocorrencia, @ramal, @prazo1, @prazo2, @wti, @assuntoOriginal, @messageId, @conversationId, @agora, @agora)`,
        {
          titulo: dados.titulo.slice(0, 200),
          descricao: dados.descricao,
          departamentoId: categoria.DepartamentoId,
          categoriaId: categoria.Id,
          prioridade,
          solicitanteId: solicitante.id,
          setor,
          origem,
          ocorrencia: dados.dataOcorrencia ?? agora,
          ramal: dados.ramalContato || solicitante.ramal || null,
          prazo1: calendario.somarHorasUteis(agora, horasPrimeira),
          prazo2: calendario.somarHorasUteis(agora, horasSolucao),
          wti: origem === 'EMAIL' ? 'RECEBIDO_EMAIL' : integraWti ? 'PENDENTE' : 'NAO_APLICA',
          assuntoOriginal: email?.assunto ? String(email.assunto).slice(0, 400) : null,
          messageId: email?.internetMessageId ?? null,
          conversationId: email?.conversationId ?? null,
          agora,
        },
      );

      const qtdAnexos = arquivos.length ? ` com ${arquivos.length} anexo(s)` : '';
      const descricaoHistorico =
        origem === 'EMAIL'
          ? `Chamado aberto por e-mail enviado para ${config.wti.email}${email?.tag ? ` com ${email.tag} no assunto` : ' (sem tag)'}${qtdAnexos} — categoria "${categoria.Nome}".`
          : `Chamado aberto pelo portal${qtdAnexos}.`;
      await registrarHistorico(tx, { chamadoId: Id, usuarioId: solicitante.id, tipo: 'CRIADO', descricao: descricaoHistorico, novo: 'NOVO' });
      await gravarAnexos(tx, { chamadoId: Id, arquivos, usuarioId: solicitante.id, origem });
      if (email?.internetMessageId) await registrarEmailEntrada(tx, email, { acao: 'CHAMADO_CRIADO', chamadoId: Id });
      if (origem === 'PORTAL') await memorizarContato(solicitante.id, { setor: dados.setorSolicitante, ramal: dados.ramalContato }, tx);

      const item = integraWti ? await enfileirar(tx, 'WTI_ENVIAR', { chamadoId: Id }) : null;
      if (config.planner.habilitado && categoria.PlannerPlanId) await enfileirar(tx, 'PLANNER_SINCRONIZAR', { chamadoId: Id });

      const criado = await obterChamadoBruto(Id, tx);
      await eventos.aoAbrirChamado(tx, criado);
      return { id: Id, itemWti: item };
    });

    if (itemWti) {
      // "Primeiro na WTI": tenta o envio já, antes de responder ao usuário
      await processarItemAgora(itemWti).catch(() => null);
    }
    dispararProcessamento();
    return obterChamadoBruto(id);
  } catch (erro) {
    await removerArquivos(arquivos);
    throw erro;
  }
}

/* ------------------------------------------------------------------ */
/* Listagem                                                            */
/* ------------------------------------------------------------------ */

const ORDENACOES = {
  recentes: 'c.Id DESC',
  antigos: 'c.Id ASC',
  prazo: 'c.PrazoResolucao ASC, c.Id ASC',
  prioridade: 'sp.Ordem ASC, c.PrazoResolucao ASC',
  atualizados: 'c.AtualizadoEm DESC, c.Id DESC',
};

const lista = (valor) =>
  String(valor ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function inicioDoDiaUtc(dataIso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dataIso || ''));
  if (!m) return null;
  return paraUtc(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))), config.timeZone);
}

/**
 * Monta o WHERE (sobre o alias "c" = dbo.Chamado) respeitando o perfil do usuário.
 * Usado pela listagem, pelo painel e pelas exportações — garante os mesmos números em todos.
 */
export function montarFiltro(filtros = {}, usuario) {
  const where = [];
  const p = {};
  let escopo = filtros.escopo || (usuario.perfil === 'USUARIO' ? 'meus' : 'equipe');
  if (usuario.perfil === 'USUARIO') escopo = 'meus';

  if (escopo === 'meus') {
    where.push('c.SolicitanteId = @eu');
    p.eu = usuario.id;
  } else if (escopo === 'atribuidos') {
    where.push('c.ResponsavelId = @eu');
    p.eu = usuario.id;
  }
  // Técnicos só enxergam os departamentos que atendem (+ os próprios chamados)
  if (usuario.perfil === 'TECNICO' && escopo !== 'meus') {
    where.push('(c.DepartamentoId IN (SELECT DepartamentoId FROM dbo.UsuarioDepartamento WHERE UsuarioId = @euTec) OR c.SolicitanteId = @euTec)');
    p.euTec = usuario.id;
  }

  const status = lista(filtros.status);
  if (status.includes('ABERTOS')) where.push("c.Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO')");
  else if (status.includes('FINALIZADOS')) where.push("c.Status IN ('CONCLUIDO', 'CANCELADO')");
  else if (status.length) {
    const validos = status.filter((s) => STATUS[s]);
    if (validos.length) where.push(`c.Status IN (${validos.map((s) => `'${s}'`).join(', ')})`);
  }
  const prioridades = lista(filtros.prioridade).filter((s) => PRIORIDADES[s]);
  if (prioridades.length) where.push(`c.Prioridade IN (${prioridades.map((s) => `'${s}'`).join(', ')})`);

  if (Number(filtros.departamentoId)) {
    where.push('c.DepartamentoId = @departamentoId');
    p.departamentoId = Number(filtros.departamentoId);
  }
  if (Number(filtros.categoriaId)) {
    where.push('c.CategoriaId = @categoriaId');
    p.categoriaId = Number(filtros.categoriaId);
  }
  if (filtros.responsavelId === 'nenhum') where.push('c.ResponsavelId IS NULL');
  else if (Number(filtros.responsavelId)) {
    where.push('c.ResponsavelId = @responsavelId');
    p.responsavelId = Number(filtros.responsavelId);
  }
  if (['PORTAL', 'EMAIL'].includes(filtros.origem)) {
    where.push('c.Origem = @origem');
    p.origem = filtros.origem;
  }
  if (filtros.setor) {
    where.push('c.SetorSolicitante = @setor');
    p.setor = String(filtros.setor);
  }
  if (filtros.atrasados === '1' || filtros.atrasados === true) {
    where.push("c.Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO') AND c.PrazoResolucao < SYSUTCDATETIME()");
  }
  const de = inicioDoDiaUtc(filtros.de);
  if (de) {
    where.push('c.CriadoEm >= @de');
    p.de = de;
  }
  const ate = inicioDoDiaUtc(filtros.ate);
  if (ate) {
    where.push('c.CriadoEm < DATEADD(DAY, 1, @ate)');
    p.ate = ate;
  }
  const busca = String(filtros.busca ?? '').trim();
  if (busca) {
    const numero = /^#?(\d{1,9})$/.exec(busca);
    const termo = `%${busca.replace(/[\\%_[]/g, '\\$&')}%`;
    where.push(
      `(${numero ? 'c.Id = @buscaNumero OR ' : ''}c.Titulo LIKE @busca ESCAPE '\\' OR c.Descricao LIKE @busca ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM dbo.Usuario ub WHERE ub.Id = c.SolicitanteId AND (ub.Nome LIKE @busca ESCAPE '\\' OR ub.Email LIKE @busca ESCAPE '\\')))`,
    );
    p.busca = termo;
    if (numero) p.buscaNumero = Number(numero[1]);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', parametros: p };
}

export async function listarChamados(filtros, usuario) {
  const exec = await db();
  const { where, parametros } = montarFiltro(filtros, usuario);
  const tamanho = Math.min(Math.max(Number(filtros.tamanho) || 20, 1), 100);
  const pagina = Math.max(Number(filtros.pagina) || 1, 1);
  const ordem = ORDENACOES[filtros.ordenar] ?? ORDENACOES.recentes;
  const total = (await exec.obter(`SELECT COUNT(*) AS Total FROM dbo.Chamado c ${where}`, parametros)).Total;
  const linhas = await exec.listar(
    `${selectChamado({ comDescricao: false })} ${where} ORDER BY ${ordem} OFFSET @offset ROWS FETCH NEXT @tamanho ROWS ONLY`,
    { ...parametros, offset: (pagina - 1) * tamanho, tamanho },
  );
  const calendario = await obterCalendario();
  const agora = new Date();
  return {
    itens: linhas.map((l) => {
      const c = mapearChamado(l);
      return { ...c, sla: situacaoSla(c, calendario, agora) };
    }),
    total,
    pagina,
    tamanho,
  };
}

/* ------------------------------------------------------------------ */
/* Detalhe                                                             */
/* ------------------------------------------------------------------ */

export async function obterDetalhe(id, usuario) {
  const c = await obterChamadoVisivel(id, usuario);
  const equipe = ehEquipeDoChamado(c, usuario);
  const exec = await db();
  const [comentarios, historico, anexos] = await Promise.all([
    exec.listar(
      `SELECT cc.Id, cc.Texto, cc.Interno, cc.Origem, cc.CriadoEm, u.Id AS AutorId, u.Nome AS AutorNome, u.Perfil AS AutorPerfil
         FROM dbo.ChamadoComentario cc JOIN dbo.Usuario u ON u.Id = cc.AutorId
        WHERE cc.ChamadoId = @id ${equipe ? '' : 'AND cc.Interno = 0'}
        ORDER BY cc.CriadoEm, cc.Id`,
      { id },
    ),
    exec.listar(
      `SELECT h.Id, h.Tipo, h.Descricao, h.ValorAnterior, h.ValorNovo, h.Interno, h.CriadoEm, u.Nome AS UsuarioNome
         FROM dbo.ChamadoHistorico h LEFT JOIN dbo.Usuario u ON u.Id = h.UsuarioId
        WHERE h.ChamadoId = @id ${equipe ? '' : 'AND h.Interno = 0'}
        ORDER BY h.CriadoEm, h.Id`,
      { id },
    ),
    exec.listar(
      `SELECT a.Id, a.ComentarioId, a.NomeOriginal, a.TipoMime, a.TamanhoBytes, a.Origem, a.CriadoEm, u.Nome AS EnviadoPorNome
         FROM dbo.ChamadoAnexo a
         LEFT JOIN dbo.Usuario u ON u.Id = a.EnviadoPorId
         LEFT JOIN dbo.ChamadoComentario cc ON cc.Id = a.ComentarioId
        WHERE a.ChamadoId = @id ${equipe ? '' : 'AND ISNULL(cc.Interno, 0) = 0'}
        ORDER BY a.CriadoEm, a.Id`,
      { id },
    ),
  ]);
  await eventos.marcarTodasComoLidas(usuario.id, id);
  const calendario = await obterCalendario();
  return {
    chamado: { ...c, sla: situacaoSla(c, calendario) },
    comentarios: comentarios.map((x) => ({
      id: x.Id,
      texto: x.Texto,
      interno: Boolean(x.Interno),
      origem: x.Origem,
      criadoEm: x.CriadoEm,
      autor: { id: x.AutorId, nome: x.AutorNome, perfil: x.AutorPerfil },
    })),
    historico: historico.map((h) => ({
      id: h.Id,
      tipo: h.Tipo,
      descricao: h.Descricao,
      anterior: h.ValorAnterior,
      novo: h.ValorNovo,
      interno: Boolean(h.Interno),
      criadoEm: h.CriadoEm,
      usuarioNome: h.UsuarioNome ?? 'Sistema',
    })),
    anexos: anexos.map((a) => ({
      id: a.Id,
      comentarioId: a.ComentarioId,
      nome: a.NomeOriginal,
      tipo: a.TipoMime,
      tamanho: Number(a.TamanhoBytes),
      origem: a.Origem,
      criadoEm: a.CriadoEm,
      enviadoPor: a.EnviadoPorNome,
    })),
    equipe: equipe ? await listarEquipeDoDepartamento(c.departamentoId) : [],
    permissoes: { atender: equipe, notaInterna: equipe, comentar: true },
  };
}

/* ------------------------------------------------------------------ */
/* Ações da equipe de atendimento                                      */
/* ------------------------------------------------------------------ */

export async function alterarStatus(id, { status, comentario }, usuario) {
  const c = await obterChamadoVisivel(id, usuario);
  if (!ehEquipeDoChamado(c, usuario)) throw proibido('Somente a equipe de atendimento pode alterar o status.');
  if (!['EM_ANDAMENTO', 'AGUARDANDO', 'CONCLUIDO', 'CANCELADO'].includes(status)) throw invalido('Status inválido.');
  if (c.status === status) throw invalido(`O chamado já está "${STATUS[status]}".`);
  const eraFinal = STATUS_FINAIS.includes(c.status);
  // Mesmas regras da tela: chamado concluído/cancelado só pode ser reaberto (volta para "Em andamento")
  if (eraFinal && status !== 'EM_ANDAMENTO') {
    throw invalido(`Chamado "${STATUS[c.status]}" só pode ser reaberto (Em andamento).`);
  }
  // Concluir, cancelar e reabrir exigem comentário: ele é enviado ao solicitante
  if ((STATUS_FINAIS.includes(status) || eraFinal) && !String(comentario ?? '').trim()) {
    throw invalido(eraFinal ? 'Informe o motivo da reabertura.' : `Escreva um comentário para o solicitante ao marcar como "${STATUS[status]}".`, {
      comentario: 'Escreva o comentário para o solicitante.',
    });
  }

  const calendario = await obterCalendario();
  const agora = new Date();
  agora.setMilliseconds(0);
  const campos = { Status: status };

  if (!c.primeiraRespostaEm) {
    campos.PrimeiraRespostaEm = agora;
    campos.MinutosUteisPrimeiraResposta = calendario.minutosUteisEntre(c.criadoEm, agora);
  }
  if (status === 'EM_ANDAMENTO' && !c.iniciadoEm) campos.IniciadoEm = agora;
  if (eraFinal) {
    Object.assign(campos, { ConcluidoEm: null, ConcluidoPorId: null, CanceladoEm: null, MinutosUteisResolucao: null, MinutosUteisExecucao: null });
  }
  if (status === 'CONCLUIDO') {
    const inicioExecucao = c.iniciadoEm ?? campos.IniciadoEm ?? c.primeiraRespostaEm ?? campos.PrimeiraRespostaEm ?? c.criadoEm;
    Object.assign(campos, {
      ConcluidoEm: agora,
      ConcluidoPorId: usuario.id,
      CanceladoEm: null,
      MinutosUteisResolucao: calendario.minutosUteisEntre(c.criadoEm, agora),
      MinutosUteisExecucao: calendario.minutosUteisEntre(inicioExecucao, agora),
    });
  }
  if (status === 'CANCELADO') Object.assign(campos, { CanceladoEm: agora, ConcluidoEm: null, ConcluidoPorId: null });

  // Quem coloca "em andamento" um chamado sem responsável passa a ser o responsável
  const assumir = status === 'EM_ANDAMENTO' && !c.responsavelId;
  if (assumir) campos.ResponsavelId = usuario.id;

  const texto = String(comentario ?? '').trim();
  const enviarEmail = status === 'EM_ANDAMENTO' ? !c.iniciadoEm || eraFinal : true;

  await transacao(async (tx) => {
    await atualizarCampos(tx, id, campos);
    const reabertura = eraFinal && !STATUS_FINAIS.includes(status);
    await registrarHistorico(tx, {
      chamadoId: id,
      usuarioId: usuario.id,
      tipo: 'STATUS_ALTERADO',
      descricao: reabertura ? `Chamado reaberto: ${STATUS[c.status]} → ${STATUS[status]}` : `Status alterado: ${STATUS[c.status]} → ${STATUS[status]}`,
      anterior: c.status,
      novo: status,
    });
    if (assumir) {
      await registrarHistorico(tx, { chamadoId: id, usuarioId: usuario.id, tipo: 'RESPONSAVEL_ALTERADO', descricao: `${usuario.nome} assumiu o chamado`, novo: usuario.nome });
    }
    if (texto) {
      await tx.executar(`INSERT INTO dbo.ChamadoComentario (ChamadoId, AutorId, Texto, Interno, Origem) VALUES (@id, @autor, @texto, 0, 'PORTAL')`, { id, autor: usuario.id, texto });
    }
    const atualizado = { ...c, status, responsavelId: assumir ? usuario.id : c.responsavelId, responsavelNome: assumir ? usuario.nome : c.responsavelNome };
    await eventos.aoMudarStatus(tx, atualizado, { de: c.status, para: status, autor: usuario, comentario: texto, enviarEmail });
    if (plannerAtivoPara(c)) await enfileirar(tx, 'PLANNER_SINCRONIZAR', { chamadoId: id });
  });
  dispararProcessamento();
  return obterDetalhe(id, usuario);
}

export async function atribuirResponsavel(id, { responsavelId }, usuario) {
  const c = await obterChamadoVisivel(id, usuario);
  if (!ehEquipeDoChamado(c, usuario)) throw proibido('Somente a equipe de atendimento pode atribuir responsáveis.');
  const novoId = responsavelId ? Number(responsavelId) : null;
  if (novoId === c.responsavelId) return obterDetalhe(id, usuario);

  let responsavel = null;
  if (novoId) {
    responsavel = await obterUsuario(novoId);
    const valido =
      responsavel?.ativo && (responsavel.perfil === 'ADMIN' || (responsavel.perfil === 'TECNICO' && responsavel.departamentos.includes(c.departamentoId)));
    if (!valido) throw invalido('O responsável deve ser um técnico ativo do departamento do chamado.');
  }
  await transacao(async (tx) => {
    await atualizarCampos(tx, id, { ResponsavelId: novoId });
    await registrarHistorico(tx, {
      chamadoId: id,
      usuarioId: usuario.id,
      tipo: 'RESPONSAVEL_ALTERADO',
      descricao: responsavel ? `Responsável: ${responsavel.nome}` : 'Responsável removido',
      anterior: c.responsavelNome,
      novo: responsavel?.nome ?? null,
    });
    await eventos.aoAtribuir(tx, c, { responsavel, autor: usuario });
    if (plannerAtivoPara(c)) await enfileirar(tx, 'PLANNER_SINCRONIZAR', { chamadoId: id });
  });
  dispararProcessamento();
  return obterDetalhe(id, usuario);
}

/** Prioridade, categoria (inclusive transferência de departamento) e nº do chamado na WTI. */
export async function atualizarChamado(id, dados, usuario) {
  const c = await obterChamadoVisivel(id, usuario);
  if (!ehEquipeDoChamado(c, usuario)) throw proibido('Somente a equipe de atendimento pode editar o chamado.');
  const exec = await db();
  const campos = {};
  const historicos = [];
  let categoria = null;
  let recalcular = false;

  if (dados.prioridade && dados.prioridade !== c.prioridade) {
    campos.Prioridade = dados.prioridade;
    historicos.push({ tipo: 'PRIORIDADE_ALTERADA', descricao: `Prioridade: ${PRIORIDADES[c.prioridade]} → ${PRIORIDADES[dados.prioridade]}`, anterior: c.prioridade, novo: dados.prioridade });
    recalcular = true;
  }
  if (dados.categoriaId && Number(dados.categoriaId) !== c.categoriaId) {
    categoria = await exec.obter(
      `SELECT cat.Id, cat.Nome, cat.DepartamentoId, cat.SlaPrimeiraRespostaHoras, cat.SlaResolucaoHoras, d.Nome AS DepartamentoNome, d.PlannerPlanId
         FROM dbo.Categoria cat JOIN dbo.Departamento d ON d.Id = cat.DepartamentoId
        WHERE cat.Id = @id AND cat.Ativo = 1 AND d.Ativo = 1`,
      { id: Number(dados.categoriaId) },
    );
    if (!categoria) throw invalido('Categoria inválida ou inativa.');
    // Técnicos podem transferir o chamado para outro departamento (ex.: Infraestrutura -> Smart)
    campos.CategoriaId = categoria.Id;
    historicos.push({ tipo: 'CATEGORIA_ALTERADA', descricao: `Categoria: ${c.categoriaNome} → ${categoria.Nome}`, anterior: c.categoriaNome, novo: categoria.Nome });
    if (categoria.DepartamentoId !== c.departamentoId) {
      campos.DepartamentoId = categoria.DepartamentoId;
      historicos.push({ tipo: 'DEPARTAMENTO_ALTERADO', descricao: `Transferido: ${c.departamentoNome} → ${categoria.DepartamentoNome}`, anterior: c.departamentoNome, novo: categoria.DepartamentoNome });
      if (c.responsavelId) {
        const resp = await obterUsuario(c.responsavelId);
        if (resp && resp.perfil !== 'ADMIN' && !resp.departamentos.includes(categoria.DepartamentoId)) campos.ResponsavelId = null;
      }
    }
    recalcular = true;
  }
  if (dados.wtiNumeroChamado !== undefined) {
    const numero = String(dados.wtiNumeroChamado ?? '').trim() || null;
    if (numero !== (c.wti.numero || null)) {
      campos.WtiNumeroChamado = numero;
      historicos.push({ tipo: 'WTI_NUMERO', descricao: numero ? `Nº do chamado na WTI: ${numero}` : 'Nº do chamado na WTI removido', anterior: c.wti.numero, novo: numero });
    }
  }
  if (!historicos.length) return obterDetalhe(id, usuario);

  if (recalcular) {
    const cat = categoria ?? (await exec.obter('SELECT SlaPrimeiraRespostaHoras, SlaResolucaoHoras FROM dbo.Categoria WHERE Id = @id', { id: c.categoriaId }));
    const sla = await obterSlaPrioridade(campos.Prioridade ?? c.prioridade, exec);
    const calendario = await obterCalendario();
    const h1 = Number(cat.SlaPrimeiraRespostaHoras ?? sla.PrimeiraRespostaHoras);
    const h2 = Math.max(Number(cat.SlaResolucaoHoras ?? sla.ResolucaoHoras), h1);
    campos.PrazoPrimeiraResposta = calendario.somarHorasUteis(c.criadoEm, h1);
    campos.PrazoResolucao = calendario.somarHorasUteis(c.criadoEm, h2);
  }

  const mudouPlano = categoria && (categoria.PlannerPlanId || null) !== (c.planner.planoId || null);
  await transacao(async (tx) => {
    if (mudouPlano && c.planner.tarefaId) campos.PlannerTaskId = null;
    await atualizarCampos(tx, id, campos);
    for (const h of historicos) await registrarHistorico(tx, { chamadoId: id, usuarioId: usuario.id, ...h });
    if (recalcular) {
      await registrarHistorico(tx, { chamadoId: id, usuarioId: usuario.id, tipo: 'SLA_RECALCULADO', descricao: 'Prazos de SLA recalculados', interno: true });
    }
    if (campos.DepartamentoId) {
      const atualizado = await obterChamadoBruto(id, tx);
      const equipe = await listarEquipeDoDepartamento(campos.DepartamentoId, tx);
      await eventos.notificar(tx, {
        usuarioIds: equipe.map((u) => u.id).filter((uid) => uid !== usuario.id),
        chamadoId: id,
        tipo: 'TRANSFERIDO',
        titulo: `Chamado #${id} transferido para ${atualizado.departamentoNome}`,
        mensagem: `${usuario.nome} transferiu: ${atualizado.titulo}`,
      });
    }
    const planoAtivo = config.planner.habilitado && (categoria ? categoria.PlannerPlanId : c.planner.planoId);
    if (planoAtivo || (mudouPlano && c.planner.tarefaId)) {
      await enfileirar(tx, 'PLANNER_SINCRONIZAR', { chamadoId: id, payload: mudouPlano && c.planner.tarefaId ? { tarefaAnterior: c.planner.tarefaId } : null });
    }
  });
  dispararProcessamento();
  return obterDetalhe(id, usuario);
}

/* ------------------------------------------------------------------ */
/* Conversa (comentários e notas internas)                             */
/* ------------------------------------------------------------------ */

/**
 * Adiciona comentário público ou nota interna. Também usado para respostas recebidas por e-mail.
 * @param {object} opcoes { arquivos, origem: 'PORTAL'|'EMAIL', email }
 */
export async function comentar(id, { texto, interno = false }, autor, { arquivos = [], origem = 'PORTAL', email = null } = {}) {
  try {
    const c = await obterChamadoBruto(id);
    if (!c) throw naoEncontrado('Chamado não encontrado.');
    const equipe = ehEquipeDoChamado(c, autor);
    if (origem === 'PORTAL' && !podeVerChamado(c, autor)) throw naoEncontrado('Chamado não encontrado.');
    if (interno && !equipe) throw proibido('Somente a equipe de atendimento pode registrar notas internas.');
    const conteudo = String(texto ?? '').trim();
    if (!conteudo && !arquivos.length) throw invalido('Escreva uma mensagem ou anexe um arquivo.', { texto: 'Escreva uma mensagem.' });

    const agora = new Date();
    agora.setMilliseconds(0);
    const calendario = await obterCalendario();
    await transacao(async (tx) => {
      const { Id: comentarioId } = await tx.obter(
        `INSERT INTO dbo.ChamadoComentario (ChamadoId, AutorId, Texto, Interno, Origem, CriadoEm) OUTPUT inserted.Id
         VALUES (@id, @autor, @texto, @interno, @origem, @agora)`,
        { id, autor: autor.id, texto: conteudo || '(anexo)', interno, origem, agora },
      );
      await gravarAnexos(tx, { chamadoId: id, comentarioId, arquivos, usuarioId: autor.id, origem });
      await registrarHistorico(tx, {
        chamadoId: id,
        usuarioId: autor.id,
        tipo: interno ? 'NOTA_INTERNA' : 'COMENTARIO',
        descricao: `${autor.nome} ${interno ? 'registrou uma nota interna' : 'comentou'}${origem === 'EMAIL' ? ' (por e-mail)' : ''}${arquivos.length ? ` com ${arquivos.length} anexo(s)` : ''}`,
        interno,
      });

      const campos = {};
      if (equipe && !interno && autor.id !== c.solicitanteId && !c.primeiraRespostaEm) {
        campos.PrimeiraRespostaEm = agora;
        campos.MinutosUteisPrimeiraResposta = calendario.minutosUteisEntre(c.criadoEm, agora);
      }
      let novoStatus = c.status;
      if (autor.id === c.solicitanteId && c.status === 'AGUARDANDO') {
        novoStatus = 'EM_ANDAMENTO';
        campos.Status = novoStatus;
        await registrarHistorico(tx, {
          chamadoId: id,
          usuarioId: autor.id,
          tipo: 'STATUS_ALTERADO',
          descricao: 'Status alterado: Aguardando → Em andamento (resposta do solicitante)',
          anterior: 'AGUARDANDO',
          novo: 'EM_ANDAMENTO',
        });
      }
      await atualizarCampos(tx, id, campos);
      if (email?.internetMessageId) await registrarEmailEntrada(tx, email, { acao: 'COMENTARIO_ADICIONADO', chamadoId: id });
      await eventos.aoComentar(tx, { ...c, status: novoStatus }, { autor, texto: conteudo || '(anexo)', interno, autorEhEquipe: equipe });
      if (novoStatus !== c.status && plannerAtivoPara(c)) await enfileirar(tx, 'PLANNER_SINCRONIZAR', { chamadoId: id });
    });
    dispararProcessamento();
  } catch (erro) {
    await removerArquivos(arquivos);
    throw erro;
  }
}

/* ------------------------------------------------------------------ */
/* Anexos e WTI                                                        */
/* ------------------------------------------------------------------ */

export async function obterAnexo(chamadoId, anexoId, usuario) {
  const c = await obterChamadoVisivel(chamadoId, usuario);
  const a = await (await db()).obter(
    `SELECT a.NomeOriginal, a.NomeArmazenado, a.TipoMime, ISNULL(cc.Interno, 0) AS Interno
       FROM dbo.ChamadoAnexo a LEFT JOIN dbo.ChamadoComentario cc ON cc.Id = a.ComentarioId
      WHERE a.Id = @anexoId AND a.ChamadoId = @chamadoId`,
    { anexoId, chamadoId },
  );
  if (!a || (a.Interno && !ehEquipeDoChamado(c, usuario))) throw naoEncontrado('Anexo não encontrado.');
  return { caminho: caminhoAnexo(a.NomeArmazenado), nome: a.NomeOriginal, tipo: a.TipoMime };
}

/** Reenvio manual à WTI (quando o envio automático falhou). */
export async function reenviarParaWti(id, usuario) {
  const c = await obterChamadoVisivel(id, usuario);
  if (!ehEquipeDoChamado(c, usuario)) throw proibido();
  if (c.origem !== 'PORTAL' || !c.categoriaIntegraWti) throw invalido('Este chamado não precisa ser enviado à WTI.');
  if (['ENVIADO', 'SIMULADO'].includes(c.wti.status)) throw invalido('Este chamado já foi enviado à WTI.');
  const exec = await db();
  const existente = await exec.obter(
    `SELECT TOP 1 Id FROM dbo.FilaIntegracao WHERE ChamadoId = @id AND Tipo = 'WTI_ENVIAR' AND Status IN ('PENDENTE', 'ERRO', 'FALHOU') ORDER BY Id DESC`,
    { id },
  );
  const itemId = existente?.Id ?? (await enfileirar(exec, 'WTI_ENVIAR', { chamadoId: id }));
  const r = await processarItemAgora(itemId);
  if (r && !r.ok) throw invalido(`Falha ao enviar à WTI: ${r.erro?.message}`);
  return obterDetalhe(id, usuario);
}
