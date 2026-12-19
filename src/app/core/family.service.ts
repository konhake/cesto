import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { collection, doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import {
  createFamily,
  createInvite,
  type FamilyDoc,
  type InviteDoc,
  joinFamily,
  type LeaveOptions,
  type LeaveResult,
  leaveFamily,
  type MemberDoc,
  previewInvite,
  removeMember,
  shareLists,
} from '../../../shared/family-ops';
import { AuthService } from './auth.service';
import { firestore } from './firebase';
import { FirestoreStore } from './firestore-store';

/**
 * Plano familiar: a família atual (se houver), os membros e os convites que criei.
 * A pertença é confirmada pelo documento de membro (não só pelo familyId do perfil):
 * quem foi removido deixa logo de ver a família.
 */
@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly auth = inject(AuthService);

  readonly family = signal<FamilyDoc | null>(null);
  readonly members = signal<MemberDoc[]>([]);
  readonly invites = signal<InviteDoc[]>([]);
  /** Mensagem para mostrar uma vez (ex.: "Já não estás no plano familiar"). */
  readonly notice = signal<string | null>(null);

  readonly familyId = computed(() => this.family()?.id ?? null);
  readonly isOwner = computed(() => !!this.family() && this.family()!.ownerUid === this.auth.uid());
  readonly memberNames = computed(() => new Map(this.members().map((m) => [m.uid, m.displayName])));

  private subs: Unsubscribe[] = [];
  private watching: string | null = null;
  /** A sair por vontade própria: não mostrar "já não estás no plano". */
  private leaving = false;

  constructor() {
    effect(() => {
      const fid = this.auth.profile()?.familyId ?? null;
      const uid = this.auth.uid();
      if (fid === this.watching && uid) return;
      this.stop();
      if (uid && fid) this.watch(fid);
    });
  }

  store(): FirestoreStore {
    return new FirestoreStore(firestore(), () => this.auth.uid() ?? '');
  }

  private me() {
    const uid = this.auth.uid();
    if (!uid) throw new Error('Sem sessão');
    return { uid, displayName: this.auth.displayName() || 'Eu' };
  }

  private stop(): void {
    this.subs.forEach((u) => u());
    this.subs = [];
    this.watching = null;
    this.family.set(null);
    this.members.set([]);
    this.invites.set([]);
  }

  private watch(familyId: string): void {
    this.watching = familyId;
    const db = firestore();
    const lost = () => {
      // removido do plano (ou o plano acabou): limpa o atalho no perfil
      this.stop();
      if (this.leaving) return;
      this.notice.set('Já não estás no plano familiar. As listas partilhadas ficaram com a família.');
      const uid = this.auth.uid();
      if (uid) void this.store().setUserFamily(uid, null).catch(() => undefined);
    };
    this.subs.push(
      onSnapshot(
        doc(db, 'families', familyId),
        (s) => {
          if (!s.exists()) return lost();
          const d = s.data();
          this.family.set({ id: familyId, ownerUid: d['ownerUid'], name: d['name'], memberCount: d['memberCount'], maxMembers: d['maxMembers'] });
          if (d['ownerUid'] === this.auth.uid()) void this.refreshInvites();
        },
        (e) => ((e as { code?: string }).code === 'permission-denied' ? lost() : console.error('Cesto: família', e)),
      ),
      onSnapshot(
        collection(db, 'families', familyId, 'members'),
        (s) => {
          const ms = s.docs.map((m) => ({
            uid: m.id,
            displayName: m.data()['displayName'] ?? '',
            joinedAt: m.data()['joinedAt']?.toMillis?.() ?? Date.now(),
            inviteCode: m.data()['inviteCode'] ?? null,
          }));
          if (!s.metadata.fromCache && !ms.some((m) => m.uid === this.auth.uid())) return lost();
          this.members.set(ms.sort((a, b) => a.joinedAt - b.joinedAt));
        },
        () => undefined,
      ),
    );
  }

  async refreshInvites(): Promise<void> {
    const uid = this.auth.uid();
    const fid = this.familyId();
    if (!uid || !fid) return;
    const now = Date.now();
    const all = await this.store().listMyInvites(uid).catch(() => []);
    this.invites.set(all.filter((i) => i.familyId === fid && !i.revoked && i.expiresAt > now).sort((a, b) => b.expiresAt - a.expiresAt));
  }

  async create(name: string): Promise<FamilyDoc> {
    return createFamily(this.store(), this.me(), name, Date.now(), this.auth.profile()?.familyId ?? null);
  }

  async invite(): Promise<InviteDoc> {
    const f = this.family();
    if (!f) throw new Error('Sem plano');
    const inv = await createInvite(this.store(), this.me(), f, Date.now());
    await this.refreshInvites();
    return inv;
  }

  async revoke(code: string): Promise<void> {
    await this.store().revokeInvite(code);
    await this.refreshInvites();
  }

  preview(code: string): Promise<InviteDoc> {
    return previewInvite(this.store(), code, Date.now(), this.auth.profile()?.familyId ?? null);
  }

  async join(inv: InviteDoc, shareListIds: readonly string[]): Promise<void> {
    await joinFamily(this.store(), this.me(), inv, Date.now(), shareListIds);
  }

  async share(listIds: readonly string[], familyId?: string): Promise<number> {
    const fid = familyId ?? this.familyId() ?? this.auth.profile()?.familyId;
    if (!fid) return 0;
    return shareLists(this.store(), this.me(), fid, listIds);
  }

  async leave(opts: LeaveOptions): Promise<LeaveResult> {
    const fid = this.familyId() ?? this.auth.profile()?.familyId;
    if (!fid) return { copied: 0, dissolved: false, newOwnerUid: null };
    this.leaving = true;
    try {
      const r = await leaveFamily(this.store(), this.me(), fid, opts);
      this.stop();
      return r;
    } finally {
      this.leaving = false;
    }
  }

  async remove(uid: string): Promise<void> {
    const f = this.family();
    if (!f) return;
    await removeMember(this.store(), this.me(), f, uid);
  }

  /** "Ana" → "A"; dois nomes → "AM". */
  initials(uid: string | undefined): string {
    if (!uid) return '';
    const n = this.memberNames().get(uid) ?? '';
    const parts = n.trim().split(/\s+/).filter(Boolean);
    return parts.length === 0 ? '' : parts.length === 1 ? parts[0]!.slice(0, 1).toUpperCase() : (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
  }
}
