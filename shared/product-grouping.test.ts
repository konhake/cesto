import { describe, expect, it } from 'vitest';
import type { Offer } from './offer';
import { buildGroups, groupKey, priceOffer, sectionOf, simpleLabel, topSavings } from './product-grouping';

const NO_CARDS = { cards: new Set<string>(), countVouchers: false };
let n = 0;
/** Ofertas com nomes copiados dos folhetos reais (dez. 2026). */
function offer(p: Partial<Offer> & Pick<Offer, 'storeId' | 'name' | 'category' | 'price'>): Offer {
  return {
    id: `t${++n}`,
    brand: null,
    isStoreBrand: false,
    quantityValue: 1,
    unit: 'kg',
    priceBefore: null,
    priceNoCard: null,
    unitPrice: null,
    promo: null,
    requiresLoyaltyCard: false,
    validFrom: '2026-12-17',
    validTo: '2026-12-23',
    imageUrl: null,
    sourceUrl: 'https://example.com',
    ean: null,
    ...p,
  };
}
const groupOf = (offers: Offer[], name: string) => buildGroups(offers, NO_CARDS).find((g) => g.variants.some((v) => v.offer.name === name))!;

describe('agrupamento: junta o mesmo tipo de produto em lojas diferentes', () => {
  it('kiwi em duas lojas: comparado por €/kg, com a diferença', () => {
    const offers = [
      offer({ storeId: 'lidl', name: 'Kiwi Nacional', category: 'frutas-legumes', price: 2.39 }),
      offer({ storeId: 'continente', name: 'Kiwi', category: 'frutas-legumes', price: 2.79 }),
    ];
    const g = groupOf(offers, 'Kiwi');
    expect(g.compared).toBe(true);
    expect(g.stores.map((s) => s.storeId)).toEqual(['lidl', 'continente']);
    expect(g.stores[1]!.diff).toBe(0.4);
    expect(g.dim).toBe('kg');
    expect(g.section).toBe('fruta');
  });

  it('não mistura kiwi com sumo/iogurte de kiwi, nem kiwi amarelo com kiwi', () => {
    const k = offer({ storeId: 'lidl', name: 'Kiwi Nacional', category: 'frutas-legumes', price: 2.39 });
    expect(groupKey(k)).not.toBe(groupKey(offer({ storeId: 'continente', name: 'Sumo de Kiwi', category: 'frutas-legumes', price: 2 })));
    expect(groupKey(k)).not.toBe(groupKey(offer({ storeId: 'lidl', name: 'Kiwi Amarelo Nacional', category: 'frutas-legumes', price: 3.59, quantityValue: 750, unit: 'g' })));
    const iog = offer({ storeId: 'auchan', name: 'Iogurte Bifidus Activia Morango Kiwi 000% 8x155g', brand: 'Activia', category: 'laticinios-ovos', price: 3.89, quantityValue: 1240, unit: 'g' });
    expect(groupKey(iog)).not.toContain('frutas');
  });

  it('banana: uma palavra chega na fruta; nas outras secções é vago demais', () => {
    expect(groupKey(offer({ storeId: 'lidl', name: 'Banana', category: 'frutas-legumes', price: 0.99 }))).toBe('frutas-legumes|kg|banana');
    expect(groupKey(offer({ storeId: 'aldi', name: 'Chips de Banana', brand: "TRADER JOE'S", category: 'doces-snacks', price: 1.69, quantityValue: 150, unit: 'g' }))).toBe('doces-snacks|kg|banana chips');
    expect(groupKey(offer({ storeId: 'lidl', name: 'Chocolate', category: 'doces-snacks', price: 1.99, quantityValue: 100, unit: 'g' }))).toBeNull();
  });

  it('leite meio-gordo de marcas e tamanhos diferentes junta-se; condensado e sem lactose ficam à parte', () => {
    const offers = [
      offer({ storeId: 'aldi', name: 'Leite Meio-gordo', brand: 'VIGOR', category: 'laticinios-ovos', price: 1, quantityValue: 1, unit: 'l' }),
      offer({ storeId: 'lidl', name: 'Leite Meio-gordo', brand: 'Mimosa', category: 'laticinios-ovos', price: 6.89, quantityValue: 8, unit: 'l' }),
      offer({ storeId: 'pingodoce', name: 'Leite Condensado Tradicional', category: 'laticinios-ovos', price: 2.28, quantityValue: 370, unit: 'g' }),
      offer({ storeId: 'continente', name: 'Leite Meio-Gordo sem Lactose', brand: 'Mimosa', category: 'laticinios-ovos', price: 1.19, quantityValue: 1, unit: 'l' }),
    ];
    const g = groupOf(offers, 'Leite Meio-gordo');
    expect(g.compared).toBe(true);
    expect(g.variants).toHaveLength(2);
    expect(g.stores[0]!.storeId).toBe('lidl'); // 0,86 €/l no pack de 8 L
    expect(g.stores[0]!.best.unitPrice).toBe(0.86);
    expect(g.label).toBe('Leite Meio-gordo');
    expect(groupOf(offers, 'Leite Meio-Gordo sem Lactose').compared).toBe(false);
  });

  it('ovos: de galinha ≠ de codorniz ≠ ovos moles', () => {
    const galinha = groupKey(offer({ storeId: 'lidl', name: 'Ovos M/L Galinhas Criadas no Solo', category: 'laticinios-ovos', price: 4.99, quantityValue: 24, unit: 'un' }));
    const codorniz = groupKey(offer({ storeId: 'lidl', name: 'Ovos de Codorniz', brand: 'Deluxe', isStoreBrand: true, category: 'laticinios-ovos', price: 1.85, quantityValue: 18, unit: 'un' }));
    const moles = groupKey(offer({ storeId: 'aldi', name: 'Ovos Moles de Aveiro', category: 'padaria', price: 3.79, quantityValue: 150, unit: 'g' }));
    expect(new Set([galinha, codorniz, moles]).size).toBe(3);
  });

  it('pão de forma: "S/ Côdea" = "sem Côdea" entre lojas; com côdea fica à parte', () => {
    const offers = [
      offer({ storeId: 'auchan', name: 'Pão de Forma S/ Codea Panrico Especial Torradas 450g', brand: 'Panrico', category: 'padaria', price: 1.99, quantityValue: 450, unit: 'g' }),
      offer({ storeId: 'continente', name: 'Pão de Forma sem Côdea Especial Torradas Bimbo', brand: 'Bimbo', category: 'padaria', price: 1.69, quantityValue: 450, unit: 'g' }),
      offer({ storeId: 'continente', name: 'Pão de Forma com Côdea Especial Torradas Bimbo', brand: 'Bimbo', category: 'padaria', price: 1.99, quantityValue: 700, unit: 'g' }),
    ];
    const g = groupOf(offers, 'Pão de Forma sem Côdea Especial Torradas Bimbo');
    expect(g.compared).toBe(true);
    expect(g.stores.map((s) => s.storeId)).toEqual(['continente', 'auchan']);
    expect(groupOf(offers, 'Pão de Forma com Côdea Especial Torradas Bimbo').compared).toBe(false);
  });

  it('pizza: sabores diferentes não se juntam; "Pizza Gourmet" sozinha é vaga', () => {
    const bbq = offer({ storeId: 'lidl', name: 'Pizza Barbecue', brand: 'Chef Select', isStoreBrand: true, category: 'congelados', price: 2.3, quantityValue: 415, unit: 'g' });
    const pep = offer({ storeId: 'lidl', name: 'Pizza Pepperoni Salame', brand: 'Dr. Oetker', category: 'congelados', price: 3.79, quantityValue: 320, unit: 'g' });
    expect(groupKey(bbq)).not.toBe(groupKey(pep));
    expect(groupKey(offer({ storeId: 'aldi', name: 'Pizza Gourmet', brand: 'SPECIAL', category: 'congelados', price: 3.79, quantityValue: 360, unit: 'g' }))).toBeNull();
  });

  it('detergente: roupa ≠ loiça; sem quantidade não se compara', () => {
    const roupa = offer({ storeId: 'auchan', name: 'Detergente Roupa Máquina Líquido Xau Sabão Natural 52doses', brand: 'Xau', category: 'limpeza', price: 6.99, quantityValue: 52, unit: 'un' });
    const loica = offer({ storeId: 'auchan', name: 'Detergente Loiça Máquina Fairy Platinum Plus Limao 71 Doses', brand: 'Fairy', category: 'limpeza', price: 17.99, quantityValue: 71, unit: 'un' });
    expect(groupKey(roupa)).not.toBe(groupKey(loica));
    expect(groupKey(offer({ storeId: 'auchan', name: 'Detergente Roupa Máquina Liquído Surf Lavanda 110d', brand: 'Surf', category: 'limpeza', price: 12.99, quantityValue: null, unit: null }))).toBeNull();
  });

  it('a marca só sai do nome quando não é o produto ("Nestum com Chocolate")', () => {
    expect(groupKey(offer({ storeId: 'pingodoce', name: 'Nestum com Chocolate', brand: 'Nestum', category: 'mercearia', price: 2.69, quantityValue: 300, unit: 'g' }))).toBe('mercearia|kg|chocolate nestum');
  });

  it('preços demasiado diferentes (> 3×) não se apresentam como o mesmo produto', () => {
    const offers = [
      offer({ storeId: 'lidl', name: 'Camarão Cozido', category: 'peixaria', price: 5 }),
      offer({ storeId: 'continente', name: 'Camarão Cozido', category: 'peixaria', price: 19 }),
    ];
    expect(buildGroups(offers, NO_CARDS).every((g) => !g.compared)).toBe(true);
  });

  it('vinhos não se agrupam (castas e idades diferentes)', () => {
    expect(groupKey(offer({ storeId: 'lidl', name: 'Vinho Tinto Douro', category: 'garrafeira', price: 4.49, quantityValue: 0.75, unit: 'l' }))).toBeNull();
  });
});

