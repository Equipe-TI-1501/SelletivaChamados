/**
 * Envio de chamados abertos no PORTAL para a WTI (chamados@wticorp.com.br), "da mesma forma"
 * que o usuário faria pelo Outlook:
 *   - mesmo destinatário (WTI_EMAIL)
 *   - mesmo assunto, com a tag da categoria (ex.: "[SMART] ...") quando houver
 *   - remetente = o próprio solicitante (WTI_SENDER_MODE=solicitante), para a WTI registrar quem pediu
 *     e responder diretamente para ele. Se o envio "como solicitante" não for permitido, usa a caixa de
 *     serviço com Reply-To do solicitante.
 *
 * WTI_MODE=simulado (padrão em DEV/HML) NÃO envia nada: grava o .eml em backend/tmp/emails.
 * Cabeçalhos x-selletiva-* permitem à regra do Exchange e à leitura da caixa ignorar este "eco".
 */
import fs from 'node:fs';
import { db } from '../db/pool.js';
import { config } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { montarAssuntoWti } from '../lib/roteamento-email.js';
import { caminhoAnexo } from '../middlewares/anexos.js';
import { emailParaWti } from '../modulos/notificacoes/modelos-email.js';
import { atualizarCampos, registrarHistorico } from '../modulos/chamados/chamados.servico.js';
import { notificar } from '../modulos/notificacoes/notificacoes.servico.js';
import { enviarEmail } from './email.js';
import { enviarEmailGraph } from './graph.js';
import { ErroDefinitivo, registrarManipulador } from './fila.js';

export const CABECALHO_ORIGEM = 'x-selletiva-origem';
export const VALOR_ORIGEM = 'CentralChamados'; // palavra única: a exceção da regra do Exchange compara palavras inteiras
export const CABECALHO_CHAMADO = 'x-selletiva-chamado';

async function carregarDados(chamadoId) {
  return (await db()).obter(
    `SELECT c.Id AS id, c.Titulo AS titulo, c.Descricao AS descricao, c.Prioridade AS prioridade, c.DataOcorrencia AS dataOcorrencia,
            c.RamalContato AS ramalContato, c.SetorSolicitante AS setorSolicitante, c.WtiEnvioStatus AS wtiStatus, c.Origem AS origem,
            cat.Nome AS categoriaNome, cat.TagAssuntoWti AS tag, d.Nome AS departamentoNome,
            u.Nome AS solicitanteNome, u.Email AS solicitanteEmail
       FROM dbo.Chamado c
       JOIN dbo.Categoria cat ON cat.Id = c.CategoriaId
       JOIN dbo.Departamento d ON d.Id = c.DepartamentoId
       JOIN dbo.Usuario u ON u.Id = c.SolicitanteId
      WHERE c.Id = @id`,
    { id: chamadoId },
  );
}

/** Anexos até o limite seguro do sendMail; os demais são citados no corpo do e-mail. */
async function carregarAnexos(chamadoId) {
  const linhas = await (await db()).listar(
    'SELECT NomeOriginal, NomeArmazenado, TipoMime, TamanhoBytes FROM dbo.ChamadoAnexo WHERE ChamadoId = @id AND ComentarioId IS NULL ORDER BY Id',
    { id: chamadoId },
  );
  const limite = config.wti.limiteAnexosMb * 1024 * 1024;
  let total = 0;
  const anexos = [];
  const omitidos = [];
  for (const a of linhas) {
    const tamanho = Number(a.TamanhoBytes);
    if (total + tamanho > limite) {
      omitidos.push(a.NomeOriginal);
      continue;
    }
    try {
      anexos.push({ nome: a.NomeOriginal, tipo: a.TipoMime, conteudo: await fs.promises.readFile(caminhoAnexo(a.NomeArmazenado)) });
      total += tamanho;
    } catch {
      omitidos.push(a.NomeOriginal);
    }
  }
  return { anexos, omitidos };
}

