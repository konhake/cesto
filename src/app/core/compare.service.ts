import { Injectable, computed, inject } from '@angular/core';
import {
  assign,
  bestSplit,
  type CompareContext,
  expiresEarly,
  type ItemQuote,
  type ListItem,
  type Plan,
  quoteItem,
  singleStoreTotals,
  startsLate,
  validInWeek,
  weekWindow,
} from '../../../shared/compare';
import type { Offer } from '../../../shared/offer';
import { DataService } from './data.service';
import { ListsService } from './lists.service';
import { SettingsService } from './settings.service';

@Injectable({ providedIn: 'root' })
export class CompareService {
  private readonly data = inject(DataService);
  private readonly lists = inject(ListsService);
  private readonly settings = inject(SettingsService);

  readonly week = computed(() => weekWindow(this.settings.week()));

  /** Lojas ativas e com dados. */
  readonly storeIds = computed(() => {
    const disabled = this.settings.disabled();
    return this.data
      .storesWithData()
      .map((s) => s.id)
      .filter((id) => !disabled.has(id));
  });

  /** Ofertas das lojas ativas válidas na semana escolhida. */
  readonly validOffers = computed<Offer[]>(() => {
    const ids = new Set(this.storeIds());
    const w = this.week();
    return this.data.allOffers().filter((o) => ids.has(o.storeId) && validInWeek(o, w));
  });

  readonly ctx = computed<CompareContext>(() => {
    const s = this.settings.settings();
    const cards = new Set(this.storeIds().filter((id) => this.settings.hasCard(id)));
    return {
      offers: this.validOffers(),
      storeIds: this.storeIds(),
      price: { cards, countVouchers: s.countVouchers },
      sizeSanityFactor: s.sizeFactor,
    };
  });

  /** Itens por comprar (os marcados como comprados não entram nas contas). */
  readonly pending = computed(() => this.lists.items().filter((i) => !i.done));

  readonly quotes = computed<ItemQuote[]>(() => {
    const ctx = this.ctx();
    return this.pending().map((i) => quoteItem(i, ctx));
  });

  readonly quoteById = computed(() => new Map(this.quotes().map((q) => [q.item.id, q])));

  readonly priced = computed(() => this.quotes().filter((q) => q.best.size > 0));
  readonly unpriced = computed(() => this.quotes().filter((q) => q.best.size === 0).map((q) => q.item));

  readonly singleTotals = computed(() => {
    const all = singleStoreTotals(this.priced(), this.storeIds());
    return this.settings.settings().ignoreIncomplete ? all.filter((t) => t.coversAll) : all;
  });

  /** Melhor plano com 1, 2 e 3 lojas (o Poupar mostra sempre as três hipóteses). */
  readonly split = computed(() => bestSplit(this.priced(), this.storeIds(), 3, this.settings.settings().extraStoreCost));

  /** Quote de um item sozinho (para pré-visualizar no editor). */
  quoteFor(item: ListItem): ItemQuote {
    return quoteItem(item, this.ctx());
  }

  manualPlan(stores: readonly string[]): Plan {
    return assign(this.priced(), stores);
  }

  /** Avisos de validade para uma oferta na semana escolhida. */
  validityNote(o: Offer): string | null {
    const w = this.week();
    if (expiresEarly(o, w)) return `até ${o.validTo.slice(8, 10)}/${o.validTo.slice(5, 7)}`;
    if (startsLate(o, w)) return `a partir de ${o.validFrom.slice(8, 10)}/${o.validFrom.slice(5, 7)}`;
    return null;
  }
}
