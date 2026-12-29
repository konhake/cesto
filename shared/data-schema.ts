/**
 * Esquema dos ficheiros públicos (public/data/**), verificado antes de publicar.
 * Sem dependências: cada validador devolve a lista de problemas (vazia = ficheiro bom).
 * Rejeita: campos com tipo errado, preços negativos ou absurdos, URLs que não sejam https,
 * texto com HTML e ficheiros gigantes.
 */
import { CATEGORIES } from './offer';
import { FUEL_TYPES } from './fuel';

const FUEL_FAMILY_IDS = [...new Set(FUEL_TYPES.map((f) => f.family))];
const FUEL_IDS = new Set<string>(FUEL_TYPES.map((f) => f.id));

export const MAX_BYTES = {
  index: 200_000,
  store: 15_000_000,
  fuelIndex: 500_000,
  stations: 10_000_000,
  partnerships: 200_000,
} as const;

type V = (v: unknown, path: string, out: string[]) => void;

const MAX_ERRORS = 25;
const push = (out: string[], msg: string) => {
  if (out.length < MAX_ERRORS) out.push(msg);
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** "Sem HTML": nada de etiquetas (<b>, </a>, <!--, <script). Um "<" solto ("< 5 kg") passa. */
const HTML = /<\s*\/?\s*[a-z!]/i;

const str = (opts: { max: number; min?: number; re?: RegExp; nullable?: boolean }): V => (v, p, out) => {
  if (v === null && opts.nullable) return;
  if (typeof v !== 'string') return push(out, `${p}: devia ser texto`);
  if (v.length < (opts.min ?? 0) || v.length > opts.max) return push(out, `${p}: tamanho ${v.length} fora de ${opts.min ?? 0}–${opts.max}`);
  if (HTML.test(v)) return push(out, `${p}: tem HTML`);
  if (opts.re && !opts.re.test(v)) push(out, `${p}: formato inválido`);
};

const num = (opts: { min: number; max: number; nullable?: boolean; int?: boolean }): V => (v, p, out) => {
  if (v === null && opts.nullable) return;
  if (typeof v !== 'number' || !Number.isFinite(v)) return push(out, `${p}: devia ser número`);
  if (opts.int && !Number.isInteger(v)) return push(out, `${p}: devia ser inteiro`);
  if (v < opts.min || v > opts.max) push(out, `${p}: ${v} fora de ${opts.min}–${opts.max}`);
};

const bool: V = (v, p, out) => {
  if (typeof v !== 'boolean') push(out, `${p}: devia ser verdadeiro/falso`);
};

const oneOf = (vals: readonly unknown[], nullable = false): V => (v, p, out) => {
  if (v === null && nullable) return;
  if (!vals.includes(v)) push(out, `${p}: valor desconhecido ${JSON.stringify(v)?.slice(0, 40)}`);
};

const https = (nullable = false): V => (v, p, out) => {
  if (v === null && nullable) return;
  if (typeof v !== 'string' || v.length > 2048) return push(out, `${p}: devia ser um URL`);
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:') push(out, `${p}: URL não é https`);
    if (u.username || u.password) push(out, `${p}: URL com credenciais`);
  } catch {
    push(out, `${p}: URL inválido`);
  }
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/;
const SLUG = /^[a-z0-9-]{1,40}$/;
const isoTime = (nullable = false) => str({ max: 30, re: ISO_TIME, nullable });
const isoDate = (nullable = false) => str({ max: 10, re: ISO_DATE, nullable });

/** Objeto com exatamente estes campos (os marcados com ? são opcionais). */
const obj = (shape: Record<string, V>, opts: { extra?: boolean } = {}): V => (v, p, out) => {
  if (!isObj(v)) return push(out, `${p}: devia ser um objeto`);
  for (const [k, f] of Object.entries(shape)) {
    const optional = k.endsWith('?');
    const key = optional ? k.slice(0, -1) : k;
    if (!(key in v)) {
      if (!optional) push(out, `${p}.${key}: falta`);
      continue;
    }
    f(v[key], `${p}.${key}`, out);
  }
  if (!opts.extra) {
    const known = new Set(Object.keys(shape).map((k) => k.replace(/\?$/, '')));
    for (const k of Object.keys(v)) if (!known.has(k)) push(out, `${p}.${k}: campo inesperado`);
  }
};

const arr = (item: V, opts: { min?: number; max: number }): V => (v, p, out) => {
  if (!Array.isArray(v)) return push(out, `${p}: devia ser uma lista`);
  if (v.length < (opts.min ?? 0) || v.length > opts.max) return push(out, `${p}: ${v.length} elementos fora de ${opts.min ?? 0}–${opts.max}`);
  for (let i = 0; i < v.length && out.length < MAX_ERRORS; i++) item(v[i], `${p}[${i}]`, out);
};

// ---------- folhetos ----------

const promo: V = (v, p, out) => {
  if (v === null) return;
  if (!isObj(v)) return push(out, `${p}: promoção inválida`);
  const shapes: Record<string, Record<string, V>> = {
    percent: { type: oneOf(['percent']), value: num({ min: 0, max: 100 }) },
    multibuy: { type: oneOf(['multibuy']), buy: num({ min: 1, max: 50, int: true }), pay: num({ min: 0, max: 50, int: true }) },
    nthPercent: { type: oneOf(['nthPercent']), n: num({ min: 1, max: 20, int: true }), value: num({ min: 0, max: 100 }) },
    voucher: { type: oneOf(['voucher']), value: num({ min: 0, max: 1000 }) },
    other: { type: oneOf(['other']), text: str({ max: 300 }) },
  };
  const s = shapes[String(v['type'])];
  if (!s) return push(out, `${p}.type: tipo de promoção desconhecido`);
  obj(s)(v, p, out);
};

const offer: V = obj({
  id: str({ min: 1, max: 160 }),
  storeId: str({ max: 40, re: SLUG }),
  name: str({ min: 1, max: 300 }),
  brand: str({ max: 160, nullable: true }),
  isStoreBrand: bool,
  category: oneOf(CATEGORIES.map((c) => c.id)),
  quantityValue: num({ min: 0, max: 1_000_000, nullable: true }),
  unit: oneOf(['g', 'kg', 'ml', 'l', 'un'], true),
  price: num({ min: 0.01, max: 2000 }),
  priceBefore: num({ min: 0.01, max: 5000, nullable: true }),
  priceNoCard: num({ min: 0.01, max: 5000, nullable: true }),
  unitPrice: num({ min: 0, max: 100_000, nullable: true }),
  promo,
  requiresLoyaltyCard: bool,
  validFrom: isoDate(),
  validTo: isoDate(),
  imageUrl: https(true),
  sourceUrl: https(),
  ean: str({ max: 14, re: /^\d{6,14}$/, nullable: true }),
});

export function validateStoreFile(v: unknown, expectedStoreId?: string): string[] {
  const out: string[] = [];
  obj({ storeId: str({ max: 40, re: SLUG }), name: str({ min: 1, max: 80 }), updatedAt: isoTime(), offers: arr(offer, { max: 30_000 }) })(v, 'loja', out);
  if (isObj(v) && expectedStoreId && v['storeId'] !== expectedStoreId) push(out, `loja.storeId: devia ser ${expectedStoreId}`);
  if (isObj(v) && Array.isArray(v['offers'])) {
    const sid = v['storeId'];
    v['offers'].forEach((o, i) => isObj(o) && o['storeId'] !== sid && push(out, `loja.offers[${i}].storeId: não é ${String(sid)}`));
  }
  return out;
}

const storeEntry: V = obj({
  id: str({ max: 40, re: SLUG }),
  name: str({ min: 1, max: 80 }),
  updatedAt: isoTime(true),
  lastAttemptAt: isoTime(true),
  lastError: str({ max: 2000, nullable: true }),
  status: oneOf(['ok', 'desatualizada', 'indisponivel']),
  offerCount: num({ min: 0, max: 30_000, int: true }),
  validFrom: isoDate(true),
  validTo: isoDate(true),
  file: str({ max: 60, re: /^[a-z0-9-]+\.json$/, nullable: true }),
  cardName: str({ max: 60, nullable: true }),
  'note?': str({ max: 500 }),
});

export function validateIndex(v: unknown): string[] {
  const out: string[] = [];
  obj({ generatedAt: isoTime(), stores: arr(storeEntry, { min: 1, max: 40 }) })(v, 'index', out);
  return out;
}

// ---------- combustíveis ----------

const FUEL_CODES = new Set(FUEL_TYPES.map((f) => f.code));
const FUEL_RANGE = new Map(FUEL_TYPES.map((f) => [f.code, [f.min, f.max] as const]));

export function validateStations(v: unknown): string[] {
  const out: string[] = [];
  if (!isObj(v)) return ['estações: devia ser um objeto'];
  obj({ v: oneOf([1]), generatedAt: isoTime(), stations: (s, p, o) => (Array.isArray(s) ? undefined : push(o, `${p}: devia ser uma lista`)) })(v, 'estações', out);
  const list = Array.isArray(v['stations']) ? v['stations'] : [];
  if (list.length < 500 || list.length > 10_000) push(out, `estações.stations: ${list.length} postos fora de 500–10000`);
  const ids = new Set<string>();
  for (let i = 0; i < list.length && out.length < MAX_ERRORS; i++) {
    const s = list[i] as unknown;
    const p = `estações[${i}]`;
    if (!Array.isArray(s) || s.length !== 11) {
      push(out, `${p}: devia ter 11 campos`);
      continue;
    }
    const [id, brand, name, address, locality, municipality, district, lat, lon, kind, prices] = s;
    str({ min: 1, max: 20, re: /^\d+$/ })(id, `${p}.id`, out);
    if (ids.has(String(id))) push(out, `${p}.id: repetido`);
    ids.add(String(id));
    str({ max: 120 })(brand, `${p}.marca`, out);
    str({ max: 200 })(name, `${p}.nome`, out);
    str({ max: 300 })(address, `${p}.morada`, out);
    for (const [k, t] of [['localidade', locality], ['concelho', municipality], ['distrito', district]] as const) str({ max: 120 })(t, `${p}.${k}`, out);
    // só Portugal continental (a DGEG não cobre as ilhas)
    num({ min: 36.8, max: 42.2 })(lat, `${p}.lat`, out);
    num({ min: -9.6, max: -6.1 })(lon, `${p}.lon`, out);
    oneOf(['A', 'H', 'O'])(kind, `${p}.tipo`, out);
    if (!isObj(prices) || Object.keys(prices).length === 0) {
      push(out, `${p}.preços: vazio`);
      continue;
    }
    for (const [code, pv] of Object.entries(prices)) {
      if (!FUEL_CODES.has(code as never)) {
        push(out, `${p}.preços.${code}: combustível desconhecido`);
        continue;
      }
      const [min, max] = FUEL_RANGE.get(code as never)!;
      if (!Array.isArray(pv) || pv.length !== 2) {
        push(out, `${p}.preços.${code}: devia ser [preço, data]`);
        continue;
      }
      num({ min, max })(pv[0], `${p}.preços.${code}`, out);
      str({ max: 30, re: ISO_TIME })(pv[1], `${p}.preços.${code}.data`, out);
    }
  }
  return out;
}

export function validateFuelIndex(v: unknown): string[] {
  const out: string[] = [];
  obj(
    {
      generatedAt: isoTime(),
      lastAttemptAt: isoTime(),
      lastError: str({ max: 2000, nullable: true }),
      source: obj({ name: str({ min: 1, max: 120 }), url: https() }),
      file: str({ max: 60, re: /^[a-z0-9-]+\.json$/ }),
      stationCount: num({ min: 0, max: 10_000, int: true }),
      fuelCounts: (x, p, o) => (isObj(x) ? Object.entries(x).forEach(([k, n]) => (FUEL_IDS.has(k) ? num({ min: 0, max: 10_000, int: true })(n, `${p}.${k}`, o) : push(o, `${p}.${k}: desconhecido`))) : push(o, `${p}: devia ser um objeto`)),
      brandCounts: (x, p, o) => (isObj(x) && Object.keys(x).length <= 400 ? Object.entries(x).forEach(([k, n]) => (str({ max: 60, re: SLUG })(k, `${p}.chave`, o), num({ min: 0, max: 10_000, int: true })(n, `${p}.${k}`, o))) : push(o, `${p}: inválido`)),
      districts: arr(obj({ name: str({ min: 1, max: 80 }), municipalities: arr(str({ min: 1, max: 80 }), { max: 100 }) }), { max: 30 }),
    },
  )(v, 'combustível', out);
  return out;
}

const partnership: V = obj({
  id: str({ max: 60, re: SLUG }),
  supermarket: str({ min: 1, max: 60 }),
  supermarketId: str({ max: 40, re: SLUG }),
  fuelBrand: str({ max: 40, re: SLUG }),
  kind: oneOf(['per_liter', 'percent', 'balance']),
  value: num({ min: 0, max: 100 }),
  unit: str({ max: 20 }),
  benefit: str({ min: 1, max: 200 }),
  conditions: arr(str({ min: 1, max: 300 }), { max: 12 }),
  requiresCard: str({ max: 40, re: SLUG, nullable: true }),
  cardLabel: str({ max: 80, nullable: true }),
  'fuels?': arr(oneOf(FUEL_FAMILY_IDS), { max: 5 }),
  'validFrom?': isoDate(true),
  'validTo?': isoDate(true),
  sourceUrl: https(),
  verifiedAt: isoDate(),
});

export function validatePartnerships(v: unknown): string[] {
  const out: string[] = [];
  obj({ updatedAt: isoDate(), note: str({ max: 500 }), partnerships: arr(partnership, { max: 60 }) })(v, 'parcerias', out);
  return out;
}
