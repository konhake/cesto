// Ecrã de loading (o cesto que enche) e FAILSAFE. Ficheiro da própria origem: a CSP aceita-o sem hashes
// e não depende do Angular. A app chama cestoProgresso(0..1) e, no fim, cestoPronto().
// - Sai com tudo dentro, no mínimo 900 ms depois de abrir.
// - Aos 8 s: se a app já arrancou (cestoProgresso foi chamado pelo Angular), sai na mesma;
//   se não arrancou, mostra "Algo correu mal ao abrir a app" com "Tentar outra vez" e "Limpar dados locais".
(function () {
  var el = document.getElementById('arranque');
  if (!el) return;
  var cena = el.querySelector('.cena');
  var its = el.querySelectorAll('.it');
  var frase = el.querySelector('.frase');
  var frases = ['A preparar as ofertas…', 'A comparar preços…', 'Quase pronto'];
  var calmo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var N = its.length, t0 = Date.now(), caidos = 0, alvo = 0, ultimo = 0, pronto = false, saiu = false, lado = 0, f = 0;
  var vivo = false; // o Angular já correu (chamou cestoProgresso)
  var rodar = setInterval(function () {
    if (f >= frases.length - 1) return clearInterval(rodar);
    frase.style.opacity = '0';
    setTimeout(function () { f++; frase.textContent = frases[f]; frase.style.opacity = '1'; }, 300);
  }, 1500);

  function esconderNativo() {
    try {
      var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SplashScreen;
      if (p) p.hide({ fadeOutDuration: 200 });
    } catch (e) {}
  }
  // o loading já está pintado (cesto vazio, igual ao splash nativo): o splash pode sair sem "flash"
  requestAnimationFrame(function () { requestAnimationFrame(esconderNativo); });

  function cair() {
    if (caidos > 0) its[caidos - 1].classList.remove('respira');
    var it = its[caidos++];
    it.classList.add('caiu');
    ultimo = Date.now();
    if (calmo) return;
    setTimeout(function () {
      cena.classList.remove('abana-a', 'abana-b');
      cena.classList.add((lado = 1 - lado) ? 'abana-a' : 'abana-b');
    }, 320);
    setTimeout(function () { if (!saiu && it === its[caidos - 1] && !pronto) it.classList.add('respira'); }, 560);
  }
  function sair() {
    if (saiu) return;
    saiu = true;
    clearInterval(rodar);
    el.setAttribute('aria-busy', 'false');
    el.classList.add('sair');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
  }
  function passo() {
    if (saiu) return;
    var agora = Date.now();
    if (caidos < alvo && agora - ultimo >= (calmo ? 0 : pronto ? 110 : 180)) cair();
    if (pronto && caidos === N && agora - ultimo >= (calmo ? 0 : 560) && agora - t0 >= 900) return sair();
    setTimeout(passo, 30);
  }

  // ---- failsafe: só com DOM (sem innerHTML), compatível com a CSP ----
  function botao(texto, classe, acao) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = classe;
    b.textContent = texto;
    b.addEventListener('click', acao);
    return b;
  }
  function limparLocal() {
    // limpa só caches: service worker, Cache Storage, sessão e chaves de cache. Ficam as listas,
    // as definições e a sessão da conta (IndexedDB do Firebase, com escritas por enviar).
    var tarefas = [];
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        tarefas.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
          return Promise.all(rs.map(function (r) { return r.unregister(); }));
        }));
      }
      if (window.caches && caches.keys) {
        tarefas.push(caches.keys().then(function (ks) {
          return Promise.all(ks.map(function (k) { return caches.delete(k); }));
        }));
      }
      sessionStorage.clear();
      ['cesto.update.ultima-consulta', 'cesto.update.release', 'cesto.update.ignorada', 'cesto.ultimo-erro-login'].forEach(function (k) {
        localStorage.removeItem(k);
      });
    } catch (e) {}
    var fim = function () { location.reload(); };
    Promise.all(tarefas).then(fim, fim);
    setTimeout(fim, 3000);
  }
  var falhou = false;
  function falha(motivo) {
    if (falhou || saiu) return;
    falhou = true;
    if (motivo) try { window.cestoRegistarErro && window.cestoRegistarErro(motivo); } catch (e) {}
    clearInterval(rodar);
    esconderNativo();
    el.classList.add('falhou');
    el.setAttribute('aria-busy', 'false');
    var caixa = document.createElement('div');
    caixa.className = 'falha';
    caixa.setAttribute('role', 'alert');
    var h = document.createElement('h1');
    h.textContent = 'Algo correu mal ao abrir a app';
    var p = document.createElement('p');
    p.textContent = 'Tenta outra vez. Se continuar, limpa os dados locais: as tuas listas e a conta ficam guardadas.';
    caixa.appendChild(h);
    caixa.appendChild(p);
    caixa.appendChild(botao('Tentar outra vez', 'principal', function () { location.reload(); }));
    caixa.appendChild(botao('Limpar dados locais e tentar', 'secundario', limparLocal));
    var erros = window.cestoErros || [];
    if (erros.length) {
      var texto = 'Cesto · ' + navigator.userAgent.replace(/\s*\(.*?\)\s*/, ' ') + '\n' + erros.join('\n');
      var pre = document.createElement('pre');
      pre.textContent = erros.join('\n');
      var copiar = botao('Copiar o erro', 'terciario', function () {
        var ok = function () { copiar.textContent = 'Copiado'; };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(texto).then(ok, ok);
        } catch (e) {}
        var range = document.createRange();
        range.selectNodeContents(pre);
        var s = getSelection();
        s.removeAllRanges();
        s.addRange(range);
        try { document.execCommand('copy'); ok(); } catch (e) {}
      });
      caixa.appendChild(pre);
      caixa.appendChild(copiar);
    }
    el.appendChild(caixa);
  }

  window.cestoProgresso = function (p) {
    vivo = true;
    var n = Math.min(N, Math.ceil(p * N - 1e-6));
    if (n > alvo) alvo = n;
  };
  window.cestoPronto = function () {
    vivo = true;
    if (pronto) return;
    pronto = true;
    alvo = N;
    for (var i = 0; i < its.length; i++) its[i].classList.remove('respira');
  };
  // o Angular não conseguiu arrancar (main.ts): mostra logo o ecrã de falha
  window.cestoFalhou = function (motivo) { falha(motivo || 'O arranque da app falhou.'); };

  alvo = 1;
  passo();
  setTimeout(function () {
    if (saiu || falhou) return;
    if (!vivo) return falha('A app não arrancou em 8 s.');
    window.cestoArranqueExpirou = true;
    try { window.dispatchEvent(new Event('cesto-arranque-expirou')); } catch (e) {}
    window.cestoPronto();
    sair();
  }, 8000);
})();
