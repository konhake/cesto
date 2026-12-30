// Frames de referência do ecrã de loading (cesto a encher) e comparação pixel a pixel.
// Determinístico: relógio falso do Playwright, bundle do Angular bloqueado, progresso em tempos fixos,
// e cada animação CSS pausada e posicionada com currentTime (= tempo falso desde que começou).
// Uso:
//   node e2e/loading-ref.mjs gravar     → docs/loading-ref/<tema>-<ms>.png (referência)
//   node e2e/loading-ref.mjs comparar   → e2e/screenshots/loading-ref/ e compara (≤ 0,5 % de píxeis diferentes)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const mode = process.argv[2] ?? 'comparar';
const ROOT = process.env.CESTO_LOADING_ROOT ?? join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const REF = join(import.meta.dirname, '..', 'docs', 'loading-ref');
const OUT = mode === 'gravar' ? REF : join(import.meta.dirname, 'screenshots', 'loading-ref');
await mkdir(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path || 'index.html'));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'text/html' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4335, r));

// progresso "real" simulado sempre nos mesmos tempos (ms de relógio falso)
const STEPS = { 300: 'cestoProgresso(0.4)', 700: 'cestoProgresso(0.6)', 1100: 'cestoProgresso(0.8)', 1400: 'cestoPronto()' };
const SAMPLES = [0, 300, 600, 900, 1200, 1500, 1800];
const TICK = 10;
const TOL = 0.005; // 0,5 % dos píxeis

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const browser = await chromium.launch();

async function frames(scheme) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'no-preference', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  // sem Angular: só o loading, com o progresso injetado pelo teste
  await page.route(/\/main-[^/]*\.js$/, (r) => r.fulfill({ contentType: 'text/javascript', body: '' }));
  // relógio parado: o tempo só anda com runFor (sem isto o tempo falso corre ao ritmo real durante o goto)
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('http://localhost:4335/', { waitUntil: 'load' });
  // regista e pausa cada animação nova, com o instante (falso) em que apareceu
  await page.evaluate(() => {
    window.__anims = new Map();
    window.__scan = (now) => {
      for (const a of document.getAnimations()) {
        if (!window.__anims.has(a)) {
          window.__anims.set(a, now);
          a.pause();
        }
      }
    };
    // só as animações vivas: mexer no currentTime de uma cancelada (classe trocada) fazia-a voltar a aplicar-se
    window.__pose = (now) => {
      for (const a of document.getAnimations()) {
        const start = window.__anims.get(a);
        if (start != null) a.currentTime = Math.max(0, now - start);
      }
    };
  });
  const shots = {};
  for (let t = 0; t <= Math.max(...SAMPLES); t += TICK) {
    if (STEPS[t]) await page.evaluate((code) => window.eval(code), STEPS[t]);
    // a cada tick: regista as novas e posiciona todas (uma transição que começa a meio lê o valor certo)
    await page.evaluate((now) => (window.__scan(now), window.__pose(now)), t);
    if (SAMPLES.includes(t)) {
      if (process.env.CESTO_LOADING_DEBUG) console.log(scheme, t, await page.evaluate(() => JSON.stringify({ cena: getComputedStyle(document.querySelector('.cena')).transform, anims: document.getAnimations().map((a) => `${a.animationName ?? a.transitionProperty}@${Math.round(a.currentTime)}`) })));
      shots[t] = await page.screenshot({ path: join(OUT, `${scheme === 'light' ? 'claro' : 'escuro'}-${String(t).padStart(4, '0')}.png`), animations: 'allow' });
    }
    await page.clock.runFor(TICK);
  }
  await ctx.close();
  return shots;
}

/** Fração de píxeis diferentes (canal com diferença > 24 em 255), calculada no browser. */
async function diff(page, a, b) {
  return page.evaluate(
    async ([x, y]) => {
      const load = async (s) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + s;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height).data;
      };
      const [p, q] = await Promise.all([load(x), load(y)]);
      if (p.length !== q.length) return 1;
      let n = 0;
      for (let i = 0; i < p.length; i += 4) {
        if (Math.abs(p[i] - q[i]) > 24 || Math.abs(p[i + 1] - q[i + 1]) > 24 || Math.abs(p[i + 2] - q[i + 2]) > 24) n++;
      }
      return n / (p.length / 4);
    },
    [a.toString('base64'), b.toString('base64')],
  );
}

const cmp = mode === 'comparar' ? await browser.newPage() : null;
for (const scheme of ['light', 'dark']) {
  const shots = await frames(scheme);
  const tag = scheme === 'light' ? 'claro' : 'escuro';
  if (!cmp) {
    console.log(`${tag}: ${Object.keys(shots).length} frames gravados em docs/loading-ref/`);
    continue;
  }
  for (const t of SAMPLES) {
    const ref = await readFile(join(REF, `${tag}-${String(t).padStart(4, '0')}.png`));
    const d = await diff(cmp, ref, shots[t]);
    check(d <= TOL, `${tag} ${t} ms: ${(d * 100).toFixed(3)} % de píxeis diferentes (≤ 0,5 %)`);
  }
}
await browser.close();
server.close();
if (results.length) {
  console.log(results.join('\n'));
  const bad = results.filter((r) => r.startsWith('FALHOU')).length;
  console.log(`\n${results.length - bad} OK, ${bad} falharam`);
}
