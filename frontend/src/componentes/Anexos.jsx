import { useId, useState } from 'react';
import { Paperclip, Trash2, Upload } from 'lucide-react';
import { EXTENSOES_ANEXO, extensao, tamanho } from '../formatos.js';

export const MAX_ARQUIVOS = 5;
export const MAX_MB = 10;

/** Valida a lista no navegador (o servidor valida de novo). Retorna a mensagem de erro ou ''. */
export function validarArquivos(lista) {
  if (lista.length > MAX_ARQUIVOS) return `Envie no máximo ${MAX_ARQUIVOS} anexos por vez.`;
  for (const f of lista) {
    if (!EXTENSOES_ANEXO.includes(extensao(f.name))) return `"${f.name}": tipo de arquivo não permitido.`;
    if (f.size > MAX_MB * 1024 * 1024) return `"${f.name}" tem mais de ${MAX_MB} MB.`;
  }
  return '';
}

/** Área de anexos: clicar para escolher ou arrastar e soltar. */
export default function SeletorAnexos({ arquivos, onMudar, erro, compacto = false }) {
  const id = useId();
  const [arrastando, setArrastando] = useState(false);

  const adicionar = (novos) => {
    const lista = [...arquivos];
    for (const f of novos) {
      if (!lista.some((x) => x.name === f.name && x.size === f.size)) lista.push(f);
    }
    onMudar(lista);
  };

  return (
    <div className={compacto ? 'anexos anexos-compacto' : 'anexos'}>
      <label
        htmlFor={id}
        className={arrastando ? 'zona-anexos arrastando' : 'zona-anexos'}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          adicionar([...e.dataTransfer.files]);
        }}
      >
        {compacto ? <Paperclip size={16} aria-hidden="true" /> : <Upload size={22} aria-hidden="true" />}
        <span>
          {compacto ? 'Anexar arquivos' : 'Clique para escolher ou arraste os arquivos aqui'}
          {!compacto && (
            <small>
              Até {MAX_ARQUIVOS} arquivos de {MAX_MB} MB: imagens, PDF, Office, TXT/LOG, ZIP, e-mails (.msg/.eml)
            </small>
          )}
        </span>
        <input
          id={id}
          type="file"
          multiple
          accept={EXTENSOES_ANEXO.join(',')}
          className="visualmente-oculto"
          onChange={(e) => {
            adicionar([...e.target.files]);
            e.target.value = '';
          }}
        />
      </label>
      {erro && (
        <div className="campo-erro" role="alert">
          {erro}
        </div>
      )}
      {arquivos.length > 0 && (
        <ul className="lista-anexos">
          {arquivos.map((f, i) => (
            <li key={`${f.name}-${f.size}`}>
              <Paperclip size={14} aria-hidden="true" />
              <span className="anexo-nome">{f.name}</span>
              <span className="texto-suave">{tamanho(f.size)}</span>
              <button type="button" className="botao-icone" onClick={() => onMudar(arquivos.filter((_, j) => j !== i))} aria-label={`Remover ${f.name}`}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
