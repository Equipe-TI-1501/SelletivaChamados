import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  Bell,
  Building2,
  CalendarClock,
  ChartColumn,
  ChevronDown,
  CirclePlus,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Plug,
  Sun,
  Tags,
  Ticket,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useSessao } from '../sessao.jsx';
import { PERFIS } from '../formatos.js';
import { usarTema } from '../tema.js';
import { Avatar, Carregando } from './ui.jsx';
import Sino from './Sino.jsx';

function ItemMenu({ para, icone: Icone, children, fim = false }) {
  return (
    <NavLink to={para} end={fim} className={({ isActive }) => (isActive ? 'menu-item ativo' : 'menu-item')}>
      <Icone size={18} aria-hidden="true" />
      <span>{children}</span>
    </NavLink>
  );
}

/** Alterna entre tema claro e escuro: mostra a lua no claro e o sol no escuro (o ícone indica o tema de destino). */
function BotaoTema() {
  const { tema, alternar } = usarTema();
  const escuro = tema === 'escuro';
  const rotulo = escuro ? 'Usar tema claro' : 'Usar tema escuro';
  return (
    <button type="button" className="botao-tema" onClick={alternar} aria-label={rotulo} title={rotulo}>
      {escuro ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}

function MenuUsuario() {
  const { usuario, sair } = useSessao();
  const [aberto, setAberto] = useState(false);
  const ref = useRef(null);
  const navegar = useNavigate();

  useEffect(() => {
    if (!aberto) return undefined;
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

  return (
    <div className="menu-usuario" ref={ref}>
      <button type="button" className="menu-usuario-botao" aria-expanded={aberto} aria-haspopup="menu" onClick={() => setAberto((v) => !v)}>
        <Avatar nome={usuario.nome} tamanho={30} />
        <span className="menu-usuario-nome">
          <strong>{usuario.nome.split(' ')[0]}</strong>
          <small>{PERFIS[usuario.perfil]}</small>
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {aberto && (
        <div className="menu-suspenso" role="menu">
          <div className="menu-suspenso-cabecalho">
            <strong>{usuario.nome}</strong>
            <span>{usuario.email}</span>
          </div>
          <Link role="menuitem" to="/perfil" onClick={() => setAberto(false)}>
            <UserRound size={16} aria-hidden="true" /> Meu perfil
          </Link>
          <Link role="menuitem" to="/trocar-senha" onClick={() => setAberto(false)}>
            <KeyRound size={16} aria-hidden="true" /> {usuario.temSenha ? 'Trocar senha' : 'Definir senha'}
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              setAberto(false);
              await sair();
              navegar('/login');
            }}
          >
            <LogOut size={16} aria-hidden="true" /> Sair
          </button>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { usuario, ehEquipe, ehAdmin, configuracao } = useSessao();
  const [menuAberto, setMenuAberto] = useState(false);
  const local = useLocation();

  useEffect(() => setMenuAberto(false), [local.pathname]);

  return (
    <div className={menuAberto ? 'app menu-aberto' : 'app'}>
      <a href="#conteudo" className="pular-para-conteudo">
        Pular para o conteúdo
      </a>
      <header className="topo">
        <button type="button" className="topo-menu" aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menuAberto} onClick={() => setMenuAberto((v) => !v)}>
          {menuAberto ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
        <Link to="/chamados" className="topo-marca" aria-label="Central de Chamados Selletiva — início">
          <img src="/brand/logo-selletiva-branco.png" alt="Selletiva" height="34" />
          <span className="topo-produto">Central de Chamados</span>
        </Link>
        {configuracao?.ambiente && configuracao.ambiente !== 'producao' && (
          <span className="topo-ambiente" title="Ambiente que não é de produção: dados de teste">
            <span className="ambiente-longo">{configuracao.ambiente === 'homologacao' ? 'Homologação' : 'Desenvolvimento'}</span>
            <span className="ambiente-curto" aria-hidden="true">
              {configuracao.ambiente === 'homologacao' ? 'HML' : 'DEV'}
            </span>
          </span>
        )}
        <div className="topo-direita">
          <Sino />
          <BotaoTema />
          <MenuUsuario />
        </div>
      </header>

      <nav className="lateral" aria-label="Menu principal">
        <Link to="/chamados/novo" className="botao botao-primario lateral-novo">
          <CirclePlus size={18} aria-hidden="true" />
          <span>Abrir chamado</span>
        </Link>
        <div className="menu-grupo">
          <ItemMenu para="/chamados" icone={Ticket} fim>
            {ehEquipe ? 'Chamados' : 'Meus chamados'}
          </ItemMenu>
          <ItemMenu para="/notificacoes" icone={Bell}>
            Notificações
          </ItemMenu>
        </div>
        {ehEquipe && (
          <div className="menu-grupo">
            <span className="menu-grupo-titulo">Gestão</span>
            <ItemMenu para="/painel" icone={ChartColumn}>
              Painel de indicadores
            </ItemMenu>
            <ItemMenu para="/relatorios" icone={FileSpreadsheet}>
              Relatórios e exportação
            </ItemMenu>
          </div>
        )}
        {ehAdmin && (
          <div className="menu-grupo">
            <span className="menu-grupo-titulo">Administração</span>
            <ItemMenu para="/admin/usuarios" icone={Users}>
              Usuários
            </ItemMenu>
            <ItemMenu para="/admin/departamentos" icone={Building2}>
              Departamentos
            </ItemMenu>
            <ItemMenu para="/admin/categorias" icone={Tags}>
              Categorias e e-mail WTI
            </ItemMenu>
            <ItemMenu para="/admin/configuracoes" icone={CalendarClock}>
              SLA e expediente
            </ItemMenu>
            <ItemMenu para="/admin/integracoes" icone={Plug}>
              Integrações
            </ItemMenu>
          </div>
        )}
        <div className="lateral-rodape">
          <p>
            Também é possível abrir chamados por e-mail para <strong>{configuracao?.emailWti}</strong>.
          </p>
          <p>
            Para o Smart, coloque <strong>[SMART]</strong> no assunto.
          </p>
        </div>
      </nav>
      <div className="lateral-fundo" onClick={() => setMenuAberto(false)} aria-hidden="true" />

      <main id="conteudo" className="conteudo" tabIndex={-1}>
        <Suspense fallback={<Carregando />}>
          <Outlet context={{ usuario }} />
        </Suspense>
      </main>
    </div>
  );
}
