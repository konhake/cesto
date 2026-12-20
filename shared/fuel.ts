/**
 * Combustíveis: modelo, normalização (marcas, tipos, datas da DGEG) e cálculos puros
 * (distância, média, poupança, preço efetivo com descontos de parceria).
 * Usado pelo scraper (scraper/src/fuel) e pela app (aba Combustível).
 */

// ---------- tipos de combustível ----------

export type FuelType =
  | 'gasoleo_simples'
  | 'gasoleo_aditivado'
  | 'gasolina_95_simples'
  | 'gasolina_95_aditivada'
  | 'gasolina_98_simples'
  | 'gasolina_98_aditivada'
  | 'gpl'
  | 'gnc';

/** O que o utilizador escolhe nos chips; "aditivado" é um interruptor à parte. */
export type FuelFamily = 'gasoleo' | 'gasolina_95' | 'gasolina_98' | 'gpl' | 'gnc';

export interface FuelTypeInfo {
  id: FuelType;
  /** Código curto no ficheiro publicado. */
  code: string;
  /** Id no portal da DGEG. */
  dgeg: number;
  family: FuelFamily;
  additive: boolean;
  label: string;
  unit: 'L' | 'kg';
  /** Limites para descartar preços absurdos (€ por unidade). */
  min: number;
  max: number;
}

export const FUEL_TYPES: readonly FuelTypeInfo[] = [
  { id: 'gasoleo_simples', code: 'gs', dgeg: 2101, family: 'gasoleo', additive: false, label: 'Gasóleo simples', unit: 'L', min: 0.8, max: 3.5 },
  { id: 'gasoleo_aditivado', code: 'ga', dgeg: 2105, family: 'gasoleo', additive: true, label: 'Gasóleo aditivado', unit: 'L', min: 0.8, max: 3.5 },
  { id: 'gasolina_95_simples', code: 'g95', dgeg: 3201, family: 'gasolina_95', additive: false, label: 'Gasolina 95 simples', unit: 'L', min: 0.8, max: 3.5 },
  { id: 'gasolina_95_aditivada', code: 'g95a', dgeg: 3205, family: 'gasolina_95', additive: true, label: 'Gasolina 95 aditivada', unit: 'L', min: 0.8, max: 3.5 },
  { id: 'gasolina_98_simples', code: 'g98', dgeg: 3400, family: 'gasolina_98', additive: false, label: 'Gasolina 98', unit: 'L', min: 0.8, max: 3.8 },
  { id: 'gasolina_98_aditivada', code: 'g98a', dgeg: 3405, family: 'gasolina_98', additive: true, label: 'Gasolina 98 aditivada', unit: 'L', min: 0.8, max: 3.8 },
  { id: 'gpl', code: 'gpl', dgeg: 1120, family: 'gpl', additive: false, label: 'GPL Auto', unit: 'L', min: 0.3, max: 2.5 },
  { id: 'gnc', code: 'gnc', dgeg: 1143, family: 'gnc', additive: false, label: 'GNC', unit: 'kg', min: 0.5, max: 4 },
];

export const FUEL_FAMILIES: readonly { id: FuelFamily; label: string }[] = [
  { id: 'gasoleo', label: 'Gasóleo' },
  { id: 'gasolina_95', label: 'Gasolina 95' },
  { id: 'gasolina_98', label: 'Gasolina 98' },
  { id: 'gpl', label: 'GPL' },
];

export function fuelInfo(id: FuelType): FuelTypeInfo {
  return FUEL_TYPES.find((f) => f.id === id)!;
}

export function fuelTypeFor(family: FuelFamily, additive: boolean): FuelType {
  return (FUEL_TYPES.find((f) => f.family === family && f.additive === additive) ?? FUEL_TYPES.find((f) => f.family === family)!).id;
}

/** Só faz sentido mostrar o interruptor "Aditivado" se a família tiver as duas versões. */
export function hasAdditive(family: FuelFamily): boolean {
  return FUEL_TYPES.some((f) => f.family === family && f.additive);
}

// ---------- marcas ----------

export interface BrandInfo {
  /** Nome para mostrar ("Galp", "Intermarché"). */
  brand: string;
  /** Chave para filtros e parcerias ("galp", "cepsa"). */
  group: string;
}

const strip = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9& ]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

