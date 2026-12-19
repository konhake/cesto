import { Component, computed, inject } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonList, IonListHeader, IonTitle, IonToolbar, ModalController } from '@ionic/angular';
import type { Choice, ListItem } from '../../../shared/compare';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { eur } from '../core/format';
import { OfferLineComponent } from './offer-line.component';

/** Alternativas de um item: melhor preço em cada loja e outras opções na loja escolhida. */
@Component({
  selector: 'app-alternatives',
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem, IonListHeader, OfferLineComponent],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="modalCtrl.dismiss()" aria-label="Fechar"><ion-icon slot="icon-only" name="close-outline" /></ion-button>
        </ion-buttons>
        <ion-title>{{ item.name }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        <ion-list-header>Em cada loja</ion-list-header>
        <ion-list>
          @for (c of perStore(); track c.offer.id) {
            <ion-item lines="full">
              <app-offer-line [offer]="c.offer" [storeName]="data.storeName(c.offer.storeId)" [showValidity]="true" [extra]="c.offer.storeId === chosenStore ? 'Escolhida' : null" />
            </ion-item>
            <div class="reason muted small">{{ c.reason }} · total {{ eur(c.cost.total) }}</div>
          }
        </ion-list>
        @if (others().length) {
          <ion-list-header>Outras opções em {{ data.storeName(chosenStore) }}</ion-list-header>
          <ion-list>
            @for (c of others(); track c.offer.id) {
              <ion-item lines="full">
                <app-offer-line [offer]="c.offer" />
              </ion-item>
              <div class="reason muted small">total {{ eur(c.cost.total) }}</div>
            }
          </ion-list>
        }
      </div>
    </ion-content>
  `,
  styles: `.reason { padding: 0 16px 10px; margin-top: -4px; }`,
})
export class AlternativesComponent {
  item!: ListItem;
  chosenStore = '';
  // não pode chamar-se `modal`: o Ionic usa esse nome nos componentes abertos num ion-modal
  protected readonly modalCtrl = inject(ModalController);
  protected readonly data = inject(DataService);
  private readonly compare = inject(CompareService);
  protected readonly eur = eur;

  private readonly quote = computed(() => this.compare.quoteById().get(this.item.id) ?? this.compare.quoteFor(this.item));
  protected readonly perStore = computed<Choice[]>(() => [...this.quote().best.values()].sort((a, b) => a.cost.total - b.cost.total));
  protected readonly others = computed<Choice[]>(() => (this.quote().alternatives.get(this.chosenStore) ?? []).slice(1, 8));
}
