import type { CategoryId, Offer, Unit } from './offer';
import { costForQuantity, type PriceOptions, type QuantityCost, round, eur } from './promo';
import { toBase } from './quantity';
import { groupKey } from './product-grouping';
import { queryVariants } from './search';
import { matchesWords, normalize, queryWords, similarity, textWords } from './text';

// ---------- Lista de compras ----------

export type ItemMode = 'geral' | 'especifico';

export interface PinnedProduct {
  offerId: string;
  storeId: string;
  name: string;
  brand: string | null;
  isStoreBrand: boolean;
  category: CategoryId;
  quantityValue: number | null;
  unit: Unit | null;
  ean: string | null;
}

export interface ItemFilters {
  storeBrandOnly?: boolean;
  category?: CategoryId | null;
  /** Tamanho mínimo/máximo da embalagem, na unidade base (kg, l ou un). */
  minSize?: number | null;
  maxSize?: number | null;
  /** Grupo de comparação das Ofertas ("Leite meio-gordo"): compara só produtos desse tipo. */
  group?: string | null;
  /** Loja onde a pessoa quer comprar (escolhida nas Ofertas ou em "Ver alternativas"). */
  store?: string | null;
}

export interface ListItem {
  id: string;
  name: string;
  /** Nº de embalagens/unidades. */
  qty: number;
  /** Peso/volume total pretendido (opcional). Se existir, substitui `qty` no cálculo. */
  target?: { value: number; unit: Unit } | null;
  mode: ItemMode;
  /** 'unit' = mais barato por kg/l/un; 'package' = mais barato por embalagem. */
  compareBy: 'unit' | 'package';
  filters?: ItemFilters;
  pinned?: PinnedProduct | null;
  acceptedEquivalents?: string[];
  ignoredEquivalents?: string[];
  done?: boolean;
  /** Listas na conta: quem adicionou / mudou por último (uid) e a posição. */
  addedBy?: string;
  updatedBy?: string;
  order?: number;
}

// ---------- Escolhas ----------

export type ChoiceKind = 'geral' | 'exato' | 'equivalente';

export interface Choice {
  offer: Offer;
  kind: ChoiceKind;
  cost: QuantityCost;
  /** Preço efetivo por kg/l/un depois da promoção (para ordenar). */
  effectiveUnitPrice: number | null;
  reason: string;
}

export interface ItemQuote {
  item: ListItem;
  /** Melhor escolha por loja (só lojas com resultado). */
  best: Map<string, Choice>;
  /** Todas as alternativas por loja, ordenadas da melhor para a pior. */
  alternatives: Map<string, Choice[]>;
  /** Equivalentes por aceitar (itens específicos). */
  proposals: Choice[];
}

export interface CompareContext {
  offers: readonly Offer[];
  storeIds: readonly string[];
  price: PriceOptions;
  /** Fator para o filtro de tamanho razoável em itens gerais (por defeito 4× a mediana). */
  sizeSanityFactor?: number;
}

const SIZE_TOLERANCE = 0.3;

