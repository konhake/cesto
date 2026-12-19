import { describe, expect, it } from 'vitest';
import { amountLabel, amountOf, applyAmount, convertAmount, parseAmount, unitConflict } from './amount';

describe('quantidade escrita no editor', () => {
  it('aceita vírgula ou ponto e espaços', () => {
    expect(parseAmount('1,5', 'kg')).toEqual({ ok: true, value: 1.5 });
    expect(parseAmount('1.5', 'kg')).toEqual({ ok: true, value: 1.5 });
    expect(parseAmount(' 3 ', 'un')).toEqual({ ok: true, value: 3 });
    expect(parseAmount(',5', 'l')).toEqual({ ok: true, value: 0.5 });
  });

  it('recusa com mensagem: vazio, zero, texto, decimais em unidades, demasiadas unidades', () => {
    expect(parseAmount('', 'kg')).toEqual({ ok: false, error: 'Indica a quantidade.' });
    expect(parseAmount(null, 'un')).toMatchObject({ ok: false });
    expect(parseAmount('0', 'kg')).toMatchObject({ ok: false, error: 'A quantidade tem de ser maior que zero.' });
    expect(parseAmount('abc', 'kg')).toMatchObject({ ok: false, error: 'Escreve só o número (ex.: 1,5).' });
    expect(parseAmount('-2', 'kg')).toMatchObject({ ok: false });
    expect(parseAmount('1,5', 'un')).toMatchObject({ ok: false, error: 'Em unidades, usa um número inteiro.' });
    expect(parseAmount('150', 'un')).toMatchObject({ ok: false });
  });

  it('converte g ↔ kg e ml ↔ l; entre dimensões diferentes mantém o número', () => {
    expect(convertAmount(500, 'g', 'kg')).toBe(0.5);
    expect(convertAmount(1.5, 'kg', 'g')).toBe(1500);
    expect(convertAmount(250, 'ml', 'l')).toBe(0.25);
    expect(convertAmount(2, 'l', 'un')).toBe(2);
    expect(convertAmount(3, 'un', 'kg')).toBe(3);
  });

  it('"un" grava contagem (qty) e o resto grava peso/volume (target), nunca undefined', () => {
    expect(applyAmount(3, 'un')).toEqual({ qty: 3, target: null });
    expect(applyAmount(1.5, 'kg')).toEqual({ qty: 1, target: { value: 1.5, unit: 'kg' } });
  });

  it('pão em kg editado para 3 un → mostra "3 un"', () => {
    const before = { qty: 1, target: { value: 1, unit: 'kg' as const } };
    expect(amountOf(before)).toEqual({ value: 1, unit: 'kg' });
    const after = { ...before, ...applyAmount(3, 'un') };
    expect(amountLabel(after)).toBe('3 un');
    expect(amountLabel({ qty: 1, target: { value: 1.5, unit: 'kg' } })).toBe('1,5 kg');
    expect(amountLabel({ qty: 1, target: null })).toBe('');
  });

  it('itens antigos com "3 un" como peso voltam a ser contagem', () => {
    expect(amountOf({ qty: 1, target: { value: 3, unit: 'un' } })).toEqual({ value: 3, unit: 'un' });
  });

  it('avisa quando o produto escolhido não se vende na unidade pedida', () => {
    expect(unitConflict({ unit: 'un' }, 'kg')).toBe('Este produto é vendido à unidade.');
    expect(unitConflict({ unit: 'kg' }, 'l')).toBe('Este produto é vendido ao peso (kg).');
    expect(unitConflict({ unit: 'g' }, 'kg')).toBeNull();
    expect(unitConflict({ unit: 'kg' }, 'un')).toBeNull();
    expect(unitConflict({ unit: null }, 'kg')).toBeNull();
    expect(unitConflict(null, 'kg')).toBeNull();
  });
});
