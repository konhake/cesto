/**
 * Repositório em memória com a mesma interface do Firestore (`CestoStore`), para testes.
 * Imita as regras que importam para a lógica: convite válido, máximo de membros,
 * só membros leem a família, só o dono apaga.
 */
import type { CestoStore, FamilyDoc, InviteDoc, ItemDoc, ListDoc, MemberDoc } from './family-ops';

const denied = () => Object.assign(new Error('permission-denied'), { code: 'permission-denied' });

export class MemoryStore implements CestoStore {
  families = new Map<string, FamilyDoc>();
  members = new Map<string, Map<string, MemberDoc>>();
  invites = new Map<string, InviteDoc>();
  users = new Map<string, string | null>();
  spaces = new Map<string, Map<string, { list: ListDoc; items: ItemDoc[] }>>();
  now = () => Date.now();
  /** Para simular uma falha a meio: nome do método que vai rebentar na próxima chamada. */
  failNext: keyof CestoStore | null = null;

  constructor(private readonly actor: () => string) {}

  private check(op: keyof CestoStore): void {
    if (this.failNext === op) {
      this.failNext = null;
      throw new Error(`falha simulada em ${op}`);
    }
  }

  private isMember(familyId: string, uid = this.actor()): boolean {
    return this.members.get(familyId)?.has(uid) ?? false;
  }

  private canUseSpace(spaceId: string): boolean {
    return spaceId === this.actor() || (spaceId.startsWith('fam_') && this.isMember(spaceId));
  }

  async getFamily(id: string) {
    this.check('getFamily');
    if (!this.families.has(id)) return null;
    if (!this.isMember(id)) throw denied();
    return { ...this.families.get(id)! };
  }

  async getMembers(id: string) {
    this.check('getMembers');
    if (!this.isMember(id)) throw denied();
    return [...(this.members.get(id)?.values() ?? [])].map((m) => ({ ...m }));
  }

  async createFamily(f: FamilyDoc, owner: MemberDoc) {
    this.check('createFamily');
    if (!f.id.startsWith('fam_') || f.ownerUid !== this.actor() || this.families.has(f.id)) throw denied();
    this.families.set(f.id, { ...f });
    this.members.set(f.id, new Map([[owner.uid, { ...owner }]]));
  }

  async joinFamily(familyId: string, m: MemberDoc) {
    this.check('joinFamily');
    const inv = m.inviteCode ? this.invites.get(m.inviteCode) : null;
    const f = this.families.get(familyId);
    if (!f || !inv || inv.familyId !== familyId || inv.revoked || inv.expiresAt <= this.now() || m.uid !== this.actor()) throw denied();
    if ((inv.uses ?? 0) >= (inv.maxUses ?? 5)) throw denied();
    if (this.isMember(familyId, m.uid) || f.memberCount + 1 > f.maxMembers) throw denied();
    this.members.get(familyId)!.set(m.uid, { ...m });
    f.memberCount++;
    inv.uses = (inv.uses ?? 0) + 1;
  }

  async leaveFamily(familyId: string, uid: string, newOwnerUid?: string) {
    this.check('leaveFamily');
    const f = this.families.get(familyId);
    if (!f || uid !== this.actor() || !this.isMember(familyId, uid)) throw denied();
    if (f.ownerUid === uid && !newOwnerUid) throw denied();
    if (newOwnerUid) {
      if (f.ownerUid !== uid || !this.isMember(familyId, newOwnerUid)) throw denied();
      f.ownerUid = newOwnerUid;
    }
    this.members.get(familyId)!.delete(uid);
    f.memberCount--;
  }

  async removeMember(familyId: string, uid: string) {
    this.check('removeMember');
    const f = this.families.get(familyId);
    if (!f || f.ownerUid !== this.actor() || !this.isMember(familyId, uid)) throw denied();
    this.members.get(familyId)!.delete(uid);
    f.memberCount--;
  }

  async deleteFamily(familyId: string, ownerUid: string) {
    this.check('deleteFamily');
    const f = this.families.get(familyId);
    if (!f || f.ownerUid !== ownerUid || ownerUid !== this.actor() || f.memberCount > 1) throw denied();
    this.families.delete(familyId);
    this.members.delete(familyId);
  }

  async createInvite(inv: InviteDoc) {
    this.check('createInvite');
    if (this.families.get(inv.familyId)?.ownerUid !== this.actor()) throw denied();
    if (this.invites.has(inv.code)) return false;
    this.invites.set(inv.code, { ...inv });
    return true;
  }

  async getInvite(code: string) {
    this.check('getInvite');
    const i = this.invites.get(code);
    return i ? { ...i } : null;
  }

  async listMyInvites(uid: string) {
    if (uid !== this.actor()) throw denied();
    return [...this.invites.values()].filter((i) => i.createdBy === uid);
  }

  async revokeInvite(code: string) {
    const i = this.invites.get(code);
    if (!i || this.families.get(i.familyId)?.ownerUid !== this.actor()) throw denied();
    i.revoked = true;
  }

  async deleteInvite(code: string) {
    this.invites.delete(code);
  }

  async setUserFamily(uid: string, familyId: string | null) {
    this.check('setUserFamily');
    if (uid !== this.actor()) throw denied();
    this.users.set(uid, familyId);
  }

  private space(id: string) {
    if (!this.canUseSpace(id)) throw denied();
    let s = this.spaces.get(id);
    if (!s) this.spaces.set(id, (s = new Map()));
    return s;
  }

  async getLists(spaceId: string) {
    this.check('getLists');
    return [...this.space(spaceId).values()].map((x) => ({ ...x.list }));
  }

  async getItems(spaceId: string, listId: string) {
    return (this.space(spaceId).get(listId)?.items ?? []).map((i) => structuredClone(i));
  }

  async putList(spaceId: string, list: ListDoc, items: ItemDoc[]) {
    this.check('putList');
    this.space(spaceId).set(list.id, { list: { ...list }, items: items.map((i) => structuredClone(i)) });
  }

  async deleteList(spaceId: string, listId: string) {
    this.check('deleteList');
    this.space(spaceId).delete(listId);
  }
}
