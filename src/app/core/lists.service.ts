import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import {
  collection,
  deleteDoc,
  doc,
  type DocumentData,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { authMessage } from '../../../shared/auth-errors';
import type { ListItem, PinnedProduct } from '../../../shared/compare';
import type { ItemDoc } from '../../../shared/family-ops';
import type { Offer, Unit } from '../../../shared/offer';
import { parseQuantity } from '../../../shared/quantity';
import { AuthService } from './auth.service';
import { FamilyService } from './family.service';
import { firestore } from './firebase';
import { itemData } from './firestore-store';
import { uid } from './format';

/** Lista como a app a vê (no dispositivo ou na conta). */
export interface ListSummary {
  id: string;
  name: string;
  /** uid (pessoal), familyId (família) ou 'local' (só neste dispositivo). */
  spaceId: string;
  shared: boolean;
  createdBy: string | null;
  archived: boolean;
  order: number;
}

/** Formato antigo, guardado no dispositivo (localStorage). */
export interface ShoppingList {
  id: string;
  name: string;
  items: ListItem[];
  updatedAt: string;
}

interface LocalStore {
  lists: ShoppingList[];
  activeId: string;
}

export const LOCAL_KEY = 'cesto.listas.v1';
/** Quanto esperar pela confirmação do servidor antes de considerar a escrita "na fila" (offline). */
const ACK_WAIT_MS = 1500;

function emptyList(name: string): ShoppingList {
  return { id: uid(), name, items: [], updatedAt: new Date().toISOString() };
}

/** Listas guardadas no dispositivo (versão sem conta). */
export function readLocalLists(): LocalStore | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      const s = JSON.parse(raw) as LocalStore;
      if (s.lists?.length) return s;
    }
  } catch {
    /* ignora */
  }
  return null;
}

function loadLocal(): LocalStore {
  const s = readLocalLists();
  if (s) return s;
  const first = emptyList('Semana');
  return { lists: [first], activeId: first.id };
}

export function pinFrom(o: Offer): PinnedProduct {
  return {
    offerId: o.id,
    storeId: o.storeId,
    name: o.name,
    brand: o.brand,
    isStoreBrand: o.isStoreBrand,
    category: o.category,
    quantityValue: o.quantityValue,
    unit: o.unit,
    ean: o.ean,
  };
}

/**
 * Interpreta uma linha de texto: "2 leite", "leite x2", "batata 3 kg", "- arroz".
 */
export function parseLine(line: string): Pick<ListItem, 'name' | 'qty' | 'target'> | null {
  let s = line.replace(/^[\s\-*•☐☑✓x]+\s/i, '').trim();
  if (!s) return null;
  let qty = 1;
  let m = /^(\d+)\s*[x×]?\s+(.+)$/i.exec(s);
  if (m && !/^(kg|g|gr|l|lt|ml|cl)\b/i.test(m[2]!)) {
    qty = +m[1]!;
    s = m[2]!;
  } else if ((m = /^(.+?)\s*[x×]\s*(\d+)$/i.exec(s))) {
    s = m[1]!;
    qty = +m[2]!;
  }
  let target: { value: number; unit: Unit } | null = null;
  const t = /\s(\d+(?:[.,]\d+)?\s*(kg|g|gr|l|lt|ml|cl))$/i.exec(' ' + s);
  if (t) {
    const q = parseQuantity(t[1]);
    if (q) {
      target = q;
      s = s.slice(0, s.length - t[1]!.length).trim();
    }
  }
  return { name: s, qty: Math.max(1, Math.min(99, qty)), target };
}

function newItem(partial: Partial<ListItem> & { name: string }): ListItem {
  return {
    id: uid(),
    qty: 1,
    mode: 'geral',
    compareBy: 'unit',
    target: null,
    filters: {},
    pinned: null,
    acceptedEquivalents: [],
    ignoredEquivalents: [],
    done: false,
    ...partial,
  };
}

function toItem(id: string, d: DocumentData): ListItem {
  return {
    id,
    name: d['name'] ?? '',
    qty: d['qty'] ?? 1,
    mode: d['mode'] ?? 'geral',
    compareBy: d['compareBy'] ?? 'unit',
    target: d['target'] ?? null,
    filters: d['filters'] ?? {},
    pinned: d['pinned'] ?? null,
    acceptedEquivalents: d['acceptedEquivalents'] ?? [],
    ignoredEquivalents: d['ignoredEquivalents'] ?? [],
    done: !!d['done'],
    addedBy: d['addedBy'],
    updatedBy: d['updatedBy'],
    order: d['order'] ?? 0,
  };
}

