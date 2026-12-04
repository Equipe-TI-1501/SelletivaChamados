import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Building2, CirclePlus, Pencil, Save, Search } from 'lucide-react';
import { api, consulta, post, put } from '../../api.js';
import { useAvisos } from '../../avisos.jsx';
import { usarDados } from '../../usarDados.js';
import { numero } from '../../formatos.js';
import { Alerta, Botao, CabecalhoPagina, Campo, Carregando, ErroCarga, Modal, Vazio, erroDoCampo } from '../../componentes/ui.jsx';

const VAZIO = { nome: '', descricao: '', emailNotificacao: '', plannerPlanId: '', plannerBucketId: '', ativo: true };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Busca planos e buckets de um grupo do Microsoft 365 (requer o app do Entra ID configurado). */
function BuscaPlanner({ planoId, bucketId, onEscolher }) {
  const [grupoId, setGrupoId] = useState('');
  const [planos, setPlanos] = useState(null);
  const [erro, setErro] = useState('');
  const [buscando, setBuscando] = useState(false);

  const buscar = async () => {
    setBuscando(true);
    setErro('');
    try {
      setPlanos(await api(`/integracoes/planner/planos${consulta({ grupoId: grupoId.trim() })}`));
    } catch (falha) {
      setErro(falha.message);
      setPlanos(null);
    } finally {
      setBuscando(false);
    }
  };

  const plano = planos?.find((p) => p.id === planoId);
  return (
    <div className="busca-planner">
      <div className="campo-com-botao">
        <Campo rotulo="ID do grupo do Microsoft 365" dica="O grupo (equipe do Teams) dono do plano. No Planner: ... › Membros do plano › o grupo; o ID está no Entra ID ou na URL do Teams.">
          <input value={grupoId} onChange={(e) => setGrupoId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" spellCheck={false} />
        </Campo>
        <Botao variante="secundario" icone={Search} carregando={buscando} disabled={grupoId.trim().length < 36} onClick={buscar}>
          Buscar planos
        </Botao>
      </div>
      {erro && <Alerta tipo="erro">{erro}</Alerta>}
      {planos && planos.length === 0 && <Alerta tipo="aviso">Nenhum plano encontrado neste grupo.</Alerta>}
      {planos && planos.length > 0 && (
        <div className="grade-2">
          <Campo rotulo="Plano">
            <select value={planoId} onChange={(e) => onEscolher(e.target.value, '')}>
              <option value="">Selecione…</option>
              {planos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titulo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Bucket">
            <select value={bucketId} onChange={(e) => onEscolher(planoId, e.target.value)} disabled={!plano}>
              <option value="">Primeiro bucket do plano</option>
              {plano?.buckets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                </option>
              ))}
            </select>
          </Campo>
        </div>
      )}
    </div>
  );
}