export async function enviarChamadoParaWti(chamadoId) {
  const c = await carregarDados(chamadoId);
  if (!c) throw new ErroDefinitivo(`Chamado ${chamadoId} não encontrado.`);
  if (['ENVIADO', 'SIMULADO'].includes(c.wtiStatus)) return { jaEnviado: true };

  const assunto = montarAssuntoWti(c.titulo, c.tag);
  const { anexos, omitidos } = await carregarAnexos(chamadoId);
  const cabecalhos = { [CABECALHO_ORIGEM]: VALOR_ORIGEM, [CABECALHO_CHAMADO]: String(c.id) };
  const solicitante = { nome: c.solicitanteNome, email: c.solicitanteEmail };
  let status;
  let observacao = '';

  if (config.wti.modo === 'simulado') {
    await enviarEmail({ de: solicitante, para: [config.wti.email], assunto, html: emailParaWti(c, { anexosOmitidos: omitidos }), anexos, cabecalhos }, { modo: 'arquivo' });
    status = 'SIMULADO';
    observacao = ' — SIMULADO (WTI_MODE=simulado: nada foi enviado de verdade)';
  } else {
    const enviarPelaCaixaDeServico = async () => {
      if (!config.email.remetente) throw new Error('EMAIL_SENDER não configurado para envio pela caixa de serviço.');
      await enviarEmailGraph({
        remetente: config.email.remetente,
        para: [config.wti.email],
        responderPara: [solicitante],
        assunto,
        html: emailParaWti(c, { anexosOmitidos: omitidos, enviadoPelaCaixaDeServico: true }),
        anexos,
        cabecalhos,
      });
    };
    if (config.wti.modoRemetente === 'solicitante') {
      try {
        await enviarEmailGraph({ remetente: c.solicitanteEmail, para: [config.wti.email], assunto, html: emailParaWti(c, { anexosOmitidos: omitidos }), anexos, cabecalhos });
      } catch (erro) {
        if ([403, 404].includes(erro.status) && config.email.remetente) {
          logger.warn(`WTI: envio como ${c.solicitanteEmail} não permitido (${erro.status}); usando a caixa de serviço.`);
          await enviarPelaCaixaDeServico();
          observacao = ' (pela caixa de serviço, com resposta para o solicitante)';
        } else {
          throw erro;
        }
      }
    } else {
      await enviarPelaCaixaDeServico();
      observacao = ' (pela caixa de serviço, com resposta para o solicitante)';
    }
    status = 'ENVIADO';
  }

  const exec = await db();
  await atualizarCampos(exec, chamadoId, { WtiEnvioStatus: status, WtiEnviadoEm: new Date(), WtiAssuntoEnviado: assunto.slice(0, 300) });
  await registrarHistorico(exec, {
    chamadoId,
    tipo: 'WTI_ENVIADO',
    descricao: `Encaminhado à WTI (${config.wti.email}) com o assunto "${assunto}"${observacao}.${omitidos.length ? ` Anexos não enviados (limite): ${omitidos.join(', ')}.` : ''}`,
  });
  return { status, assunto };
}

async function aoFalharEnvio({ item, erro, definitivo }) {
  const exec = await db();
  await atualizarCampos(exec, item.ChamadoId, { WtiEnvioStatus: 'ERRO' });
  if (item.Tentativas === 1 || definitivo) {
    await registrarHistorico(exec, {
      chamadoId: item.ChamadoId,
      tipo: 'WTI_ERRO',
      interno: true,
      descricao: `Falha ao enviar à WTI${definitivo ? ' (tentativas esgotadas — reenvie pelo botão "Reenviar à WTI")' : ' — nova tentativa automática'}: ${String(erro.message).slice(0, 300)}`,
    });
  }
  if (definitivo) {
    const admins = await exec.listar("SELECT Id FROM dbo.Usuario WHERE Perfil = 'ADMIN' AND Ativo = 1");
    await notificar(exec, {
      usuarioIds: admins.map((a) => a.Id),
      chamadoId: item.ChamadoId,
      tipo: 'FALHA_INTEGRACAO',
      titulo: `Falha no envio do chamado #${item.ChamadoId} à WTI`,
      mensagem: 'As tentativas automáticas se esgotaram. Verifique Administração > Integrações.',
    });
  }
}

registrarManipulador('WTI_ENVIAR', ({ chamadoId }) => enviarChamadoParaWti(chamadoId), { aoFalhar: aoFalharEnvio });
