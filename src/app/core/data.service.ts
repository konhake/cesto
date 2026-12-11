import { Injectable, computed, signal } from '@angular/core';
import type { DataIndex, Offer, StoreFile, StoreIndexEntry } from '../../../shared/offer';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

@Injectable({ providedIn: 'root' })
export class DataService {
  readonly index = signal<DataIndex | null>(null);
  readonly offersByStore = signal<Record<string, Offer[]>>({});
  readonly state = signal<LoadState>('idle');
  readonly error = signal<string | null>(null);
  /** Lojas cujo ficheiro não carregou (rede), mesmo com o índice ok. */
  readonly failedStores = signal<string[]>([]);

  /** Lojas com dados (ok ou desatualizadas). */
  readonly storesWithData = computed<StoreIndexEntry[]>(() => (this.index()?.stores ?? []).filter((s) => s.file && this.offersByStore()[s.id]));
  readonly allStores = computed<StoreIndexEntry[]>(() => this.index()?.stores ?? []);
  readonly allOffers = computed<Offer[]>(() => Object.values(this.offersByStore()).flat());

  storeName(id: string): string {
    return this.index()?.stores.find((s) => s.id === id)?.name ?? id;
  }

  store(id: string): StoreIndexEntry | undefined {
    return this.index()?.stores.find((s) => s.id === id);
  }

  async load(force = false): Promise<void> {
    if (this.state() === 'loading') return;
    this.state.set('loading');
    this.error.set(null);
    const cache: RequestCache = force ? 'reload' : 'no-cache';
    try {
      const r = await fetch('data/index.json', { cache });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const idx = (await r.json()) as DataIndex;
      const failed: string[] = [];
      const entries = await Promise.all(
        idx.stores
          .filter((s) => s.file)
          .map(async (s) => {
            try {
              const rs = await fetch(`data/${s.file}`, { cache });
              if (!rs.ok) throw new Error(String(rs.status));
              const f = (await rs.json()) as StoreFile;
              return [s.id, f.offers] as const;
            } catch {
              failed.push(s.id);
              return null;
            }
          }),
      );
      const map: Record<string, Offer[]> = {};
      for (const e of entries) if (e) map[e[0]] = e[1];
      this.index.set(idx);
      this.offersByStore.set(map);
      this.failedStores.set(failed);
      this.state.set('ready');
    } catch (e) {
      this.error.set('Não foi possível carregar os folhetos. Verifica a ligação e tenta de novo.');
      this.state.set(this.index() ? 'ready' : 'error');
      console.warn(e);
    }
  }
}
