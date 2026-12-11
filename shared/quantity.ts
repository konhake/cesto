import type { Unit } from './offer';

export interface Quantity {
  value: number;
  unit: Unit;
}

const UNIT_ALIASES: Record<string, { unit: Unit; factor: number }> = {
  g: { unit: 'g', factor: 1 },
  gr: { unit: 'g', factor: 1 },
  grs: { unit: 'g', factor: 1 },
  grama: { unit: 'g', factor: 1 },
  gramas: { unit: 'g', factor: 1 },
  kg: { unit: 'kg', factor: 1 },
  kgs: { unit: 'kg', factor: 1 },
  quilo: { unit: 'kg', factor: 1 },
  ml: { unit: 'ml', factor: 1 },
  cl: { unit: 'ml', factor: 10 },
  dl: { unit: 'ml', factor: 100 },
  l: { unit: 'l', factor: 1 },
  lt: { unit: 'l', factor: 1 },
  lts: { unit: 'l', factor: 1 },
  litro: { unit: 'l', factor: 1 },
  litros: { unit: 'l', factor: 1 },
  un: { unit: 'un', factor: 1 },
  und: { unit: 'un', factor: 1 },
  unid: { unit: 'un', factor: 1 },
  unidade: { unit: 'un', factor: 1 },
  unidades: { unit: 'un', factor: 1 },
  uni: { unit: 'un', factor: 1 },
  doses: { unit: 'un', factor: 1 },
  dose: { unit: 'un', factor: 1 },
  caps: { unit: 'un', factor: 1 },
  capsulas: { unit: 'un', factor: 1 },
  saquetas: { unit: 'un', factor: 1 },
  rolos: { unit: 'un', factor: 1 },
  ovos: { unit: 'un', factor: 1 },
};

const UNIT_RE = 'kgs?|quilo|grs?|gramas?|g|ml|cl|dl|lts?|litros?|l|unidades?|unid|und|uni|un|doses?|caps|capsulas|saquetas|rolos|ovos';
const NUM = '\\d+(?:[.,]\\d+)?';

function num(s: string): number {
  return parseFloat(s.replace(',', '.'));
}

function strip(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Extrai a quantidade total de um texto de embalagem/nome.
 * "2x125g" → 250 g · "6 un" → 6 un · "1,5 L" → 1.5 l · "500 gr" → 500 g ·
 * "Vendido ao kg" → 1 kg · "70cl" → 700 ml · "pack 8 x 1 L" → 8 l.
 * Ignora a parte depois de "=" (preço de referência: "1 kg = 3.78").
 */
export function parseQuantity(input: string | null | undefined): Quantity | null {
  if (!input) return null;
  let s = strip(input);
  // "1 kg = 3.78" ou "(1 kg = 4,95)" são preços de referência, não a embalagem
  s = s.replace(new RegExp(`\\(?\\s*1\\s*(kg|l|lt|un)\\s*=\\s*${NUM}\\s*\\)?`, 'g'), ' ');
  // calibres ("camarão 20/30") não são quantidades
  s = s.replace(/\b\d+\s*\/\s*\d+\b/g, ' ');
  // separador de milhares: "1.100ml" → 1100 ml
  s = s.replace(/\b(\d{1,2})\.(\d{3})\s*(ml|g|gr)\b/g, '$1$2 $3');

  // Multiplicador: "2x125g", "12 x 100 g", "pack 8 x 1 l", "6x33cl", "2 un x 275 gr"
  const multi = new RegExp(`(\\d+)\\s*(?:un|unid|unidades)?\\s*x\\s*(${NUM})\\s*(${UNIT_RE})\\b`).exec(s);
  if (multi) {
    const count = parseInt(multi[1]!, 10);
    const q = make(num(multi[2]!), multi[3]!);
    if (q && count > 0 && count < 1000) return { value: round(q.value * count), unit: q.unit };
  }
  // "125g x 2"
  const multiAfter = new RegExp(`(${NUM})\\s*(${UNIT_RE})\\s*x\\s*(\\d+)\\b`).exec(s);
  if (multiAfter) {
    const q = make(num(multiAfter[1]!), multiAfter[2]!);
    const count = parseInt(multiAfter[3]!, 10);
    if (q && q.unit !== 'un' && count > 0 && count < 1000) return { value: round(q.value * count), unit: q.unit };
  }

  // Peso/volume explícito tem prioridade sobre contagens ("emb. 240 gr (1 un)")
  const all = [...s.matchAll(new RegExp(`(?:^|[^\\d.,])(${NUM})\\s*(${UNIT_RE})(?![a-z])`, 'g'))];
  const parsed = all.map((m) => make(num(m[1]!), m[2]!)).filter((q): q is Quantity => q !== null);
  const measure = parsed.find((q) => q.unit !== 'un');
  if (measure) return measure;
  const count = parsed.find((q) => q.unit === 'un');
  if (count) return count;

  // "Vendido ao kg", "ao kg", "por kg", "kg - ..." (granel)
  if (/\b(ao|por|o)\s+(kg|quilo)\b/.test(s) || /^\s*kg\b/.test(s) || /\bgranel\b/.test(s)) return { value: 1, unit: 'kg' };
  if (/\b(ao|por)\s+(litro|l)\b/.test(s)) return { value: 1, unit: 'l' };
  // "pack de 40", "embalagem de 6"
  const pack = /\b(pack|emb\.?|embalagem|conjunto|caixa)\s*(de\s*)?(\d+)\b(?!\s*[.,]?\d)/.exec(s);
  if (pack) return { value: parseInt(pack[3]!, 10), unit: 'un' };
  if (/\b(cada|unidade|unid|un)\b/.test(s)) return { value: 1, unit: 'un' };
  return null;
}

function make(value: number, unitRaw: string): Quantity | null {
  const a = UNIT_ALIASES[unitRaw];
  if (!a || !isFinite(value) || value <= 0) return null;
  return { value: round(value * a.factor), unit: a.unit };
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Quantidade na unidade base de comparação: kg, l ou un. */
export function toBase(q: Quantity): { amount: number; base: 'kg' | 'l' | 'un' } {
  switch (q.unit) {
    case 'g':
      return { amount: q.value / 1000, base: 'kg' };
    case 'kg':
      return { amount: q.value, base: 'kg' };
    case 'ml':
      return { amount: q.value / 1000, base: 'l' };
    case 'l':
      return { amount: q.value, base: 'l' };
    case 'un':
      return { amount: q.value, base: 'un' };
  }
}

/** Preço por kg, l ou unidade. Null se não houver quantidade. */
export function computeUnitPrice(price: number, q: Quantity | null): number | null {
  if (!q || !(price > 0)) return null;
  const { amount } = toBase(q);
  if (!(amount > 0)) return null;
  return Math.round((price / amount) * 100) / 100;
}

export function baseLabel(unit: Unit | null): string {
  if (unit === 'g' || unit === 'kg') return 'kg';
  if (unit === 'ml' || unit === 'l') return 'l';
  return 'un';
}

/** "500 g", "1,5 l", "6 un" */
export function formatQuantity(value: number | null, unit: Unit | null): string {
  if (value == null || unit == null) return '';
  const v = Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
  return `${v} ${unit}`;
}
