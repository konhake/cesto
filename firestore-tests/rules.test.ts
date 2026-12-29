/**
 * Testes das regras do Firestore (firestore.rules) no emulador. Dados fictícios (@example.com).
 * Cada caso diz o que deve ser permitido ou negado.
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { deleteDoc, doc, getDoc, getDocs, collection, query, where, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const ANA = 'uidAnaTeste000000000000000000';
const RUI = 'uidRuiTeste000000000000000000';
const ZE = 'uidZeTeste0000000000000000000';
const FAM = 'fam_AAAAAAAAAAAAAAAAAAAA';
const CODE = 'ABC234XY';

/** Com sessão e email confirmado (como o login Google). `verified: false` = conta por email ainda por confirmar. */
const db = (uid: string | null, verified = true): Firestore =>
  (uid ? env.authenticatedContext(uid, { email_verified: verified }).firestore() : env.unauthenticatedContext().firestore()) as unknown as Firestore;
const inHours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3600_000);

const listData = (by: string) => ({ name: 'Semana', createdBy: by, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), archived: false, order: 0 });
const itemData = (by: string) => ({ name: 'leite', qty: 2, target: null, mode: 'geral', compareBy: 'unit', filters: {}, pinned: null, done: false, order: 0, addedBy: by, updatedAt: serverTimestamp() });

/** Família da Ana com a Ana como membro, e (opcional) o Rui. */
async function seedFamily(opts: { withRui?: boolean; maxMembers?: number; invite?: Partial<{ expiresAt: Timestamp; revoked: boolean; familyId: string; maxUses: number; uses: number }> } = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    const n = opts.withRui ? 2 : 1;
    await setDoc(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: Timestamp.now(), memberCount: n, maxMembers: opts.maxMembers ?? 6 });
    await setDoc(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: Timestamp.now(), inviteCode: null });
    if (opts.withRui) await setDoc(doc(f, 'families', FAM, 'members', RUI), { displayName: 'Rui', joinedAt: Timestamp.now(), inviteCode: CODE });
    await setDoc(doc(f, 'invites', CODE), {
      familyId: FAM, createdBy: ANA, ownerName: 'Ana', familyName: 'Casa', createdAt: Timestamp.now(), expiresAt: inHours(24), revoked: false,
      maxUses: 5, uses: 0,
      ...opts.invite,
    });
    await setDoc(doc(f, 'spaces', FAM, 'lists', 'l1'), { ...listData(ANA), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(f, 'spaces', ANA, 'lists', 'p1'), { ...listData(ANA), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
  });
}

/** O Rui junta-se com o código: documento de membro + contador +1 + usos do convite +1. */
function joinBatch(f: Firestore, code = CODE, count = 2, opts: { uses?: number | null; who?: string } = {}) {
  const who = opts.who ?? RUI;
  const b = writeBatch(f);
  b.set(doc(f, 'families', FAM, 'members', who), { displayName: 'Rui', joinedAt: serverTimestamp(), inviteCode: code });
  b.update(doc(f, 'families', FAM), { memberCount: count });
  if (opts.uses !== null) b.update(doc(f, 'invites', code), { uses: opts.uses ?? 1 });
  return b;
}

const inviteData = (extra: Record<string, unknown> = {}) => ({
  familyId: FAM, createdBy: ANA, ownerName: 'Ana', familyName: 'Casa', createdAt: serverTimestamp(), expiresAt: inHours(23), revoked: false, maxUses: 5, uses: 0, ...extra,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cesto',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => env.cleanup());
beforeEach(async () => env.clearFirestore());

describe('perfil users/{uid}', () => {
  it('permitido: o próprio cria e lê', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(doc(f, 'users', ANA), { displayName: 'Ana', email: 'ana@example.com', familyId: null, createdAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(f, 'users', ANA)));
  });
  it('negado: ler ou escrever o perfil de outro; sem sessão', async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'users', RUI), { displayName: 'Rui', email: 'rui@example.com', familyId: null, createdAt: Timestamp.now() }));
    await assertFails(getDoc(doc(db(ANA), 'users', RUI)));
    await assertFails(setDoc(doc(db(ANA), 'users', RUI), { displayName: 'X', email: 'x@example.com', familyId: null, createdAt: serverTimestamp() }));
    await assertFails(getDoc(doc(db(null), 'users', RUI)));
  });
  it('negado: campos a mais ou familyId com formato errado', async () => {
    await assertFails(setDoc(doc(db(ANA), 'users', ANA), { displayName: 'Ana', email: 'a@example.com', familyId: null, createdAt: serverTimestamp(), admin: true }));
    await assertFails(setDoc(doc(db(ANA), 'users', ANA), { displayName: 'Ana', email: 'a@example.com', familyId: RUI, createdAt: serverTimestamp() }));
  });
});

