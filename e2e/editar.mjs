// Regressão do editor de itens: mudar unidades, vírgula, item específico, sem preço e erro ao gravar.
// Uso: npm run e2e (depois de npm run build:prod)
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e-local', 'browser');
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
await new Promise((r) => server.listen(4323, r));

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};

const browser = await chromium.launch();

/** Abre a app numa página nova, adiciona um item e abre o editor. */
async function withItem(text, { specific = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'pt-PT', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/não foi possível guardar/i.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  await page.goto('http://localhost:4323/#/cesto');
  const input = page.locator('app-cesto .add ion-input input');
  await input.waitFor();
  await input.fill(text);
  await page.waitForTimeout(300);
  if (specific) await page.locator('app-cesto .suggest ion-item').first().click();
  else await input.press('Enter');
  await page.waitForTimeout(300);
  await page.locator('app-cesto ion-label[role=button]').first().click();
  await page.waitForSelector('app-item-editor .amount');
  await page.waitForTimeout(400);
  return { page, errors };
}

async function setAmount(page, text) {
  const box = page.locator('app-item-editor .amount ion-input input');
  await box.fill('');
  await box.pressSequentially(text);
}

async function setUnit(page, unit) {
  const label = unit === 'l' ? 'L' : unit;
  await page.locator('app-item-editor .amount ion-select').click();
  await page.waitForTimeout(300);
  await page.locator('ion-popover ion-item').filter({ hasText: new RegExp(`^${label}$`) }).first().click();
  await page.waitForTimeout(300);
}

const amountValue = (page) => page.locator('app-item-editor .amount ion-input input').inputValue();
const editorOpen = async (page) => (await page.locator('app-item-editor').count()) > 0;
const firstRow = async (page) => (await page.locator('app-cesto ion-list').first().innerText()).replace(/\s+/g, ' ');
/** A linha tem o nome e a quantidade (no cesto a quantidade está no −/+ e, sem preço, depois de "·"). */
const rowHas = async (page, name, amount) => {
  const r = await firstRow(page);
  return r.includes(name) && r.includes(amount);
};

async function save(page) {
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForTimeout(600);
}

// 1. pão em kg → 3 un
{
  const { page, errors } = await withItem('pão 1 kg');
  check((await amountValue(page)) === '1', 'pão 1 kg abre com quantidade 1 (kg)');
  await setUnit(page, 'un');
  await setAmount(page, '3');
  await save(page);
  check(!(await editorOpen(page)), 'kg → un: Guardar fecha o editor');
  check(await rowHas(page, 'pão', '3 un'), `kg → un: o cesto mostra "pão" com 3 un (${(await firstRow(page)).slice(0, 60)})`);
  check(errors.length === 0, `kg → un: sem erros${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await page.close();
}

// 2. pão sem peso → muda só a unidade para un (o caso que antes não gravava nada)
{
  const { page } = await withItem('pão');
  await setUnit(page, 'kg');
  await setAmount(page, '1,5');
  await save(page);
  check(await rowHas(page, 'pão', '1,5 kg'), `vírgula: "1,5" kg grava 1,5 kg e não 15 kg (${(await firstRow(page)).slice(0, 60)})`);
  await page.close();
}

// 3. g → kg converte 500 g para 0,5 kg; l → un mantém número inteiro
{
  const { page } = await withItem('farinha');
  await setUnit(page, 'g');
  await setAmount(page, '500');
  await setUnit(page, 'kg');
  check((await amountValue(page)) === '0,5', `g → kg converte 500 g em 0,5 kg (${await amountValue(page)})`);
  await setUnit(page, 'l');
  await setUnit(page, 'un');
  check((await amountValue(page)) === '1', `l → un arredonda para 1 un (${await amountValue(page)})`);
  await save(page);
  check(!(await editorOpen(page)), 'g → kg → l → un: grava e fecha');
  await page.close();
}

// 4. Quantidade inválida: Guardar não fica calado
{
  const { page } = await withItem('leite');
  await setAmount(page, '');
  await save(page);
  const txt = await page.locator('app-item-editor').innerText();
  check((await editorOpen(page)) && txt.includes('Indica a quantidade.'), 'quantidade vazia: fica aberto e diz "Indica a quantidade."');
  await setAmount(page, '2,5');
  await save(page);
  const txt2 = (await editorOpen(page)) ? await page.locator('app-item-editor').innerText() : '';
  check(txt2.includes('Em unidades, usa um número inteiro.'), '2,5 un: explica que em unidades é um número inteiro');
  await setAmount(page, '2');
  await save(page);
  check(!(await editorOpen(page)) && (await rowHas(page, 'leite', '2 un')), 'depois de corrigir, grava "leite · 2 un"');
  await page.close();
}

// 5. Nome vazio
{
  const { page } = await withItem('arroz');
  await page.locator('app-item-editor ion-input').first().locator('input').fill('');
  await save(page);
  check((await editorOpen(page)) && (await page.locator('app-item-editor').innerText()).includes('Escreve o nome do item.'), 'nome vazio: fica aberto e pede o nome');
  await page.close();
}

// 6. Item específico: kg num produto vendido à unidade → aviso e "Mudar para Geral"
{
  const { page, errors } = await withItem('leite', { specific: true });
  await setUnit(page, 'kg');
  const warn = await page.locator('app-item-editor .conflict').count();
  check(warn === 1 || (await page.locator('app-item-editor').innerText()).includes('vendido'), 'específico: avisa quando a unidade não serve ao produto');
  await setUnit(page, 'un');
  await setAmount(page, '3');
  await save(page);
  check(!(await editorOpen(page)) && (await firstRow(page)).includes('3 un'), 'específico: 3 un grava e fecha');
  check(errors.length === 0, `específico: sem erros${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await page.close();
}

// 7. Item sem preço nos folhetos
{
  const { page } = await withItem('trufas brancas');
  await setAmount(page, '2');
  await save(page);
  check(!(await editorOpen(page)) && (await rowHas(page, 'trufas brancas', '2 un')), 'sem preço: grava "trufas brancas" com 2 un');
  await page.close();
}

// 8. Gravação falha (armazenamento cheio): editor fica aberto com mensagem
{
  const { page } = await withItem('azeite');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('cheio', 'QuotaExceededError');
    };
  });
  await setAmount(page, '4');
  await save(page);
  const toast = await page.locator('app-toast-host .toast:not(.leaving)').evaluateAll((ts) => ts.map((t) => t.querySelector('.msg')?.textContent ?? '').join(' '));
  check((await editorOpen(page)) && toast.includes('Não foi possível guardar. Tenta outra vez.'), `erro ao gravar: fica aberto e mostra o aviso (${toast})`);
  await page.close();
}

// 9. Pesquisa: "pao bijuu" sugere correção ou permite adicionar sem preço
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'pt-PT', serviceWorkers: 'block' });
  await page.addInitScript(() => localStorage.setItem('cesto.bem-vindo', '1'));
  await page.goto('http://localhost:4323/#/cesto');
  const input = page.locator('app-cesto .add ion-input input');
  await input.waitFor();
  await input.fill('pão biju');
  await page.waitForTimeout(400);
  const sug = (await page.locator('app-cesto .choose').innerText()).replace(/\s+/g, ' ');
  check(/fica no cesto sem preço|produtos nos folhetos/.test(sug), `pesquisa "pão biju": dá saída (${sug.slice(0, 90)})`);
  await input.press('Enter');
  await page.waitForTimeout(300);
  check((await page.locator('app-cesto').innerText()).includes('pão biju'), 'pesquisa "pão biju": fica no cesto mesmo sem preço');
  await page.close();
}

await browser.close();
server.close();
console.log(results.join('\n'));
