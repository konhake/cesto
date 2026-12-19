import { type AssignedLine, bestSplit, type Choice, type ItemQuote, type ListItem, type PinnedProduct, type Plan, singleStoreTotals, type StorePlan } from './compare';
import type { Offer, Unit } from './offer';
import type { ProductGroup } from './product-grouping';
import { round } from './promo';
import { toBase } from './quantity';

/**
 * O Cesto: cada item numa loja. Fica na loja que a pessoa escolheu (se lá houver);
 * senão vai para a mais barata. Itens sem preço não entram (ficam em `missing`).
 */
export interface Basket extends Plan {
  /** Itens cuja loja escolhida já não tem o produto (foram para a mais barata). */
  moved: string[];
}

/** Loja preferida do item: a escolhida, ou a do produto escolhido. */
export function preferredStore(item: ListItem): string | null {
  return item.filters?.store ?? (item.mode === 'especifico' ? (item.pinned?.storeId ?? null) : null);
}

function cheapest(q: ItemQuote): Choice | null {
  let best: Choice | null = null;
  for (const c of q.best.values()) if (!best || c.cost.total < best.cost.total - 1e-9) best = c;
  return best;
}

export function basketPlan(quotes: readonly ItemQuote[]): Basket {
  const per = new Map<string, StorePlan>();
  const missing: ListItem[] = [];
  const moved: string[] = [];
  let total = 0;
  for (const q of quotes) {
    const pref = preferredStore(q.item);
    let choice = pref ? (q.best.get(pref) ?? null) : null;
    if (!choice) {
      choice = cheapest(q);
      if (pref && choice) moved.push(q.item.id);
    }
    if (!choice) {
      missing.push(q.item);
      continue;
    }
    const sid = choice.offer.storeId;
    const sp = per.get(sid) ?? { storeId: sid, lines: [], subtotal: 0 };
    sp.lines.push({ item: q.item, choice });
    sp.subtotal = round(sp.subtotal + choice.cost.total);
    per.set(sid, sp);
    total += choice.cost.total;
  }
  const stores = [...per.values()].sort((a, b) => b.lines.length - a.lines.length || b.subtotal - a.subtotal);
  return { stores, total: round(total), covered: quotes.length - missing.length, missing, storeCount: stores.length, moved };
}

export interface BasketSummary {
  total: number;
  storeCount: number;
  /** Quanto se poupa face à loja única mais cara que tem tudo (null se nenhuma tem tudo). */
  savingsVsWorst: number | null;
  worstStore: string | null;
}

export function basketSummary(basket: Plan, quotes: readonly ItemQuote[], storeIds: readonly string[]): BasketSummary {
  const priced = quotes.filter((q) => q.best.size > 0);
  const complete = singleStoreTotals(priced, storeIds).filter((t) => t.coversAll);
  const worst = complete.sort((a, b) => b.plan.total - a.plan.total)[0] ?? null;
  const saving = worst ? round(worst.plan.total - basket.total) : null;
  return {
    total: basket.total,
    storeCount: basket.storeCount,
    savingsVsWorst: saving != null && saving > 0.009 && basket.covered === priced.length ? saving : null,
    worstStore: worst?.storeId ?? null,
  };
}

/** Uma opção de "Ver alternativas": só numa loja, ou repartir por várias. */
export interface BasketOption {
  id: string;
  kind: 'uma' | 'repartir';
  stores: string[];
  plan: Plan;
  /** Face à melhor loja única (já descontado o custo de ir a mais lojas, em "repartir"). */
  netSavings: number;
}

/**
 * Três opções lado a lado: as duas lojas únicas mais baratas e a melhor forma de repartir
 * (2 ou 3 lojas), considerando `extraStoreCost` por cada loja a mais.
 */
