import type { CategoryId, Offer } from './offer';
import { costForQuantity, type PriceOptions, round } from './promo';
import { toBase } from './quantity';

/**
 * Agrupa ofertas do mesmo tipo de produto em várias lojas ("Leite meio-gordo", "Kiwi")
 * para as comparar por €/kg, €/l ou €/un. Regra de ouro: na dúvida, NÃO agrupar.
 */

export type Dim = 'kg' | 'l' | 'un';

/** Secções da página Ofertas (por ordem). */
export const SECTIONS = [
  { id: 'fruta', label: 'Fruta e legumes', icon: 'nutrition-outline', categories: ['frutas-legumes'] },
  { id: 'carne', label: 'Carne', icon: 'restaurant-outline', categories: ['talho'] },
  { id: 'peixe', label: 'Peixe', icon: 'fish-outline', categories: ['peixaria'] },
  { id: 'charcutaria', label: 'Charcutaria e queijos', icon: 'pizza-outline', categories: ['charcutaria-queijos'] },
  { id: 'laticinios', label: 'Laticínios e ovos', icon: 'egg-outline', categories: ['laticinios-ovos'] },
  { id: 'padaria', label: 'Padaria e pastelaria', icon: 'cafe-outline', categories: ['padaria'] },
  { id: 'mercearia', label: 'Mercearia', icon: 'basket-outline', categories: ['mercearia', 'doces-snacks', 'refeicoes'] },
  { id: 'bebidas', label: 'Bebidas', icon: 'wine-outline', categories: ['bebidas', 'garrafeira'] },
  { id: 'congelados', label: 'Congelados', icon: 'snow-outline', categories: ['congelados'] },
  { id: 'casa', label: 'Higiene e casa', icon: 'sparkles-outline', categories: ['higiene-beleza', 'limpeza', 'bebe'] },
  { id: 'outros', label: 'Outros', icon: 'pricetags-outline', categories: ['animais', 'casa-lazer', 'outros'] },
] as const satisfies readonly { id: string; label: string; icon: string; categories: readonly CategoryId[] }[];

export type SectionId = (typeof SECTIONS)[number]['id'];

export function sectionOf(category: string): SectionId {
  return SECTIONS.find((s) => (s.categories as readonly string[]).includes(category))?.id ?? 'outros';
}

// Categorias onde os nomes são demasiado variados para comparar com segurança.
// Vinhos e bebidas espirituosas variam demais (castas, idades) para "o mesmo tipo".
const NO_GROUP_CATEGORIES = new Set<string>(['animais', 'casa-lazer', 'outros', 'garrafeira']);
// Onde um nome de uma só palavra ("Kiwi", "Banana") já identifica o produto.
const ONE_WORD_OK = new Set<string>(['frutas-legumes', 'talho', 'peixaria']);

/** Palavras que não distinguem o produto (ligação, embalagem, origem). */
const STOP = new Set(
  'de da do das dos com em e a o ao aos as os para p un uni unid unidade unidades emb embalagem pack kg g gr l lt ml cl cat calibre granel nacional portugal portugues portuguesa origem classe tipo aprox cerca mini maxi uht continente auchan lidl aldi'.split(
    ' ',
  ),
);
/** Adjetivos de marketing: também não distinguem o produto. */
const DESCRIPTORS = new Set(
  'selecao premium tradicional classico classica especial gourmet bio biologico biologica natural novo nova embalado embalada'.split(' '),
);

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const tokens = (s: string) => plain(s).split(/[^a-z0-9-]+/).filter(Boolean);

/** Dimensão comparável de uma oferta (kg, l ou un), ou null sem quantidade. */
export function dimOf(o: Pick<Offer, 'unit'>): Dim | null {
  if (o.unit === 'g' || o.unit === 'kg') return 'kg';
  if (o.unit === 'ml' || o.unit === 'l') return 'l';
  if (o.unit === 'un') return 'un';
  return null;
}

/** A marca só sai do nome quando não é o próprio produto ("Nestum com Chocolate" fica). */
function brandWords(o: Offer): Set<string> {
  if (!o.brand) return new Set();
  const b = tokens(o.brand);
  const name = tokens(o.name);
  if (b.length && name[0] === b[0]) return new Set();
  return new Set(b);
}

