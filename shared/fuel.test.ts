import { describe, expect, it } from 'vitest';
import {
  type DgegRecord,
  type Partnership,
  type Row,
  type Station,
  ago,
  brandInitials,
  brandStats,
  buildStations,
  cents,
  compactStation,
  distanceKm,
  districtsOf,
  effectivePrice,
  expandStation,
  fuelEur,
  fuelTypeFor,
  hasAdditive,
  isStale,
  lisbonToIso,
  normalizeBrand,
  parseEuro,
  rowsFor,
  sortRows,
  summarize,
  tankSaving,
  whereWorthIt,
} from './fuel';

const NOW = new Date('2026-12-20T12:00:00Z');
const TODAY = '2026-12-20';

const st = (id: string, brand: string, over: Partial<Station> = {}, price = 1.7, at = '2026-12-19T09:00:00.000Z'): Station => {
  const b = normalizeBrand(brand);
  return {
    id,
    brand: b.brand,
    brandGroup: b.group,
    name: `${brand} ${id}`,
    address: 'Rua',
    locality: 'Lisboa',
    municipality: 'Lisboa',
    district: 'Lisboa',
    lat: 38.72,
    lon: -9.14,
    kind: 'outro',
    prices: { gasoleo_simples: { price, updatedAt: at } },
    ...over,
  };
};
const row = (s: Station, distance: number | null = null): Row => ({ station: s, price: s.prices.gasoleo_simples!.price, updatedAt: s.prices.gasoleo_simples!.updatedAt, distance });

describe('marcas', () => {
  it('normaliza grafias diferentes', () => {
    expect(normalizeBrand('GALP')).toEqual({ brand: 'Galp', group: 'galp' });
    expect(normalizeBrand(' galp ')).toEqual({ brand: 'Galp', group: 'galp' });
    expect(normalizeBrand('INTERMARCHÉ').group).toBe('intermarche');
    expect(normalizeBrand('Intermarche').brand).toBe('Intermarché');
    expect(normalizeBrand('PETROPRIX ').brand).toBe('Petroprix');
    expect(normalizeBrand('Genérico')).toEqual({ brand: 'Sem marca', group: 'sem-marca' });
    expect(normalizeBrand('')).toEqual({ brand: 'Sem marca', group: 'sem-marca' });
  });
  it('junta Cepsa e Moeve no mesmo grupo', () => {
    expect(normalizeBrand('MOEVE').group).toBe('cepsa');
    expect(normalizeBrand('CEPSA').group).toBe('cepsa');
    expect(normalizeBrand('MOEVE').brand).toBe('Moeve');
  });
  it('marcas desconhecidas ficam com nome legível e chave estável', () => {
    expect(normalizeBrand('CARRASQUINHO & FILHOS')).toEqual({ brand: 'Carrasquinho & Filhos', group: 'carrasquinho-filhos' });
    expect(normalizeBrand("CIDADE N'ALDEIA").group).toBe('cidade-n-aldeia');
  });
  it('iniciais', () => {
    expect(brandInitials('Alves Bandeira')).toBe('AB');
    expect(brandInitials('BP')).toBe('BP');
    expect(brandInitials('Q8')).toBe('Q8');
    expect(brandInitials('Galp')).toBe('Ga');
    expect(brandInitials('E.Leclerc')).toBe('EL');
  });
});

describe('combustíveis', () => {
  it('família + aditivado → tipo', () => {
    expect(fuelTypeFor('gasoleo', false)).toBe('gasoleo_simples');
    expect(fuelTypeFor('gasoleo', true)).toBe('gasoleo_aditivado');
    expect(fuelTypeFor('gasolina_95', true)).toBe('gasolina_95_aditivada');
    expect(fuelTypeFor('gpl', true)).toBe('gpl');
    expect(hasAdditive('gpl')).toBe(false);
    expect(hasAdditive('gasolina_98')).toBe(true);
  });
});

