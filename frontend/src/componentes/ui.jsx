/** Componentes de interface reutilizados em todas as telas (identidade visual da Selletiva). */
import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Info, LoaderCircle, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { PRIORIDADES, SLA_SITUACAO, STATUS, iniciais } from '../formatos.js';

export function Carregando({ tela = false, texto = 'Carregando…' }) {
  return (
    <div className={tela ? 'carregando carregando-tela' : 'carregando'} role="status">
      <LoaderCircle className="girando" size={tela ? 32 : 20} aria-hidden="true" />
      <span>{texto}</span>
    </div>
  );
}

export function ErroCarga({ erro, onTentar }) {
  return (
    <Alerta tipo="erro" titulo="Não foi possível carregar">
      <p>{erro?.message ?? 'Erro desconhecido.'}</p>
      {onTentar && (
        <Botao variante="secundario" tamanho="pequeno" icone={RefreshCw} onClick={onTentar}>
          Tentar novamente
        </Botao>
      )}
    </Alerta>
  );
}

export function Vazio({ icone: Icone = Info, titulo, children }) {
  return (
    <div className="vazio">
      <Icone size={28} aria-hidden="true" />
      <strong>{titulo}</strong>
      {children && <div className="vazio-texto">{children}</div>}
    </div>
  );
}

const ICONES_ALERTA = { info: Info, sucesso: CircleCheck, aviso: TriangleAlert, erro: CircleAlert };
export function Alerta({ tipo = 'info', titulo, children, className = '' }) {
  const Icone = ICONES_ALERTA[tipo] ?? Info;
  return (
    <div className={`alerta alerta-${tipo} ${className}`} role={tipo === 'erro' ? 'alert' : undefined}>
      <Icone size={18} aria-hidden="true" className="alerta-icone" />
      <div className="alerta-corpo">
        {titulo && <strong className="alerta-titulo">{titulo}</strong>}
        {children}
      </div>
    </div>
  );
}

export function Botao({ variante = 'primario', tamanho, icone: Icone, carregando = false, children, className = '', type = 'button', disabled, ...props }) {
  const classes = ['botao', `botao-${variante}`, tamanho ? `botao-${tamanho}` : '', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} disabled={disabled || carregando} aria-busy={carregando || undefined} {...props}>
      {carregando ? <LoaderCircle className="girando" size={16} aria-hidden="true" /> : Icone && <Icone size={16} aria-hidden="true" />}
      {children && <span>{children}</span>}
    </button>
  );
}

/** Ícone de ajuda com balão explicativo (passar o mouse ou focar com o teclado). */
export function Dica({ texto, rotulo = 'Ajuda' }) {
  const id = useId();
  const balaoRef = useRef(null);
  const [escondida, setEscondida] = useState(false);

  // Antes de mostrar: mede o balão de verdade e o desloca para caber na janela (8px de margem),
  // centralizado no ícone sempre que der; abre para baixo se não houver espaço acima.
  function posicionar(e) {
    setEscondida(false);
    const balao = balaoRef.current;
    if (!balao) return;
    const ancora = e.currentTarget.getBoundingClientRect();
    const janela = document.documentElement.clientWidth;
    balao.style.maxWidth = `${Math.min(300, janela - 16)}px`;
    balao.style.display = 'block'; // força a medição mesmo antes do :hover ser aplicado
    const { width: largura, height: altura } = balao.getBoundingClientRect();
    balao.style.display = '';
    const centro = ancora.left + ancora.width / 2;
    const esquerda = Math.max(8, Math.min(centro - largura / 2, janela - 8 - largura));
    balao.style.left = `${esquerda - ancora.left}px`;
    balao.style.transform = 'none';
    const abaixo = ancora.top - altura - 8 < 8;
    balao.style.top = abaixo ? 'calc(100% + 8px)' : '';
    balao.style.bottom = abaixo ? 'auto' : '';
  }

  return (
    <span
      className={escondida ? 'dica dica-escondida' : 'dica'}
      onMouseEnter={posicionar}
      onFocus={posicionar}
      onMouseLeave={() => setEscondida(false)}
      onKeyDown={(e) => e.key === 'Escape' && setEscondida(true)}
    >
      <button type="button" className="dica-botao" aria-label={rotulo} aria-describedby={id}>
        <Info size={14} aria-hidden="true" />
      </button>
      <span role="tooltip" id={id} className="dica-balao" ref={balaoRef}>
        {texto}
      </span>
    </span>
  );
}

/**
 * Campo de formulário com rótulo, dica, texto de ajuda e mensagem de erro.
 * O controle (input/select/textarea) é o filho único: recebe id e atributos de acessibilidade.
 */