/** Palavras que identificam o tipo de produto, já sem marca, tamanho e ruído. */
export function productWords(o: Offer): string[] {
  const brand = brandWords(o);
  // o nome todo: "Pastilhas para Máquina da Loiça Power" ≠ "Pastilhas para … Platinum"
  // "sem" conta ("sem côdea", "sem lactose" são outro produto); "s/" quer dizer "sem"
  const noSizes = plain(o.name.replace(/\([^)]*\)/g, ' ').replace(/\bs\/\s*/gi, ' sem ').replace(/\bc\/\s*/gi, ' com ')).replace(/\d+([.,]\d+)?\s*(kg|g|gr|l|lt|ml|cl|un|x|d|doses)\b/g, ' ');
  return noSizes
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length > 1 && !/^\d/.test(w) && !STOP.has(w) && !DESCRIPTORS.has(w) && !brand.has(w));
}

/**
 * Chave do grupo de comparação: categoria + dimensão + palavras do produto (sem ordem).
 * null = não comparar (sem quantidade, categoria variada, nome vago).
 */
const keyCache = new WeakMap<Offer, string | null>();
export function groupKey(o: Offer): string | null {
  if (keyCache.has(o)) return keyCache.get(o)!;
  const k = computeKey(o);
  keyCache.set(o, k);
  return k;
}

function computeKey(o: Offer): string | null {
  if (NO_GROUP_CATEGORIES.has(o.category)) return null;
  const dim = dimOf(o);
  if (!dim || o.quantityValue == null || o.quantityValue <= 0) return null;
  const words = productWords(o);
  if (words.length === 0) return null;
  if (words.length === 1 && !ONE_WORD_OK.has(o.category)) return null;
  return `${o.category}|${dim}|${[...new Set(words)].sort().join(' ')}`;
}

/** Oferta com o preço que a pessoa paga de facto (promoções e cartões incluídos). */
export interface PricedOffer {
  offer: Offer;
  /** Preço efetivo por embalagem. */
  price: number;
  /** Preço efetivo por kg/l/un (null sem quantidade). */
  unitPrice: number | null;
  /** Quantas embalagens é preciso levar para ter este preço (1 = sem condição). */
  take: number;
  /** "ao levar 2", quando o preço depende de levar mais de uma. */
  note: string | null;
}

export function priceOffer(o: Offer, opts: PriceOptions): PricedOffer | null {
  const take = o.promo?.type === 'multibuy' ? o.promo.buy : o.promo?.type === 'nthPercent' ? o.promo.n : 1;
  const cost = costForQuantity(o, take, opts);
  if (!cost) return null;
  const price = round(cost.total / cost.units);
  const base = o.quantityValue != null && o.unit ? toBase({ value: o.quantityValue, unit: o.unit }) : null;
  const unitPrice = base && base.amount > 0 ? round(price / base.amount) : null;
  return { offer: o, price, unitPrice, take, note: take > 1 ? `ao levar ${take}` : null };
}

export interface StorePrice {
  storeId: string;
  /** A variante mais barata nesta loja. */
  best: PricedOffer;
  /** Diferença por kg/l/un face à loja mais barata (0 na mais barata). */
  diff: number;
}

export interface ProductGroup {
  key: string;
  /** Nome simples ("Leite Meio-gordo"). */
  label: string;
  category: CategoryId;
  section: SectionId;
  dim: Dim | null;
  /** Uma linha por loja, da mais barata para a mais cara. */
  stores: StorePrice[];
  /** Todas as variantes (marcas, tamanhos), da mais barata por kg/l/un. */
  variants: PricedOffer[];
  /** 2+ lojas: é mesmo uma comparação. */
  compared: boolean;
  /** Poupança (€) na embalagem mais pequena das lojas, entre a loja mais cara e a mais barata. */
  saving: number;
  /** Maior desconto (%) entre as variantes. */
  discount: number;
  /** Primeira data de fim entre as melhores de cada loja (yyyy-mm-dd). */
  validTo: string;
}

/** Se a loja mais cara pedir mais do que isto × a mais barata, os produtos não são comparáveis. */
const MAX_SPREAD = 3;

function discountOf(o: Offer): number {
  if (o.promo?.type === 'percent') return o.promo.value;
  if (o.priceBefore && o.priceBefore > o.price) return Math.round((1 - o.price / o.priceBefore) * 100);
  return 0;
}

/** Nome para mostrar: o da variante mais barata, sem a marca e sem o tamanho. */
const labelCache = new WeakMap<Offer, string>();
export function simpleLabel(o: Offer): string {
  let s = labelCache.get(o);
  if (s === undefined) labelCache.set(o, (s = computeLabel(o)));
  return s;
}

/**
 * Prepara (em cache) a chave e o nome de cada oferta: o mesmo resultado, só que calculado antes,
 * aos bocados, em vez de tudo de uma vez no primeiro desenho das Ofertas.
 */
export function warmOffer(o: Offer): void {
  groupKey(o);
  simpleLabel(o);
}

