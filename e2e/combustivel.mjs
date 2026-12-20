// Aba Combustível: escolher combustível e concelho, "Perto de mim" com localização simulada,
// filtros de marca, "Contar descontos" (rótulo de estimativa e aviso), linhas de igual altura,
// fonte DGEG. Telemóvel e desktop, claro e escuro. Uso: npm run e2e:combustivel
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'combustivel');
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
await new Promise((r) => server.listen(4337, r));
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
const spread = (v) => (v.length ? Math.max(...v) - Math.min(...v) : 0);
// Lisboa (Marquês de Pombal): coordenadas públicas, só para o teste
const GEO = { latitude: 38.7253, longitude: -9.15 };

const browser = await chromium.launch();
for (const c of combos) {
  const ctx = await browser.newContext({ viewport: c.viewport, locale: 'pt-PT', isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: 'block', geolocation: GEO, permissions: ['geolocation'] });
  const tag = `[${c.name}]`;
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((theme) => {
    localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme }));
    localStorage.setItem('cesto.bem-vindo', '1');
  }, c.theme);
  await page.goto('http://localhost:4337/');
  await page.waitForSelector('app-ofertas');
  await page.locator('ion-tab-button[tab="combustivel"]').click();
  await page.waitForSelector('app-combustivel .answer', { timeout: 20000 });
  await page.waitForTimeout(500);
  const shot = (n) => page.screenshot({ path: join(OUT, `${c.name}-${n}.png`) });

  // separador visível com texto
  check((await page.locator('ion-tab-button[tab="combustivel"]').innerText()).includes('Combustível'), `${tag} 4.º separador "Combustível"`);
  // país, gasóleo
  const big = await page.locator('app-combustivel .answer .big').innerText();
  check(/\d,\d{3} €\/L/.test(big), `${tag} preço do mais barato em destaque (${big.replace(/\s+/g, ' ')})`);
  const lines = await page.locator('app-combustivel .answer .lines').innerText();
  check(/Média na zona: \d,\d{3} €\/L/.test(lines) && /poupas/.test(lines), `${tag} média e poupança (${lines.split('\n')[0]})`);
  check(/Num depósito de/.test(lines), `${tag} poupança num depósito`);
  check((await page.locator('app-combustivel .source').innerText()).includes('DGEG'), `${tag} fonte DGEG e data`);
  const rows = await page.locator('app-combustivel .rows .row').count();
  check(rows === 10, `${tag} 10 postos mais baratos (${rows})`);
  await shot('1-pais');

  // alturas iguais nas linhas
  const hs = await page.$$eval('app-combustivel .rows .row', (els) => els.map((e) => Math.round(e.getBoundingClientRect().height * 10) / 10));
  check(spread(hs) <= 1, `${tag} linhas de postos com a mesma altura (${[...new Set(hs)].join('/')} px)`);
  const prices = await page.$$eval('app-combustivel .rows .row .pr b', (els) => els.map((e) => Number(e.textContent.replace(/[^\d,]/g, '').replace(',', '.'))));
  check(prices.every((p, i) => i === 0 || p >= prices[i - 1]), `${tag} ordenados por preço`);

  // combustível: GPL e gasolina 95 aditivada
  await page.locator('app-combustivel .fchip', { hasText: 'GPL' }).click();
  await page.waitForTimeout(300);
  check((await page.locator('app-combustivel .additive').count()) === 0, `${tag} GPL sem interruptor "Aditivado"`);
  check((await page.locator('app-combustivel .answer .muted.small').last().innerText()).includes('GPL'), `${tag} escolher GPL`);
  await page.locator('app-combustivel .fchip', { hasText: 'Gasolina 95' }).click();
  await page.waitForTimeout(300);
  await page.locator('app-combustivel .additive ion-toggle').click();
  await page.waitForTimeout(300);
  check((await page.locator('app-combustivel .answer').innerText()).includes('Gasolina 95 aditivada'), `${tag} Gasolina 95 aditivada`);
  await page.locator('app-combustivel .additive ion-toggle').click();
  await page.locator('app-combustivel .fchip', { hasText: 'Gasóleo' }).click();
  await page.waitForTimeout(300);

  // distrito > concelho
  await page.locator('ion-select').first().click();
  await page.locator('ion-popover ion-item, ion-popover ion-radio', { hasText: /^Lisboa$/ }).first().click();
  await page.waitForTimeout(500);
  await page.locator('ion-select').nth(1).click();
  await page.locator('ion-popover ion-item, ion-popover ion-radio', { hasText: /^Oeiras$/ }).first().click();
  await page.waitForTimeout(600);
  check((await page.locator('app-combustivel .eyebrow').innerText()).includes('Oeiras'), `${tag} escolher concelho (${await page.locator('app-combustivel .eyebrow').innerText()})`);
  const munis = await page.$$eval('app-combustivel .rows .row .ln', (e) => e.length);
  check(munis > 0, `${tag} postos em Oeiras (${munis})`);
  await shot('2-concelho');

  // perto de mim (localização simulada)
  await page.locator('app-combustivel .near').click();
  await page.waitForSelector('app-combustivel .radius');
  await page.waitForTimeout(500);
  const eyebrow = await page.locator('app-combustivel .eyebrow').innerText();
  check(eyebrow.includes('10 km'), `${tag} perto de mim, 10 km (${eyebrow})`);
  const dist = await page.locator('app-combustivel .answer .who p').innerText();
  check(/km/.test(dist), `${tag} distância no cartão (${dist})`);
  await page.locator('app-combustivel .rchip', { hasText: /^5 km$/ }).click();
  await page.waitForTimeout(300);
  check((await page.locator('app-combustivel .eyebrow').innerText()).includes('5 km'), `${tag} raio 5 km`);
  await page.locator('app-combustivel .sort ion-segment-button[value="distancia"]').click();
  await page.waitForTimeout(400);
  const dists = await page.$$eval('app-combustivel .rows .row .ln', (els) => els.map((e) => Number((/([\d,]+) km/.exec(e.textContent) ?? [0, '0'])[1].replace(',', '.'))));
  check(dists.length > 1 && dists.every((d, i) => i === 0 || d >= dists[i - 1]), `${tag} ordenar por distância (${dists.slice(0, 4).join(', ')} km)`);
  await shot('3-perto');
  const saved = await page.evaluate(() => localStorage.getItem('cesto.combustivel.v1') ?? '');
  check(!/38\.7|lat|lon/.test(saved), `${tag} localização não fica guardada no dispositivo`);

  // filtros por marca
  const chip = page.locator('app-combustivel .bchip').nth(1);
  const brand = (await chip.innerText()).trim();
  await chip.click();
  await page.waitForTimeout(300);
  const brands = await page.$$eval('app-combustivel .rows .row .ln', (els) => els.map((e) => e.textContent.split('·')[0].trim()));
  check(brands.length > 0 && brands.every((b) => brand.includes(b) || b.includes(brand.split('/')[0])), `${tag} filtro ${brand} (${[...new Set(brands)].join(', ')})`);
  await page.locator('app-combustivel .bchip', { hasText: 'Todas' }).click();
  await page.locator('app-combustivel .rchip', { hasText: '25 km' }).click();
  await page.waitForTimeout(300);

  // descontos
  await page.locator('ion-segment-button[value="descontos"]').first().click();
  await page.waitForSelector('app-combustivel .partner');
  check((await page.locator('app-combustivel .note.warn').first().innerText()).includes('Os descontos mudam'), `${tag} aviso "Os descontos mudam"`);
  const nP = await page.locator('app-combustivel .partner').count();
  check(nP >= 5, `${tag} ${nP} parcerias`);
  check((await page.locator('app-combustivel .partner .pfoot').first().innerText()).includes('Verificado em'), `${tag} "verificado em" e fonte`);
  check((await page.locator('app-combustivel .count ion-toggle').getAttribute('aria-checked')) !== 'true', `${tag} "Contar descontos" desligado por defeito`);
  await shot('4-descontos');
  await page.locator('app-combustivel .count ion-toggle').click();
  await page.waitForTimeout(300);
  await page.locator('app-combustivel .card-opt', { hasText: 'Lidl Plus + My Repsol' }).click();
  await page.locator('app-combustivel .card-opt', { hasText: 'COMBINA 1' }).click();
  await page.waitForTimeout(300);
  await shot('5-descontos-cartoes');
  await page.locator('app-combustivel .worth-btn').click();
  await page.waitForTimeout(600);
  const worth = await page.locator('app-combustivel .worth').innerText().catch(() => '');
  check(/estimativa|continua mais barato|nenhum posto/.test(worth), `${tag} "Onde compensa?" (${worth.slice(0, 110)}…)`);
  const est = await page.locator('app-combustivel .effp').count();
  check(est > 0, `${tag} preço efetivo com rótulo "est." em ${est} postos`);
  if (await page.locator('app-combustivel .answer .eff').count()) check((await page.locator('app-combustivel .answer .eff').innerText()).includes('estimativa'), `${tag} cartão de resposta: "estimativa"`);
  // tocar num posto com parceria: folha com "Ver no mapa" e condições do desconto
  const withTag = page.locator('app-combustivel .row', { has: page.locator('.ptag') }).first();
  if (await withTag.count()) {
    await withTag.click();
    await page.waitForSelector('ion-action-sheet');
    await page.waitForTimeout(400);
    const sheetText = await page.locator('ion-action-sheet').innerText();
    check(sheetText.includes('Ver no mapa') && sheetText.includes('ver condições'), `${tag} tocar no posto: "Ver no mapa" e condições`);
    await page.locator('ion-action-sheet button', { hasText: 'ver condições' }).first().click();
    await page.waitForTimeout(600);
    check((await page.locator('app-combustivel .partner.flash').count()) === 1, `${tag} etiqueta da parceria abre a explicação`);
  }
  await page.locator('ion-segment-button[value="precos"]').first().click();
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('h-marca')?.scrollIntoView());
  await page.waitForTimeout(400);
  await shot('6-por-marca');
  const bars = await page.$$eval('app-combustivel .bars .fill', (els) => els.map((e) => e.style.transform));
  check(bars.length > 1 && bars.every((t) => /^scaleX\(/.test(t)), `${tag} barras por marca com scaleX (${bars.length})`);
  check(errors.length === 0, `${tag} sem erros JS ${errors.join(' | ')}`);
  await ctx.close();
}

// sem permissão de localização
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', permissions: [] });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  await page.goto('http://localhost:4337/#/combustivel');
  await page.waitForSelector('app-combustivel .answer', { timeout: 20000 });
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 });
  });
  await page.locator('app-combustivel .near').click();
  await page.waitForTimeout(300);
  const t = await page.locator('app-combustivel .note.warn').first().innerText();
  check(t.includes('Podes escolher o concelho manualmente'), `[sem permissão] mensagem (${t})`);
  check((await page.evaluate(() => localStorage.getItem('cesto.combustivel.v1') ?? '')).includes('lat') === false, '[privacidade] localização não fica guardada');
  await page.screenshot({ path: join(OUT, 'sem-permissao.png') });
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => !r.startsWith('OK')).length} falhados`);