function baseOf(o: { quantityValue: number | null; unit: Unit | null }) {
  if (o.quantityValue == null || o.unit == null) return null;
  return toBase({ value: o.quantityValue, unit: o.unit });
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Quantas embalagens comprar desta oferta para satisfazer o item. */
export function packsNeeded(item: ListItem, o: Offer): number {
  if (item.target) {
    const want = toBase(item.target);
    const have = baseOf(o);
    if (have && have.base === want.base && have.amount > 0) {
      return Math.max(1, Math.ceil(want.amount / have.amount - 1e-9));
    }
  }
  return Math.max(1, Math.round(item.qty));
}

function makeChoice(item: ListItem, o: Offer, kind: ChoiceKind, ctx: CompareContext): Choice | null {
  const packs = packsNeeded(item, o);
  const cost = costForQuantity(o, packs, ctx.price);
  if (!cost) return null;
  const b = baseOf(o);
  const eff = b && b.amount > 0 ? round(cost.total / (b.amount * cost.units)) : null;
  return { offer: o, kind, cost, effectiveUnitPrice: eff, reason: '' };
}

const wordsCache = new WeakMap<Offer, string[]>();
/** Palavras normalizadas (nome + marca) de uma oferta, em cache. */
export function offerWords(o: Offer): string[] {
  let w = wordsCache.get(o);
  if (!w) {
    w = textWords(`${o.name} ${o.brand ?? ''}`);
    wordsCache.set(o, w);
  }
  return w;
}

const headCache = new WeakMap<Offer, string[]>();
/**
 * Palavras "principais": o nome até "para"/"p/" (+ marca). "Farinha p/pizzas" tem
 * como principal "farinha", por isso não deve aparecer quando se procura "pizza".
 */
export function offerHeadWords(o: Offer): string[] {
  let w = headCache.get(o);
  if (!w) {
    const head = o.name.split(/\s(?:para|p\/|p\.)\s?/i)[0] ?? o.name;
    w = textWords(`${head} ${o.brand ?? ''}`);
    headCache.set(o, w);
  }
  return w;
}

/**
 * O nome começa por uma das palavras procuradas ("Leite UHT…" para "leite"),
 * ao contrário de "Chocolate de Leite…", em que leite é só um ingrediente.
 */
export function startsWithQuery(q: readonly string[], o: Offer): boolean {
  const first = textWords(o.name)[0];
  return first != null && q.some((qt) => first.startsWith(qt));
}

/** Ofertas que correspondem a um item geral (antes do filtro de tamanho). */
export function matchGeneral(item: ListItem, offers: readonly Offer[]): Offer[] {
  const f = item.filters ?? {};
  // a pesquisa e as variantes por sinónimos ("pão de forma" ↔ "pão sandwich")
  const variants = queryVariants(item.name);
  return offers.filter((o) => {
    const words = offerWords(o);
    const head = offerHeadWords(o);
    const ok = variants.some((q) => matchesWords(q, words) && q.some((qt) => head.some((w) => w.startsWith(qt))));
    if (!ok) return false;
    if (f.storeBrandOnly && !o.isStoreBrand) return false;
    if (f.category && o.category !== f.category) return false;
    const b = baseOf(o);
    if (f.minSize != null && (!b || b.amount < f.minSize)) return false;
    if (f.maxSize != null && (!b || b.amount > f.maxSize)) return false;
    return true;
  });
}

/**
 * Filtro de tamanho razoável: mantém a dimensão mais comum (kg, l ou un) e
 * exclui embalagens muito maiores do que o normal (ex.: pack de 10 kg).
 */
export function sizeSanity(item: ListItem, offers: Offer[], factor = 4): Offer[] {
  if (offers.length < 3 && !item.target) return offers;
  const bases = offers.map(baseOf);
  // A dimensão e o tamanho típicos vêm das ofertas cujo nome começa pela palavra
  // procurada (se houver pelo menos 3): "leite" → litros, não o chocolate de leite.
  const q = queryWords(item.name);
  const leadIdx = offers.map((o, i) => (startsWithQuery(q, o) ? i : -1)).filter((i) => i >= 0);
  const refBases = leadIdx.length >= 3 ? leadIdx.map((i) => bases[i]) : bases;
  const count: Record<string, number> = {};
  for (const b of refBases) if (b) count[b.base] = (count[b.base] ?? 0) + 1;
  const want = item.target ? toBase(item.target).base : null;
  const dim = want ?? Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  if (!dim) return offers;
  const sizes = refBases.filter((b) => b && b.base === dim).map((b) => b!.amount);
  if (sizes.length === 0) return offers;
  const ref = item.target ? toBase(item.target).amount : median(sizes);
  const max = item.filters?.maxSize ?? ref * factor;
  return offers.filter((o, i) => {
    const b = bases[i];
    if (!b) return item.compareBy === 'package'; // sem quantidade só entra a comparar por embalagem
    if (b.base !== dim) return false;
    return b.amount <= max + 1e-9;
  });
}

function rankChoices(item: ListItem, choices: Choice[]): Choice[] {
  const byUnit = item.compareBy === 'unit' && !item.target;
  return choices.sort((a, b) => {
    if (byUnit) {
      const ua = a.effectiveUnitPrice ?? Infinity;
      const ub = b.effectiveUnitPrice ?? Infinity;
      if (ua !== ub) return ua - ub;
    }
    return a.cost.total - b.cost.total;
  });
}

function reasonFor(item: ListItem, c: Choice, rivals: number): string {
  const unitLabel = c.offer.unit ? (['g', 'kg'].includes(c.offer.unit) ? 'kg' : ['ml', 'l'].includes(c.offer.unit) ? 'l' : 'un') : null;
  const parts: string[] = [];
  if (c.kind === 'exato') parts.push('Produto escolhido');
  else if (c.kind === 'equivalente') parts.push('Equivalente aceite');
  else if (item.compareBy === 'unit' && !item.target && c.effectiveUnitPrice != null && unitLabel)
    parts.push(rivals > 1 ? `Mais barato por ${unitLabel} (${eur(c.effectiveUnitPrice)}/${unitLabel})` : `Único resultado (${eur(c.effectiveUnitPrice)}/${unitLabel})`);
  else if (item.target) parts.push(rivals > 1 ? 'Mais barato para a quantidade pedida' : 'Único resultado');
  else parts.push(rivals > 1 ? 'Embalagem mais barata' : 'Único resultado');
  if (c.cost.note) parts.push(c.cost.note);
  return parts.join(' · ');
}

/** Mesmo produto noutra (ou na mesma) loja. */
export function isSameProduct(p: PinnedProduct, o: Offer): boolean {
  if (o.id === p.offerId) return true;
  if (p.ean && o.ean && p.ean === o.ean) return true;
  const sameSize = sizeClose(p, o, 0.02);
  if (o.storeId === p.storeId) return normalize(o.name) === normalize(p.name) && sameSize;
  if (p.isStoreBrand || o.isStoreBrand) return false; // marcas brancas de lojas diferentes nunca são "o mesmo"
  return !!p.brand && !!o.brand && normalize(p.brand) === normalize(o.brand) && sameSize && similarity(p.name, o.name) >= 0.6;
}

function sizeClose(p: { quantityValue: number | null; unit: Unit | null }, o: Offer, tol: number): boolean {
  const a = baseOf(p);
  const b = baseOf(o);
  if (!a || !b) return a === b;
  if (a.base !== b.base) return false;
  return Math.abs(a.amount - b.amount) <= tol * Math.max(a.amount, b.amount);
}

/** Equivalente plausível: mesma categoria, mesma marca ou marca branca, tamanho semelhante. */
export function isEquivalent(p: PinnedProduct, o: Offer): boolean {
  if (o.category !== p.category) return false;
  const brandOk =
    (p.isStoreBrand && o.isStoreBrand) ||
    (!!p.brand && !!o.brand && normalize(p.brand) === normalize(o.brand));
  if (!brandOk) return false;
  if (!sizeClose(p, o, SIZE_TOLERANCE)) return false;
  return similarity(p.name, o.name) >= 0.34;
}

export function quoteItem(item: ListItem, ctx: CompareContext): ItemQuote {
  const enabled = new Set(ctx.storeIds);
  const offers = ctx.offers.filter((o) => enabled.has(o.storeId));
  const alternatives = new Map<string, Choice[]>();
  const proposals: Choice[] = [];

  const push = (c: Choice | null) => {
    if (!c) return;
    const arr = alternatives.get(c.offer.storeId) ?? [];
    arr.push(c);
    alternatives.set(c.offer.storeId, arr);
  };

  if (item.mode === 'especifico' && item.pinned) {
    const p = item.pinned;
    const accepted = new Set(item.acceptedEquivalents ?? []);
    const ignored = new Set(item.ignoredEquivalents ?? []);
    const exactStores = new Set<string>();
    for (const o of offers) {
      if (isSameProduct(p, o)) {
        push(makeChoice(item, o, 'exato', ctx));
        exactStores.add(o.storeId);
      }
    }
    for (const o of offers) {
      if (exactStores.has(o.storeId) || isSameProduct(p, o) || !isEquivalent(p, o)) continue;
      const c = makeChoice(item, o, 'equivalente', ctx);
      if (!c) continue;
      if (accepted.has(o.id)) push(c);
      else if (!ignored.has(o.id)) proposals.push(c);
    }
  } else {
    // vindo das Ofertas: os produtos do mesmo grupo (mesmo tipo, comparável por kg/l/un);
    // se o grupo já não existir nos folhetos, procura pelo nome como qualquer item
    const group = item.filters?.group;
    const inGroup = group ? offers.filter((o) => groupKey(o) === group && (!item.filters?.storeBrandOnly || o.isStoreBrand)) : [];
    const matched = inGroup.length ? inGroup : sizeSanity(item, matchGeneral(item, offers), ctx.sizeSanityFactor);
    for (const o of matched) push(makeChoice(item, o, 'geral', ctx));
  }

  const best = new Map<string, Choice>();
  for (const [store, arr] of alternatives) {
    rankChoices(item, arr);
    // exatos antes de equivalentes na mesma loja
    arr.sort((a, b) => (a.kind === 'equivalente' ? 1 : 0) - (b.kind === 'equivalente' ? 1 : 0));
    const top = arr[0]!;
    top.reason = reasonFor(item, top, arr.length);
    for (const c of arr.slice(1)) c.reason = reasonFor(item, c, arr.length);
    best.set(store, top);
  }
  // Uma proposta por loja (a melhor)
  const bestProposals = new Map<string, Choice>();
  for (const c of rankChoices(item, proposals)) {
    if (!bestProposals.has(c.offer.storeId) && !best.has(c.offer.storeId)) bestProposals.set(c.offer.storeId, c);
  }
  return { item, best, alternatives, proposals: [...bestProposals.values()] };
}

// ---------- Totais e repartição ----------

export interface AssignedLine {
  item: ListItem;
  choice: Choice;
}

export interface StorePlan {
  storeId: string;
  lines: AssignedLine[];
  subtotal: number;
}

export interface Plan {
  stores: StorePlan[];
  total: number;
  covered: number;
  missing: ListItem[];
  /** Nº de lojas realmente usadas. */
  storeCount: number;
}

/** Atribui cada item à loja mais barata do subconjunto. */
export function assign(quotes: readonly ItemQuote[], subset: readonly string[]): Plan {
  const per = new Map<string, StorePlan>();
  const missing: ListItem[] = [];
  let total = 0;
  for (const q of quotes) {
    let bestStore: string | null = null;
    let bestChoice: Choice | null = null;
    for (const s of subset) {
      const c = q.best.get(s);
      if (c && (!bestChoice || c.cost.total < bestChoice.cost.total - 1e-9)) {
        bestChoice = c;
        bestStore = s;
      }
    }
    if (!bestStore || !bestChoice) {
      missing.push(q.item);
      continue;
    }
    const sp = per.get(bestStore) ?? { storeId: bestStore, lines: [], subtotal: 0 };
    sp.lines.push({ item: q.item, choice: bestChoice });
    sp.subtotal = round(sp.subtotal + bestChoice.cost.total);
    per.set(bestStore, sp);
    total += bestChoice.cost.total;
  }
  const stores = [...per.values()].sort((a, b) => b.subtotal - a.subtotal);
  return { stores, total: round(total), covered: quotes.length - missing.length, missing, storeCount: stores.length };
}

export interface StoreTotal {
  storeId: string;
  plan: Plan;
  coversAll: boolean;
}

/** Modo A: total por loja. Ordena por cobertura (mais itens primeiro) e depois pelo total. */
export function singleStoreTotals(quotes: readonly ItemQuote[], storeIds: readonly string[]): StoreTotal[] {
  return storeIds
    .map((s) => {
      const plan = assign(quotes, [s]);
      return { storeId: s, plan, coversAll: plan.missing.length === 0 };
    })
    .filter((t) => t.plan.covered > 0)
    .sort((a, b) => b.plan.covered - a.plan.covered || a.plan.total - b.plan.total);
}

function* subsets<T>(xs: readonly T[], k: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === k) {
    yield [...acc];
    return;
  }
  for (let i = start; i < xs.length; i++) {
    acc.push(xs[i]!);
    yield* subsets(xs, k, i + 1, acc);
    acc.pop();
  }
}

