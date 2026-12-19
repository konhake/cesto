import { describe, expect, it } from 'vitest';
import { basketOptions, bestOptionId, basketPlan, basketSummary, itemFromOffers, itemMatchesGroup, storeAssignments } from './basket';
import { type CompareContext, type ListItem, quoteItem } from './compare';
import type { Offer } from './offer';
import { buildGroups } from './product-grouping';

let n = 0;
function offer(p: Partial<Offer> & Pick<Offer, 'storeId' | 'name' | 'category' | 'price'>): Offer {
  return {
    id: `b${++n}`, brand: null, isStoreBrand: false, quantityValue: 1, unit: 'kg', priceBefore: null, priceNoCard: null, unitPrice: null,
    promo: null, requiresLoyaltyCard: false, validFrom: '2026-12-17', validTo: '2026-12-23', imageUrl: null, sourceUrl: 'https://example.com', ean: null, ...p,
  };
}
const STORES = ['lidl', 'aldi', 'continente'];
const OFFERS = [
  offer({ storeId: 'lidl', name: 'Kiwi Nacional', category: 'frutas-legumes', price: 2.39 }),
  offer({ storeId: 'continente', name: 'Kiwi', category: 'frutas-legumes', price: 2.79 }),
  offer({ storeId: 'aldi', name: 'Leite Meio-gordo', brand: 'VIGOR', category: 'laticinios-ovos', price: 1, quantityValue: 1, unit: 'l' }),
  offer({ storeId: 'lidl', name: 'Leite Meio-gordo', brand: 'Mimosa', category: 'laticinios-ovos', price: 6.89, quantityValue: 8, unit: 'l' }),
  offer({ storeId: 'continente', name: 'Leite Meio-gordo', brand: 'Mimosa', category: 'laticinios-ovos', price: 1.2, quantityValue: 1, unit: 'l' }),
  offer({ storeId: 'aldi', name: 'Pão de Forma sem Côdea', category: 'padaria', price: 1.29, quantityValue: 450, unit: 'g' }),
  offer({ storeId: 'continente', name: 'Pão de Forma sem Côdea Bimbo', brand: 'Bimbo', category: 'padaria', price: 1.69, quantityValue: 450, unit: 'g' }),
];
const ctx: CompareContext = { offers: OFFERS, storeIds: STORES, price: { cards: new Set(), countVouchers: false } };
const groups = buildGroups(OFFERS, ctx.price);
const group = (label: string) => groups.find((g) => g.label === label)!;
const item = (p: Partial<ListItem> & { name: string }, id: string): ListItem => ({ id, qty: 1, mode: 'geral', compareBy: 'unit', ...p });
const quotes = (items: ListItem[]) => items.map((i) => quoteItem(i, ctx));

describe('adicionar ao cesto a partir das Ofertas', () => {
  it('grupo comparado: "qualquer um" deste tipo, na loja escolhida', () => {
    const it1 = itemFromOffers(group('Kiwi'), 'continente', 2);
    // 2 × 1 kg: guarda "2 kg" para comparar a mesma quantidade em todas as lojas
    expect(it1).toMatchObject({ name: 'Kiwi', qty: 1, target: { value: 2, unit: 'kg' }, mode: 'geral', filters: { group: 'frutas-legumes|kg|kiwi', store: 'continente' } });
    const full = item(it1, 'k');
    expect(itemMatchesGroup(full, group('Kiwi'))).toBe(true);
    expect(itemMatchesGroup(full, group('Leite Meio-gordo'))).toBe(false);
  });

  it('variante concreta ("Ver outras opções"): esse produto, nessa loja', () => {
    const g = group('Leite Meio-gordo');
    const v = g.variants.find((x) => x.offer.storeId === 'continente')!.offer;
    const it1 = itemFromOffers(g, 'continente', 1, v);
    expect(it1).toMatchObject({ mode: 'especifico', pinned: { offerId: v.id, storeId: 'continente' }, filters: { store: 'continente' } });
    expect(itemMatchesGroup(item(it1, 'x'), g)).toBe(true);
  });

  it('o grupo compara todos os tamanhos (o pack de 8 L entra) por €/l', () => {
    const q = quoteItem(item(itemFromOffers(group('Leite Meio-gordo'), 'lidl', 1), 'l'), ctx);
    expect([...q.best.keys()].sort()).toEqual(['aldi', 'continente', 'lidl']);
  });

  it('quantidade fica entre 1 e 99', () => {
    expect(itemFromOffers(group('Kiwi'), 'lidl', 0).target).toEqual({ value: 1, unit: 'kg' });
    expect(itemFromOffers(group('Kiwi'), 'lidl', 500).target).toEqual({ value: 99, unit: 'kg' });
  });

  it('2 L de leite: no Lidl conta um pack de 8 L, não dois', () => {
    const q = quoteItem(item(itemFromOffers(group('Leite Meio-gordo'), 'aldi', 2), 'l2'), ctx);
    expect(q.best.get('aldi')!.cost.total).toBe(2);
    expect(q.best.get('lidl')!.cost.total).toBe(6.89);
  });
});

