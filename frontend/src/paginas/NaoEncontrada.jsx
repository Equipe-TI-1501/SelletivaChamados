import { Link } from 'react-router';
import { SearchX } from 'lucide-react';
import { Vazio } from '../componentes/ui.jsx';

export default function NaoEncontrada() {
  return (
    <div className="pagina">
      <Vazio icone={SearchX} titulo="Página não encontrada">
        O endereço não existe ou foi alterado. <Link to="/chamados">Ir para os chamados</Link>.
      </Vazio>
    </div>
  );
}
