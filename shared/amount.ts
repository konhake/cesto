/**
 * Quantidade de um item da lista, como o utilizador a escreve: "3 un", "1,5 kg", "500 g".
 * Em "un" conta-se embalagens/peças (fica em `qty`); nas outras unidades é o peso ou volume
 * total pretendido (fica em `target`).
 */
import type { ListItem, PinnedProduct } from './compare';
import type { Unit } from './offer';

export const AMOUNT_UNITS: readonly Unit[] = ['un', 'kg', 'g', 'l', 'ml'];
export const MAX_UN = 99;

/** Passo dos botões − / + em cada unidade. */
export const AMOUNT_STEP: Record<Unit, number> = { un: 1, kg: 0.5, g: 100, l: 0.5, ml: 100 };

export type AmountCheck = { ok: true; value: number } | { ok: false; error: string };

/** Lê "1,5", "1.5", " 3 " → número, com mensagem curta quando não serve. */
export function parseAmount(text: string | number | null | undefined, unit: Unit): AmountCheck {
  const s = String(text ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  if (!s) return { ok: false, error: 'Indica a quantidade.' };
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return { ok: false, error: 'Escreve só o número (ex.: 1,5).' };
  const value = Number(s);
  if (!(value > 0)) return { ok: false, error: 'A quantidade tem de ser maior que zero.' };
  if (unit === 'un') {
    if (!Number.isInteger(value)) return { ok: false, error: 'Em unidades, usa um número inteiro.' };
    if (value > MAX_UN) return { ok: false, error: `No máximo ${MAX_UN} unidades.` };
  }
  if (value > 100_000) return { ok: false, error: 'Esse número parece grande demais.' };
  return { ok: true, value };
}

/** Converte ao mudar de unidade quando faz sentido (g ↔ kg, ml ↔ l); senão mantém o número. */
export function convertAmount(value: number, from: Unit, to: Unit): number {
  const f = (from === 'g' && to === 'kg') || (from === 'ml' && to === 'l') ? 1 / 1000 : (from === 'kg' && to === 'g') || (from === 'l' && to === 'ml') ? 1000 : 1;
  return Math.round(value * f * 1000) / 1000;
}

/** Quantidade atual de um item, para o editor. */
export function amountOf(item: Pick<ListItem, 'qty' | 'target'>): { value: number; unit: Unit } {
  if (item.target && item.target.value > 0) {
    // versões antigas guardavam "3 un" como peso; volta a ser contagem
    if (item.target.unit === 'un') return { value: Math.max(1, Math.round(item.target.value)), unit: 'un' };
    return { value: item.target.value, unit: item.target.unit };
  }
  return { value: Math.max(1, Math.round(item.qty || 1)), unit: 'un' };
}

/** O que gravar no item para esta quantidade (nunca `undefined`). */
export function applyAmount(value: number, unit: Unit): Pick<ListItem, 'qty' | 'target'> {
  if (unit === 'un') return { qty: Math.min(MAX_UN, Math.max(1, Math.round(value))), target: null };
  return { qty: 1, target: { value, unit } };
}

/** 1.5 → "1,5" */
export function formatAmount(value: number): string {
  return String(Math.round(value * 1000) / 1000).replace('.', ',');
}

/** Texto curto para a lista: "3 un", "1,5 kg"; vazio para 1 unidade. */
export function amountLabel(item: Pick<ListItem, 'qty' | 'target'>): string {
  const a = amountOf(item);
  if (a.unit === 'un') return a.value > 1 ? `${a.value} un` : '';
  return `${formatAmount(a.value)} ${a.unit === 'l' ? 'L' : a.unit}`;
}

const BASE: Record<Unit, 'kg' | 'l' | 'un'> = { g: 'kg', kg: 'kg', ml: 'l', l: 'l', un: 'un' };
const SOLD: Record<'kg' | 'l' | 'un', string> = { kg: 'ao peso (kg)', l: 'ao litro', un: 'à unidade' };

/**
 * Aviso quando o produto escolhido não se vende na unidade pedida (ex.: pedir 2 kg de
 * um produto vendido à unidade). Em "un" conta-se embalagens, por isso serve sempre.
 */
export function unitConflict(pinned: Pick<PinnedProduct, 'unit'> | null | undefined, unit: Unit): string | null {
  if (!pinned?.unit || unit === 'un') return null;
  const have = BASE[pinned.unit];
  if (have === BASE[unit]) return null;
  return `Este produto é vendido ${SOLD[have]}.`;
}
