import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { post } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { useSessao } from '../sessao.jsx';
import { Alerta, Botao, Campo } from '../componentes/ui.jsx';
import TelaAcesso, { CampoSenha, ListaRegrasSenha, regrasSenha } from './TelaAcesso.jsx';

export default function TrocarSenha() {
  const { usuario, setUsuario, sair } = useSessao();
  const avisar = useAvisos();
  const navegar = useNavigate();
  const obrigatoria = usuario?.deveTrocarSenha;
  const [atual, setAtual] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const regras = regrasSenha(senha, confirmacao);
  const pedirAtual = usuario?.temSenha;

  const aoEnviar = async (e) => {
    e.preventDefault();
    if (pedirAtual && !atual) {
      setErro('Informe a senha atual.');
      return;
    }
    if (!regras.every((r) => r.ok)) {
      setErro('A nova senha ainda não atende a todos os requisitos.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      const r = await post('/auth/trocar-senha', { senhaAtual: pedirAtual ? atual : undefined, novaSenha: senha });
      setUsuario(r.usuario);
      avisar('Senha alterada com sucesso.');
      navegar('/chamados', { replace: true });
    } catch (falha) {
      setErro(falha.message);
      setEnviando(false);
    }
  };

  return (
    <TelaAcesso
      titulo={obrigatoria ? 'Defina uma nova senha' : 'Trocar senha'}
      subtitulo={obrigatoria ? 'Por segurança, troque a senha temporária antes de continuar.' : `Conta: ${usuario?.email}`}
    >
      <form onSubmit={aoEnviar} noValidate className="formulario">
        {erro && <Alerta tipo="erro">{erro}</Alerta>}
        {pedirAtual && (
          <Campo rotulo={obrigatoria ? 'Senha temporária (atual)' : 'Senha atual'} obrigatorio>
            <CampoSenha valor={atual} onMudar={setAtual} autoFocus />
          </Campo>
        )}
        <Campo rotulo="Nova senha" obrigatorio>
          <CampoSenha valor={senha} onMudar={setSenha} autoComplete="new-password" autoFocus={!pedirAtual} />
        </Campo>
        <Campo rotulo="Confirme a nova senha" obrigatorio>
          <CampoSenha valor={confirmacao} onMudar={setConfirmacao} autoComplete="new-password" />
        </Campo>
        <ListaRegrasSenha regras={regras} />
        <Botao type="submit" icone={KeyRound} carregando={enviando} className="botao-largo">
          Salvar nova senha
        </Botao>
      </form>
      <p className="acesso-links">
        {obrigatoria ? (
          <button
            type="button"
            className="link"
            onClick={async () => {
              await sair();
              navegar('/login');
            }}
          >
            Sair
          </button>
        ) : (
          <Link to="/chamados">
            <ArrowLeft size={14} aria-hidden="true" /> Voltar
          </Link>
        )}
      </p>
    </TelaAcesso>
  );
}
