/**
 * Dados iniciais (idempotente: pode ser executado várias vezes).
 *  - SLA por prioridade (horas úteis), expediente e feriados
 *  - Departamentos/categorias do fluxo obrigatório da WTI:
 *      Infraestrutura > Dashboard       (padrão dos e-mails para chamados@wticorp.com.br)
 *      Smart          > Chamados Smart  (assunto com [SMART])
 *  - Usuário administrador inicial
 */
import { config } from '../config/env.js';
import { feriadosDoAno } from '../lib/feriados.js';
import { gerarHashSenha, gerarSenhaTemporaria } from '../lib/senha.js';

export const SLA_PADRAO = [
  { prioridade: 'URGENTE', rotulo: 'Urgente', ordem: 1, primeira: 1, resolucao: 4, planner: 1, descricao: 'Parada total ou risco ao negócio: ninguém consegue trabalhar ou há impacto direto em clientes/corretores.' },
  { prioridade: 'IMPORTANTE', rotulo: 'Importante', ordem: 2, primeira: 2, resolucao: 8, planner: 3, descricao: 'Impacto relevante: um setor ou processo importante está prejudicado, sem alternativa.' },
  { prioridade: 'MEDIA', rotulo: 'Média', ordem: 3, primeira: 4, resolucao: 16, planner: 5, descricao: 'Impacto moderado: existe alternativa temporária ou afeta poucas pessoas.' },
  { prioridade: 'BAIXA', rotulo: 'Baixa', ordem: 4, primeira: 8, resolucao: 40, planner: 9, descricao: 'Dúvidas, solicitações e melhorias sem urgência.' },
];

export const CONFIGURACOES_PADRAO = [
  { chave: 'EXPEDIENTE_INICIO', valor: '08:00', descricao: 'Início do expediente (HH:mm) usado no cálculo de SLA.' },
  { chave: 'EXPEDIENTE_FIM', valor: '18:00', descricao: 'Fim do expediente (HH:mm) usado no cálculo de SLA.' },
  { chave: 'EXPEDIENTE_DIAS', valor: '1,2,3,4,5', descricao: 'Dias úteis da semana (0 = domingo ... 6 = sábado).' },
];

export async function executarSeedBase(db, log = console.log) {
  for (const s of SLA_PADRAO) {
    await db.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.SlaPrioridade WHERE Prioridade = @p)
         INSERT INTO dbo.SlaPrioridade (Prioridade, Rotulo, Ordem, PrimeiraRespostaHoras, ResolucaoHoras, PlannerPrioridade, Descricao)
         VALUES (@p, @r, @o, @pr, @re, @pl, @d)`,
      { p: s.prioridade, r: s.rotulo, o: s.ordem, pr: s.primeira, re: s.resolucao, pl: s.planner, d: s.descricao },
    );
  }
  log('SLA por prioridade: ok');

  for (const c of CONFIGURACOES_PADRAO) {
    await db.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Configuracao WHERE Chave = @c)
         INSERT INTO dbo.Configuracao (Chave, Valor, Descricao) VALUES (@c, @v, @d)`,
      { c: c.chave, v: c.valor, d: c.descricao },
    );
  }
  log('Expediente: ok');

  const ano = new Date().getFullYear();
  let feriados = 0;
  for (const f of [...feriadosDoAno(ano), ...feriadosDoAno(ano + 1)]) {
    const r = await db.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Feriado WHERE Data = @data)
         INSERT INTO dbo.Feriado (Data, Descricao) VALUES (@data, @descricao)`,
      { data: f.data, descricao: f.descricao },
    );
    feriados += r.rowsAffected?.reduce((a, b) => a + b, 0) ?? 0;
  }
  log(`Feriados ${ano}/${ano + 1}: ${feriados} incluído(s)`);

  const depto = async (nome, descricao) => {
    await db.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Departamento WHERE Nome = @nome)
         INSERT INTO dbo.Departamento (Nome, Descricao) VALUES (@nome, @descricao)`,
      { nome, descricao },
    );
    return (await db.obter('SELECT Id FROM dbo.Departamento WHERE Nome = @nome', { nome })).Id;
  };
  const infraId = await depto(
    'Infraestrutura',
    'Equipe de Infraestrutura (atendimento WTI): computadores, rede, internet, e-mail/Outlook, impressoras, acessos e equipamentos.',
  );
  const smartId = await depto('Smart', 'Atendimentos da fila "Chamados Smart" da WTI.');

  const existePadrao = await db.obter('SELECT TOP 1 Id FROM dbo.Categoria WHERE PadraoEmailWti = 1');
  await db.executar(
    `IF NOT EXISTS (SELECT 1 FROM dbo.Categoria WHERE DepartamentoId = @dep AND Nome = N'Dashboard')
       INSERT INTO dbo.Categoria (DepartamentoId, Nome, Descricao, PrioridadePadrao, IntegrarWti, TagAssuntoWti, PadraoEmailWti)
       VALUES (@dep, N'Dashboard', @descricao, 'MEDIA', 1, NULL, @padrao)`,
    {
      dep: infraId,
      descricao:
        'Problemas de infraestrutura em geral. É a categoria que recebe os e-mails enviados para chamados@wticorp.com.br SEM tag no assunto (equivale à categoria "Dashboard" da WTI).',
      padrao: existePadrao ? 0 : 1,
    },
  );
  const existeTagSmart = await db.obter("SELECT TOP 1 Id FROM dbo.Categoria WHERE TagAssuntoWti = N'[SMART]'");
  await db.executar(
    `IF NOT EXISTS (SELECT 1 FROM dbo.Categoria WHERE DepartamentoId = @dep AND Nome = N'Chamados Smart')
       INSERT INTO dbo.Categoria (DepartamentoId, Nome, Descricao, PrioridadePadrao, IntegrarWti, TagAssuntoWti, PadraoEmailWti)
       VALUES (@dep, N'Chamados Smart', @descricao, 'MEDIA', 1, @tag, 0)`,
    {
      dep: smartId,
      descricao:
        'Equivale à categoria "Chamados Smart" da WTI. Por e-mail, coloque [SMART] (em MAIÚSCULAS) no assunto da mensagem para chamados@wticorp.com.br.',
      tag: existeTagSmart ? null : '[SMART]',
    },
  );
  log('Departamentos e categorias do fluxo WTI: ok');

  const admin = await db.obter("SELECT TOP 1 Id, Email FROM dbo.Usuario WHERE Perfil = 'ADMIN'");
  if (admin) {
    log(`Administrador já existe (${admin.Email}).`);
    return { senhaAdminGerada: null };
  }
  const senha = config.admin.senhaInicial || gerarSenhaTemporaria();
  await db.executar(
    `INSERT INTO dbo.Usuario (Nome, Email, SenhaHash, DeveTrocarSenha, Perfil, OrigemCadastro)
     VALUES (@nome, @email, @hash, 1, 'ADMIN', 'SEED')`,
    { nome: config.admin.nome, email: config.admin.email, hash: await gerarHashSenha(senha) },
  );
  const novo = await db.obter('SELECT Id FROM dbo.Usuario WHERE Email = @email', { email: config.admin.email });
  await db.executar(
    `INSERT INTO dbo.UsuarioDepartamento (UsuarioId, DepartamentoId) SELECT @u, Id FROM dbo.Departamento`,
    { u: novo.Id },
  );
  log(`Administrador criado: ${config.admin.email} (troca de senha obrigatória no primeiro acesso).`);
  return { senhaAdminGerada: config.admin.senhaInicial ? null : senha };
}
