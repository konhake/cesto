// Corre antes de pintar (no <head>), como ficheiro da própria origem: a CSP (script-src 'self') aceita-o
// sem hashes. 1) tema claro/escuro sem "flash"; 2) regista os primeiros erros (sem dados pessoais)
// para o ecrã "Algo correu mal ao abrir a app" (arranque.js).
(function () {
  // enquanto o loading tapa o ecrã (fundo opaco), a app não é pintada: sem isto o Chrome repinta e
  // recalcula as camadas da página inteira por baixo a cada frame da animação (o arranque.js tira a classe)
  document.documentElement.classList.add('a-carregar');
  try {
    var t = JSON.parse(localStorage.getItem('cesto.definicoes.v1') || '{}').theme;
    var dark = t === 'escuro' || (t !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('ion-palette-dark');
  } catch (e) {}

  // máscara: emails, tokens/IDs longos e coordenadas nunca ficam no texto do erro
  function limpar(s) {
    return String(s || '')
      .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '•••@•••')
      .replace(/[A-Za-z0-9_\-]{24,}/g, '•••')
      .replace(/-?\d{1,3}\.\d{3,}/g, '•••')
      .slice(0, 300);
  }
  function ficheiro(u) {
    return String(u || '').split('?')[0].split('/').pop();
  }
  var erros = (window.cestoErros = []);
  function guardar(texto) {
    erros.push(limpar(texto));
    if (erros.length > 3) erros.shift();
  }
  window.cestoRegistarErro = guardar;
  window.addEventListener('error', function (e) {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) {
      guardar('Não carregou: ' + ficheiro(e.target.src || e.target.href));
    } else {
      guardar((e.message || 'Erro') + ' (' + ficheiro(e.filename) + ':' + (e.lineno || 0) + ')');
    }
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    guardar('Promessa rejeitada: ' + (r && (r.message || r.code) ? r.message || r.code : r));
  });
  document.addEventListener('securitypolicyviolation', function (e) {
    guardar('CSP bloqueou ' + (e.violatedDirective || '') + ': ' + (ficheiro(e.blockedURI) || 'script inline'));
  });
})();
