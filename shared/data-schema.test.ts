import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateFuelIndex, validateIndex, validatePartnerships, validateStations, validateStoreFile } from './data-schema';

const read = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;

describe('esquema dos dados publicados (ficheiros reais)', () => {
  const index = read('public/data/index.json') as { stores: { id: string; file: string | null }[] };
  it('index.json', () => expect(validateIndex(index)).toEqual([]));
  for (const s of index.stores.filter((x) => x.file)) {
    it(`${s.file}`, () => expect(validateStoreFile(read(`public/data/${s.file}`), s.id)).toEqual([]));
  }
  it('fuel/index.json', () => expect(validateFuelIndex(read('public/data/fuel/index.json'))).toEqual([]));
  it('fuel/stations.json', () => expect(validateStations(read('public/data/fuel/stations.json'))).toEqual([]));
  it('fuel/partnerships.json', () => expect(validatePartnerships(read('public/data/fuel/partnerships.json'))).toEqual([]));
});

describe('esquema: rejeita ficheiros anómalos', () => {
  const store = read('public/data/aldi.json') as { storeId: string; offers: Record<string, unknown>[] };
  const withOffer = (patch: Record<string, unknown>) => ({ ...store, offers: [{ ...store.offers[0], ...patch }] });
  it('preço negativo, zero ou absurdo', () => {
    expect(validateStoreFile(withOffer({ price: -1 })).join()).toMatch(/price/);
    expect(validateStoreFile(withOffer({ price: 0 })).join()).toMatch(/price/);
    expect(validateStoreFile(withOffer({ price: 99999 })).join()).toMatch(/price/);
    expect(validateStoreFile(withOffer({ price: '1,29' })).join()).toMatch(/price/);
  });
  it('URLs que não são https', () => {
    expect(validateStoreFile(withOffer({ imageUrl: 'http://x.test/a.png' })).join()).toMatch(/https/);
    expect(validateStoreFile(withOffer({ sourceUrl: 'javascript:alert(1)' })).join()).toMatch(/sourceUrl/);
  });
  it('HTML no texto, campos a mais, loja trocada', () => {
    expect(validateStoreFile(withOffer({ name: 'Leite <img src=x onerror=alert(1)>' })).join()).toMatch(/HTML/);
    expect(validateStoreFile(withOffer({ extra: 1 })).join()).toMatch(/inesperado/);
    expect(validateStoreFile(withOffer({ storeId: 'lidl' })).join()).toMatch(/storeId/);
    expect(validateStoreFile(store, 'lidl').join()).toMatch(/devia ser lidl/);
  });
  it('um "<" solto não é HTML', () => {
    expect(validateStoreFile(withOffer({ name: 'Sacos < 5 kg' }))).toEqual([]);
  });
  it('postos: coordenadas fora do continente, preço absurdo, poucos postos', () => {
    const st = read('public/data/fuel/stations.json') as { stations: unknown[][] };
    const bad = structuredClone(st);
    (bad.stations[0] as unknown[])[7] = 51.5;
    expect(validateStations(bad).join()).toMatch(/lat/);
    const bad2 = structuredClone(st);
    (bad2.stations[0] as unknown[])[10] = { gs: [12, '2026-12-28T17:35Z'] };
    expect(validateStations(bad2).join()).toMatch(/preços\.gs/);
    expect(validateStations({ ...st, stations: st.stations.slice(0, 10) }).join()).toMatch(/fora de 500/);
  });
  it('parcerias: link http e HTML nas condições', () => {
    const p = read('public/data/fuel/partnerships.json') as { partnerships: Record<string, unknown>[] };
    expect(validatePartnerships({ ...p, partnerships: [{ ...p.partnerships[0], sourceUrl: 'http://x.test' }] }).join()).toMatch(/https/);
    expect(validatePartnerships({ ...p, partnerships: [{ ...p.partnerships[0], conditions: ['<a href=x>clica</a>'] }] }).join()).toMatch(/HTML/);
  });
});
