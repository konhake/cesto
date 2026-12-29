// Dropdowns (.cesto-select): chevron centrado na linha do valor (±1 px), 16 px, ≥ 44 px de altura,
// roda ao abrir, reticências em textos longos. 390 e 360 px, claro e escuro, letra 125 %.
// Uso: npm run e2e:dropdowns
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const SHOTS = join(import.meta.dirname, 'screenshots', 'dropdowns');
await mkdir(SHOTS, { recursive: true });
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
await new Promise((r) => server.listen(4331, r));

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};

const LISTS = {
  activeId: 'a',
  lists: [
    { id: 'a', name: 'Compras grandes do fim do mês para a casa toda', items: [], updatedAt: '2026-12-01T10:00:00.000Z' },
    { id: 'b', name: 'Semana', items: [], updatedAt: '2026-12-01T10:00:00.000Z' },
  ],
};

const browser = await chromium.launch();

/** Mede todos os ion-select.cesto-select visíveis dentro de `scope`. */
async function measure(page, scope) {
  return page.evaluate((scope) => {
    const out = [];
    for (const sel of document.querySelectorAll(`${scope} ion-select.cesto-select`)) {
      const sr = sel.shadowRoot;
      const icon = sr?.querySelector('[part~=icon]');
      const text = sr?.querySelector('[part~=text]') ?? sr?.querySelector('[part~=placeholder]');
      if (!icon || !text) continue;
      const h = sel.getBoundingClientRect();
      if (h.width === 0) continue;
      const i = icon.getBoundingClientRect();
      const t = text.getBoundingClientRect();
      const cs = getComputedStyle(sel);
      out.push({
        name: sel.dataset.caption || sel.getAttribute('label') || sel.className.split(' ')[0] || sr.querySelector('button')?.getAttribute('aria-label') || '?',
        hostH: h.height,
        iconW: i.width,
        iconCy: i.y + i.height / 2,
        textCy: t.y + t.height / 2,
        rightGap: h.right - i.right - parseFloat(cs.borderRightWidth),
        iconInside: i.right <= h.right && i.left >= h.left,
        ellipsis: getComputedStyle(text).textOverflow === 'ellipsis',
        truncated: text.scrollWidth > text.clientWidth + 1,
        radius: cs.borderTopLeftRadius,
        border: cs.borderTopWidth,
      });
    }
    return out;
  }, scope);
}

function verify(tag, list, expectMin) {
  check(list.length >= expectMin, `${tag}: ${list.length} dropdowns medidos (≥ ${expectMin})`);
  for (const m of list) {
    const d = Math.abs(m.iconCy - m.textCy);
    check(d <= 1, `${tag} · ${m.name}: centro do ícone = centro do valor (Δ ${d.toFixed(2)} px)`);
    check(m.hostH >= 44, `${tag} · ${m.name}: altura ${m.hostH.toFixed(0)} px ≥ 44`);
    check(Math.abs(m.iconW - 16) <= 0.5, `${tag} · ${m.name}: ícone ${m.iconW.toFixed(1)} px`);
    check(m.rightGap >= 13 && m.rightGap <= 17, `${tag} · ${m.name}: margem direita ${m.rightGap.toFixed(1)} px`);
    check(m.iconInside && m.ellipsis, `${tag} · ${m.name}: ícone dentro da caixa e texto com reticências`);
    check(m.radius === '12px' && m.border === '1px', `${tag} · ${m.name}: raio ${m.radius}, borda ${m.border}`);
  }
}

async function open(width, dark, big) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'pt-PT', serviceWorkers: 'block', colorScheme: dark ? 'dark' : 'light' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((lists) => {
    localStorage.setItem('cesto.bem-vindo', '1');
    if (!localStorage.getItem('cesto.listas.v1')) localStorage.setItem('cesto.listas.v1', JSON.stringify(lists));
  }, LISTS);
  if (big) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'html{font-size:125%}'; document.head.append(s); }));
  return { page, errors };
}

/** O ícone roda 180° ao abrir e volta ao fechar. */
async function rotation(page, locator, tag) {
  await locator.click();
  await page.waitForSelector('ion-popover', { state: 'visible' });
  await page.waitForTimeout(400);
  const t = await locator.evaluate((s) => getComputedStyle(s.shadowRoot.querySelector('[part~=icon]')).transform);
  const [ma, , , md] = (t.match(/matrix\(([^)]+)\)/)?.[1] ?? '').split(',').map(Number);
  check(Math.abs(ma + 1) < 0.01 && Math.abs(md + 1) < 0.01, `${tag}: chevron rodado ao abrir (${t})`);
  return t;
}

