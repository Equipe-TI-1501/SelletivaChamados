import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Bell, KeyRound, Mail, Save, ShieldCheck } from 'lucide-react';
import { api, patch } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { useSessao } from '../sessao.jsx';
import { usarDados } from '../usarDados.js';
import { PERFIS, dataHora } from '../formatos.js';
import { Alerta, Avatar, Botao, CabecalhoPagina, Campo, erroDoCampo } from '../componentes/ui.jsx';

export default function MeuPerfil() {
  const { usuario, setUsuario, ehEquipe, configuracao } = useSessao();
  const avisar = useAvisos();
  const [form, setForm] = useState({ nome: usuario.nome ?? '', setor: usuario.setor ?? '', ramal: usuario.ramal ?? '' });
  const [erro, setErro] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const setores = usarDados((sinal) => api('/usuarios/setores', { sinal }), []);
  const departamentos = usarDados((sinal) => (ehEquipe ? api('/cadastros/departamentos', { sinal }) : Promise.resolve([])), [ehEquipe]);

  useEffect(() => {
    setForm({ nome: usuario.nome ?? '', setor: usuario.setor ?? '', ramal: usuario.ramal ?? '' });
  }, [usuario.nome, usuario.setor, usuario.ramal]);

  const mudou = form.nome !== (usuario.nome ?? '') || form.setor !== (usuario.setor ?? '') || form.ramal !== (usuario.ramal ?? '');
  const alterar = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const salvar = async (e) => {
    e.preventDefault();
    if (form.nome.trim().length < 3) {
      setErro({ message: 'Verifique os campos.', campos: { nome: 'Informe o nome completo.' } });
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const { usuario: atualizado } = await patch('/usuarios/me', { nome: form.nome.trim(), setor: form.setor.trim(), ramal: form.ramal.trim() });
      setUsuario((u) => ({ ...u, ...atualizado }));
      avisar('Perfil atualizado.');
    } catch (falha) {
      setErro(falha);
    } finally {
      setSalvando(false);
    }
  };

  const nomesDepartamentos = (departamentos.dados ?? []).filter((d) => usuario.departamentos?.includes(d.id)).map((d) => d.nome);

  return (
    <div className="pagina pagina-estreita">
      <CabecalhoPagina titulo="Meu perfil" subtitulo="Seus dados aparecem nos chamados que você abre e ajudam a equipe de TI a encontrar você." />

      <section className="cartao perfil-identidade">
        <Avatar nome={usuario.nome} tamanho={56} />
        <div>
          <strong className="perfil-nome">{usuario.nome}</strong>
          <span className="texto-suave">{usuario.email}</span>
          <span className="chip chip-neutro">{PERFIS[usuario.perfil] ?? usuario.perfil}</span>
        </div>
      </section>

      <form className="cartao formulario" onSubmit={salvar} noValidate>
        <h2>Dados de contato</h2>
        {erro && !erro.campos && <Alerta tipo="erro">{erro.message}</Alerta>}
        <Campo rotulo="Nome completo" obrigatorio erro={erroDoCampo(erro, 'nome')}>
          <input name="nome" value={form.nome} onChange={alterar('nome')} maxLength={150} autoComplete="name" />
        </Campo>
        <Campo rotulo="E-mail" ajuda="O e-mail é a sua identificação e não pode ser alterado aqui. Fale com o administrador se precisar.">
          <input value={usuario.email} readOnly disabled />
        </Campo>
        <div className="grade-2">
          <Campo rotulo="Setor" dica="Usado como sugestão ao abrir chamados e nos relatórios por setor." erro={erroDoCampo(erro, 'setor')}>
            <input name="setor" value={form.setor} onChange={alterar('setor')} maxLength={100} list="sugestoes-setor" />
          </Campo>
          <Campo rotulo="Ramal ou telefone" erro={erroDoCampo(erro, 'ramal')}>
            <input name="ramal" value={form.ramal} onChange={alterar('ramal')} maxLength={30} autoComplete="tel" />
          </Campo>
        </div>
        <datalist id="sugestoes-setor">
          {(setores.dados ?? []).map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <div className="formulario-acoes">
          <Botao type="submit" icone={Save} carregando={salvando} disabled={!mudou}>
            Salvar alterações
          </Botao>
        </div>
      </form>

      <section className="cartao">
        <h2>
          <ShieldCheck size={18} aria-hidden="true" /> Acesso
        </h2>
        <dl className="lista-detalhes">
          <div className="linha-detalhe">
            <dt>Último acesso</dt>
            <dd>{dataHora(usuario.ultimoLoginEm)}</dd>
          </div>
          {configuracao.ssoHabilitado && (
            <div className="linha-detalhe">
              <dt>Conta Microsoft</dt>
              <dd>{usuario.entraVinculado ? 'Vinculada: você pode entrar com a conta da Selletiva.' : 'Ainda não vinculada (é vinculada no primeiro acesso com a conta Microsoft).'}</dd>
            </div>
          )}
          {ehEquipe && (
            <div className="linha-detalhe">
              <dt>Departamentos que atendo</dt>
              <dd>{nomesDepartamentos.length ? nomesDepartamentos.join(', ') : usuario.perfil === 'ADMIN' ? 'Todos (administrador)' : 'Nenhum: peça ao administrador para incluir você.'}</dd>
            </div>
          )}
        </dl>
        <Link to="/trocar-senha" className="botao botao-secundario">
          <KeyRound size={16} aria-hidden="true" />
          <span>{usuario.temSenha ? 'Trocar senha' : 'Definir senha'}</span>
        </Link>
      </section>

      <section className="cartao">
        <h2>
          <Bell size={18} aria-hidden="true" /> Como você é avisado
        </h2>
        <ul className="lista-simples">
          <li>
            <Bell size={16} aria-hidden="true" />
            <span>No sino do topo da página, assim que o chamado é aberto, respondido, muda de situação ou é concluído.</span>
          </li>
          <li>
            <Mail size={16} aria-hidden="true" />
            <span>
              No Outlook, em <strong>{usuario.email}</strong>. Se responder ao e-mail mantendo o código <strong>[Chamado #N]</strong> no assunto, a resposta entra na
              conversa do chamado.
            </span>
          </li>
        </ul>
      </section>
    </div>
  );
}
