/**
 * Teste de fumaça da API (ponta a ponta) — percorre os fluxos principais contra um servidor em execução.
 * Cria dados (chamados, comentários): use APENAS em desenvolvimento/homologação.
 *
 *   node tests/fumaca.mjs --url=http://localhost:3333 --email=admin@selletiva.local --senha=... [--nova-senha=...]
 *
 * Também valida o fluxo OBRIGATÓRIO da WTI via "Simular e-mail":
 *   sem tag -> categoria padrão (Dashboard) | [SMART] -> Chamados Smart | [smart] minúsculo -> padrão
 */
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
const BASE = (args.url || 'http://localhost:3333').replace(/\/$/, '');
let cookie = '';
let falhas = 0;
let total = 0;

function verificar(condicao, descricao, detalhe = '') {
  total++;
  if (condicao) console.log(`  ok   ${descricao}`);
  else {
    falhas++;
    console.log(`  FALHA ${descricao} ${detalhe}`);
  }
}

async function api(metodo, caminho, { corpo, formulario, ajax = true, bruto = false } = {}) {
  const cabecalhos = { ...(ajax ? { 'X-Requested-With': 'XMLHttpRequest' } : {}), ...(cookie ? { Cookie: cookie } : {}) };
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  const r = await fetch(`${BASE}/api${caminho}`, { method: metodo, headers: cabecalhos, body: formulario ?? (corpo !== undefined ? JSON.stringify(corpo) : undefined) });
  const definido = r.headers.getSetCookie?.() ?? [];
  for (const c of definido) {
    if (c.startsWith('sel_sessao=')) cookie = c.split(';')[0];
  }
  if (bruto) return { status: r.status, tipo: r.headers.get('content-type'), buffer: Buffer.from(await r.arrayBuffer()), disposicao: r.headers.get('content-disposition') };
  const texto = await r.text();
  let dados = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = texto;
  }
  return { status: r.status, dados };
}

