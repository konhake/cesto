import { describe, expect, it } from 'vitest';
import { bestSplit, type CompareContext, type ListItem, quoteItem, singleStoreTotals, sizeSanity, matchGeneral, weekWindow, validInWeek } from './compare';
import { offer } from './test-helpers';

const price = { cards: new Set<string>(), countVouchers: false };

function item(name: string, extra: Partial<ListItem> = {}): ListItem {
  return { id: name, name, qty: 1, mode: 'geral', compareBy: 'package', ...extra };
}

function ctx(offers: ReturnType<typeof offer>[], storeIds = ['A', 'B', 'C']): CompareContext {
  return { offers, storeIds, price };
}

describe('repartição por lojas', () => {
  it('1 loja claramente melhor', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Leite', price: 0.8 }),
      offer({ storeId: 'A', name: 'Arroz', price: 1.0 }),
      offer({ storeId: 'B', name: 'Leite', price: 1.0 }),
      offer({ storeId: 'B', name: 'Arroz', price: 1.2 }),
    ];
    const c = ctx(offers, ['A', 'B']);
    const quotes = [item('leite'), item('arroz')].map((i) => quoteItem(i, c));
    const single = singleStoreTotals(quotes, ['A', 'B']);
    expect(single[0]!.storeId).toBe('A');
    expect(single[0]!.plan.total).toBe(1.8);
    const split = bestSplit(quotes, ['A', 'B'], 2, 3);
    expect(split.options[split.recommended]!.plan.storeCount).toBe(1);
    expect(split.options).toHaveLength(1); // usar B não acrescenta nada: não aparece como opção
  });

  it('2 lojas compensa', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Bacalhau', price: 10 }),
      offer({ storeId: 'A', name: 'Azeite', price: 12 }),
      offer({ storeId: 'B', name: 'Bacalhau', price: 18 }),
      offer({ storeId: 'B', name: 'Azeite', price: 6 }),
    ];
    const c = ctx(offers, ['A', 'B']);
    const quotes = [item('bacalhau'), item('azeite')].map((i) => quoteItem(i, c));
    const split = bestSplit(quotes, ['A', 'B'], 2, 3);
    // 1 loja: A = 22; 2 lojas: 10 + 6 = 16 → poupa 6, líquido 3
    expect(split.options[0]!.plan.total).toBe(22);
    expect(split.options[1]!.plan.total).toBe(16);
    expect(split.options[1]!.netSavings).toBe(3);
    expect(split.recommended).toBe(1);
  });

  it('2 lojas não compensa por causa do custo extra', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Bacalhau', price: 10 }),
      offer({ storeId: 'A', name: 'Azeite', price: 7 }),
      offer({ storeId: 'B', name: 'Bacalhau', price: 18 }),
      offer({ storeId: 'B', name: 'Azeite', price: 6 }),
    ];
    const c = ctx(offers, ['A', 'B']);
    const quotes = [item('bacalhau'), item('azeite')].map((i) => quoteItem(i, c));
    const split = bestSplit(quotes, ['A', 'B'], 2, 3);
    expect(split.options[1]!.savings).toBe(1);
    expect(split.options[1]!.netSavings).toBe(-2);
    expect(split.recommended).toBe(0);
  });

  it('item sem preço fica de fora e não soma', () => {
    const offers = [offer({ storeId: 'A', name: 'Leite', price: 1 })];
    const c = ctx(offers, ['A', 'B']);
    const quotes = [item('leite'), item('trufas brancas')].map((i) => quoteItem(i, c));
    expect(quotes[1]!.best.size).toBe(0);
    const single = singleStoreTotals(quotes, ['A', 'B']);
    expect(single).toHaveLength(1);
    expect(single[0]!.plan.total).toBe(1);
    expect(single[0]!.plan.missing.map((m) => m.name)).toEqual(['trufas brancas']);
    expect(single[0]!.coversAll).toBe(false);
  });

  it('loja que não cobre tudo: cobertura primeiro', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Leite', price: 0.5 }),
      offer({ storeId: 'B', name: 'Leite', price: 1 }),
      offer({ storeId: 'B', name: 'Pão', price: 1 }),
    ];
    const c = ctx(offers, ['A', 'B']);
    const quotes = [item('leite'), item('pao')].map((i) => quoteItem(i, c));
    const single = singleStoreTotals(quotes, ['A', 'B']);
    expect(single[0]!.storeId).toBe('B');
    expect(single[1]!.plan.missing).toHaveLength(1);
  });
});

