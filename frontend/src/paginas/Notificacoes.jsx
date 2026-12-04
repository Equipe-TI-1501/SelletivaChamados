import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, CheckCheck, CirclePlus, Inbox, Lock, MessageSquare, RefreshCw, UserCheck } from 'lucide-react';
import { api, post } from '../api.js';
import { useAvisos } from '../avisos.jsx';
import { usarDados } from '../usarDados.js';
import { dataHora, relativo } from '../formatos.js';
import { Abas, Botao, CabecalhoPagina, Carregando, ErroCarga, Vazio } from '../componentes/ui.jsx';

/** Ícone por tipo de notificação (o texto da notificação sempre acompanha). */
function iconeDoTipo(tipo = '') {
  if (tipo === 'CHAMADO_CRIADO' || tipo === 'NOVO_CHAMADO_EQUIPE') return CirclePlus;
  if (tipo === 'ATRIBUIDO') return UserCheck;
  if (tipo === 'NOTA_INTERNA') return Lock;
  if (tipo.startsWith('RESPOSTA_')) return MessageSquare;
  if (tipo.startsWith('STATUS_')) return RefreshCw;
  return Bell;
}

export default function Notificacoes() {
  const navegar = useNavigate();
  const avisar = useAvisos();
  const [filtro, setFiltro] = useState('todas');
  const { dados, erro, carregando, recarregar, definirDados } = usarDados(
    (sinal) => api(`/notificacoes?limite=100${filtro === 'naoLidas' ? '&naoLidas=1' : ''}`, { sinal }),
    [filtro],
  );

  const abrir = (n) => {
    if (!n.lida) post(`/notificacoes/${n.id}/lida`).catch(() => {});
    if (n.chamadoId) navegar(`/chamados/${n.chamadoId}`);
    else definirDados((d) => ({ ...d, itens: d.itens.map((x) => (x.id === n.id ? { ...x, lida: true } : x)), naoLidas: Math.max(0, d.naoLidas - 1) }));
  };

  const marcarTodas = async () => {
    try {
      await post('/notificacoes/lidas');
      avisar('Todas as notificações foram marcadas como lidas.');
      recarregar();
    } catch (falha) {
      avisar(falha.message, 'erro');
    }
  };

  return (
    <div className={carregando && dados ? 'pagina atualizando' : 'pagina'}>
      <CabecalhoPagina
        titulo="Notificações"
        subtitulo="Avisos de abertura, andamento e conclusão dos chamados. Os mesmos avisos chegam no seu Outlook."
        acoes={
          dados?.naoLidas > 0 && (
            <Botao variante="secundario" icone={CheckCheck} onClick={marcarTodas}>
              Marcar todas como lidas
            </Botao>
          )
        }
      />
      <Abas
        rotulo="Filtrar notificações"
        valor={filtro}
        onMudar={setFiltro}
        abas={[
          { valor: 'todas', rotulo: 'Todas' },
          { valor: 'naoLidas', rotulo: 'Não lidas', contagem: dados?.naoLidas },
        ]}
      />
      {erro && <ErroCarga erro={erro} onTentar={recarregar} />}
      {!dados && !erro && <Carregando />}
      {dados && dados.itens.length === 0 && (
        <Vazio icone={Inbox} titulo={filtro === 'naoLidas' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação por enquanto'}>
          Quando um chamado seu for aberto, atualizado ou concluído, o aviso aparece aqui.
        </Vazio>
      )}
      {dados && dados.itens.length > 0 && (
        <ul className="lista-notificacoes cartao">
          {dados.itens.map((n) => {
            const Icone = iconeDoTipo(n.tipo);
            return (
              <li key={n.id}>
                <button type="button" className={n.lida ? 'notificacao' : 'notificacao nao-lida'} onClick={() => abrir(n)}>
                  <span className="notificacao-icone" aria-hidden="true">
                    <Icone size={18} />
                  </span>
                  <span className="notificacao-texto">
                    <strong>{n.titulo}</strong>
                    {n.mensagem && <span>{n.mensagem}</span>}
                  </span>
                  <time className="notificacao-quando" dateTime={new Date(n.criadoEm).toISOString()} title={dataHora(n.criadoEm)}>
                    {relativo(n.criadoEm)}
                  </time>
                  {!n.lida && <span className="visualmente-oculto">(não lida)</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
