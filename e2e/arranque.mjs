// Ecrã de loading (cesto a encher): frames com rede lenta, itens ligados ao progresso, tempo mínimo,
// timeout de 8 s, sem "flash" branco, sem JS, movimento reduzido.
// Uso: npm run e2e:arranque (serve dist-e2e-local)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'arranque');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\])+/, '');
  const file = join(ROOT, path || 'index.html');
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4333, r));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();

/** Regista quando o loading começa a sair (classe "sair") e quando sai do DOM. */
const probe = () => {
  window.__arr = { sair: null, fora: null, frases: [], caidos: [], respira: false, caidosAoSair: null };
  new MutationObserver(() => {
    const el = document.getElementById('arranque');
    if (el && el.classList.contains('sair') && window.__arr.sair == null) {
      window.__arr.sair = performance.now();
      window.__arr.caidosAoSair = el.querySelectorAll('.it.caiu').length;
    }
    if (el) {
      const n = el.querySelectorAll('.it.caiu').length;
      while (window.__arr.caidos.length < n) window.__arr.caidos.push(performance.now());
      if (el.querySelector('.it.respira')) window.__arr.respira = true;
    }
    if (el) {
      const f = el.querySelector('.frase')?.textContent;
      if (f && window.__arr.frases.at(-1) !== f) window.__arr.frases.push(f);
    }
    if (!el && document.body && window.__arr.fora == null && window.__arr.visto) window.__arr.fora = performance.now();
    if (el) window.__arr.visto = true;
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
};

async function pixel(page, buf) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d');
    g.drawImage(img, 0, 0);
    return Array.from(g.getImageData(12, 12, 1, 1).data.slice(0, 3));
  }, buf.toString('base64'));
}

async function run(name, { scheme = 'light', delay = 0, stuck = false, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-PT', colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
  await ctx.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  await ctx.addInitScript(probe);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (delay || stuck) {
    await page.route('**/data/**', async (route) => {
      if (stuck) return; // nunca responde
      await wait(delay);
      await route.continue();
    });
  }
  await page.goto('http://localhost:4333/#/ofertas', { waitUntil: 'commit' });
  return { ctx, page, errors };
}

// 1) rede lenta (dados a 2,5 s): início, meio, fim — claro e escuro
for (const scheme of ['light', 'dark']) {
  const tag = `[${scheme === 'light' ? 'claro' : 'escuro'}]`;
  const { ctx, page, errors } = await run(`lento-${scheme}`, { scheme, delay: 2500 });
  await page.waitForSelector('#arranque');
  const f1 = await page.screenshot({ path: join(OUT, `${scheme}-1-inicio.png`) });
  const px = await pixel(page, f1);
  check(px.join() !== '255,255,255' && (scheme === 'light' ? px[0] + px[1] + px[2] > 540 : px[0] + px[1] + px[2] < 150), `${tag} primeiro frame já com o fundo do tema, sem branco (${px.join(',')})`);
  const n0 = await page.locator('#arranque .it.caiu').count();
  check(n0 <= 2, `${tag} começa quase vazio (${n0} itens)`);
  const c = await page.evaluate(() => {
    const r = document.querySelector('#arranque .cena').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: innerWidth, h: innerHeight };
  });
  check(Math.abs(c.x - c.w / 2) <= 1 && Math.abs(c.y - c.h / 2) <= 1, `${tag} cesto no centro do ecrã, como o splash nativo`);
  await wait(450);
  await page.screenshot({ path: join(OUT, `${scheme}-2-cai.png`) });
  await wait(1050);
  await page.screenshot({ path: join(OUT, `${scheme}-3-meio.png`) });
  const n1 = await page.locator('#arranque .it.caiu').count();
  check(n1 >= 2 && n1 < 5, `${tag} a meio, cesto meio cheio (${n1} de 5)`);
  check(await page.evaluate(() => window.__arr.respira), `${tag} enquanto espera, o último item "respira"`);
  check((await page.locator('#arranque').count()) === 1, `${tag} a meio do carregamento o loading continua`);
  await page.waitForFunction(() => document.querySelectorAll('#arranque .it.caiu').length === 5, null, { timeout: 10000, polling: 20 });
  await wait(450);
  await page.screenshot({ path: join(OUT, `${scheme}-4-cheio.png`) });
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  await page.screenshot({ path: join(OUT, `${scheme}-5-fim.png`) });
  const a = await page.evaluate(() => window.__arr);
  check(a.frases.includes('A comparar preços…'), `${tag} a frase roda (${a.frases.join(' → ')})`);
  check(a.sair != null && a.fora != null && a.fora - a.sair >= 300 && a.fora - a.sair <= 600, `${tag} sai com fade de ~350 ms (${Math.round(a.fora - a.sair)} ms)`);
  check(a.sair >= 2400, `${tag} só sai depois de chegarem os dados (${Math.round(a.sair)} ms)`);
  check(a.caidosAoSair === 5, `${tag} sai com o cesto cheio (${a.caidosAoSair} de 5)`);
  const gaps = a.caidos.slice(1).map((x, i) => x - a.caidos[i]);
  check(gaps.every((g) => g >= 90), `${tag} os itens caem um a um (${gaps.map(Math.round).join(', ')} ms)`);
  check((await page.locator('app-ofertas app-group-card').count()) > 0, `${tag} no fim, as Ofertas estão lá`);
  check(!errors.length, `${tag} sem erros ${errors.join(' | ')}`);
  await ctx.close();
}

