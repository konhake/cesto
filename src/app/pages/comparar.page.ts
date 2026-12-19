import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  AlertController,
  IonButton,
  IonButtons,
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
import type { AssignedLine, ListItem, Plan } from '../../../shared/compare';
import { optionFor, splitVerdict } from '../../../shared/poupar';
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
    IonList, IonItem, IonToggle, IonIcon, IonChip, IonListHeader, IonButtons, IonButton,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Poupar</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="help()" aria-label="Ajuda"><ion-icon slot="icon-only" name="help-circle-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        <div class="weeks">
          <ion-chip [outline]="settings.week() !== 'esta'" (click)="settings.update({ week: 'esta' })">Esta semana</ion-chip>
          <ion-chip [outline]="settings.week() !== 'proxima'" (click)="settings.update({ week: 'proxima' })">Próxima semana</ion-chip>
          <span class="muted small">{{ ddmm(compare.week().from) }}–{{ ddmm(compare.week().to) }}</span>
        </div>

        @if (data.state() === 'idle' || data.state() === 'loading') {
          <div aria-busy="true" aria-label="A carregar os folhetos">
            <span class="skeleton sk-card answer-sk"></span>
            <span class="skeleton sk-line" style="width: 60%"></span>
            <span class="skeleton sk-card"></span>
            <span class="skeleton sk-card"></span>
          </div>
        } @else if (compare.pending().length === 0) {
          <div class="empty">
            <ion-icon name="wallet-outline" />
            <h2>Nada para comparar</h2>
            <p>Junta itens à lista e volta aqui para ver onde fica mais barato.</p>
          </div>
        } @else if (compare.priced().length === 0) {
          <div class="empty">
            <ion-icon name="cloud-offline-outline" />
            <h2>Sem preços para esta semana</h2>
            <p>Nenhum item da lista aparece nos folhetos {{ settings.week() === 'proxima' ? 'da próxima semana (pode ainda não haver folhetos)' : 'desta semana' }}.</p>
          </div>
        } @else {
          @if (best(); as b) {
            <section class="answer" aria-live="polite">
              <div class="big">Mais barato: <strong>{{ data.storeName(b.plan.stores[0]?.storeId ?? '') }}</strong>, <span class="price">{{ eur(b.plan.total) }}</span></div>
              @if (b.plan.missing.length) {
                <p class="warn-line"><ion-icon name="warning-outline" />{{ b.plan.missing.length === 1 ? 'Falta' : 'Faltam' }} {{ b.plan.missing.length }} {{ b.plan.missing.length === 1 ? 'item' : 'itens' }} nesta loja (fora do total): {{ names(b.plan.missing) }}.</p>
              }
              @if (compare.unpriced().length) {
                <p class="warn-line"><ion-icon name="warning-outline" />Sem preço em nenhuma loja (fora do total): {{ names(compare.unpriced()) }}.</p>
              }
              @if (expiring(b.plan); as n) {
                <p class="warn-line"><ion-icon name="time-outline" />{{ n }} {{ n === 1 ? 'oferta acaba' : 'ofertas acabam' }} antes do fim da semana.</p>
              }
              <div class="light" [attr.data-light]="verdict().light">
                <span class="dot" aria-hidden="true"></span>
                <div class="small">
                  @if (verdict().option; as o) {
                    Em {{ o.plan.storeCount }} lojas ({{ storeNames(o.plan) }}): <strong class="price">{{ eur(o.plan.total) }}</strong>.
                    @if (o.savings > 0) {
                      Poupas {{ eur(o.savings) }}{{ o.plan.storeCount > 1 ? ', ' + eur(o.netSavings) + ' depois da deslocação' : '' }}.
                    }
                    <strong>{{ verdict().label }}</strong>
                  } @else {
                    {{ verdict().label }}
                  }
                </div>
              </div>
            </section>
          }

          <ion-segment class="how-many" [value]="'' + shownStores()" (ionChange)="stores.set($any(+$event.detail.value!))" aria-label="Em quantas lojas">
            <ion-segment-button value="1"><ion-label>Uma loja</ion-label></ion-segment-button>
            <ion-segment-button value="2"><ion-label>Duas lojas</ion-label></ion-segment-button>
            <ion-segment-button value="3"><ion-label>Três lojas</ion-label></ion-segment-button>
          </ion-segment>

          @if (shownStores() === 1) {
            <ion-list>
              <ion-item lines="none">
                <ion-toggle [ngModel]="settings.settings().ignoreIncomplete" (ngModelChange)="settings.update({ ignoreIncomplete: $event })">Só lojas que têm tudo</ion-toggle>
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
                        {{ t.plan.missing.length === 1 ? 'Falta' : 'Faltam' }} {{ t.plan.missing.length }} de {{ compare.priced().length }} · total só dos {{ t.plan.covered }} que tem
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
              <p class="note">Nenhuma loja tem todos os itens. Desliga “Só lojas que têm tudo” para ver os totais parciais.</p>
            }
          } @else {
            @if (shownOption(); as o) {
              <div class="card best">
                <div class="card-head static">
                  <div>
                    <div class="strong">{{ storeNames(o.plan) }}</div>
                    <div class="small muted">
                      {{ o.plan.covered }} de {{ compare.priced().length }} itens
                      @if (o.savings > 0) {
                        · poupas {{ eur(o.savings) }} ({{ eur(o.netSavings) }} depois da deslocação)
                      }
                    </div>
                  </div>
                  <div class="total price">{{ eur(o.plan.total) }}</div>
                </div>
                <app-plan-view [plan]="o.plan" (lineClick)="alternatives($event)" />
              </div>
            } @else {
              <p class="note">Com {{ shownStores() === 2 ? 'duas' : 'três' }} lojas não fica mais barato do que com menos. Fica pela opção de cima.</p>
            }
            <p class="muted small pad">Cada loja a mais conta {{ eur(settings.settings().extraStoreCost) }} (tempo, deslocação). Muda em Conta.</p>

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
    .answer { margin: 12px; padding: 16px; border-radius: 16px; background: var(--ion-item-background); border: 2px solid var(--ion-color-primary); }
    .answer .big { font-size: 1.25rem; line-height: 1.35; }
    .answer-sk { height: 120px; }
    .warn-line { display: flex; gap: 6px; align-items: flex-start; margin: 8px 0 0; font-size: 0.9rem; color: var(--cesto-warn-text); }
    .warn-line ion-icon { flex: none; margin-top: 2px; }
    .light { display: flex; gap: 10px; align-items: flex-start; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--cesto-line); }
    .dot { flex: none; width: 14px; height: 14px; margin-top: 3px; border-radius: 50%; background: var(--ion-color-danger); }
    .light[data-light='verde'] .dot { background: var(--ion-color-success); }
    .light[data-light='amarelo'] .dot { background: var(--ion-color-warning); }
    .how-many { margin: 4px 12px 0; width: auto; }
    .how-many ion-segment-button { min-height: 44px; }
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
  private readonly alert = inject(AlertController);
  protected readonly eur = eur;
  protected readonly ddmm = ddmm;

  protected readonly open = signal<string | null>(null);
  protected readonly manual = signal<string[]>([]);
  /** Escolha do utilizador; sem escolha, mostra a recomendada. */
  protected readonly stores = signal<1 | 2 | 3 | null>(null);

  protected readonly best = computed(() => this.compare.split().options[0] ?? null);
  protected readonly verdict = computed(() => splitVerdict(this.compare.split()));
  protected readonly shownStores = computed<1 | 2 | 3>(() => {
    const s = this.stores();
    if (s) return s;
    const split = this.compare.split();
    return (Math.min(3, Math.max(1, split.options[split.recommended]?.maxStores ?? 1)) as 1 | 2 | 3);
  });
  protected readonly shownOption = computed(() => optionFor(this.compare.split(), this.shownStores()));
  protected readonly manualPlan = computed(() => (this.manual().length ? this.compare.manualPlan(this.manual()) : null));
  protected readonly manualNames = computed(() => this.manual().map((id) => this.data.storeName(id)).join(' + '));
  protected readonly doneCount = computed(() => this.lists.items().filter((i) => i.done).length);

  protected toggle(id: string): void {
    this.open.update((v) => (v === id ? null : id));
  }

  protected names(items: readonly ListItem[]): string {
    return items.map((i) => i.name).join(', ');
  }

  protected storeNames(p: Plan): string {
    return p.stores.map((s) => this.data.storeName(s.storeId)).join(' + ');
  }

  /** Quantas ofertas do plano acabam antes do fim da semana escolhida. */
  protected expiring(p: Plan): number {
    return p.stores.flatMap((s) => s.lines).filter((l) => this.compare.validityNote(l.choice.offer)?.startsWith('até')).length;
  }

  protected async help(): Promise<void> {
    const a = await this.alert.create({
      header: 'Como funciona o Poupar',
      message:
        'Somo o preço de cada item da lista nos folhetos da semana. “Mais barato” é a loja onde a lista toda fica mais em conta. ' +
        `Em duas ou três lojas pode ficar mais barato; o semáforo diz se compensa, já a contar ${eur(this.settings.settings().extraStoreCost)} por cada loja a mais. ` +
        'Toca num item para ver alternativas. Os preços são de folheto e podem variar na loja.',
      buttons: ['Percebi'],
    });
    await a.present();
  }

  protected toggleManual(id: string): void {
    this.manual.update((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }

  protected async alternatives(l: AssignedLine): Promise<void> {
    const m = await this.modal.create({ component: AlternativesComponent, componentProps: { item: l.item, chosenStore: l.choice.offer.storeId } });
    await m.present();
  }
}
