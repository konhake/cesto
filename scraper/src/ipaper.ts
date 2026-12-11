/** Leitura dos "enrichments" de folhetos iPaper (Continente, Pingo Doce). */
import { getJson, getText } from './http';

export interface IpaperProduct {
  productId: string;
  name: string;
  price: number | null;
  pageIndex: number;
}

export interface IpaperFlyer {
  url: string;
  html: string;
  products: IpaperProduct[];
}

interface Enrichment {
  productId?: string;
  name?: string;
  price?: number;
  pageIndex?: number;
}

/** O HTML do folheto traz os URLs (assinados, de curta duração) dos blocos JSON de produtos. */
export function enrichmentUrls(html: string): string[] {
  const urls = [...html.matchAll(/https:\/\/cdn\.ipaper\.io\/[^"'\s]*?Page\d+-\d+\.json[^"'\s]*/g)].map((m) => m[0].replace(/\\u0026/g, '&'));
  return [...new Set(urls)];
}

export async function readIpaperFlyer(url: string): Promise<IpaperFlyer> {
  const html = await getText(url);
  const urls = enrichmentUrls(html);
  if (urls.length === 0) throw new Error(`iPaper: sem blocos de produtos em ${url}`);
  const byId = new Map<string, IpaperProduct>();
  for (const u of urls) {
    const j = await getJson<{ enrichments?: Enrichment[] }>(u, { ttlMs: 0 });
    for (const e of j.enrichments ?? []) {
      if (!e.productId || byId.has(e.productId)) continue;
      byId.set(e.productId, {
        productId: String(e.productId),
        name: (e.name ?? '').trim(),
        price: typeof e.price === 'number' && e.price > 0 ? e.price : null,
        pageIndex: e.pageIndex ?? 0,
      });
    }
  }
  return { url, html, products: [...byId.values()] };
}