describe('perfil: sem escalada de privilégios', () => {
  const profile = (extra: Record<string, unknown> = {}) => ({ displayName: 'Rui', email: 'rui@example.com', familyId: null, createdAt: serverTimestamp(), ...extra });
  it('negado: apontar familyId para uma família onde não sou membro', async () => {
    await seedFamily();
    await assertFails(setDoc(doc(db(RUI), 'users', RUI), profile({ familyId: FAM })));
    await assertSucceeds(setDoc(doc(db(RUI), 'users', RUI), profile()));
    await assertFails(updateDoc(doc(db(RUI), 'users', RUI), { familyId: FAM }));
  });
  it('permitido: familyId da família onde sou membro; e limpar o campo', async () => {
    await seedFamily({ withRui: true });
    await assertSucceeds(setDoc(doc(db(RUI), 'users', RUI), profile()));
    await assertSucceeds(updateDoc(doc(db(RUI), 'users', RUI), { familyId: FAM }));
    await assertSucceeds(updateDoc(doc(db(RUI), 'users', RUI), { familyId: null }));
  });
  it('permitido: quem foi removido ainda muda o nome (familyId antigo fica igual)', async () => {
    await seedFamily({ withRui: true });
    await assertSucceeds(setDoc(doc(db(RUI), 'users', RUI), profile()));
    await assertSucceeds(updateDoc(doc(db(RUI), 'users', RUI), { familyId: FAM }));
    await env.withSecurityRulesDisabled(async (c) => deleteDoc(doc(c.firestore(), 'families', FAM, 'members', RUI)));
    await assertSucceeds(updateDoc(doc(db(RUI), 'users', RUI), { displayName: 'Rui M' }));
  });
  it('negado: mudar createdAt; nome ou email gigantes', async () => {
    await assertSucceeds(setDoc(doc(db(RUI), 'users', RUI), profile()));
    await assertFails(updateDoc(doc(db(RUI), 'users', RUI), { createdAt: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(doc(db(RUI), 'users', RUI), { displayName: 'x'.repeat(61) }));
    await assertFails(updateDoc(doc(db(RUI), 'users', RUI), { email: `${'x'.repeat(250)}@example.com` }));
  });
});

describe('listas e itens: validação', () => {
  const ref = (f: Firestore, ...p: string[]) => doc(f, 'spaces', ANA, 'lists', 'x', ...p);
  it('negado: mudar createdBy ou createdAt de uma lista; nome > 60; campos a mais', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(ref(f), listData(ANA)));
    await assertFails(updateDoc(ref(f), { createdBy: RUI }));
    await assertFails(updateDoc(ref(f), { createdAt: Timestamp.fromMillis(0) }));
    await assertFails(updateDoc(ref(f), { name: 'x'.repeat(61) }));
    await assertFails(updateDoc(ref(f), { html: '<b>x</b>' }));
    await assertSucceeds(updateDoc(ref(f), { name: 'Natal', updatedAt: serverTimestamp() }));
  });
  it('negado: criar lista com createdAt inventado', async () => {
    await assertFails(setDoc(ref(db(ANA)), { ...listData(ANA), createdAt: Timestamp.fromMillis(0) }));
  });
  it('negado: item com nome > 120, qty > 99 ou texto, campos a mais', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(ref(f), listData(ANA)));
    await assertSucceeds(setDoc(ref(f, 'items', 'ok'), { ...itemData(ANA), name: 'x'.repeat(120) }));
    await assertFails(setDoc(ref(f, 'items', 'a'), { ...itemData(ANA), name: 'x'.repeat(121) }));
    await assertFails(setDoc(ref(f, 'items', 'b'), { ...itemData(ANA), qty: 100 }));
    await assertFails(setDoc(ref(f, 'items', 'c'), { ...itemData(ANA), qty: '2' }));
    await assertFails(setDoc(ref(f, 'items', 'd'), { ...itemData(ANA), notaHtml: '<img src=x onerror=alert(1)>' }));
    await assertFails(setDoc(ref(f, 'items', 'e'), { ...itemData(ANA), compareBy: 'x' }));
  });
  it('negado: target, filtros, produto fixado ou equivalentes fora do formato', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(ref(f), listData(ANA)));
    await assertSucceeds(setDoc(ref(f, 'items', 'ok'), {
      ...itemData(ANA), target: { value: 1.5, unit: 'kg' }, filters: { storeBrandOnly: true, category: 'lacticinios', minSize: 1, group: 'Leite', store: 'lidl' },
      pinned: { offerId: 'lidl-1', storeId: 'lidl', name: 'Leite', brand: null, isStoreBrand: true, category: 'lacticinios', quantityValue: 1, unit: 'l', ean: null },
      acceptedEquivalents: ['a', 'b'], ignoredEquivalents: [],
    }));
    await assertFails(setDoc(ref(f, 'items', 'a'), { ...itemData(ANA), target: { value: -1, unit: 'kg' } }));
    await assertFails(setDoc(ref(f, 'items', 'b'), { ...itemData(ANA), target: { value: 1, unit: 'tonelada' } }));
    await assertFails(setDoc(ref(f, 'items', 'c'), { ...itemData(ANA), filters: { admin: true } }));
    await assertFails(setDoc(ref(f, 'items', 'd'), { ...itemData(ANA), pinned: { offerId: 'x', extra: 'y' } }));
    await assertFails(setDoc(ref(f, 'items', 'e'), { ...itemData(ANA), acceptedEquivalents: Array.from({ length: 51 }, (_, i) => `e${i}`) }));
    await assertFails(setDoc(ref(f, 'items', 'f'), { ...itemData(ANA), acceptedEquivalents: [{ x: 1 }] }));
  });
  it('negado: fingir ser outra pessoa em updatedBy; mudar addedBy. Permitido: só mudar a ordem', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(ref(f), listData(ANA)));
    await assertFails(setDoc(ref(f, 'items', 'a'), { ...itemData(ANA), updatedBy: RUI }));
    await assertSucceeds(setDoc(ref(f, 'items', 'i'), { ...itemData(ANA), updatedBy: ANA }));
    await assertFails(updateDoc(ref(f, 'items', 'i'), { updatedBy: RUI }));
    await assertFails(updateDoc(ref(f, 'items', 'i'), { addedBy: RUI }));
    await assertSucceeds(updateDoc(ref(f, 'items', 'i'), { order: 3 }));
  });
  it('permitido: repetir uma cópia (mesmo id) sem mexer em createdAt', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(ref(f), listData(ANA)));
    await assertSucceeds(setDoc(ref(f), { name: 'Semana', updatedAt: serverTimestamp(), archived: false, order: 0 }, { merge: true }));
  });
});

