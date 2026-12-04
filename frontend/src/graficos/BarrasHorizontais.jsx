import { useState } from 'react';
import { numero } from '../formatos.js';
import { COR_BARRA, COR_NEUTRA } from './cores.js';
import { BalaoGrafico, LinhaBalao, dobrarCauda, usarLargura } from './base.jsx';

/** Posição do balão em relação ao contêiner do gráfico. */
export function posicaoNoGrafico(evento, conteiner) {
  const caixa = conteiner?.getBoundingClientRect();
  if (!caixa) return { x: 0, y: 0 };
  const linha = evento.currentTarget.getBoundingClientRect();
  const doPonteiro = evento.type.startsWith('pointer') && evento.clientX !== undefined;
  return {
    x: doPonteiro ? evento.clientX - caixa.left : linha.left - caixa.left + linha.width * 0.6,
    y: linha.bottom - caixa.top + 4,
  };
}

/**
 * Barras horizontais (comparação entre categorias) de uma única série: sem caixa de legenda, o título diz o que é.
 * Barras de 20px, ponta de dados arredondada (4px) e base reta; o valor fica na ponta da barra.
 * Com mais de `maximo` itens, a cauda vira "Outros". Itens podem ter cor própria (rampa ordinal).
 * itens: [{ chave, rotulo, valor, cor?, detalhes?: [{ rotulo, valor }] }]
 */
export default function BarrasHorizontais({ itens, maximo = 8, unidade = 'chamados', formatar = numero, dobrar = true, aoEscolher, vazio = 'Sem dados no período.' }) {
  const [ref, largura, elemento] = usarLargura();
  const [ativo, setAtivo] = useState(null);

  if (!itens.length || itens.every((i) => !i.valor)) return <p className="grafico-vazio">{vazio}</p>;

  const lista = dobrar ? dobrarCauda(itens, maximo, (resto) => ({ valor: resto.reduce((s, i) => s + i.valor, 0), cor: COR_NEUTRA })) : itens;
  const maior = Math.max(1, ...lista.map((i) => i.valor));
  const mostrar = (evento, item) => setAtivo({ item, ...posicaoNoGrafico(evento, elemento.current) });

  return (
    <div className="grafico" ref={ref}>
      <ul className="barras">
        {lista.map((item) => {
          const clicavel = aoEscolher && !item.outros && !item.semFiltro;
          const Linha = clicavel ? 'button' : 'div';
          const detalhes = item.detalhes?.map((d) => `${d.rotulo}: ${d.valor}`).join('; ');
          return (
            <li key={item.chave}>
              <Linha
                type={clicavel ? 'button' : undefined}
                role={clicavel ? undefined : 'img'}
                className={`barra-linha ${ativo?.item.chave === item.chave ? 'ativa' : ''} ${clicavel ? 'clicavel' : ''}`}
                tabIndex={0}
                aria-label={`${item.rotulo}: ${formatar(item.valor)} ${unidade}${detalhes ? `. ${detalhes}` : ''}${clicavel ? '. Filtrar o painel por este item.' : ''}`}
                onClick={clicavel ? () => aoEscolher(item) : undefined}
                onPointerEnter={(e) => mostrar(e, item)}
                onPointerMove={(e) => mostrar(e, item)}
                onPointerLeave={() => setAtivo(null)}
                onFocus={(e) => mostrar(e, item)}
                onBlur={() => setAtivo(null)}
              >
                <span className="barra-rotulo" title={item.rotulo}>
                  {item.rotulo}
                </span>
                <span className="barra-trilho">
                  <span className="barra" style={{ width: `calc((100% - 3.5rem) * ${item.valor / maior})`, background: item.cor ?? COR_BARRA }} />
                  <span className="barra-valor">{formatar(item.valor)}</span>
                </span>
              </Linha>
            </li>
          );
        })}
      </ul>
      {ativo && (
        <BalaoGrafico x={ativo.x} y={ativo.y} larguraContainer={largura} titulo={ativo.item.rotulo}>
          <LinhaBalao cor={ativo.item.cor ?? COR_BARRA} valor={formatar(ativo.item.valor)} rotulo={unidade} />
          {ativo.item.detalhes?.map((d) => (
            <LinhaBalao key={d.rotulo} valor={d.valor} rotulo={d.rotulo} />
          ))}
        </BalaoGrafico>
      )}
    </div>
  );
}
