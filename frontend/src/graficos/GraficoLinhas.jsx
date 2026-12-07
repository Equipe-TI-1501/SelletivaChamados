import { useState } from 'react';
import { numero } from '../formatos.js';
import { TINTA } from './cores.js';
import { BalaoGrafico, Legenda, LinhaBalao, escalaContagem, usarLargura } from './base.jsx';

const ALTURA = 260;
const TOPO = 14;
const BASE = 30;

/**
 * Gráfico de linhas (contagens ao longo do tempo), um único eixo.
 * Mira (crosshair) que encontra o período mais próximo e um balão com todas as séries;
 * teclado: setas, Home e End percorrem os períodos. Legenda sempre presente; rótulos no fim
 * das linhas só quando não colidem.
 * series: [{ chave, rotulo, cor, valores: number[] }] alinhadas com `rotulos`.
 */
export default function GraficoLinhas({ rotulos, series, rotuloLongo = (r) => r, descricao, vazio = 'Sem dados no período.' }) {
  const [ref, largura] = usarLargura();
  const [indice, setIndice] = useState(null);
  const [anuncio, setAnuncio] = useState('');
  const n = rotulos.length;

  const maximo = Math.max(0, ...series.flatMap((s) => s.valores));
  const { topo, marcas } = escalaContagem(maximo);
  const esquerda = 14 + numero(topo).length * 7.5;
  const alturaPlot = ALTURA - TOPO - BASE;
  const yDe = (v) => TOPO + alturaPlot * (1 - v / topo);

  const finais = series.map((s) => ({ ...s, y: yDe(s.valores[n - 1] ?? 0) })).sort((a, b) => a.y - b.y);
  const colidem = finais.some((s, i) => i > 0 && s.y - finais[i - 1].y < 16);
  const mostrarFinais = n > 1 && !colidem && largura >= 480;
  const direita = mostrarFinais ? 18 + Math.max(...series.map((s) => s.rotulo.length)) * 7.2 : 18;
  const larguraPlot = Math.max(10, largura - esquerda - direita);
  const xDe = (i) => esquerda + (n === 1 ? larguraPlot / 2 : (i / (n - 1)) * larguraPlot);
  const passoX = Math.max(1, Math.ceil((n * 54) / larguraPlot));

  const textoDoPonto = (i) => `${rotuloLongo(rotulos[i], i)}: ${series.map((s) => `${s.rotulo} ${numero(s.valores[i])}`).join(', ')}`;

  const indiceDoPonteiro = (evento) => {
    const caixa = evento.currentTarget.ownerSVGElement?.getBoundingClientRect() ?? evento.currentTarget.getBoundingClientRect();
    const px = evento.clientX - caixa.left;
    if (n === 1) return 0;
    return Math.min(n - 1, Math.max(0, Math.round(((px - esquerda) / larguraPlot) * (n - 1))));
  };

  const teclado = (e) => {
    if (!n) return;
    const atual = indice ?? n - 1;
    let novo;
    if (e.key === 'ArrowRight') novo = Math.min(n - 1, atual + 1);
    else if (e.key === 'ArrowLeft') novo = Math.max(0, atual - 1);
    else if (e.key === 'Home') novo = 0;
    else if (e.key === 'End') novo = n - 1;
    else if (e.key === 'Escape') {
      setIndice(null);
      return;
    } else return;
    e.preventDefault();
    setIndice(novo);
    setAnuncio(textoDoPonto(novo));
  };

  if (!n) return <p className="grafico-vazio">{vazio}</p>;

  const caminho = (valores) => valores.map((v, i) => `${i ? 'L' : 'M'}${xDe(i).toFixed(1)},${yDe(v).toFixed(1)}`).join(' ');

  return (
    <div className="grafico">
      <Legenda forma="linha" itens={series.map((s) => ({ chave: s.chave, rotulo: s.rotulo, cor: s.cor }))} />
      <div
        ref={ref}
        className="grafico-area"
        tabIndex={0}
        role="group"
        aria-roledescription="gráfico de linhas"
        aria-label={`${descricao ?? ''} Use as setas para percorrer os períodos.`}
        onKeyDown={teclado}
        onFocus={() => {
          if (indice === null) {
            setIndice(n - 1);
            setAnuncio(textoDoPonto(n - 1));
          }
        }}
        onBlur={() => setIndice(null)}
      >
        {largura > 0 && (
          <svg width={largura} height={ALTURA} aria-hidden="true" className="grafico-svg">
            {marcas.map((m) => (
              <g key={m}>
                {m > 0 && <line x1={esquerda} x2={esquerda + larguraPlot} y1={yDe(m)} y2={yDe(m)} style={{ stroke: TINTA.grade }} strokeWidth={1} shapeRendering="crispEdges" />}
                <text x={esquerda - 8} y={yDe(m) + 4} textAnchor="end" className="eixo-texto">
                  {numero(m)}
                </text>
              </g>
            ))}
            <line x1={esquerda} x2={esquerda + larguraPlot} y1={yDe(0)} y2={yDe(0)} style={{ stroke: TINTA.base }} strokeWidth={1} shapeRendering="crispEdges" />

            {rotulos.map((r, i) => {
              if ((n - 1 - i) % passoX !== 0) return null;
              const x = xDe(i);
              const ancora = x + 24 > largura ? 'end' : x - 24 < 0 ? 'start' : 'middle';
              return (
                <text key={`x-${i}`} x={x} y={ALTURA - 9} textAnchor={ancora} className="eixo-texto">
                  {r}
                </text>
              );
            })}

            {indice !== null && <line x1={xDe(indice)} x2={xDe(indice)} y1={TOPO} y2={yDe(0)} style={{ stroke: TINTA.secundaria }} strokeWidth={1} shapeRendering="crispEdges" />}

            {series.map((s) => (
              <path key={s.chave} d={caminho(s.valores)} fill="none" style={{ stroke: s.cor }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}

            {series.map((s) => {
              const i = indice ?? n - 1;
              return <circle key={`p-${s.chave}`} cx={xDe(i)} cy={yDe(s.valores[i])} r={4} style={{ fill: s.cor, stroke: TINTA.superficie }} strokeWidth={2} />;
            })}

            {mostrarFinais &&
              series.map((s) => (
                <text key={`f-${s.chave}`} x={xDe(n - 1) + 10} y={yDe(s.valores[n - 1]) + 4} className="rotulo-final">
                  {s.rotulo}
                </text>
              ))}

            <rect
              x={esquerda - 12}
              y={0}
              width={larguraPlot + 24}
              height={ALTURA - BASE + 6}
              fill="transparent"
              onPointerMove={(e) => setIndice(indiceDoPonteiro(e))}
              onPointerLeave={() => setIndice(null)}
            />
          </svg>
        )}
        {indice !== null && largura > 0 && (
          <BalaoGrafico x={xDe(indice)} y={TOPO} larguraContainer={largura} titulo={rotuloLongo(rotulos[indice], indice)}>
            {series.map((s) => (
              <LinhaBalao key={s.chave} cor={s.cor} valor={numero(s.valores[indice])} rotulo={s.rotulo} />
            ))}
          </BalaoGrafico>
        )}
        <span className="visualmente-oculto" aria-live="polite">
          {anuncio}
        </span>
      </div>
    </div>
  );
}
