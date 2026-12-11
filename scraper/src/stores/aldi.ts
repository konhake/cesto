import type { CategoryId, Offer } from '../../../shared/offer';
import { buildOffer, isoDate, type StoreScraper } from '../build-offer';
import { getText } from '../http';

const PAGE = 'https://www.aldi.pt/oportunidades-da-semana.html';

interface AldiPrice {
  priceValue: number;
  strikePrice?: { strikePriceValue: number };
  basePrice?: Array<{ basePriceValue: number; basePriceScale: string }>;
  priceTagLabels?: Record<string, string>;
  validFrom?: number;
  validUntil?: number;
  validFromLocalDate?: string;
  validUntilLocalDate?: string;
}
interface AldiProduct {
  objectID: string;
  name: string;
  brandName?: string;
  salesUnit?: string;
  productSlug?: string;
  assets?: Array<{ type: string; url: string }>;
  currentPrice?: AldiPrice;
  promotionPrices?: AldiPrice[];
}
interface AldiCategory {
  title: string;
  startDate: string;
  endDate: string;
  content: Array<{ title: string; productIds: string[] }>;
}

/** Categorias da Aldi (caminho da imagem: "06_fresh-meat-fish/06-62_fresh-meat") → as nossas. */
export function aldiCategory(path: string): CategoryId | undefined {
  const [top, sub = ''] = path.split('/');
  const t = top?.slice(0, 2);
  switch (t) {
    case '01': return 'garrafeira';
    case '02': return 'padaria';
    case '03': return 'mercearia';
    case '04': return /cheese/.test(sub) ? 'charcutaria-queijos' : 'laticinios-ovos';
    case '05': return /meat|sausage/.test(sub) ? 'charcutaria-queijos' : 'refeicoes';
    case '06': return /fish|seafood/.test(sub) ? 'peixaria' : 'talho';
    case '07': return 'congelados';
    case '08': return /plants|flowers/.test(sub) ? 'casa-lazer' : 'frutas-legumes';
    case '09': return 'mercearia';
    case '10': return 'bebidas';
    case '11': return 'doces-snacks';
    case '14': return /baby/.test(sub) ? 'bebe' : 'higiene-beleza';
    case '16': return /pet/.test(sub) ? 'animais' : 'limpeza';
    case '12': case '13': case '15': case '17': return 'casa-lazer';
    default: return undefined;
  }
}

function epochToIso(s: number | undefined): string | null {
  return s ? isoDate(new Date(s * 1000)) : null;
}

export function parseAldi(html: string): Offer[] {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('Aldi: __NEXT_DATA__ não encontrado');
  const next = JSON.parse(m[1]!) as { props: { pageProps: { apiData: string } } };
  const api = JSON.parse(next.props.pageProps.apiData) as Array<[string, { res: { algoliaDataMap: Record<string, AldiProduct>; categories: AldiCategory[] } }]>;
  const res = api.find((x) => x[0] === 'OFFER_GET')?.[1].res ?? api[0]?.[1].res;
  if (!res) throw new Error('Aldi: estrutura apiData inesperada');

  // produto → secção ("Frescos", "Carne e Peixe") e período
  const section = new Map<string, { title: string; from: string; to: string }>();
  for (const period of res.categories ?? []) {
    for (const c of period.content ?? []) {
      for (const id of c.productIds ?? []) {
        if (!section.has(id)) section.set(id, { title: c.title, from: period.startDate, to: period.endDate });
      }
    }
  }

  const out: Offer[] = [];
  for (const p of Object.values(res.algoliaDataMap ?? {})) {
    const sec = section.get(p.objectID);
    const prices = p.promotionPrices?.length ? p.promotionPrices : p.currentPrice ? [p.currentPrice] : [];
    const seen = new Set<string>();
    for (const pr of prices) {
      const from = pr.validFromLocalDate ?? epochToIso(pr.validFrom) ?? sec?.from;
      const to = pr.validUntilLocalDate ?? epochToIso(pr.validUntil) ?? sec?.to;
      if (!from || !to || seen.has(from)) continue;
      seen.add(from);
      const label = p.currentPrice?.priceTagLabels ? Object.values(p.currentPrice.priceTagLabels).join(' ') : '';
      const img = p.assets?.find((a) => a.type === 'primary')?.url ?? p.assets?.[0]?.url ?? null;
      // caminho da imagem tem a categoria: /dam/products/08_fruits-vegetables/08-58_fruits/...
      const catPath = img ? (/\/dam\/products\/([^/]+\/[^/]+)/.exec(img)?.[1] ?? '') : '';
      const rawBrand = p.brandName?.trim() || null;
      // As marcas exclusivas da Aldi aparecem com "®" (WORKZONE®, EL HORNO®) ou "Marca Exclusiva ALDI"
      const exclusive = !!rawBrand && (/®/.test(rawBrand) || /marca exclusiva|aldi/i.test(rawBrand));
      const brand = rawBrand ? (/marca exclusiva/i.test(rawBrand) ? 'ALDI' : rawBrand.replace(/®/g, '').trim()) : null;
      const o = buildOffer({
        storeId: 'aldi',
        name: p.name,
        brand,
        isStoreBrand: exclusive,
        quantityText: [p.salesUnit, /pack/i.test(label) ? label : ''].filter(Boolean).join(' '),
        price: pr.priceValue,
        priceBefore: pr.strikePrice?.strikePriceValue ?? null,
        validFrom: from,
        validTo: to,
        imageUrl: img ? img.split('?')[0] + '?width=360&height=360&fit=bounds' : null,
        sourceUrl: p.productSlug ? `https://www.aldi.pt/produto-detalhe/${p.productSlug}.html` : PAGE,
        category: aldiCategory(catPath),
        storeCategory: sec?.title ?? null,
      });
      if (o) out.push(o);
    }
  }
  return out;
}

export const aldi: StoreScraper = {
  id: 'aldi',
  name: 'Aldi',
  cardName: null,
  async fetchOffers() {
    return parseAldi(await getText(PAGE));
  },
};