for (const width of [390, 360]) {
  for (const dark of [false, true]) {
    for (const big of [false, true]) {
      if (big && width === 390) continue;
      const tag = `${width}px ${dark ? 'escuro' : 'claro'}${big ? ' letra 125%' : ''}`;
      const { page, errors } = await open(width, dark, big);
      const suffix = `${width}-${dark ? 'escuro' : 'claro'}${big ? '-grande' : ''}`;

      // Combustível: distrito, concelho e litros
      await page.goto('http://localhost:4331/#/combustivel');
      await page.reload();
      await page.waitForSelector('app-combustivel ion-select.cesto-select');
      await page.waitForTimeout(2000);
      const distrito = page.locator('app-combustivel ion-select[data-caption=Distrito]');
      await distrito.click();
      await page.waitForSelector('ion-popover', { state: 'visible' });
      await page.locator('ion-popover ion-item').filter({ hasText: /^Lisboa$/ }).first().click();
      await page.waitForTimeout(600);
      const concelho = page.locator('app-combustivel ion-select[data-caption=Concelho]');
      await concelho.click();
      await page.waitForSelector('ion-popover', { state: 'visible' });
      await page.locator('ion-popover ion-item').filter({ hasText: /Vila Franca de Xira/ }).first().click();
      await page.waitForTimeout(800);
      const fuel = await measure(page, 'app-combustivel');
      verify(`${tag} combustível`, fuel, 2);
      if (width === 360 && big) check(fuel.find((m) => m.name === 'Concelho')?.truncated, `${tag}: concelho longo cortado com reticências`);
      await page.locator('app-combustivel .zone').screenshot({ path: join(SHOTS, `zona-${suffix}.png`) });
      if (await page.locator('app-combustivel .tank').count()) await page.locator('app-combustivel .tank').screenshot({ path: join(SHOTS, `deposito-${suffix}.png`) });
      if (!big) {
        await rotation(page, distrito, `${tag} distrito`);
        await page.screenshot({ path: join(SHOTS, `aberto-${suffix}.png`) });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
        const back = await distrito.evaluate((s) => getComputedStyle(s.shadowRoot.querySelector('[part~=icon]')).transform);
        check(back === 'none' || back.startsWith('matrix(1, 0, 0, 1'), `${tag}: chevron volta ao fechar (${back})`);
      }

      // Cesto: escolher lista (nome longo)
      await page.goto('http://localhost:4331/#/cesto');
      await page.waitForSelector('app-cesto ion-select.cesto-select');
      await page.waitForTimeout(600);
      const cesto = await measure(page, 'app-cesto ion-header');
      verify(`${tag} cesto`, cesto, 1);
      check(cesto[0]?.truncated, `${tag}: nome de lista longo cortado com reticências`);
      await page.locator('app-cesto ion-header').screenshot({ path: join(SHOTS, `lista-${suffix}.png`) });

      // Editor: unidade, loja, comparar, categoria
      const input = page.locator('app-cesto .add ion-input input');
      await input.fill('leite');
      await input.press('Enter');
      await page.waitForTimeout(300);
      await page.locator('app-cesto ion-label[role=button]').first().click();
      await page.waitForSelector('app-item-editor .amount');
      await page.waitForTimeout(600);
      const ed = await measure(page, 'app-item-editor');
      verify(`${tag} editor`, ed, 3);
      await page.locator('app-item-editor ion-content').screenshot({ path: join(SHOTS, `editor-${suffix}.png`) });

      check(errors.length === 0, `${tag}: sem erros de JS ${errors.join(' | ')}`);
      await page.close();
    }
  }
}

// Desktop largo
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'pt-PT', serviceWorkers: 'block' });
  await page.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  await page.goto('http://localhost:4331/#/combustivel');
  await page.reload();
  await page.waitForSelector('app-combustivel ion-select.cesto-select');
  await page.waitForTimeout(2000);
  verify('1280px combustível', await measure(page, 'app-combustivel'), 2);
  await page.locator('app-combustivel .zone').screenshot({ path: join(SHOTS, 'zona-1280.png') });
  await page.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
const bad = results.filter((r) => r.startsWith('FALHOU')).length;
console.log(`\n${results.length - bad} OK, ${bad} falharam`);
