/** Implementação de `CestoStore` sobre o Firestore (as regras em firestore.rules validam cada escrita). */
import {
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { CestoStore, FamilyDoc, InviteDoc, ItemDoc, ListDoc, MemberDoc } from '../../../shared/family-ops';

const BATCH_MAX = 450;

const ms = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0);

/** Item para gravar: sem id (é o id do documento) e sem `undefined`. */
export function itemData(i: ItemDoc, uid: string): Record<string, unknown> {
  const { id: _id, ...rest } = i;
  return {
    ...rest,
    target: i.target ?? null,
    filters: i.filters ?? {},
    pinned: i.pinned ?? null,
    acceptedEquivalents: i.acceptedEquivalents ?? [],
    ignoredEquivalents: i.ignoredEquivalents ?? [],
    done: !!i.done,
    addedBy: i.addedBy || uid,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  };
}

export class FirestoreStore implements CestoStore {
  constructor(
    private readonly db: Firestore,
    private readonly uid: () => string,
  ) {}

  async getFamily(id: string): Promise<FamilyDoc | null> {
    const s = await getDoc(doc(this.db, 'families', id));
    if (!s.exists()) return null;
    const d = s.data();
    return { id, ownerUid: d['ownerUid'], name: d['name'], memberCount: d['memberCount'], maxMembers: d['maxMembers'] };
  }

  async getMembers(id: string): Promise<MemberDoc[]> {
    const s = await getDocs(collection(this.db, 'families', id, 'members'));
    return s.docs.map((m) => ({ uid: m.id, displayName: m.data()['displayName'] ?? '', joinedAt: ms(m.data()['joinedAt']), inviteCode: m.data()['inviteCode'] ?? null }));
  }

  async createFamily(f: FamilyDoc, owner: MemberDoc): Promise<void> {
    const b = writeBatch(this.db);
    b.set(doc(this.db, 'families', f.id), { ownerUid: f.ownerUid, name: f.name, createdAt: serverTimestamp(), memberCount: 1, maxMembers: f.maxMembers });
    b.set(doc(this.db, 'families', f.id, 'members', owner.uid), { displayName: owner.displayName, joinedAt: serverTimestamp(), inviteCode: null });
    await b.commit();
  }

  async joinFamily(familyId: string, m: MemberDoc): Promise<void> {
    const b = writeBatch(this.db);
    b.set(doc(this.db, 'families', familyId, 'members', m.uid), { displayName: m.displayName, joinedAt: serverTimestamp(), inviteCode: m.inviteCode });
    b.update(doc(this.db, 'families', familyId), { memberCount: increment(1) });
    await b.commit();
  }

  async leaveFamily(familyId: string, uid: string, newOwnerUid?: string): Promise<void> {
    const b = writeBatch(this.db);
    b.update(doc(this.db, 'families', familyId), newOwnerUid ? { memberCount: increment(-1), ownerUid: newOwnerUid } : { memberCount: increment(-1) });
    b.delete(doc(this.db, 'families', familyId, 'members', uid));
    await b.commit();
  }

  async removeMember(familyId: string, uid: string): Promise<void> {
    await this.leaveFamily(familyId, uid);
  }

  async deleteFamily(familyId: string, ownerUid: string): Promise<void> {
    const b = writeBatch(this.db);
    b.delete(doc(this.db, 'families', familyId, 'members', ownerUid));
    b.delete(doc(this.db, 'families', familyId));
    await b.commit();
  }

  async createInvite(inv: InviteDoc): Promise<boolean> {
    try {
      await setDoc(doc(this.db, 'invites', inv.code), {
        familyId: inv.familyId,
        createdBy: inv.createdBy,
        ownerName: inv.ownerName,
        familyName: inv.familyName,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(inv.expiresAt),
        revoked: false,
      });
      return true;
    } catch (e) {
      // o código já existe (escrever por cima é negado): gerar outro
      if ((e as { code?: string }).code === 'permission-denied' && (await this.getInvite(inv.code))) return false;
      throw e;
    }
  }

  async getInvite(code: string): Promise<InviteDoc | null> {
    const s = await getDoc(doc(this.db, 'invites', code));
    if (!s.exists()) return null;
    const d = s.data();
    return { code, familyId: d['familyId'], familyName: d['familyName'], ownerName: d['ownerName'], createdBy: d['createdBy'], expiresAt: ms(d['expiresAt']), revoked: !!d['revoked'] };
  }

  async listMyInvites(uid: string): Promise<InviteDoc[]> {
    const s = await getDocs(query(collection(this.db, 'invites'), where('createdBy', '==', uid)));
    return s.docs.map((x) => {
      const d = x.data();
      return { code: x.id, familyId: d['familyId'], familyName: d['familyName'], ownerName: d['ownerName'], createdBy: d['createdBy'], expiresAt: ms(d['expiresAt']), revoked: !!d['revoked'] };
    });
  }

  async revokeInvite(code: string): Promise<void> {
    await updateDoc(doc(this.db, 'invites', code), { revoked: true });
  }

  async deleteInvite(code: string): Promise<void> {
    await deleteDoc(doc(this.db, 'invites', code));
  }

  async setUserFamily(uid: string, familyId: string | null): Promise<void> {
    await updateDoc(doc(this.db, 'users', uid), { familyId });
  }

  async getLists(spaceId: string): Promise<ListDoc[]> {
    const s = await getDocs(collection(this.db, 'spaces', spaceId, 'lists'));
    return s.docs.map((x) => ({
      id: x.id,
      name: x.data()['name'],
      createdBy: x.data()['createdBy'],
      archived: !!x.data()['archived'],
      order: x.data()['order'] ?? 0,
    }));
  }

  async getItems(spaceId: string, listId: string): Promise<ItemDoc[]> {
    const s = await getDocs(collection(this.db, 'spaces', spaceId, 'lists', listId, 'items'));
    return s.docs.map((x) => ({ ...(x.data() as Omit<ItemDoc, 'id'>), id: x.id }));
  }

  async putList(spaceId: string, list: ListDoc, items: ItemDoc[]): Promise<void> {
    const uid = this.uid();
    const listRef = doc(this.db, 'spaces', spaceId, 'lists', list.id);
    // a lista primeiro (as regras dos itens não dependem dela, mas assim nunca há itens órfãos visíveis)
    await setDoc(listRef, { name: list.name, createdBy: list.createdBy, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), archived: list.archived, order: list.order });
    for (let i = 0; i < items.length; i += BATCH_MAX) {
      const b = writeBatch(this.db);
      for (const it of items.slice(i, i + BATCH_MAX)) b.set(doc(listRef, 'items', it.id), itemData(it, uid));
      await b.commit();
    }
  }

  async deleteList(spaceId: string, listId: string): Promise<void> {
    const listRef = doc(this.db, 'spaces', spaceId, 'lists', listId);
    const items = await getDocs(collection(listRef, 'items'));
    for (let i = 0; i < items.docs.length; i += BATCH_MAX) {
      const b = writeBatch(this.db);
      for (const d of items.docs.slice(i, i + BATCH_MAX)) b.delete(d.ref);
      await b.commit();
    }
    await deleteDoc(listRef);
  }
}
