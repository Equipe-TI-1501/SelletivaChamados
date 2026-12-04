import { useState } from 'react';
import { numero } from '../formatos.js';
import { BalaoGrafico, Legenda, LinhaBalao, dobrarCauda, usarLargura } from './base.jsx';
import { posicaoNoGrafico } from './BarrasHorizontais.jsx';

/**
 * Barras horizontais empilhadas por situação, como os gráficos "Bucket" e "Membros" do Planner.
 * Mesmas cores da barra de progresso (a cor segue a situação, nunca a posição). Vão de 2px entre as
 * partes, ponta de dados arredondada e base reta, total na ponta da barra, legenda sempre visível.
 * linhas: [{ chave, rotulo, valores: { [chaveDaSerie]: n } }]; series: [{ chave, rotulo, cor }]
 */
export default function BarrasEmpilhadas({ linhas, series, maximo = 8, unidade = 'chamados', aoEscolher, vazio = 'Sem dados no período.' }) {
  const [ref, largura, elemento] = usarLargura();
  const [ativo, setAtivo] = useState(null);

  const totalDe = (linha) => series.reduce((s, serie) => s + (linha.valores[serie.chave] ?? 0), 0);
  if (!linhas.length || linhas.every((l) => !totalDe(l))) return <p className="grafico-vazio">{vazio}</p>;

  const lista = dobrarCauda(linhas, maximo, (resto) => ({
    valores: Object.fromEntries(series.map((serie) => [serie.chave, resto.reduce((s, l) => s + (l.valores[serie.chave] ?? 0), 0)])),
  }));
  const maior = Math.max(1, ...lista.map(totalDe));
  const mostrar = (evento, linha) => setAtivo({ linha, ...posicaoNoGrafico(evento, elemento.current) });

  return (
    <div className="grafico" ref={ref}>
      <Legenda itens={series} />
      <ul className="barras">
        {lista.map((linha) => {
          const total = totalDe(linha);
          const partes = series.filter((serie) => (linha.valores[serie.chave] ?? 0) > 0);
          const clicavel = aoEscolher && !linha.outros;
          const Linha = clicavel ? 'button' : 'div';
          const descricao = series.map((serie) => `${serie.rotulo} ${numero(linha.valores[serie.chave] ?? 0)}`).join(', ');
          return (
            <li key={linha.chave}>
              <Linha
                type={clicavel ? 'button' : undefined}
                role={clicavel ? undefined : 'img'}
                className={`barra-linha ${ativo?.linha.chave === linha.chave ? 'ativa' : ''} ${clicavel ? 'clicavel' : ''}`}
                tabIndex={0}
                aria-label={`${linha.rotulo}: ${numero(total)} ${unidade}. ${descricao}${clicavel ? '. Filtrar o painel por este item.' : ''}`}
                onClick={clicavel ? () => aoEscolher(linha) : undefined}
                onPointerEnter={(e) => mostrar(e, linha)}
                onPointerMove={(e) => mostrar(e, linha)}
                onPointerLeave={() => setAtivo(null)}
                onFocus={(e) => mostrar(e, linha)}
                onBlur={() => setAtivo(null)}
              >
                <span className="barra-rotulo" title={linha.rotulo}>
                  {linha.rotulo}
                </span>
                <span className="barra-trilho">
                  <span className="barra-pilha" style={{ width: `calc((100% - 3.5rem) * ${total / maior})` }}>
                    {partes.map((serie) => (
                      <span key={serie.chave} className="barra-parte" style={{ flexGrow: linha.valores[serie.chave], background: serie.cor }} />
                    ))}
                  </span>
                  <span className="barra-valor">{numero(total)}</span>
                </span>
              </Linha>
            </li>
          );
        })}
      </ul>
      {ativo && (
        <BalaoGrafico x={ativo.x} y={ativo.y} larguraContainer={largura} titulo={`${ativo.linha.rotulo} · ${numero(totalDe(ativo.linha))} ${unidade}`}>
          {series.map((serie) => (
            <LinhaBalao key={serie.chave} cor={serie.cor} valor={numero(ativo.linha.valores[serie.chave] ?? 0)} rotulo={serie.rotulo} />
          ))}
        </BalaoGrafico>
      )}
    </div>
  );
}
