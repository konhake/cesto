import { Component, computed, input, signal } from '@angular/core';
import type { Offer } from '../../../shared/offer';
import { ddmm, discountPct, eur, promoLabel, qty, unitPriceLabel } from '../core/format';

/** Conteúdo de uma linha de oferta (para pôr dentro de um ion-item). */
@Component({
  selector: 'app-offer-line',
  template: `
    @let o = offer();
    @if (o.imageUrl && !imgFailed()) {
      <img class="thumb" [src]="o.imageUrl" alt="" loading="lazy" decoding="async" width="52" height="52" (error)="imgFailed.set(true)" />
    } @else {
      <div class="thumb thumb-none" aria-hidden="true">{{ initial() }}</div>
    }
    <div class="txt">
      <div class="name">{{ o.name }}</div>
      <div class="meta muted small">
        @if (storeName()) {
          <span class="strong store">{{ storeName() }}</span>
          @if (meta()) {
            ·
          }
        }
        {{ meta() }}
      </div>
      <div class="tags">
        @if (pct()) {
          <span class="pill deal">-{{ pct() }}%</span>
        } @else if (promo()) {
          <span class="pill deal">{{ promo() }}</span>
        }
        @if (o.promo && pct() && promo() && o.promo.type !== 'percent') {
          <span class="pill deal">{{ promo() }}</span>
        }
        @if (o.isStoreBrand) {
          <span class="pill">Marca da loja</span>
        }
        @if (o.requiresLoyaltyCard) {
          <span class="pill">Com cartão{{ o.priceNoCard ? ' · sem: ' + noCard() : '' }}</span>
        }
        @if (showValidity()) {
          <span class="pill">até {{ until() }}</span>
        }
        @if (extra()) {
          <span class="pill warn">{{ extra() }}</span>
        }
      </div>
    </div>
    <div class="right">
      <div class="price">{{ price() }}</div>
      @if (o.priceBefore) {
        <div class="before">{{ before() }}</div>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      gap: 12px;
      align-items: center;
      width: 100%;
      padding: 8px 0;
    }
    .txt {
      flex: 1;
      min-width: 0;
    }
    .name {
      font-weight: 600;
      line-height: 1.25;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .meta {
      margin-top: 2px;
    }
    .tags {
      margin-top: 4px;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 0;
    }
    .right {
      text-align: right;
      flex: none;
    }
  `,
})
export class OfferLineComponent {
  readonly offer = input.required<Offer>();
  readonly storeName = input<string | null>(null);
  readonly showValidity = input(false);
  readonly extra = input<string | null>(null);

  protected readonly q = computed(() => qty(this.offer()));
  protected readonly upl = computed(() => unitPriceLabel(this.offer()));
  protected readonly pct = computed(() => discountPct(this.offer()));
  protected readonly promo = computed(() => promoLabel(this.offer()));
  protected readonly price = computed(() => eur(this.offer().price));
  protected readonly before = computed(() => eur(this.offer().priceBefore));
  protected readonly noCard = computed(() => eur(this.offer().priceNoCard));
  protected readonly until = computed(() => ddmm(this.offer().validTo));

  protected readonly imgFailed = signal(false);
  protected readonly initial = computed(() => (this.storeName() || this.offer().name).trim().charAt(0).toUpperCase());
  /** Marca · quantidade · €/kg, só com as partes que existem. */
  protected readonly meta = computed(() => [this.offer().brand, this.q(), this.upl()].filter((x) => !!x).join(' · '));
}
