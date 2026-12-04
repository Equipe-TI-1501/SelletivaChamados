/**
 * PDF de um chamado (botão "Exportar PDF" no detalhe do chamado).
 * Respeita a visibilidade de quem exporta: o usuário comum não vê notas internas nem histórico interno
 * (o detalhe recebido já vem filtrado por obterDetalhe()).
 */
import {
  formatarDataHora,
  formatarDuracao,
  formatarTamanho,
  ORIGENS,
  PRIORIDADES,
  SITUACAO_SLA,
  STATUS,
  WTI_STATUS,
} from '../../lib/formatos.js';
import { caixaDeTexto, CORES, criarDocumento, gradeDeCampos, tabela, tituloSecao } from '../../lib/pdf.js';

const corSla = (situacao) => (situacao === 'VIOLADO' ? CORES.vermelho : situacao === 'EM_RISCO' ? CORES.ambar : situacao === 'CUMPRIDO' ? CORES.verde : CORES.texto);

export async function gerarPdfChamado(detalhe, usuario) {
  const { chamado: c, comentarios, historico, anexos } = detalhe;
  const equipe = detalhe.permissoes?.atender;
  const { doc, concluir } = criarDocumento({
    titulo: `Chamado #${c.id}`,
    subtitulo: `${STATUS[c.status]} · ${c.departamentoNome} › ${c.categoriaNome}`,
    geradoPor: usuario.nome,
  });

  doc.fillColor(CORES.texto).font('Helvetica-Bold').fontSize(15).text(c.titulo, { width: doc.page.width - 72 });
  doc.moveDown(0.6);

  tituloSecao(doc, 'Dados do chamado');
  const campos = [
    { rotulo: 'Status', valor: STATUS[c.status] },
    { rotulo: 'Prioridade', valor: PRIORIDADES[c.prioridade] },
    { rotulo: 'Departamento', valor: c.departamentoNome },
    { rotulo: 'Categoria', valor: c.categoriaNome },
    { rotulo: 'Solicitante', valor: `${c.solicitanteNome} <${c.solicitanteEmail}>` },
    { rotulo: 'Setor do solicitante', valor: c.setorSolicitante },
    { rotulo: 'Ramal / telefone', valor: c.ramalContato },
    { rotulo: 'Aberto por', valor: ORIGENS[c.origem] },
    { rotulo: 'Responsável', valor: c.responsavelNome || 'Não atribuído' },
    { rotulo: 'Data e hora da ocorrência', valor: formatarDataHora(c.dataOcorrencia) },
    { rotulo: 'Aberto em', valor: formatarDataHora(c.criadoEm) },
    { rotulo: 'Última atualização', valor: formatarDataHora(c.atualizadoEm) },
  ];
  if (c.concluidoEm) campos.push({ rotulo: 'Concluído em', valor: `${formatarDataHora(c.concluidoEm)}${c.concluidoPorNome ? ` por ${c.concluidoPorNome}` : ''}` });
  if (c.canceladoEm) campos.push({ rotulo: 'Cancelado em', valor: formatarDataHora(c.canceladoEm) });
  gradeDeCampos(doc, campos, { colunas: 3 });

  tituloSecao(doc, 'SLA (horas úteis)');
  gradeDeCampos(
    doc,
    [
      { rotulo: 'Prazo da 1ª resposta', valor: formatarDataHora(c.prazoPrimeiraResposta) },
      { rotulo: '1ª resposta em', valor: c.primeiraRespostaEm ? formatarDataHora(c.primeiraRespostaEm) : 'Aguardando' },
      { rotulo: 'SLA 1ª resposta', valor: SITUACAO_SLA[c.sla?.primeiraResposta], cor: corSla(c.sla?.primeiraResposta) },
      { rotulo: 'Prazo de solução', valor: formatarDataHora(c.prazoResolucao) },
      { rotulo: 'Tempo útil de solução', valor: c.minutosUteisResolucao !== null && c.minutosUteisResolucao !== undefined ? formatarDuracao(c.minutosUteisResolucao) : '—' },
      { rotulo: 'SLA de solução', valor: SITUACAO_SLA[c.sla?.resolucao], cor: corSla(c.sla?.resolucao) },
    ],
    { colunas: 3 },
  );

  if (c.categoriaIntegraWti || c.origem === 'EMAIL') {
    tituloSecao(doc, 'Integração WTI (chamados@wticorp.com.br)');
    gradeDeCampos(
      doc,
      [
        { rotulo: 'Situação', valor: WTI_STATUS[c.wti?.status] ?? c.wti?.status },
        { rotulo: 'Nº do chamado na WTI', valor: c.wti?.numero || 'Não informado' },
        { rotulo: c.origem === 'EMAIL' ? 'Assunto do e-mail' : 'Assunto enviado', valor: c.origem === 'EMAIL' ? c.emailAssuntoOriginal : c.wti?.assunto },
      ],
      { colunas: 3 },
    );
  }

  tituloSecao(doc, 'Descrição');
  caixaDeTexto(doc, c.descricao);

  tituloSecao(doc, `Conversa (${comentarios.length})`);
  if (!comentarios.length) {
    doc.fillColor(CORES.suave).font('Helvetica-Oblique').fontSize(9).text('Nenhuma mensagem registrada.');
    doc.moveDown(0.5);
  }
  for (const m of comentarios) {
    const tipo = m.interno ? 'NOTA INTERNA · ' : '';
    caixaDeTexto(doc, m.texto, {
      titulo: `${tipo}${m.autor.nome} · ${formatarDataHora(m.criadoEm)}${m.origem === 'EMAIL' ? ' · por e-mail' : ''}`,
      destaque: m.interno ? CORES.ambar : m.autor.perfil === 'USUARIO' ? CORES.cinza : CORES.vermelho,
      fundo: m.interno ? '#FFF8EC' : CORES.fundo,
    });
  }

  tituloSecao(doc, `Anexos (${anexos.length})`);
  tabela(
    doc,
    [
      { titulo: 'Arquivo', largura: 5, valor: (a) => a.nome },
      { titulo: 'Tamanho', largura: 1.3, alinhamento: 'right', valor: (a) => formatarTamanho(a.tamanho) },
      { titulo: 'Enviado por', largura: 2.6, valor: (a) => a.enviadoPor ?? '' },
      { titulo: 'Data', largura: 2, valor: (a) => formatarDataHora(a.criadoEm) },
    ],
    anexos,
    { vazio: 'Nenhum anexo.' },
  );

  tituloSecao(doc, equipe ? 'Histórico completo' : 'Histórico');
  tabela(
    doc,
    [
      { titulo: 'Data', largura: 2, valor: (h) => formatarDataHora(h.criadoEm) },
      { titulo: 'Usuário', largura: 2.4, valor: (h) => h.usuarioNome },
      { titulo: 'Evento', largura: 7, valor: (h) => `${h.interno ? '[interno] ' : ''}${h.descricao}` },
    ],
    historico,
  );

  return concluir();
}
