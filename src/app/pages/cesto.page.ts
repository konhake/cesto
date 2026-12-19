import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ActionSheetController,
  AlertController,
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { AMOUNT_STEP, amountOf, applyAmount, formatAmount } from '../../../shared/amount';
import { type BasketOption, basketOptions, basketPlan, basketSummary, bestOptionId, storeAssignments } from '../../../shared/basket';
import type { AssignedLine, ListItem } from '../../../shared/compare';
import type { Offer } from '../../../shared/offer';
import { searchOffers } from '../../../shared/search';
import { normalize } from '../../../shared/text';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { FamilyService } from '../core/family.service';
import { eur } from '../core/format';
import { type ListSummary, ListsService, parseLine } from '../core/lists.service';
import { SettingsService } from '../core/settings.service';
import { BasketOptionsComponent } from '../ui/basket-options.component';
import { ItemEditorComponent } from '../ui/item-editor.component';

/** O Cesto: o que escolhi, agrupado por supermercado, com o total e onde comprar. */
@Component({
  selector: 'app-cesto',
  imports: [
    FormsModule, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem, IonLabel,
    IonCheckbox, IonItemSliding, IonItemOptions, IonItemOption, IonInput, IonSelect, IonSelectOption, NgTemplateOutlet,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>
          @if (lists.visibleLists().length > 1) {
            <ion-select class="list-select" interface="popover" aria-label="Escolher lista" [value]="lists.keyOf(lists.active())" (ionChange)="lists.setActive($any($event.detail.value))">
              @for (l of lists.visibleLists(); track lists.keyOf(l)) {
                <ion-select-option [value]="lists.keyOf(l)">{{ l.name }}</ion-select-option>
              }
            </ion-select>
          } @else {
            {{ lists.active().name || 'Cesto' }}
          }
        </ion-title>
        <ion-buttons slot="end">
          @if (sharedWith().length) {
            <span class="avatars" role="img" [attr.aria-label]="'Partilhada com ' + sharedNames()">
              @for (m of sharedWith(); track m.uid) {
                <span class="av">{{ m.initials }}</span>
              }
            </span>
          }
          <ion-button (click)="menu()" aria-label="Opções do cesto"><ion-icon slot="icon-only" name="ellipsis-vertical" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="wrap">
        @if (!lists.loaded()) {
          <div class="sk" role="status" aria-label="A abrir o teu cesto">
            <span class="skeleton sk-sum"></span>
            <span class="skeleton sk-add"></span>
            <span class="skeleton sk-store"></span>
            <span class="skeleton sk-store short"></span>
          </div>
        } @else if (!lists.active().id) {
          <div class="empty">
            <ion-icon name="basket-outline" />
            <h2>Ainda não tens um cesto</h2>
            <ion-button (click)="newList()"><ion-icon slot="start" name="add-outline" />Criar o meu cesto</ion-button>
          </div>
        } @else {
          @if (lists.active().shared) {
            <p class="shared-note"><ion-icon name="people-outline" aria-hidden="true" />Partilhada com a família</p>
          }

          @if (lists.items().length) {
            <section class="summary glass-card glass-sticky" aria-live="polite">
              <div class="sum-top">
                <div class="sum-main">
                  @if (basket().covered > 0) {
                    <div class="total" aria-label="Total">{{ eur(summary().total) }}</div>
                    <div class="meta">
                      em {{ summary().storeCount }} {{ summary().storeCount === 1 ? 'loja' : 'lojas' }}
                      @if (summary().savingsVsWorst; as s) {
                        · <span class="good">poupas {{ eur(s) }}</span>
                      }
                    </div>
                  } @else {
                    <div class="total none">Sem preços</div>
                    <div class="meta">Nenhum artigo está nos folhetos desta semana.</div>
                  }
                </div>
                @if (options().length > 1) {
                  <ion-button size="small" fill="outline" class="alt" (click)="alternatives()">Ver alternativas</ion-button>
                }
              </div>
              <div class="prog" role="progressbar" aria-label="Comprados" [attr.aria-valuenow]="done().length" aria-valuemin="0" [attr.aria-valuemax]="lists.items().length">
                <span [style.transform]="'scaleX(' + progress() + ')'"></span>
              </div>
              <div class="meta small-line">{{ done().length }} de {{ lists.items().length }} comprados</div>
              @if (noPrice().length || expiring() || basket().moved.length) {
                <p class="warn-line">
                  <ion-icon name="warning-outline" aria-hidden="true" />
                  <span>{{ warnings() }}</span>
                </p>
              }
            </section>
          }

          <div class="add glass-card">
            <ion-icon name="search-outline" aria-hidden="true" class="add-icon" />
            <ion-input
              placeholder="Adicionar outro artigo…"
              aria-label="Adicionar outro artigo"
              enterkeyhint="done"
              [value]="query()"
              (ionInput)="query.set($any($event.target).value ?? '')"
              (keyup.enter)="addAny()"
              [clearInput]="true"
            />
            <button class="plus" (click)="addAny()" [disabled]="!typed()" aria-label="Adicionar ao cesto"><ion-icon name="add-outline" /></button>
          </div>

          @if (typed(); as t) {
            <div class="choose fade-in">
              @if (didYouMean(); as dym) {
                <ion-button fill="clear" size="small" class="dym" (click)="useFix(dym)">Queres dizer “{{ dym }}”?</ion-button>
              }
              <ion-button class="big" expand="block" (click)="addAny()">
                <div class="btn-text">
                  <strong>Qualquer um, o mais barato</strong>
                  <span>{{ anyDetail() }}</span>
                </div>
              </ion-button>
              <ion-button class="big" expand="block" fill="outline" (click)="choose()">
                <div class="btn-text">
                  <strong>Escolher produto</strong>
                  <span>Uma marca ou tamanho concreto</span>
                </div>
              </ion-button>
              @if (offerHits().length) {
                <p class="muted small hint">Ou toca num destes:</p>
                <ion-list class="suggest glass-card" lines="full">
                  @for (o of offerHits(); track o.id) {
                    <ion-item button detail="false" (click)="pickOffer(o)">
                      <ion-label class="ion-text-wrap">
                        <div>{{ o.name }}</div>
                        <div class="muted small">{{ data.storeName(o.storeId) }} · {{ eur(o.price) }}</div>
                      </ion-label>
                      <ion-icon slot="end" name="add-outline" aria-hidden="true" />
                    </ion-item>
                  }
                </ion-list>
              }
            </div>
          }

          @if (lists.items().length === 0 && !typed()) {
            <div class="empty-state">
              <svg viewBox="0 0 160 120" aria-hidden="true" class="ill">
                <ellipse cx="80" cy="108" rx="52" ry="6" class="ill-shadow" />
                <circle cx="44" cy="30" r="14" class="ill-dot a" />
                <circle cx="118" cy="22" r="9" class="ill-dot b" />
                <path d="M52 52 C52 24 108 24 108 52" class="ill-handle" />
                <rect x="34" y="50" width="92" height="14" rx="7" class="ill-rim" />
                <path d="M40 66 H120 L112 98 Q110 104 104 104 H56 Q50 104 48 98 Z" class="ill-body" />
                <path d="M64 74 L67 96 M80 74 V96 M96 74 L93 96" class="ill-lines" />
              </svg>
              <h2>O teu cesto está vazio</h2>
              <p>Vai às Ofertas e toca em “+ Adicionar ao cesto”, ou escreve acima o que precisas.</p>
              <ion-button size="large" (click)="goOffers()"><ion-icon slot="start" name="pricetag-outline" />Ver ofertas</ion-button>
            </div>
          } @else {
            @for (sp of basket().stores; track sp.storeId) {
              @let closed = collapsed().has(sp.storeId);
              <section class="store glass-card" [class.closed]="closed">
                <button class="store-head" (click)="toggle(sp.storeId)" [attr.aria-expanded]="!closed">
                  <span class="badge" aria-hidden="true">{{ storeInitials(sp.storeId) }}</span>
                  <span class="sname">{{ data.storeName(sp.storeId) }}</span>
                  <span class="count">{{ sp.lines.length }} {{ sp.lines.length === 1 ? 'item' : 'itens' }}</span>
                  <span class="sub price">{{ eur(sp.subtotal) }}</span>
                  <ion-icon name="chevron-down-outline" class="chev" aria-hidden="true" />
                </button>
                @if (!closed) {
                  <ion-list lines="none">
                    @for (l of sp.lines; track l.item.id) {
                      <ion-item-sliding class="fade-in" [class.leaving]="leaving().has(l.item.id)">
                        <ion-item class="row">
                          <ion-checkbox slot="start" [checked]="false" (ionChange)="check(l.item)" [aria-label]="'Marcar ' + l.item.name + ' como comprado'" />
                          <ion-label class="ion-text-wrap main" (click)="edit(l.item)" role="button" tabindex="0" (keyup.enter)="edit(l.item)">
                            <div class="row1">
                              <span class="iname">{{ l.item.name }}</span>
                              @if (inFamily() && lists.active().shared && l.item.addedBy) {
                                <span class="who" [title]="'Adicionado por ' + (family.memberNames().get(l.item.addedBy) ?? '')">{{ family.initials(l.item.addedBy) }}</span>
                              }
                            </div>
                            <div class="second">
                              {{ productLine(l) }}
                              @if (cheapestHere().get(l.item.id) === sp.storeId) {
                                · <span class="good">mais barato aqui</span>
                              }
                            </div>
                          </ion-label>
                          <div slot="end" class="end">
                            <span class="price">{{ eur(l.choice.cost.total) }}</span>
                            <ng-container *ngTemplateOutlet="qtyCtl; context: { $implicit: l.item }" />
                          </div>
                        </ion-item>
                        <ion-item-options side="end">
                          <ion-item-option color="danger" (click)="remove(l.item)" aria-label="Apagar"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                        </ion-item-options>
                      </ion-item-sliding>
                    }
                  </ion-list>
                }
              </section>
            }

            @if (noPrice().length) {
              <section class="store glass-card neutral">
                <div class="store-head static">
                  <span class="badge" aria-hidden="true"><ion-icon name="help-outline" /></span>
                  <span class="sname">Sem preço nos folhetos</span>
                  <span class="count">fora do total</span>
                </div>
                <ion-list lines="none">
                  @for (i of noPrice(); track i.id) {
                    <ion-item-sliding class="fade-in" [class.leaving]="leaving().has(i.id)">
                      <ion-item class="row">
                        <ion-checkbox slot="start" [checked]="false" (ionChange)="check(i)" [aria-label]="'Marcar ' + i.name + ' como comprado'" />
                        <ion-label class="ion-text-wrap main" (click)="edit(i)" role="button" tabindex="0" (keyup.enter)="edit(i)">
                          <div class="iname">{{ i.name }}</div>
                          <div class="second">{{ i.mode === 'especifico' && i.pinned ? 'Já não está em folheto' : 'Não aparece nos folhetos desta semana' }}</div>
                        </ion-label>
                        <div slot="end" class="end">
                          <ng-container *ngTemplateOutlet="qtyCtl; context: { $implicit: i }" />
                        </div>
                      </ion-item>
                      <ion-item-options side="end">
                        <ion-item-option color="danger" (click)="remove(i)" aria-label="Apagar"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                      </ion-item-options>
                    </ion-item-sliding>
                  }
                </ion-list>
              </section>
            }

            @if (done().length) {
              <section class="store glass-card bought">
                <div class="store-head static">
                  <span class="badge" aria-hidden="true"><ion-icon name="checkmark-outline" /></span>
                  <span class="sname">Comprados ({{ done().length }})</span>
                  <ion-button size="small" fill="clear" class="clear" (click)="clearDone()">Limpar</ion-button>
                </div>
                <ion-list lines="none">
                  @for (i of done(); track i.id) {
                    <ion-item class="row done-row">
                      <ion-checkbox slot="start" [checked]="true" (ionChange)="mark(i, false)" [aria-label]="'Desmarcar ' + i.name" />
                      <ion-label class="iname">{{ i.name }}</ion-label>
                    </ion-item>
                  }
                </ion-list>
              </section>
            }
            @if (basket().covered > 0) {
              <p class="muted tiny pad">Preços de folheto, que podem variar em cada loja física.</p>
            }
          }
        }
      </div>

      <ng-template #qtyCtl let-item>
        @if (expanded() === item.id) {
          <div class="stepper fade-in">
            <button (click)="step(item, -1)" [disabled]="!canDec(item)" [attr.aria-label]="'Menos ' + item.name"><ion-icon name="remove-outline" /></button>
            <button class="amt" (click)="expanded.set(null)" [attr.aria-label]="'Fechar quantidade de ' + item.name">{{ qtyText(item) }}</button>
            <button (click)="step(item, 1)" [attr.aria-label]="'Mais ' + item.name"><ion-icon name="add-outline" /></button>
          </div>
        } @else {
          <button class="qty-pill" (click)="expanded.set(item.id)" [attr.aria-label]="'Quantidade de ' + item.name + ': ' + qtyText(item) + '. Toca para mudar.'"><span>{{ qtyText(item) }}</span></button>
        }
      </ng-template>
    </ion-content>
  `,
  styles: `
    .list-select { max-width: 60vw; font-weight: 600; --padding-start: 0; }
    .avatars { display: inline-flex; margin-right: 4px; }
    .av { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-size: 0.72rem; font-weight: 700;
      background: var(--glass-accent-soft); color: var(--ion-color-primary); border: 2px solid var(--ion-background-color); margin-left: -8px; }
    .av:first-child { margin-left: 0; }
    .wrap { padding: 4px 16px 32px; }
    .shared-note { display: flex; align-items: center; gap: 6px; margin: 8px 4px 0; font-size: 0.85rem; color: var(--cesto-muted); }

    .summary { margin: 12px 0 0; padding: 16px 18px 14px; }
    .sum-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .total { font-size: 2.2rem; font-weight: 750; line-height: 1.05; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
    .total.none { font-size: 1.4rem; }
    .meta { font-size: 0.88rem; color: var(--cesto-muted); margin-top: 4px; }
    .good { color: var(--cesto-good); font-weight: 650; }
    .alt { margin: 2px 0 0; min-height: 44px; flex: none; --border-radius: 14px; }
    .prog { height: 6px; border-radius: 3px; background: var(--glass-sep); overflow: hidden; margin-top: 14px; }
    .prog span { display: block; height: 100%; background: var(--ion-color-primary); border-radius: 3px; transform-origin: left center; transition: transform 240ms ease-out; }
    .small-line { margin-top: 6px; }
    .warn-line { display: flex; gap: 6px; align-items: flex-start; margin: 10px 0 0; font-size: 0.88rem; color: var(--cesto-warn-text); }
    .warn-line ion-icon { flex: none; margin-top: 2px; }

    .add { display: flex; align-items: center; gap: 4px; margin: 18px 0 0; padding: 4px 6px 4px 14px; min-height: 60px; }
    .add-icon { font-size: 1.25rem; color: var(--cesto-muted); flex: none; }
    .add ion-input { font-size: 1.05rem; --padding-start: 8px; min-height: 52px; --highlight-height: 0; --border-width: 0; }
    .add:focus-within { outline: 2px solid var(--ion-color-primary); outline-offset: -1px; }
    .plus { all: unset; box-sizing: border-box; flex: none; width: 48px; height: 48px; border-radius: 16px; display: grid; place-items: center; cursor: pointer;
      background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-size: 1.4rem; transition: transform 120ms ease-out, opacity 120ms; }
    .plus:active { transform: scale(0.94); }
    .plus:disabled { opacity: 0.35; cursor: default; }
    .plus:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }

    .choose { padding: 8px 0 0; }
    .choose .big { min-height: 60px; margin: 6px 0; --border-radius: 16px; }
    .btn-text { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 2px; width: 100%; padding: 6px 0; }
    .btn-text strong { font-size: 1rem; }
    .btn-text span { font-size: 0.85rem; opacity: 0.85; font-weight: 400; white-space: normal; }
    .dym { margin: 0; }
    .hint { margin: 8px 2px 4px; }
    .suggest { overflow: hidden; }

    .store { margin: 18px 0 0; overflow: hidden; content-visibility: auto; contain-intrinsic-size: auto 220px; }
    .store-head { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 12px 14px 12px 16px; min-height: 56px; cursor: pointer; }
    .store-head.static { cursor: default; }
    .store-head:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: -2px; border-radius: var(--glass-radius); }
    .badge { width: 34px; height: 34px; flex: none; border-radius: 50%; display: grid; place-items: center; font-size: 0.82rem; font-weight: 700;
      background: var(--glass-accent-soft); color: var(--ion-color-primary); }
    .neutral .badge, .bought .badge { background: var(--glass-sep); color: var(--cesto-muted); }
    .sname { font-weight: 700; font-size: 1rem; }
    .count { font-size: 0.82rem; color: var(--cesto-muted); }
    .sub { margin-left: auto; font-size: 1rem; }
    .clear { margin-left: auto; min-height: 44px; }
    .chev { font-size: 1.1rem; color: var(--cesto-muted); transition: transform 180ms ease-out; flex: none; }
    .closed .chev { transform: rotate(-90deg); }
    .store ion-list { padding: 0 0 6px; }

    .row { --padding-start: 10px; --inner-padding-end: 12px; --min-height: 64px; }
    ion-item-sliding + ion-item-sliding .row, .done-row + .done-row { border-top: 1px solid var(--glass-sep); }
    ion-checkbox { --size: 24px; --border-radius: 8px; padding: 10px; margin: 0 4px 0 0; }
    .main { margin: 10px 0; cursor: pointer; }
    .row1 { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .iname { font-weight: 600; font-size: 1rem; }
    .second { font-size: 0.82rem; color: var(--cesto-muted); margin-top: 3px; line-height: 1.35; font-weight: 400; }
    .who { font-size: 0.72rem; font-weight: 700; color: var(--cesto-muted); border: 1px solid var(--glass-sep); border-radius: 10px; padding: 1px 6px; }
    .end { display: flex; flex-direction: column; align-items: flex-end; gap: 0; margin-left: 8px; }
    .end .price { font-size: 1rem; }
    .qty-pill { all: unset; box-sizing: border-box; min-height: 44px; min-width: 44px; display: grid; place-items: center end; cursor: pointer; }
    .qty-pill span { font-size: 0.82rem; padding: 3px 10px; border-radius: 999px; background: var(--glass-sep); color: var(--ion-text-color); }
    .qty-pill:focus-visible span { outline: 2px solid var(--ion-color-primary); }
    .stepper { display: flex; align-items: center; }
    .stepper button { all: unset; box-sizing: border-box; min-width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; cursor: pointer; color: var(--ion-color-primary); font-size: 1.1rem; }
    .stepper button.amt { min-width: 52px; border-radius: 12px; font-size: 0.82rem; color: var(--ion-text-color); font-weight: 600; }
    .stepper button:disabled { color: var(--glass-sep); cursor: default; }
    .stepper button:focus-visible { outline: 2px solid var(--ion-color-primary); }

    /* marcar comprado: encolhe e desaparece (só transform/opacity) */
    ion-item-sliding { transition: transform 180ms ease-out, opacity 180ms ease-out; }
    ion-item-sliding.leaving { transform: scale(0.97); opacity: 0; }
    .bought ion-item { opacity: 0.55; }
    .bought .iname { font-weight: 500; }

    .empty-state { text-align: center; padding: 28px 16px 12px; color: var(--cesto-muted); }
    .empty-state h2 { color: var(--ion-text-color); font-size: 1.2rem; margin: 12px 0 6px; }
    .empty-state p { margin: 0 auto 18px; max-width: 32ch; line-height: 1.45; }
    .ill { width: 168px; height: 126px; }
    .ill-shadow { fill: var(--glass-sep); }
    .ill-dot.a { fill: var(--glass-accent-soft); }
    .ill-dot.b { fill: rgba(168, 190, 214, 0.45); }
    .ill-handle { fill: none; stroke: var(--ion-color-primary); stroke-width: 7; stroke-linecap: round; }
    .ill-rim { fill: var(--ion-color-primary); }
    .ill-body { fill: var(--glass-accent-soft); stroke: var(--ion-color-primary); stroke-width: 4; stroke-linejoin: round; }
    .ill-lines { stroke: var(--ion-color-primary); stroke-width: 4; stroke-linecap: round; opacity: 0.7; }

    .sk { display: grid; gap: 18px; padding-top: 12px; }
    .sk-sum { height: 132px; border-radius: var(--glass-radius); }
    .sk-add { height: 60px; border-radius: var(--glass-radius); }
    .sk-store { height: 200px; border-radius: var(--glass-radius); }
    .sk-store.short { height: 120px; }
    .pad { padding: 14px 4px 0; }
    ion-label[role='button'] { cursor: pointer; }
    @media (prefers-reduced-motion: reduce) {
      ion-item-sliding, .prog span, .chev, .plus { transition: none; }
    }
  `,
})
export class CestoPage {
  protected readonly lists = inject(ListsService);
  protected readonly data = inject(DataService);
  protected readonly compare = inject(CompareService);
  protected readonly family = inject(FamilyService);
  private readonly settings = inject(SettingsService);
  private readonly modalCtrl = inject(ModalController);
  private readonly sheet = inject(ActionSheetController);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastController);
  private readonly router = inject(Router);
  protected readonly eur = eur;

  protected readonly query = signal('');
  protected readonly done = computed(() => this.lists.items().filter((i) => i.done));
  protected readonly inFamily = computed(() => !!this.family.family());

  /** Cada item na loja escolhida (ou na mais barata). */
  protected readonly basket = computed(() => basketPlan(this.compare.quotes()));
  protected readonly noPrice = computed(() => this.basket().missing);
  protected readonly summary = computed(() => basketSummary(this.basket(), this.compare.quotes(), this.compare.storeIds()));
  protected readonly options = computed(() => basketOptions(this.compare.quotes(), this.compare.storeIds(), this.settings.settings().extraStoreCost));
  protected readonly expiring = computed(
    () => this.basket().stores.flatMap((s) => s.lines).filter((l) => this.compare.validityNote(l.choice.offer)?.startsWith('até')).length,
  );

  /** Nome escrito (sem a quantidade), a partir de 2 letras. */
  protected readonly typed = computed(() => {
    const text = this.query().trim();
    if (text.length < 2) return null;
    return parseLine(text)?.name ?? text;
  });
  private readonly search = computed(() => {
    const t = this.typed();
    return t ? searchOffers(t, this.compare.validOffers(), 400) : { offers: [], didYouMean: null };
  });
  protected readonly didYouMean = computed(() => this.search().didYouMean);
  protected readonly anyDetail = computed(() => {
    const r = this.search();
    if (!r.offers.length || r.didYouMean) return 'Não está nos folhetos desta semana · fica no cesto sem preço';
    const cheapest = [...r.offers].sort((a, b) => (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price))[0]!;
    return `${r.offers.length} produtos nos folhetos · desde ${eur(cheapest.price)} (${this.data.storeName(cheapest.storeId)})`;
  });
  protected readonly offerHits = computed<Offer[]>(() => {
    const r = this.search();
    if (r.didYouMean) return [];
    const seen = new Set<string>();
    const out: Offer[] = [];
    for (const o of r.offers) {
      const key = normalize(o.name) + '|' + o.storeId;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(o);
      if (out.length >= 4) break;
    }
    return out;
  });

  /** Lojas recolhidas (toque no cabeçalho). */
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  /** Item com o −/+ aberto (só um de cada vez, para não poluir). */
  protected readonly expanded = signal<string | null>(null);
  /** Itens a sair (animação de "comprado"). */
  protected readonly leaving = signal<ReadonlySet<string>>(new Set());
  private readonly reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  protected readonly progress = computed(() => {
    const n = this.lists.items().length;
    return n ? this.done().length / n : 0;
  });

  /** Para cada item, a loja onde está mais barato (só quando há 2+ lojas a comparar). */
  protected readonly cheapestHere = computed(() => {
    const m = new Map<string, string>();
    for (const q of this.compare.quotes()) {
      if (q.best.size < 2) continue;
      // só quando compensa mesmo: pelo menos 10% mais barato do que a loja seguinte
      const sorted = [...q.best].sort((a, b) => a[1].cost.total - b[1].cost.total);
      const [first, second] = sorted;
      if (first && second && first[1].cost.total <= second[1].cost.total * 0.9) m.set(q.item.id, first[0]);
    }
    return m;
  });

  protected readonly warnings = computed(() => {
    const out: string[] = [];
    const n = this.noPrice().length;
    if (n) out.push(`${n} sem preço (fora do total)`);
    const e = this.expiring();
    if (e) out.push(`${e} ${e === 1 ? 'oferta acaba' : 'ofertas acabam'} antes do fim da semana`);
    const mv = this.basket().moved.length;
    if (mv) out.push(`${mv} ${mv === 1 ? 'item mudou' : 'itens mudaram'} de loja`);
    return out.join(' · ');
  });

  /** Quem partilha a lista (iniciais no cabeçalho). */
  protected readonly sharedWith = computed(() =>
    this.inFamily() && this.lists.active().shared ? this.family.members().slice(0, 3).map((m) => ({ uid: m.uid, initials: this.family.initials(m.uid) })) : [],
  );
  protected readonly sharedNames = computed(() => this.family.members().map((m) => m.displayName).join(', '));

  protected toggle(storeId: string): void {
    const next = new Set(this.collapsed());
    if (next.has(storeId)) next.delete(storeId);
    else next.add(storeId);
    this.collapsed.set(next);
  }

  protected storeInitials(id: string): string {
    const words = this.data.storeName(id).split(/\s+/).filter(Boolean);
    return (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)).toUpperCase();
  }

  /** Marcar comprado com uma pequena animação antes de passar para "Comprados". */
  protected check(i: ListItem): void {
    if (this.reduceMotion) {
      this.mark(i, true);
      return;
    }
    this.leaving.set(new Set([...this.leaving(), i.id]));
    setTimeout(() => {
      this.mark(i, true);
      const next = new Set(this.leaving());
      next.delete(i.id);
      this.leaving.set(next);
    }, 180);
  }

  /** "1 un", "1,5 kg", "2 L" — sempre visível (o amountLabel omite "1 un"). */
  protected qtyText(i: ListItem): string {
    const a = amountOf(i);
    return `${formatAmount(a.value)} ${a.unit === 'l' ? 'L' : a.unit}`;
  }

  /** O produto concreto que entra na conta ("Leite Mimosa 1 L · 2 × 1,20 €"). */
  protected productLine(l: AssignedLine): string {
    const c = l.choice;
    const parts = [c.offer.name];
    if (c.cost.units > 1) parts.push(`${c.cost.units} × ${eur(c.offer.price)}`);
    if (c.kind === 'equivalente') parts.push('parecido');
    const v = this.compare.validityNote(c.offer);
    if (v) parts.push(v);
    return parts.join(' · ');
  }

  protected canDec(i: ListItem): boolean {
    const a = amountOf(i);
    return a.value - AMOUNT_STEP[a.unit] > 0;
  }

  /** −/+ na linha: em unidades soma 1; em kg/l soma meio quilo/litro. */
  protected step(i: ListItem, dir: 1 | -1): void {
    const a = amountOf(i);
    const next = Math.round((a.value + dir * AMOUNT_STEP[a.unit]) * 1000) / 1000;
    if (next <= 0) return;
    void this.lists.updateItem(i.id, applyAmount(next, a.unit)).catch(() => undefined);
  }

  protected goOffers(): void {
    void this.router.navigateByUrl('/ofertas');
  }

  /** "Qualquer um, o mais barato" (também o Enter). */
  protected addAny(): void {
    const p = parseLine(this.query());
    if (!p) return;
    this.lists.addItem({ ...p, compareBy: 'unit' });
    this.query.set('');
  }

  /** "Escolher produto": abre o editor já a procurar. */
  protected async choose(): Promise<void> {
    const p = parseLine(this.query());
    if (!p) return;
    const m = await this.modalCtrl.create({
      component: ItemEditorComponent,
      componentProps: { item: { id: '', ...p, mode: 'especifico', compareBy: 'package', pinned: null }, isNew: true },
    });
    await m.present();
    const r = await m.onDidDismiss();
    if (r.role === 'save') this.query.set('');
  }

  protected useFix(fixed: string): void {
    const p = parseLine(this.query());
    this.query.set(p && p.qty > 1 ? `${p.qty} ${fixed}` : fixed);
  }

  protected pickOffer(o: Offer): void {
    const p = parseLine(this.query());
    const item = this.lists.addOffer(o);
    if (p && p.qty > 1) void this.lists.updateItem(item.id, { qty: p.qty }).catch(() => undefined);
    this.query.set('');
  }

  protected mark(i: ListItem, done: boolean): void {
    void this.lists.updateItem(i.id, { done }).catch(() => undefined);
  }

  protected async edit(item: ListItem): Promise<void> {
    const m = await this.modalCtrl.create({ component: ItemEditorComponent, componentProps: { item, isNew: false } });
    await m.present();
  }

  /** "Ver alternativas": escolher uma opção muda a loja dos itens (com Desfazer). */
  protected async alternatives(): Promise<void> {
    const opts = this.options();
    const m = await this.modalCtrl.create({
      component: BasketOptionsComponent,
      componentProps: { options: opts, current: this.summary().total, currentStores: this.summary().storeCount, bestId: bestOptionId(opts, this.settings.settings().extraStoreCost) },
    });
    await m.present();
    const r = await m.onDidDismiss<BasketOption>();
    if (r.role !== 'pick' || !r.data) return;
    const moves = storeAssignments(r.data.plan);
    const before = new Map(this.lists.items().map((i) => [i.id, i.filters ?? {}]));
    const changed = this.lists.items().filter((i) => moves.has(i.id) && i.filters?.store !== moves.get(i.id));
    await Promise.all(changed.map((i) => this.lists.updateItem(i.id, { filters: { ...(i.filters ?? {}), store: moves.get(i.id)! } }).catch(() => undefined)));
    const where = r.data.stores.map((s) => this.data.storeName(s)).join(' + ');
    const t = await this.toast.create({
      message: changed.length ? `Cesto organizado para ${where}` : `Já estava assim: ${where}`,
      duration: 4000,
      buttons: changed.length
        ? [{ text: 'Desfazer', handler: () => changed.forEach((i) => void this.lists.updateItem(i.id, { filters: before.get(i.id) ?? {} }).catch(() => undefined)) }]
        : [],
    });
    await t.present();
  }

  protected async remove(item: ListItem): Promise<void> {
    const index = this.lists.items().findIndex((i) => i.id === item.id);
    try {
      await this.lists.removeItem(item.id);
    } catch {
      return;
    }
    const t = await this.toast.create({
      message: `“${item.name}” apagado`,
      duration: 4000,
      buttons: [{ text: 'Desfazer', handler: () => void this.lists.restoreItem(item, index).catch(() => undefined) }],
    });
    await t.present();
  }

  protected async clearDone(): Promise<void> {
    const gone = this.done();
    try {
      await this.lists.clearDone();
    } catch {
      return;
    }
    const t = await this.toast.create({
      message: `${gone.length} ${gone.length === 1 ? 'item limpo' : 'itens limpos'}`,
      duration: 4000,
      buttons: [{ text: 'Desfazer', handler: () => gone.forEach((i, n) => void this.lists.restoreItem(i, n).catch(() => undefined)) }],
    });
    await t.present();
  }

  protected async menu(): Promise<void> {
    const cloud = this.lists.mode() === 'cloud';
    const archived = this.lists.archivedLists();
    const s = await this.sheet.create({
      header: this.lists.active().name,
      buttons: [
        { text: 'Nova lista', icon: 'add-outline', handler: () => void this.newList() },
        { text: 'Mudar o nome', icon: 'create-outline', handler: () => void this.rename() },
        ...(cloud ? [{ text: 'Arquivar esta lista', icon: 'archive-outline', handler: () => void this.archive(this.lists.active()) }] : []),
        ...(cloud && archived.length ? [{ text: `Listas arquivadas (${archived.length})`, icon: 'file-tray-full-outline', handler: () => void this.showArchived() }] : []),
        { text: 'Partilhar como texto', icon: 'share-outline', handler: () => void this.share(this.lists.exportText(), 'Lista copiada como texto') },
        { text: 'Cópia de segurança (JSON)', icon: 'document-text-outline', handler: () => void this.share(this.lists.exportJson(), 'Cópia copiada (JSON)') },
        { text: 'Importar', icon: 'cloud-download-outline', handler: () => void this.import() },
        { text: 'Apagar esta lista', icon: 'trash-outline', role: 'destructive', handler: () => void this.deleteList() },
        { text: 'Fechar', role: 'cancel' },
      ],
    });
    await s.present();
  }

  private async say(message: string): Promise<void> {
    await (await this.toast.create({ message, duration: 2500 })).present();
  }

  protected async newList(): Promise<void> {
    const a = await this.alert.create({
      header: 'Nova lista',
      message: this.inFamily() ? 'Fica partilhada com a família.' : undefined,
      inputs: [{ name: 'name', placeholder: 'ex.: Festa', attributes: { maxlength: 60 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Criar',
          handler: (v: { name: string }) => {
            void this.lists.createList(v.name?.trim() || 'Nova lista').catch(() => undefined);
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  private async rename(): Promise<void> {
    const l = this.lists.active();
    const a = await this.alert.create({
      header: 'Mudar o nome',
      inputs: [{ name: 'name', value: l.name, attributes: { maxlength: 60 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (v: { name: string }) => {
            if (!v.name?.trim()) {
              void this.say('Escreve um nome para a lista.');
              return false;
            }
            void this.lists.renameList(l, v.name).catch(() => undefined);
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  private async archive(l: ListSummary): Promise<void> {
    try {
      await this.lists.setArchived(l, true);
    } catch {
      return;
    }
    const t = await this.toast.create({
      message: `“${l.name}” arquivada`,
      duration: 4000,
      buttons: [{ text: 'Desfazer', handler: () => void this.lists.setArchived(l, false).catch(() => undefined) }],
    });
    await t.present();
  }

  private async showArchived(): Promise<void> {
    const s = await this.sheet.create({
      header: 'Listas arquivadas',
      subHeader: 'Toca numa para a voltar a mostrar.',
      buttons: [
        ...this.lists.archivedLists().map((l) => ({
          text: l.name,
          handler: () => {
            void this.lists.setArchived(l, false).then(() => this.lists.setActive(this.lists.keyOf(l)), () => undefined);
          },
        })),
        { text: 'Fechar', role: 'cancel' },
      ],
    });
    await s.present();
  }

  private async deleteList(): Promise<void> {
    const l = this.lists.active();
    const n = this.lists.items().length;
    const a = await this.alert.create({
      header: 'Apagar lista?',
      message: `A lista “${l.name}” e os seus ${n} ${n === 1 ? 'item' : 'itens'} deixam de existir${l.shared ? ' para toda a família' : ''}.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Apagar',
          role: 'destructive',
          handler: () => {
            void this.lists.deleteList(l).then(
              async (undo) => {
                const t = await this.toast.create({ message: `“${l.name}” apagada`, duration: 5000, buttons: [{ text: 'Desfazer', handler: () => void undo().catch(() => undefined) }] });
                await t.present();
              },
              () => undefined,
            );
          },
        },
      ],
    });
    await a.present();
  }

  private async share(text: string, ok: string): Promise<void> {
    try {
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      await this.say(ok);
    } catch {
      const a = await this.alert.create({ header: 'Copia o texto', inputs: [{ type: 'textarea', value: text }], buttons: ['Fechar'] });
      await a.present();
    }
  }

  private async import(): Promise<void> {
    const a = await this.alert.create({
      header: 'Importar',
      message: 'Cola uma lista exportada do Cesto ou texto com um artigo por linha.',
      inputs: [{ name: 'text', type: 'textarea', placeholder: '2 leite\npizza\nbatata 3 kg' }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Importar',
          handler: (v: { text: string }) => {
            if (!v.text?.trim()) {
              void this.say('Cola primeiro a lista.');
              return false;
            }
            this.lists.importData(v.text).then(
              (r) => this.say(r.asNewList ? `Lista importada com ${r.count} artigos` : `${r.count} artigos adicionados`),
              () => this.say('Não reconheci este formato.'),
            );
            return true;
          },
        },
      ],
    });
    await a.present();
  }
}
