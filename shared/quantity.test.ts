import { describe, expect, it } from 'vitest';
import { computeUnitPrice, parseQuantity } from './quantity';

describe('parseQuantity', () => {
  const cases: Array<[string, number, string] | [string, null]> = [
    ['2x125g', 250, 'g'],
    ['6 un', 6, 'un'],
    ['1,5 L', 1.5, 'l'],
    ['500 gr', 500, 'g'],
    ['2 un x 275 gr (550 gr)', 550, 'g'],
    ['Lava Tudo Brilhante 1.100ml', 1100, 'ml'],
    ['Camarão 20/30 0,5 kg', 0.5, 'kg'],
    ['Emb. 500 g', 500, 'g'],
    ['Emb. 4,5 kg; 1 kg = 0.84', 4.5, 'kg'],
    ['Vendido ao kg', 1, 'kg'],
    ['Cada emb. 1 L', 1, 'l'],
    ['VINHO TINTO CABEÇA DE TOIRO 0.75L', 0.75, 'l'],
    ['ACTIMEL DEFESAS LIQ MORANGO 12X100G', 1200, 'g'],
    ['Leite UHT pack 8 x 1 L', 8, 'l'],
    ['emb. 240 gr (1 un)', 240, 'g'],
    ['Unidade - 200 g', 200, 'g'],
    ['150 g embalagem - 150 g', 150, 'g'],
    ['Whisky 70cl', 700, 'ml'],
    ['Cerveja 6x33cl', 1980, 'ml'],
    ['BLOCO SANITÁRIO 2X50G', 100, 'g'],
    ['DETERGENTE ROUPA 100 DOSES', 100, 'un'],
    ['Cápsulas pack 72caps', 72, 'un'],
    ['FEIJÃO FRADE 410G', 410, 'g'],
    ['Quant. Mínima = 2,65 kg', 2.65, 'kg'],
    ['Ovos pack de 40', 40, 'un'],
    ['Pizza Margarita', null],
    ['', null],
  ];
  for (const c of cases) {
    it(`"${c[0]}"`, () => {
      const q = parseQuantity(c[0]);
      if (c[1] === null) expect(q).toBeNull();
      else expect(q).toEqual({ value: c[1], unit: c[2] });
    });
  }
});

describe('computeUnitPrice', () => {
  it('€/kg a partir de gramas', () => {
    expect(computeUnitPrice(2.79, { value: 350, unit: 'g' })).toBe(7.97);
    expect(computeUnitPrice(3.19, { value: 400, unit: 'g' })).toBe(7.98);
  });
  it('€/l a partir de ml', () => {
    expect(computeUnitPrice(1.59, { value: 1750, unit: 'ml' })).toBe(0.91);
  });
  it('€/un', () => {
    expect(computeUnitPrice(7.99, { value: 40, unit: 'un' })).toBe(0.2);
  });
  it('kg e l diretos', () => {
    expect(computeUnitPrice(3.79, { value: 4.5, unit: 'kg' })).toBe(0.84);
    expect(computeUnitPrice(6.79, { value: 8, unit: 'l' })).toBe(0.85);
  });
  it('null sem quantidade ou preço', () => {
    expect(computeUnitPrice(1, null)).toBeNull();
    expect(computeUnitPrice(0, { value: 1, unit: 'kg' })).toBeNull();
  });
});
