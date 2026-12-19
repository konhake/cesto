import { Injectable, computed, signal } from '@angular/core';
import type { ListItem, PinnedProduct } from '../../../shared/compare';
import type { Offer, Unit } from '../../../shared/offer';
import { parseQuantity } from '../../../shared/quantity';
import { uid } from './format';

export interface ShoppingList {
  id: string;
  name: string;
  items: ListItem[];
  updatedAt: string;
}

interface Store {
  lists: ShoppingList[];
  activeId: string;
}

const KEY = 'cesto.listas.v1';

function emptyList(name: string): ShoppingList {
  return { id: uid(), name, items: [], updatedAt: new Date().toISOString() };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Store;
      if (s.lists?.length) return s;
    }
  } catch {
    /* começa do zero */
  }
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

@Injectable({ providedIn: 'root' })
export class ListsService {
  private readonly store = signal<Store>(load());

  readonly lists = computed(() => this.store().lists);
  readonly active = computed(() => this.store().lists.find((l) => l.id === this.store().activeId) ?? this.store().lists[0]!);
  readonly items = computed(() => this.active().items);

  /**
   * Aplica uma alteração e grava-a logo. Se a gravação falhar (ex.: armazenamento cheio),
   * a alteração não é aplicada e o erro sobe, para quem chamou o poder mostrar.
   */
  private commit(fn: (s: Store) => Store): void {
    const next = fn(this.store());
    localStorage.setItem(KEY, JSON.stringify(next));
    this.store.set(next);
  }

  private patchActive(fn: (items: ListItem[]) => ListItem[]): void {
    this.commit((s) => ({
      ...s,
      lists: s.lists.map((l) => (l.id === this.active().id ? { ...l, items: fn(l.items), updatedAt: new Date().toISOString() } : l)),
    }));
  }

  setActive(id: string): void {
    this.commit((s) => ({ ...s, activeId: id }));
  }

  createList(name: string): void {
    const l = emptyList(name.trim() || 'Nova lista');
    this.commit((s) => ({ lists: [...s.lists, l], activeId: l.id }));
  }

  renameList(id: string, name: string): void {
    if (!name.trim()) return;
    this.commit((s) => ({ ...s, lists: s.lists.map((l) => (l.id === id ? { ...l, name: name.trim() } : l)) }));
  }

  deleteList(id: string): void {
    this.commit((s) => {
      const lists = s.lists.filter((l) => l.id !== id);
      if (lists.length === 0) lists.push(emptyList('Semana'));
      return { lists, activeId: lists.some((l) => l.id === s.activeId) ? s.activeId : lists[0]!.id };
    });
  }

  addItem(partial: Partial<ListItem> & { name: string }): ListItem {
    const item: ListItem = {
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
    this.patchActive((items) => [...items, item]);
    return item;
  }

  addOffer(o: Offer): ListItem {
    return this.addItem({ name: o.name, mode: 'especifico', compareBy: 'package', pinned: pinFrom(o) });
  }

  updateItem(id: string, patch: Partial<ListItem>): void {
    this.patchActive((items) => items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  }

  removeItem(id: string): void {
    this.patchActive((items) => items.filter((i) => i.id !== id));
  }

  restoreItem(item: ListItem, index: number): void {
    this.patchActive((items) => {
      const copy = [...items];
      copy.splice(Math.min(index, copy.length), 0, item);
      return copy;
    });
  }

  move(from: number, to: number): void {
    this.patchActive((items) => {
      const copy = [...items];
      const [x] = copy.splice(from, 1);
      if (x) copy.splice(to, 0, x);
      return copy;
    });
  }

  clearDone(): void {
    this.patchActive((items) => items.filter((i) => !i.done));
  }

  exportJson(): string {
    const l = this.active();
    return JSON.stringify({ formato: 'cesto-lista', versao: 1, nome: l.name, itens: l.items }, null, 2);
  }

  exportText(): string {
    const l = this.active();
    const lines = l.items.map((i) => {
      const q = i.qty > 1 ? `${i.qty} ` : '';
      const t = i.target ? ` ${String(i.target.value).replace('.', ',')} ${i.target.unit}` : '';
      return `${i.done ? '☑' : '☐'} ${q}${i.mode === 'especifico' && i.pinned ? i.pinned.name : i.name}${t}`;
    });
    return `${l.name}\n${lines.join('\n')}`;
  }

  /** Importa JSON do Cesto (nova lista) ou texto (uma linha por item, na lista atual). Devolve nº de itens. */
  importData(raw: string): { count: number; asNewList: boolean } {
    const text = raw.trim();
    if (text.startsWith('{')) {
      const data = JSON.parse(text) as { formato?: string; nome?: string; itens?: ListItem[] };
      if (data.formato !== 'cesto-lista' || !Array.isArray(data.itens)) throw new Error('formato');
      const l = emptyList(data.nome ?? 'Importada');
      l.items = data.itens.map((i) => ({ ...i, id: uid() }));
      this.commit((s) => ({ lists: [...s.lists, l], activeId: l.id }));
      return { count: l.items.length, asNewList: true };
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
}
