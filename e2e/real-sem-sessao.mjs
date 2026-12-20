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
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errors.push(m.text()));
const shot = (n) => page.screenshot({ path: join(OUT, `real-${n}.png`) });

await page.goto('http://localhost:4325/#/cesto');
await page.waitForURL(/bem-vindo/);
check(true, 'primeira visita mostra o "Bem-vindo"');
await page.getByRole('button', { name: 'Seguinte' }).click(); await wait(200);
await page.getByRole('button', { name: 'Seguinte' }).click(); await wait(200);
check((await page.locator('app-bem-vindo').getByRole('button', { name: 'Criar conta' }).count()) === 1, '3.º ecrã oferece "Criar conta" (contas ligadas)');
await page.locator('app-bem-vindo').getByRole('button', { name: 'Criar conta' }).click();
await page.waitForURL(/criar-conta/); await wait(600);
const criar = await page.locator('app-entrar').last().innerText();
check(/Criar conta/.test(criar) && /Continuar com Google/i.test(criar), 'ecrã "Criar conta" com Google');
await shot('01-criar-conta');
await page.goto('http://localhost:4325/#/entrar'); await wait(800);
const entrar = await page.locator('app-entrar').last().innerText();
check(/Entrar/.test(entrar) && /palavra-passe/i.test(entrar), 'ecrã "Entrar"');
await shot('02-entrar');
// Google: fechar a janela não é erro (silêncio)
const popupP = page.waitForEvent('popup');
await page.locator('app-entrar').last().getByRole('button', { name: /Continuar com Google/i }).click();
const popup = await popupP;
await wait(1500);
await popup.close();
await wait(1500);
check((await page.locator('app-entrar').last().locator('.field-error').count()) === 0, 'Google: fechar a janela cancela em silêncio');
// Google com a janela bloqueada pelo browser: mensagem específica + código real em "Detalhes técnicos"
await page.evaluate(() => { window.open = () => null; });
await page.locator('app-entrar').last().getByRole('button', { name: /Continuar com Google/i }).click();
await page.locator('app-entrar').last().locator('.field-error').waitFor({ timeout: 15000 }).catch(() => {});
const errText = (await page.locator('app-entrar').last().innerText()).replace(/\s+/g, ' ');
check(/bloqueou a janela do Google/.test(errText), 'Google com janela bloqueada: mensagem específica');
await page.locator('app-entrar').last().getByText('Detalhes técnicos').click();
const tech = await page.locator('app-entrar').last().locator('.tech pre').innerText().catch(() => '');
check(tech.includes('código: auth/popup-blocked'), 'Detalhes técnicos mostram o código real (auth/popup-blocked)');
await shot('04-google-erro');

await page.goto('http://localhost:4325/#/cesto');
await page.waitForURL(/entrar/);
check(true, 'sem sessão, o Cesto pede para entrar');
await page.goto('http://localhost:4325/#/ofertas');
await page.locator('app-ofertas app-group-card').first().waitFor({ timeout: 20000 });
check(true, 'sem sessão, as Ofertas mostram os folhetos');
await page.locator('app-ofertas app-group-card ion-button.add').first().click();
await page.locator('app-toast-host .toast:not(.leaving)').filter({ hasText: 'entra na tua conta' }).waitFor({ timeout: 5000 }).then(() => check(true, '"Adicionar ao cesto" sem sessão pede para entrar'), () => check(false, '"Adicionar ao cesto" sem sessão pede para entrar'));
await shot('03-ofertas');
await page.goto('http://localhost:4325/#/conta'); await wait(800);
const conta = await page.locator('app-conta').last().innerText();
check(conta.includes('Entra para guardar'), 'Conta sem sessão: convida a entrar');
check(conta.includes('Diagnóstico') && conta.includes('auth/popup-blocked'), 'Conta → Diagnóstico mostra o último código de erro');
await page.locator('app-conta').last().getByText('Diagnóstico').scrollIntoViewIfNeeded();
await shot('05-diagnostico');
check(errors.length === 0, `sem erros JavaScript${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
server.close();
console.log(results.join('\n'));
