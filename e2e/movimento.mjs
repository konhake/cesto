// Movimento: frames de transições (separador, folha de baixo, adicionar ao cesto, expandir secção,
// navegar para "Ver tudo"), confirma que TODAS as animações em curso só mexem em transform/opacity,
// que não há long tasks > 50 ms e que "reduzir movimento" troca deslizes por fades.
// Uso: npm run e2e:movimento
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'movimento');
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
await new Promise((r) => server.listen(4340, r));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const ALLOWED = new Set(['transform', 'opacity', 'offset', 'easing', 'composite', 'computedOffset']);

/** Instala, na página, um registo de todas as animações e das long tasks. */
const probe = () => {
  window.__props = new Set();
  window.__names = new Set();
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: false });
  const tick = () => {
    for (const a of document.getAnimations()) {
      window.__names.add(a.animationName ?? a.transitionProperty ?? a.constructor.name);
      for (const k of a.effect?.getKeyframes?.() ?? []) for (const p of Object.keys(k)) window.__props.add(p);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const read = (page) => page.evaluate(() => ({ props: [...window.__props], names: [...window.__names], long: window.__long }));
const reset = (page) => page.evaluate(() => { window.__props.clear(); window.__names.clear(); window.__long.length = 0; });

const browser = await chromium.launch();
for (const reduced of [false, true]) {
  const label = reduced ? '[reduzido]' : '[normal]';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-PT', serviceWorkers: 'block', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('cesto.bem-vindo', '1');
    localStorage.setItem('cesto.listas.v1', JSON.stringify({ activeId: 'l1', lists: [{ id: 'l1', name: 'Semana', updatedAt: new Date().toISOString(), items: ['leite', 'pão', 'ovos', 'banana', 'arroz'].map((name, i) => ({ id: 'i' + i, name, qty: 1, mode: 'geral', compareBy: 'unit' })) }] }));
  });
  await page.goto('http://localhost:4340/');
  await page.waitForSelector('app-ofertas app-group-card');
  await page.waitForTimeout(1200);
  await page.evaluate(probe);
  const frames = async (name, action, at = [0, 60, 120, 220]) => {
    await reset(page);
    const t0 = Date.now();
    const p = action();
    for (const [i, ms] of at.entries()) {
      const wait = ms - (Date.now() - t0);
      if (wait > 0) await page.waitForTimeout(wait);
      if (!reduced) await page.screenshot({ path: join(OUT, `${name}-${i + 1}-${ms}ms.png`) });
    }
    await p;
    await page.waitForTimeout(400);
    const r = await read(page);
    const bad = r.props.filter((x) => !ALLOWED.has(x));
    check(bad.length === 0, `${label} ${name}: só transform/opacity (${r.props.filter((x) => !['offset', 'easing', 'composite', 'computedOffset'].includes(x)).join(', ') || 'sem animação'})`);
    check(r.long.every((d) => d <= 50), `${label} ${name}: sem long tasks > 50 ms (${r.long.join(', ') || 'nenhuma'})`);
    return r;
  };

  // 0) 1.ª abertura do Cesto: calcula a comparação (lógica do Cesto, já existia). Só informação.
  await reset(page);
  await page.locator('ion-tab-button[tab="cesto"]').click();
  await page.waitForSelector('app-cesto .store-head');
  await page.waitForTimeout(500);
  const first = await read(page);
  results.push(`INFO ${label} 1.ª abertura do Cesto (cálculo da comparação): long tasks ${first.long.join(', ') || 'nenhuma'} ms`);
  await page.locator('ion-tab-button[tab="ofertas"]').click();
  await page.waitForTimeout(500);

  // 1) separador: crossfade (a página já existe: mede só a transição)
  const tab = await frames('1-separador', () => page.locator('ion-tab-button[tab="cesto"]').click());
  check(tab.names.includes('cesto-fade') || tab.props.includes('opacity'), `${label} separador com crossfade (${tab.names.join(', ')})`);

  // 2) expandir/recolher uma loja do Cesto
  await page.waitForSelector('app-cesto .store-head');
  await page.locator('app-cesto .store-head').first().click();
  await page.waitForTimeout(300);
  await frames('2-expandir', () => page.locator('app-cesto .store-head').first().click());

  // 3) marcar como comprado (o visto "estala")
  const pop = await frames('3-comprado', () => page.locator('app-cesto ion-checkbox').first().click(), [0, 80, 160, 260]);
  if (!reduced) check(pop.names.some((n) => /pop/.test(n)), `${label} visto "estala" (${pop.names.join(', ')})`);

  // 4) Ofertas → folha de baixo "Adicionar" (abrir e fechar)
  await page.locator('ion-tab-button[tab="ofertas"]').click();
  await page.waitForTimeout(500);
  await frames('4-folha-abrir', () => page.locator('app-ofertas app-group-card ion-button.add', { hasText: 'Adicionar ao cesto' }).first().click(), [0, 80, 160, 300]);
  await page.waitForSelector('app-add-sheet ion-button.go');
  await frames('5-adicionar', () => page.locator('app-add-sheet ion-button.go').click(), [0, 80, 160, 300]);

  // 5) navegar para "Ver tudo" (transição de página) e voltar
  await page.waitForTimeout(500);
  const nav = await frames('6-ver-tudo', () => page.locator('app-ofertas a.all').first().click(), [0, 60, 120, 220]);
  check(nav.props.includes('transform') !== reduced, `${label} transição de página ${reduced ? 'sem deslize' : 'com deslize'} (${nav.props.join(', ')})`);
  await page.waitForSelector('app-ofertas-seccao .grid');
  await frames('7-voltar', () => page.locator('app-ofertas-seccao ion-back-button').click());

  // 6) Combustível: mudar de combustível
  await page.locator('ion-tab-button[tab="combustivel"]').click();
  await page.waitForSelector('app-combustivel .answer', { timeout: 20000 });
  await page.waitForTimeout(1200);
  await frames('8-combustivel', () => page.locator('app-combustivel .fchip', { hasText: 'Gasolina 95' }).click());

  check(errors.length === 0, `${label} sem erros JS ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => r.startsWith('FALHOU')).length} falhados`);
