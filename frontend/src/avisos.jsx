import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

const ContextoAvisos = createContext(() => {});
const ICONES = { sucesso: CircleCheck, erro: CircleAlert, info: Info };

/** Mensagens rápidas (canto inferior direito), lidas por leitores de tela via aria-live. */
export function AvisosProvider({ children }) {
  const [avisos, setAvisos] = useState([]);
  const proximo = useRef(1);

  const fechar = useCallback((id) => setAvisos((lista) => lista.filter((a) => a.id !== id)), []);
  const avisar = useCallback(
    (texto, tipo = 'sucesso', duracaoMs = tipo === 'erro' ? 8000 : 5000) => {
      const id = proximo.current++;
      setAvisos((lista) => [...lista.slice(-3), { id, texto, tipo }]);
      window.setTimeout(() => fechar(id), duracaoMs);
    },
    [fechar],
  );
  const valor = useMemo(() => avisar, [avisar]);

  return (
    <ContextoAvisos.Provider value={valor}>
      {children}
      <div className="avisos" aria-live="polite" aria-atomic="false">
        {avisos.map((a) => {
          const Icone = ICONES[a.tipo] ?? Info;
          return (
            <div key={a.id} className={`aviso aviso-${a.tipo}`} role={a.tipo === 'erro' ? 'alert' : 'status'}>
              <Icone size={18} aria-hidden="true" />
              <span>{a.texto}</span>
              <button type="button" className="aviso-fechar" onClick={() => fechar(a.id)} aria-label="Fechar mensagem">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ContextoAvisos.Provider>
  );
}

export const useAvisos = () => useContext(ContextoAvisos);