export interface SplitOption {
  /** Máximo de lojas permitido nesta opção (1, 2 ou 3). */
  maxStores: number;
  plan: Plan;
  /** Poupança face à melhor loja única (bruta). */
  savings: number;
  /** Poupança descontando o custo de ir a lojas extra. */
  netSavings: number;
}

export interface SplitResult {
  options: SplitOption[];
  /** Índice da opção recomendada em `options`. */
  recommended: number;
}

function better(a: Plan, b: Plan, extra: number): boolean {
  if (a.covered !== b.covered) return a.covered > b.covered;
  const pa = a.total + extra * Math.max(0, a.storeCount - 1);
  const pb = b.total + extra * Math.max(0, b.storeCount - 1);
  if (Math.abs(pa - pb) > 1e-9) return pa < pb;
  return a.storeCount < b.storeCount;
}

/**
 * Modo B: para cada k ≤ maxStores, testa todos os subconjuntos (força bruta) e
 * escolhe o de menor total (com a melhor cobertura). Recomenda a opção com
 * maior poupança líquida, considerando `extraStoreCost` por loja adicional.
 */
export function bestSplit(
  quotes: readonly ItemQuote[],
  storeIds: readonly string[],
  maxStores: number,
  extraStoreCost: number,
): SplitResult {
  const options: SplitOption[] = [];
  for (let k = 1; k <= Math.min(maxStores, storeIds.length); k++) {
    let best: Plan | null = null;
    for (const sub of subsets(storeIds, k)) {
      const plan = assign(quotes, sub);
      // comparar só pelo total bruto dentro do mesmo k (o custo extra entra na recomendação)
      if (!best || plan.covered > best.covered || (plan.covered === best.covered && plan.total < best.total - 1e-9)) best = plan;
    }
    // só vale a pena mostrar se usar mesmo mais lojas do que a opção anterior
    const prev = options[options.length - 1];
    if (best && (!prev || best.storeCount > prev.plan.storeCount)) options.push({ maxStores: k, plan: best, savings: 0, netSavings: 0 });
  }
  const single = options[0]?.plan;
  for (const o of options) {
    if (!single) break;
    o.savings = round(single.total - o.plan.total);
    o.netSavings = round(o.savings - extraStoreCost * Math.max(0, o.plan.storeCount - 1));
  }
  let rec = 0;
  for (let i = 1; i < options.length; i++) {
    if (better(options[i]!.plan, options[rec]!.plan, extraStoreCost)) rec = i;
  }
  return { options, recommended: rec };
}

// ---------- Validade ----------

export interface Week {
  from: string; // yyyy-mm-dd
  to: string;
}

function iso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** "Esta semana" = hoje até domingo; "próxima" = segunda a domingo seguintes. */
export function weekWindow(which: 'esta' | 'proxima', today = new Date()): Week {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  const sunday = new Date(d);
  sunday.setDate(d.getDate() + (6 - dow));
  if (which === 'esta') return { from: iso(d), to: iso(sunday) };
  const nextMon = new Date(sunday);
  nextMon.setDate(sunday.getDate() + 1);
  const nextSun = new Date(nextMon);
  nextSun.setDate(nextMon.getDate() + 6);
  return { from: iso(nextMon), to: iso(nextSun) };
}

export function validInWeek(o: Offer, w: Week): boolean {
  return o.validFrom <= w.to && o.validTo >= w.from;
}

/** A oferta acaba antes do fim da semana escolhida. */
export function expiresEarly(o: Offer, w: Week): boolean {
  return o.validTo < w.to;
}

/** A oferta só começa depois do início da semana escolhida. */
export function startsLate(o: Offer, w: Week): boolean {
  return o.validFrom > w.from;
}