describe('espaço pessoal spaces/{uid}', () => {
  it('permitido: o próprio cria listas e itens', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(doc(f, 'spaces', ANA, 'lists', 'x'), listData(ANA)));
    await assertSucceeds(setDoc(doc(f, 'spaces', ANA, 'lists', 'x', 'items', 'i'), itemData(ANA)));
    await assertSucceeds(updateDoc(doc(f, 'spaces', ANA, 'lists', 'x', 'items', 'i'), { done: true }));
  });
  it('negado: outro utilizador lê ou escreve', async () => {
    await seedFamily();
    await assertFails(getDoc(doc(db(RUI), 'spaces', ANA, 'lists', 'p1')));
    await assertFails(getDocs(collection(db(RUI), 'spaces', ANA, 'lists')));
    await assertFails(setDoc(doc(db(RUI), 'spaces', ANA, 'lists', 'y'), listData(RUI)));
  });
  it('negado: item inválido (sem nome, qty 0, modo desconhecido)', async () => {
    const f = db(ANA);
    await assertSucceeds(setDoc(doc(f, 'spaces', ANA, 'lists', 'x'), listData(ANA)));
    await assertFails(setDoc(doc(f, 'spaces', ANA, 'lists', 'x', 'items', 'a'), { ...itemData(ANA), name: '' }));
    await assertFails(setDoc(doc(f, 'spaces', ANA, 'lists', 'x', 'items', 'b'), { ...itemData(ANA), qty: 0 }));
    await assertFails(setDoc(doc(f, 'spaces', ANA, 'lists', 'x', 'items', 'c'), { ...itemData(ANA), mode: 'outro' }));
  });
});

