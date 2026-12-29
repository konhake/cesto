// Aviso de nova versão, com a API do GitHub SIMULADA (nada sai para a internet):
// versão maior / igual / erro / sem internet, "Mais tarde" por versão, no máximo 1 consulta a cada 6 h,
// "Verificar atualizações", folha que nunca fica presa, e a atualização do PWA (service worker).
// O modo APK é simulado no browser com localStorage "cesto.teste.versao-instalada" (sem plugin nativo).
// Uso: npm run e2e:atualizacao
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'atualizacao');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
/** Muda o ngsw.json servido (simula uma publicação nova). */
let newVersion = false;
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\])+/, '');
  const file = join(ROOT, path || 'index.html');
  let body;
  try {
    body = await readFile(file);
  } catch {
    res.writeHead(404).end();
    return;
  }
  if (newVersion && path === 'ngsw.json') {
    const j = JSON.parse(body.toString('utf8'));
    j.timestamp = Date.now();
    j.appData = { publicada: 'nova' };
    body = Buffer.from(JSON.stringify(j));
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(body);
});
await new Promise((r) => server.listen(4342, r));
await mkdir(OUT, { recursive: true });
const BASE = 'http://localhost:4342/';

const results = [];
const check = (c, m) => {
  results.push(`${c ? 'OK ' : 'FALHOU'} ${m}`);
  if (!c) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const release = (v, extra = {}) => ({
  tag_name: `v${v}`,
  draft: false,
  prerelease: false,
  html_url: `https://github.com/konhake/cesto/releases/tag/v${v}`,
  published_at: '2026-12-29T10:00:00Z',
  body: `Aviso de nova versão ao abrir a app e mais segurança nas contas.\n\n- outras melhorias`,
  assets: [
    { name: 'cesto.apk', browser_download_url: `https://github.com/konhake/cesto/releases/download/v${v}/cesto.apk` },
    { name: 'cesto.apk.sha256', browser_download_url: `https://github.com/konhake/cesto/releases/download/v${v}/cesto.apk.sha256` },
  ],
  ...extra,
});

const browser = await chromium.launch();

/** Uma pessoa com o "APK" instalado nesta versão e a API a responder com `api()`. */
async function person({ installed = '1.4.0', theme = 'claro', mobile = true, api }) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'pt-PT',
    serviceWorkers: 'block',
    colorScheme: theme === 'escuro' ? 'dark' : 'light',
  });
  await ctx.addInitScript(
    ([v, t]) => {
      if (!sessionStorage.getItem('cesto.teste.iniciado')) {
        sessionStorage.setItem('cesto.teste.iniciado', '1');
        localStorage.setItem('cesto.bem-vindo', '1');
        localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme: t }));
        if (v) localStorage.setItem('cesto.teste.versao-instalada', v);
      }
    },
    [installed, theme],
  );
  const calls = [];
  await ctx.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    calls.push({ url: req.url(), method: req.method(), auth: req.headers()['authorization'] ?? null });
    const r = api();
    if (r === 'offline') return route.abort('internetdisconnected');
    if (typeof r === 'number') return route.fulfill({ status: r, contentType: 'application/json', body: JSON.stringify({ message: 'API rate limit exceeded' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(r) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  return { ctx, page, calls, errors };
}

const banner = (page) => page.locator('app-ofertas app-update-banner .upd');
/** Abre a app de novo (recarrega a página: é como abrir a app outra vez). */
const openOfertas = async (page) => {
  await page.goto(BASE + '#/ofertas');
  await page.reload();
  await page.waitForSelector('app-ofertas', { timeout: 20000 });
  await wait(1500);
};

// ---------- 1) versão maior: aviso; "Mais tarde" por versão; 6 h; Conta > Sobre ----------
{
  let api = () => release('1.5.0');
  const p = await person({ api: () => api() });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 1, '[maior] aparece "Nova versão disponível" ao abrir');
  const txt = (await banner(p.page).innerText()).replace(/\s+/g, ' ');
  check(/Nova versão disponível: 1\.5\.0/.test(txt), `[maior] texto com a versão (${txt.slice(0, 50)}…)`);
  check(/Aviso de nova versão/.test(txt), '[maior] uma linha com o que há de novo');
  check((await banner(p.page).getByRole('button', { name: 'Atualizar' }).count()) === 1 && (await banner(p.page).getByRole('button', { name: 'Mais tarde' }).count()) === 1, '[maior] botões "Atualizar" e "Mais tarde"');
  check(p.calls.length === 1 && p.calls[0].method === 'GET' && !p.calls[0].auth, `[maior] 1 pedido GET, sem token (${p.calls.length})`);
  check(p.calls[0]?.url === 'https://api.github.com/repos/konhake/cesto/releases/latest', '[maior] consulta as Releases do próprio repositório');
  const box = await banner(p.page).boundingBox();
  check(!!box && box.y < 160, `[maior] aviso no topo, por baixo do cabeçalho (y=${Math.round(box?.y ?? -1)})`);
  await p.page.screenshot({ path: join(OUT, 'aviso-claro-390.png') });

  // "Atualizar" no browser: sem plugin → folha com a página de descarga; nunca fica presa
  await banner(p.page).getByRole('button', { name: 'Atualizar' }).click();
  await p.page.locator('app-update-sheet .sheet').waitFor({ timeout: 5000 });
  const sheet = (await p.page.locator('app-update-sheet .sheet').innerText()).replace(/\s+/g, ' ');
  check(/Abrir página de descarga/.test(sheet), '[maior] "Atualizar" sem instalador → "Abrir página de descarga"');
  await wait(500); // fim da entrada da folha
  await p.page.screenshot({ path: join(OUT, 'folha-erro-390.png') });
  const popupP = p.page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
  await p.page.locator('app-update-sheet').getByRole('button', { name: 'Abrir página de descarga' }).click();
  const popup = await popupP;
  check(!!popup && /github\.com\/konhake\/cesto\/releases/.test(popup.url()), `[maior] abre a página da release (${popup ? new URL(popup.url()).pathname : 'nada'})`);
  await popup?.close();
  await p.page.locator('app-update-sheet').getByRole('button', { name: 'Fechar' }).click();
  await wait(300);
  check((await p.page.locator('app-update-sheet .sheet').count()) === 0, '[maior] "Fechar" sai da folha');

  await banner(p.page).getByRole('button', { name: 'Mais tarde' }).click();
  await wait(300);
  check((await banner(p.page).count()) === 0, '[maior] "Mais tarde" esconde o aviso');
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 0, '[maior] ao reabrir, continua escondido (versão adiada)');
  check(p.calls.length === 1, `[6 h] reabrir antes de 6 h não volta a consultar (${p.calls.length} pedido)`);

  await p.page.goto(BASE + '#/conta');
  await p.page.waitForSelector('app-conta .about');
  await wait(500);
  const about = (await p.page.locator('app-conta .about').innerText()).replace(/\s+/g, ' ');
  check(/Cesto 1\.4\.0/.test(about), `[Sobre] mostra a versão instalada (${about.slice(0, 40)}…)`);
  check(/Nova versão disponível: 1\.5\.0/.test(about), '[Sobre] a versão adiada continua indicada em Conta > Sobre');
  await p.page.locator('app-conta .about').scrollIntoViewIfNeeded();
  await p.page.screenshot({ path: join(OUT, 'sobre-nova-390.png') });

  // versão seguinte (1.6.0) depois de adiar a 1.5.0: volta a aparecer
  api = () => release('1.6.0');
  await p.page.evaluate(() => localStorage.removeItem('cesto.update.ultima-consulta'));
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 1 && /1\.6\.0/.test(await banner(p.page).innerText()), '[maior] a versão seguinte (1.6.0) volta a avisar');
  check(p.errors.length === 0, `[maior] sem erros JavaScript${p.errors.length ? ': ' + p.errors.join(' | ') : ''}`);
  await p.ctx.close();
}