describe('o cesto por loja', () => {
  const kiwi = item(itemFromOffers(group('Kiwi'), 'continente', 1), 'kiwi');
  const leite = item(itemFromOffers(group('Leite Meio-gordo'), 'aldi', 2), 'leite');
  const pao = item({ name: 'pão de forma sem côdea' }, 'pao');
  const papel = item({ name: 'papel de cozinha' }, 'papel');

  it('cada item fica na loja escolhida; sem loja escolhida vai para a mais barata; sem preço fica de fora', () => {
    const b = basketPlan(quotes([kiwi, leite, pao, papel]));
    const where = storeAssignments(b);
    expect(where.get('kiwi')).toBe('continente'); // escolhido, apesar de o Lidl ser mais barato
    expect(where.get('leite')).toBe('aldi');
    expect(where.get('pao')).toBe('aldi');
    expect(b.missing.map((i) => i.id)).toEqual(['papel']);
    expect(b.total).toBe(2.79 + 2 + 1.29);
    expect(b.storeCount).toBe(2);
  });

  it('se a loja escolhida deixou de ter o produto, vai para a mais barata e avisa', () => {
    const k = item({ ...itemFromOffers(group('Kiwi'), 'continente', 1), filters: { group: 'frutas-legumes|kg|kiwi', store: 'aldi' } }, 'k2');
    const b = basketPlan(quotes([k]));
    expect(storeAssignments(b).get('k2')).toBe('lidl');
    expect(b.moved).toEqual(['k2']);
  });

  it('resumo: poupança face à loja única mais cara que tem tudo', () => {
    const qs = quotes([kiwi, leite]);
    const b = basketPlan(qs);
    const s = basketSummary(b, qs, STORES);
    expect(s.total).toBe(4.79);
    // Lidl: 2,39 + pack de 8 L (6,89) = 9,28 · Continente: 2,79 + 2 × 1,20 = 5,19
    expect(s.worstStore).toBe('lidl');
    expect(s.savingsVsWorst).toBe(4.49);
  });

  it('alternativas: duas lojas únicas e repartir; escolher move os itens', () => {
    const qs = quotes([kiwi, leite, pao]);
    const opts = basketOptions(qs, STORES, 0);
    expect(opts.map((o) => o.kind)).toEqual(['uma', 'uma', 'repartir']);
    const rep = opts.find((o) => o.kind === 'repartir')!;
    expect(rep.stores.sort()).toEqual(['aldi', 'lidl']);
    const moves = storeAssignments(rep.plan);
    expect(moves.get('kiwi')).toBe('lidl');
    // depois de "mover", o cesto segue as novas lojas
    const movedItems = [kiwi, leite, pao].map((i) => ({ ...i, filters: { ...i.filters, store: moves.get(i.id) ?? null } }));
    expect(basketPlan(quotes(movedItems)).total).toBe(rep.plan.total);
  });

  it('melhor opção: repartir só ganha se compensar a ida a mais uma loja', () => {
    const qs = quotes([kiwi, leite, pao]);
    expect(bestOptionId(basketOptions(qs, STORES, 0), 0)).toBe('repartir');
    expect(bestOptionId(basketOptions(qs, STORES, 50), 50)).toMatch(/^uma:/);
  });

  it('o custo por loja extra entra na poupança de repartir', () => {
    const qs = quotes([kiwi, leite, pao]);
    const cheap = basketOptions(qs, STORES, 0).find((o) => o.kind === 'repartir')!;
    const costly = basketOptions(qs, STORES, 5).find((o) => o.kind === 'repartir')!;
    expect(costly.netSavings).toBeLessThan(cheap.netSavings);
  });
});
