import { useEffect, useState } from 'react';
import { CalendarClock, CalendarPlus, Clock, Gauge, Plus, Save, Trash2 } from 'lucide-react';
import { api, excluir, post, put } from '../../api.js';
import { useAvisos } from '../../avisos.jsx';
import { usarDados } from '../../usarDados.js';
import { DIAS_SEMANA, dataIso, hojeIso } from '../../formatos.js';
import { Alerta, Botao, CabecalhoPagina, Campo, Carregando, ChipPrioridade, ErroCarga } from '../../componentes/ui.jsx';

/* ------------------------------------------------------------------ */
/* Expediente                                                          */
/* ------------------------------------------------------------------ */

function CartaoExpediente() {
  const avisar = useAvisos();
  const { dados, erro, recarregar, definirDados } = usarDados((sinal) => api('/configuracoes/expediente', { sinal }), []);
  const [f, setF] = useState(null);
  const [falha, setFalha] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (dados) setF({ inicio: dados.inicio, fim: dados.fim, dias: dados.dias });
  }, [dados]);

  if (erro) return <ErroCarga erro={erro} onTentar={recarregar} />;
  if (!f) return <Carregando />;

  const alternarDia = (d) => setF((x) => ({ ...x, dias: x.dias.includes(d) ? x.dias.filter((y) => y !== d) : [...x.dias, d].sort() }));
  const mudou = JSON.stringify(f) !== JSON.stringify({ inicio: dados.inicio, fim: dados.fim, dias: dados.dias });

  const salvar = async (e) => {
    e.preventDefault();
    if (!f.dias.length) return setFalha('Selecione pelo menos um dia útil.');
    if (f.fim <= f.inicio) return setFalha('O fim do expediente deve ser depois do início.');
    setSalvando(true);
    setFalha('');
    try {
      definirDados(await put('/configuracoes/expediente', f));
      avisar('Expediente atualizado. Os novos prazos usam este horário.');
    } catch (err) {
      setFalha(err.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form className="cartao formulario" onSubmit={salvar} noValidate aria-labelledby="titulo-expediente">
      <h2 id="titulo-expediente">
        <Clock size={18} aria-hidden="true" /> Horário de expediente
      </h2>
      <p className="campo-ajuda">
        Os prazos de SLA e os tempos dos relatórios contam só as horas dentro do expediente, fora feriados (horário de Brasília). Um chamado aberto às 17h com SLA de
        2 horas vence às 9h do próximo dia útil.
      </p>
      {falha && <Alerta tipo="erro">{falha}</Alerta>}
      <div className="grade-2 grade-estreita">
        <Campo rotulo="Início">
          <input type="time" value={f.inicio} onChange={(e) => setF((x) => ({ ...x, inicio: e.target.value }))} required />
        </Campo>
        <Campo rotulo="Fim">
          <input type="time" value={f.fim} onChange={(e) => setF((x) => ({ ...x, fim: e.target.value }))} required />
        </Campo>
      </div>
      <fieldset className="grupo-campos">
        <legend>Dias úteis</legend>
        <div className="lista-opcoes">
          {DIAS_SEMANA.map((nome, i) => (
            <label key={nome} className="opcao opcao-inline">
              <input type="checkbox" checked={f.dias.includes(i)} onChange={() => alternarDia(i)} />
              <span>{nome}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="formulario-acoes">
        <Botao type="submit" icone={Save} carregando={salvando} disabled={!mudou}>
          Salvar expediente
        </Botao>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* SLA por prioridade                                                  */
/* ------------------------------------------------------------------ */

function CartaoSla() {
  const avisar = useAvisos();
  const { dados, erro, recarregar, definirDados } = usarDados((sinal) => api('/configuracoes/sla', { sinal }), []);
  const [linhas, setLinhas] = useState(null);
  const [falha, setFalha] = useState('');
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (dados) setLinhas(dados.map((s) => ({ ...s, descricao: s.descricao ?? '' })));
  }, [dados]);

  if (erro) return <ErroCarga erro={erro} onTentar={recarregar} />;
  if (!linhas) return <Carregando />;

  const alterar = (prioridade, campo) => (e) => setLinhas((ls) => ls.map((l) => (l.prioridade === prioridade ? { ...l, [campo]: e.target.value } : l)));
  const problema = (l) => {
    const a = Number(l.primeiraRespostaHoras);
    const b = Number(l.resolucaoHoras);
    if (!(a > 0) || !(b > 0)) return 'Informe horas maiores que zero.';
    if (b < a) return 'A solução deve ser ≥ 1ª resposta.';
    return '';
  };

  const salvar = async (e) => {
    e.preventDefault();
    if (linhas.some(problema)) return setFalha('Corrija as prioridades destacadas.');
    setSalvando(true);
    setFalha('');
    try {
      const corpo = linhas.map((l) => ({
        prioridade: l.prioridade,
        primeiraRespostaHoras: Number(l.primeiraRespostaHoras),
        resolucaoHoras: Number(l.resolucaoHoras),
        descricao: l.descricao.trim(),
      }));
      definirDados(await put('/configuracoes/sla', corpo));
      avisar('SLA atualizado. Vale para os chamados abertos a partir de agora.');
    } catch (err) {
      setFalha(err.message);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form className="cartao formulario" onSubmit={salvar} noValidate aria-labelledby="titulo-sla">
      <h2 id="titulo-sla">
        <Gauge size={18} aria-hidden="true" /> Prazos de SLA por prioridade
      </h2>
      <p className="campo-ajuda">
        Horas úteis. Categorias podem ter prazos próprios (Administração › Categorias). Mudanças não alteram prazos já calculados: valem para os próximos chamados. A
        descrição aparece para quem abre o chamado, ao escolher a prioridade.
      </p>
      {falha && <Alerta tipo="erro">{falha}</Alerta>}
      <div className="tabela-rolagem">
        <table className="tabela tabela-formulario tabela-responsiva">
          <thead>
            <tr>
              <th scope="col">Prioridade</th>
              <th scope="col">1ª resposta (h)</th>
              <th scope="col">Solução (h)</th>
              <th scope="col">Quando usar (dica na abertura)</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const erroLinha = problema(l);
              return (
                <tr key={l.prioridade}>
                  <th scope="row">
                    <ChipPrioridade prioridade={l.prioridade} />
                  </th>
                  <td data-rotulo="1ª resposta (h)">
                    <input
                      type="number"
                      min="0.25"
                      step="0.25"
                      inputMode="decimal"
                      aria-label={`1ª resposta em horas, ${l.rotulo}`}
                      aria-invalid={erroLinha ? 'true' : undefined}
                      value={l.primeiraRespostaHoras}
                      onChange={alterar(l.prioridade, 'primeiraRespostaHoras')}
                    />
                  </td>
                  <td data-rotulo="Solução (h)">
                    <input
                      type="number"
                      min="0.25"
                      step="0.25"
                      inputMode="decimal"
                      aria-label={`Solução em horas, ${l.rotulo}`}
                      aria-invalid={erroLinha ? 'true' : undefined}
                      value={l.resolucaoHoras}
                      onChange={alterar(l.prioridade, 'resolucaoHoras')}
                    />
                    {erroLinha && <div className="campo-erro">{erroLinha}</div>}
                  </td>
                  <td data-rotulo="Quando usar" className="celula-larga">
                    <textarea rows={2} aria-label={`Descrição da prioridade ${l.rotulo}`} maxLength={300} value={l.descricao} onChange={alterar(l.prioridade, 'descricao')} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="formulario-acoes">
        <Botao type="submit" icone={Save} carregando={salvando}>
          Salvar prazos
        </Botao>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Feriados                                                            */
/* ------------------------------------------------------------------ */

function CartaoFeriados() {
  const avisar = useAvisos();
  const { dados, erro, recarregar, definirDados } = usarDados((sinal) => api('/configuracoes/feriados', { sinal }), []);
  const anoAtual = Number(hojeIso().slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const [novo, setNovo] = useState({ data: '', descricao: '' });
  const [falha, setFalha] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [mostrarPassados, setMostrarPassados] = useState(false);

  const gerar = async () => {
    setOcupado('gerar');
    try {
      const r = await post('/configuracoes/feriados/gerar', { ano: Number(ano) });
      definirDados(r.feriados);
      avisar(r.incluidos ? `${r.incluidos} feriado(s) nacionais de ${ano} incluídos.` : `Os feriados nacionais de ${ano} já estavam cadastrados.`, r.incluidos ? 'sucesso' : 'info');
    } catch (err) {
      avisar(err.message, 'erro');
    } finally {
      setOcupado('');
    }
  };

  const adicionar = async (e) => {
    e.preventDefault();
    if (!novo.data) return setFalha('Informe a data.');
    if (novo.descricao.trim().length < 3) return setFalha('Informe a descrição (ex.: Aniversário da cidade).');
    setFalha('');
    setOcupado('adicionar');
    try {
      definirDados(await post('/configuracoes/feriados', { data: novo.data, descricao: novo.descricao.trim() }));
      setNovo({ data: '', descricao: '' });
      avisar('Feriado incluído.');
    } catch (err) {
      setFalha(err.message);
    } finally {
      setOcupado('');
    }
  };

  const remover = async (f) => {
    if (!window.confirm(`Remover o feriado de ${dataIso(f.data)} (${f.descricao})?`)) return;
    setOcupado(f.data);
    try {
      definirDados(await excluir(`/configuracoes/feriados/${f.data}`));
      avisar('Feriado removido.');
    } catch (err) {
      avisar(err.message, 'erro');
    } finally {
      setOcupado('');
    }
  };

  const hoje = hojeIso();
  const lista = (dados ?? []).filter((f) => mostrarPassados || f.data >= hoje);

  return (
    <section className="cartao" aria-labelledby="titulo-feriados">
      <h2 id="titulo-feriados">
        <CalendarClock size={18} aria-hidden="true" /> Feriados
      </h2>
      <p className="campo-ajuda">Dias sem expediente: não contam no SLA. Inclua os nacionais com um clique e acrescente os estaduais, municipais e pontes da empresa.</p>
      <div className="linha-acoes">
        <label className="filtro">
          <span>Ano</span>
          <input type="number" min="2020" max="2100" value={ano} onChange={(e) => setAno(e.target.value)} className="campo-ano" />
        </label>
        <Botao variante="secundario" icone={CalendarPlus} carregando={ocupado === 'gerar'} onClick={gerar}>
          Incluir feriados nacionais
        </Botao>
      </div>
      <form className="linha-acoes" onSubmit={adicionar} noValidate>
        <label className="filtro">
          <span>Data</span>
          <input type="date" value={novo.data} onChange={(e) => setNovo((x) => ({ ...x, data: e.target.value }))} />
        </label>
        <label className="filtro filtro-largo">
          <span>Descrição</span>
          <input value={novo.descricao} maxLength={120} onChange={(e) => setNovo((x) => ({ ...x, descricao: e.target.value }))} placeholder="Ex.: Aniversário de São Paulo" />
        </label>
        <Botao type="submit" icone={Plus} carregando={ocupado === 'adicionar'}>
          Incluir
        </Botao>
      </form>
      {falha && <Alerta tipo="erro">{falha}</Alerta>}
      {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
      {!dados && !erro && <Carregando />}
      {dados && (
        <>
          <label className="opcao opcao-inline">
            <input type="checkbox" checked={mostrarPassados} onChange={(e) => setMostrarPassados(e.target.checked)} />
            <span>Mostrar feriados passados</span>
          </label>
          {lista.length === 0 ? (
            <p className="grafico-vazio">Nenhum feriado futuro cadastrado.</p>
          ) : (
            <ul className="lista-feriados">
              {lista.map((f) => (
                <li key={f.data}>
                  <time dateTime={f.data}>{dataIso(f.data)}</time>
                  <span className="texto-suave">{DIAS_SEMANA[new Date(`${f.data}T12:00:00Z`).getUTCDay()]}</span>
                  <span>{f.descricao}</span>
                  <button type="button" className="botao-icone" aria-label={`Remover ${f.descricao}`} disabled={ocupado === f.data} onClick={() => remover(f)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export default function Configuracoes() {
  return (
    <div className="pagina">
      <CabecalhoPagina titulo="SLA e expediente" subtitulo="Regras de prazo usadas em todos os chamados, no painel e nas exportações." />
      <CartaoSla />
      <div className="grade-2-cartoes">
        <CartaoExpediente />
        <CartaoFeriados />
      </div>
    </div>
  );
}