function FormDepartamento({ departamento, onFechar, onSalvo }) {
  const avisar = useAvisos();
  const novo = !departamento?.id;
  const [f, setF] = useState(VAZIO);
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!departamento) return;
    setErro(null);
    setF(
      novo
        ? VAZIO
        : {
            nome: departamento.nome,
            descricao: departamento.descricao ?? '',
            emailNotificacao: departamento.emailNotificacao ?? '',
            plannerPlanId: departamento.plannerPlanId ?? '',
            plannerBucketId: departamento.plannerBucketId ?? '',
            ativo: departamento.ativo,
          },
    );
  }, [departamento, novo]);

  const alterar = (campo) => (e) => setF((x) => ({ ...x, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const salvar = async (e) => {
    e.preventDefault();
    const campos = {};
    if (f.nome.trim().length < 2) campos.nome = 'Informe o nome do departamento.';
    if (f.emailNotificacao.trim() && !EMAIL.test(f.emailNotificacao.trim())) campos.emailNotificacao = 'E-mail inválido.';
    if (Object.keys(campos).length) return setErro({ message: 'Verifique os campos destacados.', campos });
    setSalvando(true);
    setErro(null);
    const corpo = {
      nome: f.nome.trim(),
      descricao: f.descricao.trim() || null,
      emailNotificacao: f.emailNotificacao.trim() || null,
      plannerPlanId: f.plannerPlanId.trim() || null,
      plannerBucketId: f.plannerBucketId.trim() || null,
      ativo: f.ativo,
    };
    try {
      if (novo) await post('/cadastros/departamentos', corpo);
      else await put(`/cadastros/departamentos/${departamento.id}`, corpo);
      avisar(novo ? 'Departamento criado. Agora cadastre as categorias e a equipe.' : 'Departamento atualizado.');
      onSalvo();
    } catch (falha) {
      setErro(falha);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      aberto={Boolean(departamento)}
      titulo={novo ? 'Novo departamento' : `Editar departamento: ${departamento?.nome ?? ''}`}
      onFechar={onFechar}
      largura={680}
      rodape={
        <>
          <Botao variante="fantasma" onClick={onFechar}>
            Cancelar
          </Botao>
          <Botao type="submit" form="form-departamento" icone={Save} carregando={salvando}>
            Salvar
          </Botao>
        </>
      }
    >
      <form id="form-departamento" className="formulario" onSubmit={salvar} noValidate>
        {erro && <Alerta tipo="erro">{erro.message}</Alerta>}
        <Campo rotulo="Nome" obrigatorio erro={erroDoCampo(erro, 'nome')}>
          <input name="nome" value={f.nome} onChange={alterar('nome')} maxLength={100} placeholder="Ex.: Infraestrutura" />
        </Campo>
        <Campo rotulo="Descrição" ajuda="Aparece para quem abre o chamado, para ajudar a escolher o departamento certo." erro={erroDoCampo(erro, 'descricao')}>
          <textarea name="descricao" rows={2} value={f.descricao} onChange={alterar('descricao')} maxLength={500} />
        </Campo>
        <Campo
          rotulo="E-mail de notificação da equipe"
          dica="Caixa ou lista do time. Recebe um aviso a cada chamado novo, além dos técnicos do departamento."
          erro={erroDoCampo(erro, 'emailNotificacao')}
        >
          <input name="emailNotificacao" type="email" value={f.emailNotificacao} onChange={alterar('emailNotificacao')} maxLength={254} placeholder="infra@selletiva.com.br" />
        </Campo>

        <fieldset className="grupo-campos">
          <legend>Microsoft Planner (opcional)</legend>
          <p className="campo-ajuda">
            Com um plano definido, cada chamado do departamento vira uma tarefa no Planner e é atualizado sozinho: acaba a cópia manual da WTI para o Planner.
          </p>
          <BuscaPlanner
            planoId={f.plannerPlanId}
            bucketId={f.plannerBucketId}
            onEscolher={(plano, bucket) => setF((x) => ({ ...x, plannerPlanId: plano, plannerBucketId: bucket }))}
          />
          <div className="grade-2">
            <Campo rotulo="ID do plano" erro={erroDoCampo(erro, 'plannerPlanId')}>
              <input value={f.plannerPlanId} onChange={alterar('plannerPlanId')} maxLength={100} spellCheck={false} />
            </Campo>
            <Campo rotulo="ID do bucket" erro={erroDoCampo(erro, 'plannerBucketId')}>
              <input value={f.plannerBucketId} onChange={alterar('plannerBucketId')} maxLength={100} spellCheck={false} placeholder="primeiro bucket" />
            </Campo>
          </div>
        </fieldset>

        {!novo && (
          <label className="opcao">
            <input type="checkbox" checked={f.ativo} onChange={alterar('ativo')} />
            <span>
              <strong>Ativo</strong>
              <small>Departamentos inativos somem da abertura de chamados, mas continuam nos relatórios.</small>
            </span>
          </label>
        )}
      </form>
    </Modal>
  );
}

export default function Departamentos() {
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [edicao, setEdicao] = useState(null);
  const { dados, erro, carregando, recarregar } = usarDados((sinal) => api('/cadastros/departamentos?todos=1', { sinal }), []);
  const lista = (dados ?? []).filter((d) => mostrarInativos || d.ativo);

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Departamentos"
        subtitulo="Áreas que atendem chamados. Cada departamento tem as suas categorias e a sua equipe."
        acoes={
          <Botao icone={CirclePlus} onClick={() => setEdicao({})}>
            Novo departamento
          </Botao>
        }
      />
      <section className={carregando && dados ? 'cartao atualizando' : 'cartao'}>
        <div className="filtros-inline">
          <label className="opcao opcao-inline">
            <input type="checkbox" checked={mostrarInativos} onChange={(e) => setMostrarInativos(e.target.checked)} />
            <span>Mostrar inativos</span>
          </label>
          <span className="texto-suave">
            A equipe de cada departamento é definida em <Link to="/admin/usuarios">Usuários</Link>.
          </span>
        </div>
        {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
        {!dados && !erro && <Carregando />}
        {dados && lista.length === 0 && <Vazio icone={Building2} titulo="Nenhum departamento cadastrado" />}
        {lista.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela tabela-responsiva">
              <thead>
                <tr>
                  <th scope="col">Departamento</th>
                  <th scope="col">E-mail da equipe</th>
                  <th scope="col" className="numerica">
                    Categorias
                  </th>
                  <th scope="col" className="numerica">
                    Equipe
                  </th>
                  <th scope="col" className="numerica">
                    Em aberto
                  </th>
                  <th scope="col">Planner</th>
                  <th scope="col">Situação</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.id} className={d.ativo ? undefined : 'linha-inativa'}>
                    <td data-rotulo="Departamento">
                      <strong>{d.nome}</strong>
                      {d.descricao && <span className="texto-suave quebra">{d.descricao}</span>}
                    </td>
                    <td data-rotulo="E-mail da equipe">{d.emailNotificacao || <span className="texto-suave">—</span>}</td>
                    <td data-rotulo="Categorias" className="numerica">
                      {numero(d.qtdCategorias)}
                    </td>
                    <td data-rotulo="Equipe" className="numerica">
                      {numero(d.qtdEquipe)}
                    </td>
                    <td data-rotulo="Em aberto" className="numerica">
                      {d.qtdAbertos ? <Link to={`/chamados?escopo=equipe&status=ABERTOS&departamentoId=${d.id}`}>{numero(d.qtdAbertos)}</Link> : '0'}
                    </td>
                    <td data-rotulo="Planner">{d.plannerPlanId ? 'Integrado' : <span className="texto-suave">—</span>}</td>
                    <td data-rotulo="Situação">{d.ativo ? 'Ativo' : <span className="texto-suave">Inativo</span>}</td>
                    <td className="celula-acoes">
                      <Botao variante="fantasma" tamanho="pequeno" icone={Pencil} onClick={() => setEdicao(d)} aria-label={`Editar ${d.nome}`}>
                        Editar
                      </Botao>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <FormDepartamento
        departamento={edicao}
        onFechar={() => setEdicao(null)}
        onSalvo={() => {
          setEdicao(null);
          recarregar();
        }}
      />
    </div>
  );
}
