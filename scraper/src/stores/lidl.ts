import { categorize } from '../../../shared/categories';
import type { Offer } from '../../../shared/offer';
import { parsePromoText } from '../../../shared/promo';
import { normalize, titleCase } from '../../../shared/text';
import { buildOffer, currentWeek, isoFromDayMonth, type StoreScraper } from '../build-offer';
import { getFile, getJson, getText, HttpError } from '../http';
import { parseLidlPage, pageDates, readPdfPages, type PdfProduct } from './lidl-pdf';

const API = 'https://www.lidl.pt/q/api/search?assortment=PT&locale=pt_PT&version=v2.0.0&q=*';
const PAGE_SIZE = 100;

/** Marcas próprias do Lidl (lista parcial, as mais comuns em Portugal). */
export const LIDL_BRANDS = [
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

export function isLidlBrand(brand: string | null): boolean {
  const nb = brand ? normalize(brand) : '';
  return !!nb && LIDL_BRANDS.some((b) => nb === b || nb.startsWith(b + ' '));
}

/** Converte um produto lido do PDF numa oferta. */
export function pdfProductToOffer(
  p: PdfProduct,
  ctx: { validFrom: string; validTo: string; sourceUrl: string },
): Offer | null {
  if (!(p.price > 0)) return null;
  // A primeira linha em maiúsculas é a marca ("MIMOSA", "MAX&MILA'S WORLD")
  // As primeiras linhas em maiúsculas são a marca ("OLIVEIRA / DA SERRA"), desde que sobre nome
  const lines = [...p.nameLines];
  const isCaps = (l: string) => /[A-Z]/.test(l) && l === l.toUpperCase();
  const brandLines: string[] = [];
  while (lines.length > 1 && isCaps(lines[0]!)) brandLines.push(lines.shift()!);
  const brandRaw = brandLines.length ? brandLines.join(' ') : null;
  const name = lines.join(' ').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  const brand = brandRaw ? titleCase(brandRaw) : null;
  const old = p.oldPrice && p.oldPrice > p.price ? p.oldPrice : null;
  // PVPR = preço recomendado pela marca: não é um "antes" real (mas com Lidl Plus continua a ser o preço sem cartão)
  const before = p.pvpr ? null : old;
  const promoText = p.labels.join(' ');
  const promo = promoText ? parsePromoText(promoText) : null;
  const info = p.info.join(' ; ');
  let category = categorize(`${name} ${brand ?? ''}`);
  // sem categoria e com sinais de artigo não alimentar (idade, tamanhos, medidas, potência…)
  if (category === 'outros' && (/idade|tam\.|medidas|pilhas|bateria|\d\s?w\b|algod|poli[eé]ster|planta|vaso|pe[çc]as/i.test(info) || !/\d\s?(g|kg|ml|l|cl|unid)\b/i.test(info))) {
    category = 'casa-lazer';
  }
  return buildOffer({
    storeId: 'lidl',
    name,
    brand,
    category,
    isStoreBrand: isLidlBrand(brandRaw),
    quantityText: info || null,
    price: p.price,
    priceBefore: before,
    // "Com Lidl Plus": o preço grande é com cartão; o preço riscado é o normal
    priceNoCard: p.lidlPlus ? old : null,
    requiresLoyaltyCard: p.lidlPlus && old != null,
    promo: promo && promo.type !== 'other' ? promo : null,
    validFrom: ctx.validFrom,
    validTo: ctx.validTo,
    imageUrl: null,
    sourceUrl: ctx.sourceUrl,
  });
}

const FLYERS_PAGE = 'https://www.lidl.pt/c/folhetos/s10020672';
const FLYER_API = 'https://endpoints.leaflets.schwarz/v4/flyer';
/** Folhetos alimentares da semana (os "especiais" são sobretudo não alimentares). */
const WANTED = /^promocoes-(semanais|fim-de-semana)-/;

interface FlyerJson {
  flyer?: { pdfUrl?: string; offerStartDate?: string; offerEndDate?: string; flyerUrlAbsolute?: string; name?: string; title?: string };
}

/** Plano B: ler os PDFs dos folhetos (semanal e fim de semana, desta semana e da próxima). */
export async function fetchFromPdfs(log: (m: string) => void = () => {}): Promise<Offer[]> {
  const html = await getText(FLYERS_PAGE);
  const ids = [...new Set([...html.matchAll(/folhetos\/([a-z0-9-]+)\/ar\/0/g)].map((m) => m[1]!))].filter((id) => WANTED.test(id));
  if (ids.length === 0) throw new Error('Lidl: nenhum folheto semanal na página de folhetos');
  const today = new Date().toISOString().slice(0, 10);
  const out: Offer[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    try {
      const j = await getJson<FlyerJson>(`${FLYER_API}?flyer_identifier=${id}&region_id=0&region_code=0`);
      const f = j.flyer;
      if (!f?.pdfUrl || !f.offerStartDate || !f.offerEndDate) continue;
      if (f.offerEndDate < today) continue;
      const file = await getFile(f.pdfUrl, { ext: '.pdf' });
      const pages = await readPdfPages(file);
      let n = 0;
      pages.forEach((items, i) => {
        const d = pageDates(items);
        const validFrom = d && d.from >= f.offerStartDate! && d.from <= f.offerEndDate! ? d.from : f.offerStartDate!;
        const validTo = d?.to && d.to >= validFrom && d.to <= f.offerEndDate! ? d.to : f.offerEndDate!;
        const base = f.flyerUrlAbsolute?.replace(/\/ar\/0.*$/, '') ?? `https://www.lidl.pt/l/pt/folhetos/${id}`;
        const sourceUrl = `${base}/view/flyer/page/${i + 1}?lf=HHZ`;
        for (const p of parseLidlPage(items)) {
          const o = pdfProductToOffer(p, { validFrom, validTo, sourceUrl });
          if (o && !seen.has(o.id)) {
            seen.add(o.id);
            out.push(o);
            n++;
          }
        }
      });
      log(`  Lidl: PDF ${id} → ${n} ofertas (${f.offerStartDate} a ${f.offerEndDate})`);
    } catch (e) {
      log(`  Lidl: folheto ${id} ignorado: ${(e as Error).message}`);
    }
  }
  return out;
}

/** API de pesquisa do site (não documentada; recusa pedidos seguidos com 401). */
async function fetchFromApi(): Promise<Offer[]> {
  const out: Offer[] = [];
  const seen = new Set<string>();
  // A API devolve páginas de tamanho variável: avança até não vir nada ou passar o numFound
  for (let offset = 0; offset < 3000; offset += PAGE_SIZE) {
    const r = await getJson<LidlResponse>(`${API}&fetchsize=${PAGE_SIZE}&offset=${offset}`, { retries: 0 });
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
}

export const lidl: StoreScraper = {
  id: 'lidl',
  name: 'Lidl',
  cardName: 'Lidl Plus',
  async fetchOffers() {
    // Primeiro a API (tem imagens); se recusar, sem insistir, os PDFs dos folhetos.
    try {
      return await fetchFromApi();
    } catch (e) {
      const why = e instanceof HttpError ? `HTTP ${e.status}` : (e as Error).message;
      console.log(`  Lidl: API indisponível (${why}); a ler os PDFs dos folhetos`);
      return fetchFromPdfs((m) => console.log(m));
    }
  },
};
