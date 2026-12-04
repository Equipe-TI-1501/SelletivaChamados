import { useState } from 'react';
import { Link } from 'react-router';
import { ChartColumn, Copy, Database, FileSpreadsheet, FileText, History, Table2 } from 'lucide-react';
import { api, consulta, urlApi } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { useSessao } from '../sessao.jsx';
import { usarDados } from '../usarDados.js';
import { ORIGENS, PRIORIDADES, STATUS, hojeIso, somarDiasIso } from '../formatos.js';
import { Alerta, CabecalhoPagina, Campo, Carregando, ErroCarga } from '../componentes/ui.jsx';

const FORMATOS = [
  {
    chave: 'xlsx',
    titulo: 'Excel completo',
    descricao: 'Planilha com as abas Chamados, Histórico de status e Indicadores (SLA, tempos, por departamento, categoria e responsável).',
    icone: FileSpreadsheet,
    parametros: { formato: 'xlsx' },
    arquivo: '.xlsx',
  },
  {
    chave: 'pdf',
    titulo: 'Relatório em PDF',
    descricao: 'Resumo para reuniões: indicadores, SLA e a lista de chamados com os filtros aplicados.',
    icone: FileText,
    parametros: { formato: 'pdf' },
    arquivo: '.pdf',
  },
  {
    chave: 'csv-br',
    titulo: 'CSV para Excel',
    descricao: 'Separador ";" e vírgula decimal: abre direto no Excel em português.',
    icone: Table2,
    parametros: { formato: 'csv', separador: 'br' },
    arquivo: '.csv',
  },
  {
    chave: 'csv-intl',
    titulo: 'CSV para Power BI',
    descricao: 'Separador ",", ponto decimal, 1/0 e cabeçalhos técnicos sem acento: o mais fácil de importar no Power BI.',
    icone: ChartColumn,
    parametros: { formato: 'csv', separador: 'intl' },
    arquivo: '.csv',
  },
  {
    chave: 'csv-historico',
    titulo: 'Histórico de status (CSV)',
    descricao: 'Uma linha por mudança de status, com o tempo que o chamado ficou em cada situação.',
    icone: History,
    parametros: { formato: 'csv', separador: 'intl', conteudo: 'historico' },
    arquivo: '.csv',
  },
];

