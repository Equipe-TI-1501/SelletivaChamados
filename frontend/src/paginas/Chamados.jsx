import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { CirclePlus, Download, FileSpreadsheet, FileText, Inbox, Mail, Search, SlidersHorizontal, UserCheck, Users, X } from 'lucide-react';
import { api, consulta, urlApi } from '../api.js';
import { useSessao } from '../sessao.jsx';
import { usarDados } from '../usarDados.js';
import { ORIGENS, PRIORIDADES, STATUS, dataHora, relativo } from '../formatos.js';
import { Abas, CabecalhoPagina, Carregando, ChipAtrasado, ChipPrioridade, ChipStatus, ErroCarga, Paginacao, SituacaoSla, Vazio } from '../componentes/ui.jsx';

const TAMANHO = 20;
const FILTROS = ['escopo', 'status', 'prioridade', 'departamentoId', 'categoriaId', 'responsavelId', 'origem', 'atrasados', 'de', 'ate', 'busca', 'ordenar'];

const OPCOES_STATUS = [
  { valor: 'ABERTOS', rotulo: 'Em aberto (todos)' },
  { valor: 'FINALIZADOS', rotulo: 'Finalizados' },
  ...Object.entries(STATUS).map(([valor, rotulo]) => ({ valor, rotulo })),
];
const ORDENACOES = [
  { valor: 'recentes', rotulo: 'Mais recentes' },
  { valor: 'prazo', rotulo: 'Prazo mais próximo' },
  { valor: 'prioridade', rotulo: 'Prioridade' },
  { valor: 'atualizados', rotulo: 'Atualizados recentemente' },
  { valor: 'antigos', rotulo: 'Mais antigos' },
];

