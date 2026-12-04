/**
 * Dados de DEMONSTRAÇÃO (somente desenvolvimento/homologação — o CLI bloqueia em produção).
 *
 * Gera técnicos, usuários de vários setores e ~160 chamados distribuídos nos últimos 120 dias,
 * com histórico, conversas, SLA cumprido/violado, reaberturas e chamados vindos por e-mail
 * (inclusive com [SMART]) — para o painel, os relatórios e as exportações terem conteúdo realista.
 *
 * Idempotente: se já houver dados de demonstração (Configuracao DEMO_GERADO), não faz nada.
 * Usuários de demonstração usam o domínio fictício @demo.selletiva.local (nenhum e-mail real é afetado).
 */
import { config } from '../config/env.js';
import { criarCalendario } from '../lib/expediente.js';
import { gerarHashSenha, gerarSenhaTemporaria } from '../lib/senha.js';

const DOMINIO = 'demo.selletiva.local';
const DIA = 86_400_000;

/** Gerador pseudoaleatório com semente (os mesmos dados a cada execução). */
function criarAleatorio(semente = 20261202) {
  let a = semente >>> 0;
  const proximo = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    numero: proximo,
    entre: (min, max) => min + Math.floor(proximo() * (max - min + 1)),
    item: (lista) => lista[Math.floor(proximo() * lista.length)],
    chance: (p) => proximo() < p,
    ponderado: (pares) => {
      const total = pares.reduce((s, [, peso]) => s + peso, 0);
      let r = proximo() * total;
      for (const [valor, peso] of pares) {
        r -= peso;
        if (r <= 0) return valor;
      }
      return pares[pares.length - 1][0];
    },
  };
}

const TECNICOS = [
  { nome: 'Carlos Mendes', email: 'carlos.mendes', departamentos: ['Infraestrutura'] },
  { nome: 'Fernanda Lima', email: 'fernanda.lima', departamentos: ['Infraestrutura'] },
  { nome: 'Rafael Souza', email: 'rafael.souza', departamentos: ['Smart'] },
  { nome: 'Juliana Rocha', email: 'juliana.rocha', departamentos: ['Sistemas', 'Smart'] },
];

const USUARIOS = [
  { nome: 'Ana Paula Ribeiro', email: 'ana.ribeiro', setor: 'Comercial', ramal: '2101' },
  { nome: 'Bruno Carvalho', email: 'bruno.carvalho', setor: 'Comercial', ramal: '2102' },
  { nome: 'Camila Duarte', email: 'camila.duarte', setor: 'Sinistros', ramal: '2201' },
  { nome: 'Diego Martins', email: 'diego.martins', setor: 'Sinistros', ramal: '2202' },
  { nome: 'Elaine Moraes', email: 'elaine.moraes', setor: 'Financeiro', ramal: '2301' },
  { nome: 'Fábio Teixeira', email: 'fabio.teixeira', setor: 'Emissão', ramal: '2401' },
  { nome: 'Gabriela Nunes', email: 'gabriela.nunes', setor: 'Emissão', ramal: '2402' },
  { nome: 'Henrique Alves', email: 'henrique.alves', setor: 'Operações', ramal: '2501' },
  { nome: 'Isabela Freitas', email: 'isabela.freitas', setor: 'Recursos Humanos', ramal: '2601' },
  { nome: 'João Pedro Lopes', email: 'joao.lopes', setor: 'Diretoria', ramal: '2001' },
  { nome: 'Larissa Gomes', email: 'larissa.gomes', setor: 'Atendimento', ramal: '2701' },
  { nome: 'Marcos Vieira', email: 'marcos.vieira', setor: 'Jurídico', ramal: '2801' },
];

const CATEGORIAS_EXTRAS = [
  { departamento: 'Infraestrutura', nome: 'Computadores e periféricos', wti: true, prioridade: 'MEDIA', descricao: 'Computador lento, travando, sem ligar; mouse, teclado, monitor, headset.' },
  { departamento: 'Infraestrutura', nome: 'Rede, internet e VPN', wti: true, prioridade: 'IMPORTANTE', descricao: 'Sem internet, rede lenta, Wi-Fi, VPN e acesso remoto.' },
  { departamento: 'Infraestrutura', nome: 'E-mail e Outlook', wti: true, prioridade: 'MEDIA', descricao: 'Outlook não abre, caixa cheia, e-mails não chegam, assinatura, calendário.' },
  { departamento: 'Infraestrutura', nome: 'Impressoras e digitalização', wti: true, prioridade: 'BAIXA', descricao: 'Impressora não imprime, atolamento, toner, scanner.' },
  { departamento: 'Sistemas', nome: 'Acessos e permissões', wti: false, prioridade: 'MEDIA', descricao: 'Criação de usuário, troca de senha, acesso a pastas e sistemas.' },
  { departamento: 'Sistemas', nome: 'Sistema de cotação', wti: false, prioridade: 'IMPORTANTE', descricao: 'Erros, lentidão ou dúvidas no sistema de cotação e emissão.' },
  { departamento: 'Sistemas', nome: 'Relatórios e BI', wti: false, prioridade: 'BAIXA', descricao: 'Novos relatórios, ajustes em painéis e extrações de dados.' },
];

