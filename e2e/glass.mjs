// Cesto "vidro": screenshots com 0, 1, 12 e 40 itens, recolher/expandir, comprados, sem preço;
// contraste medido sobre o fundo real; scroll da lista de 40 itens. Uso: npm run e2e:glass
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'glass');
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
await mkdir(OUT, { recursive: true });

const NAMES = ['leite', 'pão', 'ovos', 'banana', 'maçã', 'arroz', 'massa', 'azeite', 'iogurte', 'queijo', 'trufas brancas',
  'fiambre', 'frango', 'carne picada', 'salmão', 'atum', 'batata', 'cebola', 'tomate', 'alface', 'cenoura', 'laranja', 'café',
  'açúcar', 'farinha', 'manteiga', 'bolachas', 'cereais', 'sumo', 'água', 'cerveja', 'detergente', 'papel higiénico', 'champô',
  'pasta de dentes', 'gelado', 'pizza', 'chocolate', 'feijão', 'kiwi'];
const seed = (n, doneCount = 0) => {
  const names = NAMES.slice(0, n);
  const doneIdx = new Set(names.map((x, i) => i).filter((i) => names[i] !== 'trufas brancas').slice(-doneCount || names.length));
  if (!doneCount) doneIdx.clear();
  return {
  activeId: 'l1',
  lists: [{ id: 'l1', name: 'Semana', updatedAt: new Date().toISOString(),
    items: names.map((name, i) => ({ id: 'i' + i, name, qty: 1, mode: 'geral', compareBy: 'unit', done: doneIdx.has(i) })) }],
  };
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
const lum = ([r, g, b]) => {
  const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const browser = await chromium.launch();
for (const c of combos) {
  const ctx = await browser.newContext({ viewport: c.viewport, locale: 'pt-PT', isMobile: c.mobile, hasTouch: c.mobile, serviceWorkers: 'block' });
  const tag = `[${c.name}]`;
  const open = async (n, doneCount = 0) => {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(([theme, data]) => {
      localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme }));
      localStorage.setItem('cesto.bem-vindo', '1');
      localStorage.setItem('cesto.listas.v1', JSON.stringify(data));
    }, [c.theme, seed(n, doneCount)]);
    await page.goto('http://localhost:4331/#/cesto');
    await page.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
    await page.waitForSelector(n ? 'app-cesto .summary' : 'app-cesto .empty-state');
    await page.waitForTimeout(500);
    return { page, errors };
  };
  const shot = (page, n, full = false) => page.screenshot({ path: join(OUT, `${c.name}-${n}.png`), fullPage: full });

  // 0 itens
  {
    const { page, errors } = await open(0);
    const t = await page.locator('app-cesto ion-content').innerText();
    check(t.includes('O teu cesto está vazio') && (await page.locator('app-cesto .ill').count()) === 1, `${tag} vazio: ilustração e "Ver ofertas"`);
    await shot(page, '00-vazio');
    check(!errors.length, `${tag} vazio sem erros ${errors.join(' | ')}`);
    await page.close();
  }
  // 1 item
  {
    const { page } = await open(1);
    check((await page.locator('app-cesto .store').count()) === 1, `${tag} 1 item: um cartão de loja`);
    await shot(page, '01-um-item');
    await page.close();
  }
  // 12 itens: 3 comprados, 1 sem preço
  {
    const { page, errors } = await open(12, 3);
    const t = await page.locator('app-cesto ion-content').innerText();
    check(/3 de 12 comprados/.test(t), `${tag} 12 itens: "3 de 12 comprados" e barra de progresso`);
    const sx = await page.locator('app-cesto .prog span').evaluate((e) => getComputedStyle(e).transform);
    check(/matrix\(0\.25/.test(sx), `${tag} progresso com transform: scaleX (${sx})`);
    check(t.includes('Sem preço nos folhetos') && t.includes('trufas brancas'), `${tag} 12 itens: cartão "Sem preço nos folhetos"`);
    check(t.includes('Comprados (3)'), `${tag} comprados no fim`);
    const doneDeco = await page.locator('app-cesto .bought .iname').first().evaluate((e) => getComputedStyle(e).textDecorationLine);
    check(doneDeco === 'none', `${tag} comprados sem riscado`);
    check(t.includes('mais barato aqui'), `${tag} "mais barato aqui" nas linhas`);
    await shot(page, '12-itens');
    await page.locator('app-cesto ion-content').evaluate((e) => e.scrollToBottom(0));
    await page.waitForTimeout(300);
    await shot(page, '12-itens-fim');
    await page.locator('app-cesto ion-content').evaluate((e) => e.scrollToTop(0));
    await page.waitForTimeout(200);

    // −/+ só ao tocar na quantidade
    check((await page.locator('app-cesto .stepper').count()) === 0, `${tag} sem −/+ à vista até tocar`);
    await page.locator('app-cesto .qty-pill').first().click();
    await page.waitForTimeout(250);
    check((await page.locator('app-cesto .stepper').count()) === 1, `${tag} tocar na quantidade mostra −/+`);
    await shot(page, '12-quantidade');

    // contraste medido: esconde o texto, mede o fundo real por baixo
    const sels = ['.total', '.meta', '.iname', '.second', '.end .price', '.sname', '.count', '.good', '.warn-line span', '.qty-pill span'];
    let worst = { r: 99, s: '' };
    for (const s of sels) {
      const el = page.locator(`app-cesto ${s}`).first();
      if (!(await el.count()) || !(await el.isVisible())) continue;
      await el.scrollIntoViewIfNeeded();
      const color = await el.evaluate((e) => getComputedStyle(e).color.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number));
      await el.evaluate((e) => { e.dataset.c = e.style.color; e.style.color = 'transparent'; e.querySelectorAll('*').forEach((k) => (k.style.color = 'transparent')); });
      const box = await el.boundingBox();
      const buf = await page.screenshot({ clip: { x: box.x, y: box.y, width: Math.max(2, box.width), height: Math.max(2, box.height) } });
      await el.evaluate((e) => { e.style.color = e.dataset.c; e.querySelectorAll('*').forEach((k) => (k.style.color = '')); });
      const bg = await page.evaluate(async (b64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const cv = document.createElement('canvas');
        cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        // o pior caso: o píxel de fundo mais parecido com o texto é calculado fora; aqui devolve todos
        const px = [];
        for (let i = 0; i < d.length; i += 16) px.push([d[i], d[i + 1], d[i + 2]]);
        return px;
      }, buf.toString('base64'));
      const r = Math.min(...bg.map((p) => ratio(color, p)));
      if (r < worst.r) worst = { r, s };
    }
    check(worst.r >= 4.5, `${tag} contraste do texto sobre o vidro ≥ 4,5:1 (pior: ${worst.s} ${worst.r.toFixed(2)}:1)`);
    check(!errors.length, `${tag} 12 itens sem erros ${errors.join(' | ')}`);
    await page.close();
  }
  // 40 itens: recolher, scroll
  {
    const { page, errors } = await open(40, 5);
    await shot(page, '40-itens');
    const heads = page.locator('app-cesto .store-head[aria-expanded]');
    const n = await heads.count();
    for (let i = 0; i < n; i++) await heads.nth(i).click();
    await page.waitForTimeout(300);
    check((await page.locator('app-cesto .store.closed').count()) === n && n > 0, `${tag} 40 itens: ${n} lojas recolhidas`);
    await shot(page, '40-recolhidas');
    await heads.first().click();
    await page.waitForTimeout(300);
    await shot(page, '40-uma-aberta');
    for (let i = 1; i < n; i++) await heads.nth(i).click();
    await page.waitForTimeout(300);

    if (c.mobile) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const m = await page.evaluate(async () => {
        const sc = await document.querySelector('app-cesto ion-content').getScrollElement();
        const max = sc.scrollHeight - sc.clientHeight;
        const frames = [];
        let last = performance.now();
        const t0 = last;
        await new Promise((done) => {
          const tick = (now) => {
            frames.push(now - last);
            last = now;
            const p = Math.min(1, (now - t0) / 2500);
            sc.scrollTop = max * (p < 0.5 ? p * 2 : 2 - p * 2); // desce e volta a subir
            if (p < 1) requestAnimationFrame(tick);
            else done();
          };
          requestAnimationFrame(tick);
        });
        frames.shift();
        const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
        return { max, frames: frames.length, fps: 1000 / avg, long: frames.filter((f) => f > 50).length, worst: Math.max(...frames) };
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      results.push(`INFO ${tag} scroll 40 itens (CPU 4× mais lenta): ${m.fps.toFixed(0)} fps médios, ${m.frames} frames, ${m.long} acima de 50 ms, pior ${m.worst.toFixed(0)} ms (altura ${m.max}px)`);
      check(m.long <= 3, `${tag} scroll sem quebras óbvias (${m.long} frames > 50 ms)`);
    }
    check(!errors.length, `${tag} 40 itens sem erros ${errors.join(' | ')}`);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
server.close();
console.log(results.join('\n'));
