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
          <img class="thumb" [src]="b.offer.imageUrl" alt="" loading="lazy" decoding="async" width="56" height="56" (error)="imgFailed.set(true)" />
        } @else {
          <div class="thumb thumb-none" aria-hidden="true">{{ g.label.charAt(0) }}</div>
        }
        <div class="ttl">
          <h3 class="name" [title]="g.label">{{ g.label }}</h3>
          <div class="sub one">{{ size() }}{{ b.offer.brand && !g.compared ? ' · ' + b.offer.brand : '' }}</div>
        </div>
        <div class="price">{{ eur(b.price) }}</div>
      </div>

      <div class="answer one">
        @if (g.compared) {
          <span class="best">Mais barato no {{ store(b.offer.storeId) }}{{ unit(b.unitPrice) ? ': ' + unit(b.unitPrice) : '' }}</span>
        } @else if (g.dim !== 'un' && unit(b.unitPrice)) {
          <span class="muted-t">{{ unit(b.unitPrice) }}</span>
        }
      </div>
      <div class="tags">
        @for (t of tags().slice(0, 2); track t) {
          <span class="tag">{{ t }}</span>
        }
        @if (tags().length > 2) {
          <span class="tag more" [attr.aria-label]="'Mais ' + (tags().length - 2) + ': ' + tags().slice(2).join(', ')">+{{ tags().length - 2 }}</span>
        }
      </div>

      <ul class="others" [attr.aria-label]="g.compared ? 'Outras lojas' : null">
        @if (g.compared) {
          @for (s of others(); track s.storeId) {
            <li><span class="st">{{ store(s.storeId) }}</span><span class="sub val">{{ unit(s.best.unitPrice) || eur(s.best.price) }} <span class="diff">(+{{ eur(s.diff) }})</span></span></li>
          }
        } @else {
          <li class="only"><span class="st">Só no {{ store(b.offer.storeId) }}</span></li>
        }
      </ul>

      <div class="foot">
        <span class="sub until">até {{ ddmm(g.validTo) }}</span>
        @if (g.variants.length > 1) {
          <button class="link" (click)="variants.emit()">Ver outras opções ({{ g.variants.length }})</button>
        }
      </div>

      @if (inCart()) {
        <ion-button class="add" expand="block" fill="outline" (click)="openCart.emit()"><ion-icon class="pop" slot="start" name="checkmark-outline" />No cesto</ion-button>
      } @else {
        <ion-button class="add" expand="block" (click)="add.emit()"><ion-icon slot="start" name="add-outline" />Adicionar ao cesto</ion-button>
      }
    </article>
  `,
  styles: `
    /* Altura única (--offer-card-h) e zonas de altura fixa: o conteúdo nunca estica o cartão,
       e o rodapé e o botão ficam sempre no mesmo sítio. Nada de JS a medir alturas. */
    :host { display: block; min-width: 0; height: var(--offer-card-h); }
    .card { display: flex; flex-direction: column; gap: 8px; height: 100%; min-width: 0; overflow: hidden; box-sizing: border-box; padding: 14px; border-radius: var(--glass-radius); background: var(--glass-bg); border: 1px solid var(--glass-border); box-shadow: var(--glass-highlight), var(--glass-shadow); outline: 1px solid var(--glass-edge); outline-offset: -1px; }
    .card > * { flex: none; min-width: 0; }
    .one { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .head { display: flex; gap: 12px; align-items: flex-start; }
    /* imagem e inicial sempre do mesmo tamanho (cores em styles.scss) */
    .thumb { width: var(--offer-thumb); height: var(--offer-thumb); box-sizing: border-box; border-radius: 12px; }
    .ttl { flex: 1; min-width: 0; }
    .name { margin: 0; font-size: 1rem; font-weight: 600; line-height: 1.3rem; height: 2.6rem; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .sub { font-size: 0.85rem; color: var(--cesto-muted); }
    .ttl .sub { display: block; height: 1.2rem; line-height: 1.2rem; }
    .price { flex: none; font-size: 1.35rem; font-weight: 700; line-height: 1.3; white-space: nowrap; }

    .answer { font-size: 0.85rem; height: 1.2rem; line-height: 1.2rem; }
    .best { color: var(--cesto-good); font-weight: 700; }
    .muted-t { color: var(--cesto-muted); }

    .tags { display: flex; flex-wrap: nowrap; gap: 4px; height: 1.5rem; overflow: hidden; }
    .tag { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem; line-height: 1.5rem; padding: 0 8px; border-radius: 999px; background: var(--glass-sep); color: var(--ion-text-color); }
    .tag.more { flex: none; }

    /* sempre 3 linhas reservadas; as que faltam ficam em branco */
    .others { list-style: none; margin: 0; padding: 0; font-size: 0.85rem; height: 5.25rem; overflow: hidden; }
    .others li { display: flex; justify-content: space-between; align-items: center; gap: 8px; height: 1.75rem; box-sizing: border-box; border-top: 1px solid var(--glass-sep); }
    .st { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .val { flex: none; white-space: nowrap; }
    .only .st { color: var(--cesto-muted); }
    .diff { color: var(--cesto-muted); }

    .foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: auto; height: 2.75rem; flex-wrap: nowrap; }
    .until { flex: none; white-space: nowrap; }
    .link { all: unset; cursor: pointer; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.85rem; color: var(--ion-color-primary); text-decoration: underline; min-height: 44px; line-height: 44px; }
    .link:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .add { margin: 0; height: 48px; min-height: 48px; --border-radius: 12px; text-transform: none; font-weight: 600; }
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
  /** Etiquetas numa só linha: desconto, nota do preço, cartão. Mostra 2 e "+N". */
  protected readonly tags = computed(() => {
    const b = this.best();
    const o = b.offer;
    const out: string[] = [];
    const p = promoLabel(o);
    if (p) out.push(p);
    if (b.note) out.push(`preço ${b.note}`);
    if (o.requiresLoyaltyCard) out.push(`com cartão ${this.data.allStores().find((s) => s.id === o.storeId)?.cardName ?? this.store(o.storeId)}`);
    return out;
  });

  protected store(id: string): string {
    return this.data.storeName(id);
  }

  protected unit(v: number | null): string {
    const d = this.group().dim;
    return v != null && d ? `${eur(v)}/${d}` : '';
  }
}
