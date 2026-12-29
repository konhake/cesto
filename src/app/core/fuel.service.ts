import { safeUrl } from '../../../shared/security';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  type BrandStat,
  type Effective,
  type FuelFamily,
  type FuelIndex,
  type Partnership,
  type PartnershipsFile,
  type Row,
  type Station,
  type StationsFile,
  type Zone,
  brandStats,
  effectivePrice,
  expandStation,
  fuelTypeFor,
  hasAdditive,
  partnershipsFor,
  rowsFor,
  sortRows,
  summarize,
  whereWorthIt,
} from '../../../shared/fuel';
import { REMOTE_DATA_URL, isNativeApp, kvGet, kvSet } from './data-source';
import { SettingsService } from './settings.service';

/** Escolhas guardadas só neste dispositivo. A localização exata nunca é guardada. */
export interface FuelPrefs {
  family: FuelFamily;
  additive: boolean;
  district: string | null;
  municipality: string | null;
  radiusKm: 5 | 10 | 25;
  litres: number;
  countDiscounts: boolean;
  cards: string[];
}

const KEY = 'cesto.combustivel.v1';
const DEFAULTS: FuelPrefs = { family: 'gasoleo', additive: false, district: null, municipality: null, radiusKm: 10, litres: 40, countDiscounts: false, cards: [] };

function loadPrefs(): FuelPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<FuelPrefs>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

interface Snapshot {
  index: FuelIndex;
  stations: StationsFile;
  partnerships: PartnershipsFile | null;
}

export type GeoState = 'off' | 'asking' | 'on' | 'denied' | 'unavailable';

@Injectable({ providedIn: 'root' })
export class FuelService {
  private readonly settings = inject(SettingsService);

  readonly prefs = signal<FuelPrefs>(loadPrefs());
  readonly state = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly offline = signal(false);
  readonly index = signal<FuelIndex | null>(null);
  readonly stations = signal<Station[]>([]);
  readonly partnerships = signal<Partnership[]>([]);

  /** Localização só em memória, durante a sessão. */
  readonly here = signal<{ lat: number; lon: number } | null>(null);
  readonly geo = signal<GeoState>('off');
  readonly sortBy = signal<'preco' | 'distancia'>('preco');
  readonly brandFilter = signal<string | null>(null);

  readonly fuel = computed(() => fuelTypeFor(this.prefs().family, this.prefs().additive && hasAdditive(this.prefs().family)));
  readonly zone = computed<Zone>(() => {
    const p = this.prefs();
    const h = this.here();
    if (h) return { kind: 'perto', lat: h.lat, lon: h.lon, radiusKm: p.radiusKm };
    if (p.district && p.municipality) return { kind: 'concelho', district: p.district, municipality: p.municipality };
    if (p.district) return { kind: 'distrito', district: p.district };
    return { kind: 'pais' };
  });
  readonly zoneLabel = computed(() => {
    const z = this.zone();
    if (z.kind === 'perto') return `até ${z.radiusKm} km de ti`;
    if (z.kind === 'concelho') return z.municipality;
    if (z.kind === 'distrito') return `distrito de ${z.district}`;
    return 'todo o país';
  });

  /** Todos os postos da zona (antes do filtro de marca). */
  readonly zoneRows = computed<Row[]>(() => rowsFor(this.stations(), this.fuel(), this.zone()));
  readonly summary = computed(() => summarize(this.zoneRows()));
  readonly brands = computed<BrandStat[]>(() => brandStats(this.zoneRows()));
  readonly rows = computed<Row[]>(() => {
    const f = this.brandFilter();
    const top = new Set(this.brandChips().map((b) => b.group));
    const rows = f === null ? this.zoneRows() : f === 'outras' ? this.zoneRows().filter((r) => !top.has(r.station.brandGroup)) : this.zoneRows().filter((r) => r.station.brandGroup === f);
    return sortRows(rows, this.here() ? this.sortBy() : 'preco');
  });
  /** Chips de marca: as 6 com mais postos na zona; o resto em "Outras". */
  readonly brandChips = computed(() => {
    const count = new Map<string, { label: string; n: number }>();
    for (const r of this.zoneRows()) {
      const g = r.station.brandGroup;
      if (g === 'sem-marca') continue;
      const c = count.get(g) ?? { label: this.brands().find((b) => b.group === g)?.label ?? r.station.brand, n: 0 };
      c.n++;
      count.set(g, c);
    }
    return [...count.entries()]
      .sort((a, b) => b[1].n - a[1].n)
      .slice(0, 6)
      .map(([group, v]) => ({ group, label: v.label }));
  });

