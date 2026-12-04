/**
 * Cadastros do painel administrativo: departamentos e categorias,
 * incluindo o roteamento do fluxo de e-mail da WTI (categoria padrão e tags como [SMART]).
 */
import { db, transacao } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { conflito, invalido, naoEncontrado } from '../../lib/erros.js';

/* ---------------- Departamentos ---------------- */

const mapearDepartamento = (d) => ({
  id: d.Id,
  nome: d.Nome,
  descricao: d.Descricao,
  emailNotificacao: d.EmailNotificacao,
  plannerPlanId: d.PlannerPlanId,
  plannerBucketId: d.PlannerBucketId,
  ativo: Boolean(d.Ativo),
  qtdCategorias: d.QtdCategorias ?? undefined,
  qtdEquipe: d.QtdEquipe ?? undefined,
  qtdAbertos: d.QtdAbertos ?? undefined,
});

export async function listarDepartamentos({ incluirInativos = false } = {}) {
  const linhas = await (await db()).listar(
    `SELECT d.*,
            (SELECT COUNT(*) FROM dbo.Categoria c WHERE c.DepartamentoId = d.Id AND c.Ativo = 1) AS QtdCategorias,
            (SELECT COUNT(*) FROM dbo.UsuarioDepartamento ud JOIN dbo.Usuario u ON u.Id = ud.UsuarioId
              WHERE ud.DepartamentoId = d.Id AND u.Ativo = 1 AND u.Perfil IN ('TECNICO', 'ADMIN')) AS QtdEquipe,
            (SELECT COUNT(*) FROM dbo.Chamado ch WHERE ch.DepartamentoId = d.Id AND ch.Status IN ('NOVO', 'EM_ANDAMENTO', 'AGUARDANDO')) AS QtdAbertos
       FROM dbo.Departamento d ${incluirInativos ? '' : 'WHERE d.Ativo = 1'}
      ORDER BY d.Ativo DESC, d.Nome`,
  );
  return linhas.map(mapearDepartamento);
}

export async function salvarDepartamento(id, dados) {
  const exec = await db();
  const p = {
    nome: dados.nome,
    descricao: dados.descricao || null,
    email: dados.emailNotificacao || null,
    plano: dados.plannerPlanId || null,
    bucket: dados.plannerBucketId || null,
    ativo: dados.ativo ?? true,
  };
  if (!id) {
    const { Id } = await exec.obter(
      `INSERT INTO dbo.Departamento (Nome, Descricao, EmailNotificacao, PlannerPlanId, PlannerBucketId, Ativo)
       OUTPUT inserted.Id VALUES (@nome, @descricao, @email, @plano, @bucket, @ativo)`,
      p,
    );
    return Id;
  }
  if (p.ativo === false) {
    const padrao = await exec.obter('SELECT TOP 1 Nome FROM dbo.Categoria WHERE DepartamentoId = @id AND PadraoEmailWti = 1 AND Ativo = 1', { id });
    if (padrao) throw invalido(`Este departamento contém a categoria padrão dos e-mails da WTI ("${padrao.Nome}"). Defina outra categoria padrão antes de desativá-lo.`);
  }
  const r = await exec.executar(
    `UPDATE dbo.Departamento SET Nome = @nome, Descricao = @descricao, EmailNotificacao = @email,
            PlannerPlanId = @plano, PlannerBucketId = @bucket, Ativo = @ativo, AtualizadoEm = SYSUTCDATETIME()
      WHERE Id = @id`,
    { ...p, id },
  );
  if (!r.rowsAffected?.[0]) throw naoEncontrado('Departamento não encontrado.');
  return id;
}

/* ---------------- Categorias ---------------- */

const mapearCategoria = (c) => ({
  id: c.Id,
  departamentoId: c.DepartamentoId,
  departamentoNome: c.DepartamentoNome,
  nome: c.Nome,
  descricao: c.Descricao,
  prioridadePadrao: c.PrioridadePadrao,
  slaPrimeiraRespostaHoras: c.SlaPrimeiraRespostaHoras === null ? null : Number(c.SlaPrimeiraRespostaHoras),
  slaResolucaoHoras: c.SlaResolucaoHoras === null ? null : Number(c.SlaResolucaoHoras),
  integrarWti: Boolean(c.IntegrarWti),
  tagAssuntoWti: c.TagAssuntoWti,
  padraoEmailWti: Boolean(c.PadraoEmailWti),
  ativo: Boolean(c.Ativo),
});

export async function listarCategorias({ departamentoId, incluirInativas = false } = {}) {
  const where = [];
  const p = {};
  if (!incluirInativas) where.push('c.Ativo = 1 AND d.Ativo = 1');
  if (Number(departamentoId)) {
    where.push('c.DepartamentoId = @dep');
    p.dep = Number(departamentoId);
  }
  const linhas = await (await db()).listar(
    `SELECT c.*, d.Nome AS DepartamentoNome FROM dbo.Categoria c JOIN dbo.Departamento d ON d.Id = c.DepartamentoId
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY d.Nome, c.Ativo DESC, c.Nome`,
    p,
  );
  return linhas.map(mapearCategoria);
}

/** Normaliza a tag: mantém exatamente como digitada (a comparação é sensível a maiúsculas). */
const normalizarTag = (tag) => {
  const t = String(tag ?? '').trim();
  return t || null;
};