export function basketOptions(quotes: readonly ItemQuote[], storeIds: readonly string[], extraStoreCost: number): BasketOption[] {
  const priced = quotes.filter((q) => q.best.size > 0);
  if (!priced.length) return [];
  const singles = singleStoreTotals(priced, storeIds).slice(0, 2);
  const out: BasketOption[] = singles.map((t) => ({ id: `uma:${t.storeId}`, kind: 'uma', stores: [t.storeId], plan: t.plan, netSavings: 0 }));
  const split = bestSplit(priced, storeIds, 3, extraStoreCost);
  const multi = split.options.filter((o) => o.plan.storeCount >= 2);
  // a recomendada, se repartir compensar; senão a de 2 lojas (para se ver que não compensa)
  const pick = split.recommended > 0 ? split.options[split.recommended]! : multi[0];
  if (pick) {
    out.push({ id: 'repartir', kind: 'repartir', stores: pick.plan.stores.map((s) => s.storeId), plan: pick.plan, netSavings: pick.netSavings });
  }
  return out;
}

/** Item → loja, para "mover" os itens ao escolher uma opção. */
export function storeAssignments(plan: Plan): Map<string, string> {
  const m = new Map<string, string>();
  for (const sp of plan.stores) for (const l of sp.lines as AssignedLine[]) m.set(l.item.id, sp.storeId);
  return m;
}

/** Produto escolhido a partir de uma oferta (para "Escolher produto" e "Ver outras opções"). */
export function pinOffer(o: Offer): PinnedProduct {
  return { offerId: o.id, storeId: o.storeId, name: o.name, brand: o.brand, isStoreBrand: o.isStoreBrand, category: o.category, quantityValue: o.quantityValue, unit: o.unit, ean: o.ean };
}

/**
 * "+ Adicionar ao cesto" num cartão das Ofertas.
 * - Grupo comparado: "qualquer um deste tipo", na loja escolhida (pode mudar de loja em "Ver alternativas").
 * - Oferta simples ou variante concreta: esse produto (com a loja dele).
 */
export function itemFromOffers(g: ProductGroup, storeId: string, qty: number, variant?: Offer): Partial<ListItem> & { name: string } {
  const n = Math.max(1, Math.min(99, Math.round(qty)));
  const single = g.key.startsWith('o:');
  if (variant || single) {
    const o = variant ?? g.variants[0]!.offer;
    return { name: o.name, qty: n, mode: 'especifico', compareBy: 'package', pinned: pinOffer(o), filters: { store: o.storeId } };
  }
  const filters = { group: g.key, store: storeId, category: g.category };
  // Em kg/l guarda a quantidade pretendida (ex.: 2 × 1 L = 2 L): cada loja é comparada pelo custo
  // dessa quantidade, e não por "2 embalagens" (que no Lidl podiam ser 2 packs de 8 L).
  const o = (g.stores.find((s) => s.storeId === storeId) ?? g.stores[0]!).best.offer;
  if (o.quantityValue != null && o.unit && o.unit !== 'un') {
    const b = toBase({ value: o.quantityValue, unit: o.unit });
    return { name: g.label, qty: 1, target: { value: round(b.amount * n), unit: b.base as Unit }, mode: 'geral', compareBy: 'unit', filters };
  }
  return { name: g.label, qty: n, mode: 'geral', compareBy: 'unit', filters };
}

/** O item da lista corresponde a este cartão? (para mostrar "No cesto ✓") */
export function itemMatchesGroup(item: ListItem, g: ProductGroup): boolean {
  if (item.filters?.group && item.filters.group === g.key) return true;
  const pinned = item.pinned?.offerId;
  return !!pinned && g.variants.some((v) => v.offer.id === pinned);
}

/** A melhor opção: mais itens cobertos; depois o menor total, a contar o custo de cada loja a mais. */
export function bestOptionId(options: readonly BasketOption[], extraStoreCost: number): string | null {
  const cost = (o: BasketOption) => o.plan.total + extraStoreCost * Math.max(0, o.stores.length - 1);
  const sorted = [...options].sort((a, b) => b.plan.covered - a.plan.covered || cost(a) - cost(b) || a.stores.length - b.stores.length);
  return sorted[0]?.id ?? null;
}