describe('criar família', () => {
  it('permitido: família + o próprio como membro, no mesmo batch', async () => {
    const f = db(ANA);
    const b = writeBatch(f);
    b.set(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: serverTimestamp(), memberCount: 1, maxMembers: 6 });
    b.set(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: serverTimestamp(), inviteCode: null });
    await assertSucceeds(b.commit());
  });
  it('negado: sem documento de membro, dono que não é o próprio, contador errado', async () => {
    const f = db(ANA);
    await assertFails(setDoc(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: serverTimestamp(), memberCount: 1, maxMembers: 6 }));
    const b = writeBatch(f);
    b.set(doc(f, 'families', FAM), { ownerUid: RUI, name: 'Casa', createdAt: serverTimestamp(), memberCount: 1, maxMembers: 6 });
    b.set(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: serverTimestamp(), inviteCode: null });
    await assertFails(b.commit());
    const c = writeBatch(f);
    c.set(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: serverTimestamp(), memberCount: 5, maxMembers: 6 });
    c.set(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: serverTimestamp(), inviteCode: null });
    await assertFails(c.commit());
  });
  it('negado: criar com o email por confirmar', async () => {
    const f = db(ANA, false);
    const b = writeBatch(f);
    b.set(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: serverTimestamp(), memberCount: 1, maxMembers: 6 });
    b.set(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: serverTimestamp(), inviteCode: null });
    await assertFails(b.commit());
  });
  it('negado: "família" com o uid de outra pessoa para entrar no espaço pessoal dela', async () => {
    const f = db(RUI);
    const b = writeBatch(f);
    b.set(doc(f, 'families', ANA), { ownerUid: RUI, name: 'X', createdAt: serverTimestamp(), memberCount: 1, maxMembers: 6 });
    b.set(doc(f, 'families', ANA, 'members', RUI), { displayName: 'Rui', joinedAt: serverTimestamp(), inviteCode: null });
    await assertFails(b.commit());
  });
});

describe('convites', () => {
  it('permitido: o dono cria; qualquer pessoa com sessão lê pelo código exato', async () => {
    await seedFamily();
    await assertSucceeds(
      setDoc(doc(db(ANA), 'invites', 'XYZ789AB'), inviteData()),
    );
    await assertSucceeds(getDoc(doc(db(RUI), 'invites', 'XYZ789AB')));
  });
  it('negado: listar convites dos outros; ler sem sessão. Permitido: listar só os que criei', async () => {
    await seedFamily();
    await assertFails(getDocs(collection(db(RUI), 'invites')));
    await assertFails(getDocs(query(collection(db(RUI), 'invites'), where('createdBy', '==', ANA))));
    await assertFails(getDoc(doc(db(null), 'invites', CODE)));
    await assertSucceeds(getDocs(query(collection(db(ANA), 'invites'), where('createdBy', '==', ANA))));
  });
  it('negado: quem não é dono cria; validade > 24 h; código com O/0/I/1 ou tamanho errado', async () => {
    await seedFamily({ withRui: true });
    await assertFails(setDoc(doc(db(RUI), 'invites', 'RRR234AB'), inviteData({ createdBy: RUI, expiresAt: inHours(1) })));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AB'), inviteData({ expiresAt: inHours(25) })));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'OOO000AB'), inviteData()));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AB12'), inviteData()));
    // os códigos antigos de 6 já não se criam
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234'), inviteData()));
  });
  it('negado: criar com usos já gastos, sem maxUses, maxUses fora de 1–10 ou campos a mais', async () => {
    await seedFamily();
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AB'), inviteData({ uses: 3 })));
    const { maxUses: _m, ...noMax } = inviteData();
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AC'), noMax));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AD'), inviteData({ maxUses: 0 })));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AE'), inviteData({ maxUses: 50 })));
    await assertFails(setDoc(doc(db(ANA), 'invites', 'AAA234AF'), inviteData({ admin: true })));
  });
  it('permitido: o dono revoga; negado: outro revoga ou "des-revoga"', async () => {
    await seedFamily({ withRui: true });
    await assertFails(updateDoc(doc(db(RUI), 'invites', CODE), { revoked: true }));
    await assertSucceeds(updateDoc(doc(db(ANA), 'invites', CODE), { revoked: true }));
    await assertFails(updateDoc(doc(db(ANA), 'invites', CODE), { revoked: false }));
  });
});

