import { categorize } from '../../../shared/categories';
import type { Offer } from '../../../shared/offer';
import { parsePromoText } from '../../../shared/promo';
import { normalize } from '../../../shared/text';
import { buildOffer, currentWeek, isoFromDayMonth, type StoreScraper } from '../build-offer';
import { getJson } from '../http';

const API = 'https://www.lidl.pt/q/api/search?assortment=PT&locale=pt_PT&version=v2.0.0&q=*';
const PAGE_SIZE = 100;

/** Marcas próprias do Lidl (lista parcial, as mais comuns em Portugal). */
const LIDL_BRANDS = [
  'milbona', 'pilos', 'deluxe', 'j.d. gross', 'jd gross', 'alesto', 'bellarom', 'chef select', 'freeway', 'solevita', 'cien',
  'w5', 'combino', 'italiamo', 'sondey', 'crownfield', 'vitasia', 'dulano', 'favorina', 'snack day', 'fin carre', 'perlenbacher',
  'baresa', 'kania', 'formil', 'mister choc', 'freshona', 'nixe', 'lupilu', 'parkside', 'silvercrest', 'livarno', 'esmara',
  'crivit', 'toujours', 'floralys', 'coshida', 'orlando', 'gresso', 'tastino', 'vemondo', 'pikok', 'ocean sea', 'maribel',
  'chef select & you', 'lidl', 'eridanous', 'trattoria alfredo', 'gelatelli', 'mcennedy', 'dentalux', 'cien nature', 'w5 eco',
  'harvest basket', 'golden sun', 'bio organic', 'nature active', 'vitakrone', 'chef select bio', 'broceliande', 'rapelli',
  'pinzon', 'argento', 'linessa', 'high protein', 'all seasons', 'baker street',
];

interface LidlPriceBlock {
  price?: number;
  oldPrice?: number;
  discount?: { deletedPrice?: number; percentageDiscount?: number };
  packaging?: { text?: string };
  basePrice?: { text?: string };
}
interface LidlItem {
  gridbox?: {
    data?: {
      productId?: number | string;
      fullTitle?: string;
      title?: string;
      brand?: { name?: string };
      category?: string;
      canonicalUrl?: string;
      image?: string;
      price?: LidlPriceBlock;
      lidlPlus?: Array<{ price?: LidlPriceBlock; highlightText?: string; lidlPlusText?: string }>;
      stockAvailability?: { badgeInfo?: { badges?: Array<{ text?: string; type?: string }> } };
    };
  };
}
interface LidlResponse {
  numFound?: number;
  items?: LidlItem[];
}

/** "Disponível na loja 07.12. - 13.12." / "de 14.12. a 20.12." / "a partir de 11.12." */
export function parseLidlDates(text: string | undefined, ref = new Date()): { from: string; to: string } | null {
  if (!text) return null;
  const ds = [...text.matchAll(/(\d{1,2})\.(\d{1,2})\./g)].map((m) => isoFromDayMonth(+m[1]!, +m[2]!, ref));
  if (ds.length >= 2) return { from: ds[0]!, to: ds[1]! };
  if (ds.length === 1) {
    const d = new Date(ds[0]!);
    const dow = (d.getDay() + 6) % 7;
    const sun = new Date(d);
    sun.setDate(d.getDate() + (6 - dow));
    return { from: ds[0]!, to: sun.toISOString().slice(0, 10) };
  }
  return null;
}

export function lidlItemToOffer(it: LidlItem, ref = new Date()): Offer | null {
  const g = it.gridbox?.data;
  if (!g) return null;
  const name = (g.fullTitle ?? g.title ?? '').replace(/^\s*-\s*/, '').trim();
  const brand = g.brand?.name?.trim() || null;
  // o fullTitle inclui a marca à cabeça ("MIMOSA Leite Meio-gordo"); tirá-la do nome
  const cleanName = brand && normalize(name).startsWith(normalize(brand)) ? name.slice(brand.length).trim() || name : name;
  const normal = g.price?.price ?? null;
  const plus = g.lidlPlus?.find((l) => l.price?.price);
  const plusPrice = plus?.price?.price ?? null;
  const badge = g.stockAvailability?.badgeInfo?.badges?.find((b) => /\d{1,2}\.\d{1,2}\./.test(b.text ?? ''))?.text;
  const dates = parseLidlDates(badge, ref) ?? currentWeek(ref);
  const pack = g.price?.packaging?.text ?? plus?.price?.packaging?.text ?? null;
  const usePlus = plusPrice != null && (normal == null || plusPrice < normal);
  const price = usePlus ? plusPrice : normal;
  if (price == null) return null;
  const promo = usePlus && plus?.highlightText ? parsePromoText(plus.highlightText) : null;
  // Sem preço normal: "Com Lidl Plus -25%" → preço normal = preço / 0,75
  const derivedNormal =
    usePlus && normal == null && promo?.type === 'percent' ? Math.round((price / (1 - promo.value / 100)) * 100) / 100 : null;
  const noCard = usePlus ? (normal ?? plus?.price?.discount?.deletedPrice ?? derivedNormal) : null;
  const before = usePlus ? noCard : (g.price?.discount?.deletedPrice ?? g.price?.oldPrice ?? null);
  const isNonFood = g.category === 'NonFood';
  let category = categorize(`${cleanName} ${brand ?? ''}`);
  if (isNonFood && category === 'outros') category = 'casa-lazer';
  const nb = brand ? normalize(brand) : '';
  return buildOffer({
    storeId: 'lidl',
    name: cleanName,
    brand,
    isStoreBrand: !!nb && LIDL_BRANDS.some((b) => nb === b || nb.startsWith(b + ' ')),
    quantityText: pack,
    price,
    priceBefore: before,
    priceNoCard: noCard,
    requiresLoyaltyCard: usePlus,
    promo,
    validFrom: dates.from,
    validTo: dates.to,
    imageUrl: g.image ?? null,
    sourceUrl: g.canonicalUrl ? `https://www.lidl.pt${g.canonicalUrl}` : 'https://www.lidl.pt',
    category,
  });
}

export const lidl: StoreScraper = {
  id: 'lidl',
  name: 'Lidl',
  cardName: 'Lidl Plus',
  async fetchOffers() {
    const out: Offer[] = [];
    const seen = new Set<string>();
    // A API devolve páginas de tamanho variável: avança até não vir nada ou passar o numFound
    for (let offset = 0; offset < 3000; offset += PAGE_SIZE) {
      const r = await getJson<LidlResponse>(`${API}&fetchsize=${PAGE_SIZE}&offset=${offset}`);
      const items = r.items ?? [];
      if (items.length === 0) break;
      for (const it of items) {
        const o = lidlItemToOffer(it);
        if (o && !seen.has(o.id)) {
          seen.add(o.id);
          out.push(o);
        }
      }
      if (r.numFound != null && offset + PAGE_SIZE >= r.numFound) break;
    }
    return out;
  },
};