// 2) rede rápida: fica pelo menos 900 ms (não pisca), cheio, e não mais do que precisa
{
  const { ctx, page } = await run('rapido');
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  const a = await page.evaluate(() => window.__arr);
  check(a.sair >= 890 && a.sair < 2500, `[rápido] visível pelo menos 900 ms (começa a sair aos ${Math.round(a.sair)} ms)`);
  check(a.caidosAoSair === 5, `[rápido] sai com o cesto cheio (${a.caidosAoSair} de 5)`);
  await ctx.close();
}

// 3) dados que nunca chegam: ao fim de 8 s mostra a app e um aviso discreto
{
  const { ctx, page } = await run('preso', { stuck: true });
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 12000 });
  const a = await page.evaluate(() => window.__arr);
  check(a.sair >= 7900 && a.sair <= 8800, `[preso] sai sozinho aos 8 s (${Math.round(a.sair)} ms)`);
  const t = await page.locator('app-toast-host .toast:not(.leaving)').first().evaluate((e) => e.querySelector('.msg')?.textContent ?? '').catch(() => '');
  check(/Ainda a carregar os folhetos/.test(t), `[preso] aviso discreto ("${t}")`);
  await page.screenshot({ path: join(OUT, 'preso-8s.png') });
  await ctx.close();
}

// 4) movimento reduzido: cesto já cheio, sem quedas nem "respirar", só fade
for (const scheme of ['light', 'dark']) {
  const { ctx, page } = await run('reduzido', { scheme, reduced: true, delay: 1500 });
  await page.waitForSelector('#arranque');
  await wait(150);
  const st = await page.evaluate(() => ({
    its: [...document.querySelectorAll('#arranque .it')].map((e) => [getComputedStyle(e).opacity, getComputedStyle(e).animationName]),
    cena: getComputedStyle(document.querySelector('#arranque .cena')).animationName,
  }));
  check(st.its.every(([o, a]) => o === '1' && a === 'none'), `[movimento reduzido ${scheme}] os 5 itens já estão no cesto, sem quedas`);
  check(st.cena === 'arr-aparece', `[movimento reduzido ${scheme}] só um fade (${st.cena})`);
  await wait(400);
  await page.screenshot({ path: join(OUT, `reduzido-${scheme}.png`) });
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  const a = await page.evaluate(() => window.__arr);
  check(a.sair != null && !a.respira, `[movimento reduzido ${scheme}] sai sem "respirar"`);
  await ctx.close();
}

// 5) sem JavaScript: cesto cheio e uma frase a dizer porquê (sem ficar a "carregar" para sempre)
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto('http://localhost:4333/');
  const txt = await page.locator('#arranque').innerText();
  check(/precisa de JavaScript/.test(txt) && !/A preparar/.test(txt), `[sem JS] diz que precisa de JavaScript ("${txt.replace(/\s+/g, ' ').trim()}")`);
  const op = await page.locator('#arranque .it').evaluateAll((l) => l.map((e) => getComputedStyle(e).opacity));
  check(op.every((o) => o === '1'), '[sem JS] cesto cheio, parado');
  await page.screenshot({ path: join(OUT, 'sem-js.png') });
  await ctx.close();
}

// 6) esperas curtas: mini-cesto no botão (Conta › Recarregar dados), claro e escuro
for (const scheme of ['light', 'dark']) {
  const { ctx, page } = await run('mini', { scheme });
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  await page.goto('http://localhost:4333/#/conta');
  const btn = page.locator('app-conta .reload ion-button');
  await btn.waitFor();
  await page.route('**/data/**', async (route) => { await wait(1500); await route.continue(); });
  await btn.click();
  const mini = page.locator('app-conta .reload app-mini-cesto');
  await mini.waitFor({ timeout: 3000 });
  await wait(350);
  const anim = await mini.evaluate((e) => getComputedStyle(e.shadowRoot?.querySelector('.bola') ?? e.querySelector('.bola')).animationName);
  check(/mini-cai$/.test(anim), `[mini-cesto ${scheme}] bola a cair no cesto (${anim})`);
  await page.locator('app-conta .reload').screenshot({ path: join(OUT, `mini-cesto-${scheme}.png`) });
  await mini.waitFor({ state: 'detached', timeout: 10000 });
  check(true, `[mini-cesto ${scheme}] desaparece quando acaba`);
  await ctx.close();
}

// 7) peso e CSS proibido no index.html
{
  const html = await readFile(join(import.meta.dirname, '..', 'src', 'index.html'), 'utf8');
  check(Buffer.byteLength(html) < 15000, `index.html com ${Buffer.byteLength(html)} bytes (< 15 KB)`);
  check(!/backdrop-filter|filter\s*:\s*blur|will-change|mix-blend-mode/.test(html), 'sem backdrop-filter, blur, will-change nem mix-blend-mode');
}

await browser.close();
server.close();
console.log(results.join('\n'));