/** Evento de outra pessoa da família ("Ana marcou Leite"). */
export interface ListEvent {
  text: string;
  at: number;
}

/**
 * Listas de compras. Com conta: Firestore em tempo real (espaço pessoal + família), com
 * cache offline. Sem Firebase configurado: no dispositivo, como antes.
 *
 * As escritas aplicam-se logo no ecrã (o Firestore guarda primeiro localmente). Os métodos
 * devolvem uma promessa que só rejeita se a escrita for recusada (ex.: regras); sem rede,
 * resolvem ao fim de pouco tempo e a escrita segue quando houver ligação.
 */
@Injectable({ providedIn: 'root' })
export class ListsService {
  private readonly auth = inject(AuthService);
  private readonly familySvc = inject(FamilyService);

  /** 'local' = sem contas; 'cloud' = com sessão; 'off' = contas ativas mas sem sessão. */
  readonly mode = computed<'local' | 'cloud' | 'off'>(() => (!this.auth.enabled ? 'local' : this.auth.signedIn() ? 'cloud' : 'off'));

  // ---- modo local ----
  private readonly local = signal<LocalStore>(this.auth.enabled ? { lists: [], activeId: '' } : loadLocal());

  // ---- modo conta ----
  private readonly cloudLists = signal<Map<string, ListSummary[]>>(new Map());
  private readonly cloudItems = signal<ListItem[]>([]);
  private readonly cloudActive = signal<string>('');
  /** As listas já chegaram do Firestore (ou da cache) pelo menos uma vez. */
  readonly loaded = signal(!this.auth.enabled);
  /** Última mensagem de erro de gravação (mostrada pela app como toast). */
  readonly error = signal<{ text: string; at: number } | null>(null);
  readonly event = signal<ListEvent | null>(null);

  private listSubs: Unsubscribe[] = [];
  private itemsSub: Unsubscribe | null = null;
  private itemsKey = '';

  readonly lists = computed<ListSummary[]>(() => {
    if (this.mode() === 'local') {
      return this.local().lists.map((l, i) => ({ id: l.id, name: l.name, spaceId: 'local', shared: false, createdBy: null, archived: false, order: i }));
    }
    const fid = this.familySvc.familyId();
    const all = [...this.cloudLists().entries()]
      .filter(([space]) => space === this.auth.uid() || space === fid)
      .flatMap(([, ls]) => ls);
    // família primeiro, depois as pessoais; dentro de cada, pela ordem
    return all.sort((a, b) => Number(b.shared) - Number(a.shared) || a.order - b.order || a.name.localeCompare(b.name));
  });

  readonly visibleLists = computed(() => this.lists().filter((l) => !l.archived));
  readonly archivedLists = computed(() => this.lists().filter((l) => l.archived));

  readonly active = computed<ListSummary>(() => {
    const ls = this.visibleLists();
    const id = this.mode() === 'local' ? this.local().activeId : this.cloudActive();
    return ls.find((l) => this.key(l) === id || l.id === id) ?? ls[0] ?? { id: '', name: 'Lista', spaceId: '', shared: false, createdBy: null, archived: false, order: 0 };
  });

  readonly items = computed<ListItem[]>(() => {
    if (this.mode() === 'local') return this.local().lists.find((l) => l.id === this.active().id)?.items ?? [];
    return this.cloudItems();
  });

  constructor() {
    // subscreve as listas dos espaços (pessoal + família) quando a sessão ou a família mudam
    effect(() => {
      const uidNow = this.auth.uid();
      const fid = this.familySvc.familyId();
      untracked(() => this.watchSpaces(uidNow, fid));
    });
    // subscreve os itens da lista ativa
    effect(() => {
      const a = this.active();
      const m = this.mode();
      untracked(() => this.watchItems(m === 'cloud' && a.id ? a : null));
    });
  }

  private key(l: Pick<ListSummary, 'spaceId' | 'id'>): string {
    return `${l.spaceId}/${l.id}`;
  }

  private activeKeyStorage(): string {
    return `cesto.lista-ativa.${this.auth.uid()}`;
  }

  // ---------- subscrições ----------