// ---------- 2) igual: sem aviso; "Verificar atualizações" força a consulta ----------
{
  const p = await person({ installed: '1.5.0', theme: 'escuro', api: () => release('1.5.0') });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 0, '[igual] sem aviso quando a versão é a mesma');
  await p.page.goto(BASE + '#/conta');
  await p.page.waitForSelector('app-conta .about');
  const before = p.calls.length;
  await p.page.locator('app-conta .about').getByRole('button', { name: /Verificar atualizações/ }).click();
  await p.page.locator('app-conta .about').getByText('Tens a versão mais recente.').waitFor({ timeout: 5000 }).then(() => true, () => false)
    .then((ok) => check(ok, '[igual] "Verificar atualizações" → "Tens a versão mais recente."'));
  check(p.calls.length === before + 1, `[igual] o botão consulta mesmo antes das 6 h (${before} → ${p.calls.length})`);
  await p.page.locator('app-conta .about').scrollIntoViewIfNeeded();
  await p.page.screenshot({ path: join(OUT, 'sobre-atual-escuro-390.png') });
  await p.ctx.close();
}

// ---------- 3) versão mais antiga publicada (ex.: tag errada): nunca avisa ----------
{
  const p = await person({ installed: '1.10.0', api: () => release('1.9.0') });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 0, '[menor] 1.9.0 publicada com 1.10.0 instalada: sem aviso (semver, não texto)');
  await p.ctx.close();
}

