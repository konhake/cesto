import { describe, expect, it } from 'vitest';
import { matchGeneral } from './compare';
import { editDistance, searchOffers } from './search';
import { offer } from './test-helpers';

const biju = offer({ storeId: 'aldi', name: 'Pão Biju', price: 0.15, category: 'padaria', quantityValue: 1, unit: 'un' });
const bijou = offer({ storeId: 'lidl', name: 'Pão Bijou Tradicional', price: 0.12, category: 'padaria', quantityValue: 1, unit: 'un' });
const forma = offer({ storeId: 'continente', name: 'Pão de Forma Familiar', price: 1.39, category: 'padaria', quantityValue: 0.6, unit: 'kg' });
const sandwich = offer({ storeId: 'auchan', name: 'Pão Sandwich Integral', price: 1.19, category: 'padaria', quantityValue: 0.5, unit: 'kg' });
const bolo = offer({ storeId: 'pingodoce', name: 'Bolo de Pão de Ló', price: 3.49, category: 'padaria', quantityValue: 0.4, unit: 'kg' });
const iogurte = offer({ storeId: 'aldi', name: 'Iogurte Natural', brand: 'Marca Teste', price: 0.99, category: 'laticinios-ovos', quantityValue: 4, unit: 'un' });
const all = [biju, bijou, forma, sandwich, bolo, iogurte];

const names = (q: string) => searchOffers(q, all).offers.map((o) => o.name);

describe('pesquisa de produtos', () => {
  it.each(['pão biju', 'pao biju', 'PAO-BIJU', 'Pão  Biju', '  pão biju  ', 'bijus', 'pao bij', 'biju pão'])('"%s" encontra o pão biju', (q) => {
    expect(names(q)).toContain('Pão Biju');
  });

  it('sinónimo: "biju" também encontra "bijou" e vice-versa', () => {
    expect(names('pão biju')).toContain('Pão Bijou Tradicional');
    expect(names('bijou')).toContain('Pão Biju');
  });

  it('"pão de forma" e "pão forma" dão o mesmo, e incluem "pão sandwich"', () => {
    expect(names('pão de forma')).toEqual(names('pão forma'));
    expect(names('pão de forma')).toContain('Pão Sandwich Integral');
  });

  it('plural "pães" encontra "pão"', () => {
    expect(names('pães')).toContain('Pão Biju');
  });

  it('erro de escrita: "pao bijuu" sugere "pão biju"', () => {
    const r = searchOffers('pao bijuu', all);
    expect(r.didYouMean).toBe('pão biju');
    expect(r.offers.map((o) => o.name)).toContain('Pão Biju');
  });

  it('pesquisa vazia, só espaços ou caracteres especiais não rebentam', () => {
    for (const q of ['', '   ', '%', '(', '*', '.*', '[a-', '\\']) {
      expect(() => searchOffers(q, all)).not.toThrow();
    }
    expect(searchOffers('', all).offers).toEqual([]);
    expect(searchOffers('   ', all).offers).toEqual([]);
  });

  it('procura também na marca e na categoria, mas o nome vem primeiro', () => {
    expect(names('marca teste')).toEqual(['Iogurte Natural']);
    expect(names('laticínios')).toEqual(['Iogurte Natural']);
  });

  it('relevância: o que começa pela palavra vem antes de onde ela é ingrediente', () => {
    const r = names('pão');
    expect(r.indexOf('Bolo de Pão de Ló')).toBe(r.length - 1);
  });

  it('sem resultados nem correção: lista vazia, sem sugestão', () => {
    expect(searchOffers('trufas brancas', all)).toEqual({ offers: [], didYouMean: null });
  });
});

describe('distância de edição', () => {
  it('conta trocas, inserções e remoções', () => {
    expect(editDistance('biju', 'biju')).toBe(0);
    expect(editDistance('bijuu', 'biju')).toBe(1);
    expect(editDistance('iogrte', 'iogurte')).toBe(1);
    expect(editDistance('abcdef', 'uvwxyz')).toBeGreaterThan(2);
  });
});

describe('itens gerais usam os sinónimos', () => {
  it('"pão de forma" na lista apanha o "Pão Sandwich"', () => {
    const item = { id: 'i', name: 'pão de forma', qty: 1, mode: 'geral' as const, compareBy: 'unit' as const };
    expect(matchGeneral(item, all).map((o) => o.name)).toEqual(expect.arrayContaining(['Pão de Forma Familiar', 'Pão Sandwich Integral']));
  });
});
