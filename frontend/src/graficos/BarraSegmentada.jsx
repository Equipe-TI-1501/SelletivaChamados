import { useState } from 'react';
import { numero } from '../formatos.js';
import { BalaoGrafico, Legenda, LinhaBalao, participacao, usarLargura } from './base.jsx';

const ALTURA = 28;
const VAO = 2;

/**
 * Barra segmentada alta (um todo dividido em partes), como o gráfico de status do Planner.
 * Cada parte é um bloco com cantos de 4px; a participação aparece dentro do bloco só quando cabe.
 * Passar o mouse, focar com o teclado e o nome acessível dão nome, quantidade e participação de cada parte.
 * partes: [{ chave, rotulo, valor, cor, tinta }]
 */
export default function BarraSegmentada({ partes, unidade = 'chamados', vazio = 'Nenhum chamado no período.' }) {
  const [ref, largura, elemento] = usarLargura();
  const [ativo, setAtivo] = useState(null);
  const total = partes.reduce((s, p) => s + p.valor, 0);
  const visiveis = partes.filter((p) => p.valor > 0);
  const util = Math.max(0, largura - (visiveis.length - 1) * VAO);

  const resumo = partes.map((p) => `${p.rotulo}: ${numero(p.valor)} (${participacao(p.valor, total)})`).join('; ');

  const posicionar = (evento, parte) => {
    const caixa = elemento.current?.getBoundingClientRect();
    if (!caixa) return;
    const alvo = evento.currentTarget.getBoundingClientRect();
    const x = evento.clientX !== undefined && evento.type.startsWith('pointer') ? evento.clientX - caixa.left : alvo.left - caixa.left + alvo.width / 2;
    setAtivo({ parte, x });
  };

  return (
    <div className="grafico" ref={ref}>
      {total === 0 ? (
        <p className="grafico-vazio">{vazio}</p>
      ) : (
        <div className="barra-segmentada" style={{ height: ALTURA, gap: VAO }} role="group" aria-label={`Total de ${numero(total)} ${unidade}. ${resumo}`}>
          {visiveis.map((p) => {
            const larguraBloco = (p.valor / total) * util;
            const texto = participacao(p.valor, total);
            const cabe = larguraBloco >= texto.length * 7.5 + 14;
            return (
              <div
                key={p.chave}
                className={ativo?.parte.chave === p.chave ? 'segmento ativo' : 'segmento'}
                style={{ flexGrow: p.valor, background: p.cor, color: p.tinta }}
                tabIndex={0}
                role="img"
                aria-label={`${p.rotulo}: ${numero(p.valor)} ${unidade} (${texto} do total)`}
                onPointerEnter={(e) => posicionar(e, p)}
                onPointerMove={(e) => posicionar(e, p)}
                onPointerLeave={() => setAtivo(null)}
                onFocus={(e) => posicionar(e, p)}
                onBlur={() => setAtivo(null)}
              >
                {cabe && <span className="segmento-rotulo">{texto}</span>}
              </div>
            );
          })}
        </div>
      )}
      {ativo && (
        <BalaoGrafico x={ativo.x} y={ALTURA + 8} larguraContainer={largura}>
          <LinhaBalao cor={ativo.parte.cor} valor={`${numero(ativo.parte.valor)} ${unidade}`} rotulo={`${ativo.parte.rotulo} · ${participacao(ativo.parte.valor, total)}`} />
        </BalaoGrafico>
      )}
      <Legenda itens={partes.map((p) => ({ chave: p.chave, rotulo: p.rotulo, cor: p.cor, valor: numero(p.valor) }))} />
    </div>
  );
}
