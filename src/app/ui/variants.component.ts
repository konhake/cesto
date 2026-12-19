import { Component, inject, input } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonTitle, IonToolbar, ModalController } from '@ionic/angular';
import type { PricedOffer, ProductGroup } from '../../../shared/product-grouping';
import { DataService } from '../core/data.service';
import { ddmm, eur, qty } from '../core/format';

/** "Ver outras opções": todas as marcas e tamanhos do grupo, do mais barato por kg/l/un. */
@Component({
  selector: 'app-variants',
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem, IonLabel],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ group().label }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()" aria-label="Fechar"><ion-icon slot="icon-only" name="close-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <p class="muted small pad">Toca numa opção para a adicionar ao cesto.</p>
      <ion-list lines="full">
        @for (v of group().variants; track v.offer.id; let first = $first) {
          <ion-item button detail="false" (click)="pick(v)">
            <ion-label class="ion-text-wrap">
              <div class="name">{{ v.offer.name }}</div>
              <div class="muted small">
                {{ data.storeName(v.offer.storeId) }} · {{ size(v) }}{{ v.offer.brand ? ' · ' + v.offer.brand : '' }} · até {{ ddmm(v.offer.validTo) }}
              </div>
              @if (first) {
                <div class="good small strong">Mais barato por {{ group().dim }}</div>
              }
            </ion-label>
            <div slot="end" class="money">
              <div class="price">{{ eur(v.price) }}</div>
              @if (v.unitPrice != null && group().dim) {
                <div class="muted small">{{ eur(v.unitPrice) }}/{{ group().dim }}</div>
              }
            </div>
          </ion-item>
        }
      </ion-list>
    </ion-content>
  `,
  styles: `
    .pad { padding: 12px 16px 0; margin: 0; }
    .name { font-weight: 600; }
    .money { text-align: right; }
    .price { font-weight: 700; }
    .good { color: var(--cesto-good); margin-top: 2px; }
  `,
})
export class VariantsComponent {
  readonly group = input.required<ProductGroup>();
  protected readonly data = inject(DataService);
  private readonly modalCtrl = inject(ModalController);
  protected readonly eur = eur;
  protected readonly ddmm = ddmm;

  protected size(v: PricedOffer): string {
    return qty(v.offer);
  }

  protected pick(v: PricedOffer): void {
    void this.modalCtrl.dismiss(v, 'pick');
  }

  protected close(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }
}
