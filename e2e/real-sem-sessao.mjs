// Verificação rápida da build de produção com o Firebase real, SEM criar contas:
// boas-vindas → Entrar/Criar conta; sem sessão a Lista pede para entrar e as Ofertas funcionam.
// Uso: npm run build:prod && node e2e/real-sem-sessao.mjs
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist', 'cesto', 'browser');
const OUT = join(import.meta.dirname, 'screenshots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^([/\\])+/, '');
  const file = join(ROOT, path || 'index.html');
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(4325, r));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (c, m) => { results.push(`${c ? 'OK ' : 'FALHOU'} ${m}`); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'pt-PT', serviceWorkers: 'block' });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: join(OUT, `real-${n}.png`) });

await page.goto('http://localhost:4325/#/lista');
await page.waitForURL(/bem-vindo/);
check(true, 'primeira visita mostra o "Bem-vindo"');
await page.getByRole('button', { name: 'Seguinte' }).click(); await wait(200);
await page.getByRole('button', { name: 'Seguinte' }).click(); await wait(200);
check((await page.getByRole('button', { name: 'Criar a minha conta' }).count()) === 1, '3.º ecrã oferece "Criar a minha conta" (contas ligadas)');
await page.getByRole('button', { name: 'Criar a minha conta' }).click();
await page.waitForURL(/criar-conta/); await wait(600);
const criar = await page.locator('app-entrar').last().innerText();
check(/Criar conta/.test(criar) && /Continuar com Google/i.test(criar), 'ecrã "Criar conta" com Google');
await shot('01-criar-conta');
await page.goto('http://localhost:4325/#/entrar'); await wait(800);
const entrar = await page.locator('app-entrar').last().innerText();
check(/Entrar/.test(entrar) && /palavra-passe/i.test(entrar), 'ecrã "Entrar"');
await shot('02-entrar');
await page.goto('http://localhost:4325/#/lista');
await page.waitForURL(/entrar/);
check(true, 'sem sessão, a Lista pede para entrar');
await page.goto('http://localhost:4325/#/ofertas');
await page.locator('app-destaques app-offer-line').first().waitFor({ timeout: 20000 });
check(true, 'sem sessão, as Ofertas mostram os folhetos');
await page.locator('app-destaques .add-btn').first().click();
await page.locator('ion-toast').filter({ hasText: 'entra na tua conta' }).waitFor({ timeout: 5000 }).then(() => check(true, '"+ Adicionar à lista" sem sessão pede para entrar'), () => check(false, '"+ Adicionar à lista" sem sessão pede para entrar'));
await shot('03-ofertas');
await page.goto('http://localhost:4325/#/conta'); await wait(800);
check((await page.locator('app-conta').last().innerText()).includes('Entra para guardar'), 'Conta sem sessão: convida a entrar');
check(errors.length === 0, `sem erros JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
server.close();
console.log(results.join('\n'));