/** Grafias da DGEG → marca. A chave é o nome sem acentos, em maiúsculas. */
const KNOWN: Record<string, BrandInfo> = {
  GALP: { brand: 'Galp', group: 'galp' },
  BP: { brand: 'BP', group: 'bp' },
  REPSOL: { brand: 'Repsol', group: 'repsol' },
  PRIO: { brand: 'Prio', group: 'prio' },
  INTERMARCHE: { brand: 'Intermarché', group: 'intermarche' },
  ECOMARCHE: { brand: 'Ecomarché', group: 'intermarche' },
  'ALVES BANDEIRA': { brand: 'Alves Bandeira', group: 'alves-bandeira' },
  CEPSA: { brand: 'Cepsa', group: 'cepsa' },
  MOEVE: { brand: 'Moeve', group: 'cepsa' },
  SHELL: { brand: 'Shell', group: 'shell' },
  'PINGO DOCE': { brand: 'Pingo Doce', group: 'pingo-doce' },
  AUCHAN: { brand: 'Auchan', group: 'auchan' },
  CONTINENTE: { brand: 'Continente', group: 'continente' },
  LECLERC: { brand: 'E.Leclerc', group: 'leclerc' },
  'E LECLERC': { brand: 'E.Leclerc', group: 'leclerc' },
  ESSO: { brand: 'Esso', group: 'esso' },
  Q8: { brand: 'Q8', group: 'q8' },
  AGIP: { brand: 'Agip', group: 'agip' },
  'OZ ENERGIA': { brand: 'OZ Energia', group: 'oz-energia' },
  PLENERGY: { brand: 'Plenergy', group: 'plenergy' },
  PETROPRIX: { brand: 'Petroprix', group: 'petroprix' },
  BXPRESS: { brand: 'BXpress', group: 'bxpress' },
  GENERICO: { brand: 'Sem marca', group: 'sem-marca' },
};

/** Etiquetas dos grupos (filtros por marca): Cepsa e Moeve juntas. */
export const BRAND_GROUP_LABEL: Record<string, string> = { cepsa: 'Cepsa/Moeve', intermarche: 'Intermarché', 'sem-marca': 'Sem marca' };

const titleCase = (s: string) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length <= 2 && w !== 'de' && w !== 'do' && w !== 'da' ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');

export function normalizeBrand(raw: string | null | undefined): BrandInfo {
  const key = strip(raw ?? '');
  if (!key) return KNOWN['GENERICO']!;
  const known = KNOWN[key];
  if (known) return known;
  const pretty = titleCase(key);
  return { brand: pretty, group: key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') };
}

export function brandGroupLabel(group: string, fallback: string): string {
  return BRAND_GROUP_LABEL[group] ?? fallback;
}

/** Iniciais para o círculo da marca ("Alves Bandeira" → "AB", "Galp" → "GA"). */
export function brandInitials(brand: string): string {
  const words = brand.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]!.charAt(0) + words[1]!.charAt(0)).toUpperCase();
  const w = words[0] ?? '?';
  // siglas curtas ficam como estão (BP, Q8); o resto: "Galp" → "Ga"
  return w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.charAt(1).toLowerCase();
}

// ---------- datas (a DGEG dá hora local de Portugal, sem fuso) ----------

/** "2026-12-15 09:15" (hora de Lisboa) → ISO em UTC ("2026-12-15T09:15:00.000Z"). */
export function lisbonToIso(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // diferença entre a hora "de parede" em Lisboa e UTC nesse instante (0 no inverno, +1 h no verão)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value]),
  );
  const wall = Date.UTC(+parts['year']!, +parts['month']! - 1, +parts['day']!, +parts['hour']!, +parts['minute']!);
  return new Date(guess - (wall - guess)).toISOString();
}

