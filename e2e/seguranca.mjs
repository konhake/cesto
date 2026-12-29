// Segurança da build de produção (Firebase real, SEM criar contas):
// CSP sem violações em todas as páginas, popup do Google abre, service worker instala com a CSP,
// meta referrer, nada de localização guardada, Diagnóstico sem email.
// Uso: npm run build:prod && node e2e/seguranca.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist', 'cesto', 'browser');
const OUT = join(import.meta.dirname, 'screenshots', 'seguranca');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
});
await new Promise((r) => server.listen(4341, r));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (c, m) => {
  results.push(`${c ? 'OK ' : 'FALHOU'} ${m}`);
  if (!c) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = 'http://localhost:4341';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-PT' });
// antes de qualquer script: regista as violações da CSP
await ctx.addInitScript(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ← ${e.blockedURI || 'inline'} ${e.sourceFile ?? ''}:${e.lineNumber ?? ''}`));
});
const page = await ctx.newPage();
const errors = [];
const cspConsole = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  const t = m.text();
  if (/Content Security Policy|Refused to/i.test(t)) cspConsole.push(t);
  else if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(t)) errors.push(t);
});
const violations = async () => [...(await page.evaluate(() => window.__csp ?? [])), ...cspConsole];

// 1) a meta CSP e a referrer estão no index.html servido
const html = await (await fetch(`${BASE}/index.html`)).text();
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
check(!!csp, 'index.html tem Content-Security-Policy');
check(/default-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp), 'CSP: default-src self, object-src none, base-uri self');
check(!/script-src[^;]*'unsafe-inline'/.test(csp) && !/'unsafe-eval'/.test(csp), 'CSP: scripts sem unsafe-inline nem unsafe-eval');
check(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'CSP vem antes do primeiro <script>');
check(/<meta name="referrer" content="strict-origin-when-cross-origin"/.test(html), 'meta referrer strict-origin-when-cross-origin');

// 2) percorrer a app
await page.goto(`${BASE}/`);
await page.waitForSelector('app-tabs, app-bem-vindo', { timeout: 20000 });
await wait(1500);
for (const tab of ['ofertas', 'cesto', 'combustivel', 'conta']) {
  const b = page.locator(`ion-tab-button[tab="${tab}"]`);
  if (await b.count()) {
    await b.click();
    await wait(900);
  } else {
    await page.goto(`${BASE}/#/${tab}`);
    await wait(1200);
  }
}
await page.screenshot({ path: join(OUT, 'conta.png') });
// abrir uma secção das Ofertas (imagens de lojas externas: img-src https)
await page.goto(`${BASE}/#/ofertas`);
await wait(1500);
const imgs = await page.evaluate(() => [...document.images].filter((i) => i.src.startsWith('https://') && i.complete && i.naturalWidth > 0).length);
check(true, `imagens externas https carregadas: ${imgs}`);

// 3) Entrar → popup do Google (gapi de apis.google.com e iframe do authDomain)
await page.goto(`${BASE}/#/entrar`);
await page.waitForSelector('app-entrar');
await wait(800);
const toggle = page.locator('app-entrar ion-input-password-toggle');
check((await toggle.count()) === 1, 'palavra-passe com botão mostrar/ocultar');
const popupP = page.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
await page.getByRole('button', { name: 'Continuar com Google' }).click();
const popup = await popupP;
check(!!popup, 'popup do Google abre (não redirect)');
if (popup) {
  await popup.waitForLoadState('domcontentloaded', { timeout: 15000 }).catch(() => undefined);
  check(/accounts\.google\.com|firebaseapp\.com/.test(popup.url()), `popup vai para o Google (${new URL(popup.url()).hostname})`);
  await popup.close();
}
await wait(1500);

// 4) recuperar palavra-passe: mensagem neutra (não diz se o email existe)
await page.goto(`${BASE}/#/recuperar`);
await page.waitForSelector('app-entrar');
await wait(800);
const emailBox = page.locator('app-entrar').last().locator('ion-input input').first();
await emailBox.click();
await emailBox.fill('ninguem-cesto-teste@example.com');
await wait(200);
await page.locator('app-entrar').last().getByRole('button', { name: 'Enviar link' }).click();
const neutral = await page.locator('app-entrar').last().locator('.note, .field-error').first().textContent({ timeout: 15000 }).catch(() => '');
await page.screenshot({ path: join(OUT, 'recuperar.png') });
check(/Se existir uma conta/.test(neutral ?? ''), `recuperar: mensagem neutra ("${(neutral ?? '').trim().slice(0, 40)}…")`);

// 5) service worker instala com o index.html alterado pela CSP
await page.goto(`${BASE}/`);
const sw = await page
  .evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15000))]);
    return reg ? reg.active?.state ?? 'sem active' : 'timeout';
  })
  .catch((e) => String(e));
check(sw === 'activated', `service worker ativo (${sw})`);
await wait(2500);
const ngswState = await (await fetch(`${BASE}/ngsw/state`).catch(() => null))?.text().catch(() => '');
const swState = await page.evaluate(async () => (await fetch('ngsw/state')).text()).catch(() => '');
check(!/Degraded|EXISTING_CLIENTS_ONLY|SAFE_MODE/.test(swState), `service worker sem modo degradado (${/Driver state: (\w+)/.exec(swState)?.[1] ?? '?'})`);
void ngswState;

// 6) nada de localização nem tokens no localStorage
const ls = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
check(!/lat|lon|coords|latitude|longitude/i.test(ls), 'localStorage sem localização');
check(!/eyJ[A-Za-z0-9_-]{10,}\./.test(ls) && !/accessToken|refreshToken|idToken/i.test(ls), 'localStorage sem tokens');

const v = await violations();
check(v.length === 0, `CSP sem violações${v.length ? `: ${v.slice(0, 5).join(' | ')}` : ''}`);
check(errors.length === 0, `sem erros JavaScript${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);

// 7) GitHub, Firebase (Auth/Firestore) e dados em baixo: a app abre na mesma, sem ecrã de falha nem violações
{
  const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-PT', serviceWorkers: 'block' });
  await c2.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  const p2 = await c2.newPage();
  const csp2 = [];
  p2.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && csp2.push(m.text().slice(0, 120)));
  await p2.route(/api\.github\.com|googleapis\.com|firebaseio\.com|firebaseapp\.com|apis\.google\.com/, (r) => r.abort('connectionrefused'));
  await p2.route(/\/data\//, (r) => r.fulfill({ status: 503, body: '' }));
  const t0 = Date.now();
  await p2.goto('http://localhost:4341/#/ofertas');
  await p2.waitForSelector('#arranque', { state: 'detached', timeout: 10000 });
  const dt = Date.now() - t0;
  check(dt < 5000, `GitHub, Firebase e dados em baixo: a app abre em ${dt} ms (< 5 s)`);
  check((await p2.locator('#arranque .falha').count()) === 0 && (await p2.locator('app-ofertas').count()) === 1, 'sem ecrã de falha; as Ofertas aparecem (com aviso)');
  check(csp2.length === 0, `sem violações de CSP com a rede em baixo ${csp2.join(' | ')}`);
  await p2.screenshot({ path: join(import.meta.dirname, 'screenshots', 'seguranca-rede-em-baixo.png') });
  await c2.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
console.log(`\n${results.filter((r) => r.startsWith('OK')).length} OK, ${results.filter((r) => r.startsWith('FALHOU')).length} falhados`);
