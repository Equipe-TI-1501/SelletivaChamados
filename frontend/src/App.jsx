import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AvisosProvider } from './avisos.jsx';
import { Protegida, SessaoProvider, SomentePerfis } from './sessao.jsx';
import Layout from './componentes/Layout.jsx';
import Login from './paginas/Login.jsx';
import EsqueciSenha from './paginas/EsqueciSenha.jsx';
import RedefinirSenha from './paginas/RedefinirSenha.jsx';
import TrocarSenha from './paginas/TrocarSenha.jsx';
import Chamados from './paginas/Chamados.jsx';
import NovoChamado from './paginas/NovoChamado.jsx';
import DetalheChamado from './paginas/DetalheChamado.jsx';
import Notificacoes from './paginas/Notificacoes.jsx';
import MeuPerfil from './paginas/MeuPerfil.jsx';
import NaoEncontrada from './paginas/NaoEncontrada.jsx';

// Telas da equipe e da administração: carregadas sob demanda (o usuário comum nunca baixa esse código)
const Painel = lazy(() => import('./paginas/Painel.jsx'));
const Relatorios = lazy(() => import('./paginas/Relatorios.jsx'));
const Usuarios = lazy(() => import('./paginas/admin/Usuarios.jsx'));
const Departamentos = lazy(() => import('./paginas/admin/Departamentos.jsx'));
const Categorias = lazy(() => import('./paginas/admin/Categorias.jsx'));
const Configuracoes = lazy(() => import('./paginas/admin/Configuracoes.jsx'));
const Integracoes = lazy(() => import('./paginas/admin/Integracoes.jsx'));

export default function App() {
  return (
    <BrowserRouter>
      <AvisosProvider>
        <SessaoProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/esqueci-senha" element={<EsqueciSenha />} />
            <Route path="/redefinir-senha" element={<RedefinirSenha />} />
            <Route element={<Protegida />}>
              <Route path="/trocar-senha" element={<TrocarSenha />} />
              <Route element={<Layout />}>
                <Route index element={<Navigate to="/chamados" replace />} />
                <Route path="chamados" element={<Chamados />} />
                <Route path="chamados/novo" element={<NovoChamado />} />
                <Route path="chamados/:id" element={<DetalheChamado />} />
                <Route path="notificacoes" element={<Notificacoes />} />
                <Route path="perfil" element={<MeuPerfil />} />
                <Route element={<SomentePerfis perfis={['TECNICO', 'ADMIN']} />}>
                  <Route path="painel" element={<Painel />} />
                  <Route path="relatorios" element={<Relatorios />} />
                </Route>
                <Route path="admin" element={<SomentePerfis perfis={['ADMIN']} />}>
                  <Route index element={<Navigate to="usuarios" replace />} />
                  <Route path="usuarios" element={<Usuarios />} />
                  <Route path="departamentos" element={<Departamentos />} />
                  <Route path="categorias" element={<Categorias />} />
                  <Route path="configuracoes" element={<Configuracoes />} />
                  <Route path="integracoes" element={<Integracoes />} />
                </Route>
                <Route path="*" element={<NaoEncontrada />} />
              </Route>
            </Route>
          </Routes>
        </SessaoProvider>
      </AvisosProvider>
    </BrowserRouter>
  );
}