  private watchSpaces(uidNow: string | null, fid: string | null): void {
    this.listSubs.forEach((u) => u());
    this.listSubs = [];
    this.cloudLists.set(new Map());
    if (!uidNow) {
      this.loaded.set(!this.auth.enabled);
      return;
    }
    this.loaded.set(false);
    this.cloudActive.set(localStorage.getItem(this.activeKeyStorage()) ?? '');
    const db = firestore();
    for (const space of fid ? [uidNow, fid] : [uidNow]) {
      this.listSubs.push(
        onSnapshot(
          collection(db, 'spaces', space, 'lists'),
          (s) => {
            const ls = s.docs.map((d) => ({
              id: d.id,
              name: d.data()['name'] ?? 'Lista',
              spaceId: space,
              shared: space !== uidNow,
              createdBy: d.data()['createdBy'] ?? null,
              archived: !!d.data()['archived'],
              order: d.data()['order'] ?? 0,
            }));
            this.cloudLists.update((m) => new Map(m).set(space, ls));
            if (space === uidNow) {
              this.loaded.set(true);
              // primeira vez sem listas: cria "Semana" (id fixo: nunca duplica, mesmo offline)
              if (ls.length === 0 && !fid && !s.metadata.fromCache) void this.ensureFirstList(uidNow);
            }
          },
          (e) => console.error('Cesto: listas', e),
        ),
      );
    }
  }

  private async ensureFirstList(uidNow: string): Promise<void> {
    await setDoc(doc(firestore(), 'spaces', uidNow, 'lists', 'semana'), {
      name: 'Semana',
      createdBy: uidNow,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      archived: false,
      order: 0,
    }).catch((e) => console.error('Cesto: criar primeira lista', e));
  }

