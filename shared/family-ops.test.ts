import { describe, expect, it } from 'vitest';
import { authMessage, checkSignIn, checkSignUp } from './auth-errors';
import {
  createFamily,
  createInvite,
  FamilyError,
  type ItemDoc,
  joinFamily,
  leaveFamily,
  newFamilyId,
  pickNewOwner,
  previewInvite,
  removeMember,
} from './family-ops';
import { checkInvite, generateInviteCode, INVITE_ALPHABET, inviteLink, isValidInviteCode, normalizeInviteCode } from './invite';
import { MemoryStore } from './memory-store';

// Dados fictícios
const ANA = { uid: 'ana', displayName: 'Ana' };
const RUI = { uid: 'rui', displayName: 'Rui' };
const ZE = { uid: 'ze', displayName: 'Zé' };
const T0 = Date.UTC(2026, 11, 19, 10, 0);

const item = (name: string, by: string): ItemDoc => ({ id: name, name, qty: 1, mode: 'geral', compareBy: 'unit', target: null, done: false, order: 0, addedBy: by });

/** Um repositório partilhado, visto por quem está a agir. */
function world() {
  let who = ANA.uid;
  const store = new MemoryStore(() => who);
  store.now = () => T0;
  return { store, as: (u: { uid: string }) => (who = u.uid) };
}

describe('códigos de convite', () => {
  it('8 caracteres, sem O/0/I/1, válidos para as regras', () => {
    for (let i = 0; i < 200; i++) {
      const c = generateInviteCode();
      expect(c).toHaveLength(8);
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/); // o mesmo padrão de firestore.rules
      expect(isValidInviteCode(c)).toBe(true);
      expect(c).not.toMatch(/[O0I1]/);
    }
    expect(INVITE_ALPHABET).not.toMatch(/[O0I1]/);
  });
  it('aceita minúsculas, espaços, hífen e o link completo', () => {
    expect(normalizeInviteCode(' abc-234 ')).toBe('ABC234');
    expect(normalizeInviteCode('https://exemplo.test/cesto/#/convite/abc234')).toBe('ABC234');
    expect(isValidInviteCode('ABC23')).toBe(false);
    expect(isValidInviteCode('ABO234')).toBe(false);
    expect(isValidInviteCode('ABC234XY')).toBe(true);
    expect(isValidInviteCode('ABC234X')).toBe(false);
    expect(isValidInviteCode('ABC234XYZ')).toBe(false);
    expect(isValidInviteCode('ABC234')).toBe(true); // antigos, até expirarem
    expect(inviteLink('https://exemplo.test/cesto/#/lista', 'ABC234')).toBe('https://exemplo.test/cesto/#/convite/ABC234');
  });
  it('expiração, revogação e já estar num plano', () => {
    const inv = { familyId: 'fam_x', familyName: 'Casa', ownerName: 'Ana', expiresAt: T0 + 1000, revoked: false };
    expect(checkInvite(inv, T0)).toEqual({ ok: true });
    expect(checkInvite(inv, T0 + 1000)).toMatchObject({ ok: false, reason: expect.stringContaining('expirou') });
    expect(checkInvite({ ...inv, revoked: true }, T0)).toMatchObject({ ok: false, reason: expect.stringContaining('cancelado') });
    expect(checkInvite(null, T0)).toMatchObject({ ok: false, reason: expect.stringContaining('não existe') });
    expect(checkInvite(inv, T0, { alreadyIn: 'fam_x' })).toMatchObject({ ok: false, reason: 'Já estás neste plano familiar.' });
    expect(checkInvite(inv, T0, { alreadyIn: 'fam_y' })).toMatchObject({ ok: false, reason: expect.stringContaining('noutro plano') });
    expect(checkInvite({ ...inv, maxUses: 5, uses: 4 }, T0)).toEqual({ ok: true });
    expect(checkInvite({ ...inv, maxUses: 5, uses: 5 }, T0)).toMatchObject({ ok: false, reason: expect.stringContaining('número máximo') });
  });
  it('id de família com o formato das regras', () => {
    expect(newFamilyId()).toMatch(/^fam_[A-Za-z0-9]{20}$/);
  });
});

