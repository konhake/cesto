import { Component, inject, input } from '@angular/core';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, ModalController } from '@ionic/angular';
import type { BasketOption } from '../../../shared/basket';
import { DataService } from '../core/data.service';
import { eur } from '../core/format';

/** "Ver alternativas": só numa loja ou repartir. Escolher muda as lojas dos itens no cesto. */
@Component({
  selector: 'app-basket-options',
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Onde comprar</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()" aria-label="Fechar"><ion-icon slot="icon-only" name="close-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <p class="muted small intro">Agora: {{ eur(current()) }} em {{ currentStores() }} {{ currentStores() === 1 ? 'loja' : 'lojas' }}. Escolhe uma opção e os itens passam para essas lojas.</p>
      <div class="opts">
        @for (o of options(); track o.id) {
          <button class="opt" [class.best]="o.id === bestId()" (click)="pick(o)">
            <span class="what">{{ title(o) }}</span>
            <span class="total">{{ eur(o.plan.total) }}</span>
            @if (o.plan.missing.length) {
              <span class="warn small">Sem {{ o.plan.missing.length }} {{ o.plan.missing.length === 1 ? 'item' : 'itens' }}: {{ names(o) }}</span>
            } @else {
              <span class="muted small">Tem tudo</span>
            }
            @if (o.kind === 'repartir') {
              @if (o.netSavings > 0) {
                <span class="good small">Poupas {{ eur(o.netSavings) }}, já a contar a ida a mais uma loja</span>
              } @else if (onlyComplete(o)) {
                <span class="muted small">Numa só loja falta sempre alguma coisa</span>
              } @else {
                <span class="muted small">Não compensa a ida a mais uma loja</span>
              }
            }
            @if (o.id === bestId()) {
              <span class="good-tag">Melhor opção</span>
            }
          </button>
        }
      </div>
      <p class="muted small">Preços de folheto, que podem variar na loja.</p>
    </ion-content>
  `,
  styles: `
    .intro { margin: 4px 0 12px; }
    .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-bottom: 12px; }
    .opt { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; gap: 4px; padding: 14px; min-height: 44px; border-radius: 16px; border: 1px solid var(--cesto-line); background: var(--ion-item-background); }
    .opt.best { border: 2px solid var(--cesto-good); padding: 13px; }
    .opt:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .what { font-weight: 600; }
    .total { font-size: 1.35rem; font-weight: 700; }
    .warn { color: var(--cesto-warn-text); }
    .good { color: var(--cesto-good); }
    .good-tag { align-self: flex-start; margin-top: 4px; font-size: 0.8rem; font-weight: 700; color: var(--cesto-good); }
  `,
})
export class BasketOptionsComponent {
  readonly options = input.required<BasketOption[]>();
  readonly current = input.required<number>();
  readonly currentStores = input<number>(1);
  /** Opção recomendada (a de maior poupança real, com tudo). */
  readonly bestId = input<string | null>(null);
  private readonly data = inject(DataService);
  private readonly modalCtrl = inject(ModalController);
  protected readonly eur = eur;

  protected title(o: BasketOption): string {
    const names = o.stores.map((s) => this.data.storeName(s));
    return o.kind === 'uma' ? `Só no ${names[0]}` : `Repartir por ${names.join(' + ')}`;
  }

  /** Esta opção tem tudo e nenhuma loja sozinha tem. */
  protected onlyComplete(o: BasketOption): boolean {
    return !o.plan.missing.length && this.options().every((x) => x === o || x.plan.missing.length > 0);
  }

  protected names(o: BasketOption): string {
    return o.plan.missing.map((i) => i.name).join(', ');
  }

  protected pick(o: BasketOption): void {
    void this.modalCtrl.dismiss(o, 'pick');
  }

  protected close(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }
}
