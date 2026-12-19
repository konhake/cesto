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
    localStorage.setItem('cesto.bem-vindo', '1');
  }, c.theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (n) => page.screenshot({ path: join(OUT, `${c.name}-${n}.png`) });
  const tag = `[${c.name}]`;

  await page.goto('http://localhost:4321/#/lista');
  await page.waitForSelector('app-lista .add ion-input input');
  await page.waitForFunction(() => document.querySelector('app-lista')?.textContent?.includes('A lista está vazia'));
  await shot('01-lista-vazia');

  const input = page.locator('app-lista .add ion-input input');
  // "Qualquer um, o mais barato" com Enter
  for (const t of ['2 leite', 'pizza', 'papel higiénico', 'azeite', 'trufas brancas']) {
    await input.fill(t);
    await input.press('Enter');
  }
  // produto concreto a partir das sugestões
  await input.fill('bacalhau');
  const sug = page.locator('app-lista .suggest ion-item').first();
  await sug.waitFor();
  const sugText = (await sug.innerText()).split('\n')[0];
  await sug.click();
  await page.waitForTimeout(400);
  const listText = await page.locator('app-lista ion-content').innerText();
  check(listText.includes('Escolhido:'), `${tag} produto concreto adicionado (${sugText})`);
  check(listText.includes('Sem preço nos folhetos') && listText.includes('trufas brancas'), `${tag} item sem preço fica marcado "Sem preço nos folhetos"`);
  check((listText.match(/Mais barato:/g) ?? []).length >= 3, `${tag} linhas de estado "Mais barato: Loja · preço"`);
  await shot('02-lista');

  // editor de um item "qualquer um"
  await page.locator('app-lista ion-label[role=button]', { hasText: 'pizza' }).first().click();
  await page.waitForSelector('app-item-editor');
  await page.waitForTimeout(500);
  const ed = await page.locator('app-item-editor').innerText();
  check(ed.includes('Melhor em cada loja'), `${tag} editor mostra o melhor em cada loja`);
  await shot('03-editor-geral');
  await page.locator('app-item-editor').getByRole('button', { name: 'Fechar' }).click();
  await page.waitForTimeout(400);

  // Poupar: cartão de resposta + semáforo
  await page.locator('ion-tab-button[tab=poupar]').click();
  await page.waitForSelector('app-comparar .answer');
  await page.waitForTimeout(300);
  const ans = await page.locator('app-comparar .answer').innerText();
  check(/Mais barato: .+, .*€/.test(ans), `${tag} Poupar responde "Mais barato: Loja, total" (${ans.split('\n')[0]})`);
  check(/Faltam?|Sem preço em nenhuma loja/.test(ans), `${tag} o total avisa dos itens que faltam`);
  check((await page.locator('app-comparar .light[data-light]').count()) === 1, `${tag} semáforo de repartir`);
  await shot('04-poupar');
  await page.locator('app-comparar ion-segment-button[value="1"]').click();
  await page.waitForSelector('app-comparar .card-head');
  await page.locator('app-comparar .card-head').first().click();
  await page.waitForTimeout(300);
  const cmp = await page.locator('app-comparar ion-content').innerText();
  check(/Faltam?|Tem os/.test(cmp) && cmp.includes('preços de folheto'), `${tag} "Uma loja": totais por loja com cobertura e aviso`);
  await shot('05-poupar-uma-loja');
  await page.locator('app-comparar ion-segment-button[value="2"]').click();
  await page.waitForTimeout(300);
  const two = await page.locator('app-comparar ion-content').innerText();
  check(/ \+ /.test(two) || two.includes('não fica mais barato'), `${tag} "Duas lojas": plano repartido ou explicação`);
  await shot('06-poupar-duas-lojas');
  await page.locator('app-comparar').getByRole('button', { name: 'Ajuda' }).click();
  await page.locator('ion-alert').getByText('Como funciona o Poupar').waitFor();
  check(true, `${tag} ajuda "?" no Poupar`);
  await page.locator('ion-alert button', { hasText: 'Percebi' }).click();
  await page.waitForTimeout(300);

  // Ofertas: categorias, ordenar, + Adicionar à lista
  await page.locator('ion-tab-button[tab=ofertas]').click();
  await page.waitForSelector('app-destaques app-offer-line');
  await shot('07-ofertas');
  await page.locator('app-destaques ion-segment-button[value=preco]').click();
  await page.waitForTimeout(300);
  const prices = await page.locator('app-destaques app-offer-line .right .price').evaluateAll((els) => els.slice(0, 5).map((e) => parseFloat(e.textContent.replace(/[^\d,]/g, '').replace(',', '.'))));
  check(prices.length > 1 && prices.every((p, i) => i === 0 || p >= prices[i - 1]), `${tag} "Mais barato" ordena por preço (${prices.join(' ≤ ')})`);
  const chip = page.locator('app-destaques .chips ion-chip').nth(1);
  const catName = (await chip.innerText()).trim();
  await chip.click();
  await page.waitForTimeout(300);
  check((await page.locator('app-destaques app-offer-line').count()) > 0, `${tag} filtro por categoria em chips (${catName})`);
  await page.locator('app-destaques .chips ion-chip').first().click();
  await page.waitForTimeout(300);
  const first = page.locator('app-destaques ion-item').first();
  const offerName = (await first.locator('.name').innerText()).trim();
  await first.locator('.add-btn').click();
  await page.locator('ion-toast').last().waitFor();
  check((await page.locator('ion-sheet-modal, ion-action-sheet').count()) === 0, `${tag} "+ Adicionar à lista" não abre menus`);
  await page.waitForTimeout(400);
  await page.locator('ion-tab-button[tab=lista]').click();
  await page.waitForTimeout(500);
  const after = await page.locator('app-lista ion-content').innerText();
  check(after.includes(offerName.slice(0, 20)), `${tag} oferta adicionada à lista (${offerName})`);

  // pesquisa livre
  await page.locator('ion-tab-button[tab=ofertas]').click();
  await page.locator('app-destaques ion-searchbar input').fill('leite');
  await page.waitForTimeout(600);
  await shot('08-pesquisa');

  await page.locator('ion-tab-button[tab=conta]').click();
  await page.waitForSelector('app-conta ion-toggle');
  await page.waitForTimeout(300);
  await shot('09-conta');

  check(errors.length === 0, `${tag} sem erros JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