describe('juntar-se a uma família', () => {
  it('permitido: com convite válido e contador +1; depois vê as listas da família', async () => {
    await seedFamily();
    await assertFails(getDoc(doc(db(RUI), 'spaces', FAM, 'lists', 'l1')));
    await assertSucceeds(joinBatch(db(RUI)).commit());
    await assertSucceeds(getDoc(doc(db(RUI), 'spaces', FAM, 'lists', 'l1')));
    await assertSucceeds(setDoc(doc(db(RUI), 'spaces', FAM, 'lists', 'l1', 'items', 'i'), itemData(RUI)));
  });
  it('negado: convite expirado', async () => {
    await seedFamily({ invite: { expiresAt: inHours(-1) } });
    await assertFails(joinBatch(db(RUI)).commit());
  });
  it('negado: convite revogado', async () => {
    await seedFamily({ invite: { revoked: true } });
    await assertFails(joinBatch(db(RUI)).commit());
  });
  it('negado: convite de outra família', async () => {
    await seedFamily({ invite: { familyId: 'fam_BBBBBBBBBBBBBBBBBBBB' } });
    await assertFails(joinBatch(db(RUI)).commit());
  });
  it('negado: sem convite, sem subir o contador, ou a subir mais de 1', async () => {
    await seedFamily();
    const f = db(RUI);
    await assertFails(setDoc(doc(f, 'families', FAM, 'members', RUI), { displayName: 'Rui', joinedAt: serverTimestamp(), inviteCode: CODE }));
    await assertFails(joinBatch(f, 'NAO234').commit());
    await assertFails(joinBatch(f, CODE, 3).commit());
  });
  it('negado: email ainda por confirmar (conta por email)', async () => {
    await seedFamily();
    await assertFails(joinBatch(db(RUI, false)).commit());
  });
  it('negado: convite sem usos restantes; entrar sem subir os usos; subir mais de 1', async () => {
    await seedFamily({ invite: { uses: 5 } });
    await assertFails(joinBatch(db(RUI), CODE, 2, { uses: 6 }).commit());
    await env.withSecurityRulesDisabled(async (c) => updateDoc(doc(c.firestore(), 'invites', CODE), { uses: 0 }));
    await assertFails(joinBatch(db(RUI), CODE, 2, { uses: null }).commit());
    await assertFails(joinBatch(db(RUI), CODE, 2, { uses: 2 }).commit());
    await assertSucceeds(joinBatch(db(RUI), CODE, 2, { uses: 1 }).commit());
  });
  it('negado: mexer nos usos de um convite sem entrar com ele', async () => {
    await seedFamily({ withRui: true });
    await assertFails(updateDoc(doc(db(ZE), 'invites', CODE), { uses: 1 }));
    await assertFails(updateDoc(doc(db(RUI), 'invites', CODE), { uses: 1 }));
  });
  it('permitido: convite antigo (6 caracteres, sem usos) ainda serve até expirar', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      await setDoc(doc(f, 'families', FAM), { ownerUid: ANA, name: 'Casa', createdAt: Timestamp.now(), memberCount: 1, maxMembers: 6 });
      await setDoc(doc(f, 'families', FAM, 'members', ANA), { displayName: 'Ana', joinedAt: Timestamp.now(), inviteCode: null });
      await setDoc(doc(f, 'invites', 'OLD234'), { familyId: FAM, createdBy: ANA, ownerName: 'Ana', familyName: 'Casa', createdAt: Timestamp.now(), expiresAt: inHours(5), revoked: false });
    });
    await assertSucceeds(joinBatch(db(RUI), 'OLD234', 2, { uses: 1 }).commit());
  });
  it('negado: família cheia', async () => {
    await seedFamily({ withRui: true, maxMembers: 2 });
    const f = db(ZE);
    const b = writeBatch(f);
    b.set(doc(f, 'families', FAM, 'members', ZE), { displayName: 'Zé', joinedAt: serverTimestamp(), inviteCode: CODE });
    b.update(doc(f, 'families', FAM), { memberCount: 3 });
    b.update(doc(f, 'invites', CODE), { uses: 1 });
    await assertFails(b.commit());
  });
  it('negado: quem não é membro lê a família, os membros ou as listas', async () => {
    await seedFamily({ withRui: true });
    await assertFails(getDoc(doc(db(ZE), 'families', FAM)));
    await assertFails(getDocs(collection(db(ZE), 'families', FAM, 'members')));
    await assertFails(getDocs(collection(db(ZE), 'spaces', FAM, 'lists')));
  });
});

