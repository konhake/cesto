import type { SplitOption, SplitResult } from './compare';

/** Semáforo de "vale a pena ir a mais lojas?". */
export type Light = 'verde' | 'amarelo' | 'vermelho';

export interface SplitVerdict {
  light: Light;
  /** Frase curta: "Compensa", "Poupas pouco", "Não compensa". */
  label: string;
  /** A melhor opção com mais de uma loja (null se não houver nenhuma melhor que a loja única). */
  option: SplitOption | null;
}

/** A partir de quanto (já descontada a deslocação) dizemos que compensa. */
export const WORTH_IT = 2;

/**
 * Diz se repartir as compras compensa, comparando com a melhor loja única.
 * Ter mais itens cobertos conta mais do que o preço (um total sem itens engana).
 */
export function splitVerdict(split: SplitResult): SplitVerdict {
  const single = split.options[0];
  const others = split.options.slice(1);
  if (!single || others.length === 0) return { light: 'vermelho', label: 'Numa só loja já ficas com o melhor preço.', option: null };
  const rec = split.recommended > 0 ? split.options[split.recommended]! : null;
  const best = rec ?? others.reduce((a, b) => (b.netSavings > a.netSavings ? b : a));
  const extra = best.plan.covered - single.plan.covered;
  if (extra > 0) {
    const label = best.plan.missing.length === 0 ? 'Compensa: assim tens tudo.' : `Compensa: encontras mais ${extra} ${extra === 1 ? 'item' : 'itens'}.`;
    return { light: 'verde', label, option: best };
  }
  if (best.netSavings >= WORTH_IT) return { light: 'verde', label: 'Compensa.', option: best };
  if (best.netSavings > 0) return { light: 'amarelo', label: 'Poupas pouco.', option: best };
  return { light: 'vermelho', label: 'Não compensa a deslocação.', option: best };
}

/** A opção para "Uma loja / Duas lojas / Três lojas" (null se essa hipótese não ficar melhor). */
export function optionFor(split: SplitResult, stores: 1 | 2 | 3): SplitOption | null {
  return split.options.find((o) => o.maxStores === stores) ?? null;
}
