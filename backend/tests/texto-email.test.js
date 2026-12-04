import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlParaTexto, textoDaResposta } from '../src/lib/texto-email.js';

test('HTML do Outlook vira texto legível', () => {
  const html = '<html><head><style>p{color:red}</style></head><body><p>Bom dia,</p><p>A impressora&nbsp;do 2&ordm; andar n&#227;o imprime &amp; trava.</p><ul><li>Sala 1</li><li>Sala 2</li></ul>Obrigado<br>Ana</body></html>';
  const texto = htmlParaTexto(html);
  assert.ok(!texto.includes('color:red'), 'remove CSS');
  assert.ok(!/<[^>]+>/.test(texto), 'remove tags');
  assert.match(texto, /^Bom dia,\n/);
  assert.match(texto, /impressora do 2/);
  assert.match(texto, /não imprime & trava/);
  assert.match(texto, /• Sala 1\n• Sala 2/);
  assert.match(texto, /Obrigado\nAna$/);
});

test('resposta do Outlook em português: mantém só o texto novo', () => {
  const corpo = [
    'Pode fechar, voltou a funcionar.',
    '',
    'De: Central de Chamados Selletiva <chamados@selletivaseguros.com.br>',
    'Enviado: terça-feira, 1 de dezembro de 2026 10:00',
    'Para: Ana Ribeiro <ana@selletivaseguros.com.br>',
    'Assunto: [Chamado #12] Impressora sem toner',
    '',
    'Seu chamado foi atualizado...',
  ].join('\r\n');
  assert.equal(textoDaResposta(corpo), 'Pode fechar, voltou a funcionar.');
});

test('resposta no estilo Gmail e linhas citadas com ">"', () => {
  const corpo = 'Segue o print.\n\nEm ter., 1 de dez. de 2026 às 10:00, Central <c@x.com> escreveu:\n> texto antigo';
  assert.equal(textoDaResposta(corpo), 'Segue o print.');
  assert.equal(textoDaResposta('Obrigado!\n> citado\n>> mais antigo'), 'Obrigado!');
});

test('separador "Mensagem original" e inglês', () => {
  assert.equal(textoDaResposta('Ok\n-----Original Message-----\nFrom: x'), 'Ok');
  assert.equal(textoDaResposta('Feito\n\nOn Tue, Dec 1, 2026 at 10:00 AM Central wrote:\n> a'), 'Feito');
});

test('quando tudo é citação, devolve o texto original', () => {
  assert.equal(textoDaResposta('> só citação'), '> só citação');
  assert.equal(textoDaResposta(''), '');
});