  private watchItems(list: ListSummary | null): void {
    const k = list ? this.key(list) : '';
    if (k === this.itemsKey) return;
    this.itemsSub?.();
    this.itemsSub = null;
    this.itemsKey = k;
    this.cloudItems.set([]);
    if (!list) return;
    const me = this.auth.uid();
    let first = true;
    this.itemsSub = onSnapshot(
      collection(firestore(), 'spaces', list.spaceId, 'lists', list.id, 'items'),
      (s) => {
        this.cloudItems.set(s.docs.map((d) => toItem(d.id, d.data())).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
        if (first) {
          first = false;
          return;
        }
        // avisos discretos do que outra pessoa fez ("Ana marcou Leite")
        for (const c of s.docChanges()) {
          if (c.doc.metadata.hasPendingWrites) continue;
          const d = c.doc.data();
          const who = d['updatedBy'] ?? d['addedBy'];
          if (!who || who === me) continue;
          const name = this.familySvc.memberNames().get(who) ?? 'Alguém';
          if (c.type === 'added') this.event.set({ text: `${name} adicionou ${d['name']}`, at: Date.now() });
          else if (c.type === 'modified' && d['done']) this.event.set({ text: `${name} marcou ${d['name']}`, at: Date.now() });
        }
      },
      (e) => console.error('Cesto: itens', e),
    );
  }

  // ---------- escrita ----------

  /** Espera pouco pela confirmação; se for recusada, mostra o erro e rejeita. */
  private write(p: Promise<unknown>, what: string): Promise<void> {
    const failed = (e: unknown) => {
      console.error(`Cesto: não foi possível ${what}`, e);
      this.error.set({ text: `Não foi possível ${what}. ${authMessage(e)}`, at: Date.now() });
    };
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        settled = true;
        resolve();
      }, ACK_WAIT_MS);
      p.then(
        () => {
          if (!settled) {
            clearTimeout(timer);
            resolve();
          }
        },
        (e) => {
          failed(e);
          if (!settled) {
            clearTimeout(timer);
            reject(e);
          }
        },
      );
    });
  }

  private itemRef(id: string) {
    const a = this.active();
    return doc(firestore(), 'spaces', a.spaceId, 'lists', a.id, 'items', id);
  }

  private commitLocal(fn: (s: LocalStore) => LocalStore): void {
    const next = fn(this.local());
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    this.local.set(next);
  }

  private patchLocalActive(fn: (items: ListItem[]) => ListItem[]): void {
    this.commitLocal((s) => ({
      ...s,
      lists: s.lists.map((l) => (l.id === this.active().id ? { ...l, items: fn(l.items), updatedAt: new Date().toISOString() } : l)),
    }));
  }

  private requireCloud(): string {
    const u = this.auth.uid();
    if (this.mode() !== 'cloud' || !u || !this.active().id) throw new Error('Sem lista ativa');
    return u;
  }

  setActive(key: string): void {
    if (this.mode() === 'local') {
      this.commitLocal((s) => ({ ...s, activeId: key }));
      return;
    }
    this.cloudActive.set(key);
    localStorage.setItem(this.activeKeyStorage(), key);
  }

  keyOf(l: ListSummary): string {
    return this.mode() === 'local' ? l.id : this.key(l);
  }

  async createList(name: string): Promise<void> {
    const n = name.trim().slice(0, 60) || 'Nova lista';
    if (this.mode() === 'local') {
      const l = emptyList(n);
      this.commitLocal((s) => ({ lists: [...s.lists, l], activeId: l.id }));
      return;
    }
    const u = this.auth.uid()!;
    // numa família, as listas novas são partilhadas
    const space = this.familySvc.familyId() ?? u;
    const ref = doc(collection(firestore(), 'spaces', space, 'lists'));
    const order = Math.max(-1, ...this.lists().filter((l) => l.spaceId === space).map((l) => l.order)) + 1;
    const p = setDoc(ref, { name: n, createdBy: u, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), archived: false, order });
    this.setActive(`${space}/${ref.id}`);
    await this.write(p, 'criar a lista');
  }

  async renameList(l: ListSummary, name: string): Promise<void> {
    const n = name.trim().slice(0, 60);
    if (!n) return;
    if (this.mode() === 'local') {
      this.commitLocal((s) => ({ ...s, lists: s.lists.map((x) => (x.id === l.id ? { ...x, name: n } : x)) }));
      return;
    }
    await this.write(updateDoc(doc(firestore(), 'spaces', l.spaceId, 'lists', l.id), { name: n, updatedAt: serverTimestamp() }), 'mudar o nome');
  }

  async setArchived(l: ListSummary, archived: boolean): Promise<void> {
    if (this.mode() === 'local') return;
    await this.write(updateDoc(doc(firestore(), 'spaces', l.spaceId, 'lists', l.id), { archived, updatedAt: serverTimestamp() }), archived ? 'arquivar' : 'desarquivar');
  }

  /** Apaga a lista; devolve uma função para desfazer. */
  async deleteList(l: ListSummary): Promise<() => Promise<void>> {
    if (this.mode() === 'local') {
      const before = this.local();
      this.commitLocal((s) => {
        const lists = s.lists.filter((x) => x.id !== l.id);
        if (lists.length === 0) lists.push(emptyList('Semana'));
        return { lists, activeId: lists.some((x) => x.id === s.activeId) ? s.activeId : lists[0]!.id };
      });
      return async () => this.commitLocal(() => before);
    }
    const store = this.familySvc.store();
    const items = await store.getItems(l.spaceId, l.id);
    const listDoc = { id: l.id, name: l.name, createdBy: l.createdBy ?? this.auth.uid()!, archived: l.archived, order: l.order };
    await this.write(store.deleteList(l.spaceId, l.id), 'apagar a lista');
    return async () => this.write(store.putList(l.spaceId, listDoc, items), 'repor a lista');
  }

  addItem(partial: Partial<ListItem> & { name: string }): ListItem {
    const order = Math.max(-1, ...this.items().map((i) => i.order ?? 0)) + 1;
    const item = newItem({ ...partial, order });
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => [...items, item]);
      return item;
    }
    const u = this.requireCloud();
    const ref = doc(collection(firestore(), 'spaces', this.active().spaceId, 'lists', this.active().id, 'items'));
    item.id = ref.id;
    item.addedBy = u;
    void this.write(setDoc(ref, itemData({ ...item, order, addedBy: u } as ItemDoc, u)), `adicionar “${item.name}”`).catch(() => undefined);
    return item;
  }

  addOffer(o: Offer): ListItem {
    return this.addItem({ name: o.name, mode: 'especifico', compareBy: 'package', pinned: pinFrom(o) });
  }

  /** Grava só os campos mudados (duas pessoas a editar campos diferentes não se apagam). */
  async updateItem(id: string, patch: Partial<ListItem>): Promise<void> {
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      return;
    }
    const u = this.requireCloud();
    const { id: _id, addedBy: _a, updatedBy: _u, ...fields } = patch;
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) clean[k] = v;
    await this.write(updateDoc(this.itemRef(id), { ...clean, updatedAt: serverTimestamp(), updatedBy: u }), 'guardar');
  }

  async removeItem(id: string): Promise<void> {
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => items.filter((i) => i.id !== id));
      return;
    }
    this.requireCloud();
    await this.write(deleteDoc(this.itemRef(id)), 'apagar');
  }

  async restoreItem(item: ListItem, index: number): Promise<void> {
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => {
        const copy = [...items];
        copy.splice(Math.min(index, copy.length), 0, item);
        return copy;
      });
      return;
    }
    const u = this.requireCloud();
    await this.write(setDoc(this.itemRef(item.id), itemData({ ...item, order: item.order ?? 0, addedBy: item.addedBy ?? u } as ItemDoc, u)), 'repor');
  }

  async move(from: number, to: number): Promise<void> {
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => {
        const copy = [...items];
        const [x] = copy.splice(from, 1);
        if (x) copy.splice(to, 0, x);
        return copy;
      });
      return;
    }
    this.requireCloud();
    const copy = [...this.items()];
    const [x] = copy.splice(from, 1);
    if (!x) return;
    copy.splice(to, 0, x);
    this.cloudItems.set(copy.map((i, n) => ({ ...i, order: n })));
    const b = writeBatch(firestore());
    copy.forEach((i, n) => {
      if (i.order !== n) b.update(this.itemRef(i.id), { order: n });
    });
    await this.write(b.commit(), 'mudar a ordem');
  }

  async clearDone(): Promise<void> {
    if (this.mode() === 'local') {
      this.patchLocalActive((items) => items.filter((i) => !i.done));
      return;
    }
    this.requireCloud();
    const b = writeBatch(firestore());
    for (const i of this.items().filter((x) => x.done)) b.delete(this.itemRef(i.id));
    await this.write(b.commit(), 'limpar os comprados');
  }

  // ---------- exportar / importar ----------

  exportJson(): string {
    return JSON.stringify({ formato: 'cesto-lista', versao: 1, nome: this.active().name, itens: this.items() }, null, 2);
  }

  exportText(): string {
    const lines = this.items().map((i) => {
      const q = i.qty > 1 ? `${i.qty} ` : '';
      const t = i.target ? ` ${String(i.target.value).replace('.', ',')} ${i.target.unit}` : '';
      return `${i.done ? '☑' : '☐'} ${q}${i.mode === 'especifico' && i.pinned ? i.pinned.name : i.name}${t}`;
    });
    return `${this.active().name}\n${lines.join('\n')}`;
  }

  /** Importa JSON do Cesto (nova lista) ou texto (uma linha por item, na lista atual). */
  async importData(raw: string): Promise<{ count: number; asNewList: boolean }> {
    const text = raw.trim();
    if (text.startsWith('{')) {
      const data = JSON.parse(text) as { formato?: string; nome?: string; itens?: ListItem[] };
      if (data.formato !== 'cesto-lista' || !Array.isArray(data.itens)) throw new Error('formato');
      if (this.mode() === 'local') {
        const l = emptyList(data.nome ?? 'Importada');
        l.items = data.itens.map((i) => ({ ...i, id: uid() }));
        this.commitLocal((s) => ({ lists: [...s.lists, l], activeId: l.id }));
        return { count: l.items.length, asNewList: true };
      }
      const u = this.auth.uid()!;
      const space = this.familySvc.familyId() ?? u;
      const id = doc(collection(firestore(), 'spaces', space, 'lists')).id;
      const items = data.itens.map((i, n) => ({ ...newItem(i), id: uid(), order: n, addedBy: u }) as ItemDoc);
      await this.write(this.familySvc.store().putList(space, { id, name: data.nome ?? 'Importada', createdBy: u, archived: false, order: this.lists().length }, items), 'importar');
      this.setActive(`${space}/${id}`);
      return { count: items.length, asNewList: true };
    }
    const lines = text.split(/\r?\n/);
    // a 1.ª linha pode ser o nome da lista exportada (sem caixa ☐)
    const items = lines
      .filter((ln, i) => !(i === 0 && lines.length > 1 && !/^[☐☑\-*•\d]/.test(ln.trim()) && lines.slice(1).every((x) => /^[☐☑]/.test(x.trim()) || !x.trim())))
      .map(parseLine)
      .filter((x): x is NonNullable<typeof x> => !!x);
    for (const it of items) this.addItem(it);
    return { count: items.length, asNewList: false };
  }

  /** Copia as listas do dispositivo para a conta (espaço pessoal). Não apaga nada do dispositivo. */
  async importLocalToAccount(): Promise<number> {
    const local = readLocalLists();
    const u = this.auth.uid();
    if (!local || !u) return 0;
    const store = this.familySvc.store();
    let n = 0;
    for (const [i, l] of local.lists.entries()) {
      if (l.items.length === 0) continue;
      const items = l.items.map((it, k) => ({ ...newItem(it), id: it.id || uid(), order: k, addedBy: u }) as ItemDoc);
      await store.putList(u, { id: `local-${l.id}`, name: l.name, createdBy: u, archived: false, order: 100 + i }, items);
      n++;
    }
    return n;
  }
}