  readonly today = signal(new Date().toISOString().slice(0, 10));
  readonly cards = computed(() => new Set(this.prefs().countDiscounts ? this.prefs().cards : []));
  /** Cartões/apps que aparecem nas parcerias (para "Tenho…"). */
  readonly cardOptions = computed(() => {
    const m = new Map<string, string>();
    for (const p of this.partnerships()) if (p.requiresCard && p.cardLabel) m.set(p.requiresCard, p.cardLabel);
    return [...m.entries()].map(([id, label]) => ({ id, label }));
  });
  readonly compensa = computed(() => (this.prefs().countDiscounts ? whereWorthIt(this.zoneRows(), this.fuel(), this.partnerships(), this.cards(), this.today()) : null));

  effective(row: Row): Effective | null {
    if (!this.prefs().countDiscounts) return null;
    return effectivePrice(row, this.fuel(), this.partnerships(), this.cards(), this.today());
  }

  partnershipsOf(row: Row): Partnership[] {
    return partnershipsFor(row.station, this.fuel(), this.partnerships(), this.today());
  }

  /** Tem o cartão desta loja nas definições do Cesto (e a loja está ligada)? */
  hasStoreCard(storeId: string): boolean {
    return !this.settings.disabled().has(storeId) && this.settings.settings().cards[storeId] !== false;
  }

  constructor() {
    effect(() => localStorage.setItem(KEY, JSON.stringify(this.prefs())));
  }

  update(patch: Partial<FuelPrefs>): void {
    this.prefs.update((p) => ({ ...p, ...patch }));
  }

  setZone(district: string | null, municipality: string | null): void {
    this.here.set(null);
    this.geo.set('off');
    this.brandFilter.set(null);
    this.update({ district, municipality });
  }

  /** "Perto de mim": só pede a localização quando o utilizador toca. */
  locate(): void {
    if (!('geolocation' in navigator)) {
      this.geo.set('unavailable');
      return;
    }
    this.geo.set('asking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // arredondada a ~100 m; fica só em memória
        this.here.set({ lat: Math.round(pos.coords.latitude * 1000) / 1000, lon: Math.round(pos.coords.longitude * 1000) / 1000 });
        this.geo.set('on');
        this.brandFilter.set(null);
      },
      (err) => this.geo.set(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  }

  stopLocating(): void {
    this.here.set(null);
    this.geo.set('off');
    this.sortBy.set('preco');
  }

  async load(force = false): Promise<void> {
    if (this.state() === 'loading' || (this.state() === 'ready' && !force)) return;
    this.state.set('loading');
    const cache: RequestCache = force ? 'reload' : 'no-cache';
    try {
      const snap = await this.fetchSnap(isNativeApp() && REMOTE_DATA_URL ? REMOTE_DATA_URL : 'data/', cache);
      this.apply(snap);
      this.offline.set(false);
      if (isNativeApp()) kvSet('combustivel', snap).catch((e) => console.warn(e));
    } catch (e) {
      console.warn(e);
      const saved = isNativeApp() ? await kvGet<Snapshot>('combustivel') : null;
      const bundled = saved ? null : await this.fetchSnap('data/', 'no-cache').catch(() => null);
      const snap = saved ?? bundled;
      if (snap) {
        this.apply(snap);
        this.offline.set(true);
      } else {
        this.state.set('error');
      }
    }
  }

  private apply(s: Snapshot): void {
    this.index.set(s.index);
    this.stations.set(s.stations.stations.map(expandStation));
    // só entradas com link https: o ficheiro é editado à mão
    this.partnerships.set((s.partnerships?.partnerships ?? []).filter((p) => !!safeUrl(p.sourceUrl)));
    this.today.set(new Date().toISOString().slice(0, 10));
    this.state.set('ready');
  }

  private async fetchSnap(base: string, cache: RequestCache): Promise<Snapshot> {
    const get = async <T>(f: string): Promise<T> => {
      const r = await fetch(`${base}fuel/${f}`, { cache });
      if (!r.ok) throw new Error(`HTTP ${r.status} em ${f}`);
      return (await r.json()) as T;
    };
    const index = await get<FuelIndex>('index.json');
    const [stations, partnerships] = await Promise.all([get<StationsFile>(index.file), get<PartnershipsFile>('partnerships.json').catch(() => null)]);
    return { index, stations, partnerships };
  }
}
