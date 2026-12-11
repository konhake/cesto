import { createHash } from 'node:crypto';
import { categorize } from '../../shared/categories';
import type { CategoryId, Offer, PromoMechanic, Unit } from '../../shared/offer';
import { computeUnitPrice, parseQuantity, type Quantity } from '../../shared/quantity';
import { normalize } from '../../shared/text';

export interface StoreScraper {
  id: string;
  name: string;
  /** Nome do cartão de cliente, se a insígnia tiver. */
  cardName: string | null;
  fetchOffers(): Promise<Offer[]>;
}

export interface RawOffer {
  storeId: string;
  name: string;
  brand?: string | null;
  isStoreBrand?: boolean;
  /** Texto de onde tirar a quantidade (embalagem). Se faltar, usa-se o nome. */
  quantityText?: string | null;
  quantity?: Quantity | null;
  price: number;
  priceBefore?: number | null;
  priceNoCard?: number | null;
  unitPrice?: number | null;
  promo?: PromoMechanic | null;
  requiresLoyaltyCard?: boolean;
  validFrom: string;
  validTo: string;
  imageUrl?: string | null;
  sourceUrl: string;
  ean?: string | null;
  /** Caminho de categoria da loja (para classificar). */
  storeCategory?: string | null;
  category?: CategoryId;
}

export function offerId(storeId: string, name: string, q: Quantity | null, validTo: string): string {
  const key = [storeId, normalize(name), q ? `${q.value}${q.unit}` : '', validTo].join('|');
  return storeId + '-' + createHash('sha1').update(key).digest('hex').slice(0, 12);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildOffer(r: RawOffer): Offer | null {
  if (!(r.price > 0) || !r.name.trim()) return null;
  const parsed = r.quantity ?? parseQuantity(r.quantityText ?? null) ?? parseQuantity(r.name);
  // menos de 2 g/ml quase sempre é um erro na fonte ("1.2 g pack"): melhor sem quantidade
  const q = parsed && (parsed.unit === 'g' || parsed.unit === 'ml') && parsed.value < 2 ? null : parsed;
  const name = r.name.replace(/\s+/g, ' ').trim();
  let priceBefore = r.priceBefore != null && r.priceBefore > r.price + 0.001 ? round2(r.priceBefore) : null;
  let promo = r.promo ?? null;
  if (!promo && priceBefore) {
    promo = { type: 'percent', value: Math.round((1 - r.price / priceBefore) * 100) };
  }
  if (promo?.type === 'percent' && !(promo.value > 0 && promo.value < 100)) promo = null;
  const unit: Unit | null = q?.unit ?? null;
  return {
    id: offerId(r.storeId, name, q, r.validTo),
    storeId: r.storeId,
    name,
    brand: r.brand?.trim() || null,
    isStoreBrand: !!r.isStoreBrand,
    category: r.category ?? categorize(`${name} ${r.brand ?? ''}`, r.storeCategory),
    quantityValue: q?.value ?? null,
    unit,
    price: round2(r.price),
    priceBefore,
    priceNoCard: r.priceNoCard != null ? round2(r.priceNoCard) : null,
    unitPrice: r.unitPrice ?? computeUnitPrice(r.price, q),
    promo,
    requiresLoyaltyCard: !!r.requiresLoyaltyCard,
    validFrom: r.validFrom,
    validTo: r.validTo,
    imageUrl: r.imageUrl ?? null,
    sourceUrl: r.sourceUrl,
    ean: r.ean ?? null,
  };
}

/** "13,09 €" / "6,54€" / "2.29" → número */
export function parsePrice(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /(\d{1,4}(?:[.\s]\d{3})*)(?:[,.](\d{1,2}))?/.exec(s.replace(/&euro;|€/g, ' ').replace(/\s+(?=[,.]\d)/g, ''));
  if (!m) return null;
  const int = m[1]!.replace(/[.\s]/g, '');
  const v = parseFloat(`${int}.${m[2] ?? '0'}`);
  return isFinite(v) ? v : null;
}

/** Descodifica entidades HTML comuns. */
export function decodeHtml(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCharCode(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, e: string) => ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m);
}
const ENTITIES: Record<string, string> = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', euro: '€', ordf: 'ª', ordm: 'º', deg: '°',
  aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã',
  eacute: 'é', Eacute: 'É', ecirc: 'ê', Ecirc: 'Ê', egrave: 'è', iacute: 'í', Iacute: 'Í',
  oacute: 'ó', Oacute: 'Ó', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ', uacute: 'ú', Uacute: 'Ú',
  ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', ntilde: 'ñ', middot: '·', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
};

export function stripTags(s: string): string {
  return decodeHtml(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Data ISO yyyy-mm-dd a partir de dia/mês, inferindo o ano mais próximo de `ref`. */
export function isoFromDayMonth(day: number, month: number, ref = new Date()): string {
  const candidates = [ref.getFullYear() - 1, ref.getFullYear(), ref.getFullYear() + 1].map((y) => new Date(y, month - 1, day));
  candidates.sort((a, b) => Math.abs(a.getTime() - ref.getTime()) - Math.abs(b.getTime() - ref.getTime()));
  return isoDate(candidates[0]!);
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "De 8 a 14 de dezembro" / "de 28 de dezembro a 3 de janeiro" → {from, to} */
export function parsePtDateRange(text: string, ref = new Date()): { from: string; to: string } | null {
  const s = normalize(text);
  const m = /(\d{1,2})(?:\s+(?:de\s+)?([a-z]+))?\s+(?:a|ate)\s+(\d{1,2})\s+(?:de\s+)?([a-z]+)/.exec(s);
  if (!m) return null;
  const m2 = MONTHS.indexOf(m[4]!) + 1;
  const m1 = m[2] ? MONTHS.indexOf(m[2]) + 1 : m2;
  if (m1 <= 0 || m2 <= 0) return null;
  const to = isoFromDayMonth(+m[3]!, m2, ref);
  let fromYear = +to.slice(0, 4);
  if (m1 > m2) fromYear--;
  const from = isoDate(new Date(fromYear, m1 - 1, +m[1]!));
  return { from, to };
}

/** Segunda a domingo da semana de `d`. */
export function currentWeek(d = new Date()): { from: string; to: string } {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (day.getDay() + 6) % 7;
  const mon = new Date(day);
  mon.setDate(day.getDate() - dow);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { from: isoDate(mon), to: isoDate(sun) };
}
