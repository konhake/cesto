import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import type { AssignedLine } from '../../../shared/compare';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { ddmm, eur } from '../core/format';
import { ListsService } from '../core/lists.service';
import { SettingsService } from '../core/settings.service';
import { AlternativesComponent } from '../ui/alternatives.component';
import { PlanViewComponent } from '../ui/plan-view.component';

@Component({
  selector: 'app-comparar',
  imports: [
    FormsModule, PlanViewComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonSegment, IonSegmentButton, IonLabel,
    IonList, IonItem, IonToggle, IonIcon, IonChip, IonListHeader,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Comparar</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment [value]="mode()" (ionChange)="mode.set($any($event.detail.value))">
          <ion-segment-button value="uma"><ion-label>Uma loja</ion-label></ion-segment-button>
          <ion-segment-button value="repartir"><ion-label>Repartir</ion-label></ion-segment-button>
        </ion-segment>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        <div class="weeks">
          <ion-chip [outline]="settings.week() !== 'esta'" (click)="settings.update({ week: 'esta' })">Esta semana</ion-chip>
          <ion-chip [outline]="settings.week() !== 'proxima'" (click)="settings.update({ week: 'proxima' })">Próxima semana</ion-chip>
          <span class="muted small">{{ ddmm(compare.week().from) }}–{{ ddmm(compare.week().to) }}</span>
        </div>

        @if (compare.pending().length === 0) {
          <div class="empty">
            <ion-icon name="git-compare-outline" />
            <h2>Nada para comparar</h2>
            <p>Junta itens à lista e volta aqui.</p>
          </div>
        } @else if (compare.priced().length === 0) {
          <div class="empty">
            <ion-icon name="cloud-offline-outline" />
            <h2>Sem preços para esta semana</h2>
            <p>Nenhum item da lista aparece nos folhetos {{ settings.week() === 'proxima' ? 'da próxima semana (pode ainda não haver folhetos)' : 'desta semana' }}.</p>
          </div>
        } @else {
          @if (compare.unpriced().length) {
            <p class="note warn">
              <ion-icon name="warning-outline" />{{ compare.unpriced().length }} {{ compare.unpriced().length === 1 ? 'item sem preço' : 'itens sem preço' }} em
              todas as lojas (fora dos totais): <strong>{{ unpricedNames() }}</strong>.
            </p>
          }

          @if (mode() === 'uma') {
            <ion-list>
              <ion-item lines="none">
                <ion-toggle [ngModel]="settings.settings().ignoreIncomplete" (ngModelChange)="settings.update({ ignoreIncomplete: $event })">Ignorar lojas que não têm tudo</ion-toggle>
              </ion-item>
            </ion-list>
            @for (t of compare.singleTotals(); track t.storeId; let first = $first) {
              <div class="card" [class.best]="first && t.coversAll">
                <button class="card-head" (click)="toggle(t.storeId)" [attr.aria-expanded]="open() === t.storeId">
                  <div>
                    <div class="strong store">{{ data.storeName(t.storeId) }}
                      @if (first && t.coversAll) {
                        <span class="pill good">Mais barata</span>
                      }
                    </div>
                    <div class="small" [class.warn-text]="!t.coversAll" [class.muted]="t.coversAll">
                      @if (t.coversAll) {
                        Tem os {{ t.plan.covered }} itens
                      } @else {
                        Faltam {{ t.plan.missing.length }} de {{ compare.priced().length }} · total só dos {{ t.plan.covered }} que tem
                      }
                    </div>
                  </div>
                  <div class="total price">{{ eur(t.plan.total) }}</div>
                </button>
                @if (open() === t.storeId) {
                  <app-plan-view [plan]="t.plan" (lineClick)="alternatives($event)" />
                }
              </div>
            } @empty {
              <p class="note">Nenhuma loja tem todos os itens. Desliga "Ignorar lojas que não têm tudo" para ver os totais parciais.</p>
            }
          } @else {
            <ion-list>
              <ion-item lines="none">
                <ion-label>Até quantas lojas?</ion-label>
                <ion-segment slot="end" class="mini" [value]="settings.settings().maxStores" (ionChange)="settings.update({ maxStores: $any($event.detail.value) })">
                  <ion-segment-button [value]="2"><ion-label>2</ion-label></ion-segment-button>
                  <ion-segment-button [value]="3"><ion-label>3</ion-label></ion-segment-button>
                </ion-segment>
              </ion-item>
            </ion-list>
            <p class="muted small pad">Cada loja a mais custa {{ eur(settings.settings().extraStoreCost) }} (tempo, deslocação). Muda em Lojas.</p>

            <div class="table" role="table" aria-label="1 loja contra várias">
              <div class="tr th" role="row"><span role="columnheader">Opção</span><span role="columnheader">Total</span><span role="columnheader">Poupa</span><span role="columnheader">Líquido</span></div>
              @for (o of compare.split().options; track o.maxStores; let i = $index) {
                <button class="tr" role="row" [class.rec]="i === compare.split().recommended" [class.sel]="i === shown()" (click)="pickOption(i)">
                  <span role="cell">{{ o.plan.storeCount }} {{ o.plan.storeCount === 1 ? 'loja' : 'lojas' }}
                    @if (i === compare.split().recommended) {
                      <span class="pill good">Recomendado</span>
                    }
                  </span>
                  <span role="cell" class="price">{{ eur(o.plan.total) }}</span>
                  <span role="cell" class="nowrap">{{ i === 0 ? '—' : eur(o.savings) }}</span>
                  <span role="cell" class="nowrap" [class.neg]="o.netSavings < 0">{{ i === 0 ? '—' : eur(o.netSavings) }}</span>
                </button>
              }
            </div>
            @if (shownPlan(); as p) {
              @if (p.covered < compare.priced().length) {
                <p class="note warn"><ion-icon name="warning-outline" />Esta opção não cobre todos os itens.</p>
              }
              <app-plan-view [plan]="p" (lineClick)="alternatives($event)" />
              @if (shown() > 0 && compare.split().options[shown()]; as o) {
                <p class="note">
                  Face à melhor loja única poupas <strong>{{ eur(o.savings) }}</strong>; descontando {{ eur(settings.settings().extraStoreCost) }} por loja extra,
                  ficam <strong>{{ eur(o.netSavings) }}</strong>{{ o.netSavings <= 0 ? ' — não compensa' : '' }}.
                </p>
              }
            }

            <ion-list-header>Escolher as lojas à mão</ion-list-header>
            <div class="chips">
              @for (id of compare.storeIds(); track id) {
                <ion-chip [outline]="!manual().includes(id)" (click)="toggleManual(id)">{{ data.storeName(id) }}</ion-chip>
              }
            </div>
            @if (manualPlan(); as mp) {
              <div class="card">
                <div class="card-head static">
                  <div>
                    <div class="strong">{{ manualNames() }}</div>
                    <div class="small muted">{{ mp.covered }} de {{ compare.priced().length }} itens</div>
                  </div>
                  <div class="total price">{{ eur(mp.total) }}</div>
                </div>
                <app-plan-view [plan]="mp" (lineClick)="alternatives($event)" />
              </div>
            }
          }

          <p class="muted tiny pad disclaimer">
            Total estimado com preços de folheto e das lojas online, que podem variar em cada loja física.
            @if (doneCount()) {
              Itens marcados como comprados ({{ doneCount() }}) não contam.
            }
          </p>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .weeks { display: flex; align-items: center; gap: 4px; padding: 10px 12px 0; flex-wrap: wrap; }
    .pad { padding: 0 16px; }
    .card { margin: 10px 12px; border: 1px solid var(--cesto-line); border-radius: 14px; background: var(--ion-item-background); overflow: hidden; }
    .card.best { border-color: var(--ion-color-primary); }
    .card-head { all: unset; box-sizing: border-box; width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 16px; cursor: pointer; min-height: 56px; }
    .card-head.static { cursor: default; }
    .card-head:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: -2px; }
    .total { font-size: 1.25rem; }
    .warn-text { color: var(--cesto-warn-text); }
    .mini { width: 120px; }
    .table { margin: 8px 12px; border: 1px solid var(--cesto-line); border-radius: 14px; overflow: hidden; background: var(--ion-item-background); }
    .tr { all: unset; box-sizing: border-box; display: grid; grid-template-columns: 1.6fr 1fr 0.9fr 0.9fr; gap: 6px; width: 100%; padding: 12px 14px; border-top: 1px solid var(--cesto-line); align-items: center; cursor: pointer; min-height: 48px; font-size: 0.92rem; }
    .tr.th { border-top: 0; font-size: 0.75rem; color: var(--cesto-muted); cursor: default; min-height: 0; padding: 8px 14px; }
    .tr.sel { background: var(--cesto-soft); }
    .tr:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: -2px; }
    .neg { color: var(--cesto-muted); }
    .chips { padding: 0 12px; }
    .disclaimer { margin-top: 18px; }
  `,
})
export class CompararPage {
  protected readonly compare = inject(CompareService);
  protected readonly data = inject(DataService);
  protected readonly settings = inject(SettingsService);
  private readonly modal = inject(ModalController);
  private readonly lists = inject(ListsService);
  protected readonly eur = eur;
  protected readonly ddmm = ddmm;

  protected readonly mode = signal<'uma' | 'repartir'>('uma');
  protected readonly open = signal<string | null>(null);
  private readonly chosenOption = signal<number | null>(null);
  protected readonly manual = signal<string[]>([]);

  protected readonly shown = computed(() => {
    const n = this.chosenOption();
    const opts = this.compare.split().options;
    return n != null && n < opts.length ? n : this.compare.split().recommended;
  });
  protected readonly shownPlan = computed(() => this.compare.split().options[this.shown()]?.plan ?? null);
  protected readonly manualPlan = computed(() => (this.manual().length ? this.compare.manualPlan(this.manual()) : null));
  protected readonly manualNames = computed(() => this.manual().map((id) => this.data.storeName(id)).join(' + '));
  protected readonly unpricedNames = computed(() => this.compare.unpriced().map((i) => i.name).join(', '));
  protected readonly doneCount = computed(() => this.lists.items().filter((i) => i.done).length);

  protected toggle(id: string): void {
    this.open.update((v) => (v === id ? null : id));
  }

  protected pickOption(i: number): void {
    this.chosenOption.set(i);
  }

  protected toggleManual(id: string): void {
    this.manual.update((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }

  protected async alternatives(l: AssignedLine): Promise<void> {
    const m = await this.modal.create({ component: AlternativesComponent, componentProps: { item: l.item, chosenStore: l.choice.offer.storeId } });
    await m.present();
  }
}
