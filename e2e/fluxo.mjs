// Teste de ponta a ponta + screenshots, no modo sem contas. Uso: npm run e2e
// Serve dist/cesto/browser num servidor local e percorre o fluxo principal em 4 combinações.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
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

  const toastGone = async () => {
    await page.waitForTimeout(300);
    // desliza o aviso para cima (como o utilizador) para o fechar
    for (const t of await page.locator('app-toast-host .toast:not(.leaving)').all()) {
      const b = await t.boundingBox().catch(() => null);
      if (!b) continue;
      await page.mouse.move(b.x + 20, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 20, b.y - 60, { steps: 4 });
      await page.mouse.up();
    }
    await page.waitForTimeout(300);
  };

  // 1. Ofertas é a página inicial
  await page.goto('http://localhost:4321/');
  await page.waitForSelector('app-ofertas app-group-card');
  await page.waitForTimeout(400);
  const home = await page.locator('app-ofertas ion-content').innerText();
  check(page.url().includes('/ofertas'), `${tag} abre nas Ofertas`);
  check((await page.locator('ion-tab-button').count()) === 4, `${tag} 4 separadores (Ofertas, Cesto, Combustível, Conta)`);
  check(home.includes('Melhores poupanças desta semana'), `${tag} bloco "Melhores poupanças desta semana"`);
  check((await page.locator('app-ofertas h2.sec').count()) >= 6, `${tag} secções por tipo de produto`);
  check(/Mais barato no .+: .*€\/(kg|l|un)/.test(home), `${tag} cartões respondem "Mais barato no X: €/kg"`);
  await shot('01-ofertas');

  // 2. + Adicionar ao cesto → folha com loja e quantidade
  const added = [];
  const tops = page.locator('#sec-top ~ .row app-group-card:has(article.compared)');
  const nTop = Math.min(4, await tops.count());
  for (let i = 0; i < nTop; i++) {
    const card = tops.nth(i);
    added.push((await card.locator('.name').innerText()).trim());
    await card.locator('ion-button.add').click();
    await page.waitForSelector('app-add-sheet .go');
    await page.waitForTimeout(500);
    if (i === 0) {
      const sheet = await page.locator('app-add-sheet').innerText();
      check(sheet.includes('Mais barato') && (await page.locator('app-add-sheet .store.on .good-tag').count()) === 1, `${tag} a folha traz a loja mais barata escolhida`);
      await page.locator('app-add-sheet .qty button').last().click();
      await page.waitForTimeout(200);
      const qn = (await page.locator('app-add-sheet .qty .n').innerText()).trim();
      check(qn === '2', `${tag} quantidade +/− (${qn})`);
      await shot('02-adicionar');
    }
    await page.locator('app-add-sheet .go').click();
    await page.locator('app-toast-host .toast:not(.leaving)').last().waitFor();
    const msg = await page.locator('app-toast-host .toast:not(.leaving)').last().evaluate((t) => t.querySelector('.msg')?.textContent ?? '');
    if (i === 0) check(msg === 'Adicionado ao cesto', `${tag} aviso "Adicionado ao cesto" com Desfazer`);
    await toastGone();
  }
  check((await tops.first().locator('ion-button.add').innerText()).includes('No cesto'), `${tag} o cartão passa a "No cesto"`);

  // 3. Filtro por loja
  const chip = page.locator('app-ofertas .chips ion-chip').nth(1);
  const chipName = (await chip.innerText()).trim();
  await chip.click();
  await page.waitForTimeout(400);
  // a loja aparece em "Mais barato no …" ou, nas ofertas de uma só loja, em "Só no …"
  const filtered = await page.locator('app-ofertas app-group-card').evaluateAll((cs) => cs.map((c) => c.querySelector('.best, .only')?.textContent ?? ''));
  const wrong = filtered.filter((t) => !t.includes(chipName));
  check(filtered.length > 0 && wrong.length === 0, `${tag} filtro por loja (${chipName}${wrong.length ? ': ' + wrong.slice(0, 2).join(' / ') : ''})`);
  await page.locator('app-ofertas .chips ion-chip').first().click();
  await page.waitForTimeout(300);

  // 4. Pesquisa
  await page.locator('app-ofertas ion-searchbar input').fill('leite');
  await page.waitForTimeout(700);
  check((await page.locator('app-ofertas .grid app-group-card').count()) > 0, `${tag} pesquisa "leite" mostra cartões`);
  await shot('03-pesquisa');
  await page.locator('app-ofertas ion-searchbar input').fill('');
  await page.waitForTimeout(300);

  // 5. Cesto: por loja, total e poupança
  await page.locator('ion-tab-button[tab=cesto]').click();
  await page.waitForSelector('app-cesto .summary');
  const input = page.locator('app-cesto .add ion-input input');
  for (const t of ['azeite', 'trufas brancas']) {
    await input.fill(t);
    await page.waitForTimeout(300);
    await input.press('Enter');
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(400);
  const cesto = await page.locator('app-cesto ion-content').innerText();
  const total = await page.locator('app-cesto .summary .total').innerText();
  check(/€/.test(total) && /em \d lojas?/.test(cesto), `${tag} resumo com o total em grande e "em N lojas" (${total})`);
  check((await page.locator('app-cesto .store-head').count()) >= 2, `${tag} itens agrupados por supermercado`);
  check(cesto.includes('Sem preço nos folhetos') && cesto.includes('trufas brancas') && cesto.includes('fora do total'), `${tag} item sem preço fica fora do total, com aviso`);
  check(added.every((n) => cesto.includes(n.slice(0, 12))), `${tag} os ${added.length} cartões estão no cesto`);
  await shot('04-cesto');

  // 6. Editar
  await page.locator('app-cesto ion-label[role=button]', { hasText: 'azeite' }).first().click();
  await page.waitForSelector('app-item-editor');
  await page.waitForTimeout(500);
  const ed = await page.locator('app-item-editor').innerText();
  check((await page.locator('app-item-editor ion-select[label="Loja"]').count()) === 1 && ed.includes('Melhor em cada loja'), `${tag} editor com loja e o melhor em cada loja${ed.includes('Melhor em cada loja') ? '' : ': ' + ed.replace(/\s+/g, ' ').slice(0, 300)}`);
  await shot('05-editor');
  await page.locator('app-item-editor').getByRole('button', { name: 'Fechar' }).click();
  await page.waitForTimeout(400);

  // 7. Ver alternativas → repartir
  await page.locator('app-cesto .alt').click();
  await page.waitForSelector('app-basket-options .opt');
  await page.waitForTimeout(400);
  const opts = await page.locator('app-basket-options .opt').allInnerTexts();
  check(opts.length >= 2 && opts.some((o) => o.startsWith('Só no')), `${tag} alternativas lado a lado (${opts.map((o) => o.split('\n')[0]).join(' | ')})`);
  await shot('06-alternativas');
  const rep = page.locator('app-basket-options .opt', { hasText: 'Repartir' });
  const pickRep = (await rep.count()) > 0;
  await (pickRep ? rep.first() : page.locator('app-basket-options .opt').first()).click();
  await page.locator('app-toast-host .toast:not(.leaving)').last().waitFor();
  const t = await page.locator('app-toast-host .toast:not(.leaving)').last().evaluate((el) => el.querySelector('.msg')?.textContent ?? '');
  check(/Cesto organizado|Já estava/.test(t), `${tag} escolher ${pickRep ? '"Repartir"' : 'a opção'} muda as lojas (${t})`);
  await toastGone();
  await shot('07-cesto-repartido');

  // 8. Conta
  await page.locator('ion-tab-button[tab=conta]').click();
  await page.waitForSelector('app-conta ion-toggle');
  await page.waitForTimeout(300);
  const conta = await page.locator('app-conta ion-content').innerText();
  check(['Supermercados que uso', 'Preferências', 'Ajuda'].every((h) => conta.includes(h)), `${tag} Conta com Supermercados, Preferências e Ajuda`);
  await shot('08-conta');

  check(errors.length === 0, `${tag} sem erros JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