describe('sair, remover, passar a propriedade, dissolver', () => {
  it('permitido: um membro sai (apaga o seu doc + contador −1) e deixa de ver as listas', async () => {
    await seedFamily({ withRui: true });
    const f = db(RUI);
    const b = writeBatch(f);
    b.delete(doc(f, 'families', FAM, 'members', RUI));
    b.update(doc(f, 'families', FAM), { memberCount: 1 });
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(db(RUI), 'spaces', FAM, 'lists', 'l1')));
  });
  it('negado: sair sem descer o contador', async () => {
    await seedFamily({ withRui: true });
    await assertFails(deleteDoc(doc(db(RUI), 'families', FAM, 'members', RUI)));
  });
  it('permitido: o dono remove um membro; negado: um membro remove outro', async () => {
    await seedFamily({ withRui: true });
    await env.withSecurityRulesDisabled(async (c) => {
      await setDoc(doc(c.firestore(), 'families', FAM, 'members', ZE), { displayName: 'Zé', joinedAt: Timestamp.now(), inviteCode: CODE });
      await updateDoc(doc(c.firestore(), 'families', FAM), { memberCount: 3 });
    });
    const fr = db(RUI);
    const bad = writeBatch(fr);
    bad.delete(doc(fr, 'families', FAM, 'members', ZE));
    bad.update(doc(fr, 'families', FAM), { memberCount: 2 });
    await assertFails(bad.commit());
    const fa = db(ANA);
    const ok = writeBatch(fa);
    ok.delete(doc(fa, 'families', FAM, 'members', ZE));
    ok.update(doc(fa, 'families', FAM), { memberCount: 2 });
    await assertSucceeds(ok.commit());
  });
  it('negado: um membro muda o dono ou o nome da família', async () => {
    await seedFamily({ withRui: true });
    await assertFails(updateDoc(doc(db(RUI), 'families', FAM), { ownerUid: RUI }));
    await assertFails(updateDoc(doc(db(RUI), 'families', FAM), { name: 'Minha' }));
  });
  it('permitido: o dono passa a propriedade a um membro e sai; negado: passar a quem não é membro', async () => {
    await seedFamily({ withRui: true });
    const fa = db(ANA);
    const bad = writeBatch(fa);
    bad.update(doc(fa, 'families', FAM), { ownerUid: ZE, memberCount: 1 });
    bad.delete(doc(fa, 'families', FAM, 'members', ANA));
    await assertFails(bad.commit());
    const ok = writeBatch(fa);
    ok.update(doc(fa, 'families', FAM), { ownerUid: RUI, memberCount: 1 });
    ok.delete(doc(fa, 'families', FAM, 'members', ANA));
    await assertSucceeds(ok.commit());
    await assertSucceeds(getDoc(doc(db(RUI), 'families', FAM)));
    await assertFails(getDoc(doc(db(ANA), 'families', FAM)));
  });
  it('permitido: o dono sozinho dissolve; negado: dissolver com outros membros', async () => {
    await seedFamily({ withRui: true });
    const fa = db(ANA);
    const busy = writeBatch(fa);
    busy.delete(doc(fa, 'families', FAM));
    busy.delete(doc(fa, 'families', FAM, 'members', ANA));
    await assertFails(busy.commit());
    await env.withSecurityRulesDisabled(async (c) => {
      await deleteDoc(doc(c.firestore(), 'families', FAM, 'members', RUI));
      await updateDoc(doc(c.firestore(), 'families', FAM), { memberCount: 1 });
    });
    const alone = writeBatch(fa);
    alone.delete(doc(fa, 'families', FAM));
    alone.delete(doc(fa, 'families', FAM, 'members', ANA));
    await assertSucceeds(alone.commit());
  });
});
