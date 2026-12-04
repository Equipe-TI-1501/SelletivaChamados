import { Link } from 'react-router';
import { ArrowRight, CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { Dica } from '../componentes/ui.jsx';

const ICONES = { critico: CircleAlert, alerta: TriangleAlert, bom: CircleCheck };

/**
 * Cartão de indicador (stat tile): rótulo, número em destaque e contexto.
 * Situação (bom/alerta/crítico) sempre com ícone + texto, nunca só pela cor; o número usa a tinta de texto.
 */
export default function Indicador({ rotulo, valor, detalhe, dica, situacao, link }) {
  const Icone = situacao ? ICONES[situacao.tipo] : null;
  return (
    <div className="indicador">
      <span className="indicador-rotulo">
        {rotulo}
        {dica && <Dica texto={dica} rotulo={`Sobre: ${rotulo}`} />}
      </span>
      <span className="indicador-valor">{valor}</span>
      {situacao && (
        <span className={`indicador-situacao situacao-${situacao.tipo}`}>
          <Icone size={14} aria-hidden="true" /> {situacao.texto}
        </span>
      )}
      {detalhe && <span className="indicador-detalhe">{detalhe}</span>}
      {link && (
        <Link to={link.para} className="indicador-link">
          {link.texto} <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
