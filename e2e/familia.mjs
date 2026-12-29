// Fluxo com duas contas nos emuladores do Firebase (Auth + Firestore), sem projeto real.
// Uso: npm run e2e:contas   (compila com CESTO_EMULATORS=true e arranca os emuladores)
// Contas de teste fictícias (@example.com). Ana no telemóvel (claro), Rui no desktop (escuro).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, '..', 'dist-e2e', 'browser');
const OUT = join(import.meta.dirname, 'screenshots');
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
await new Promise((r) => server.listen(4324, r));
await mkdir(OUT, { recursive: true });
const BASE = 'http://localhost:4324/';

// limpa o emulador (contas e dados de corridas anteriores)
await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-cesto/accounts', { method: 'DELETE' });
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-cesto/databases/(default)/documents', { method: 'DELETE' });

const results = [];
const check = (cond, msg) => {
  results.push(`${cond ? 'OK ' : 'FALHOU'} ${msg}`);
  if (!cond) process.exitCode = 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
async function person(name, { mobile, theme }) {
  const ctx = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 },
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'pt-PT',
    serviceWorkers: 'block',
  });
  await ctx.addInitScript((t) => {
    if (!localStorage.getItem('cesto.definicoes.v1')) localStorage.setItem('cesto.definicoes.v1', JSON.stringify({ theme: t }));
  }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_|favicon/.test(m.text())) errors.push(m.text().slice(0, 200));
  });
  const shot = (n) => page.screenshot({ path: join(OUT, `contas-${name}-${n}.png`) });
  return { page, errors, shot, name };
}

const text = async (page, sel = 'ion-router-outlet') => (await page.locator(sel).last().innerText()).replace(/\s+/g, ' ');
const alertButton = (page, label) => page.locator('ion-alert button').filter({ hasText: new RegExp(`^${label}$`, 'i') }).last();
const PASSWORD = 'palavra-teste-123';

/** Confirma o email no emulador do Auth (abre o link que o Firebase "enviou"). */
async function confirmEmail(email) {
  const r = await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-cesto/oobCodes')).json();
  const code = [...(r.oobCodes ?? [])].reverse().find((c) => c.requestType === 'VERIFY_EMAIL' && c.email === email);
  if (!code) return false;
  const res = await fetch(code.oobLink.replace('localhost', '127.0.0.1'));
  return res.ok;
}

/** Responde ao "Confirma que és tu" com a palavra-passe. */
async function reauth(p) {
  await p.page.locator('ion-alert input[type="password"]').waitFor({ timeout: 10000 });
  await p.page.locator('ion-alert input[type="password"]').fill(PASSWORD);
  await alertButton(p.page, 'Confirmar').click();
}

async function signUp(p, name, email) {
  await p.page.locator('app-entrar').last().locator('ion-input').nth(0).locator('input').fill(name);
  await p.page.locator('app-entrar').last().locator('ion-input').nth(1).locator('input').fill(email);
  await p.page.locator('app-entrar').last().locator('ion-input').nth(2).locator('input').fill(PASSWORD);
  await p.page.getByRole('button', { name: 'Criar conta' }).click();
}

async function addItem(page, t) {
  const box = page.locator('app-cesto .add ion-input input');
  await box.fill(t);
  await box.press('Enter');
  await wait(400);
}

