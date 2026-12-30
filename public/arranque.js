// Ecrã de loading (o cesto que enche) e FAILSAFE. Ficheiro da própria origem: a CSP aceita-o sem hashes
// e não depende do Angular. A app chama cestoProgresso(0..1) e, no fim, cestoPronto().
// - Sai com tudo dentro, no mínimo 900 ms depois de abrir. O movimento é todo CSS em elementos HTML
//   (transform/opacity, no compositor); o JS só troca classes e só corre quando há alguma coisa a fazer.
// - Aos 8 s: se a app já arrancou (cestoProgresso foi chamado pelo Angular), sai na mesma;
//   se não arrancou, mostra "Algo correu mal ao abrir a app" com "Tentar outra vez" e "Limpar dados locais".
(function () {
  var el = document.getElementById('arranque');
  if (!el) return;
  var cena = el.querySelector('.cena');
  var its = el.querySelectorAll('.it');
  var frases = el.querySelectorAll('.frase');
  var calmo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var N = its.length, t0 = Date.now(), caidos = 0, alvo = 0, ultimo = 0, pronto = false, saiu = false, lado = 0, f = 0;
  var vivo = false; // o Angular já correu (chamou cestoProgresso)
  var GRADE = 30; // as decisões caem numa grelha de 30 ms desde o início (o ritmo de sempre)
  var timer = 0; // próximo passo agendado (0 = nada para fazer)

  // frases: a troca visível é CSS (index.html, tempos fixos); aqui só se diz aos leitores de ecrã qual está ativa
  var frasesTimer = setTimeout(function trocar() {
    if (f >= frases.length - 1) return;
    frases[f].classList.remove('ativa');
    frases[f].setAttribute('aria-hidden', 'true');
    f++;
    frases[f].classList.add('ativa');
    frases[f].removeAttribute('aria-hidden');
    frasesTimer = setTimeout(trocar, 1500);
  }, 1800);

  function esconderNativo() {
    try {
      var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SplashScreen;
      if (p) p.hide({ fadeOutDuration: 200 });
    } catch (e) {}
  }
  // o loading já está pintado (cesto vazio, igual ao splash nativo): o splash pode sair sem "flash"
  requestAnimationFrame(function () { requestAnimationFrame(esconderNativo); });

  // cada mudança é só uma classe: o movimento é CSS (no compositor), o JS não corre por frame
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
  // urgente = failsafe dos 8 s: sai já, sem esperar pelo cesto parado nem pela pintura da app
  function sair(urgente) {
    if (saiu) return;
    saiu = true;
    clearTimeout(timer);
    clearTimeout(frasesTimer);
    el.setAttribute('aria-busy', 'false');
    var tirar = function (e) {
      if (e && (e.target !== el || e.propertyName !== 'opacity')) return;
      el.removeEventListener('transitionend', tirar);
      if (!el.parentNode) return;
      el.parentNode.removeChild(el);
      // a app pode agora fazer o trabalho que adiou (ex.: desenhar as secções de baixo das Ofertas)
      window.cestoArranqueFora = true;
      try { window.dispatchEvent(new Event('cesto-arranque-fora')); } catch (e2) {}
    };
    var fadeFeito = false;
    var fade = function () {
      if (fadeFeito) return;
      fadeFeito = true;
      el.addEventListener('transitionend', tirar);
      el.classList.add('sair');
      setTimeout(tirar, 600);
    };
    // 1) espera que o cesto esteja parado (fim do último abanão: queda + 320 ms + 420 ms);
    // 2) mostra a app por baixo do loading (ainda tapada): a primeira pintura dela chega a ~1 s de GPU
    //    num Android antigo e, com nada a mexer, não se nota;
    // 3) o fade só começa quando os frames voltam a sair a tempo (5 seguidos < 34 ms; no máximo 2 s):
    //    a GPU rasteriza aos blocos, com intervalos, por isso 2 bons seguidos ainda enganavam;
    // 4) sai do DOM quando o fade acaba (transitionend), com 600 ms de segurança se o evento não vier
    var revelar = function () {
      document.documentElement.classList.remove('a-carregar');
      var desde = Date.now(), antes = 0, bons = 0;
      var frame = function (ts) {
        bons = antes && ts - antes < 34 ? bons + 1 : 0;
        antes = ts;
        if (bons >= 5 || Date.now() - desde > 2000) return fade();
        if (!fadeFeito) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      // sem frames (separador escondido): não fica preso
      setTimeout(fade, 2100);
    };
    var parado = urgente || calmo ? 0 : Math.max(0, ultimo + 740 - Date.now());
    if (urgente) {
      document.documentElement.classList.remove('a-carregar');
      requestAnimationFrame(function () { requestAnimationFrame(fade); });
    } else if (parado) setTimeout(revelar, parado);
    else revelar();
  }
  // o próximo ponto da grelha depois de agora (o de agora já passou) e não antes de "quando"
  function grelha(quando) {
    var k = Math.max(Math.floor((Date.now() - t0) / GRADE) + 1, Math.ceil((quando - t0) / GRADE));
    return t0 + k * GRADE;
  }
  // agenda o próximo passo só se houver alguma coisa para fazer
  function agendar() {
    if (saiu || timer) return;
    var quando = Infinity;
    if (caidos < alvo) quando = Math.min(quando, ultimo + (calmo ? 0 : pronto ? 110 : 180));
    else if (pronto && caidos === N) quando = Math.min(quando, Math.max(ultimo + (calmo ? 0 : 560), t0 + 900));
    if (quando === Infinity) return;
    var em = grelha(quando);
    timer = setTimeout(function () { timer = 0; passo(); }, Math.max(0, em - Date.now()));
  }
  function passo() {
    if (saiu) return;
    var agora = Date.now();
    if (caidos < alvo && agora - ultimo >= (calmo ? 0 : pronto ? 110 : 180)) cair();
    if (pronto && caidos === N && agora - ultimo >= (calmo ? 0 : 560) && agora - t0 >= 900) return sair();
    agendar();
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
    clearTimeout(timer);
    clearTimeout(frasesTimer);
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
    agendar();
  };
  window.cestoPronto = function () {
    vivo = true;
    if (pronto) return;
    pronto = true;
    alvo = N;
    for (var i = 0; i < its.length; i++) its[i].classList.remove('respira');
    agendar();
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
    sair(true);
  }, 8000);
})();
