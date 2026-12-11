/** Corre um scraper e mostra um resumo, sem escrever dados. Uso: npx tsx scraper/src/try.ts aldi */
import { scrapers } from './stores';
import { requestsMade } from './http';

const id = process.argv[2];
const s = scrapers.find((x) => x.id === id);
if (!s) {
  console.error('Lojas:', scrapers.map((x) => x.id).join(', '));
  process.exit(1);
}
const t0 = Date.now();
const offers = await s.fetchOffers();
const cats: Record<string, number> = {};
for (const o of offers) cats[o.category] = (cats[o.category] ?? 0) + 1;
console.log(`${s.name}: ${offers.length} ofertas em ${((Date.now() - t0) / 1000).toFixed(0)} s, ${requestsMade()} pedidos`);
console.log('categorias', cats);
console.log('sem quantidade', offers.filter((o) => o.quantityValue == null).length, '| com preço antes', offers.filter((o) => o.priceBefore).length, '| com cartão', offers.filter((o) => o.requiresLoyaltyCard).length, '| marca branca', offers.filter((o) => o.isStoreBrand).length);
const step = Math.max(1, Math.floor(offers.length / 8));
for (let i = 0; i < offers.length; i += step) {
  const o = offers[i]!;
  console.log(`- ${o.name} | ${o.brand ?? '-'} | ${o.quantityValue ?? '?'} ${o.unit ?? ''} | ${o.price} € (antes ${o.priceBefore ?? '-'}) | ${o.unitPrice ?? '-'} €/base | ${o.category} | ${o.validFrom}→${o.validTo} | promo ${JSON.stringify(o.promo)}${o.requiresLoyaltyCard ? ' | cartão (sem: ' + o.priceNoCard + ')' : ''}`);
}