describe('plano familiar (repositório em memória)', () => {
  it('criar → convidar → juntar com "partilhar listas" → os dois veem a mesma lista', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    await store.putList(ANA.uid, { id: 'semana', name: 'Semana', createdBy: ANA.uid, archived: false, order: 0 }, []);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    expect(inv.expiresAt).toBeLessThanOrEqual(T0 + 24 * 3600_000);

    as(RUI);
    await store.putList(RUI.uid, { id: 'festa', name: 'Festa', createdBy: RUI.uid, archived: false, order: 0 }, [item('pizza', RUI.uid)]);
    const seen = await previewInvite(store, 'abc-234', T0, null);
    expect(seen.ownerName).toBe('Ana');
    await joinFamily(store, RUI, seen, T0, ['festa']);
    expect(store.users.get(RUI.uid)).toBe(fam.id);
    expect((await store.getLists(fam.id)).map((l) => l.name)).toEqual(['Festa']);
    expect(await store.getLists(RUI.uid)).toEqual([]); // passou para a família
    expect((await store.getItems(fam.id, 'festa'))[0]!.name).toBe('pizza');

    as(ANA);
    expect((await store.getLists(fam.id)).map((l) => l.createdBy)).toEqual([RUI.uid]);
    expect(store.families.get(fam.id)!.memberCount).toBe(2);
  });

  it('convite: só o dono cria; código repetido gera outro; família cheia', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const codes = ['ABC234', 'ABC234', 'XYZ789'];
    await createInvite(store, ANA, fam, T0, () => 'ABC234');
    const second = await createInvite(store, ANA, fam, T0, () => codes.shift()!);
    expect(second.code).toBe('XYZ789');
    await expect(createInvite(store, RUI, fam, T0)).rejects.toThrow(FamilyError);
    await expect(createInvite(store, ANA, { ...fam, memberCount: 6 }, T0)).rejects.toThrow('máximo');
  });

  it('convite novo: 5 usos; ao 6.º é recusado', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    store.families.get(fam.id)!.maxMembers = 10;
    const inv = await createInvite(store, ANA, store.families.get(fam.id)!, T0, () => 'ABC234XY');
    expect(inv).toMatchObject({ maxUses: 5, uses: 0 });
    for (let i = 0; i < 5; i++) {
      const u = { uid: `uidTeste${i}`, displayName: `P${i}` };
      as(u);
      await joinFamily(store, u, await previewInvite(store, 'ABC234XY', T0, null), T0);
    }
    as({ uid: 'uidTeste9' });
    await expect(previewInvite(store, 'ABC234XY', T0, null)).rejects.toThrow('número máximo');
    await expect(joinFamily(store, { uid: 'uidTeste9', displayName: 'P9' }, { ...inv, uses: 0 }, T0)).rejects.toThrow(FamilyError);
  });

  it('juntar: código inválido, expirado, revogado, já noutro plano, plano cheio', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    await createInvite(store, ANA, fam, T0, () => 'ABC234');
    as(RUI);
    await expect(previewInvite(store, 'ABO23', T0, null)).rejects.toThrow('8 letras');
    await expect(previewInvite(store, 'ZZZ999', T0, null)).rejects.toThrow('não existe');
    await expect(previewInvite(store, 'ABC234', T0 + 25 * 3600_000, null)).rejects.toThrow('expirou');
    await expect(previewInvite(store, 'ABC234', T0, 'fam_outro')).rejects.toThrow('noutro plano');
    as(ANA);
    await store.revokeInvite('ABC234');
    as(RUI);
    await expect(previewInvite(store, 'ABC234', T0, null)).rejects.toThrow('cancelado');

    as(ANA);
    store.families.get(fam.id)!.maxMembers = 2;
    const inv = await createInvite(store, ANA, store.families.get(fam.id)!, T0, () => 'NEW234');
    as(RUI);
    await joinFamily(store, RUI, inv, T0);
    as(ZE);
    await expect(joinFamily(store, ZE, inv, T0)).rejects.toThrow('cheio');
  });

  it('sair (membro): leva cópia das listas que criou; as dos outros ficam com a família', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    await store.putList(fam.id, { id: 'da-ana', name: 'Da Ana', createdBy: ANA.uid, archived: false, order: 0 }, [item('leite', ANA.uid)]);
    as(RUI);
    await joinFamily(store, RUI, inv, T0);
    await store.putList(fam.id, { id: 'do-rui', name: 'Do Rui', createdBy: RUI.uid, archived: false, order: 1 }, [item('pão', RUI.uid)]);

    const r = await leaveFamily(store, RUI, fam.id, { takeMine: true, takeShared: false });
    expect(r).toEqual({ copied: 1, dissolved: false, newOwnerUid: null });
    expect((await store.getLists(RUI.uid)).map((l) => l.id)).toEqual(['do-rui']);
    expect(store.users.get(RUI.uid)).toBeNull();
    await expect(store.getLists(fam.id)).rejects.toThrow(); // já não é membro

    as(ANA);
    expect((await store.getLists(fam.id)).map((l) => l.id).sort()).toEqual(['da-ana', 'do-rui']);
    expect(store.families.get(fam.id)!.memberCount).toBe(1);
  });

  it('sair (membro) com "levar também cópia das partilhadas"', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    await store.putList(fam.id, { id: 'da-ana', name: 'Da Ana', createdBy: ANA.uid, archived: false, order: 0 }, []);
    as(RUI);
    await joinFamily(store, RUI, inv, T0);
    const r = await leaveFamily(store, RUI, fam.id, { takeMine: true, takeShared: true });
    expect(r.copied).toBe(1);
    expect((await store.getLists(RUI.uid))[0]!.createdBy).toBe(ANA.uid);
  });

  it('o dono sai: a propriedade passa ao membro mais antigo', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    as(ZE);
    await joinFamily(store, ZE, inv, T0 + 2000);
    as(RUI);
    await joinFamily(store, RUI, inv, T0 + 1000);
    as(ANA);
    const r = await leaveFamily(store, ANA, fam.id, { takeMine: true, takeShared: false });
    expect(r.newOwnerUid).toBe(RUI.uid);
    expect(store.families.get(fam.id)!.ownerUid).toBe(RUI.uid);
    expect(pickNewOwner([{ uid: 'a', displayName: '', joinedAt: 5, inviteCode: null }, { uid: 'b', displayName: '', joinedAt: 3, inviteCode: 'X' }], 'a')!.uid).toBe('b');
  });

  it('o dono sozinho sai: a família e as listas dela são apagadas, depois de copiar as suas', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    await createInvite(store, ANA, fam, T0, () => 'ABC234');
    await store.putList(fam.id, { id: 'semana', name: 'Semana', createdBy: ANA.uid, archived: false, order: 0 }, [item('ovos', ANA.uid)]);
    const r = await leaveFamily(store, ANA, fam.id, { takeMine: true, takeShared: false });
    expect(r.dissolved).toBe(true);
    expect(store.families.has(fam.id)).toBe(false);
    expect(store.invites.has('ABC234')).toBe(false);
    expect((await store.getItems(ANA.uid, 'semana'))[0]!.name).toBe('ovos');
  });

  it('falha a meio da saída: repetir termina sem duplicar nem perder listas', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    as(RUI);
    await joinFamily(store, RUI, inv, T0);
    await store.putList(fam.id, { id: 'do-rui', name: 'Do Rui', createdBy: RUI.uid, archived: false, order: 0 }, [item('pão', RUI.uid)]);
    store.failNext = 'leaveFamily';
    await expect(leaveFamily(store, RUI, fam.id, { takeMine: true, takeShared: false })).rejects.toThrow('falha simulada');
    expect(store.users.get(RUI.uid)).toBe(fam.id); // ainda na família, nada perdido
    const r = await leaveFamily(store, RUI, fam.id, { takeMine: true, takeShared: false });
    expect(r.copied).toBe(1);
    expect(await store.getLists(RUI.uid)).toHaveLength(1);
    // repetir depois de sair só limpa o perfil
    expect(await leaveFamily(store, RUI, fam.id, { takeMine: true, takeShared: false })).toEqual({ copied: 0, dissolved: false, newOwnerUid: null });
  });

  it('remover membro: só o dono, e não a si próprio', async () => {
    const { store, as } = world();
    as(ANA);
    const fam = await createFamily(store, ANA, 'Casa', T0, null);
    const inv = await createInvite(store, ANA, fam, T0, () => 'ABC234');
    as(RUI);
    await joinFamily(store, RUI, inv, T0);
    await expect(removeMember(store, RUI, store.families.get(fam.id)!, ANA.uid)).rejects.toThrow('Só quem criou');
    as(ANA);
    await expect(removeMember(store, ANA, store.families.get(fam.id)!, ANA.uid)).rejects.toThrow('Romper ligação');
    await removeMember(store, ANA, store.families.get(fam.id)!, RUI.uid);
    expect(store.families.get(fam.id)!.memberCount).toBe(1);
    await expect(createFamily(store, ANA, 'Outra', T0, fam.id)).rejects.toThrow('Já estás');
  });
});

