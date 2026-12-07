/**
 * Tema claro / escuro.
 *
 * - A escolha fica no localStorage do navegador (CHAVE). Sem escolha salva, vale o tema claro.
 * - O atributo data-tema="escuro" no <html> liga as cores do tema escuro, definidas só em variáveis CSS
 *   (estilos/base.css e graficos/graficos.css). Nenhum componente precisa saber o tema para se pintar.
 * - public/tema-inicial.js aplica o tema salvo antes da primeira pintura, para a tela não piscar em claro.
 *   Ele usa a mesma CHAVE: altere os dois juntos.
 */
import { useEffect, useState } from 'react';

const CHAVE = 'selletiva-tema';
/** Cor da barra do navegador no celular (meta theme-color), igual ao início do cabeçalho em cada tema. */
const COR_NAVEGADOR = { claro: '#AB322B', escuro: '#8E2822' };

function temaDoDocumento() {
  return document.documentElement.dataset.tema === 'escuro' ? 'escuro' : 'claro';
}

function aplicarTema(tema) {
  const raiz = document.documentElement;
  if (tema === 'escuro') raiz.dataset.tema = 'escuro';
  else delete raiz.dataset.tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COR_NAVEGADOR[tema]);
}

/** Tema atual e função para alternar entre claro e escuro (salvando a escolha). */
export function usarTema() {
  const [tema, setTema] = useState(temaDoDocumento);

  // Outra aba trocou o tema: acompanha a mudança.
  useEffect(() => {
    const aoMudarEmOutraAba = (evento) => {
      if (evento.key !== CHAVE) return;
      const novo = evento.newValue === 'escuro' ? 'escuro' : 'claro';
      aplicarTema(novo);
      setTema(novo);
    };
    window.addEventListener('storage', aoMudarEmOutraAba);
    return () => window.removeEventListener('storage', aoMudarEmOutraAba);
  }, []);

  const alternar = () => {
    const novo = tema === 'escuro' ? 'claro' : 'escuro';
    aplicarTema(novo);
    try {
      localStorage.setItem(CHAVE, novo);
    } catch {
      // Armazenamento bloqueado (ex.: política do navegador): o tema vale só até fechar a página.
    }
    setTema(novo);
  };

  return { tema, alternar };
}
