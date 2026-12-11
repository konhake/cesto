import { describe, expect, it } from 'vitest';
import { costForQuantity, parsePromoText, shelfPrice } from './promo';
import { offer } from './test-helpers';

const opts = { cards: new Set<string>(), countVouchers: false };

describe('costForQuantity', () => {
  it('sem promoção: preço × quantidade', () => {
    expect(costForQuantity(offer({ storeId: 'a', name: 'x', price: 1.29 }), 3, opts)?.total).toBe(3.87);
  });

  it('leve 3 pague 2 com 3 unidades', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 2, promo: { type: 'multibuy', buy: 3, pay: 2 } });
    expect(costForQuantity(o, 3, opts)).toMatchObject({ units: 3, total: 4 });
  });

  it('leve 3 pague 2 com 2 unidades: leva a 3.ª grátis', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 2, promo: { type: 'multibuy', buy: 3, pay: 2 } });
    const c = costForQuantity(o, 2, opts)!;
    expect(c.units).toBe(3);
    expect(c.total).toBe(4);
    expect(c.note).toContain('leva 3');
  });

  it('leve 3 pague 2 com 1 unidade: não aplica', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 2, promo: { type: 'multibuy', buy: 3, pay: 2 } });
    expect(costForQuantity(o, 1, opts)).toMatchObject({ units: 1, total: 2 });
  });

  it('leve 3 pague 2 com 5 unidades: 1 grupo + 2 soltas, ou 6 por 4', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 1, promo: { type: 'multibuy', buy: 3, pay: 2 } });
    // 5 → 2 + 2 = 4 €; 6 → 4 € → leva 6
    expect(costForQuantity(o, 5, opts)).toMatchObject({ units: 6, total: 4 });
  });

  it('2.ª unidade a 50%', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 4, promo: { type: 'nthPercent', n: 2, value: 50 } });
    expect(costForQuantity(o, 1, opts)?.total).toBe(4);
    expect(costForQuantity(o, 1, opts)?.note).toContain('Com mais 1');
    expect(costForQuantity(o, 2, opts)?.total).toBe(6);
    expect(costForQuantity(o, 3, opts)?.total).toBe(10);
  });

  it('vale não desconta por defeito, desconta com o interruptor', () => {
    const o = offer({ storeId: 'a', name: 'x', price: 10, promo: { type: 'voucher', value: 2.5 } });
    expect(costForQuantity(o, 2, opts)).toMatchObject({ total: 20, voucherBack: 5 });
    expect(costForQuantity(o, 2, { ...opts, countVouchers: true })?.total).toBe(15);
  });

  it('preço com cartão só se tiver o cartão', () => {
    const o = offer({ storeId: 'lidl', name: 'x', price: 1.5, priceNoCard: 2, requiresLoyaltyCard: true });
    expect(shelfPrice(o, opts)).toBe(2);
    expect(shelfPrice(o, { ...opts, cards: new Set(['lidl']) })).toBe(1.5);
    const semAlternativa = offer({ storeId: 'lidl', name: 'x', price: 1.5, requiresLoyaltyCard: true });
    expect(costForQuantity(semAlternativa, 1, opts)).toBeNull();
  });
});

describe('parsePromoText', () => {
  it('reconhece mecânicas comuns', () => {
    expect(parsePromoText('Leve 3 Pague 2')).toEqual({ type: 'multibuy', buy: 3, pay: 2 });
    expect(parsePromoText('2+1 Grátis')).toEqual({ type: 'multibuy', buy: 3, pay: 2 });
    expect(parsePromoText('2.ª unidade -50%')).toEqual({ type: 'nthPercent', n: 2, value: 50 });
    expect(parsePromoText('Desconto Imediato: 25%')).toEqual({ type: 'percent', value: 25 });
    expect(parsePromoText('-30%')).toEqual({ type: 'percent', value: 30 });
    expect(parsePromoText(null)).toBeNull();
  });
});