async function principal() {
  console.log(`\nTeste de fumaça — ${BASE}\n`);
  const saude = await api('GET', '/saude');
  verificar(saude.status === 200 && saude.dados.banco === 'ok', 'saúde da API e do banco', JSON.stringify(saude.dados));

  const semCabecalho = await api('POST', '/auth/login', { corpo: { email: args.email, senha: args.senha }, ajax: false });
  verificar(semCabecalho.status === 403, 'bloqueio CSRF sem X-Requested-With');

  const senhaErrada = await api('POST', '/auth/login', { corpo: { email: args.email, senha: 'senha-errada-123' } });
  verificar(senhaErrada.status === 401, 'login com senha errada é recusado');

  let login = await api('POST', '/auth/login', { corpo: { email: args.email, senha: args.senha } });
  verificar(login.status === 200 && cookie, 'login do administrador', JSON.stringify(login.dados));
  let senhaAtual = args.senha;
  if (login.dados?.usuario?.deveTrocarSenha) {
    const bloqueado = await api('GET', '/chamados');
    verificar(bloqueado.status === 403 && bloqueado.dados.codigo === 'TROCA_SENHA_OBRIGATORIA', 'troca de senha obrigatória bloqueia a API');
    const nova = args['nova-senha'] || `${args.senha}X9`;
    const troca = await api('POST', '/auth/trocar-senha', { corpo: { senhaAtual, novaSenha: nova } });
    verificar(troca.status === 200, 'troca de senha no primeiro acesso', JSON.stringify(troca.dados));
    senhaAtual = nova;
    console.log(`       (nova senha do administrador: ${nova})`);
  }
  const eu = await api('GET', '/auth/me');
  verificar(eu.status === 200 && eu.dados.usuario.perfil === 'ADMIN', 'sessão do administrador');

  /* Cadastros e roteamento WTI */
  const departamentos = (await api('GET', '/cadastros/departamentos')).dados;
  const categorias = (await api('GET', '/cadastros/categorias')).dados;
  const prioridades = (await api('GET', '/cadastros/prioridades')).dados;
  verificar(departamentos.length >= 2 && categorias.length >= 2 && prioridades.length === 4, 'departamentos, categorias e prioridades');
  const roteamento = (await api('GET', '/cadastros/roteamento-email')).dados;
  verificar(roteamento.categoriaPadrao?.nome === 'Dashboard', 'categoria padrão dos e-mails da WTI = Dashboard', JSON.stringify(roteamento.categoriaPadrao));
  verificar(roteamento.regrasPorTag.some((r) => r.tag === '[SMART]' && r.categoria.nome === 'Chamados Smart'), 'tag [SMART] -> Chamados Smart');
  const smart = categorias.find((c) => c.nome === 'Chamados Smart');

  /* Abertura pelo portal (com anexo) em categoria integrada à WTI */
  const campos = {
    titulo: 'Teste de fumaça — erro ao emitir apólice',
    descricao: 'Ao clicar em emitir, o sistema mostra uma mensagem de erro genérica.',
    departamentoId: smart.departamentoId,
    categoriaId: smart.id,
    prioridade: 'IMPORTANTE',
    dataOcorrencia: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    setorSolicitante: 'Emissão',
    ramalContato: '2401',
  };
  const invalido = new FormData();
  invalido.set('titulo', 'abc');
  const recusado = await api('POST', '/chamados', { formulario: invalido });
  verificar(recusado.status === 400 && recusado.dados.campos?.titulo && recusado.dados.campos?.categoriaId, 'campos obrigatórios validados no servidor');

  const formulario = new FormData();
  for (const [k, v] of Object.entries(campos)) formulario.set(k, String(v));
  formulario.append('anexos', new Blob(['conteúdo do print'], { type: 'text/plain' }), 'erro-relatório.txt');
  const aberto = await api('POST', '/chamados', { formulario });
  verificar(aberto.status === 201 && aberto.dados.id, 'abertura de chamado pelo portal com anexo', JSON.stringify(aberto.dados).slice(0, 300));
  const id = aberto.dados.id;
  verificar(['SIMULADO', 'ENVIADO'].includes(aberto.dados.wti?.status), 'chamado enviado à WTI antes de responder (modo simulado)', aberto.dados.wti?.status);
  verificar(aberto.dados.wti?.assunto?.startsWith('[SMART] '), 'assunto enviado à WTI com [SMART]', aberto.dados.wti?.assunto);

  let detalhe = (await api('GET', `/chamados/${id}`)).dados;
  verificar(detalhe.anexos.length === 1 && detalhe.anexos[0].nome === 'erro-relatório.txt', 'anexo gravado com nome acentuado');
  const download = await api('GET', `/chamados/${id}/anexos/${detalhe.anexos[0].id}`, { bruto: true });
  verificar(download.status === 200 && download.buffer.toString() === 'conteúdo do print' && /attachment/.test(download.disposicao), 'download do anexo');

  /* Atendimento */
  const status = await api('POST', `/chamados/${id}/status`, { corpo: { status: 'EM_ANDAMENTO', comentario: 'Já estamos verificando.' } });
  verificar(status.status === 200 && status.dados.chamado.status === 'EM_ANDAMENTO' && status.dados.chamado.responsavelId, 'em andamento (assume o chamado e registra 1ª resposta)');
  const nota = new FormData();
  nota.set('texto', 'Nota interna: verificar com o fornecedor.');
  nota.set('interno', 'true');
  const comNota = await api('POST', `/chamados/${id}/comentarios`, { formulario: nota });
  verificar(comNota.status === 201 && comNota.dados.comentarios.some((c) => c.interno), 'nota interna da equipe');
  const edicao = await api('PATCH', `/chamados/${id}`, { corpo: { prioridade: 'URGENTE', wtiNumeroChamado: 'WTI-12345' } });
  verificar(edicao.status === 200 && edicao.dados.chamado.prioridade === 'URGENTE' && edicao.dados.chamado.wti.numero === 'WTI-12345', 'alteração de prioridade (SLA recalculado) e nº da WTI');
  const conclusao = await api('POST', `/chamados/${id}/status`, { corpo: { status: 'CONCLUIDO', comentario: 'Resolvido.' } });
  verificar(conclusao.status === 200 && conclusao.dados.chamado.status === 'CONCLUIDO' && conclusao.dados.chamado.minutosUteisResolucao !== null, 'conclusão com tempo útil calculado');
  detalhe = conclusao.dados;
  verificar(detalhe.historico.length >= 5, 'histórico completo para a equipe', String(detalhe.historico.length));

  const pdf = await api('GET', `/chamados/${id}/pdf`, { bruto: true });
  verificar(pdf.status === 200 && pdf.buffer.subarray(0, 5).toString() === '%PDF-', 'PDF do chamado');

  /* Fluxo obrigatório por e-mail (simulação) */
  const semTag = await api('POST', '/integracoes/simular-email', { corpo: { remetenteEmail: 'teste.fumaca@selletivaseguros.com.br', remetenteNome: 'Teste Fumaça', assunto: 'Impressora sem toner', corpo: 'A impressora do 2º andar está sem toner.' } });
  verificar(semTag.dados?.acao === 'CHAMADO_CRIADO' && semTag.dados.categoria === 'Dashboard' && !semTag.dados.tag, 'e-mail sem tag -> Dashboard', JSON.stringify(semTag.dados));
  const comTag = await api('POST', '/integracoes/simular-email', { corpo: { remetenteEmail: 'teste.fumaca@selletivaseguros.com.br', assunto: '[SMART] Proposta não grava', corpo: 'Erro ao gravar a proposta.' } });
  verificar(comTag.dados?.categoria === 'Chamados Smart' && comTag.dados.tag === '[SMART]', 'e-mail com [SMART] -> Chamados Smart', JSON.stringify(comTag.dados));
  const minusculo = await api('POST', '/integracoes/simular-email', { corpo: { remetenteEmail: 'teste.fumaca@selletivaseguros.com.br', assunto: '[smart] em minúsculas', corpo: 'Tag em minúsculas não vale.' } });
  verificar(minusculo.dados?.categoria === 'Dashboard', '[smart] minúsculo NÃO casa (vai para o padrão)', JSON.stringify(minusculo.dados));
  const foraDoFluxo = await api('POST', '/integracoes/simular-email', { corpo: { remetenteEmail: 'teste.fumaca@selletivaseguros.com.br', assunto: 'Outro assunto', para: 'outra.caixa@selletivaseguros.com.br' } });
  verificar(foraDoFluxo.dados?.acao === 'FORA_DO_ESCOPO', 'e-mail que não foi para a WTI é ignorado');
  const resposta = await api('POST', '/integracoes/simular-email', { corpo: { remetenteEmail: 'teste.fumaca@selletivaseguros.com.br', assunto: `RE: [Chamado #${semTag.dados.chamadoId}] Recebemos o seu chamado`, corpo: 'Obrigado!\n\nDe: Central\nEnviada em: ontem' } });
  verificar(resposta.dados?.acao === 'COMENTARIO_ADICIONADO' && resposta.dados.chamadoId === semTag.dados.chamadoId, 'resposta por e-mail vira comentário no chamado');

  const integracoes = await api('GET', '/integracoes/status');
  verificar(integracoes.status === 200 && integracoes.dados.wti.modo === 'simulado', 'status das integrações');
  const emails = await api('GET', '/integracoes/emails');
  verificar(emails.status === 200 && emails.dados.length >= 5, 'e-mails processados registrados');

  /* Painel e exportações */
  const painel = await api('GET', '/relatorios/painel?de=2020-01-01');
  verificar(painel.status === 200 && painel.dados.resumo.total > 0 && painel.dados.porDepartamento.length > 0 && painel.dados.serie.length > 0, 'painel de indicadores', JSON.stringify(painel.dados?.resumo ?? painel.dados).slice(0, 300));
  const csv = await api('GET', '/relatorios/exportar?formato=csv', { bruto: true });
  verificar(csv.status === 200 && csv.buffer.toString('utf8').startsWith('﻿Nº;Título'), 'exportação CSV (Excel pt-BR)');
  const csvBi = await api('GET', '/relatorios/exportar?formato=csv&separador=intl&conteudo=historico', { bruto: true });
  verificar(csvBi.status === 200 && csvBi.buffer.toString('utf8').startsWith('﻿Numero,StatusAnterior'), 'exportação CSV para Power BI (histórico de status)');
  const xlsx = await api('GET', '/relatorios/exportar?formato=xlsx&status=ABERTOS', { bruto: true });
  verificar(xlsx.status === 200 && xlsx.buffer.subarray(0, 2).toString() === 'PK', 'exportação Excel (.xlsx)');
  const relatorio = await api('GET', '/relatorios/exportar?formato=pdf&de=2020-01-01', { bruto: true });
  verificar(relatorio.status === 200 && relatorio.buffer.subarray(0, 5).toString() === '%PDF-', 'relatório gerencial em PDF');

  /* Usuário comum: só enxerga os próprios chamados */
  const notificacoesAdmin = await api('GET', '/notificacoes');
  verificar(notificacoesAdmin.status === 200, 'sino de notificações');
  await api('POST', '/auth/logout');
  cookie = '';
  const deslogado = await api('GET', '/chamados');
  verificar(deslogado.status === 401, 'logout encerra a sessão');

  if (args['email-usuario']) {
    const loginUsuario = await api('POST', '/auth/login', { corpo: { email: args['email-usuario'], senha: args['senha-usuario'] || args.senha } });
    verificar(loginUsuario.status === 200, 'login de usuário comum');
    const meus = await api('GET', '/chamados?tamanho=100');
    verificar(meus.status === 200 && meus.dados.itens.every((c) => c.solicitanteEmail === args['email-usuario']), 'usuário vê apenas os próprios chamados');
    const outro = await api('GET', `/chamados/${id}`);
    verificar(outro.status === 404, 'usuário não acessa chamado de outra pessoa');
    const painelUsuario = await api('GET', '/relatorios/painel');
    verificar(painelUsuario.status === 403, 'painel restrito à equipe');
    const meusDetalhes = meus.dados.itens[0] ? (await api('GET', `/chamados/${meus.dados.itens[0].id}`)).dados : null;
    verificar(!meusDetalhes || meusDetalhes.comentarios.every((c) => !c.interno), 'usuário não vê notas internas');
    const notificacoes = await api('GET', '/notificacoes');
    verificar(notificacoes.status === 200, 'notificações do usuário');
  }

  console.log(`\n${total - falhas}/${total} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ''}\n`);
  process.exitCode = falhas ? 1 : 0;
}

principal().catch((erro) => {
  console.error('Erro no teste de fumaça:', erro);
  process.exitCode = 1;
});