/** "1,719 €" → 1.719 */
export function parseEuro(s: string | number | null | undefined): number | null {
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  if (!s) return null;
  const n = Number(s.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

// ---------- modelo ----------

export interface FuelPrice {
  price: number;
  /** ISO, UTC. */
  updatedAt: string;
}

export type StationKind = 'autoestrada' | 'hiper' | 'outro';

export interface Station {
  id: string;
  brand: string;
  brandGroup: string;
  name: string;
  address: string;
  locality: string;
  municipality: string;
  district: string;
  lat: number;
  lon: number;
  kind: StationKind;
  prices: Partial<Record<FuelType, FuelPrice>>;
  openingHours?: string;
}

export interface FuelDistrict {
  name: string;
  municipalities: string[];
}

export interface FuelIndex {
  generatedAt: string;
  lastAttemptAt: string;
  lastError: string | null;
  source: { name: string; url: string };
  file: string;
  stationCount: number;
  /** Postos por tipo de combustível. */
  fuelCounts: Partial<Record<FuelType, number>>;
  /** Postos por grupo de marca. */
  brandCounts: Record<string, number>;
  districts: FuelDistrict[];
}

/** Formato compacto publicado (stations.json): uma lista de arrays para poupar ~40%. */
export type CompactStation = [
  id: string,
  brandRaw: string,
  name: string,
  address: string,
  locality: string,
  municipality: string,
  district: string,
  lat: number,
  lon: number,
  kind: 'A' | 'H' | 'O',
  /** código do combustível → [preço, ISO UTC] */
  prices: Record<string, [number, string]>,
];

export interface StationsFile {
  v: 1;
  generatedAt: string;
  stations: CompactStation[];
}

const KIND_CODE: Record<StationKind, 'A' | 'H' | 'O'> = { autoestrada: 'A', hiper: 'H', outro: 'O' };
const KIND_FROM: Record<string, StationKind> = { A: 'autoestrada', H: 'hiper', O: 'outro' };

export function kindFromDgeg(t: string | null | undefined): StationKind {
  const k = strip(t ?? '');
  if (k.includes('AUTO')) return 'autoestrada';
  if (k.includes('HIPER') || k.includes('COMERCIAL')) return 'hiper';
  return 'outro';
}

export function compactStation(s: Station, brandRaw: string): CompactStation {
  const prices: Record<string, [number, string]> = {};
  for (const f of FUEL_TYPES) {
    const p = s.prices[f.id];
    // data curta ("2026-12-15T09:15Z"): poupa ~25% do ficheiro
    if (p) prices[f.code] = [p.price, p.updatedAt.slice(0, 16) + 'Z'];
  }
  return [s.id, brandRaw, s.name, s.address, s.locality, s.municipality, s.district, s.lat, s.lon, KIND_CODE[s.kind], prices];
}

export function expandStation(c: CompactStation): Station {
  const [id, brandRaw, name, address, locality, municipality, district, lat, lon, kind, codes] = c;
  const b = normalizeBrand(brandRaw);
  const prices: Station['prices'] = {};
  for (const f of FUEL_TYPES) {
    const p = codes[f.code];
    if (p) prices[f.id] = { price: p[0], updatedAt: new Date(p[1]).toISOString() };
  }
  return { id, brand: b.brand, brandGroup: b.group, name, address, locality, municipality, district, lat, lon, kind: KIND_FROM[kind] ?? 'outro', prices };
}

/** Registo de PesquisarPostos da DGEG. */
export interface DgegRecord {
  Id: number;
  Nome: string;
  TipoPosto: string;
  Municipio: string;
  Preco: string;
  Marca: string;
  Combustivel: string;
  DataAtualizacao: string;
  Distrito: string;
  Morada: string;
  Localidade: string;
  CodPostal: string;
  Latitude: number;
  Longitude: number;
}

const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Junta as respostas da DGEG (uma por combustível) em postos. Descarta preços fora dos limites
 * ou sem data, e postos sem coordenadas. Devolve também quantos registos foram descartados.
 */
export function buildStations(byFuel: Partial<Record<FuelType, DgegRecord[]>>): { stations: Station[]; brandRaw: Map<string, string>; dropped: number } {
  const map = new Map<string, Station>();
  const brandRaw = new Map<string, string>();
  let dropped = 0;
  for (const f of FUEL_TYPES) {
    for (const r of byFuel[f.id] ?? []) {
      const price = parseEuro(r.Preco);
      const at = lisbonToIso(r.DataAtualizacao ?? '');
      const lat = Number(r.Latitude);
      const lon = Number(r.Longitude);
      if (price == null || price < f.min || price > f.max || !at || !Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
        dropped++;
        continue;
      }
      const id = String(r.Id);
      let s = map.get(id);
      if (!s) {
        const b = normalizeBrand(r.Marca);
        brandRaw.set(id, tidy(r.Marca));
        s = {
          id,
          brand: b.brand,
          brandGroup: b.group,
          name: tidy(r.Nome),
          address: tidy(r.Morada) + (r.CodPostal ? `, ${tidy(r.CodPostal)}` : ''),
          locality: tidy(r.Localidade),
          municipality: tidy(r.Municipio),
          district: tidy(r.Distrito),
          lat: Math.round(lat * 1e5) / 1e5,
          lon: Math.round(lon * 1e5) / 1e5,
          kind: kindFromDgeg(r.TipoPosto),
          prices: {},
        };
        map.set(id, s);
      }
      s.prices[f.id] = { price, updatedAt: at };
    }
  }
  return { stations: [...map.values()], brandRaw, dropped };
}

export function districtsOf(stations: readonly Station[]): FuelDistrict[] {
  const m = new Map<string, Set<string>>();
  for (const s of stations) {
    if (!s.district) continue;
    if (!m.has(s.district)) m.set(s.district, new Set());
    if (s.municipality) m.get(s.district)!.add(s.municipality);
  }
  const cmp = (a: string, b: string) => a.localeCompare(b, 'pt');
  return [...m.entries()].sort((a, b) => cmp(a[0], b[0])).map(([name, ms]) => ({ name, municipalities: [...ms].sort(cmp) }));
}

// ---------- distância e zona ----------

/** Distância em km (Haversine). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type Zone =
  | { kind: 'pais' }
  | { kind: 'distrito'; district: string }
  | { kind: 'concelho'; district: string; municipality: string }
  | { kind: 'perto'; lat: number; lon: number; radiusKm: number };

export const STALE_DAYS = 30;

export function isStale(p: FuelPrice, now: Date = new Date()): boolean {
  return now.getTime() - Date.parse(p.updatedAt) > STALE_DAYS * 86400_000;
}

export interface Row {
  station: Station;
  price: number;
  updatedAt: string;
  /** km, só com localização. */
  distance: number | null;
}

/** Postos da zona com preço válido (não desatualizado) para esse combustível. */
export function rowsFor(stations: readonly Station[], fuel: FuelType, zone: Zone, now: Date = new Date()): Row[] {
  const out: Row[] = [];
  for (const s of stations) {
    const p = s.prices[fuel];
    if (!p || isStale(p, now)) continue;
    if (zone.kind === 'distrito' && s.district !== zone.district) continue;
    if (zone.kind === 'concelho' && (s.district !== zone.district || s.municipality !== zone.municipality)) continue;
    let distance: number | null = null;
    if (zone.kind === 'perto') {
      distance = distanceKm(zone, s);
      if (distance > zone.radiusKm) continue;
    }
    out.push({ station: s, price: p.price, updatedAt: p.updatedAt, distance });
  }
  return out;
}

export function sortRows(rows: readonly Row[], by: 'preco' | 'distancia'): Row[] {
  return [...rows].sort((a, b) =>
    by === 'distancia' && a.distance != null && b.distance != null
      ? a.distance - b.distance || a.price - b.price
      : a.price - b.price || (a.distance ?? 0) - (b.distance ?? 0) || a.station.name.localeCompare(b.station.name, 'pt'),
  );
}

export interface ZoneSummary {
  cheapest: Row | null;
  average: number | null;
  /** € por litro entre a média e o mais barato. */
  savingPerUnit: number;
  count: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function summarize(rows: readonly Row[]): ZoneSummary {
  if (rows.length === 0) return { cheapest: null, average: null, savingPerUnit: 0, count: 0 };
  const cheapest = sortRows(rows, 'preco')[0]!;
  const average = round3(rows.reduce((t, r) => t + r.price, 0) / rows.length);
  return { cheapest, average, savingPerUnit: round3(Math.max(0, average - cheapest.price)), count: rows.length };
}

/** Poupança num depósito, em euros, com 2 casas. */
export function tankSaving(savingPerUnit: number, litres: number): number {
  return Math.round(savingPerUnit * litres * 100) / 100;
}

export interface BrandStat {
  group: string;
  label: string;
  average: number;
  min: number;
  count: number;
}

/** Média e mínimo por marca, do mais barato (média) para o mais caro. Marcas com menos de `minCount` postos ficam de fora. */
export function brandStats(rows: readonly Row[], minCount = 2): BrandStat[] {
  const m = new Map<string, { label: string; sum: number; min: number; count: number }>();
  for (const r of rows) {
    const g = r.station.brandGroup;
    const cur = m.get(g) ?? { label: brandGroupLabel(g, r.station.brand), sum: 0, min: Infinity, count: 0 };
    cur.sum += r.price;
    cur.min = Math.min(cur.min, r.price);
    cur.count++;
    m.set(g, cur);
  }
  return [...m.entries()]
    .filter(([, v]) => v.count >= minCount)
    .map(([group, v]) => ({ group, label: v.label, average: round3(v.sum / v.count), min: v.min, count: v.count }))
    .sort((a, b) => a.average - b.average || b.count - a.count);
}

// ---------- descontos de supermercado (partnerships.json) ----------

export interface Partnership {
  id: string;
  supermarket: string;
  /** Id da loja no Cesto (continente, pingodoce, lidl, auchan): liga ao "tenho cartão" das definições. */
  supermarketId: string;
  /** Grupo de marca de combustível (ver normalizeBrand), ex.: "galp". */
  fuelBrand: string;
  /**
   * per_liter: desconto fixo por litro em cada abastecimento (imediato ou creditado no cartão);
   * percent: % do valor; balance: saldo/cupão que depende de compras ou campanhas (só informação).
   */
  kind: 'per_liter' | 'percent' | 'balance';
  /** per_liter: € por litro (0.10 = 10 cênt); percent: %; balance: valor indicativo (ver unit; 0 = varia). */
  value: number;
  unit: string;
  /** Frase curta do benefício. */
  benefit: string;
  conditions: string[];
  /** Cartão/app necessário (id para o "tenho este cartão"). */
  requiresCard: string | null;
  cardLabel: string | null;
  /** Combustíveis abrangidos (vazio = todos). */
  fuels?: FuelFamily[];
  validFrom?: string;
  validTo?: string;
  sourceUrl: string;
  verifiedAt: string;
}

export interface PartnershipsFile {
  updatedAt: string;
  note: string;
  partnerships: Partnership[];
}

export function partnershipActive(p: Partnership, today: string): boolean {
  return (!p.validFrom || p.validFrom <= today) && (!p.validTo || p.validTo >= today);
}

export function partnershipsFor(station: Station, fuel: FuelType, all: readonly Partnership[], today: string): Partnership[] {
  const fam = fuelInfo(fuel).family;
  return all.filter((p) => p.fuelBrand === station.brandGroup && partnershipActive(p, today) && (!p.fuels?.length || p.fuels.includes(fam)));
}

/** Desconto por litro em euros que conta para o "preço efetivo": só per_liter. Percentagens e saldo de compras não entram. */
export function perLitreDiscount(p: Partnership): number {
  return p.kind === 'per_liter' ? p.value : 0;
}

export interface Effective {
  price: number;
  discount: number;
  partnership: Partnership;
}

/**
 * Preço efetivo estimado: preço afixado menos o maior desconto por litro aplicável
 * aos cartões que o utilizador diz ter. Percentagens e saldo de compras não entram.
 */
export function effectivePrice(row: Row, fuel: FuelType, all: readonly Partnership[], cards: ReadonlySet<string>, today: string): Effective | null {
  let best: Effective | null = null;
  for (const p of partnershipsFor(row.station, fuel, all, today)) {
    if (p.requiresCard && !cards.has(p.requiresCard)) continue;
    const d = perLitreDiscount(p);
    if (d <= 0) continue;
    if (!best || d > best.discount) best = { price: round3(row.price - d), discount: d, partnership: p };
  }
  return best;
}

export interface Compensa {
  plain: Row;
  withDiscount: { row: Row; eff: Effective } | null;
  /** Diferença por litro a favor do posto com desconto (positivo = o desconto compensa). */
  gain: number;
}

/** "Onde compensa?": o melhor posto sem descontos contra o melhor com os descontos que o utilizador tem. */
export function whereWorthIt(rows: readonly Row[], fuel: FuelType, all: readonly Partnership[], cards: ReadonlySet<string>, today: string): Compensa | null {
  if (!rows.length) return null;
  const plain = sortRows(rows, 'preco')[0]!;
  let best: { row: Row; eff: Effective } | null = null;
  for (const r of rows) {
    const eff = effectivePrice(r, fuel, all, cards, today);
    if (eff && (!best || eff.price < best.eff.price)) best = { row: r, eff };
  }
  return { plain, withDiscount: best, gain: best ? round3(plain.price - best.eff.price) : 0 };
}

// ---------- texto ----------

/** "há 3 h", "há 2 dias", "há 5 min". */
export function ago(iso: string, now: Date = new Date()): string {
  const min = Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 60000));
  if (min < 60) return `há ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

/** 1.589 → "1,589 €" (preço de combustível com 3 casas). */
export function fuelEur(n: number): string {
  return `${n.toFixed(3).replace('.', ',')} €`;
}

/** 0.083 → "8,3 cênt" */
export function cents(n: number): string {
  const c = Math.round(n * 1000) / 10;
  return `${String(c).replace('.', ',')} cênt`;
}
