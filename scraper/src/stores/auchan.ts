import type { Offer, PromoMechanic } from '../../../shared/offer';
import { parsePromoText } from '../../../shared/promo';
import { titleCase } from '../../../shared/text';
import { buildOffer, decodeHtml, parsePrice, parsePtDateRange, stripTags, type StoreScraper } from '../build-offer';
import { getJson, getText } from '../http';

const BASE = 'https://www.auchan.pt';
const GRID = `${BASE}/on/demandware.store/Sites-AuchanPT-Site/pt_PT/Search-UpdateGrid`;
const PROMOS = `${BASE}/on/demandware.store/Sites-AuchanPT-Site/pt_PT/Product-IncludePromotions`;
const PAGE_SIZE = 100;
/** Folhetos alimentares que interessam (os outros são tecnologia, brinquedos, etc.). */
const WANTED = /semanal|fim de semana|fim-de-semana|gourmet/i;
const STORE_BRAND = /^(auchan|polegar|mmm|cosmia|actuel|qilive|rik ?& ?rok|in extenso|cultivamos o bom)/i;

export interface AuchanLeaflet {
  title: string;
  from: string;
  to: string;
  productsUrl: string;
}

export function parseLeaflets(html: string, ref = new Date()): AuchanLeaflet[] {
  const out: AuchanLeaflet[] = [];
  for (const block of html.split(/auc-leaflets__item"/).slice(1)) {
    const chunk = block.slice(0, 5000);
    const title = stripTags(/auc-leaflets__item__title">([\s\S]*?)<\/a>/.exec(chunk)?.[1] ?? '');
    const period = stripTags(/auc-leaflets__item__period">([\s\S]*?)<\/div>/.exec(chunk)?.[1] ?? '');
    const dates = parsePtDateRange(period, ref);
    const links = [...chunk.matchAll(/href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    const products = links.find((l) => !/smartviewer/.test(l[1]!) && /produtos/i.test(stripTags(l[2]!)));
    if (!title || !dates || !products) continue;
    out.push({ title, from: dates.from, to: dates.to, productsUrl: new URL(decodeHtml(products[1]!), BASE).href });
  }
  return out;
}

interface Tile {
  pid: string;
  name: string;
  brand: string | null;
  category: string;
  price: number;
  before: number | null;
  url: string;
  image: string | null;
  from: string | null;
  to: string | null;
  measure: string | null;
}

export function parseTiles(html: string): Tile[] {
  const tiles: Tile[] = [];
  for (const t of html.split(/class="product-tile /).slice(1)) {
    const gtmRaw = /data-gtm="([^"]+)"/.exec(t)?.[1];
    if (!gtmRaw) continue;
    let gtm: { name?: string; id?: string; price?: string; brand?: string; category?: string };
    try {
      gtm = JSON.parse(decodeHtml(gtmRaw));
    } catch {
      continue;
    }
    const sales = /class="sales">\s*<span class="value" content="([\d.]+)"/.exec(t)?.[1];
    const price = sales ? parseFloat(sales) : parsePrice(gtm.price);
    if (!price || !gtm.id) continue;
    const strike = /strike-through[^"]*value" content="([\d.]+)"/.exec(t)?.[1];
    // só o preço riscado conta como "antes"; o PVPR é o preço recomendado pela marca
    const before = strike ? parseFloat(strike) : null;
    const href = /class="link" href="([^"]+)"/.exec(t)?.[1];
    const img = /<img[^>]+(?:data-src|src)="([^"]+\/images\/[^"]+)"/.exec(t)?.[1] ?? null;
    const dates = /promotion--pdp__date">\s*de\s*(\d{2})\/(\d{2})\/(\d{4})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
    tiles.push({
      pid: gtm.id,
      name: decodeHtml(gtm.name ?? ''),
      brand: gtm.brand ? decodeHtml(gtm.brand) : null,
      category: decodeHtml(gtm.category ?? ''),
      price,
      before,
      url: href ? new URL(decodeHtml(href), BASE).href : BASE,
      image: img ? decodeHtml(img) : null,
      from: dates ? `${dates[3]}-${dates[2]}-${dates[1]}` : null,
      to: dates ? `${dates[6]}-${dates[5]}-${dates[4]}` : null,
      measure: /price-per-unit">([^<]+)/.exec(t)?.[1] ?? null,
    });
  }
  return tiles;
}

interface PromoInfo {
  mechanic: PromoMechanic | null;
  /** Desconto no carrinho do clube Auchan (%), exige cartão. */
  clubPercent: number | null;
}

export function parsePromoBadge(html: string): PromoInfo {
  const text = stripTags(html);
  if (!text) return { mechanic: null, clubPercent: null };
  const club = /club-promo/.test(html);
  const pct = /-?\s*(\d{1,2})\s*%\s*no carrinho/i.exec(text);
  if (pct && club) return { mechanic: null, clubPercent: +pct[1]! };
  return { mechanic: parsePromoText(text), clubPercent: null };
}

async function fetchPromos(pids: string[]): Promise<Map<string, PromoInfo>> {
  const out = new Map<string, PromoInfo>();
  for (let i = 0; i < pids.length; i += 40) {
    const batch = pids.slice(i, i + 40);
    try {
      const r = await getJson<{ data?: Array<{ productId: string; html: string }> }>(`${PROMOS}?pids=${encodeURIComponent(batch.join('|'))}`);
      for (const d of r.data ?? []) out.set(d.productId, parsePromoBadge(d.html));
    } catch (e) {
      console.warn('  Auchan: selos de promoção falharam neste lote:', (e as Error).message);
    }
  }
  return out;
}

export const auchan: StoreScraper = {
  id: 'auchan',
  name: 'Auchan',
  cardName: 'Cartão Auchan',
  async fetchOffers() {
    const leaflets = parseLeaflets(await getText(`${BASE}/pt/folhetos/`)).filter((l) => WANTED.test(l.title));
    if (leaflets.length === 0) throw new Error('Auchan: nenhum folheto semanal encontrado em /pt/folhetos/');
    const offers: Offer[] = [];
    const seen = new Set<string>();
    for (const lf of leaflets) {
      const page = await getText(lf.productsUrl);
      const cgid = /cgid=([A-Za-z0-9_-]+)/.exec(page)?.[1];
      if (!cgid) {
        console.warn(`  Auchan: sem cgid em ${lf.productsUrl}`);
        continue;
      }
      const tiles: Tile[] = [];
      for (let start = 0; start < 5000; start += PAGE_SIZE) {
        const got = parseTiles(await getText(`${GRID}?cgid=${cgid}&start=${start}&sz=${PAGE_SIZE}`));
        tiles.push(...got);
        if (got.length < PAGE_SIZE) break;
      }
      const promos = await fetchPromos([...new Set(tiles.map((t) => t.pid))]);
      for (const t of tiles) {
        const promo = promos.get(t.pid);
        const club = promo?.clubPercent ?? null;
        const cardPrice = club ? Math.round(t.price * (1 - club / 100) * 100) / 100 : null;
        const o = buildOffer({
          storeId: 'auchan',
          name: titleCase(t.name),
          brand: t.brand ? titleCase(t.brand) : null,
          isStoreBrand: !!t.brand && STORE_BRAND.test(t.brand),
          quantityText: t.name,
          price: cardPrice ?? t.price,
          priceBefore: cardPrice ? t.price : t.before,
          priceNoCard: cardPrice ? t.price : null,
          requiresLoyaltyCard: cardPrice != null,
          promo: cardPrice ? { type: 'percent', value: club! } : (promo?.mechanic ?? null),
          validFrom: t.from ?? lf.from,
          validTo: t.to ?? lf.to,
          imageUrl: t.image,
          sourceUrl: t.url,
          storeCategory: t.category,
        });
        if (o && !seen.has(o.id)) {
          seen.add(o.id);
          offers.push(o);
        }
      }
    }
    return offers;
  },
};
