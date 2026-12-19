import { Component, computed, inject, input, output, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import type { ProductGroup } from '../../../shared/product-grouping';
import { DataService } from '../core/data.service';
import { ddmm, eur, promoLabel, qty } from '../core/format';

/**
 * Cartão de produto comparado: a resposta ("Mais barato no Aldi"), as outras lojas com a
 * diferença, e uma só ação ("+ Adicionar ao cesto").
 */
@Component({
  selector: 'app-group-card',
  imports: [IonButton, IonIcon],
  template: `
    @let g = group();
    @let b = best();
    <article class="card" [class.compared]="g.compared">
      <div class="head">
        @if (b.offer.imageUrl && !imgFailed()) {
          <img class="thumb" [src]="b.offer.imageUrl" alt="" loading="lazy" (error)="imgFailed.set(true)" />
        } @else {
          <div class="thumb thumb-none" aria-hidden="true">{{ g.label.charAt(0) }}</div>
        }
        <div class="ttl">
          <h3 class="name">{{ g.label }}</h3>
          <div class="sub">{{ size() }}{{ b.offer.brand && !g.compared ? ' · ' + b.offer.brand : '' }}</div>
        </div>
        <div class="price">{{ eur(b.price) }}</div>
      </div>

      <div class="answer">
        @if (g.compared) {
          <span class="best">Mais barato no {{ store(b.offer.storeId) }}{{ unit(b.unitPrice) ? ': ' + unit(b.unitPrice) : '' }}</span>
        } @else {
          <span>Só no {{ store(b.offer.storeId) }}{{ unit(b.unitPrice) && g.dim !== 'un' ? ' · ' + unit(b.unitPrice) : '' }}</span>
        }
      </div>
      <div class="tags">
        @if (promo(); as p) {
          <span class="tag">{{ p }}</span>
        }
        @if (b.note) {
          <span class="tag">preço {{ b.note }}</span>
        }
        @if (cardName(); as c) {
          <span class="tag">com cartão {{ c }}</span>
        }
      </div>

      @if (g.compared) {
        <ul class="others" aria-label="Outras lojas">
          @for (s of others(); track s.storeId) {
            <li><span>{{ store(s.storeId) }}</span><span class="sub">{{ unit(s.best.unitPrice) || eur(s.best.price) }} <span class="diff">(+{{ eur(s.diff) }})</span></span></li>
          }
        </ul>
      }

      <div class="foot">
        <span class="sub">até {{ ddmm(g.validTo) }}</span>
        @if (g.variants.length > 1) {
          <button class="link" (click)="variants.emit()">Ver outras opções ({{ g.variants.length }})</button>
        }
      </div>

      @if (inCart()) {
        <ion-button class="add" expand="block" fill="outline" (click)="openCart.emit()"><ion-icon slot="start" name="checkmark-outline" />No cesto</ion-button>
      } @else {
        <ion-button class="add" expand="block" (click)="add.emit()"><ion-icon slot="start" name="add-outline" />Adicionar ao cesto</ion-button>
      }
    </article>
  `,
  styles: `
    :host { display: block; }
    .card { display: flex; flex-direction: column; gap: 8px; height: 100%; box-sizing: border-box; padding: 14px; border-radius: var(--glass-radius); background: var(--glass-bg); border: 1px solid var(--glass-border); box-shadow: var(--glass-highlight), var(--glass-shadow); outline: 1px solid var(--glass-edge); outline-offset: -1px; }
    .head { display: flex; gap: 12px; align-items: flex-start; }
    .ttl { flex: 1; min-width: 0; }
    .name { margin: 0; font-size: 1rem; font-weight: 600; line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .sub { font-size: 0.85rem; color: var(--cesto-muted); }
    .price { font-size: 1.35rem; font-weight: 700; white-space: nowrap; }
    .answer { font-size: 0.85rem; }
    .best { color: var(--cesto-good); font-weight: 700; }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; }
    .tags:empty { display: none; }
    .tag { font-size: 0.85rem; padding: 2px 8px; border-radius: 999px; background: var(--glass-sep); color: var(--ion-text-color); }
    .others { list-style: none; margin: 0; padding: 0; font-size: 0.85rem; }
    .others li { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-top: 1px solid var(--glass-sep); }
    .diff { color: var(--cesto-muted); }
    .foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: auto; flex-wrap: wrap; }
    .link { all: unset; cursor: pointer; font-size: 0.85rem; color: var(--ion-color-primary); text-decoration: underline; min-height: 44px; display: inline-flex; align-items: center; }
    .link:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .add { margin: 0; min-height: 48px; --border-radius: 12px; text-transform: none; font-weight: 600; }
  `,
})
export class GroupCardComponent {
  readonly group = input.required<ProductGroup>();
  readonly inCart = input(false);
  readonly add = output<void>();
  readonly variants = output<void>();
  readonly openCart = output<void>();
  private readonly data = inject(DataService);
  protected readonly eur = eur;
  protected readonly ddmm = ddmm;
  protected readonly imgFailed = signal(false);

  protected readonly best = computed(() => this.group().stores[0]!.best);
  protected readonly others = computed(() => this.group().stores.slice(1, 4));
  protected readonly size = computed(() => qty(this.best().offer));
  protected readonly promo = computed(() => promoLabel(this.best().offer));
  protected readonly cardName = computed(() => {
    const o = this.best().offer;
    return o.requiresLoyaltyCard ? (this.data.allStores().find((s) => s.id === o.storeId)?.cardName ?? this.store(o.storeId)) : null;
  });

  protected store(id: string): string {
    return this.data.storeName(id);
  }

  protected unit(v: number | null): string {
    const d = this.group().dim;
    return v != null && d ? `${eur(v)}/${d}` : '';
  }
}