export function Campo({ rotulo, obrigatorio = false, dica, ajuda, erro, children, className = '', contador }) {
  const id = useId();
  const idAjuda = `${id}-ajuda`;
  const idErro = `${id}-erro`;
  const filho = Children.only(children);
  const descritores = [ajuda ? idAjuda : null, erro ? idErro : null].filter(Boolean).join(' ') || undefined;
  const controle = isValidElement(filho)
    ? cloneElement(filho, {
        id: filho.props.id ?? id,
        'aria-invalid': erro ? 'true' : undefined,
        'aria-describedby': descritores,
        'aria-required': obrigatorio || undefined,
      })
    : filho;
  return (
    <div className={`campo ${erro ? 'campo-com-erro' : ''} ${className}`}>
      <div className="campo-rotulo">
        <label htmlFor={filho.props?.id ?? id}>
          {rotulo}
          {obrigatorio && (
            <span className="obrigatorio" aria-hidden="true">
              {' '}
              *
            </span>
          )}
        </label>
        {dica && <Dica texto={dica} rotulo={`Ajuda: ${rotulo}`} />}
        {contador && <span className="campo-contador">{contador}</span>}
      </div>
      {controle}
      {ajuda && (
        <div className="campo-ajuda" id={idAjuda}>
          {ajuda}
        </div>
      )}
      {erro && (
        <div className="campo-erro" id={idErro}>
          <CircleAlert size={14} aria-hidden="true" /> {erro}
        </div>
      )}
    </div>
  );
}

export function ChipStatus({ status }) {
  return <span className={`chip chip-status chip-${String(status).toLowerCase()}`}>{STATUS[status] ?? status}</span>;
}

export function ChipPrioridade({ prioridade }) {
  return <span className={`chip chip-prioridade chip-prio-${String(prioridade).toLowerCase()}`}>{PRIORIDADES[prioridade] ?? prioridade}</span>;
}

export function ChipAtrasado() {
  return (
    <span className="chip chip-atrasado">
      <TriangleAlert size={12} aria-hidden="true" /> Atrasado
    </span>
  );
}

/** Situação de SLA sempre com ícone + texto (cor nunca sozinha). */
export function SituacaoSla({ situacao, percentual }) {
  if (!situacao) return null;
  const Icone = situacao === 'VIOLADO' ? CircleAlert : situacao === 'EM_RISCO' ? TriangleAlert : situacao === 'CUMPRIDO' ? CircleCheck : null;
  return (
    <span className={`sla sla-${situacao.toLowerCase()}`}>
      {Icone && <Icone size={14} aria-hidden="true" />}
      {SLA_SITUACAO[situacao] ?? situacao}
      {situacao === 'EM_RISCO' && percentual !== null && percentual !== undefined ? ` (${percentual}%)` : ''}
    </span>
  );
}

export function Avatar({ nome, tamanho = 32 }) {
  return (
    <span className="avatar" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.4 }} aria-hidden="true">
      {iniciais(nome)}
    </span>
  );
}

/** Janela modal acessível baseada em <dialog> (foco preso, Esc fecha). */
export function Modal({ aberto, titulo, descricao, onFechar, children, rodape, largura = 560 }) {
  const ref = useRef(null);
  const idTitulo = useId();
  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      className="modal"
      style={{ maxWidth: largura }}
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        e.preventDefault();
        onFechar?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onFechar?.();
      }}
    >
      {aberto && (
        <div className="modal-conteudo">
          <header className="modal-cabecalho">
            <div>
              <h2 id={idTitulo}>{titulo}</h2>
              {descricao && <p className="modal-descricao">{descricao}</p>}
            </div>
            <button type="button" className="botao-icone" onClick={onFechar} aria-label="Fechar">
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="modal-corpo">{children}</div>
          {rodape && <footer className="modal-rodape">{rodape}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function Paginacao({ pagina, tamanho, total, onMudar }) {
  const paginas = Math.max(1, Math.ceil(total / tamanho));
  if (total === 0) return null;
  const inicio = (pagina - 1) * tamanho + 1;
  const fim = Math.min(total, pagina * tamanho);
  return (
    <nav className="paginacao" aria-label="Paginação">
      <span className="paginacao-info">
        {inicio}–{fim} de {total}
      </span>
      <div className="paginacao-botoes">
        <button type="button" className="botao-icone" disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)} aria-label="Página anterior">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span aria-current="page">
          Página {pagina} de {paginas}
        </span>
        <button type="button" className="botao-icone" disabled={pagina >= paginas} onClick={() => onMudar(pagina + 1)} aria-label="Próxima página">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

/** Abas simples (filtros de escopo, seções). */
export function Abas({ abas, valor, onMudar, rotulo }) {
  return (
    <div className="abas" role="tablist" aria-label={rotulo}>
      {abas.map((aba) => (
        <button
          key={aba.valor}
          type="button"
          role="tab"
          aria-selected={aba.valor === valor}
          className={aba.valor === valor ? 'aba ativa' : 'aba'}
          onClick={() => onMudar(aba.valor)}
        >
          {aba.icone && <aba.icone size={16} aria-hidden="true" />}
          {aba.rotulo}
          {aba.contagem !== undefined && aba.contagem !== null && <span className="aba-contagem">{aba.contagem}</span>}
        </button>
      ))}
    </div>
  );
}

export function CabecalhoPagina({ titulo, subtitulo, acoes, voltar }) {
  return (
    <header className="pagina-cabecalho">
      <div className="pagina-cabecalho-texto">
        {voltar}
        <h1>{titulo}</h1>
        {subtitulo && <p className="pagina-subtitulo">{subtitulo}</p>}
      </div>
      {acoes && <div className="pagina-acoes">{acoes}</div>}
    </header>
  );
}

/** Lê os erros de validação do servidor ({ campos }) e devolve a mensagem do campo. */
export const erroDoCampo = (erro, campo) => erro?.campos?.[campo];
