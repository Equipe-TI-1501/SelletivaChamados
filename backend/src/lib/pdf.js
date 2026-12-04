/**
 * Utilitários de PDF (pdfkit) com a identidade visual da Selletiva:
 * faixa vermelha com o logo no topo, tabelas com cabeçalho vinho e rodapé com paginação.
 *
 * As fontes padrão do PDF (Helvetica) só representam o conjunto WinAnsi (Latin-1):
 * todo texto passa por textoPdf(), que troca/remove caracteres fora dele (setas, emojis...).
 */
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { BACKEND_ROOT } from '../config/env.js';
import { formatarDataHora } from './formatos.js';

export const CORES = Object.freeze({
  vermelho: '#AB322B',
  vinho: '#870102',
  escuro: '#5A0201',
  cinza: '#575656',
  texto: '#2B2B2B',
  suave: '#6E6A6A',
  borda: '#E6DEDE',
  fundo: '#F8F4F4',
  zebra: '#FBF8F8',
  branco: '#FFFFFF',
  verde: '#2E7D32',
  ambar: '#A15C00',
});

const LOGO_BRANCO = path.join(BACKEND_ROOT, 'assets', 'logo-selletiva-branco.png');
let logo = null;
const obterLogo = () => {
  if (logo === null) logo = fs.existsSync(LOGO_BRANCO) ? fs.readFileSync(LOGO_BRANCO) : false;
  return logo || null;
};

const SUBSTITUICOES = { '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '✓': 'v', '✔': 'v' };
const FORA_DO_WINANSI = /[^\t\n\r -~ -ÿ–—‘’“”•…€‹›]/g;

/** Mantém apenas caracteres que as fontes padrão do PDF conseguem desenhar. */
export function textoPdf(valor) {
  return String(valor ?? '')
    .replace(/[→←≥≤✓✔]/g, (c) => SUBSTITUICOES[c])
    .replace(/[  ]/g, ' ')
    .replace(FORA_DO_WINANSI, '');
}

/**
 * Escreve UMA linha, cortando com "…" o que não couber na largura.
 * (No pdfkit, informar width liga a quebra de linha mesmo com lineBreak:false; por isso o corte é feito aqui.)
 * Use depois de definir fonte e tamanho: a medição usa a fonte atual.
 */
export function linhaUnica(doc, texto, x, y, { width, align = 'left' } = {}) {
  let t = textoPdf(texto).replace(/\s+/g, ' ');
  if (width && doc.widthOfString(t) > width) {
    while (t.length > 1 && doc.widthOfString(`${t}…`) > width) t = t.slice(0, -1);
    t = `${t.trimEnd()}…`;
  }
  doc.text(t, x, y, { width, align, lineBreak: false });
  return doc;
}

export const larguraUtil = (doc) => doc.page.width - doc.page.margins.left - doc.page.margins.right;
const limiteInferior = (doc) => doc.page.height - doc.page.margins.bottom;

/** Cria o documento; concluir() desenha os rodapés (Página X de Y) e resolve com o Buffer do PDF. */
export function criarDocumento({ titulo, subtitulo = '', paisagem = false, geradoPor = '' }) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: paisagem ? 'landscape' : 'portrait',
    margins: { top: 36, bottom: 46, left: 36, right: 36 },
    bufferPages: true,
    info: {
      Title: textoPdf(titulo),
      Author: 'Central de Chamados Selletiva',
      Subject: textoPdf(subtitulo || titulo),
      Creator: 'Central de Chamados Selletiva',
    },
  });
  const partes = [];
  doc.on('data', (p) => partes.push(p));
  const terminou = new Promise((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
  });

  desenharCabecalho(doc, titulo, subtitulo);

  const concluir = () => {
    const geradoEm = formatarDataHora(new Date());
    const { start, count } = doc.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      doc.switchToPage(i);
      const margemInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // permite escrever na área do rodapé sem abrir nova página
      const y = doc.page.height - 30;
      const largura = larguraUtil(doc);
      doc
        .moveTo(doc.page.margins.left, y - 6)
        .lineTo(doc.page.width - doc.page.margins.right, y - 6)
        .lineWidth(0.5)
        .strokeColor(CORES.borda)
        .stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(CORES.suave);
      const paginacao = `Página ${i - start + 1} de ${count}`;
      const larguraPaginacao = doc.widthOfString(paginacao) + 12;
      linhaUnica(doc, `Central de Chamados Selletiva  ·  Gerado em ${geradoEm}${geradoPor ? ` por ${geradoPor}` : ''}`, doc.page.margins.left, y, { width: largura - larguraPaginacao });
      linhaUnica(doc, paginacao, doc.page.margins.left, y, { width: largura, align: 'right' });
      doc.page.margins.bottom = margemInferior;
    }
    doc.end();
    return terminou;
  };
  return { doc, concluir };
}

