import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Carrega dados da API e recarrega quando as dependências mudam.
 * Ao recarregar, mantém os dados anteriores na tela (sem "piscar"): use `carregando` para esmaecer.
 * @param {(sinal: AbortSignal) => Promise<any>} carregar
 * @param {any[]} dependencias
 */
export function usarDados(carregar, dependencias = []) {
  const [estado, setEstado] = useState({ dados: null, erro: null, carregando: true });
  const [versao, setVersao] = useState(0);
  const carregarRef = useRef(carregar);
  carregarRef.current = carregar;

  useEffect(() => {
    const controle = new AbortController();
    setEstado((atual) => ({ ...atual, carregando: true, erro: null }));
    carregarRef
      .current(controle.signal)
      .then((dados) => {
        if (!controle.signal.aborted) setEstado({ dados, erro: null, carregando: false });
      })
      .catch((erro) => {
        if (erro?.name === 'AbortError' || controle.signal.aborted) return;
        setEstado((atual) => ({ ...atual, erro, carregando: false }));
      });
    return () => controle.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencias, versao]);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  const definirDados = useCallback((dados) => setEstado((atual) => ({ ...atual, dados: typeof dados === 'function' ? dados(atual.dados) : dados })), []);
  return { ...estado, recarregar, definirDados };
}