// ---------- Ana: primeiro uso, criar conta, lista ----------
const ana = await person('ana', { mobile: true, theme: 'claro' });
await ana.page.goto(BASE + '#/cesto');
await ana.page.waitForURL(/bem-vindo/);
await ana.shot('01-bem-vindo');
check((await text(ana.page, 'app-bem-vindo')).includes('Vê as promoções da semana'), '[ana] primeiro uso mostra o "Bem-vindo" (1 de 3)');
await ana.page.getByRole('button', { name: 'Seguinte' }).click();
await wait(200);
await ana.page.getByRole('button', { name: 'Seguinte' }).click();
await wait(200);
check((await text(ana.page, 'app-bem-vindo')).includes('Vê onde comprar mais barato'), '[ana] 3.º ecrã: "Vê onde comprar mais barato"');
await ana.page.locator('app-bem-vindo').getByRole('button', { name: 'Criar conta' }).click();
await ana.page.waitForURL(/criar-conta/);
await wait(600); // deixa acabar a transição do "Bem-vindo"
await ana.shot('02-criar-conta');
await ana.page.locator('app-entrar').last().getByRole('button', { name: 'Criar conta', exact: true }).click();
await ana.page.locator('app-entrar').last().getByText('Escreve o teu nome.').waitFor({ timeout: 5000 }).catch(() => {});
check((await text(ana.page, 'app-entrar')).includes('Escreve o teu nome.'), '[ana] criar conta sem dados: diz o que falta (botão não fica mudo)');
await signUp(ana, 'Ana', 'ana@example.com');
await ana.page.waitForURL(/#\/cesto/, { timeout: 15000 });
await ana.page.waitForSelector('app-cesto .add ion-input input', { timeout: 15000 });
await ana.shot('03-lista-vazia');
await addItem(ana.page, '2 leite');
await addItem(ana.page, 'pão');
await ana.page.locator('app-cesto .add ion-input input').fill('pizza');
await wait(500);
await ana.shot('04-escolher-modo');
const choose = await text(ana.page, 'app-cesto .choose');
check(choose.includes('Qualquer um, o mais barato') && choose.includes('Escolher produto'), '[ana] ao escrever, dois botões grandes: "Qualquer um" e "Escolher produto"');
await ana.page.locator('app-cesto .add ion-input input').press('Enter');
await wait(600);
let anaList = await text(ana.page, 'app-cesto');
check(anaList.includes('leite') && anaList.includes('2 un') && anaList.includes('pizza'), '[ana] itens gravados na conta (leite · 2 un, pão, pizza)');
check(/€/.test(await text(ana.page, 'app-cesto .summary .total')) && (await ana.page.locator('app-cesto .store-head').count()) >= 1, '[ana] cesto com total e itens por loja');
await ana.shot('05-lista');

// ---------- Ana: confirmar o email, criar plano familiar e convidar ----------
await ana.page.goto(BASE + '#/conta/familia');
await ana.page.getByText('Confirma o teu email').waitFor({ timeout: 15000 });
check(await ana.page.getByRole('button', { name: 'Criar plano familiar' }).isDisabled(), '[ana] email por confirmar: "Criar plano familiar" fica desligado e explica porquê');
await ana.shot('05b-confirmar-email');
check(await confirmEmail('ana@example.com'), '[ana] o Firebase enviou o email de confirmação (emulador)');
await ana.page.getByRole('button', { name: 'Já confirmei' }).click();
await ana.page.locator('app-toast-host .toast:not(.leaving)').filter({ hasText: 'Email confirmado' }).waitFor({ timeout: 10000 }).then(() => true, () => false)
  .then((ok) => check(ok, '[ana] "Já confirmei" → "Email confirmado."'));
await ana.page.getByRole('button', { name: 'Criar plano familiar' }).click();
await ana.page.locator('ion-alert input').fill('Casa de Teste');
await alertButton(ana.page, 'Criar').click();
await ana.page.waitForSelector('ion-alert .alert-checkbox-group', { timeout: 15000 });
await alertButton(ana.page, 'Partilhar').click();
await ana.page.getByRole('button', { name: /Convidar alguém/ }).waitFor({ timeout: 15000 });
await ana.page.getByRole('button', { name: /Convidar alguém/ }).click();
await ana.page.locator('.code-card .code').waitFor({ timeout: 15000 });
const code = (await ana.page.locator('.code-card .code').innerText()).trim();
check(/^[A-HJ-NP-Z2-9]{8}$/.test(code), `[ana] código de convite com 8 caracteres sem confundíveis (${code})`);
await ana.shot('06-plano-familiar');

// ---------- Rui: abre o link do convite, cria conta, junta-se ----------
const rui = await person('rui', { mobile: false, theme: 'escuro' });
await rui.page.goto(BASE + `#/convite/${code}`);
await rui.page.waitForURL(/entrar/);
await rui.page.getByText('Ainda não tenho conta').click();
await rui.page.waitForURL(/criar-conta/);
await signUp(rui, 'Rui', 'rui@example.com');
await rui.page.waitForURL(/convite/, { timeout: 15000 });
await rui.page.getByText(/Juntar-te ao plano de Ana/).waitFor({ timeout: 15000 }).catch(async (e) => {
  await rui.shot('erro-convite');
  console.log('URL', rui.page.url(), 'TEXTO', await text(rui.page, 'body'), 'ERROS', rui.errors.join(' | '));
  throw e;
});
await rui.shot('07-convite');
check(true, '[rui] o link do convite leva a criar conta e volta ao convite ("Juntar-te ao plano de Ana?")');
check(await rui.page.getByRole('button', { name: 'Juntar-me' }).isDisabled(), '[rui] email por confirmar: "Juntar-me" desligado');
await confirmEmail('rui@example.com');
await rui.page.getByRole('button', { name: 'Já confirmei' }).click();
await rui.page.locator('app-convite').getByRole('button', { name: 'Juntar-me' }).and(rui.page.locator(':not([disabled])')).waitFor({ timeout: 10000 }).catch(() => {});
await wait(300);
await rui.page.getByRole('button', { name: 'Juntar-me' }).click();
const askShare = await rui.page.locator('ion-alert').count();
if (askShare) await alertButton(rui.page, 'Ficam só minhas').click();
await rui.page.waitForURL(/#\/cesto/, { timeout: 15000 });
await rui.page.getByText('Partilhada com a família').waitFor({ timeout: 15000 });
// os itens chegam do Firestore pouco depois do cabeçalho: espera por eles
await rui.page.waitForFunction(() => {
  const t = document.querySelector('app-cesto')?.textContent ?? '';
  return t.includes('leite') && t.includes('pizza');
}, null, { timeout: 15000 }).catch(() => {});
let ruiList = await text(rui.page, 'app-cesto');
check(ruiList.includes('leite') && ruiList.includes('pizza'), '[rui] vê a lista da família da Ana');
await rui.shot('08-lista-familia');

let seen;
// ---------- Ana adiciona das Ofertas; o Rui vê-o no cesto da família, com as iniciais ----------
await ana.page.goto(BASE + '#/ofertas');
const card = ana.page.locator('app-ofertas app-group-card:has(article.compared)').first();
await card.waitFor({ timeout: 15000 });
const cardName = (await card.locator('.name').innerText()).trim();
await card.locator('ion-button.add').click();
await ana.page.locator('app-add-sheet .go').click();
await ana.page.locator('app-toast-host .toast:not(.leaving)').filter({ hasText: 'Adicionado ao cesto' }).waitFor({ timeout: 5000 });
seen = false;
for (let i = 0; i < 30 && !seen; i++) {
  await wait(300);
  seen = (await text(rui.page, 'app-cesto')).includes(cardName.slice(0, 12));
}
check(seen, `[rui] vê no cesto da família o que a Ana adicionou nas Ofertas (${cardName})`);
check((await rui.page.locator('app-cesto .who', { hasText: 'A' }).count()) >= 1, '[rui] cada item mostra as iniciais de quem o adicionou');
check((await text(rui.page, 'app-cesto')).includes('Partilhada com a família'), '[rui] "Partilhada com a família"');
await rui.shot('08b-cesto-familia');

// ---------- tempo real: o Rui marca o leite, a Ana vê ----------
await ana.page.goto(BASE + '#/cesto');
await ana.page.waitForSelector('app-cesto ion-checkbox');
await rui.page.locator('app-cesto ion-item', { hasText: 'leite' }).first().locator('ion-checkbox').click();
seen = false;
for (let i = 0; i < 30 && !seen; i++) {
  await wait(300);
  seen = (await text(ana.page, 'app-cesto')).includes('Comprados (1)');
}
check(seen, '[ana] vê em tempo real que o Rui marcou o leite');
const toastText = await ana.page.locator('app-toast-host .toast:not(.leaving)').evaluateAll((ts) => ts.map((t) => t.querySelector('.msg')?.textContent ?? '').join(' | '));
check(/Rui marcou leite/.test(toastText), `[ana] aviso discreto "Rui marcou leite" (${toastText.slice(0, 80)})`);
await ana.shot('09-tempo-real');

// edição de um item pelo Rui chega à Ana (campo a campo)
await rui.page.locator('app-cesto ion-label[role=button]', { hasText: 'pão' }).first().click();
await rui.page.waitForSelector('app-item-editor .amount');
await rui.page.locator('app-item-editor .amount ion-input input').fill('3');
await rui.page.getByRole('button', { name: 'Guardar' }).click();
seen = false;
for (let i = 0; i < 30 && !seen; i++) {
  await wait(300);
  seen = /pão .*3 un/.test(await text(ana.page, 'app-cesto'));
}
check(seen, '[ana] vê a edição do Rui (pão: 3 un)');

// ---------- Rui rompe a ligação ----------
await rui.page.goto(BASE + '#/conta/familia');
await rui.page.getByRole('button', { name: /Romper ligação/ }).click();
await alertButton(rui.page, 'Romper ligação').click();
await rui.page.waitForURL(/#\/cesto/, { timeout: 15000 });
await wait(800);
ruiList = await text(rui.page, 'app-cesto');
check(!ruiList.includes('Partilhada com a família') && (await rui.page.locator('app-cesto .summary').count()) === 0 && ruiList.includes('O teu cesto está vazio'), '[rui] depois de sair, já não vê a lista da família (fica com a sua, vazia)');
await rui.shot('10-depois-de-sair');
anaList = await text(ana.page, 'app-cesto');
check((await ana.page.locator('app-cesto .summary .total').count()) === 1 && anaList.includes('Partilhada com a família'), '[ana] continua com a lista da família');
await ana.page.goto(BASE + '#/conta/familia');
await ana.page.getByText('Quem está no plano (1 de 6)').waitFor({ timeout: 15000 });
check(true, '[ana] o plano passou a ter 1 pessoa');

// ---------- Ana rompe a ligação (sozinha: o plano acaba e leva as listas; dona → confirma quem é) ----------
await ana.page.getByRole('button', { name: /Romper ligação/ }).click();
await alertButton(ana.page, 'Romper ligação').click();
await reauth(ana);
check(true, '[ana] dona a desfazer o plano: pede a palavra-passe outra vez');
await ana.page.waitForURL(/#\/cesto/, { timeout: 15000 });
await wait(1000);
anaList = await text(ana.page, 'app-cesto');
check(anaList.includes('pizza') && anaList.includes('3 un') && anaList.includes('leite') && !anaList.includes('Partilhada com a família'), '[ana] plano terminado: fica com uma cópia pessoal da lista');
await ana.shot('11-ana-sozinha');

// ---------- Conta: terminar sessão; ofertas sem conta ----------
await ana.page.goto(BASE + '#/conta');
await ana.page.getByRole('button', { name: 'Terminar sessão' }).click();
await ana.page.waitForURL(/ofertas/);
await wait(800);
const leftovers = await ana.page.evaluate(async () => {
  const keys = Object.keys(localStorage).filter((k) => /lista-ativa|ultimo-erro/.test(k));
  const dbs = (await indexedDB.databases?.()) ?? [];
  return { keys, firestore: dbs.filter((d) => /firestore/i.test(d.name ?? '')).map((d) => d.name) };
});
check(leftovers.keys.length === 0, `[ana] terminar sessão limpa a lista ativa e o último erro (${leftovers.keys.join(', ') || 'nada'})`);
check(leftovers.firestore.length === 0, `[ana] terminar sessão apaga a cópia local do Firestore (${leftovers.firestore.join(', ') || 'nenhuma'})`);
check((await text(ana.page)).length > 0, '[ana] sem sessão, as Ofertas continuam visíveis');
await ana.page.locator('app-ofertas app-group-card ion-button.add').first().waitFor({ timeout: 15000 });
await ana.page.locator('app-ofertas app-group-card ion-button.add').first().click();
await ana.page.locator('app-toast-host .toast:not(.leaving)').filter({ hasText: 'entra na tua conta' }).waitFor({ timeout: 5000 }).then(() => true, () => false)
  .then((ok) => check(ok, '[ana] sem sessão, "Adicionar ao cesto" explica que é preciso entrar'));
await ana.shot('12-ofertas-sem-conta');
await ana.page.goto(BASE + '#/cesto');
await ana.page.waitForURL(/entrar/);
check(true, '[ana] sem sessão, o Cesto pede para entrar');
await ana.page.locator('app-entrar').last().locator('ion-input').nth(0).locator('input').fill('ana@example.com');
await ana.page.locator('app-entrar').last().locator('ion-input').nth(1).locator('input').fill('errada-123');
await ana.page.locator('app-entrar').last().getByRole('button', { name: 'Entrar', exact: true }).click();
await ana.page.getByText('Email ou palavra-passe errados.').waitFor({ timeout: 10000 });
check(true, '[ana] palavra-passe errada: "Email ou palavra-passe errados."');

// ---------- Rui apaga a conta (confirma quem é; perfil, listas e conta desaparecem) ----------
await rui.page.goto(BASE + '#/conta');
await rui.page.getByRole('button', { name: 'Apagar conta' }).click();
await alertButton(rui.page, 'Apagar conta').click();
await reauth(rui);
await rui.page.waitForURL(/ofertas/, { timeout: 20000 });
await rui.page.locator('app-toast-host .toast').filter({ hasText: 'Conta apagada' }).waitFor({ timeout: 10000 }).then(() => true, () => false)
  .then((ok) => check(ok, '[rui] apagar conta: pede a palavra-passe e diz "Conta apagada."'));
const accounts = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-cesto/accounts:query', {
  method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ returnUserInfo: true }),
})).json();
check(!(accounts.userInfo ?? []).some((u) => u.email === 'rui@example.com'), '[rui] a conta já não existe no Auth');
const ruiDocs = await (await fetch('http://127.0.0.1:8080/v1/projects/demo-cesto/databases/(default)/documents/users', { headers: { Authorization: 'Bearer owner' } })).json();
check(!(ruiDocs.documents ?? []).some((d) => /rui@example\.com/.test(JSON.stringify(d))), '[rui] o perfil foi apagado do Firestore');

check(ana.errors.length === 0, `[ana] sem erros JavaScript${ana.errors.length ? ': ' + ana.errors.join(' | ') : ''}`);
check(rui.errors.length === 0, `[rui] sem erros JavaScript${rui.errors.length ? ': ' + rui.errors.join(' | ') : ''}`);

await browser.close();
server.close();
console.log(results.join('\n'));