describe('preço efetivo com promoções', () => {
  it('leve 3 pague 2: preço por unidade ao levar 3', () => {
    const p = priceOffer(offer({ storeId: 'lidl', name: 'Iogurte Grego', category: 'laticinios-ovos', price: 3, quantityValue: 500, unit: 'g', promo: { type: 'multibuy', buy: 3, pay: 2 } }), NO_CARDS)!;
    expect(p.price).toBe(2);
    expect(p.unitPrice).toBe(4);
    expect(p.note).toBe('ao levar 3');
  });

  it('2.ª unidade a -50%: 75% do preço ao levar 2', () => {
    const p = priceOffer(offer({ storeId: 'pingodoce', name: 'Azeite Virgem Extra', category: 'mercearia', price: 8, quantityValue: 1, unit: 'l', promo: { type: 'nthPercent', n: 2, value: 50 } }), NO_CARDS)!;
    expect(p.price).toBe(6);
    expect(p.note).toBe('ao levar 2');
  });

  it('desconto em percentagem já está no preço; sem condição', () => {
    const p = priceOffer(offer({ storeId: 'lidl', name: 'Kiwi Nacional', category: 'frutas-legumes', price: 2.39, promo: { type: 'percent', value: 29 } }), NO_CARDS)!;
    expect(p).toMatchObject({ price: 2.39, take: 1, note: null });
  });

  it('preço com cartão: sem o cartão conta o preço normal', () => {
    const o = offer({ storeId: 'continente', name: 'Kiwi', category: 'frutas-legumes', price: 1.99, requiresLoyaltyCard: true, priceNoCard: 2.79 });
    expect(priceOffer(o, NO_CARDS)!.price).toBe(2.79);
    expect(priceOffer(o, { cards: new Set(['continente']), countVouchers: false })!.price).toBe(1.99);
  });
});

