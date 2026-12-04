import { useState } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { useSessao } from '../sessao.jsx';

/** Moldura das telas de acesso (login, senha): painel da marca à esquerda e formulário à direita. */
export default function TelaAcesso({ titulo, subtitulo, children }) {
  const { configuracao } = useSessao();
  return (
    <div className="acesso">
      <section className="acesso-marca" aria-label="Central de Chamados Selletiva">
        <img src="/brand/logo-selletiva-branco.png" alt="Selletiva Assessoria em Seguros" className="acesso-logo" />
        <div className="acesso-marca-texto">
          <h2>Central de Chamados</h2>
          <p>Suporte de TI da Selletiva: abra, acompanhe e converse com a equipe em um só lugar.</p>
        </div>
        <div className="acesso-dica">
          <strong>Prefere o Outlook?</strong>
          <p>
            Envie um e-mail para <span className="acesso-email">{configuracao.emailWti}</span>. Para assuntos do Smart, coloque <strong>[SMART]</strong>{' '}
            (em maiúsculas) no assunto. O chamado aparece aqui automaticamente.
          </p>
        </div>
      </section>
      <section className="acesso-formulario">
        <div className="acesso-cartao">
          <img src="/brand/logo-selletiva.png" alt="Selletiva" className="acesso-logo-movel" />
          <h1>{titulo}</h1>
          {subtitulo && <p className="acesso-subtitulo">{subtitulo}</p>}
          {children}
        </div>
      </section>
    </div>
  );
}

export function CampoSenha({ id, valor, onMudar, autoComplete = 'current-password', ...props }) {
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="campo-senha">
      <input id={id} type={visivel ? 'text' : 'password'} value={valor} onChange={(e) => onMudar(e.target.value)} autoComplete={autoComplete} {...props} />
      <button type="button" className="botao-icone" onClick={() => setVisivel((v) => !v)} aria-label={visivel ? 'Ocultar senha' : 'Mostrar senha'}>
        {visivel ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
}

/** Mesma política do servidor: 10+ caracteres, com letras e números. */
export function regrasSenha(senha, confirmacao) {
  return [
    { ok: senha.length >= 10, texto: 'Pelo menos 10 caracteres' },
    { ok: /[A-Za-zÀ-ÿ]/.test(senha), texto: 'Contém letras' },
    { ok: /\d/.test(senha), texto: 'Contém números' },
    { ok: senha.length > 0 && senha === confirmacao, texto: 'Confirmação igual à senha' },
  ];
}

export function ListaRegrasSenha({ regras }) {
  return (
    <ul className="regras-senha" aria-label="Requisitos da senha">
      {regras.map((r) => (
        <li key={r.texto} className={r.ok ? 'ok' : ''}>
          {r.ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
          <span>
            {r.texto}
            <span className="visualmente-oculto">{r.ok ? ' (atendido)' : ' (pendente)'}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
