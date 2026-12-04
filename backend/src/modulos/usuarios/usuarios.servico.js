import { db, transacao } from '../../db/pool.js';
import { config } from '../../config/env.js';
import { conflito, invalido, naoEncontrado } from '../../lib/erros.js';
import { gerarHashSenha, gerarSenhaTemporaria } from '../../lib/senha.js';
import { normalizarEmail } from '../../lib/roteamento-email.js';

const SELECT_USUARIO = `
SELECT u.Id, u.Nome, u.Email, u.Perfil, u.Setor, u.Ramal, u.Ativo, u.DeveTrocarSenha, u.VersaoSessao,
       u.EntraObjectId, u.OrigemCadastro, u.UltimoLoginEm, u.CriadoEm,
       CASE WHEN u.SenhaHash IS NULL THEN 0 ELSE 1 END AS TemSenha,
       (SELECT STRING_AGG(CAST(ud.DepartamentoId AS VARCHAR(10)), ',') FROM dbo.UsuarioDepartamento ud WHERE ud.UsuarioId = u.Id) AS Departamentos
FROM dbo.Usuario u`;

export function mapearUsuario(u) {
  if (!u) return null;
  return {
    id: u.Id,
    nome: u.Nome,
    email: u.Email,
    perfil: u.Perfil,
    setor: u.Setor,
    ramal: u.Ramal,
    ativo: Boolean(u.Ativo),
    deveTrocarSenha: Boolean(u.DeveTrocarSenha),
    versaoSessao: u.VersaoSessao,
    temSenha: Boolean(u.TemSenha),
    entraVinculado: Boolean(u.EntraObjectId),
    origemCadastro: u.OrigemCadastro,
    ultimoLoginEm: u.UltimoLoginEm,
    criadoEm: u.CriadoEm,
    departamentos: u.Departamentos ? u.Departamentos.split(',').map(Number) : [],
  };
}

export async function obterUsuarioSessao(id) {
  if (!Number.isInteger(id)) return null;
  return mapearUsuario(await (await db()).obter(`${SELECT_USUARIO} WHERE u.Id = @id`, { id }));
}

export const obterUsuario = obterUsuarioSessao;

/** Linha completa (inclui hash da senha) — uso interno da autenticação. */
export async function obterRegistroPorEmail(email) {
  return (await db()).obter('SELECT * FROM dbo.Usuario WHERE Email = @email', { email: normalizarEmail(email) });
}

/**
 * Encontra o usuário pelo e-mail ou cadastra (perfil USUARIO, sem senha).
 * Usado na leitura dos e-mails enviados à WTI e no login via Microsoft (SSO).
 */
export async function obterOuCriarPorEmail({ email, nome, origem = 'EMAIL', setor = null, entraObjectId = null }, executor) {
  const exec = executor ?? (await db());
  const endereco = normalizarEmail(email);
  if (!endereco || !endereco.includes('@')) throw invalido('E-mail do solicitante inválido.');
  const existente = await exec.obter(`${SELECT_USUARIO} WHERE u.Email = @email`, { email: endereco });
  if (existente) return mapearUsuario(existente);
  const nomeFinal = String(nome || '').trim() || endereco.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  await exec.executar(
    `INSERT INTO dbo.Usuario (Nome, Email, Perfil, Setor, EntraObjectId, OrigemCadastro)
     VALUES (@nome, @email, 'USUARIO', @setor, @entra, @origem)`,
    { nome: nomeFinal.slice(0, 150), email: endereco, setor: setor ? String(setor).slice(0, 100) : null, entra: entraObjectId, origem },
  );
  return mapearUsuario(await exec.obter(`${SELECT_USUARIO} WHERE u.Email = @email`, { email: endereco }));
}

export async function listarUsuarios({ busca, perfil, situacao } = {}) {
  const where = [];
  const p = {};
  if (busca) {
    where.push("(u.Nome LIKE @busca ESCAPE '\\' OR u.Email LIKE @busca ESCAPE '\\' OR u.Setor LIKE @busca ESCAPE '\\')");
    p.busca = `%${String(busca).replace(/[\\%_[]/g, '\\$&')}%`;
  }
  if (perfil) {
    where.push('u.Perfil = @perfil');
    p.perfil = perfil;
  }
  if (situacao === 'ativos') where.push('u.Ativo = 1');
  if (situacao === 'inativos') where.push('u.Ativo = 0');
  const linhas = await (await db()).listar(`${SELECT_USUARIO} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY u.Ativo DESC, u.Nome`, p);
  return linhas.map(mapearUsuario);
}

