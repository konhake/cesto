/**
 * Operações do plano familiar, escritas contra uma interface de armazenamento (`CestoStore`):
 * em produção é o Firestore, nos testes um repositório em memória.
 *
 * Regras de ouro: nunca perder listas a meio; poder repetir uma operação que falhou
 * (as cópias usam o mesmo id, por isso repetir não duplica).
 */
import type { ListItem } from './compare';
import { checkInvite, generateInviteCode, INVITE_HOURS, INVITE_MAX_USES, type InviteInfo, isValidInviteCode, normalizeInviteCode } from './invite';

export const DEFAULT_MAX_MEMBERS = 6;

export interface Me {
  uid: string;
  displayName: string;
}

export interface FamilyDoc {
  id: string;
  ownerUid: string;
  name: string;
  memberCount: number;
  maxMembers: number;
}

export interface MemberDoc {
  uid: string;
  displayName: string;
  joinedAt: number;
  inviteCode: string | null;
}

export interface InviteDoc extends InviteInfo {
  code: string;
  createdBy: string;
}

export interface ListDoc {
  id: string;
  name: string;
  createdBy: string;
  archived: boolean;
  order: number;
}

export type ItemDoc = ListItem & { order: number; addedBy: string };

export interface CestoStore {
  getFamily(familyId: string): Promise<FamilyDoc | null>;
  getMembers(familyId: string): Promise<MemberDoc[]>;
  /** Família + documento de membro do dono, de uma vez. */
  createFamily(family: FamilyDoc, owner: MemberDoc): Promise<void>;
  /** Documento de membro + contador +1, de uma vez (as regras validam o convite e o máximo). */
  joinFamily(familyId: string, member: MemberDoc): Promise<void>;
  /** Apagar o documento de membro + contador −1 (e, se dado, novo dono), de uma vez. */
  leaveFamily(familyId: string, uid: string, newOwnerUid?: string): Promise<void>;
  /** O dono remove alguém: documento de membro + contador −1. */
  removeMember(familyId: string, uid: string): Promise<void>;
  /** O dono, sozinho, apaga a família e o seu documento de membro. */
  deleteFamily(familyId: string, ownerUid: string): Promise<void>;

  /** Cria o convite; false se o código já existir. */
  createInvite(inv: InviteDoc): Promise<boolean>;
  getInvite(code: string): Promise<InviteDoc | null>;
  listMyInvites(uid: string): Promise<InviteDoc[]>;
  revokeInvite(code: string): Promise<void>;
  deleteInvite(code: string): Promise<void>;

  setUserFamily(uid: string, familyId: string | null): Promise<void>;

  getLists(spaceId: string): Promise<ListDoc[]>;
  getItems(spaceId: string, listId: string): Promise<ItemDoc[]>;
  /** Grava a lista e os itens (substitui se já existirem: repetir não duplica). */
  putList(spaceId: string, list: ListDoc, items: ItemDoc[]): Promise<void>;
  /** Apaga os itens e a lista. */
  deleteList(spaceId: string, listId: string): Promise<void>;
}

export class FamilyError extends Error {}

/** fam_ + 20 letras/números (formato exigido pelas regras). */
export function newFamilyId(random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const r = random(20);
  let id = 'fam_';
  for (let i = 0; i < 20; i++) id += abc[r[i]! % abc.length];
  return id;
}

export async function createFamily(store: CestoStore, me: Me, name: string, now: number, currentFamilyId: string | null): Promise<FamilyDoc> {
  if (currentFamilyId) throw new FamilyError('Já estás num plano familiar.');
  const family: FamilyDoc = { id: newFamilyId(), ownerUid: me.uid, name: name.trim() || 'Família', memberCount: 1, maxMembers: DEFAULT_MAX_MEMBERS };
  await store.createFamily(family, { uid: me.uid, displayName: me.displayName, joinedAt: now, inviteCode: null });
  await store.setUserFamily(me.uid, family.id);
  return family;
}

export async function createInvite(store: CestoStore, me: Me, family: FamilyDoc, now: number, gen: () => string = () => generateInviteCode()): Promise<InviteDoc> {
  if (family.ownerUid !== me.uid) throw new FamilyError('Só quem criou o plano pode convidar.');
  if (family.memberCount >= family.maxMembers) throw new FamilyError(`O plano já tem ${family.maxMembers} pessoas, o máximo.`);
  for (let i = 0; i < 5; i++) {
    const inv: InviteDoc = {
      code: gen(),
      familyId: family.id,
      familyName: family.name,
      ownerName: me.displayName,
      createdBy: me.uid,
      expiresAt: now + INVITE_HOURS * 3600_000 - 60_000,
      revoked: false,
      maxUses: INVITE_MAX_USES,
      uses: 0,
    };
    if (await store.createInvite(inv)) return inv;
  }
  throw new FamilyError('Não foi possível criar o código. Tenta outra vez.');
}