function CartaoPowerBi() {
  const avisar = useAvisos();
  const { dados, erro, carregando, recarregar } = usarDados((sinal) => api('/relatorios/powerbi', { sinal }), []);
  const copiar = async (texto) => {
    try {
      await navigator.clipboard.writeText(texto);
      avisar('Copiado.', 'info', 2000);
    } catch {
      avisar('Não foi possível copiar. Selecione o texto e copie manualmente.', 'erro');
    }
  };
  return (
    <section className="cartao" aria-labelledby="titulo-powerbi">
      <h2 id="titulo-powerbi">
        <Database size={18} aria-hidden="true" /> Conectar o Power BI direto no banco
      </h2>
      <p>
        Para painéis que se atualizam sozinhos, conecte o Power BI às views de análise do SQL Server em vez de importar arquivos. As views já trazem datas no
        horário de Brasília, tempos em horas úteis e os indicadores de SLA.
      </p>
      {carregando && !dados && <Carregando />}
      {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
      {dados && (
        <>
          <dl className="lista-detalhes lista-copiavel">
            <div className="linha-detalhe">
              <dt>Servidor</dt>
              <dd>
                <code>{dados.servidor}</code>
                <button type="button" className="botao-icone" aria-label="Copiar servidor" onClick={() => copiar(dados.servidor)}>
                  <Copy size={14} aria-hidden="true" />
                </button>
              </dd>
            </div>
            <div className="linha-detalhe">
              <dt>Banco de dados</dt>
              <dd>
                <code>{dados.banco}</code>
                <button type="button" className="botao-icone" aria-label="Copiar nome do banco" onClick={() => copiar(dados.banco)}>
                  <Copy size={14} aria-hidden="true" />
                </button>
              </dd>
            </div>
          </dl>
          <ul className="lista-views">
            {dados.views.map((v) => (
              <li key={v.nome}>
                <code>{v.nome}</code>
                <span>{v.descricao}</span>
              </li>
            ))}
          </ul>
          <ol className="passos">
            <li>
              No Power BI Desktop: <strong>Obter dados › SQL Server</strong>.
            </li>
            <li>Informe o servidor e o banco acima. Modo de conectividade: <strong>Importar</strong> (atualização agendada) ou DirectQuery.</li>
            <li>
              Entre com o login somente leitura do Power BI (criado pelo script <code>scripts/sql/02-permissoes-power-bi.sql</code>): ele só enxerga essas
              duas views.
            </li>
            <li>
              Marque as views e carregue. Com os campos <code>ProgressoPlanner</code>, <code>Departamento</code> e <code>SlaResolucaoCumprido</code> dá para refazer os
              gráficos do Planner e ir além.
            </li>
          </ol>
          <p className="texto-suave">
            Passo a passo completo e dicionário de campos: <code>{dados.documentacao}</code>.
          </p>
        </>
      )}
    </section>
  );
}

export default function Relatorios() {
  const { ehAdmin } = useSessao();
  const hoje = hojeIso();
  const [filtros, setFiltros] = useState({ de: somarDiasIso(hoje, -29), ate: hoje, status: '', departamentoId: '', categoriaId: '', prioridade: '', origem: '' });
  const cadastros = usarDados(
    async (sinal) => {
      const [departamentos, categorias] = await Promise.all([
        api('/cadastros/departamentos', { sinal }),
        api(`/cadastros/categorias${consulta({ departamentoId: filtros.departamentoId })}`, { sinal }),
      ]);
      return { departamentos, categorias };
    },
    [filtros.departamentoId],
  );
  const alterar = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value, ...(campo === 'departamentoId' ? { categoriaId: '' } : {}) }));
  const atalho = (dias) => setFiltros((f) => ({ ...f, de: dias ? somarDiasIso(hoje, -(dias - 1)) : '', ate: dias ? hoje : '' }));
  const periodoInvalido = filtros.de && filtros.ate && filtros.de > filtros.ate;

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Relatórios e exportação"
        subtitulo="Os mesmos dados que antes eram copiados para o Planner, prontos para Excel e Power BI."
        acoes={
          <Link to="/painel" className="botao botao-secundario">
            <ChartColumn size={16} aria-hidden="true" />
            <span>Abrir o painel</span>
          </Link>
        }
      />

      <section className="cartao" aria-labelledby="titulo-filtros">
        <h2 id="titulo-filtros">1. Escolha os chamados</h2>
        <p className="texto-suave">Período pela data de abertura. Deixe em branco para exportar tudo. Técnicos exportam apenas os departamentos que atendem.</p>
        <div className="atalhos-periodo" role="group" aria-label="Atalhos de período">
          {[
            [7, '7 dias'],
            [30, '30 dias'],
            [90, '90 dias'],
            [365, '12 meses'],
            [0, 'Tudo'],
          ].map(([dias, rotulo]) => (
            <button key={rotulo} type="button" className="botao botao-fantasma botao-pequeno" onClick={() => atalho(dias)}>
              {rotulo}
            </button>
          ))}
        </div>
        <div className="grade-filtros">
          <Campo rotulo="Abertos de" erro={periodoInvalido ? 'A data inicial é depois da final.' : undefined}>
            <input type="date" value={filtros.de} max={hoje} onChange={alterar('de')} />
          </Campo>
          <Campo rotulo="Até">
            <input type="date" value={filtros.ate} max={hoje} onChange={alterar('ate')} />
          </Campo>
          <Campo rotulo="Situação">
            <select value={filtros.status} onChange={alterar('status')}>
              <option value="">Todas</option>
              <option value="ABERTOS">Em aberto</option>
              <option value="FINALIZADOS">Finalizados</option>
              {Object.entries(STATUS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Departamento">
            <select value={filtros.departamentoId} onChange={alterar('departamentoId')}>
              <option value="">Todos</option>
              {cadastros.dados?.departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Categoria">
            <select value={filtros.categoriaId} onChange={alterar('categoriaId')}>
              <option value="">Todas</option>
              {cadastros.dados?.categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {filtros.departamentoId ? c.nome : `${c.departamentoNome} › ${c.nome}`}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Prioridade">
            <select value={filtros.prioridade} onChange={alterar('prioridade')}>
              <option value="">Todas</option>
              {Object.entries(PRIORIDADES).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Origem">
            <select value={filtros.origem} onChange={alterar('origem')}>
              <option value="">Todas</option>
              {Object.entries(ORIGENS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      </section>

      <section className="cartao" aria-labelledby="titulo-formatos">
        <h2 id="titulo-formatos">2. Baixe no formato que precisar</h2>
        {periodoInvalido && <Alerta tipo="aviso">Corrija o período para liberar os downloads.</Alerta>}
        <ul className="grade-formatos">
          {FORMATOS.map((f) => (
            <li key={f.chave}>
              <a
                className={periodoInvalido ? 'formato desabilitado' : 'formato'}
                href={periodoInvalido ? undefined : urlApi(`/relatorios/exportar${consulta({ ...filtros, ...f.parametros })}`)}
                aria-disabled={periodoInvalido || undefined}
              >
                <f.icone size={24} aria-hidden="true" />
                <span className="formato-titulo">
                  {f.titulo} <small>{f.arquivo}</small>
                </span>
                <span className="formato-descricao">{f.descricao}</span>
              </a>
            </li>
          ))}
        </ul>
        <Alerta tipo="info" className="alerta-compacto">
          A coluna <strong>Progresso (Planner)</strong> usa os mesmos grupos do Planner (Não iniciado, Em andamento, Atrasado, Concluído). As demais colunas trazem o
          que o Planner não tem: SLA de 1ª resposta e de solução, tempos em horas úteis, setor do solicitante, origem e número do chamado na WTI.
        </Alerta>
      </section>

      {ehAdmin && <CartaoPowerBi />}
    </div>
  );
}