async function validarDepartamentos(exec, ids) {
  if (!ids?.length) return;
  const existentes = await exec.listar(`SELECT Id FROM dbo.Departamento WHERE Id IN (${ids.map((_, i) => `@d${i}`).join(',')})`, Object.fromEntries(ids.map((id, i) => [`d${i}`, id])));
  if (existentes.length !== new Set(ids).size) throw invalido('Departamento inexistente na lista informada.');
}

async function gravarDepartamentos(exec, usuarioId, ids = []) {
  await exec.executar('DELETE FROM dbo.UsuarioDepartamento WHERE UsuarioId = @u', { u: usuarioId });
  for (const depId of [...new Set(ids)]) {
    await exec.executar('INSERT INTO dbo.UsuarioDepartamento (UsuarioId, DepartamentoId) VALUES (@u, @d)', { u: usuarioId, d: depId });
  }
}

export async function criarUsuario({ nome, email, perfil, setor, ramal, departamentos = [], definirSenha = true }) {
  const endereco = normalizarEmail(email);
  const senhaTemporaria = definirSenha ? gerarSenhaTemporaria() : null;
  const hash = senhaTemporaria ? await gerarHashSenha(senhaTemporaria) : null;
  const id = await transacao(async (tx) => {
    if (await tx.obter('SELECT 1 AS x FROM dbo.Usuario WHERE Email = @email', { email: endereco })) {
      throw conflito('Já existe um usuário com este e-mail.');
    }
    await validarDepartamentos(tx, departamentos);
    const { Id } = await tx.obter(
      `INSERT INTO dbo.Usuario (Nome, Email, SenhaHash, DeveTrocarSenha, Perfil, Setor, Ramal, OrigemCadastro)
       OUTPUT inserted.Id VALUES (@nome, @email, @hash, @troca, @perfil, @setor, @ramal, 'MANUAL')`,
      { nome, email: endereco, hash, troca: Boolean(hash), perfil, setor: setor || null, ramal: ramal || null },
    );
    await gravarDepartamentos(tx, Id, perfil === 'USUARIO' ? [] : departamentos);
    return Id;
  });
  return { usuario: await obterUsuario(id), senhaTemporaria };
}

export async function atualizarUsuario(id, { nome, perfil, setor, ramal, ativo, departamentos }, autor) {
  await transacao(async (tx) => {
    const atual = await tx.obter('SELECT Id, Perfil, Ativo FROM dbo.Usuario WHERE Id = @id', { id });
    if (!atual) throw naoEncontrado('Usuário não encontrado.');
    const deixaDeSerAdmin = atual.Perfil === 'ADMIN' && ((perfil && perfil !== 'ADMIN') || ativo === false);
    if (deixaDeSerAdmin) {
      const { Qtde } = await tx.obter("SELECT COUNT(*) AS Qtde FROM dbo.Usuario WHERE Perfil = 'ADMIN' AND Ativo = 1 AND Id <> @id", { id });
      if (Qtde === 0) throw invalido('Não é possível remover o último administrador ativo.');
    }
    if (autor?.id === id && ativo === false) throw invalido('Você não pode desativar o seu próprio usuário.');
    const perfilFinal = perfil ?? atual.Perfil;
    await tx.executar(
      `UPDATE dbo.Usuario SET
         Nome = COALESCE(@nome, Nome), Perfil = @perfil,
         Setor = CASE WHEN @setorInformado = 1 THEN @setor ELSE Setor END,
         Ramal = CASE WHEN @ramalInformado = 1 THEN @ramal ELSE Ramal END,
         Ativo = COALESCE(@ativo, Ativo),
         VersaoSessao = VersaoSessao + CASE WHEN @ativo = 0 OR @perfil <> Perfil THEN 1 ELSE 0 END,
         AtualizadoEm = SYSUTCDATETIME()
       WHERE Id = @id`,
      {
        id,
        nome: nome ?? null,
        perfil: perfilFinal,
        setor: setor || null,
        setorInformado: setor !== undefined,
        ramal: ramal || null,
        ramalInformado: ramal !== undefined,
        ativo: ativo === undefined ? null : ativo,
      },
    );
    if (departamentos !== undefined || perfilFinal === 'USUARIO') {
      const lista = perfilFinal === 'USUARIO' ? [] : departamentos ?? [];
      await validarDepartamentos(tx, lista);
      await gravarDepartamentos(tx, id, lista);
    }
  });
  return obterUsuario(id);
}