/** Antes de juntar: confirma o código e devolve o convite (para "Juntar-te ao plano de …?"). */
export async function previewInvite(store: CestoStore, rawCode: string, now: number, currentFamilyId: string | null): Promise<InviteDoc> {
  const code = normalizeInviteCode(rawCode);
  if (!isValidInviteCode(code)) throw new FamilyError('O código tem 8 letras e números (sem O, 0, I nem 1).');
  const inv = await store.getInvite(code);
  const c = checkInvite(inv, now, { alreadyIn: currentFamilyId });
  if (!c.ok) throw new FamilyError(c.reason);
  return inv!;
}

/**
 * Juntar: cria o documento de membro (com o código) e sobe o contador; depois, se pedido,
 * passa as listas pessoais escolhidas para a família (copia e só depois apaga a pessoal).
 */
export async function joinFamily(
  store: CestoStore,
  me: Me,
  inv: InviteDoc,
  now: number,
  shareListIds: readonly string[] = [],
): Promise<void> {
  try {
    await store.joinFamily(inv.familyId, { uid: me.uid, displayName: me.displayName, joinedAt: now, inviteCode: inv.code });
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') {
      throw new FamilyError('Não foi possível entrar: o plano está cheio ou o convite já não é válido.');
    }
    throw e;
  }
  await store.setUserFamily(me.uid, inv.familyId);
  await shareLists(store, me, inv.familyId, shareListIds);
}

/** Passa listas pessoais para a família, mantendo createdBy. Copia primeiro; só apaga depois de copiar. */
export async function shareLists(store: CestoStore, me: Me, familyId: string, listIds: readonly string[]): Promise<number> {
  if (listIds.length === 0) return 0;
  const mine = await store.getLists(me.uid);
  let n = 0;
  for (const l of mine.filter((x) => listIds.includes(x.id))) {
    const items = await store.getItems(me.uid, l.id);
    await store.putList(familyId, l, items);
    await store.deleteList(me.uid, l.id);
    n++;
  }
  return n;
}

export interface LeaveOptions {
  /** Levar uma cópia das listas que eu criei (por defeito sim). */
  takeMine: boolean;
  /** Levar também uma cópia das listas criadas por outros. */
  takeShared: boolean;
}

export interface LeaveResult {
  copied: number;
  dissolved: boolean;
  newOwnerUid: string | null;
}

/** O membro mais antigo (que não seja quem sai) fica com o plano. */
export function pickNewOwner(members: readonly MemberDoc[], leavingUid: string): MemberDoc | null {
  return [...members].filter((m) => m.uid !== leavingUid).sort((a, b) => a.joinedAt - b.joinedAt || a.uid.localeCompare(b.uid))[0] ?? null;
}

/**
 * Romper ligação:
 * 1. copia para o espaço pessoal as listas pedidas (repetível: mesmo id);
 * 2. se é o dono: passa a propriedade ao mais antigo, ou, se está sozinho, apaga as listas
 *    da família, os seus convites e a família;
 * 3. sai (documento de membro + contador −1) e limpa o familyId do perfil.
 * As listas criadas por outros ficam com a família.
 */
export async function leaveFamily(store: CestoStore, me: Me, familyId: string, opts: LeaveOptions): Promise<LeaveResult> {
  const family = await store.getFamily(familyId).catch(() => null);
  if (!family) {
    // já não é membro (saiu numa tentativa anterior ou foi removido): só falta limpar o perfil
    await store.setUserFamily(me.uid, null);
    return { copied: 0, dissolved: false, newOwnerUid: null };
  }
  let copied = 0;
  const lists = await store.getLists(familyId);
  for (const l of lists) {
    const mine = l.createdBy === me.uid;
    if ((mine && opts.takeMine) || (!mine && opts.takeShared)) {
      await store.putList(me.uid, l, await store.getItems(familyId, l.id));
      copied++;
    }
  }
  const members = await store.getMembers(familyId);
  let dissolved = false;
  let newOwnerUid: string | null = null;
  if (family.ownerUid === me.uid) {
    const next = pickNewOwner(members, me.uid);
    if (next) {
      newOwnerUid = next.uid;
      await store.leaveFamily(familyId, me.uid, next.uid);
    } else {
      for (const l of lists) await store.deleteList(familyId, l.id);
      for (const inv of await store.listMyInvites(me.uid)) if (inv.familyId === familyId) await store.deleteInvite(inv.code);
      await store.deleteFamily(familyId, me.uid);
      dissolved = true;
    }
  } else {
    await store.leaveFamily(familyId, me.uid);
  }
  await store.setUserFamily(me.uid, null);
  return { copied, dissolved, newOwnerUid };
}

export async function removeMember(store: CestoStore, me: Me, family: FamilyDoc, uid: string): Promise<void> {
  if (family.ownerUid !== me.uid) throw new FamilyError('Só quem criou o plano pode remover pessoas.');
  if (uid === me.uid) throw new FamilyError('Para saíres, usa "Romper ligação".');
  await store.removeMember(family.id, uid);
}
