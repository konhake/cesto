// Ofertas: todos os cartões de produto com a mesma altura (carrosséis, "Ver tudo" e pesquisa),
// rodapé e botão alinhados, casos extremos (nome longo, preço grande, sem imagem, loja de nome longo)
// e os espaços entre secções. Uso: npm run e2e:cartoes  (CARTOES_OUT=pasta para mudar o destino)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', process.env.CARTOES_OUT ?? 'cartoes');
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
await new Promise((r) => server.listen(4335, r));
await mkdir(OUT, { recursive: true });

// Ofertas de teste (só para a pesquisa "zzteste"): 1 loja, 2 lojas, 4 lojas (3 + "outras"),
// nome muito longo, preço grande, sem imagem, loja de nome longo.
const TODAY = new Date().toISOString().slice(0, 10);
const UNTIL = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
const mk = (id, storeId, name, price, extra = {}) => ({
  id: `t-${id}`, storeId, name, brand: null, isStoreBrand: false, category: 'mercearia', quantityValue: 1, unit: 'kg',
  price, priceBefore: null, priceNoCard: null, unitPrice: price, promo: null, requiresLoyaltyCard: false,
  validFrom: TODAY, validTo: UNTIL, imageUrl: null, sourceUrl: null, ean: null, ...extra,
});
const EXTRA = {
  aldi: [
    mk('a1', 'aldi', 'Zzteste Grão Bico', 1.19),
    mk('a2', 'aldi', 'Zzteste Lentilhas Vermelhas', 2.49),
    mk('a3', 'aldi', 'Zzteste Presunto Pata Negra Bellota Cinco Jotas Fatiado à Mão Embalagem Grande Para Festas', 1234.56, { quantityValue: 0.1, unitPrice: 12345.6, promo: { type: 'percent', value: 50 }, priceBefore: 2469.12, requiresLoyaltyCard: true }),
  ],
  lidl: [mk('l1', 'lidl', 'Zzteste Lentilhas Vermelhas', 2.69), mk('l2', 'lidl', 'Zzteste Grão Bico', 1.29)],
  auchan: [mk('u1', 'auchan', 'Zzteste Grão Bico', 1.39), mk('u2', 'auchan', 'Zzteste Quinoa Real Biológica Tricolor', 7.99, { promo: { type: 'nthPercent', n: 2, value: 50 } })],
  pingodoce: [mk('p1', 'pingodoce', 'Zzteste Grão Bico', 1.49), mk('p2', 'pingodoce', 'Zzteste Grão Bico Cozido', 1.59, { quantityValue: 0.54, unitPrice: 2.94 })],
  continente: [mk('c1', 'continente', 'Zzteste Grão Bico', 1.69)],
};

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

/** Alturas e posições (relativas ao cartão) dos cartões dentro de `scope`. */
const measure = (page, scope) =>
  page.$$eval(`${scope} app-group-card`, (els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const rel = (sel) => {
        const e = el.querySelector(sel);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return Math.round((b.top - r.top) * 10) / 10;
      };
      const price = el.querySelector('.price');
      return {
        h: Math.round(r.height * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        add: rel('.add'),
        foot: rel('.foot'),
        answer: rel('.answer'),
        others: rel('.others'),
        overflowX: el.scrollWidth > el.clientWidth + 1,
        priceCut: price ? price.scrollWidth > price.clientWidth + 1 : false,
        priceText: price?.textContent?.trim() ?? '',
      };
    }),
  );
const spread = (arr, k) => {
  const v = arr.map((x) => x[k]).filter((x) => x != null);
  return v.length ? Math.max(...v) - Math.min(...v) : 0;
};

