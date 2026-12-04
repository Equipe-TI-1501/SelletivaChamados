import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { api, configurarApi, post } from './api.js';
import { Carregando } from './componentes/ui.jsx';

const ContextoSessao = createContext(null);

export function SessaoProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [configuracao, setConfiguracao] = useState({ ssoHabilitado: false, loginLocalHabilitado: true, emailWti: 'chamados@wticorp.com.br' });

  const recarregarUsuario = useCallback(async () => {
    try {
      const { usuario: atual } = await api('/auth/me');
      setUsuario(atual);
      return atual;
    } catch {
      setUsuario(null);
      return null;
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    recarregarUsuario();
    api('/auth/config')
      .then((c) => setConfiguracao((atual) => ({ ...atual, ...c })))
      .catch(() => {});
  }, [recarregarUsuario]);

  useEffect(() => {
    configurarApi({
      naoAutenticado: () => setUsuario(null),
      trocaSenha: () => setUsuario((u) => (u ? { ...u, deveTrocarSenha: true } : u)),
    });
  }, []);

  const entrar = useCallback(async (email, senha) => {
    const { usuario: logado } = await post('/auth/login', { email, senha });
    setUsuario(logado);
    return logado;
  }, []);

  const sair = useCallback(async () => {
    try {
      await post('/auth/logout');
    } finally {
      setUsuario(null);
    }
  }, []);

  const valor = useMemo(() => {
    const perfil = usuario?.perfil;
    return {
      usuario,
      setUsuario,
      carregando,
      configuracao,
      entrar,
      sair,
      recarregarUsuario,
      ehEquipe: perfil === 'TECNICO' || perfil === 'ADMIN',
      ehAdmin: perfil === 'ADMIN',
    };
  }, [usuario, carregando, configuracao, entrar, sair, recarregarUsuario]);

  return <ContextoSessao.Provider value={valor}>{children}</ContextoSessao.Provider>;
}

export const useSessao = () => useContext(ContextoSessao);

/** Rotas que exigem login. Também força a troca de senha pendente (primeiro acesso / senha temporária). */
export function Protegida() {
  const { usuario, carregando } = useSessao();
  const local = useLocation();
  if (carregando) return <Carregando tela />;
  if (!usuario) {
    const voltar = `${local.pathname}${local.search}`;
    return <Navigate to={`/login${voltar && voltar !== '/' ? `?voltar=${encodeURIComponent(voltar)}` : ''}`} replace />;
  }
  if (usuario.deveTrocarSenha && local.pathname !== '/trocar-senha') return <Navigate to="/trocar-senha" replace />;
  return <Outlet />;
}

/** Restringe um grupo de rotas a determinados perfis. */
export function SomentePerfis({ perfis }) {
  const { usuario } = useSessao();
  if (!perfis.includes(usuario?.perfil)) return <Navigate to="/chamados" replace />;
  return <Outlet />;
}