describe('dados da DGEG', () => {
  it('preço em texto pt-PT', () => {
    expect(parseEuro('1,719 €')).toBe(1.719);
    expect(parseEuro('1.234,567 €')).toBe(1234.567);
    expect(parseEuro('')).toBeNull();
    expect(parseEuro('—')).toBeNull();
  });
  it('hora de Lisboa → UTC (inverno e verão)', () => {
    expect(lisbonToIso('2026-12-15 09:15')).toBe('2026-12-15T09:15:00.000Z');
    expect(lisbonToIso('2026-07-15 09:15')).toBe('2026-07-15T08:15:00.000Z');
    expect(lisbonToIso('ontem')).toBeNull();
  });
  const rec = (over: Partial<DgegRecord>): DgegRecord => ({
    Id: 1,
    Nome: ' GALP  ALVERCA ',
    TipoPosto: 'Outro',
    Municipio: 'Vila Franca de Xira',
    Preco: '1,719 €',
    Marca: 'GALP',
    Combustivel: 'Gasóleo simples',
    DataAtualizacao: '2026-12-15 09:15',
    Distrito: 'Lisboa',
    Morada: 'EN10',
    Localidade: 'Alverca',
    CodPostal: '2615-000',
    Latitude: 38.9,
    Longitude: -9.03,
    ...over,
  });
  it('junta os combustíveis por posto e descarta preços absurdos', () => {
    const r = buildStations({
      gasoleo_simples: [rec({}), rec({ Id: 2, Preco: '0,019 €' }), rec({ Id: 3, Latitude: 0, Longitude: 0 })],
      gpl: [rec({ Preco: '0,999 €', TipoPosto: 'Área comercial (Hipermercados)' })],
    });
    expect(r.stations).toHaveLength(1);
    expect(r.dropped).toBe(2);
    const s = r.stations[0]!;
    expect(s.name).toBe('GALP ALVERCA');
    expect(s.brand).toBe('Galp');
    expect(s.prices.gasoleo_simples).toEqual({ price: 1.719, updatedAt: '2026-12-15T09:15:00.000Z' });
    expect(s.prices.gpl?.price).toBe(0.999);
  });
  it('formato compacto ida e volta', () => {
    const s = st('9', 'MOEVE', { kind: 'autoestrada' });
    const back = expandStation(compactStation(s, 'MOEVE'));
    expect(back).toEqual(s);
  });
  it('distritos e concelhos ordenados', () => {
    const d = districtsOf([st('1', 'BP', { district: 'Porto', municipality: 'Maia' }), st('2', 'BP', { district: 'Évora', municipality: 'Évora' }), st('3', 'BP', { district: 'Porto', municipality: 'Gondomar' })]);
    expect(d.map((x) => x.name)).toEqual(['Évora', 'Porto']);
    expect(d[1]!.municipalities).toEqual(['Gondomar', 'Maia']);
  });
});