function desenharCabecalho(doc, titulo, subtitulo) {
  const altura = 62;
  doc.save();
  doc.rect(0, 0, doc.page.width, altura).fill(CORES.vermelho);
  doc.rect(0, altura, doc.page.width, 3).fill(CORES.escuro);
  const imagem = obterLogo();
  if (imagem) doc.image(imagem, doc.page.margins.left, 16, { fit: [150, 30], valign: 'center' });
  const xTexto = doc.page.margins.left + 170;
  const larguraTexto = doc.page.width - xTexto - doc.page.margins.right;
  doc.fillColor(CORES.branco).font('Helvetica-Bold').fontSize(15);
  linhaUnica(doc, titulo, xTexto, subtitulo ? 15 : 22, { width: larguraTexto, align: 'right' });
  if (subtitulo) {
    doc.font('Helvetica').fontSize(9);
    linhaUnica(doc, subtitulo, xTexto, 36, { width: larguraTexto, align: 'right' });
  }
  doc.restore();
  doc.x = doc.page.margins.left;
  doc.y = altura + 18;
}

/** Garante espaço vertical; se não houver, abre nova página. Retorna true se mudou de página. */
export function garantirEspaco(doc, altura) {
  if (doc.y + altura > limiteInferior(doc)) {
    doc.addPage();
    doc.x = doc.page.margins.left;
    doc.y = doc.page.margins.top;
    return true;
  }
  return false;
}

export function tituloSecao(doc, texto) {
  garantirEspaco(doc, 48);
  doc.y += 6;
  const y = doc.y;
  doc.rect(doc.page.margins.left, y + 1, 3, 12).fill(CORES.vermelho);
  doc
    .fillColor(CORES.escuro)
    .font('Helvetica-Bold')
    .fontSize(11.5)
    .text(textoPdf(texto), doc.page.margins.left + 9, y, { width: larguraUtil(doc) - 9 });
  doc.y += 5;
  doc.x = doc.page.margins.left;
}

