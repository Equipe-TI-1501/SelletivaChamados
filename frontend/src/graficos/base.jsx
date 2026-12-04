/** Peças comuns dos gráficos: medição de largura, escala, balão (tooltip), legenda, cartão e tabela. */
import { useCallback, useId, useRef, useState } from 'react';
import { ChartColumn, Table2 } from 'lucide-react';

/**
 * Largura atual de um elemento (acompanha redimensionamentos).
 * Retorna [ref de callback, largura, ref com o elemento]. O ref de callback funciona mesmo quando o
 * elemento só aparece depois (ex.: após o carregamento dos dados).
 */
export function usarLargura() {
  const [largura, setLargura] = useState(0);
  const elemento = useRef(null);
  const observador = useRef(null);
  const ref = useCallback((no) => {
    observador.current?.disconnect();
    observador.current = null;
    elemento.current = no;
    if (!no) return;
    setLargura(no.clientWidth);
    observador.current = new ResizeObserver(([entrada]) => setLargura(Math.round(entrada.contentRect.width)));
    observador.current.observe(no);
  }, []);
  return [ref, largura, elemento];
}

/** Escala "redonda" para contagens: topo e marcas do eixo (sempre inteiros). */
export function escalaContagem(maximo, alvo = 4) {
  if (!maximo || maximo <= 0) return { topo: 4, marcas: [0, 1, 2, 3, 4] };
  const bruto = maximo / alvo;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = Math.max(1, [1, 2, 5, 10].map((m) => m * potencia).find((p) => p >= bruto));
  const topo = Math.ceil(maximo / passo) * passo;
  const marcas = [];
  for (let v = 0; v <= topo + passo / 2; v += passo) marcas.push(v);
  return { topo, marcas };
}

/** Participação de uma parte no todo, para exibição. */
export function participacao(parte, total) {
  if (!total || !parte) return '0%';
  const p = (parte / total) * 100;
  if (p < 1) return '<1%';
  return `${Math.round(p)}%`;
}

/**
 * Balão de leitura (tooltip). Fica do lado com mais espaço em relação ao ponto (x, y).
 * É decorativo para leitores de tela (aria-hidden): o mesmo conteúdo está no rótulo acessível do
 * elemento em foco e na visão em tabela.
 */
export function BalaoGrafico({ x, y, larguraContainer, titulo, children }) {
  const aDireita = x <= larguraContainer / 2;
  const estilo = aDireita ? { left: Math.max(0, x + 14), top: y } : { right: Math.max(0, larguraContainer - x + 14), top: y };
  return (
    <div className="balao-grafico" style={estilo} aria-hidden="true">
      {titulo && <div className="balao-titulo">{titulo}</div>}
      {children}
    </div>
  );
}

/** Linha do balão: chave em traço (cor da série), valor em destaque e nome em seguida. */
export function LinhaBalao({ cor, valor, rotulo }) {
  return (
    <div className="balao-linha">
      {cor && <span className="chave-linha" style={{ background: cor }} />}
      <strong>{valor}</strong>
      <span>{rotulo}</span>
    </div>
  );
}

/** Legenda: retângulo para barras/blocos, traço para linhas. */
export function Legenda({ itens, forma = 'retangulo' }) {
  return (
    <ul className="legenda">
      {itens.map((item) => (
        <li key={item.chave ?? item.rotulo}>
          <span className={forma === 'linha' ? 'chave-linha' : 'chave-retangulo'} style={{ background: item.cor }} aria-hidden="true" />
          <span>{item.rotulo}</span>
          {item.valor !== undefined && <span className="legenda-valor">{item.valor}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * Cartão de gráfico com título e alternância "Gráfico / Tabela".
 * `tabela` é a visão acessível dos mesmos dados (nunca esconde informação atrás do passar do mouse).
 */
export function CartaoGrafico({ titulo, subtitulo, tabela, acoes, className = '', children }) {
  const id = useId();
  const [verTabela, setVerTabela] = useState(false);
  return (
    <section className={`cartao cartao-grafico ${className}`} aria-labelledby={id}>
      <header className="cartao-grafico-cabecalho">
        <div>
          <h2 id={id}>{titulo}</h2>
          {subtitulo && <p className="cartao-grafico-subtitulo">{subtitulo}</p>}
        </div>
        <div className="cartao-grafico-acoes">
          {acoes}
          {tabela && (
            <button type="button" className="botao-alternar" aria-pressed={verTabela} onClick={() => setVerTabela((v) => !v)}>
              {verTabela ? <ChartColumn size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
              {verTabela ? 'Ver gráfico' : 'Ver tabela'}
            </button>
          )}
        </div>
      </header>
      {verTabela ? <div className="tabela-grafico-rolagem">{tabela}</div> : children}
    </section>
  );
}

/** Tabela simples para a visão "Ver tabela". colunas: [{ chave, rotulo, numerica, formatar }] */
export function TabelaDados({ colunas, linhas, rodape }) {
  return (
    <table className="tabela tabela-grafico">
      <thead>
        <tr>
          {colunas.map((c) => (
            <th key={c.chave} scope="col" className={c.numerica ? 'numerica' : undefined}>
              {c.rotulo}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((linha, i) => (
          <tr key={linha.chave ?? i}>
            {colunas.map((c, j) => {
              const valor = c.formatar ? c.formatar(linha[c.chave], linha) : linha[c.chave];
              return j === 0 ? (
                <th key={c.chave} scope="row">
                  {valor}
                </th>
              ) : (
                <td key={c.chave} className={c.numerica ? 'numerica' : undefined}>
                  {valor}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
      {rodape && (
        <tfoot>
          <tr>
            {colunas.map((c, j) =>
              j === 0 ? (
                <th key={c.chave} scope="row">
                  {rodape[c.chave]}
                </th>
              ) : (
                <td key={c.chave} className={c.numerica ? 'numerica' : undefined}>
                  {c.formatar ? c.formatar(rodape[c.chave], rodape) : rodape[c.chave]}
                </td>
              ),
            )}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** Junta a cauda de uma lista longa em "Outros" (nunca gera cores novas para itens além do limite). */
export function dobrarCauda(itens, maximo, somar) {
  if (itens.length <= maximo) return itens;
  const visiveis = itens.slice(0, maximo - 1);
  const resto = itens.slice(maximo - 1);
  return [...visiveis, { ...somar(resto), chave: '__outros', rotulo: `Outros (${resto.length})`, outros: true }];
}
