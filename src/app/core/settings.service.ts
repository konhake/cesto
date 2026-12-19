import { Injectable, effect, signal, computed } from '@angular/core';

export type Theme = 'sistema' | 'claro' | 'escuro';
export type WeekChoice = 'esta' | 'proxima';

export interface Settings {
  /** Lojas desligadas pelo utilizador. */
  disabledStores: string[];
  /** Cartões de cliente por loja (ausente = tenho cartão). */
  cards: Record<string, boolean>;
  extraStoreCost: number;
  countVouchers: boolean;
  theme: Theme;
  week: WeekChoice;
  maxStores: 2 | 3;
  /** Filtro de tamanho razoável para itens gerais (× a embalagem típica). */
  sizeFactor: number;
  ignoreIncomplete: boolean;
}

const KEY = 'cesto.definicoes.v1';
const DEFAULTS: Settings = {
  disabledStores: [],
  cards: {},
  extraStoreCost: 3,
  countVouchers: false,
  theme: 'sistema',
  week: 'esta',
  maxStores: 2,
  sizeFactor: 4,
  ignoreIncomplete: false,
};

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly settings = signal<Settings>(load());

  readonly disabled = computed(() => new Set(this.settings().disabledStores));
  readonly week = computed(() => this.settings().week);

  constructor() {
    effect(() => localStorage.setItem(KEY, JSON.stringify(this.settings())));
    // tema: classe "ion-palette-dark" no <html>
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const t = this.settings().theme;
      const dark = t === 'escuro' || (t === 'sistema' && media.matches);
      document.documentElement.classList.toggle('ion-palette-dark', dark);
      // barra do sistema da mesma cor que a barra de topo (vidro)
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#1a221f' : '#f6f8f7'));
    };
    media.addEventListener('change', apply);
    effect(apply);
  }

  update(patch: Partial<Settings>): void {
    this.settings.update((s) => ({ ...s, ...patch }));
  }

  hasCard(storeId: string): boolean {
    return this.settings().cards[storeId] !== false;
  }

  setCard(storeId: string, on: boolean): void {
    this.settings.update((s) => ({ ...s, cards: { ...s.cards, [storeId]: on } }));
  }

  setStoreEnabled(storeId: string, on: boolean): void {
    this.settings.update((s) => {
      const set = new Set(s.disabledStores);
      if (on) set.delete(storeId);
      else set.add(storeId);
      return { ...s, disabledStores: [...set] };
    });
  }
}
