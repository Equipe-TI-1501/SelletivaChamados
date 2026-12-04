import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { LogIn } from 'lucide-react';
import { useSessao } from '../sessao.jsx';
import { Alerta, Botao, Campo, Carregando } from '../componentes/ui.jsx';
import TelaAcesso, { CampoSenha } from './TelaAcesso.jsx';

/** Só aceita caminhos internos em ?voltar= (evita redirecionamento para outro site). */
const destinoSeguro = (valor) => (valor && valor.startsWith('/') && !valor.startsWith('//') ? valor : '/chamados');

export default function Login() {
  const { usuario, carregando, entrar, configuracao } = useSessao();
  const [parametros] = useSearchParams();
  const navegar = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(parametros.get('erro') || '');
  const [enviando, setEnviando] = useState(false);
  const voltar = destinoSeguro(parametros.get('voltar'));

  if (carregando) return <Carregando tela />;
  if (usuario) return <Navigate to={usuario.deveTrocarSenha ? '/trocar-senha' : voltar} replace />;

  const aoEnviar = async (e) => {
    e.preventDefault();
    if (!email.trim() || !senha) {
      setErro('Informe o e-mail e a senha.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      const logado = await entrar(email.trim(), senha);
      navegar(logado.deveTrocarSenha ? '/trocar-senha' : voltar, { replace: true });
    } catch (falha) {
      setErro(falha.message);
      setEnviando(false);
    }
  };

  return (
    <TelaAcesso titulo="Entrar" subtitulo="Use seu e-mail corporativo da Selletiva.">
      {erro && (
        <Alerta tipo="erro" className="margem-baixo">
          {erro}
        </Alerta>
      )}
      {configuracao.ssoHabilitado && (
        <>
          <a className="botao botao-secundario botao-largo" href="/api/auth/sso/entrar">
            <img src="/brand/microsoft.svg" alt="" width="16" height="16" aria-hidden="true" />
            <span>Entrar com a conta Microsoft</span>
          </a>
          {configuracao.loginLocalHabilitado && <div className="separador-texto">ou com e-mail e senha</div>}
        </>
      )}
      {configuracao.loginLocalHabilitado && (
        <form onSubmit={aoEnviar} noValidate className="formulario">
          <Campo rotulo="E-mail" obrigatorio>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus placeholder="nome@selletivaseguros.com.br" />
          </Campo>
          <Campo rotulo="Senha" obrigatorio>
            <CampoSenha valor={senha} onMudar={setSenha} />
          </Campo>
          <Botao type="submit" icone={LogIn} carregando={enviando} className="botao-largo">
            Entrar
          </Botao>
          <p className="acesso-links">
            <Link to="/esqueci-senha">Esqueci minha senha</Link>
            <span aria-hidden="true">·</span>
            <Link to="/esqueci-senha?primeiro=1">Primeiro acesso</Link>
          </p>
        </form>
      )}
    </TelaAcesso>
  );
}