describe('zona, distância e ordenação', () => {
  it('Haversine: Lisboa–Porto ≈ 274 km', () => {
    expect(distanceKm({ lat: 38.7223, lon: -9.1393 }, { lat: 41.1579, lon: -8.6291 })).toBeCloseTo(274, -1);
    expect(distanceKm({ lat: 1, lon: 1 }, { lat: 1, lon: 1 })).toBe(0);
  });
  const a = st('a', 'GALP', { lat: 38.72, lon: -9.14 }, 1.75);
  const b = st('b', 'PRIO', { lat: 38.8, lon: -9.14 }, 1.6); // ~8,9 km
  const c = st('c', 'BP', { lat: 39.0, lon: -9.14, district: 'Santarém', municipality: 'Coruche' }, 1.5); // ~31 km
  const old = st('d', 'BP', {}, 1.2, '2026-10-01T09:00:00.000Z');
  it('filtro por raio, distrito e concelho; ignora preços antigos', () => {
    const here = { kind: 'perto' as const, lat: 38.72, lon: -9.14, radiusKm: 10 };
    expect(rowsFor([a, b, c, old], 'gasoleo_simples', here, NOW).map((r) => r.station.id)).toEqual(['a', 'b']);
    expect(rowsFor([a, b, c, old], 'gasoleo_simples', { ...here, radiusKm: 25 }, NOW)).toHaveLength(2);
    expect(rowsFor([a, b, c, old], 'gasoleo_simples', { ...here, radiusKm: 50 }, NOW)).toHaveLength(3);
    expect(rowsFor([a, b, c, old], 'gasoleo_simples', { kind: 'distrito', district: 'Santarém' }, NOW).map((r) => r.station.id)).toEqual(['c']);
    expect(rowsFor([a, b, c], 'gasoleo_simples', { kind: 'concelho', district: 'Lisboa', municipality: 'Lisboa' }, NOW)).toHaveLength(2);
    expect(rowsFor([a, b, c], 'gpl', { kind: 'pais' }, NOW)).toHaveLength(0);
  });
  it('preços com mais de 30 dias estão desatualizados', () => {
    expect(isStale(old.prices.gasoleo_simples!, NOW)).toBe(true);
    expect(isStale(a.prices.gasoleo_simples!, NOW)).toBe(false);
  });
  it('ordena por preço ou por distância', () => {
    const rows = rowsFor([a, b, c], 'gasoleo_simples', { kind: 'perto', lat: 38.72, lon: -9.14, radiusKm: 50 }, NOW);
    expect(sortRows(rows, 'preco').map((r) => r.station.id)).toEqual(['c', 'b', 'a']);
    expect(sortRows(rows, 'distancia').map((r) => r.station.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('média e poupança', () => {
  it('mais barato, média, poupança por litro e num depósito', () => {
    const s = summarize([row(st('1', 'PRIO', {}, 1.589)), row(st('2', 'GALP', {}, 1.699)), row(st('3', 'BP', {}, 1.729))]);
    expect(s.cheapest?.station.id).toBe('1');
    expect(s.average).toBe(1.672);
    expect(s.savingPerUnit).toBe(0.083);
    expect(tankSaving(s.savingPerUnit, 50)).toBe(4.15);
    expect(summarize([]).cheapest).toBeNull();
  });
  it('por marca: média e mínimo, do mais barato para o mais caro', () => {
    const rows = [
      row(st('1', 'PRIO', {}, 1.6)),
      row(st('2', 'PRIO', {}, 1.62)),
      row(st('3', 'GALP', {}, 1.7)),
      row(st('4', 'GALP', {}, 1.74)),
      row(st('5', 'MOEVE', {}, 1.65)),
      row(st('6', 'CEPSA', {}, 1.67)),
      row(st('7', 'BP', {}, 1.5)),
    ];
    const b = brandStats(rows);
    expect(b.map((x) => x.group)).toEqual(['prio', 'cepsa', 'galp']);
    expect(b[0]).toMatchObject({ average: 1.61, min: 1.6, count: 2 });
    expect(b[1]!.label).toBe('Cepsa/Moeve');
    expect(brandStats(rows, 1)[0]!.group).toBe('bp');
  });
  it('textos', () => {
    expect(fuelEur(1.589)).toBe('1,589 €');
    expect(cents(0.083)).toBe('8,3 cênt');
    expect(cents(0.1)).toBe('10 cênt');
    expect(ago('2026-12-20T09:00:00Z', NOW)).toBe('há 3 h');
    expect(ago('2026-12-18T09:00:00Z', NOW)).toBe('há 2 dias');
    expect(ago('2026-12-20T11:58:00Z', NOW)).toBe('há 2 min');
  });
});

describe('descontos de parceria', () => {
  const P = (over: Partial<Partnership>): Partnership => ({
    id: 'x',
    supermarket: 'Continente',
    supermarketId: 'continente',
    fuelBrand: 'galp',
    kind: 'per_liter',
    value: 0.1,
    unit: '€/L',
    benefit: '',
    conditions: [],
    requiresCard: 'cartao-continente',
    cardLabel: 'Cartão Continente',
    sourceUrl: 'https://example.com',
    verifiedAt: '2026-12-20',
    ...over,
  });
  const galp = row(st('g', 'GALP', {}, 1.7));
  const prio = row(st('p', 'PRIO', {}, 1.62));
  const cards = new Set(['cartao-continente']);
  it('preço efetivo só com o cartão certo e desconto por litro', () => {
    expect(effectivePrice(galp, 'gasoleo_simples', [P({})], cards, TODAY)).toMatchObject({ price: 1.6, discount: 0.1 });
    expect(effectivePrice(galp, 'gasoleo_simples', [P({})], new Set(), TODAY)).toBeNull();
    expect(effectivePrice(prio, 'gasoleo_simples', [P({})], cards, TODAY)).toBeNull();
  });
  it('percentagens e saldo de compras não entram no preço efetivo', () => {
    expect(effectivePrice(galp, 'gasoleo_simples', [P({ kind: 'percent', value: 5, unit: '%' })], cards, TODAY)).toBeNull();
    expect(effectivePrice(galp, 'gasoleo_simples', [P({ kind: 'balance', value: 5, unit: '€' })], cards, TODAY)).toBeNull();
    expect(effectivePrice(galp, 'gasoleo_simples', [P({ kind: 'balance', value: 0.2, unit: '€/L' })], cards, TODAY)).toBeNull();
  });
  it('fora da validade ou de outro combustível não conta; escolhe o maior desconto', () => {
    expect(effectivePrice(galp, 'gasoleo_simples', [P({ validTo: '2026-12-01' })], cards, TODAY)).toBeNull();
    expect(effectivePrice(galp, 'gasoleo_simples', [P({ fuels: ['gpl'] })], cards, TODAY)).toBeNull();
    const two = [P({ id: 'a', value: 0.05 }), P({ id: 'b', value: 0.12 })];
    expect(effectivePrice(galp, 'gasoleo_simples', two, cards, TODAY)?.partnership.id).toBe('b');
  });
  it('"Onde compensa?"', () => {
    const r = whereWorthIt([galp, prio], 'gasoleo_simples', [P({ value: 0.1 })], cards, TODAY)!;
    expect(r.plain.station.id).toBe('p');
    expect(r.withDiscount?.row.station.id).toBe('g');
    expect(r.gain).toBe(0.02);
    expect(whereWorthIt([galp, prio], 'gasoleo_simples', [P({})], new Set(), TODAY)!.withDiscount).toBeNull();
  });
});

describe('partnerships.json (editado à mão)', () => {
  it('cada parceria tem fonte, data de verificação e campos válidos', async () => {
    const { readFileSync } = await import('node:fs');
    const file = JSON.parse(readFileSync(new URL('../public/data/fuel/partnerships.json', import.meta.url), 'utf8')) as { partnerships: Partnership[] };
    expect(file.partnerships.length).toBeGreaterThan(0);
    const ids = new Set<string>();
    for (const p of file.partnerships) {
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(['per_liter', 'percent', 'balance']).toContain(p.kind);
      expect(p.sourceUrl, p.id).toMatch(/^https:\/\//);
      expect(p.verifiedAt, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(p.supermarketId && p.supermarket && p.benefit && p.fuelBrand, p.id).toBeTruthy();
      // a marca tem de ser um grupo conhecido (ver normalizeBrand)
      expect(normalizeBrand(p.fuelBrand).group, p.id).toBe(p.fuelBrand);
      if (p.kind === 'per_liter') expect(p.value, p.id).toBeGreaterThan(0), expect(p.value, p.id).toBeLessThan(1);
    }
  });
});
