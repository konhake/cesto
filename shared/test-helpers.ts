import type { Offer } from './offer';
import { computeUnitPrice } from './quantity';

let n = 0;
/** Oferta de teste (dados fictícios). */
export function offer(p: Partial<Offer> & Pick<Offer, 'storeId' | 'name' | 'price'>): Offer {
  const q = p.quantityValue != null && p.unit ? { value: p.quantityValue, unit: p.unit } : null;
  return {
    id: p.id ?? `t${++n}`,
    brand: null,
    isStoreBrand: false,
    category: 'mercearia',
    quantityValue: null,
    unit: null,
    priceBefore: null,
    priceNoCard: null,
    unitPrice: computeUnitPrice(p.price, q),
    promo: null,
    requiresLoyaltyCard: false,
    validFrom: '2026-12-07',
    validTo: '2026-12-13',
    imageUrl: null,
    sourceUrl: 'https://exemplo.test',
    ean: null,
    ...p,
  };
}