export async function salvarCategoria(id, dados) {
  const tag = normalizarTag(dados.tagAssuntoWti);
  if (tag && tag.length < 3) throw invalido('A tag deve ter pelo menos 3 caracteres (ex.: [SMART]).', { tagAssuntoWti: 'Tag muito curta.' });
  if (dados.slaResolucaoHoras && dados.slaPrimeiraRespostaHoras && dados.slaResolucaoHoras < dados.slaPrimeiraRespostaHoras) {
    throw invalido('O SLA de solução deve ser maior ou igual ao de primeira resposta.', { slaResolucaoHoras: 'Deve ser ≥ 1ª resposta.' });
  }
  return transacao(async (tx) => {
    const dep = await tx.obter('SELECT Id, Ativo FROM dbo.Departamento WHERE Id = @id', { id: dados.departamentoId });
    if (!dep) throw invalido('Departamento inexistente.', { departamentoId: 'Selecione o departamento.' });
    if (tag) {
      const dona = await tx.obter('SELECT Id, Nome FROM dbo.Categoria WHERE TagAssuntoWti = @tag AND Id <> @id', { tag, id: id ?? 0 });
      if (dona) throw conflito(`A tag ${tag} já está na categoria "${dona.Nome}".`);
    }
    const atual = id ? await tx.obter('SELECT PadraoEmailWti FROM dbo.Categoria WHERE Id = @id', { id }) : null;
    if (id && !atual) throw naoEncontrado('Categoria não encontrada.');
    if (atual?.PadraoEmailWti && (dados.padraoEmailWti === false || dados.ativo === false)) {
      throw invalido('Esta é a categoria padrão dos e-mails enviados à WTI. Marque outra categoria como padrão antes de alterar.', { padraoEmailWti: 'Defina outra categoria padrão primeiro.' });
    }
    if (dados.padraoEmailWti) {
      if (dados.ativo === false || !dep.Ativo) throw invalido('A categoria padrão precisa estar ativa e em um departamento ativo.');
      await tx.executar('UPDATE dbo.Categoria SET PadraoEmailWti = 0, AtualizadoEm = SYSUTCDATETIME() WHERE PadraoEmailWti = 1 AND Id <> @id', { id: id ?? 0 });
    }
    const p = {
      dep: dados.departamentoId,
      nome: dados.nome,
      descricao: dados.descricao || null,
      prioridade: dados.prioridadePadrao || 'MEDIA',
      sla1: dados.slaPrimeiraRespostaHoras || null,
      sla2: dados.slaResolucaoHoras || null,
      wti: Boolean(dados.integrarWti),
      tag,
      padrao: Boolean(dados.padraoEmailWti),
      ativo: dados.ativo ?? true,
    };
    if (!id) {
      const { Id } = await tx.obter(
        `INSERT INTO dbo.Categoria (DepartamentoId, Nome, Descricao, PrioridadePadrao, SlaPrimeiraRespostaHoras, SlaResolucaoHoras,
                                    IntegrarWti, TagAssuntoWti, PadraoEmailWti, Ativo)
         OUTPUT inserted.Id VALUES (@dep, @nome, @descricao, @prioridade, @sla1, @sla2, @wti, @tag, @padrao, @ativo)`,
        p,
      );
      return Id;
    }
    await tx.executar(
      `UPDATE dbo.Categoria SET DepartamentoId = @dep, Nome = @nome, Descricao = @descricao, PrioridadePadrao = @prioridade,
              SlaPrimeiraRespostaHoras = @sla1, SlaResolucaoHoras = @sla2, IntegrarWti = @wti, TagAssuntoWti = @tag,
              PadraoEmailWti = @padrao, Ativo = @ativo, AtualizadoEm = SYSUTCDATETIME()
        WHERE Id = @id`,
      { ...p, id },
    );
    return id;
  });
}

/* ---------------- Roteamento do fluxo de e-mail da WTI ---------------- */

export async function obterRoteamento() {
  const categorias = await listarCategorias();
  const padrao = categorias.find((c) => c.padraoEmailWti) ?? null;
  return {
    emailWti: config.wti.email,
    caixaMonitorada: config.caixaEntrada.caixa || null,
    leituraHabilitada: config.caixaEntrada.habilitada,
    categoriaPadrao: padrao,
    regrasPorTag: categorias.filter((c) => c.tagAssuntoWti).map((c) => ({ tag: c.tagAssuntoWti, categoria: c })),
    categoriasIntegradas: categorias.filter((c) => c.integrarWti),
  };
}

/** Define a categoria padrão e/ou associa uma tag a uma categoria. */
export async function atualizarRoteamento({ categoriaPadraoId, tag, categoriaTagId, removerTagDaCategoriaId }) {
  await transacao(async (tx) => {
    if (categoriaPadraoId) {
      const c = await tx.obter(
        'SELECT c.Id FROM dbo.Categoria c JOIN dbo.Departamento d ON d.Id = c.DepartamentoId WHERE c.Id = @id AND c.Ativo = 1 AND d.Ativo = 1',
        { id: categoriaPadraoId },
      );
      if (!c) throw invalido('Categoria inválida ou inativa.');
      await tx.executar('UPDATE dbo.Categoria SET PadraoEmailWti = 0 WHERE PadraoEmailWti = 1 AND Id <> @id', { id: categoriaPadraoId });
      await tx.executar('UPDATE dbo.Categoria SET PadraoEmailWti = 1, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id', { id: categoriaPadraoId });
    }
    if (removerTagDaCategoriaId) {
      await tx.executar('UPDATE dbo.Categoria SET TagAssuntoWti = NULL, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id', { id: removerTagDaCategoriaId });
    }
    if (tag && categoriaTagId) {
      const t = normalizarTag(tag);
      const dona = await tx.obter('SELECT Id, Nome FROM dbo.Categoria WHERE TagAssuntoWti = @t AND Id <> @id', { t, id: categoriaTagId });
      if (dona) throw conflito(`A tag ${t} já está na categoria "${dona.Nome}".`);
      await tx.executar('UPDATE dbo.Categoria SET TagAssuntoWti = @t, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id', { t, id: categoriaTagId });
    }
  });
  return obterRoteamento();
}
