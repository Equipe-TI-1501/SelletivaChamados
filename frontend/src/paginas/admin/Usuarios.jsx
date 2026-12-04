import { useEffect, useState } from 'react';
import { Copy, KeyRound, Mail, Pencil, Save, Search, UserPlus, Users } from 'lucide-react';
import { api, consulta, post, put } from '../../api.js';
import { useAvisos } from '../../avisos.jsx';
import { useSessao } from '../../sessao.jsx';
import { usarDados } from '../../usarDados.js';
import { PERFIS, relativo } from '../../formatos.js';
import { Alerta, Avatar, Botao, CabecalhoPagina, Campo, Carregando, ErroCarga, Modal, Vazio, erroDoCampo } from '../../componentes/ui.jsx';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DESCRICAO_PERFIL = {
  USUARIO: 'Abre e acompanha os próprios chamados.',
  TECNICO: 'Atende os chamados dos departamentos marcados e vê o painel.',
  ADMIN: 'Tudo do técnico, em todos os departamentos, e a administração.',
};

/** Mostra uma senha temporária uma única vez, com botão de copiar. */
function SenhaTemporaria({ senha, email }) {
  const avisar = useAvisos();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(senha);
      avisar('Senha copiada.', 'info', 2000);
    } catch {
      avisar('Não foi possível copiar. Selecione a senha e copie manualmente.', 'erro');
    }
  };
  return (
    <Alerta tipo="sucesso" titulo="Senha temporária gerada">
      <p>
        Entregue esta senha a <strong>{email}</strong> por um canal seguro. Ela aparece só agora e será trocada no primeiro acesso.
      </p>
      <div className="senha-temporaria">
        <code>{senha}</code>
        <Botao variante="secundario" tamanho="pequeno" icone={Copy} onClick={copiar}>
          Copiar
        </Botao>
      </div>
    </Alerta>
  );
}