const TITULOS = {
  Dashboard: ['Computador reiniciando sozinho', 'Sem acesso à pasta compartilhada', 'Teams sem áudio nas reuniões', 'Instalação do leitor de PDF', 'Notebook sem carregar a bateria', 'Erro ao acessar o portal da seguradora'],
  'Chamados Smart': ['Erro ao emitir apólice no Smart', 'Smart lento na tela de propostas', 'Não consigo anexar documentos no Smart', 'Cotação travada no Smart', 'Usuário bloqueado no Smart', 'Relatório de comissões do Smart com divergência'],
  'Computadores e periféricos': ['Monitor piscando', 'Teclado com teclas falhando', 'Computador muito lento ao abrir o sistema', 'Headset sem microfone', 'Solicitação de segundo monitor'],
  'Rede, internet e VPN': ['Sem internet na estação', 'VPN desconectando a cada 5 minutos', 'Wi-Fi da sala de reunião instável', 'Lentidão para acessar a rede'],
  'E-mail e Outlook': ['Outlook não abre', 'Caixa de e-mail cheia', 'E-mails de cliente indo para o lixo eletrônico', 'Atualizar assinatura de e-mail', 'Calendário compartilhado não sincroniza'],
  'Impressoras e digitalização': ['Impressora do 2º andar não imprime', 'Scanner não envia para o e-mail', 'Troca de toner da impressora do Financeiro'],
  'Acessos e permissões': ['Liberar acesso ao sistema para novo colaborador', 'Senha expirada do sistema de sinistros', 'Acesso à pasta da Diretoria'],
  'Sistema de cotação': ['Erro ao calcular cotação de frota', 'Cotação não gera PDF', 'Campo CEP não preenche automaticamente'],
  'Relatórios e BI': ['Novo relatório de renovações do mês', 'Ajuste no painel de produção por corretor', 'Extração de sinistros por ramo'],
};

const RESPOSTAS_EQUIPE = [
  'Olá! Recebemos o seu chamado e já estamos verificando.',
  'Bom dia! Vou acessar remotamente a sua máquina em alguns minutos, pode deixá-la ligada?',
  'Estamos analisando junto ao fornecedor e retornamos em seguida.',
  'Identificamos a causa e estamos aplicando a correção.',
];
const RESPOSTAS_USUARIO = ['Obrigado! Fico no aguardo.', 'Pode acessar sim, estou na mesa.', 'O problema voltou a acontecer agora há pouco.', 'Segue o print do erro.'];
const NOTAS_INTERNAS = ['Abrir chamado com o fornecedor se não resolver hoje.', 'Mesmo problema da semana passada — verificar o driver.', 'Usuário já foi orientado sobre o procedimento.'];
const CONCLUSOES = ['Problema resolvido. Qualquer coisa é só reabrir o chamado.', 'Ajuste realizado e testado com o usuário.', 'Equipamento substituído e configurado.'];

async function obterCalendario(exec) {
  const mapa = Object.fromEntries((await exec.listar("SELECT Chave, Valor FROM dbo.Configuracao WHERE Chave LIKE 'EXPEDIENTE[_]%'")).map((l) => [l.Chave, l.Valor]));
  const feriados = (await exec.listar('SELECT CONVERT(CHAR(10), Data, 23) AS Data FROM dbo.Feriado')).map((f) => f.Data);
  return criarCalendario({
    inicio: mapa.EXPEDIENTE_INICIO || '08:00',
    fim: mapa.EXPEDIENTE_FIM || '18:00',
    dias: String(mapa.EXPEDIENTE_DIAS || '1,2,3,4,5').split(',').map(Number),
    feriados,
    timeZone: config.timeZone,
  });
}