export function paragrafo(doc, texto, { tamanho = 9, cor = CORES.texto, negrito = false } = {}) {
  doc
    .fillColor(cor)
    .font(negrito ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(tamanho)
    .text(textoPdf(texto), doc.page.margins.left, doc.y, { width: larguraUtil(doc) });
  doc.x = doc.page.margins.left;
}

/**
 * Grade de rótulo/valor em N colunas (dados do chamado, filtros do relatório...).
 * @param {{rotulo:string, valor:string}[]} itens
 */
export function gradeDeCampos(doc, itens, { colunas = 2 } = {}) {
  const larguraColuna = larguraUtil(doc) / colunas;
  for (let i = 0; i < itens.length; i += colunas) {
    const linha = itens.slice(i, i + colunas);
    doc.font('Helvetica').fontSize(9);
    const altura = Math.max(...linha.map((item) => 11 + doc.heightOfString(textoPdf(item.valor || '—'), { width: larguraColuna - 12 }))) + 7;
    garantirEspaco(doc, altura);
    const y = doc.y;
    linha.forEach((item, j) => {
      const x = doc.page.margins.left + j * larguraColuna;
      doc.fillColor(CORES.suave).font('Helvetica-Bold').fontSize(7);
      linhaUnica(doc, item.rotulo.toUpperCase(), x, y, { width: larguraColuna - 12 });
      doc
        .fillColor(item.cor ?? CORES.texto)
        .font('Helvetica')
        .fontSize(9)
        .text(textoPdf(item.valor || '—'), x, y + 10, { width: larguraColuna - 12 });
    });
    doc.y = y + altura;
  }
  doc.x = doc.page.margins.left;
}

/** Caixa de texto com fundo suave (descrição do chamado, comentários). Textos muito longos seguem sem caixa. */
export function caixaDeTexto(doc, texto, { titulo, destaque = CORES.borda, fundo = CORES.fundo } = {}) {
  const largura = larguraUtil(doc);
  const x = doc.page.margins.left;
  const conteudo = textoPdf(texto || '—');
  doc.font('Helvetica').fontSize(9);
  const alturaTitulo = titulo ? 13 : 0;
  const altura = doc.heightOfString(conteudo, { width: largura - 20 }) + alturaTitulo + 14;
  const cabeEmUmaPagina = altura <= limiteInferior(doc) - doc.page.margins.top - 10;

  if (cabeEmUmaPagina) {
    garantirEspaco(doc, altura);
    const y = doc.y;
    doc.save();
    doc.rect(x, y, largura, altura).fill(fundo);
    doc.rect(x, y, 2.5, altura).fill(destaque);
    doc.restore();
    if (titulo) {
      doc.fillColor(CORES.cinza).font('Helvetica-Bold').fontSize(8);
      linhaUnica(doc, titulo, x + 10, y + 7, { width: largura - 20 });
    }
    doc.fillColor(CORES.texto).font('Helvetica').fontSize(9).text(conteudo, x + 10, y + 7 + alturaTitulo, { width: largura - 20 });
    doc.y = y + altura + 6;
  } else {
    garantirEspaco(doc, 60);
    if (titulo) {
      doc.fillColor(CORES.cinza).font('Helvetica-Bold').fontSize(8).text(textoPdf(titulo), x + 10, doc.y, { width: largura - 20 });
      doc.y += 3;
    }
    doc.fillColor(CORES.texto).font('Helvetica').fontSize(9).text(conteudo, x + 10, doc.y, { width: largura - 20 });
    doc.y += 8;
  }
  doc.x = x;
}

/**
 * Tabela com quebra de página automática (repete o cabeçalho).
 * Larguras são proporcionais: a soma vira a largura útil da página.
 * @param {{titulo:string, largura:number, alinhamento?:'left'|'right'|'center', valor:(linha:any)=>any, cor?:(linha:any)=>string, negrito?:boolean}[]} colunas
 */
export function tabela(doc, colunas, linhas, { tamanhoFonte = 8, vazio = 'Nenhum registro.' } = {}) {
  const larguraTotal = larguraUtil(doc);
  const soma = colunas.reduce((a, c) => a + c.largura, 0);
  const larguras = colunas.map((c) => (c.largura / soma) * larguraTotal);
  const x0 = doc.page.margins.left;
  const respiro = 4;

  const desenharCabecalhoTabela = () => {
    doc.font('Helvetica-Bold').fontSize(tamanhoFonte);
    const altura = Math.max(...colunas.map((c, i) => doc.heightOfString(textoPdf(c.titulo), { width: larguras[i] - respiro * 2 }))) + respiro * 2;
    garantirEspaco(doc, altura + 18);
    const y = doc.y;
    doc.rect(x0, y, larguraTotal, altura).fill(CORES.escuro);
    let x = x0;
    colunas.forEach((c, i) => {
      doc
        .fillColor(CORES.branco)
        .font('Helvetica-Bold')
        .fontSize(tamanhoFonte)
        .text(textoPdf(c.titulo), x + respiro, y + respiro, { width: larguras[i] - respiro * 2, align: c.alinhamento ?? 'left' });
      x += larguras[i];
    });
    doc.y = y + altura;
  };

  desenharCabecalhoTabela();
  if (!linhas.length) {
    doc.fillColor(CORES.suave).font('Helvetica-Oblique').fontSize(tamanhoFonte).text(vazio, x0 + respiro, doc.y + 5, { width: larguraTotal });
    doc.y += 8;
    doc.x = x0;
    return;
  }
  linhas.forEach((linha, n) => {
    const textos = colunas.map((c) => textoPdf(c.valor(linha) ?? ''));
    const altura =
      Math.max(
        ...textos.map((t, i) => {
          doc.font(colunas[i].negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(tamanhoFonte);
          return doc.heightOfString(t || ' ', { width: larguras[i] - respiro * 2 });
        }),
      ) +
      respiro * 2;
    if (garantirEspaco(doc, altura)) desenharCabecalhoTabela();
    const y = doc.y;
    if (n % 2 === 1) doc.rect(x0, y, larguraTotal, altura).fill(CORES.zebra);
    doc
      .moveTo(x0, y + altura)
      .lineTo(x0 + larguraTotal, y + altura)
      .lineWidth(0.4)
      .strokeColor(CORES.borda)
      .stroke();
    let x = x0;
    colunas.forEach((c, i) => {
      doc
        .fillColor(c.cor?.(linha) ?? CORES.texto)
        .font(c.negrito ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(tamanhoFonte)
        .text(textos[i], x + respiro, y + respiro, { width: larguras[i] - respiro * 2, align: c.alinhamento ?? 'left' });
      x += larguras[i];
    });
    doc.y = y + altura;
  });
  doc.y += 8;
  doc.x = x0;
}

/** Cartões de indicadores (KPI) lado a lado. */
export function cartoesIndicadores(doc, cartoes) {
  const largura = larguraUtil(doc);
  const espaco = 8;
  const larguraCartao = (largura - espaco * (cartoes.length - 1)) / cartoes.length;
  const altura = 56;
  garantirEspaco(doc, altura + 10);
  const y = doc.y;
  cartoes.forEach((c, i) => {
    const x = doc.page.margins.left + i * (larguraCartao + espaco);
    doc.save();
    doc.roundedRect(x, y, larguraCartao, altura, 4).fill(CORES.fundo);
    doc.rect(x, y, larguraCartao, 3).fill(c.cor ?? CORES.vermelho);
    doc.restore();
    doc.fillColor(CORES.suave).font('Helvetica-Bold').fontSize(6.8);
    linhaUnica(doc, c.rotulo.toUpperCase(), x + 8, y + 10, { width: larguraCartao - 16 });
    doc.fillColor(CORES.texto).font('Helvetica-Bold').fontSize(16);
    linhaUnica(doc, c.valor, x + 8, y + 22, { width: larguraCartao - 16 });
    if (c.detalhe) {
      doc.fillColor(CORES.suave).font('Helvetica').fontSize(6.8);
      linhaUnica(doc, c.detalhe, x + 8, y + 42, { width: larguraCartao - 16 });
    }
  });
  doc.y = y + altura + 10;
  doc.x = doc.page.margins.left;
}
