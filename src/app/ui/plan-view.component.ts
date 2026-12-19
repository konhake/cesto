import { Component, inject, input, output } from '@angular/core';
import { IonIcon, IonItem, IonLabel, IonList } from '@ionic/angular';
import type { AssignedLine, Plan } from '../../../shared/compare';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { eur, qty } from '../core/format';

/** Detalhe de um plano: por loja, os itens, o produto escolhido e porquê. */
@Component({
  selector: 'app-plan-view',
  imports: [IonList, IonItem, IonLabel, IonIcon],
  template: `
    @for (sp of plan().stores; track sp.storeId) {
      <div class="store-head">
        <span>Em <strong>{{ data.storeName(sp.storeId) }}</strong> · {{ sp.lines.length }} {{ sp.lines.length === 1 ? 'item' : 'itens' }}</span>
        <span class="price">{{ eur(sp.subtotal) }}</span>
      </div>
      <ion-list lines="inset">
        @for (l of sp.lines; track l.item.id) {
          <ion-item button detail="true" (click)="lineClick.emit(l)">
            <ion-label class="ion-text-wrap">
              <div class="strong">{{ l.item.mode === 'especifico' && l.item.pinned ? l.item.pinned.name : l.item.name }}</div>
              <div class="small">
                {{ l.choice.offer.name }}
                @if (q(l)) {
                  · {{ q(l) }}
                }
                · {{ l.choice.cost.units }} × {{ eur(l.choice.offer.price) }}
              </div>
              <div class="muted tiny">{{ l.choice.reason }}</div>
              <div class="tags">
                @if (l.choice.kind === 'equivalente') {
                  <span class="pill warn">Equivalente</span>
                }
                @if (compare.validityNote(l.choice.offer); as v) {
                  <span class="pill warn"><ion-icon name="time-outline" /> {{ v }}</span>
                }
                @if (l.choice.offer.requiresLoyaltyCard) {
                  <span class="pill">Com cartão</span>
                }
                @if (l.choice.cost.voucherBack > 0) {
                  <span class="pill">{{ eur(l.choice.cost.voucherBack) }} em vale</span>
                }
              </div>
            </ion-label>
            <span slot="end" class="price">{{ eur(l.choice.cost.total) }}</span>
          </ion-item>
        }
      </ion-list>
    }
    @if (plan().missing.length) {
      <p class="note warn">
        <ion-icon name="warning-outline" />
        {{ plan().missing.length === 1 ? 'Falta' : 'Faltam' }} {{ plan().missing.length }} {{ plan().missing.length === 1 ? 'item' : 'itens' }} (não entram no total):
        <strong>{{ missingNames() }}</strong>
      </p>
    }
  `,
  styles: `
    .store-head { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 16px 4px; }
    .tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .tags ion-icon { vertical-align: -2px; }
  `,
})
export class PlanViewComponent {
  readonly plan = input.required<Plan>();
  readonly lineClick = output<AssignedLine>();
  protected readonly data = inject(DataService);
  protected readonly compare = inject(CompareService);
  protected readonly eur = eur;

  protected q(l: AssignedLine): string {
    return qty(l.choice.offer);
  }

  protected missingNames(): string {
    return this.plan()
      .missing.map((i) => i.name)
      .join(', ');
  }
}