export async function executarSeedDemo(exec, log = console.log) {
  if (await exec.obter("SELECT 1 AS x FROM dbo.Configuracao WHERE Chave = 'DEMO_GERADO'")) {
    log('Os dados de demonstração já foram gerados. Nada a fazer.');
    return;
  }
  const slas = await exec.listar('SELECT * FROM dbo.SlaPrioridade');
  if (!slas.length) throw new Error('Rode "npm run db:seed" antes dos dados de demonstração.');
  const slaPorPrioridade = Object.fromEntries(slas.map((s) => [s.Prioridade, s]));
  const aleatorio = criarAleatorio();
  const calendario = await obterCalendario(exec);

  /* Departamentos e categorias */
  await exec.executar(
    `IF NOT EXISTS (SELECT 1 FROM dbo.Departamento WHERE Nome = N'Sistemas')
       INSERT INTO dbo.Departamento (Nome, Descricao) VALUES (N'Sistemas', N'Sistemas internos, acessos e relatórios (atendimento interno, sem WTI).')`,
  );
  const departamentos = Object.fromEntries((await exec.listar('SELECT Id, Nome FROM dbo.Departamento')).map((d) => [d.Nome, d.Id]));
  for (const c of CATEGORIAS_EXTRAS) {
    await exec.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Categoria WHERE DepartamentoId = @dep AND Nome = @nome)
         INSERT INTO dbo.Categoria (DepartamentoId, Nome, Descricao, PrioridadePadrao, IntegrarWti) VALUES (@dep, @nome, @descricao, @prioridade, @wti)`,
      { dep: departamentos[c.departamento], nome: c.nome, descricao: c.descricao, prioridade: c.prioridade, wti: c.wti },
    );
  }
  const categorias = await exec.listar(
    'SELECT c.Id, c.Nome, c.DepartamentoId, c.IntegrarWti, c.TagAssuntoWti, c.PadraoEmailWti, d.Nome AS Departamento FROM dbo.Categoria c JOIN dbo.Departamento d ON d.Id = c.DepartamentoId WHERE c.Ativo = 1',
  );
  log(`Departamentos/categorias de demonstração: ${categorias.length} categorias ativas.`);

  /* Usuários */
  const senha = config.admin.senhaInicial || gerarSenhaTemporaria();
  const hash = await gerarHashSenha(senha);
  const idPorEmail = {};
  for (const t of TECNICOS) {
    const email = `${t.email}@${DOMINIO}`;
    await exec.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Usuario WHERE Email = @email)
         INSERT INTO dbo.Usuario (Nome, Email, SenhaHash, Perfil, Setor, OrigemCadastro) VALUES (@nome, @email, @hash, 'TECNICO', N'Tecnologia', 'SEED')`,
      { nome: t.nome, email, hash },
    );
    const { Id } = await exec.obter('SELECT Id FROM dbo.Usuario WHERE Email = @email', { email });
    idPorEmail[email] = Id;
    for (const dep of t.departamentos) {
      await exec.executar(
        'IF NOT EXISTS (SELECT 1 FROM dbo.UsuarioDepartamento WHERE UsuarioId = @u AND DepartamentoId = @d) INSERT INTO dbo.UsuarioDepartamento (UsuarioId, DepartamentoId) VALUES (@u, @d)',
        { u: Id, d: departamentos[dep] },
      );
    }
  }
  for (const u of USUARIOS) {
    const email = `${u.email}@${DOMINIO}`;
    await exec.executar(
      `IF NOT EXISTS (SELECT 1 FROM dbo.Usuario WHERE Email = @email)
         INSERT INTO dbo.Usuario (Nome, Email, SenhaHash, Perfil, Setor, Ramal, OrigemCadastro) VALUES (@nome, @email, @hash, 'USUARIO', @setor, @ramal, 'SEED')`,
      { nome: u.nome, email, hash, setor: u.setor, ramal: u.ramal },
    );
    idPorEmail[email] = (await exec.obter('SELECT Id FROM dbo.Usuario WHERE Email = @email', { email })).Id;
  }
  // O administrador passa a atender também o departamento Sistemas
  await exec.executar(
    `INSERT INTO dbo.UsuarioDepartamento (UsuarioId, DepartamentoId)
     SELECT u.Id, d.Id FROM dbo.Usuario u CROSS JOIN dbo.Departamento d
      WHERE u.Perfil = 'ADMIN' AND NOT EXISTS (SELECT 1 FROM dbo.UsuarioDepartamento x WHERE x.UsuarioId = u.Id AND x.DepartamentoId = d.Id)`,
  );
  const tecnicosPorDepartamento = {};
  for (const t of TECNICOS) {
    for (const dep of t.departamentos) {
      (tecnicosPorDepartamento[departamentos[dep]] ??= []).push({ id: idPorEmail[`${t.email}@${DOMINIO}`], nome: t.nome });
    }
  }
  log(`Usuários de demonstração: ${TECNICOS.length} técnicos e ${USUARIOS.length} usuários (@${DOMINIO}).`);

  /* Chamados */
  const agora = Date.now();
  const pesosCategoria = categorias.map((c) => [c, c.Nome === 'Dashboard' ? 9 : c.Nome === 'Chamados Smart' ? 8 : c.Departamento === 'Sistemas' ? 2.5 : 3.5]);
  let criados = 0;
  for (let n = 0; n < 160; n++) {
    const categoria = aleatorio.ponderado(pesosCategoria);
    const solicitante = aleatorio.item(USUARIOS);
    const solicitanteId = idPorEmail[`${solicitante.email}@${DOMINIO}`];
    const prioridade = aleatorio.ponderado([['URGENTE', 8], ['IMPORTANTE', 22], ['MEDIA', 50], ['BAIXA', 20]]);
    const sla = slaPorPrioridade[prioridade];

    // Data de abertura: horário comercial de um dia útil dos últimos 120 dias
    let criadoEm;
    for (let tentativa = 0; tentativa < 20; tentativa++) {
      const base = new Date(agora - aleatorio.entre(0, 119) * DIA);
      const local = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), aleatorio.entre(8, 17), aleatorio.entre(0, 59)));
      criadoEm = new Date(local.getTime() + 3 * 3600 * 1000); // horário de Brasília (UTC-3) -> UTC
      if (calendario.ehDiaUtil(criadoEm) && criadoEm.getTime() < agora - 10 * 60 * 1000) break;
    }
    const prazo1 = calendario.somarHorasUteis(criadoEm, Number(sla.PrimeiraRespostaHoras));
    const prazo2 = calendario.somarHorasUteis(criadoEm, Number(sla.ResolucaoHoras));
    const ehWti = Boolean(categoria.IntegrarWti);
    const porEmail = ehWti && (categoria.Nome === 'Dashboard' || categoria.Nome === 'Chamados Smart') && aleatorio.chance(0.55);
    const titulo = aleatorio.item(TITULOS[categoria.Nome] ?? TITULOS.Dashboard);
    const tag = categoria.TagAssuntoWti;

    // Linha do tempo (minutos úteis a partir da abertura)
    const minutos1 = Math.max(5, Math.round(Number(sla.PrimeiraRespostaHoras) * 60 * aleatorio.numero() * (aleatorio.chance(0.82) ? 0.9 : 1.8)));
    const minutos2 = Math.max(minutos1 + 15, Math.round(Number(sla.ResolucaoHoras) * 60 * (0.15 + aleatorio.numero() * (aleatorio.chance(0.78) ? 0.8 : 1.6))));
    const primeiraRespostaEm = calendario.somarMinutosUteis(criadoEm, minutos1);
    const concluidoEm = calendario.somarMinutosUteis(criadoEm, minutos2);
    const idadeDias = (agora - criadoEm.getTime()) / DIA;
    const forcarAberto = idadeDias <= 15 && aleatorio.chance(0.6);
    const semResposta = forcarAberto && aleatorio.chance(0.25);
    const respondeu = !semResposta && primeiraRespostaEm.getTime() < agora;
    const concluiu = !forcarAberto && concluidoEm.getTime() < agora;
    const cancelar = aleatorio.chance(0.04);
    const aguardando = !concluiu && respondeu && aleatorio.chance(0.25);
    const status = cancelar && respondeu ? 'CANCELADO' : concluiu ? 'CONCLUIDO' : respondeu ? (aguardando ? 'AGUARDANDO' : 'EM_ANDAMENTO') : 'NOVO';
    const tecnicos = tecnicosPorDepartamento[categoria.DepartamentoId] ?? [];
    const responsavel = status === 'NOVO' || !tecnicos.length ? null : aleatorio.item(tecnicos);
    const fimEm = status === 'CANCELADO' ? primeiraRespostaEm : status === 'CONCLUIDO' ? concluidoEm : null;
    const reaberto = status === 'CONCLUIDO' && aleatorio.chance(0.05);

    const { Id: id } = await exec.obter(
      `INSERT INTO dbo.Chamado (Titulo, Descricao, DepartamentoId, CategoriaId, Prioridade, Status, SolicitanteId, SetorSolicitante, ResponsavelId, Origem,
          DataOcorrencia, RamalContato, PrazoPrimeiraResposta, PrazoResolucao, PrimeiraRespostaEm, IniciadoEm, ConcluidoEm, ConcluidoPorId, CanceladoEm,
          MinutosUteisPrimeiraResposta, MinutosUteisResolucao, MinutosUteisExecucao, WtiEnvioStatus, WtiEnviadoEm, WtiAssuntoEnviado, WtiNumeroChamado,
          EmailAssuntoOriginal, CriadoEm, AtualizadoEm)
       OUTPUT inserted.Id
       VALUES (@titulo, @descricao, @dep, @cat, @prioridade, @status, @sol, @setor, @resp, @origem,
          @ocorrencia, @ramal, @prazo1, @prazo2, @pr, @ini, @conc, @concPor, @canc,
          @m1, @m2, @m3, @wti, @wtiEm, @wtiAssunto, @wtiNumero, @assuntoEmail, @criado, @atualizado)`,
      {
        titulo,
        descricao: `${titulo}.\n\nDescrição de demonstração gerada automaticamente para testes do painel e das exportações.`,
        dep: categoria.DepartamentoId,
        cat: categoria.Id,
        prioridade,
        status,
        sol: solicitanteId,
        setor: solicitante.setor,
        resp: responsavel?.id ?? null,
        origem: porEmail ? 'EMAIL' : 'PORTAL',
        ocorrencia: new Date(criadoEm.getTime() - aleatorio.entre(5, 240) * 60 * 1000),
        ramal: solicitante.ramal,
        prazo1,
        prazo2,
        pr: respondeu && status !== 'NOVO' ? primeiraRespostaEm : null,
        ini: respondeu && status !== 'NOVO' && status !== 'CANCELADO' ? primeiraRespostaEm : null,
        conc: status === 'CONCLUIDO' ? concluidoEm : null,
        concPor: status === 'CONCLUIDO' ? responsavel?.id ?? null : null,
        canc: status === 'CANCELADO' ? primeiraRespostaEm : null,
        m1: respondeu && status !== 'NOVO' ? calendario.minutosUteisEntre(criadoEm, primeiraRespostaEm) : null,
        m2: status === 'CONCLUIDO' ? calendario.minutosUteisEntre(criadoEm, concluidoEm) : null,
        m3: status === 'CONCLUIDO' ? calendario.minutosUteisEntre(primeiraRespostaEm, concluidoEm) : null,
        wti: porEmail ? 'RECEBIDO_EMAIL' : ehWti ? 'SIMULADO' : 'NAO_APLICA',
        wtiEm: ehWti && !porEmail ? criadoEm : null,
        wtiAssunto: ehWti && !porEmail ? `${tag ? `${tag} ` : ''}${titulo}` : null,
        wtiNumero: ehWti && aleatorio.chance(0.6) ? `WTI-${aleatorio.entre(40000, 49999)}` : null,
        assuntoEmail: porEmail ? `${tag ? `${tag} ` : ''}${titulo}` : null,
        criado: criadoEm,
        atualizado: fimEm ?? (respondeu ? primeiraRespostaEm : criadoEm),
      },
    );

    const historico = async (tipo, descricao, quando, { usuarioId = null, anterior = null, novo = null, interno = false } = {}) =>
      exec.executar(
        `INSERT INTO dbo.ChamadoHistorico (ChamadoId, UsuarioId, Tipo, Descricao, ValorAnterior, ValorNovo, Interno, CriadoEm)
         VALUES (@id, @u, @tipo, @descricao, @anterior, @novo, @interno, @quando)`,
        { id, u: usuarioId, tipo, descricao, anterior, novo, interno, quando },
      );
    const comentario = async (autorId, texto, quando, { interno = false, origem = 'PORTAL' } = {}) =>
      exec.executar(
        'INSERT INTO dbo.ChamadoComentario (ChamadoId, AutorId, Texto, Interno, Origem, CriadoEm) VALUES (@id, @autor, @texto, @interno, @origem, @quando)',
        { id, autor: autorId, texto, interno, origem, quando },
      );
    const mais = (data, minutos) => new Date(data.getTime() + minutos * 60 * 1000);

    await historico(
      'CRIADO',
      porEmail
        ? `Chamado aberto por e-mail enviado para ${config.wti.email}${tag ? ` com ${tag} no assunto` : ' (sem tag)'} — categoria "${categoria.Nome}".`
        : 'Chamado aberto pelo portal.',
      criadoEm,
      { usuarioId: solicitanteId, novo: 'NOVO' },
    );
    if (ehWti && !porEmail) await historico('WTI_ENVIADO', `E-mail enviado à WTI (${config.wti.email}) — modo simulado.`, mais(criadoEm, 1), { interno: true });
    if (status === 'NOVO') {
      criados++;
      continue;
    }
    const tecnicoId = responsavel?.id ?? null;
    await historico('RESPONSAVEL_ALTERADO', `${responsavel?.nome ?? 'Equipe'} assumiu o chamado`, primeiraRespostaEm, { usuarioId: tecnicoId, novo: responsavel?.nome ?? null });
    if (status === 'CANCELADO') {
      await historico('STATUS_ALTERADO', 'Status alterado: Novo → Cancelado', primeiraRespostaEm, { usuarioId: tecnicoId, anterior: 'NOVO', novo: 'CANCELADO' });
      if (tecnicoId) await comentario(tecnicoId, 'Chamado cancelado: solicitação duplicada.', primeiraRespostaEm);
      criados++;
      continue;
    }
    await historico('STATUS_ALTERADO', 'Status alterado: Novo → Em andamento', primeiraRespostaEm, { usuarioId: tecnicoId, anterior: 'NOVO', novo: 'EM_ANDAMENTO' });
    if (tecnicoId) await comentario(tecnicoId, aleatorio.item(RESPOSTAS_EQUIPE), mais(primeiraRespostaEm, 1));
    if (aleatorio.chance(0.5)) await comentario(solicitanteId, aleatorio.item(RESPOSTAS_USUARIO), mais(primeiraRespostaEm, aleatorio.entre(5, 90)), { origem: porEmail ? 'EMAIL' : 'PORTAL' });
    if (tecnicoId && aleatorio.chance(0.3)) await comentario(tecnicoId, aleatorio.item(NOTAS_INTERNAS), mais(primeiraRespostaEm, 2), { interno: true });
    if (status === 'AGUARDANDO') {
      await historico('STATUS_ALTERADO', 'Status alterado: Em andamento → Aguardando', mais(primeiraRespostaEm, 30), { usuarioId: tecnicoId, anterior: 'EM_ANDAMENTO', novo: 'AGUARDANDO' });
    }
    if (status === 'CONCLUIDO') {
      if (reaberto) {
        const primeiraConclusao = calendario.somarMinutosUteis(criadoEm, Math.round((minutos1 + minutos2) / 2));
        await historico('STATUS_ALTERADO', 'Status alterado: Em andamento → Concluído', primeiraConclusao, { usuarioId: tecnicoId, anterior: 'EM_ANDAMENTO', novo: 'CONCLUIDO' });
        await historico('STATUS_ALTERADO', 'Chamado reaberto: Concluído → Em andamento', mais(primeiraConclusao, 60), { usuarioId: tecnicoId, anterior: 'CONCLUIDO', novo: 'EM_ANDAMENTO' });
      }
      await historico('STATUS_ALTERADO', 'Status alterado: Em andamento → Concluído', concluidoEm, { usuarioId: tecnicoId, anterior: 'EM_ANDAMENTO', novo: 'CONCLUIDO' });
      if (tecnicoId) await comentario(tecnicoId, aleatorio.item(CONCLUSOES), concluidoEm);
    }
    criados++;
  }

  await exec.executar(
    "INSERT INTO dbo.Configuracao (Chave, Valor, Descricao) VALUES ('DEMO_GERADO', @quando, N'Dados de demonstração gerados (não usar em produção).')",
    { quando: new Date().toISOString() },
  );
  log(`Chamados de demonstração: ${criados}.`);
  console.log('\n  ==============================================================');
  console.log(`  Usuários de demonstração: <nome>@${DOMINIO}`);
  console.log(`    técnicos: ${TECNICOS.map((t) => t.email).join(', ')}`);
  console.log(`    usuários: ${USUARIOS.slice(0, 3).map((u) => u.email).join(', ')} ...`);
  console.log(`  Senha de todos: ${config.admin.senhaInicial ? 'a mesma de ADMIN_INITIAL_PASSWORD (.env)' : senha}`);
  console.log('  ==============================================================');
}
