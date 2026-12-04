import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { api, post } from '../api.js';
import { relativo } from '../formatos.js';

const INTERVALO_MS = 30_000;

/** Sino de notificações: contador atualizado a cada 30 s e lista das mais recentes. */
export default function Sino() {
  const [naoLidas, setNaoLidas] = useState(0);
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState(null);
  const ref = useRef(null);
  const local = useLocation();
  const navegar = useNavigate();

  const atualizarContagem = useCallback(async () => {
    if (document.visibilityState === 'hidden') return;
    try {
      const r = await api('/notificacoes/contagem');
      setNaoLidas(r.naoLidas);
    } catch {
      /* sem conexão: tenta de novo no próximo ciclo */
    }
  }, []);

  useEffect(() => {
    atualizarContagem();
    const timer = window.setInterval(atualizarContagem, INTERVALO_MS);
    document.addEventListener('visibilitychange', atualizarContagem);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', atualizarContagem);
    };
  }, [atualizarContagem]);

  // Ao navegar (ex.: abrir um chamado, que marca as notificações dele como lidas), atualiza o contador
  useEffect(() => {
    atualizarContagem();
    setAberto(false);
  }, [local.pathname, atualizarContagem]);

  useEffect(() => {
    if (!aberto) return undefined;
    api('/notificacoes?limite=8')
      .then((r) => {
        setItens(r.itens);
        setNaoLidas(r.naoLidas);
      })
      .catch(() => setItens([]));
    const fora = (e) => {
      if (!ref.current?.contains(e.target)) setAberto(false);
    };
    const tecla = (e) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla);
    };
  }, [aberto]);

  const abrirNotificacao = async (n) => {
    setAberto(false);
    if (!n.lida) {
      post(`/notificacoes/${n.id}/lida`)
        .then(atualizarContagem)
        .catch(() => {});
    }
    if (n.chamadoId) navegar(`/chamados/${n.chamadoId}`);
  };

  const marcarTodas = async () => {
    await post('/notificacoes/lidas').catch(() => {});
    setItens((lista) => lista?.map((n) => ({ ...n, lida: true })) ?? lista);
    setNaoLidas(0);
  };

  const rotulo = naoLidas ? `Notificações: ${naoLidas} não lida${naoLidas > 1 ? 's' : ''}` : 'Notificações';
  return (
    <div className="sino" ref={ref}>
      <button type="button" className="sino-botao" aria-label={rotulo} aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <Bell size={20} aria-hidden="true" />
        {naoLidas > 0 && <span className="sino-contador">{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </button>
      {aberto && (
        <div className="sino-painel" role="dialog" aria-label="Notificações recentes">
          <div className="sino-painel-cabecalho">
            <strong>Notificações</strong>
            {naoLidas > 0 && (
              <button type="button" className="link" onClick={marcarTodas}>
                <CheckCheck size={14} aria-hidden="true" /> Marcar todas como lidas
              </button>
            )}
          </div>
          <ul className="sino-lista">
            {itens === null && <li className="sino-vazio">Carregando…</li>}
            {itens?.length === 0 && <li className="sino-vazio">Nenhuma notificação por enquanto.</li>}
            {itens?.map((n) => (
              <li key={n.id}>
                <button type="button" className={n.lida ? 'sino-item' : 'sino-item nao-lida'} onClick={() => abrirNotificacao(n)}>
                  <span className="sino-item-titulo">{n.titulo}</span>
                  {n.mensagem && <span className="sino-item-texto">{n.mensagem}</span>}
                  <span className="sino-item-quando">{relativo(n.criadoEm)}</span>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/notificacoes" className="sino-ver-todas" onClick={() => setAberto(false)}>
            Ver todas as notificações
          </Link>
        </div>
      )}
    </div>
  );
}