describe('itens específicos', () => {
  const pinnedOffer = offer({
    id: 'pd-1',
    storeId: 'A',
    name: 'Pizza Margarita',
    brand: 'Marca A',
    isStoreBrand: true,
    category: 'congelados',
    quantityValue: 350,
    unit: 'g',
    price: 2.5,
  });
  const pinned = {
    offerId: 'pd-1',
    storeId: 'A',
    name: 'Pizza Margarita',
    brand: 'Marca A',
    isStoreBrand: true,
    category: 'congelados' as const,
    quantityValue: 350,
    unit: 'g' as const,
    ean: null,
  };

  it('sem equivalente noutra loja: só conta a loja original', () => {
    const offers = [pinnedOffer, offer({ storeId: 'B', name: 'Gelado de Baunilha', category: 'congelados', price: 2, isStoreBrand: true, quantityValue: 500, unit: 'g' })];
    const q = quoteItem(item('pizza', { mode: 'especifico', pinned }), ctx(offers, ['A', 'B']));
    expect([...q.best.keys()]).toEqual(['A']);
    expect(q.proposals).toHaveLength(0);
  });

  it('propõe equivalente de marca branca e só conta depois de aceite', () => {
    const eq = offer({ id: 'b-9', storeId: 'B', name: 'Pizza Margarita Pedra', category: 'congelados', price: 2, isStoreBrand: true, brand: 'Marca B', quantityValue: 400, unit: 'g' });
    const offers = [pinnedOffer, eq];
    const it1 = item('pizza', { mode: 'especifico', pinned });
    const q1 = quoteItem(it1, ctx(offers, ['A', 'B']));
    expect(q1.best.has('B')).toBe(false);
    expect(q1.proposals.map((p) => p.offer.id)).toEqual(['b-9']);
    const q2 = quoteItem({ ...it1, acceptedEquivalents: ['b-9'] }, ctx(offers, ['A', 'B']));
    expect(q2.best.get('B')?.kind).toBe('equivalente');
    const q3 = quoteItem({ ...it1, ignoredEquivalents: ['b-9'] }, ctx(offers, ['A', 'B']));
    expect(q3.proposals).toHaveLength(0);
  });
});