describe('secções e destaques', () => {
  it('categorias vão para as secções da página', () => {
    expect(sectionOf('talho')).toBe('carne');
    expect(sectionOf('garrafeira')).toBe('bebidas');
    expect(sectionOf('limpeza')).toBe('casa');
    expect(sectionOf('qualquer')).toBe('outros');
  });

  it('nome simples sem marca nem tamanho', () => {
    expect(simpleLabel(offer({ storeId: 'auchan', name: 'Iogurte Liquido Yopro Banana 300g', brand: 'Yopro', category: 'laticinios-ovos', price: 1.79 }))).toBe('Iogurte Liquido Banana');
    expect(simpleLabel(offer({ storeId: 'pingodoce', name: 'Fraldas Sensitive T4 9-14kg', category: 'bebe', price: 17.99 }))).toBe('Fraldas Sensitive T4');
  });

  it('melhores poupanças: primeiro as maiores diferenças entre lojas', () => {
    const offers = [
      offer({ storeId: 'lidl', name: 'Kiwi Nacional', category: 'frutas-legumes', price: 2.39 }),
      offer({ storeId: 'continente', name: 'Kiwi', category: 'frutas-legumes', price: 2.79 }),
      offer({ storeId: 'aldi', name: 'Fraldinha de Bovino', category: 'talho', price: 13.99 }),
      offer({ storeId: 'continente', name: 'Fraldinha de Bovino', category: 'talho', price: 18.99 }),
      offer({ storeId: 'auchan', name: 'Sabonete Líquido', category: 'higiene-beleza', price: 1, priceBefore: 2, quantityValue: 0.5, unit: 'l' }),
    ];
    const top = topSavings(buildGroups(offers, NO_CARDS), 3);
    expect(top.map((g) => g.label)).toEqual(['Fraldinha de Bovino', 'Kiwi', 'Sabonete Líquido']);
    expect(top[0]!.saving).toBe(5);
  });
});