// ---------- 4) erro da API e sem internet: em silêncio ----------
for (const [label, mode] of [['erro 403 (limite da API)', 403], ['erro 500', 500], ['sem internet', 'offline']]) {
  const p = await person({ api: () => mode });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 0 && (await p.page.locator('app-toast-host .toast').count()) === 0, `[${label}] sem aviso nem mensagem ao abrir`);
  await p.page.goto(BASE + '#/conta');
  await p.page.waitForSelector('app-conta .about');
  await p.page.locator('app-conta .about').getByRole('button', { name: /Verificar atualizações/ }).click();
  await p.page.locator('app-conta .about').getByText('Não foi possível verificar agora').waitFor({ timeout: 12000 }).then(() => true, () => false)
    .then((ok) => check(ok, `[${label}] o botão diz "Não foi possível verificar agora"`));
  check(p.errors.length === 0, `[${label}] sem erros JavaScript${p.errors.length ? ': ' + p.errors.join(' | ') : ''}`);
  await p.ctx.close();
}

// ---------- 5) resposta estranha (rascunho / sem versão): ignora ----------
{
  const p = await person({ api: () => ({ tag_name: 'natal', assets: [] }) });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 0, '[lixo] release sem versão válida: sem aviso');
  await p.ctx.close();
}

// ---------- 6) desktop claro: o aviso fica centrado e legível ----------
{
  const p = await person({ mobile: false, api: () => release('1.5.0') });
  await openOfertas(p.page);
  check((await banner(p.page).count()) === 1, '[desktop] aviso aparece');
  await p.page.screenshot({ path: join(OUT, 'aviso-desktop.png') });
  await p.ctx.close();
}

// ---------- 7) web (PWA): service worker com versão nova → "Recarregar para atualizar" ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-PT' });
  await ctx.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  let apiCalls = 0;
  await ctx.route('https://api.github.com/**', (r) => (apiCalls++, r.abort()));
  const page = await ctx.newPage();
  await page.goto(BASE + '#/ofertas');
  const ok = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 40000))]);
    return !!reg;
  });
  check(ok, '[web] service worker ativo');
  await page.reload();
  await page.waitForSelector('app-ofertas');
  await wait(1500);
  check((await page.locator('app-update-banner .upd').count()) === 0, '[web] sem versão nova: sem aviso');
  check(apiCalls === 0, '[web] na web não consulta as Releases do APK');
  newVersion = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const shown = await page.locator('app-ofertas app-update-banner .upd').filter({ hasText: 'versão nova da app' }).waitFor({ timeout: 30000 }).then(() => true, () => false);
  check(shown, '[web] versão nova publicada → "Há uma versão nova da app"');
  await page.screenshot({ path: join(OUT, 'web-recarregar-390.png') });
  if (shown) {
    await page.getByRole('button', { name: 'Recarregar para atualizar' }).click();
    await page.waitForLoadState('load');
    await page.waitForSelector('app-ofertas', { timeout: 20000 });
    await wait(1500);
    const state = await page.evaluate(async () => (await fetch('ngsw/state')).text()).catch(() => '');
    check((await page.locator('app-update-banner .upd').count()) === 0, '[web] depois de recarregar, o aviso desaparece');
    check(!/Degraded|SAFE_MODE/.test(state), `[web] service worker sem modo degradado (${/Driver state: (\w+)/.exec(state)?.[1] ?? '?'})`);
  }
  await ctx.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => r.startsWith('FALHOU')).length} falhados`);
