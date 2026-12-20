// Ecrã de loading: 3 frames com rede lenta, tempo mínimo, timeout de 8 s, sem "flash" branco.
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
  window.__arr = { sair: null, fora: null, frases: [] };
  new MutationObserver(() => {
    const el = document.getElementById('arranque');
    if (el && el.classList.contains('sair') && window.__arr.sair == null) window.__arr.sair = performance.now();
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
  await wait(1500);
  await page.screenshot({ path: join(OUT, `${scheme}-2-meio.png`) });
  check((await page.locator('#arranque').count()) === 1, `${tag} a meio do carregamento o loading continua`);
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  await page.screenshot({ path: join(OUT, `${scheme}-3-fim.png`) });
  const a = await page.evaluate(() => window.__arr);
  check(a.frases.includes('A comparar preços…'), `${tag} a frase roda (${a.frases.join(' → ')})`);
  check(a.sair != null && a.fora != null && a.fora - a.sair >= 300 && a.fora - a.sair <= 600, `${tag} sai com fade de ~350 ms (${Math.round(a.fora - a.sair)} ms)`);
  check(a.sair >= 2400, `${tag} só sai depois de chegarem os dados (${Math.round(a.sair)} ms)`);
  check((await page.locator('app-ofertas app-group-card').count()) > 0, `${tag} no fim, as Ofertas estão lá`);
  check(!errors.length, `${tag} sem erros ${errors.join(' | ')}`);
  await ctx.close();
}

// 2) rede rápida: fica pelo menos 600 ms (não pisca), e não mais do que precisa
{
  const { ctx, page } = await run('rapido');
  await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  const a = await page.evaluate(() => window.__arr);
  check(a.sair >= 590 && a.sair < 2500, `[rápido] visível pelo menos 600 ms (começa a sair aos ${Math.round(a.sair)} ms)`);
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

// 4) movimento reduzido: sem "respirar"
{
  const { ctx, page } = await run('reduzido', { reduced: true, delay: 1500 });
  await page.waitForSelector('#arranque');
  const anim = await page.locator('#arranque .logo').evaluate((e) => getComputedStyle(e).animationName);
  check(anim === 'none', `[movimento reduzido] logótipo parado (${anim})`);
  await ctx.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