function SeletorDepartamentos({ departamentos, selecionados, onMudar, perfil }) {
  if (perfil === 'USUARIO') return null;
  const alternar = (id) => onMudar(selecionados.includes(id) ? selecionados.filter((x) => x !== id) : [...selecionados, id]);
  return (
    <fieldset className="grupo-campos">
      <legend>Departamentos que atende</legend>
      <p className="campo-ajuda">
        {perfil === 'TECNICO'
          ? 'O técnico só vê os chamados destes departamentos (e os que ele mesmo abrir).'
          : 'O administrador vê todos os chamados; os departamentos marcados definem em quais listas de responsáveis ele aparece.'}
      </p>
      <div className="lista-opcoes">
        {departamentos.map((d) => (
          <label key={d.id} className="opcao opcao-inline">
            <input type="checkbox" checked={selecionados.includes(d.id)} onChange={() => alternar(d.id)} />
            <span>
              {d.nome}
              {d.ativo ? '' : ' (inativo)'}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function FormUsuario({ usuario, departamentos, onFechar, onSalvo }) {
  const avisar = useAvisos();
  const { usuario: eu, configuracao } = useSessao();
  const novo = !usuario?.id;
  const [f, setF] = useState({});
  const [acesso, setAcesso] = useState('senha');
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [ocupado, setOcupado] = useState('');

  useEffect(() => {
    if (!usuario) return;
    setErro(null);
    setResultado(null);
    setAcesso(configuracao.ssoHabilitado ? 'microsoft' : 'senha');
    setF({
      nome: usuario.nome ?? '',
      email: usuario.email ?? '',
      perfil: usuario.perfil ?? 'USUARIO',
      setor: usuario.setor ?? '',
      ramal: usuario.ramal ?? '',
      ativo: usuario.ativo ?? true,
      departamentos: usuario.departamentos ?? [],
    });
  }, [usuario, configuracao.ssoHabilitado]);

  const alterar = (campo) => (e) => setF((x) => ({ ...x, [campo]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const salvar = async (e) => {
    e.preventDefault();
    const campos = {};
    if ((f.nome ?? '').trim().length < 3) campos.nome = 'Informe o nome completo.';
    if (novo && !EMAIL.test((f.email ?? '').trim())) campos.email = 'Informe um e-mail válido.';
    if (Object.keys(campos).length) return setErro({ message: 'Verifique os campos destacados.', campos });
    setSalvando(true);
    setErro(null);
    const base = {
      nome: f.nome.trim(),
      perfil: f.perfil,
      setor: f.setor.trim(),
      ramal: f.ramal.trim(),
      departamentos: f.perfil === 'USUARIO' ? [] : f.departamentos,
    };
    try {
      if (novo) {
        const r = await post('/usuarios', { ...base, email: f.email.trim(), definirSenha: acesso === 'senha', enviarConvite: acesso === 'convite' });
        if (r.senhaTemporaria || acesso === 'convite') {
          setResultado({ ...r, email: r.usuario.email });
          if (acesso === 'convite') avisar(r.conviteEnviado ? 'Usuário criado e convite enviado por e-mail.' : 'Usuário criado, mas o convite não foi enviado. Tente reenviar.', r.conviteEnviado ? 'sucesso' : 'erro');
          onSalvo(false);
        } else {
          avisar('Usuário criado. Ele entra com a conta Microsoft da Selletiva.');
          onSalvo(true);
        }
      } else {
        await put(`/usuarios/${usuario.id}`, { ...base, ativo: f.ativo });
        avisar('Usuário atualizado.');
        onSalvo(true);
      }
    } catch (falha) {
      setErro(falha);
    } finally {
      setSalvando(false);
    }
  };

  const gerarSenha = async () => {
    if (!window.confirm(`Gerar uma nova senha temporária para ${usuario.nome}? A senha atual deixa de valer e as sessões abertas são encerradas.`)) return;
    setOcupado('senha');
    try {
      const r = await post(`/usuarios/${usuario.id}/redefinir-senha`);
      setResultado({ senhaTemporaria: r.senhaTemporaria, email: usuario.email });
    } catch (falha) {
      avisar(falha.message, 'erro');
    } finally {
      setOcupado('');
    }
  };

  const enviarConvite = async () => {
    setOcupado('convite');
    try {
      await post(`/usuarios/${usuario.id}/enviar-convite`);
      avisar(`Link para definir a senha enviado para ${usuario.email}.`);
    } catch (falha) {
      avisar(falha.message, 'erro');
    } finally {
      setOcupado('');
    }
  };

  const titulo = novo ? 'Novo usuário' : `Editar usuário: ${usuario?.nome ?? ''}`;
  return (
    <Modal
      aberto={Boolean(usuario)}
      titulo={titulo}
      onFechar={onFechar}
      largura={680}
      rodape={
        resultado && novo ? (
          <Botao onClick={onFechar}>Concluir</Botao>
        ) : (
          <>
            <Botao variante="fantasma" onClick={onFechar}>
              {resultado ? 'Fechar' : 'Cancelar'}
            </Botao>
            <Botao type="submit" form="form-usuario" icone={Save} carregando={salvando}>
              Salvar
            </Botao>
          </>
        )
      }
    >
      {resultado?.senhaTemporaria && <SenhaTemporaria senha={resultado.senhaTemporaria} email={resultado.email} />}
      {resultado && novo && !resultado.senhaTemporaria && (
        <Alerta tipo={resultado.conviteEnviado ? 'sucesso' : 'aviso'} titulo={resultado.conviteEnviado ? 'Convite enviado' : 'Convite não enviado'}>
          {resultado.conviteEnviado
            ? `${resultado.email} recebeu um link para definir a senha.`
            : 'O usuário foi criado, mas o e-mail não saiu. Abra o usuário e use "Enviar link para definir senha".'}
        </Alerta>
      )}
      {!(resultado && novo) && f.perfil && (
        <form id="form-usuario" className="formulario" onSubmit={salvar} noValidate>
          {erro && <Alerta tipo="erro">{erro.message}</Alerta>}
          <div className="grade-2">
            <Campo rotulo="Nome completo" obrigatorio erro={erroDoCampo(erro, 'nome')}>
              <input name="nome" value={f.nome} onChange={alterar('nome')} maxLength={150} />
            </Campo>
            <Campo rotulo="E-mail corporativo" obrigatorio={novo} ajuda={novo ? undefined : 'O e-mail não pode ser alterado.'} erro={erroDoCampo(erro, 'email')}>
              <input name="email" type="email" value={f.email} onChange={alterar('email')} maxLength={254} disabled={!novo} placeholder="nome@selletiva.com.br" />
            </Campo>
          </div>
          <fieldset className="grupo-campos">
            <legend>Perfil de acesso</legend>
            <div className="cartoes-opcao">
              {Object.entries(PERFIS).map(([valor, rotulo]) => (
                <label key={valor} className={f.perfil === valor ? 'cartao-opcao selecionado' : 'cartao-opcao'}>
                  <input type="radio" name="perfil" value={valor} checked={f.perfil === valor} onChange={alterar('perfil')} disabled={!novo && usuario.id === eu.id} />
                  <strong>{rotulo}</strong>
                  <small>{DESCRICAO_PERFIL[valor]}</small>
                </label>
              ))}
            </div>
            {!novo && usuario.id === eu.id && <p className="campo-ajuda">Você não pode mudar o seu próprio perfil.</p>}
          </fieldset>
          <div className="grade-2">
            <Campo rotulo="Setor" erro={erroDoCampo(erro, 'setor')}>
              <input name="setor" value={f.setor} onChange={alterar('setor')} maxLength={100} />
            </Campo>
            <Campo rotulo="Ramal ou telefone" erro={erroDoCampo(erro, 'ramal')}>
              <input name="ramal" value={f.ramal} onChange={alterar('ramal')} maxLength={30} />
            </Campo>
          </div>
          <SeletorDepartamentos departamentos={departamentos} selecionados={f.departamentos} perfil={f.perfil} onMudar={(lista) => setF((x) => ({ ...x, departamentos: lista }))} />

          {novo ? (
            <fieldset className="grupo-campos">
              <legend>Como a pessoa vai entrar</legend>
              {configuracao.ssoHabilitado && (
                <label className="opcao">
                  <input type="radio" name="acesso" checked={acesso === 'microsoft'} onChange={() => setAcesso('microsoft')} />
                  <span>
                    <strong>Somente com a conta Microsoft</strong>
                    <small>Sem senha local: entra pelo botão “Entrar com a conta Microsoft”.</small>
                  </span>
                </label>
              )}
              <label className="opcao">
                <input type="radio" name="acesso" checked={acesso === 'senha'} onChange={() => setAcesso('senha')} />
                <span>
                  <strong>Gerar senha temporária</strong>
                  <small>Você recebe a senha na próxima tela e entrega ao usuário; ele troca no primeiro acesso.</small>
                </span>
              </label>
              <label className="opcao">
                <input type="radio" name="acesso" checked={acesso === 'convite'} onChange={() => setAcesso('convite')} />
                <span>
                  <strong>Enviar convite por e-mail</strong>
                  <small>O usuário recebe um link para definir a própria senha.</small>
                </span>
              </label>
            </fieldset>
          ) : (
            <>
              <label className="opcao">
                <input type="checkbox" checked={f.ativo} onChange={alterar('ativo')} disabled={usuario.id === eu.id} />
                <span>
                  <strong>Ativo</strong>
                  <small>Usuários inativos não entram mais; os chamados e o histórico deles continuam.</small>
                </span>
              </label>
              <div className="acoes-secundarias">
                <Botao variante="secundario" tamanho="pequeno" icone={KeyRound} carregando={ocupado === 'senha'} onClick={gerarSenha}>
                  Gerar senha temporária
                </Botao>
                <Botao variante="secundario" tamanho="pequeno" icone={Mail} carregando={ocupado === 'convite'} onClick={enviarConvite}>
                  Enviar link para definir senha
                </Botao>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}

export default function Usuarios() {
  const [busca, setBusca] = useState('');
  const [buscaAplicada, setBuscaAplicada] = useState('');
  const [perfil, setPerfil] = useState('');
  const [situacao, setSituacao] = useState('ativos');
  const [edicao, setEdicao] = useState(null);

  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca.trim()), 350);
    return () => window.clearTimeout(t);
  }, [busca]);

  const { dados, erro, carregando, recarregar } = usarDados(
    (sinal) => api(`/usuarios${consulta({ busca: buscaAplicada, perfil, situacao })}`, { sinal }),
    [buscaAplicada, perfil, situacao],
  );
  const departamentos = usarDados((sinal) => api('/cadastros/departamentos?todos=1', { sinal }), []);
  const nomeDep = new Map((departamentos.dados ?? []).map((d) => [d.id, d.nome]));

  const abrir = async (u) => {
    try {
      setEdicao(await api(`/usuarios/${u.id}`));
    } catch {
      setEdicao(u);
    }
  };

  return (
    <div className="pagina">
      <CabecalhoPagina
        titulo="Usuários"
        subtitulo="Quem acessa a Central, com qual perfil e em quais departamentos atende."
        acoes={
          <Botao icone={UserPlus} onClick={() => setEdicao({})}>
            Novo usuário
          </Botao>
        }
      />
      <div className="barra-filtros">
        <label className="filtro filtro-busca">
          <span>Buscar</span>
          <span className="campo-icone">
            <Search size={16} aria-hidden="true" />
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, e-mail ou setor" />
          </span>
        </label>
        <label className="filtro">
          <span>Perfil</span>
          <select value={perfil} onChange={(e) => setPerfil(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(PERFIS).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="filtro">
          <span>Situação</span>
          <select value={situacao} onChange={(e) => setSituacao(e.target.value)}>
            <option value="ativos">Ativos</option>
            <option value="inativos">Inativos</option>
            <option value="">Todos</option>
          </select>
        </label>
      </div>

      <section className={carregando && dados ? 'cartao atualizando' : 'cartao'}>
        {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
        {!dados && !erro && <Carregando />}
        {dados && dados.length === 0 && (
          <Vazio icone={Users} titulo="Nenhum usuário encontrado">
            Ajuste a busca ou os filtros. Quem entra com a conta Microsoft é cadastrado automaticamente no primeiro acesso.
          </Vazio>
        )}
        {dados && dados.length > 0 && (
          <div className="tabela-rolagem">
            <table className="tabela tabela-responsiva">
              <thead>
                <tr>
                  <th scope="col">Usuário</th>
                  <th scope="col">Perfil</th>
                  <th scope="col">Setor</th>
                  <th scope="col">Departamentos</th>
                  <th scope="col">Último acesso</th>
                  <th scope="col">Situação</th>
                  <th scope="col">
                    <span className="visualmente-oculto">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {dados.map((u) => (
                  <tr key={u.id} className={u.ativo ? undefined : 'linha-inativa'}>
                    <td data-rotulo="Usuário">
                      <span className="usuario-celula">
                        <Avatar nome={u.nome} tamanho={28} />
                        <span>
                          <strong>{u.nome}</strong>
                          <span className="texto-suave quebra">{u.email}</span>
                        </span>
                      </span>
                    </td>
                    <td data-rotulo="Perfil">
                      <span className={`chip chip-perfil-${u.perfil.toLowerCase()}`}>{PERFIS[u.perfil]}</span>
                    </td>
                    <td data-rotulo="Setor">{u.setor || <span className="texto-suave">—</span>}</td>
                    <td data-rotulo="Departamentos">
                      {u.perfil === 'USUARIO' ? (
                        <span className="texto-suave">—</span>
                      ) : u.departamentos?.length ? (
                        u.departamentos.map((id) => nomeDep.get(id)).filter(Boolean).join(', ')
                      ) : (
                        <span className="texto-suave">{u.perfil === 'ADMIN' ? 'Todos (administrador)' : 'Nenhum'}</span>
                      )}
                    </td>
                    <td data-rotulo="Último acesso">{u.ultimoLoginEm ? relativo(u.ultimoLoginEm) : <span className="texto-suave">nunca entrou</span>}</td>
                    <td data-rotulo="Situação">
                      {u.ativo ? 'Ativo' : <span className="texto-suave">Inativo</span>}
                      {u.ativo && u.deveTrocarSenha && <span className="texto-suave quebra">troca de senha pendente</span>}
                    </td>
                    <td className="celula-acoes">
                      <Botao variante="fantasma" tamanho="pequeno" icone={Pencil} onClick={() => abrir(u)} aria-label={`Editar ${u.nome}`}>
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

      <FormUsuario
        usuario={edicao}
        departamentos={departamentos.dados ?? []}
        onFechar={() => setEdicao(null)}
        onSalvo={(fechar) => {
          if (fechar) setEdicao(null);
          recarregar();
        }}
      />
    </div>
  );
}