const browser = await chromium.launch();
for (const c of combos) {
  const ctx = await browser.newContext({ viewport: c.viewport, locale: 'pt-PT', isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: 'block' });
  const tag = `[${c.name}]`;
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((theme) => {
    localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme }));
    localStorage.setItem('cesto.bem-vindo', '1');
  }, c.theme);
  // junta as ofertas de teste e dá a uma loja um nome comprido
  await page.route('**/data/*.json', async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    const file = route.request().url().split('/').pop().split('?')[0];
    if (file === 'index.json') {
      for (const s of json.stores) if (s.id === 'auchan') s.name = 'El Corte Inglés';
    } else {
      const id = file.replace('.json', '');
      if (EXTRA[id]) json.offers.push(...EXTRA[id]);
    }
    await route.fulfill({ response: res, json });
  });
  await page.goto('http://localhost:4335/');
  await page.waitForSelector('#sec-top', { timeout: 20000 }).catch(async (e) => { await page.screenshot({ path: join(OUT, 'erro.png') }); console.log(errors, await page.evaluate(() => document.querySelector('app-ofertas')?.textContent?.slice(0, 400))); throw e; });
  await page.waitForTimeout(800);

  // 1) espaço entre a pesquisa e a primeira secção
  const gap = await page.evaluate(() => {
    const sb = document.querySelector('app-ofertas ion-header')?.getBoundingClientRect();
    const chips = document.querySelector('app-ofertas .chips')?.getBoundingClientRect();
    const h = document.querySelector('#sec-top')?.getBoundingClientRect();
    return { header: sb?.bottom, chipsTop: chips?.top, chipsH: chips?.height, sec: h?.top };
  });
  check(gap.chipsTop - gap.header < 16, `${tag} chips logo abaixo da pesquisa (${Math.round(gap.chipsTop - gap.header)} px)`);
  check(gap.sec - (gap.chipsTop + gap.chipsH) < 40, `${tag} "Melhores poupanças" logo abaixo dos chips (${Math.round(gap.sec - gap.chipsTop - gap.chipsH)} px)`);
  await page.screenshot({ path: join(OUT, `${c.name}-1-topo.png`) });

  // 2) espaçamento entre secções igual
  const gaps = await page.$$eval('app-ofertas section', (secs) =>
    secs.slice(0, -1).map((s, i) => Math.round(secs[i + 1].getBoundingClientRect().top - s.getBoundingClientRect().bottom)),
  );
  check(Math.max(...gaps) - Math.min(...gaps) <= 1, `${tag} espaço entre secções uniforme (${[...new Set(gaps)].join('/')} px)`);
  const lastCards = await page.$$eval('app-ofertas section', (secs) =>
    secs.filter((s) => s.querySelector('.row')).map((s) => Math.round(s.getBoundingClientRect().bottom - s.querySelector('.row').getBoundingClientRect().bottom)),
  );
  check(Math.max(...lastCards) <= 1, `${tag} sem vazio por baixo dos carrosséis (${Math.max(...lastCards)} px)`);

  // 3) alturas iguais em cada carrossel e entre secções
  const all = [];
  for (const id of ['sec-top', 'sec-fruta', 'sec-carne', 'sec-mercearia', 'sec-bebidas']) {
    const scope = `section[aria-labelledby="${id}"]`;
    if (!(await page.$(scope + ' app-group-card'))) continue;
    const m = await measure(page, scope);
    all.push(...m);
    const tops = await page.$$eval(`${scope} app-group-card .others li`, (l) => l.length);
    check(spread(m, 'h') <= 1, `${tag} ${id}: ${m.length} cartões com a mesma altura (${Math.min(...m.map((x) => x.h))}–${Math.max(...m.map((x) => x.h))} px; ${tops} linhas de lojas)`);
    check(spread(m, 'add') <= 1 && spread(m, 'foot') <= 1, `${tag} ${id}: botão e rodapé na mesma posição`);
    check(spread(m, 'answer') <= 1, `${tag} ${id}: "Mais barato no…" na mesma posição`);
    check(spread(m, 'w') <= 1, `${tag} ${id}: mesma largura`);
    check(!m.some((x) => x.overflowX || x.priceCut), `${tag} ${id}: nada sai do cartão, preços inteiros`);
  }
  check(spread(all, 'h') <= 1, `${tag} mesma altura entre secções (${all.length} cartões)`);
  const cardH = all[0]?.h;

  for (const [id, n] of [['sec-top', 'melhores'], ['sec-fruta', 'fruta'], ['sec-carne', 'carne']]) {
    const sec = page.locator(`section[aria-labelledby="${id}"]`);
    await sec.scrollIntoViewIfNeeded();
    await page.evaluate((i) => document.getElementById(i)?.scrollIntoView({ block: 'start' }), id);
    await page.waitForTimeout(400);
    await sec.screenshot({ path: join(OUT, `${c.name}-2-${n}.png`) });
  }

  // 4) pesquisa com casos extremos (grelha vertical, mesmo componente)
  await page.locator('ion-searchbar input').fill('zzteste');
  await page.waitForTimeout(900);
  const s = await measure(page, '.grid');
  check(s.length >= 5, `${tag} pesquisa: ${s.length} cartões de teste`);
  check(spread(s, 'h') <= 1, `${tag} pesquisa: mesma altura (${Math.min(...s.map((x) => x.h))}–${Math.max(...s.map((x) => x.h))} px)`);
  check(Math.abs(s[0].h - cardH) <= 1, `${tag} pesquisa: mesma altura do que nos carrosséis (${s[0].h} vs ${cardH})`);
  check(spread(s, 'add') <= 1, `${tag} pesquisa: botões alinhados`);
  check(!s.some((x) => x.overflowX || x.priceCut), `${tag} pesquisa: nada sai do cartão, preços inteiros`);
  check(s.some((x) => x.priceText.includes('1234,56') || x.priceText.includes('1 234,56') || x.priceText.includes('1234,56')), `${tag} pesquisa: preço grande inteiro (${s.map((x) => x.priceText).find((t) => t.includes('234'))})`);
  const texts = await page.$$eval('.grid app-group-card', (els) => els.map((e) => e.textContent ?? ''));
  check(texts.some((t) => t.includes('El Corte Inglés')), `${tag} pesquisa: loja de nome longo aparece`);
  check(!texts.some((t) => /N\/A/.test(t)), `${tag} pesquisa: sem "N/A" nas linhas reservadas`);
  const thumbs = await page.$$eval('.grid .thumb', (t) => [...new Set(t.map((e) => `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`))]);
  check(thumbs.length === 1, `${tag} pesquisa: imagem/inicial sempre do mesmo tamanho (${thumbs.join(', ')})`);
  const big = page.locator('.grid app-group-card', { hasText: 'Presunto' });
  await big.scrollIntoViewIfNeeded();
  await big.screenshot({ path: join(OUT, `${c.name}-3b-extremo.png`) });
  await page.evaluate(() => document.querySelector('app-ofertas ion-content')?.scrollToTop(0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, `${c.name}-3-pesquisa.png`), fullPage: false });

  // 5) "Ver tudo" de uma secção
  await page.locator('ion-searchbar input').fill('');
  await page.waitForTimeout(600);
  const all2 = page.locator('a.all').first();
  if (await all2.count()) {
    await all2.click();
    await page.waitForSelector('app-ofertas-seccao .grid app-group-card');
    await page.waitForTimeout(500);
    const v = await measure(page, 'app-ofertas-seccao .grid');
    check(spread(v, 'h') <= 1 && Math.abs(v[0].h - cardH) <= 1, `${tag} "Ver tudo": ${v.length} cartões com a mesma altura (${v[0].h} px)`);
    const stretch = await page.$eval('app-ofertas-seccao .grid', (g) => getComputedStyle(g).alignItems);
    check(stretch === 'stretch' || stretch === 'normal', `${tag} "Ver tudo": align-items ${stretch}`);
    await page.screenshot({ path: join(OUT, `${c.name}-4-ver-tudo.png`) });
  }
  check(errors.length === 0, `${tag} sem erros JS ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => !r.startsWith('OK')).length} falhados`);
