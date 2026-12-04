import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, Send } from 'lucide-react';
import { post } from '../api.js';
import { Alerta, Botao, Campo } from '../componentes/ui.jsx';
import TelaAcesso from './TelaAcesso.jsx';

export default function EsqueciSenha() {
  const [parametros] = useSearchParams();
  const primeiroAcesso = parametros.get('primeiro') === '1';
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [enviando, setEnviando] = useState(false);

  const aoEnviar = async (e) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setErro('Informe um e-mail válido.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      const r = await post('/auth/esqueci-senha', { email: email.trim() });
      setMensagem(r.mensagem);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <TelaAcesso
      titulo={primeiroAcesso ? 'Primeiro acesso' : 'Esqueci minha senha'}
      subtitulo="Informe seu e-mail: enviaremos um link para você definir a senha (válido por 1 hora)."
    >
      {mensagem ? (
        <Alerta tipo="sucesso" titulo="Pedido recebido">
          <p>{mensagem}</p>
          <p>Não chegou? Confira a caixa de lixo eletrônico ou fale com a equipe de TI.</p>
        </Alerta>
      ) : (
        <form onSubmit={aoEnviar} noValidate className="formulario">
          {erro && <Alerta tipo="erro">{erro}</Alerta>}
          <Campo rotulo="E-mail corporativo" obrigatorio>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
          </Campo>
          <Botao type="submit" icone={Send} carregando={enviando} className="botao-largo">
            Enviar link
          </Botao>
        </form>
      )}
      <p className="acesso-links">
        <Link to="/login">
          <ArrowLeft size={14} aria-hidden="true" /> Voltar para o login
        </Link>
      </p>
    </TelaAcesso>
  );
}
