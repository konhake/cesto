import { Component, computed, inject, input, signal } from '@angular/core';
import { IonButton, IonContent, IonIcon, ModalController } from '@ionic/angular';
import type { Offer } from '../../../shared/offer';
import type { Dim } from '../../../shared/product-grouping';
import { eur, qty } from '../core/format';

export interface SheetOption {
  storeId: string;
  storeName: string;
  offer: Offer;
  price: number;
  unitPrice: number | null;
  note: string | null;
  cheapest: boolean;
  diff: number;
}

export interface AddSheetResult {
  storeId: string;
  qty: number;
}

/** Folha pequena: onde comprar (a mais barata já escolhida), quantas, Adicionar. */
@Component({
  selector: 'app-add-sheet',
  imports: [IonContent, IonButton, IonIcon],
  template: `
    <ion-content class="ion-padding">
      <h2 class="title">{{ title() }}</h2>

      @if (options().length > 1) {
        <p class="label">Onde?</p>
      }
      <div class="stores" role="radiogroup" aria-label="Loja">
        @for (o of options(); track o.storeId) {
          <button class="store" role="radio" [attr.aria-checked]="o.storeId === chosen()" [class.on]="o.storeId === chosen()" (click)="picked.set(o.storeId)">
            <span class="dot" aria-hidden="true"></span>
            <span class="who">
              <span class="name">{{ o.storeName }}</span>
              @if (o.cheapest) {
                <span class="good-tag">Mais barato</span>
              }
              <span class="muted small">{{ size(o) }}{{ o.note ? ' · ' + o.note : '' }}</span>
            </span>
            <span class="money">
              <span class="price">{{ eur(o.price) }}</span>
              @if (o.unitPrice != null && dim()) {
                <span class="muted small">{{ eur(o.unitPrice) }}/{{ dim() }}{{ o.diff > 0 ? ' (+' + eur(o.diff) + ')' : '' }}</span>
              }
            </span>
          </button>
        }
      </div>

      <p class="label">Quantas?</p>
      <div class="qty">
        <ion-button fill="outline" (click)="dec()" [disabled]="n() <= 1" aria-label="Menos"><ion-icon slot="icon-only" name="remove-outline" /></ion-button>
        <span class="n" aria-live="polite">{{ n() }}</span>
        <ion-button fill="outline" (click)="inc()" [disabled]="n() >= 99" aria-label="Mais"><ion-icon slot="icon-only" name="add-outline" /></ion-button>
        <span class="muted small total">{{ eur(total()) }}</span>
      </div>

      <ion-button class="go" expand="block" (click)="done()"><ion-icon slot="start" name="add-outline" />Adicionar</ion-button>
    </ion-content>
  `,
  styles: `
    .title { font-size: 1.15rem; margin: 8px 0 12px; line-height: 1.3; }
    .label { margin: 14px 0 6px; font-weight: 600; }
    .stores { display: flex; flex-direction: column; gap: 8px; }
    .store { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; padding: 12px 14px; min-height: 56px; border-radius: 14px; border: 1px solid var(--cesto-line); background: var(--ion-item-background); cursor: pointer; }
    .store.on { border: 2px solid var(--ion-color-primary); padding: 11px 13px; }
    .store:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .dot { flex: none; width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--cesto-muted); }
    .store.on .dot { border-color: var(--ion-color-primary); background: radial-gradient(var(--ion-color-primary) 45%, transparent 50%); }
    .who { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .name { font-weight: 600; }
    .money { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
    .price { font-weight: 700; font-size: 1.05rem; }
    .good-tag { align-self: flex-start; font-size: 0.75rem; font-weight: 700; color: var(--cesto-good); }
    .qty { display: flex; align-items: center; gap: 10px; }
    .qty ion-button { min-width: 48px; min-height: 48px; margin: 0; }
    .n { min-width: 2ch; text-align: center; font-size: 1.25rem; font-weight: 700; }
    .total { margin-left: auto; }
    .go { margin-top: 20px; min-height: 52px; }
  `,
})
export class AddSheetComponent {
  readonly title = input.required<string>();
  readonly options = input.required<SheetOption[]>();
  readonly dim = input<Dim | null>(null);
  private readonly modalCtrl = inject(ModalController);
  protected readonly eur = eur;

  protected readonly picked = signal<string | null>(null);
  protected readonly chosen = computed(() => this.picked() ?? this.options()[0]?.storeId ?? '');
  protected readonly n = signal(1);
  protected readonly total = computed(() => (this.options().find((o) => o.storeId === this.chosen())?.price ?? 0) * this.n());

  protected size(o: SheetOption): string {
    return qty(o.offer);
  }

  protected inc(): void {
    this.n.update((v) => Math.min(99, v + 1));
  }

  protected dec(): void {
    this.n.update((v) => Math.max(1, v - 1));
  }

  protected done(): void {
    void this.modalCtrl.dismiss({ storeId: this.chosen(), qty: this.n() } satisfies AddSheetResult, 'add');
  }
}
