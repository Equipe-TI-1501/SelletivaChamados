/*
 * Aplica o tema salvo (claro/escuro) antes da primeira pintura, para a tela não piscar em claro.
 * Fica num arquivo separado (e não dentro do index.html) porque a CSP da aplicação só permite
 * scripts do próprio site. A chave 'selletiva-tema' é a mesma de src/tema.js: altere os dois juntos.
 */
(function () {
  try {
    if (localStorage.getItem('selletiva-tema') === 'escuro') {
      document.documentElement.setAttribute('data-tema', 'escuro');
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#8E2822');
    }
  } catch (e) {
    // Armazenamento indisponível: fica o tema claro (padrão).
  }
})();
