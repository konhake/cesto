// Teste de ponta a ponta + screenshots. Uso: npm run e2e (depois de npm run build:prod)
// Serve dist/cesto/browser num servidor local e percorre o fluxo principal em 4 combinações.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist', 'cesto', 'browser');
const OUT = join(import.meta.dirname, 'screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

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
await new Promise((r) => server.listen(4321, r));
await mkdir(OUT, { recursive: true });

const combos = [
  { name: 'telemovel-claro', viewport: { width: 390, height: 844 }, theme: 'claro', mobile: true },
  { name: 'telemovel-escuro', viewport: { width: 390, height: 844 }, theme: 'escuro', mobile: true },
  { name: 'desktop-claro', viewport: { width: 1280, height: 860 }, theme: 'claro', mobile: false },
  { name: 'desktop-escuro', viewport: { width: 1280, height: 860 }, theme: 'escuro', mobile: false },
];

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};

const browser = await chromium.launch();
for (const c of combos) {
  const ctx = await browser.newContext({ viewport: c.viewport, locale: 'pt-PT', isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: 'block' });
  await ctx.addInitScript((theme) => {
    if (!localStorage.getItem('cesto.definicoes.v1')) localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme }));
  }, c.theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: join(OUT, `${c.name}-${n}.png`) });
  const tag = `[${c.name}]`;

  await page.goto('http://localhost:4321/#/lista');
  await page.waitForSelector('app-lista ion-input input');
  await page.waitForFunction(() => document.querySelector('app-lista')?.textContent?.includes('A lista está vazia'));
  await shot('01-lista-vazia');

  const input = page.locator('app-lista ion-input input');
  // itens gerais
  for (const t of ['2 leite', 'pizza', 'papel higiénico', 'azeite', 'trufas brancas']) {
    await input.fill(t);
    await input.press('Enter');
  }
  // item específico a partir das sugestões
  await input.fill('bacalhau');
  const sug = page.locator('app-lista .suggest ion-item').nth(1);
  await sug.waitFor();
  const sugText = (await sug.innerText()).split('\n')[0];
  await sug.click();
  await page.waitForTimeout(400);
  const listText = await page.locator('app-lista ion-content').innerText();
  check(listText.includes('Específico'), `${tag} item específico adicionado (${sugText})`);
  check(listText.includes('Sem preço nos folhetos') && listText.includes('trufas brancas'), `${tag} item sem preço fica em "Sem preço nos folhetos"`);
  check((listText.match(/desde/g) ?? []).length >= 4, `${tag} itens gerais com preço`);
  await shot('02-lista');

  // editor de um item geral
  await page.locator('app-lista ion-label[role=button]', { hasText: 'pizza' }).first().click();
  await page.waitForSelector('app-item-editor');
  await page.waitForTimeout(500);
  const ed = await page.locator('app-item-editor').innerText();
  check(ed.includes('Melhor em cada loja'), `${tag} editor mostra o melhor em cada loja`);
  await shot('03-editor-geral');
  await page.locator('app-item-editor').getByRole('button', { name: 'Fechar' }).click();
  await page.waitForTimeout(400);

  // Comparar: uma loja
  await page.locator('ion-tab-button[tab=comparar]').click();
  await page.waitForSelector('app-comparar .card');
  await page.locator('app-comparar .card-head').first().click();
  await page.waitForTimeout(300);
  const cmp = await page.locator('app-comparar ion-content').innerText();
  check(/€/.test(cmp) && /Faltam|Tem os/.test(cmp), `${tag} totais por loja com cobertura`);
  check(cmp.includes('preços de folheto'), `${tag} aviso de preços de folheto`);
  await shot('04-comparar-uma-loja');

  // Comparar: repartir
  await page.locator('app-comparar ion-segment-button[value=repartir]').click();
  await page.waitForSelector('app-comparar .table');
  await page.waitForTimeout(300);
  const rep = await page.locator('app-comparar ion-content').innerText();
  check(/1 loja/.test(rep) && /Recomendado/.test(rep), `${tag} repartição 1 vs 2 lojas com recomendação`);
  await shot('05-comparar-repartir');

  // Destaques → adicionar à lista
  await page.locator('ion-tab-button[tab=destaques]').click();
  await page.waitForSelector('app-destaques app-offer-line');
  await shot('06-destaques');
  const first = page.locator('app-destaques ion-item').first();
  const offerName = (await first.locator('.name').innerText()).trim();
  await first.click();
  await page.locator('ion-action-sheet button', { hasText: 'Adicionar à lista' }).click();
  await page.waitForTimeout(600);
  await page.locator('ion-tab-button[tab=lista]').click();
  await page.waitForTimeout(500);
  const after = await page.locator('app-lista ion-content').innerText();
  check(after.includes(offerName.slice(0, 20)), `${tag} destaque adicionado à lista (${offerName})`);

  // pesquisa livre
  await page.locator('ion-tab-button[tab=destaques]').click();
  await page.locator('app-destaques ion-searchbar input').fill('leite');
  await page.waitForTimeout(600);
  await shot('07-pesquisa');

  await page.locator('ion-tab-button[tab=lojas]').click();
  await page.waitForSelector('app-lojas ion-toggle');
  await page.waitForTimeout(300);
  await shot('08-lojas');

  check(errors.length === 0, `${tag} sem erros JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