function MenuExportar({ filtros }) {
  const [aberto, setAberto] = useState(false);
  const base = { ...filtros, pagina: undefined };
  const opcoes = [
    { formato: 'xlsx', rotulo: 'Excel (.xlsx)', icone: FileSpreadsheet },
    { formato: 'csv', separador: 'br', rotulo: 'CSV para Excel', icone: FileSpreadsheet },
    { formato: 'csv', separador: 'intl', rotulo: 'CSV para Power BI', icone: FileSpreadsheet },
    { formato: 'pdf', rotulo: 'Relatório em PDF', icone: FileText },
  ];
  return (
    <div className="menu-acoes">
      <button type="button" className="botao botao-secundario" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <Download size={16} aria-hidden="true" />
        <span>Exportar</span>
      </button>
      {aberto && (
        <div className="menu-suspenso" role="menu" onMouseLeave={() => setAberto(false)}>
          <span className="menu-suspenso-nota">Usa os filtros atuais da lista</span>
          {opcoes.map((o) => (
            <a key={o.rotulo} role="menuitem" href={urlApi(`/relatorios/exportar${consulta({ ...base, formato: o.formato, separador: o.separador })}`)} onClick={() => setAberto(false)}>
              <o.icone size={16} aria-hidden="true" /> {o.rotulo}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Chamados() {
  const { usuario, ehEquipe } = useSessao();
  const navegar = useNavigate();
  const [parametros, setParametros] = useSearchParams();
  const [maisFiltros, setMaisFiltros] = useState(false);

  // Padrões: a equipe abre na fila em aberto, ordenada pelo prazo; o usuário vê todos os seus chamados
  const filtros = useMemo(() => {
    const f = Object.fromEntries(FILTROS.map((k) => [k, parametros.get(k) ?? '']));
    if (!parametros.has('escopo')) f.escopo = ehEquipe ? 'equipe' : 'meus';
    if (!parametros.has('status')) f.status = ehEquipe && f.escopo !== 'meus' ? 'ABERTOS' : '';
    if (!parametros.has('ordenar')) f.ordenar = ehEquipe && f.escopo !== 'meus' ? 'prazo' : 'recentes';
    return f;
  }, [parametros, ehEquipe]);
  const pagina = Number(parametros.get('pagina')) || 1;

  const [busca, setBusca] = useState(filtros.busca);
  useEffect(() => setBusca(filtros.busca), [filtros.busca]);
  useEffect(() => {
    if (busca === filtros.busca) return undefined;
    const t = window.setTimeout(() => alterar({ busca }), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

  const chave = `${JSON.stringify(filtros)}|${pagina}`;
  const { dados, erro, carregando, recarregar } = usarDados((sinal) => api(`/chamados${consulta({ ...filtros, pagina, tamanho: TAMANHO })}`, { sinal }), [chave]);

  const cadastros = usarDados(
    async (sinal) => {
      if (!ehEquipe) return { departamentos: [], categorias: [], equipe: [] };
      const [departamentos, categorias, equipe] = await Promise.all([
        api('/cadastros/departamentos', { sinal }),
        api(`/cadastros/categorias${consulta({ departamentoId: filtros.departamentoId })}`, { sinal }),
        filtros.departamentoId ? api(`/cadastros/departamentos/${filtros.departamentoId}/equipe`, { sinal }) : Promise.resolve([]),
      ]);
      return { departamentos, categorias, equipe };
    },
    [ehEquipe, filtros.departamentoId],
  );

  function alterar(mudancas) {
    const novo = new URLSearchParams(parametros);
    for (const [k, v] of Object.entries(mudancas)) {
      if (v === '' || v === undefined || v === null || v === false) novo.delete(k);
      else novo.set(k, v === true ? '1' : String(v));
    }
    if (!('pagina' in mudancas)) novo.delete('pagina');
    setParametros(novo, { replace: true });
  }

  const trocarEscopo = (escopo) => {
    const novo = new URLSearchParams();
    novo.set('escopo', escopo);
    setParametros(novo);
  };

  const filtrosAvancadosAtivos = ['prioridade', 'departamentoId', 'categoriaId', 'responsavelId', 'origem', 'de', 'ate', 'atrasados'].filter((k) => filtros[k]).length;
  const limpar = () => {
    const novo = new URLSearchParams();
    novo.set('escopo', filtros.escopo);
    setParametros(novo);
  };

  const abasEquipe = [
    { valor: 'equipe', rotulo: 'Fila da equipe', icone: Users },
    { valor: 'atribuidos', rotulo: 'Atribuídos a mim', icone: UserCheck },
    { valor: 'meus', rotulo: 'Abertos por mim', icone: Inbox },
  ];

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo={ehEquipe ? 'Chamados' : 'Meus chamados'}
        subtitulo={ehEquipe ? 'Acompanhe a fila, os prazos de SLA e o andamento de cada atendimento.' : `Olá, ${usuario.nome.split(' ')[0]}! Aqui estão os chamados que você abriu.`}
        acoes={
          <>
            {ehEquipe && <MenuExportar filtros={filtros} />}
            <Link to="/chamados/novo" className="botao botao-primario">
              <CirclePlus size={16} aria-hidden="true" />
              <span>Abrir chamado</span>
            </Link>
          </>
        }
      />

      {ehEquipe && <Abas rotulo="Escopo da lista" abas={abasEquipe} valor={filtros.escopo} onMudar={trocarEscopo} />}

      <section className="filtros" aria-label="Filtros">
        <div className="filtros-linha">
          <label className="busca">
            <Search size={16} aria-hidden="true" />
            <span className="visualmente-oculto">Buscar</span>
            <input type="search" placeholder="Buscar por nº, título, descrição ou solicitante" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <label className="filtro">
            <span>Situação</span>
            <select value={filtros.status || 'TODOS'} onChange={(e) => alterar({ status: e.target.value })}>
              <option value="TODOS">Todas</option>
              {OPCOES_STATUS.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo}
                </option>
              ))}
            </select>
          </label>
          <label className="filtro">
            <span>Ordenar por</span>
            <select value={filtros.ordenar} onChange={(e) => alterar({ ordenar: e.target.value })}>
              {ORDENACOES.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.rotulo}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="botao botao-fantasma" aria-expanded={maisFiltros} onClick={() => setMaisFiltros((v) => !v)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Mais filtros{filtrosAvancadosAtivos ? ` (${filtrosAvancadosAtivos})` : ''}</span>
          </button>
          {(filtrosAvancadosAtivos > 0 || filtros.busca) && (
            <button type="button" className="botao botao-fantasma" onClick={limpar}>
              <X size={16} aria-hidden="true" />
              <span>Limpar</span>
            </button>
          )}
        </div>
        {maisFiltros && (
          <div className="filtros-linha filtros-avancados">
            <label className="filtro">
              <span>Prioridade</span>
              <select value={filtros.prioridade} onChange={(e) => alterar({ prioridade: e.target.value })}>
                <option value="">Todas</option>
                {Object.entries(PRIORIDADES).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </label>
            {ehEquipe && (
              <>
                <label className="filtro">
                  <span>Departamento</span>
                  <select value={filtros.departamentoId} onChange={(e) => alterar({ departamentoId: e.target.value, categoriaId: '', responsavelId: '' })}>
                    <option value="">Todos</option>
                    {cadastros.dados?.departamentos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="filtro">
                  <span>Categoria</span>
                  <select value={filtros.categoriaId} onChange={(e) => alterar({ categoriaId: e.target.value })}>
                    <option value="">Todas</option>
                    {cadastros.dados?.categorias.map((c) => (
                      <option key={c.id} value={c.id}>
                        {filtros.departamentoId ? c.nome : `${c.departamentoNome} › ${c.nome}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="filtro">
                  <span>Responsável</span>
                  <select value={filtros.responsavelId} onChange={(e) => alterar({ responsavelId: e.target.value })}>
                    <option value="">Qualquer</option>
                    <option value="nenhum">Sem responsável</option>
                    <option value={usuario.id}>Eu</option>
                    {cadastros.dados?.equipe
                      .filter((m) => m.id !== usuario.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            )}
            <label className="filtro">
              <span>Origem</span>
              <select value={filtros.origem} onChange={(e) => alterar({ origem: e.target.value })}>
                <option value="">Todas</option>
                {Object.entries(ORIGENS).map(([valor, rotulo]) => (
                  <option key={valor} value={valor}>
                    {rotulo}
                  </option>
                ))}
              </select>
            </label>
            <label className="filtro">
              <span>Aberto de</span>
              <input type="date" value={filtros.de} onChange={(e) => alterar({ de: e.target.value })} />
            </label>
            <label className="filtro">
              <span>até</span>
              <input type="date" value={filtros.ate} onChange={(e) => alterar({ ate: e.target.value })} />
            </label>
            <label className="filtro-check">
              <input type="checkbox" checked={filtros.atrasados === '1'} onChange={(e) => alterar({ atrasados: e.target.checked })} />
              <span>Somente atrasados</span>
            </label>
          </div>
        )}
      </section>

      {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
      {!dados && carregando && <Carregando />}
      {dados && (
        <section className={carregando ? 'atualizando' : ''} aria-busy={carregando}>
          {dados.itens.length === 0 ? (
            <Vazio icone={Inbox} titulo="Nenhum chamado encontrado">
              {filtrosAvancadosAtivos || filtros.busca ? (
                'Ajuste ou limpe os filtros para ver mais resultados.'
              ) : ehEquipe ? (
                'A fila está vazia. Bom trabalho!'
              ) : (
                <>
                  Você ainda não abriu chamados. <Link to="/chamados/novo">Abrir o primeiro chamado</Link>.
                </>
              )}
            </Vazio>
          ) : (
            <div className="tabela-rolagem">
              <table className="tabela tabela-chamados">
                <caption className="visualmente-oculto">Lista de chamados</caption>
                <thead>
                  <tr>
                    <th scope="col">Nº</th>
                    <th scope="col">Chamado</th>
                    {ehEquipe && <th scope="col">Solicitante</th>}
                    <th scope="col">Responsável</th>
                    <th scope="col">Prioridade</th>
                    <th scope="col">Situação</th>
                    <th scope="col">Prazo de solução</th>
                    <th scope="col">Atualizado</th>
                  </tr>
                </thead>
                <tbody>
                  {dados.itens.map((c) => (
                    <tr key={c.id} className="linha-clicavel" onClick={(e) => !e.target.closest('a') && navegar(`/chamados/${c.id}`)}>
                      <td data-rotulo="Nº" className="col-numero">
                        #{c.id}
                      </td>
                      <td data-rotulo="Chamado" className="col-titulo">
                        <Link to={`/chamados/${c.id}`}>{c.titulo}</Link>
                        <span className="texto-suave">
                          {c.origem === 'EMAIL' && (
                            <span className="origem-email" title="Aberto por e-mail (Outlook)">
                              <Mail size={12} aria-hidden="true" />
                              <span className="visualmente-oculto">Aberto por e-mail. </span>
                            </span>
                          )}
                          {c.departamentoNome} › {c.categoriaNome}
                        </span>
                      </td>
                      {ehEquipe && (
                        <td data-rotulo="Solicitante">
                          {c.solicitanteNome}
                          {c.setorSolicitante && <span className="texto-suave quebra">{c.setorSolicitante}</span>}
                        </td>
                      )}
                      <td data-rotulo="Responsável">{c.responsavelNome ?? <span className="texto-suave">Não atribuído</span>}</td>
                      <td data-rotulo="Prioridade">
                        <ChipPrioridade prioridade={c.prioridade} />
                      </td>
                      <td data-rotulo="Situação">
                        <div className="chips">
                          <ChipStatus status={c.status} />
                          {c.sla?.atrasado && <ChipAtrasado />}
                        </div>
                      </td>
                      <td data-rotulo="Prazo de solução">
                        {c.status === 'CANCELADO' ? (
                          <span className="texto-suave">—</span>
                        ) : (
                          <>
                            <span className="quebra">{dataHora(c.concluidoEm ?? c.prazoResolucao)}</span>
                            <SituacaoSla situacao={c.sla?.resolucao} percentual={c.sla?.percentualConsumido} />
                          </>
                        )}
                      </td>
                      <td data-rotulo="Atualizado" title={dataHora(c.atualizadoEm)}>
                        {relativo(c.atualizadoEm)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Paginacao pagina={dados.pagina} tamanho={dados.tamanho} total={dados.total} onMudar={(p) => alterar({ pagina: p })} />
        </section>
      )}
    </div>
  );
}
