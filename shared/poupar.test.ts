import { describe, expect, it } from 'vitest';
import type { Plan, SplitOption, SplitResult } from './compare';
import { optionFor, splitVerdict } from './poupar';

const plan = (total: number, covered: number, storeCount: number): Plan => ({ stores: [], total, covered, missing: [], storeCount });
const opt = (maxStores: number, p: Plan, savings: number, netSavings: number): SplitOption => ({ maxStores, plan: p, savings, netSavings });

describe('semáforo do Poupar', () => {
  it('sem opções com mais lojas: vermelho e sem opção', () => {
    const s: SplitResult = { options: [opt(1, plan(20, 5, 1), 0, 0)], recommended: 0 };
    expect(splitVerdict(s)).toMatchObject({ light: 'vermelho', option: null });
  });

  it('poupança líquida grande: verde', () => {
    const s: SplitResult = { options: [opt(1, plan(30, 5, 1), 0, 0), opt(2, plan(25, 5, 2), 5, 3)], recommended: 1 };
    expect(splitVerdict(s)).toMatchObject({ light: 'verde', label: 'Compensa.' });
  });

  it('poupança pequena: amarelo; negativa: vermelho (mas mostra quanto)', () => {
    const pouco: SplitResult = { options: [opt(1, plan(30, 5, 1), 0, 0), opt(2, plan(28, 5, 2), 2, 0.5)], recommended: 1 };
    expect(splitVerdict(pouco).light).toBe('amarelo');
    const nada: SplitResult = { options: [opt(1, plan(30, 5, 1), 0, 0), opt(2, plan(29.5, 5, 2), 0.5, -0.5)], recommended: 0 };
    const v = splitVerdict(nada);
    expect(v.light).toBe('vermelho');
    expect(v.option?.maxStores).toBe(2);
  });

  it('mais itens encontrados conta mais do que o preço', () => {
    const s: SplitResult = { options: [opt(1, plan(20, 4, 1), 0, 0), opt(2, plan(24, 6, 2), -4, -5)], recommended: 1 };
    expect(splitVerdict(s)).toMatchObject({ light: 'verde', label: 'Compensa: assim tens tudo.' });
    const ainda: SplitResult = { options: [opt(1, plan(20, 4, 1), 0, 0), opt(2, { ...plan(24, 6, 2), missing: [{ id: 'x', name: 'x' } as never] }, -4, -5)], recommended: 1 };
    expect(splitVerdict(ainda).label).toBe('Compensa: encontras mais 2 itens.');
  });

  it('escolhe a opção pelo nº de lojas; null quando essa hipótese não existe', () => {
    const s: SplitResult = { options: [opt(1, plan(30, 5, 1), 0, 0), opt(3, plan(25, 5, 3), 5, 3)], recommended: 1 };
    expect(optionFor(s, 1)?.plan.total).toBe(30);
    expect(optionFor(s, 2)).toBeNull();
    expect(optionFor(s, 3)?.plan.total).toBe(25);
  });
});
