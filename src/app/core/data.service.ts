import { safeUrl } from '../../../shared/security';
import { warmOffer } from '../../../shared/product-grouping';
import { Injectable, computed, signal } from '@angular/core';
import type { DataIndex, Offer, StoreIndexEntry } from '../../../shared/offer';
import { REMOTE_DATA_URL, fetchSnapshot, isNativeApp, readSnapshot, saveSnapshot, type Snapshot } from './data-source';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

@Injectable({ providedIn: 'root' })
export class DataService {
  readonly index = signal<DataIndex | null>(null);
  readonly offersByStore = signal<Record<string, Offer[]>>({});
  readonly state = signal<LoadState>('idle');
  readonly error = signal<string | null>(null);
  /** Lojas cujo ficheiro não carregou (rede), mesmo com o índice ok. */
  readonly failedStores = signal<string[]>([]);
  /** De onde vieram os dados mostrados. */
  readonly source = signal<Snapshot['source'] | null>(null);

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
      const snap = isNativeApp() ? await this.loadNative(cache) : await fetchSnapshot('data/', cache, 'online');
      // limpa e prepara as ofertas aos bocados (cada um < ~12 ms): o loading continua a animar no Android
      const offers = await cleanOffers(snap.offers);
      this.index.set(snap.index);
      this.offersByStore.set(offers);
      this.failedStores.set(snap.failed);
      this.source.set(snap.source);
      this.state.set('ready');
    } catch (e) {
      this.error.set('Não foi possível carregar os folhetos. Verifica a ligação e tenta de novo.');
      this.state.set(this.index() ? 'ready' : 'error');
      console.warn(e);
    }
  }

  /**
   * App Android: primeiro os dados publicados online (e guarda-os no telemóvel);
   * sem rede, a cópia guardada ou os dados que vieram com a app, o que for mais recente.
   */
  private async loadNative(cache: RequestCache): Promise<Snapshot> {
    if (REMOTE_DATA_URL) {
      try {
        const s = await fetchSnapshot(REMOTE_DATA_URL, cache, 'online');
        saveSnapshot(s).catch((e) => console.warn(e));
        return s;
      } catch (e) {
        console.warn(e);
      }
    }
    const [saved, bundled] = await Promise.all([readSnapshot(), fetchSnapshot('data/', 'no-cache', 'incluido').catch(() => null)]);
    const newest = [saved, bundled]
      .filter((x): x is Snapshot => x !== null)
      .sort((a, b) => b.index.generatedAt.localeCompare(a.index.generatedAt))[0];
    if (!newest) throw new Error('sem dados');
    if (REMOTE_DATA_URL) this.error.set('Sem ligação: a mostrar os últimos dados guardados no telemóvel.');
    return newest;
  }
}

/** Cede a vez ao resto da página (timers, animação, toques). MessageChannel: não é atrasado como o setTimeout em segundo plano. */
function yieldToPage(): Promise<void> {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => (ch.port1.close(), resolve());
    ch.port2.postMessage(0);
  });
}

/**
 * Imagens e links das ofertas: só https (o resto é ignorado em vez de chegar a um <img> ou <a>).
 * Também deixa em cache a chave e o nome de cada oferta (warmOffer). Trabalha em fatias de ~12 ms.
 */
async function cleanOffers(byStore: Record<string, Offer[]>): Promise<Record<string, Offer[]>> {
  const out: Record<string, Offer[]> = {};
  let since = performance.now();
  for (const [k, list] of Object.entries(byStore)) {
    const clean: Offer[] = new Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const o = list[i]!;
      const img = o.imageUrl ? safeUrl(o.imageUrl) : null;
      const c = img === (o.imageUrl ?? null) ? o : { ...o, imageUrl: img };
      warmOffer(c);
      clean[i] = c;
      if (performance.now() - since > 12) {
        await yieldToPage();
        since = performance.now();
      }
    }
    out[k] = clean;
  }
  return out;
}