describe('mensagens de erro da conta', () => {
  it('traduz os códigos do Firebase', () => {
    expect(authMessage({ code: 'auth/invalid-credential' })).toBe('Email ou palavra-passe errados.');
    expect(authMessage({ code: 'auth/email-already-in-use' })).toContain('Já existe uma conta');
    expect(authMessage({ code: 'qualquer/coisa' })).toBe('Algo correu mal. Tenta outra vez.');
    expect(authMessage(null)).toBe('Algo correu mal. Tenta outra vez.');
  });
  it('valida antes de chamar o Firebase', () => {
    expect(checkSignIn('', 'x')).toBe('Escreve o teu email.');
    expect(checkSignIn('ana@', 'x')).toBe('Este email não parece válido.');
    expect(checkSignIn('ana@example.com', '')).toBe('Escreve a palavra-passe.');
    expect(checkSignUp('', 'ana@example.com', '123456')).toBe('Escreve o teu nome.');
    expect(checkSignUp('Ana', 'ana@example.com', '123')).toContain('10 caracteres');
    expect(checkSignUp('Ana', 'ana@example.com', '1234567890')).toContain('fácil de adivinhar');
    expect(checkSignUp('Ana', 'ana@example.com', 'figos e uvas no verão')).toBeNull();
  });
});
