// Toasts: no topo (abaixo da safe-area, nunca sobre a barra inferior), "Desfazer" funciona,
// só um de cada vez, o temporizador pausa ao premir, desliza para cima para fechar, aria-live.
// Uso: npm run e2e:toasts
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'toasts');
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
await new Promise((r) => server.listen(4338, r));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const LIVE = 'app-toast-host .toast:not(.leaving)';

const browser = await chromium.launch();
for (const c of [
  { name: 'telemovel-claro', viewport: { width: 390, height: 844 }, theme: 'claro', mobile: true },
  { name: 'desktop-escuro', viewport: { width: 1280, height: 860 }, theme: 'escuro', mobile: false },
]) {
  const tag = `[${c.name}]`;
  const ctx = await browser.newContext({ viewport: c.viewport, locale: 'pt-PT', isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((theme) => {
    localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme }));
    localStorage.setItem('cesto.bem-vindo', '1');
    localStorage.setItem('cesto.listas.v1', JSON.stringify({ activeId: 'l1', lists: [{ id: 'l1', name: 'Semana', updatedAt: new Date().toISOString(), items: [] }] }));
  }, c.theme);
  await page.goto('http://localhost:4338/');
  await page.waitForSelector('app-ofertas app-group-card ion-button.add');
  await page.waitForTimeout(400);

  // 1) adicionar → toast no topo com Desfazer
  const addBtn = () => page.locator('app-ofertas app-group-card ion-button.add', { hasText: 'Adicionar ao cesto' });
  const addTo = async () => {
    await addBtn().first().click();
    await page.waitForSelector('app-add-sheet ion-button.go');
    await page.waitForTimeout(300);
    await page.locator('app-add-sheet ion-button.go').first().click();
    await page.locator(LIVE).waitFor();
  };
  await addTo();
  await page.waitForTimeout(260);
  const box = await page.locator(LIVE).boundingBox();
  const tabTop = (await page.locator('ion-tab-bar').boundingBox()).y;
  check(box.y >= 8 && box.y < 40, `${tag} toast no topo (y=${Math.round(box.y)} px)`);
  check(box.y + box.height < tabTop, `${tag} nunca sobre a barra inferior`);
  check((await page.locator(LIVE + ' .msg').innerText()) === 'Adicionado ao cesto', `${tag} "Adicionado ao cesto"`);
  const act = page.locator(LIVE + ' .act');
  check((await act.innerText()) === 'Desfazer', `${tag} botão "Desfazer"`);
  const ab = await act.boundingBox();
  check(ab.height >= 44 && ab.width >= 44, `${tag} "Desfazer" ≥ 44 px (${Math.round(ab.width)}×${Math.round(ab.height)})`);
  check((await page.locator('app-toast-host .region').getAttribute('aria-live')) === 'polite' && (await page.locator('app-toast-host .region').getAttribute('role')) === 'status', `${tag} role="status" e aria-live="polite"`);
  await page.screenshot({ path: join(OUT, `${c.name}-1-adicionado.png`) });
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem('cesto.listas.v1')).lists[0].items.length);
  await act.click();
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('cesto.listas.v1')).lists[0].items.length);
  check(before === 1 && after === 0, `${tag} "Desfazer" tira o item (${before} → ${after})`);
  check((await page.locator(LIVE).count()) === 0, `${tag} o toast fecha depois de "Desfazer"`);

  // 2) só um de cada vez: dois avisos seguidos
  await addTo();
  await addBtn().first().click();
  await page.waitForSelector('app-add-sheet ion-button.go');
  await page.waitForTimeout(300);
  await page.locator('app-add-sheet ion-button.go').first().click();
  // o novo aparece quando a folha fecha; o anterior sai com a transição
  const firstId = await page.locator(LIVE).evaluate((e) => (e.dataset.n = 'primeiro'));
  await page.waitForFunction(() => [...document.querySelectorAll('app-toast-host .toast:not(.leaving)')].some((e) => e.dataset.n !== 'primeiro'));
  const live = await page.locator(LIVE).count();
  await page.waitForTimeout(400);
  const total = await page.locator('app-toast-host .toast').count();
  check(live === 1 && total === 1, `${tag} só um toast visível (${live} ativo, ${total} no fim da transição)`);

  // 3) pausa ao premir: 7 s premido (> 6 s de duração) e continua lá
  const tb = await page.locator(LIVE).boundingBox();
  await page.mouse.move(tb.x + 30, tb.y + tb.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(7000);
  check((await page.locator(LIVE).count()) === 1, `${tag} temporizador pausa enquanto está premido`);
  await page.mouse.up();
  await page.waitForTimeout(1000);
  check((await page.locator(LIVE).count()) === 1, `${tag} ao largar, continua o tempo que faltava`);
  await page.waitForTimeout(6000);
  check((await page.locator('app-toast-host .toast').count()) === 0, `${tag} e depois fecha sozinho`);

  // 4) desliza para cima para fechar
  await addTo();
  const sb = await page.locator(LIVE).boundingBox();
  await page.mouse.move(sb.x + 30, sb.y + sb.height / 2);
  await page.mouse.down();
  await page.mouse.move(sb.x + 30, sb.y + sb.height / 2 - 20, { steps: 3 });
  const moved = (await page.locator(LIVE).boundingBox()).y;
  check(moved < sb.y - 5, `${tag} o aviso segue o dedo (${Math.round(sb.y)} → ${Math.round(moved)} px)`);
  await page.screenshot({ path: join(OUT, `${c.name}-2-a-deslizar.png`) });
  await page.mouse.move(sb.x + 30, sb.y - 50, { steps: 3 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  check((await page.locator('app-toast-host .toast').count()) === 0, `${tag} deslizar para cima fecha`);

  check(errors.length === 0, `${tag} sem erros JS ${errors.join(' | ')}`);
  await ctx.close();
}

// movimento reduzido: entra sem deslizar
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('cesto.bem-vindo', '1');
    localStorage.setItem('cesto.listas.v1', JSON.stringify({ activeId: 'l1', lists: [{ id: 'l1', name: 'Semana', updatedAt: new Date().toISOString(), items: [] }] }));
  });
  await page.goto('http://localhost:4338/');
  await page.waitForSelector('app-ofertas app-group-card ion-button.add');
  await page.locator('app-ofertas app-group-card ion-button.add').first().click();
  await page.waitForSelector('app-add-sheet');
  await page.waitForTimeout(400);
  await page.locator('app-add-sheet ion-button.go').first().click();
  await page.locator(LIVE).waitFor();
  await page.waitForTimeout(30);
  const tr = await page.locator(LIVE).evaluate((e) => getComputedStyle(e).transform);
  check(tr === 'none' || tr === 'matrix(1, 0, 0, 1, 0, 0)', `[movimento reduzido] sem deslizar (${tr})`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => !r.startsWith('OK')).length} falhados`);