describe('itens gerais', () => {
  it('compara por preço unitário (350 g vs 400 g)', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Pizza Fiambre', price: 2.79, quantityValue: 350, unit: 'g' }),
      offer({ storeId: 'A', name: 'Pizza 4 Queijos', price: 3.0, quantityValue: 400, unit: 'g' }),
    ];
    const q = quoteItem(item('pizza', { compareBy: 'unit' }), ctx(offers, ['A']));
    expect(q.best.get('A')!.offer.name).toBe('Pizza 4 Queijos');
    expect(q.best.get('A')!.reason).toContain('por kg');
  });

  it('por embalagem escolhe a mais barata', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Pizza Fiambre', price: 2.79, quantityValue: 350, unit: 'g' }),
      offer({ storeId: 'A', name: 'Pizza 4 Queijos', price: 3.0, quantityValue: 400, unit: 'g' }),
    ];
    const q = quoteItem(item('pizza', { compareBy: 'package' }), ctx(offers, ['A']));
    expect(q.best.get('A')!.offer.name).toBe('Pizza Fiambre');
  });

  it('filtro de tamanho exclui o pack de 10 kg', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Arroz Agulha', price: 1.2, quantityValue: 1, unit: 'kg' }),
      offer({ storeId: 'A', name: 'Arroz Carolino', price: 1.3, quantityValue: 1, unit: 'kg' }),
      offer({ storeId: 'B', name: 'Arroz Agulha', price: 1.1, quantityValue: 1, unit: 'kg' }),
      offer({ storeId: 'B', name: 'Arroz Agulha Saco', price: 7.9, quantityValue: 10, unit: 'kg' }),
    ];
    const it1 = item('arroz', { compareBy: 'unit' });
    const kept = sizeSanity(it1, matchGeneral(it1, offers));
    expect(kept.map((o) => o.quantityValue)).not.toContain(10);
  });

  it('com peso pretendido calcula embalagens necessárias', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Batata', price: 1.0, quantityValue: 1, unit: 'kg' }),
      offer({ storeId: 'B', name: 'Batata', price: 3.5, quantityValue: 3, unit: 'kg' }),
    ];
    const q = quoteItem(item('batata', { compareBy: 'unit', target: { value: 3, unit: 'kg' } }), ctx(offers, ['A', 'B']));
    expect(q.best.get('A')!.cost).toMatchObject({ units: 3, total: 3 });
    expect(q.best.get('B')!.cost).toMatchObject({ units: 1, total: 3.5 });
  });

  it('marca branca e plural', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Pizzas Mini', price: 1, isStoreBrand: false }),
      offer({ storeId: 'A', name: 'Pizza Pingo', price: 2, isStoreBrand: true }),
    ];
    const q = quoteItem(item('Pizza', { filters: { storeBrandOnly: true } }), ctx(offers, ['A']));
    expect(q.best.get('A')!.offer.name).toBe('Pizza Pingo');
    const q2 = quoteItem(item('pizzas'), ctx(offers, ['A']));
    expect(q2.alternatives.get('A')).toHaveLength(2);
  });

  it('"leite" escolhe leite e não chocolate de leite', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Leite UHT Meio Gordo 1l', quantityValue: 1, unit: 'l', price: 0.85 }),
      offer({ storeId: 'A', name: 'Leite Magro 1l', quantityValue: 1, unit: 'l', price: 0.82 }),
      offer({ storeId: 'B', name: 'Leite Meio Gordo 1l', quantityValue: 1, unit: 'l', price: 0.89 }),
      offer({ storeId: 'B', name: 'Leite Condensado 387g', quantityValue: 387, unit: 'g', price: 2.24 }),
      offer({ storeId: 'B', name: 'Chocolate de Leite 100g', quantityValue: 100, unit: 'g', price: 0.99 }),
      offer({ storeId: 'B', name: 'Bombons de Chocolate de Leite 200g', quantityValue: 200, unit: 'g', price: 2.49 }),
      offer({ storeId: 'B', name: 'Bolachas de Leite 200g', quantityValue: 200, unit: 'g', price: 0.79 }),
      offer({ storeId: 'B', name: 'Tablete Chocolate de Leite 150g', quantityValue: 150, unit: 'g', price: 1.49 }),
    ];
    const q = quoteItem(item('leite', { compareBy: 'unit' }), ctx(offers, ['A', 'B']));
    expect(q.best.get('B')!.offer.name).toBe('Leite Meio Gordo 1l');
    expect(q.alternatives.get('B')).toHaveLength(1);
  });

  it('"para pizza" não conta como pizza', () => {
    const offers = [
      offer({ storeId: 'A', name: 'Farinha Nacional P/pizzas 1kg', price: 1 }),
      offer({ storeId: 'A', name: 'Detergente para Loiça', price: 2 }),
    ];
    expect(matchGeneral(item('pizza'), offers)).toHaveLength(0);
    expect(matchGeneral(item('farinha'), offers)).toHaveLength(1);
    expect(matchGeneral(item('detergente loiça'), offers)).toHaveLength(1);
  });
});

describe('validade', () => {
  it('janela desta semana e da próxima', () => {
    const thu = new Date(2026, 11, 10); // quinta 10/12/2026
    expect(weekWindow('esta', thu)).toEqual({ from: '2026-12-10', to: '2026-12-13' });
    expect(weekWindow('proxima', thu)).toEqual({ from: '2026-12-14', to: '2026-12-20' });
    const o = offer({ storeId: 'A', name: 'x', price: 1, validFrom: '2026-12-14', validTo: '2026-12-20' });
    expect(validInWeek(o, weekWindow('esta', thu))).toBe(false);
    expect(validInWeek(o, weekWindow('proxima', thu))).toBe(true);
  });
});
