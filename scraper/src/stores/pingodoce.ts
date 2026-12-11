import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Offer } from '../../../shared/offer';
import { parseQuantity } from '../../../shared/quantity';
import { titleCase } from '../../../shared/text';
import { buildOffer, decodeHtml, parsePtDateRange, stripTags, type StoreScraper } from '../build-offer';
import { CACHE_DIR, getText, mapLimit } from '../http';
import { readIpaperFlyer } from '../ipaper';

const BASE = 'https://www.pingodoce.pt';
const STORE_BRAND = /^(pingo doce|pd|nossa peixaria|nosso talho|comida fresca|amanhecer|bem estar|pura vida|go active)$/i;
const CACHE_FILE = join(CACHE_DIR, 'pingodoce-produtos.json');
const CACHE_DAYS = 30;

/** Folhetos semanais do continente (lojas grandes + fim de semana), sem Madeira/Açores. */
export function pickFlyers(html: string): string[] {
  const out = new Set<string>();
  for (const m of html.matchAll(/https:\/\/folhetos\.pingodoce\.pt\/\d{4}\/(poupe-esta-semana|poupe-este-fim-de-semana)\/([a-z0-9-]+)\/[A-Za-z0-9-]+\/?/g)) {
    const region = m[2]!;
    if (/madeira|acores/.test(region)) continue;
    out.add(m[0].replace(/\/?$/, '/'));
  }
  // Se houver "lojas-grandes" e "continental" na mesma semana, ficar só com lojas grandes
  const list = [...out];
  return list.filter((u) => !(/poupe-esta-semana\/continental\//.test(u) && list.some((v) => /continental-lojas-grandes/.test(v))));
}

interface ProductInfo {
  name: string;
  brand: string | null;
  image: string | null;
  url: string;
  category: string;
  unitText: string;
  fetchedAt: number;
}

export function parseProductPage(html: string): Omit<ProductInfo, 'fetchedAt'> | null {
  const name = stripTags(/class="product-name"[^>]*>([^<]*)</.exec(html)?.[1] ?? '');
  if (!name) return null;
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? '';
  const ld = /"@type":"Product"[\s\S]*?"image":\["([^"]+)"/.exec(html)?.[1] ?? null;
  // /home/produtos/congelados/peixe-marisco-e-carne/peixe-congelado/<slug>.html → categorias
  const path = canonical.replace(/^\/home\/produtos\//, '').split('/').slice(0, -1).join(' / ');
  return {
    name,
    brand: stripTags(/class="product-brand"[^>]*>([^<]*)</.exec(html)?.[1] ?? '') || null,
    image: ld ? ld.replace(/\?.*$/, '') + '?sw=360&sh=360' : null,
    url: canonical ? new URL(decodeHtml(canonical), BASE).href : BASE,
    category: path.replace(/-/g, ' '),
    unitText: stripTags(/class="product-unit-measure"[^>]*>([^<]*)</.exec(html)?.[1] ?? ''),
  };
}

function loadCache(): Record<string, ProductInfo> {
  if (!existsSync(CACHE_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Record<string, ProductInfo>;
  } catch {
    return {};
  }
}

export const pingodoce: StoreScraper = {
  id: 'pingodoce',
  name: 'Pingo Doce',
  cardName: 'Poupa Mais',
  async fetchOffers() {
    const flyers = pickFlyers(await getText(`${BASE}/folhetos/`));
    if (flyers.length === 0) throw new Error('Pingo Doce: nenhum folheto semanal em /folhetos/');
    const cache = loadCache();
    const fresh = Date.now() - CACHE_DAYS * 86400_000;
    const items: Array<{ pid: string; name: string; price: number; from: string; to: string; flyer: string }> = [];
    for (const f of flyers) {
      let fl;
      try {
        fl = await readIpaperFlyer(f);
      } catch (e) {
        console.warn(`  Pingo Doce: ${(e as Error).message}, ignorado`);
        continue;
      }
      const desc = /<meta name="description" content="([^"]+)"/.exec(fl.html)?.[1] ?? '';
      const dates = parsePtDateRange(decodeHtml(desc));
      if (!dates) {
        console.warn(`  Pingo Doce: sem datas em ${f}, ignorado`);
        continue;
      }
      console.log(`  Pingo Doce: ${f} → ${fl.products.length} produtos (${dates.from} a ${dates.to})`);
      for (const p of fl.products) if (p.price) items.push({ pid: p.productId, name: p.name, price: p.price, from: dates.from, to: dates.to, flyer: f });
    }
    if (items.length === 0) throw new Error('Pingo Doce: nenhum folheto com produtos');
    // Informação estável do produto (nome limpo, marca, imagem, categoria) com cache de 30 dias
    const missing = [...new Set(items.map((i) => i.pid))].filter((pid) => !(cache[pid] && cache[pid].fetchedAt > fresh));
    console.log(`  Pingo Doce: ${missing.length} páginas de produto por ler (resto em cache)`);
    let done = 0;
    await mapLimit(missing, 2, async (pid) => {
      try {
        const info = parseProductPage(await getText(`${BASE}/home/produtos/x-${pid}.html`));
        if (info) cache[pid] = { ...info, fetchedAt: Date.now() };
      } catch {
        /* fica só com o nome do folheto */
      }
      if (++done % 200 === 0) writeFileSync(CACHE_FILE, JSON.stringify(cache));
    });
    writeFileSync(CACHE_FILE, JSON.stringify(cache));

    const out: Offer[] = [];
    const seen = new Set<string>();
    for (const it of items) {
      const info = cache[it.pid];
      // a quantidade vem do nome interno ("... 400G", "12X100G") ou da página ("0.4 Kg | 10,48 €/Kg")
      const q = parseQuantity(it.name) ?? parseQuantity(info?.unitText.split('|')[0]);
      const o = buildOffer({
        storeId: 'pingodoce',
        name: info?.name ?? titleCase(it.name),
        brand: info?.brand ?? null,
        isStoreBrand: !!info?.brand && STORE_BRAND.test(info.brand.trim()),
        quantity: q,
        price: it.price,
        validFrom: it.from,
        validTo: it.to,
        imageUrl: info?.image ?? null,
        sourceUrl: info?.url ?? it.flyer,
        storeCategory: info?.category ?? null,
      });
      if (o && !seen.has(o.id)) {
        seen.add(o.id);
        out.push(o);
      }
    }
    return out;
  },
};