function computeLabel(o: Offer): string {
  let s = o.name;
  const brand = brandWords(o);
  if (o.brand && brand.size) s = s.replace(new RegExp(`\\s*${o.brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), ' ');
  s = s.replace(/\([^)]*\)/g, ' ').replace(/\b\d+([.,]\d+)?\s*-\s*\d+([.,]\d+)?\s*(kg|g)\b/gi, ' ');
  s = s.replace(/\(?\s*\d+([.,]\d+)?\s*(kg|g|gr|l|lt|ml|cl|un|x\s*\d+\w*)\b\s*\)?/gi, ' ');
  s = s.replace(/\b(nacional|portugal|origem portugal)\b/gi, ' ');
  s = s.replace(/\s+/g, ' ').replace(/\s+(de|da|do|com|em|e)$/i, '').trim();
  return s || o.name;
}

function cmpUnit(a: PricedOffer, b: PricedOffer): number {
  return (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price) || a.price - b.price;
}

function makeGroup(key: string, priced: PricedOffer[]): ProductGroup {
  const variants = [...priced].sort(cmpUnit);
  const byStore = new Map<string, PricedOffer>();
  for (const p of variants) if (!byStore.has(p.offer.storeId)) byStore.set(p.offer.storeId, p);
  const bestAll = variants[0]!;
  const ref = (x: PricedOffer) => x.unitPrice ?? x.price;
  const stores: StorePrice[] = [...byStore.values()].map((best) => ({ storeId: best.offer.storeId, best, diff: round(ref(best) - ref(bestAll)) }));
  const worst = stores[stores.length - 1]!;
  // embalagem de referência: a mais pequena entre as melhores de cada loja (não inflaciona com packs grandes)
  const amountOf = (x: PricedOffer) =>
    x.unitPrice != null && x.offer.quantityValue != null && x.offer.unit ? toBase({ value: x.offer.quantityValue, unit: x.offer.unit }).amount : 1;
  const amount = Math.min(...stores.map((s) => amountOf(s.best)));
  const o = bestAll.offer;
  return {
    key,
    label: simpleLabel(o),
    category: o.category,
    section: sectionOf(o.category),
    dim: dimOf(o),
    stores,
    variants,
    compared: stores.length >= 2,
    saving: stores.length >= 2 ? round((ref(worst.best) - ref(bestAll)) * amount) : 0,
    discount: Math.max(...variants.map((v) => discountOf(v.offer))),
    validTo: stores.map((s) => s.best.offer.validTo).sort()[0]!,
  };
}

/** Constrói os grupos: comparados (2+ lojas) e ofertas simples (uma loja ou sem grupo). */
export function buildGroups(offers: readonly Offer[], opts: PriceOptions): ProductGroup[] {
  const byKey = new Map<string, PricedOffer[]>();
  const singles: ProductGroup[] = [];
  for (const o of offers) {
    const p = priceOffer(o, opts);
    if (!p) continue;
    const k = groupKey(o);
    if (!k) {
      singles.push(makeGroup(`o:${o.id}`, [p]));
      continue;
    }
    const arr = byKey.get(k);
    if (arr) arr.push(p);
    else byKey.set(k, [p]);
  }
  const out: ProductGroup[] = [];
  for (const [k, arr] of byKey) {
    const g = makeGroup(k, arr);
    const lo = g.stores[0]!.best.unitPrice;
    const hi = g.stores[g.stores.length - 1]!.best.unitPrice;
    // preços muito diferentes = provavelmente produtos diferentes: mostrar cada um à parte
    if (g.compared && lo != null && hi != null && lo > 0 && hi / lo > MAX_SPREAD) {
      for (const p of arr) out.push(makeGroup(`o:${p.offer.id}`, [p]));
    } else out.push(g);
  }
  return [...out, ...singles];
}

/** Ordem dentro de cada secção: maior poupança entre lojas, depois maior desconto. */
export function compareGroups(a: ProductGroup, b: ProductGroup): number {
  return b.saving - a.saving || b.discount - a.discount || (a.stores[0]!.best.price - b.stores[0]!.best.price);
}

/** "Melhores poupanças desta semana": maiores diferenças entre lojas; completa com os maiores descontos. */
export function topSavings(groups: readonly ProductGroup[], n = 8): ProductGroup[] {
  const compared = groups.filter((g) => g.compared && g.saving > 0).sort((a, b) => b.saving - a.saving);
  const picked = compared.slice(0, n);
  if (picked.length < n) {
    const seen = new Set(picked.map((g) => g.key));
    picked.push(...groups.filter((g) => !seen.has(g.key) && g.discount > 0).sort((a, b) => b.discount - a.discount).slice(0, n - picked.length));
  }
  return picked;
}
