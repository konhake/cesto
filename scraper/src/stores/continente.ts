import type { Offer, PromoMechanic } from '../../../shared/offer';
import type { Quantity } from '../../../shared/quantity';
import { parsePromoText } from '../../../shared/promo';
import { parseQuantity } from '../../../shared/quantity';
import { buildOffer, currentWeek, decodeHtml, isoDate, parsePrice, stripTags, type StoreScraper } from '../build-offer';
import { getText, mapLimit } from '../http';
import { readIpaperFlyer } from '../ipaper';

const BASE = 'https://www.continente.pt';
const STORE_BRAND = /^continente( |$)|^cnt\b|^é\b|^e\.? continente/i;

/** Folhetos do Continente continental (semanal e fim de semana), sem Madeira/Açores/Bom Dia. */
export function pickFlyers(html: string): string[] {
  const links = [...html.matchAll(/https:\/\/folhetos\.continente\.pt\/\d{4}\/\d{2}\/([a-z0-9-]+)\/?"/g)];
  const out = new Set<string>();
  for (const m of links) {
    const slug = m[1]!;
    if (/mad|acores|açores|cbd|bom-dia|online/.test(slug)) continue;
    if (/^semanal-\d+/.test(slug) || /^fim-de-semana/.test(slug)) out.add(m[0].replace(/"$/, '').replace(/\/?$/, '/'));
  }
  return [...out];
}

export interface ContinenteProduct {
  name: string;
  brand: string | null;
  ean: string | null;
  image: string | null;
  url: string;
  price: number;
  priceBefore: number | null;
  quantity: Quantity | null;
  promo: PromoMechanic | null;
  voucherPercent: number | null;
  validTo: string | null;
  category: string;
}

/** Lê a página de produto do Continente. */
export function parseProductPage(html: string, url: string): ContinenteProduct | null {
  const ldRaw = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]!).find((s) => /"@type"\s*:\s*"Product"/.test(s));
  if (!ldRaw) return null;
  let ld: { name?: string; brand?: { name?: string }; gtin13?: string; image?: string[]; offers?: { price?: string; priceValidUntil?: string; url?: string } };
  try {
    ld = JSON.parse(ldRaw);
  } catch {
    return null;
  }
  const pi = html.indexOf('js-product-price');
  const priceBlock = pi >= 0 ? html.slice(pi, pi + 2500) : '';
  const primaryRaw = stripTags(/pwc-tile--price-primary">([\s\S]*?)<\/span>\s*<\/span>/.exec(priceBlock)?.[1] ?? /pwc-tile--price-primary">([\s\S]*?)<\/span>/.exec(priceBlock)?.[1] ?? '');
  const secondaryRaw = stripTags(/pwc-tile--price-secondary[^"]*">([\s\S]*?)<\/div>/.exec(priceBlock)?.[1] ?? '');
  const listRaw = stripTags(/<div class="list[^"]*">([\s\S]*?)<\/div>/.exec(priceBlock)?.[1] ?? '');
  const ldPrice = parsePrice(ld.offers?.price);
  const primary = parsePrice(primaryRaw) ?? ldPrice;
  if (!primary) return null;
  // "PVPR" é o preço recomendado pela marca, não o preço anterior da loja: não conta como "antes"
  const before = /pvpr/i.test(listRaw) ? null : parsePrice(listRaw);
  const unitText = stripTags(/ct-pdp--unit[^"]*">([\s\S]*?)<\/span>/.exec(html)?.[1] ?? '');

  let price = primary;
  let quantity: Quantity | null;
  if (/\/\s*kg/i.test(primaryRaw)) {
    // vendido ao peso: preço por kg
    quantity = { value: 1, unit: 'kg' };
  } else if (/\/\s*l\b/i.test(primaryRaw)) {
    quantity = { value: 1, unit: 'l' };
  } else {
    quantity = parseQuantity(unitText) ?? parseQuantity(ld.name);
    // "emb. 240 gr" mas o preço secundário confirma €/kg; sem quantidade, deduzir do preço secundário
    if (!quantity) {
      const sec = /([\d.,]+)\s*€?\s*\/\s*(kg|l|un)/i.exec(secondaryRaw.replace(/&euro;/g, '€'));
      const per = sec ? parsePrice(sec[1]) : null;
      if (per && per > 0 && sec) {
        const amount = Math.round((price / per) * 1000) / 1000;
        quantity = sec[2]!.toLowerCase() === 'un' ? { value: Math.round(amount), unit: 'un' } : { value: amount, unit: sec[2]!.toLowerCase() === 'kg' ? 'kg' : 'l' };
      }
    }
  }

  // selo de promoção: alt="Desconto Imediato: 25%", "PVP Recomendado: 13,09€/un", "Desconto em Cartão: 50%"
  const bi = html.indexOf('ct-product-tile-badge--promotional');
  const badgeAlt = bi >= 0 ? decodeHtml(/alt="([^"]*)"/.exec(html.slice(bi, bi + 1500))?.[1] ?? '') : '';
  let promo: PromoMechanic | null = null;
  let voucherPercent: number | null = null;
  if (badgeAlt) {
    const pct = /(\d{1,3})\s*%/.exec(badgeAlt);
    if (/cart[aã]o|saldo|vale/i.test(badgeAlt) && pct) voucherPercent = +pct[1]!;
    else if (!/pvp recomendado/i.test(badgeAlt)) promo = parsePromoText(badgeAlt);
  }
  const cats = [...html.matchAll(/item_category\d?&quot;:&quot;([^&]*)&quot;/g)].slice(0, 4).map((m) => decodeHtml(m[1]!));
  return {
    name: decodeHtml(ld.name ?? '').trim(),
    brand: ld.brand?.name ? decodeHtml(ld.brand.name) : null,
    ean: ld.gtin13 ?? null,
    image: ld.image?.[0]?.replace(/\?.*$/, '?sw=360&sh=360') ?? null,
    url: ld.offers?.url ?? url,
    price,
    priceBefore: before && before > price ? before : null,
    quantity,
    promo,
    voucherPercent,
    validTo: ld.offers?.priceValidUntil ?? null,
    category: cats.join(' / '),
  };
}

export const continente: StoreScraper = {
  id: 'continente',
  name: 'Continente',
  cardName: 'Cartão Continente',
  async fetchOffers() {
    const flyers = pickFlyers(await getText(`${BASE}/folhetos/`));
    if (flyers.length === 0) throw new Error('Continente: nenhum folheto semanal em /folhetos/');
    const ids = new Set<string>();
    for (const f of flyers) {
      try {
        const fl = await readIpaperFlyer(f);
        for (const p of fl.products) ids.add(p.productId);
        console.log(`  Continente: ${f} → ${fl.products.length} produtos`);
      } catch (e) {
        console.warn(`  Continente: ${(e as Error).message}, ignorado`);
      }
    }
    if (ids.size === 0) throw new Error('Continente: nenhum folheto com produtos');
    const today = isoDate(new Date());
    const weekEnd = currentWeek().to;
    let failed = 0;
    // As páginas são servidas a 1 pedido/s (rate limit do domínio); 2 em paralelo só sobrepõe a espera.
    const results = await mapLimit([...ids], 2, async (pid) => {
      try {
        const html = await getText(`${BASE}/produto/x-${pid}.html`);
        return parseProductPage(html, `${BASE}/produto/x-${pid}.html`);
      } catch {
        failed++;
        return null;
      }
    });
    if (failed) console.warn(`  Continente: ${failed} páginas de produto falharam`);
    const out: Offer[] = [];
    for (const p of results) {
      if (!p) continue;
      const validTo = p.validTo && p.validTo >= today ? p.validTo : weekEnd;
      const o = buildOffer({
        storeId: 'continente',
        name: p.name,
        brand: p.brand,
        isStoreBrand: !!p.brand && STORE_BRAND.test(p.brand),
        quantity: p.quantity,
        price: p.price,
        priceBefore: p.priceBefore,
        promo: p.voucherPercent ? { type: 'voucher', value: Math.round(p.price * p.voucherPercent) / 100 } : p.promo,
        validFrom: today,
        validTo,
        imageUrl: p.image,
        sourceUrl: p.url,
        ean: p.ean,
        storeCategory: p.category,
      });
      if (o) out.push(o);
    }
    return out;
  },
};