/** O próprio usuário atualiza nome, setor e ramal (tela "Meu perfil"). */
export async function atualizarPerfilProprio(id, { nome, setor, ramal }) {
  await (await db()).executar(
    `UPDATE dbo.Usuario SET
       Nome = COALESCE(NULLIF(@nome, ''), Nome),
       Setor = CASE WHEN @setorInformado = 1 THEN NULLIF(@setor, '') ELSE Setor END,
       Ramal = CASE WHEN @ramalInformado = 1 THEN NULLIF(@ramal, '') ELSE Ramal END,
       AtualizadoEm = SYSUTCDATETIME()
     WHERE Id = @id`,
    { id, nome: nome ?? '', setor: setor ?? '', setorInformado: setor !== undefined, ramal: ramal ?? '', ramalInformado: ramal !== undefined },
  );
  return obterUsuario(id);
}

/** Gera senha temporária (troca obrigatória no próximo acesso) e derruba as sessões abertas. */
export async function redefinirSenhaPeloAdmin(id) {
  const exec = await db();
  if (!(await exec.obter('SELECT 1 AS x FROM dbo.Usuario WHERE Id = @id', { id }))) throw naoEncontrado('Usuário não encontrado.');
  const senhaTemporaria = gerarSenhaTemporaria();
  await exec.executar(
    `UPDATE dbo.Usuario SET SenhaHash = @hash, DeveTrocarSenha = 1, VersaoSessao = VersaoSessao + 1, AtualizadoEm = SYSUTCDATETIME() WHERE Id = @id`,
    { id, hash: await gerarHashSenha(senhaTemporaria) },
  );
  return senhaTemporaria;
}

/** Técnicos/administradores que atendem um departamento. */
export async function listarEquipeDoDepartamento(departamentoId, executor) {
  const exec = executor ?? (await db());
  const linhas = await exec.listar(
    `SELECT u.Id, u.Nome, u.Email, u.Perfil FROM dbo.Usuario u
     JOIN dbo.UsuarioDepartamento ud ON ud.UsuarioId = u.Id
     WHERE ud.DepartamentoId = @d AND u.Ativo = 1 AND u.Perfil IN ('TECNICO', 'ADMIN')
     ORDER BY u.Nome`,
    { d: departamentoId },
  );
  return linhas.map((u) => ({ id: u.Id, nome: u.Nome, email: u.Email, perfil: u.Perfil }));
}

export async function listarSetores() {
  const linhas = await (await db()).listar(
    `SELECT DISTINCT Setor FROM (
       SELECT Setor FROM dbo.Usuario WHERE Setor IS NOT NULL AND Setor <> ''
       UNION SELECT SetorSolicitante FROM dbo.Chamado WHERE SetorSolicitante IS NOT NULL AND SetorSolicitante <> ''
     ) s ORDER BY Setor`,
  );
  return linhas.map((l) => l.Setor);
}

/** Memoriza setor/ramal informados na abertura do chamado para preencher automaticamente da próxima vez. */
export async function memorizarContato(usuarioId, { setor, ramal }, executor) {
  const exec = executor ?? (await db());
  await exec.executar(
    `UPDATE dbo.Usuario SET Setor = COALESCE(NULLIF(@setor, ''), Setor), Ramal = COALESCE(NULLIF(@ramal, ''), Ramal), AtualizadoEm = SYSUTCDATETIME()
     WHERE Id = @id AND (ISNULL(Setor, '') <> ISNULL(NULLIF(@setor, ''), ISNULL(Setor, '')) OR ISNULL(Ramal, '') <> ISNULL(NULLIF(@ramal, ''), ISNULL(Ramal, '')))`,
    { id: usuarioId, setor: setor ?? '', ramal: ramal ?? '' },
  );
}

export const dominioPermitido = (email) => {
  const dominio = normalizarEmail(email).split('@')[1] || '';
  return config.auth.dominiosPermitidos.length === 0 || config.auth.dominiosPermitidos.includes(dominio);
};
