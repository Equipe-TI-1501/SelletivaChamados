import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { KeyRound } from 'lucide-react';
import { post } from '../api.js';
import { Alerta, Botao, Campo } from '../componentes/ui.jsx';
import TelaAcesso, { CampoSenha, ListaRegrasSenha, regrasSenha } from './TelaAcesso.jsx';

/** Link recebido por e-mail (primeiro acesso, convite ou "esqueci minha senha"). */
export default function RedefinirSenha() {
  const [parametros] = useSearchParams();
  const token = parametros.get('token') || '';
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [concluido, setConcluido] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const regras = regrasSenha(senha, confirmacao);

  const aoEnviar = async (e) => {
    e.preventDefault();
    if (!regras.every((r) => r.ok)) {
      setErro('A senha ainda não atende a todos os requisitos.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      await post('/auth/redefinir-senha', { token, novaSenha: senha });
      setConcluido(true);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  };

  if (!token) {
    return (
      <TelaAcesso titulo="Link inválido">
        <Alerta tipo="aviso">Este endereço não contém um link de definição de senha válido.</Alerta>
        <p className="acesso-links">
          <Link to="/esqueci-senha">Solicitar um novo link</Link>
        </p>
      </TelaAcesso>
    );
  }

  return (
    <TelaAcesso titulo="Definir senha" subtitulo="Crie a senha que você usará para entrar na Central de Chamados.">
      {concluido ? (
        <>
          <Alerta tipo="sucesso" titulo="Senha definida">
            Pronto! Agora é só entrar com seu e-mail e a nova senha.
          </Alerta>
          <Link to="/login" className="botao botao-primario botao-largo">
            Ir para o login
          </Link>
        </>
      ) : (
        <form onSubmit={aoEnviar} noValidate className="formulario">
          {erro && (
            <Alerta tipo="erro">
              {erro} {/expirado|inválido/i.test(erro) && <Link to="/esqueci-senha">Solicitar novo link</Link>}
            </Alerta>
          )}
          <Campo rotulo="Nova senha" obrigatorio>
            <CampoSenha valor={senha} onMudar={setSenha} autoComplete="new-password" autoFocus />
          </Campo>
          <Campo rotulo="Confirme a nova senha" obrigatorio>
            <CampoSenha valor={confirmacao} onMudar={setConfirmacao} autoComplete="new-password" />
          </Campo>
          <ListaRegrasSenha regras={regras} />
          <Botao type="submit" icone={KeyRound} carregando={enviando} className="botao-largo">
            Salvar senha
          </Botao>
        </form>
      )}
    </TelaAcesso>
  );
}
