import { Component, computed, inject, signal } from '@angular/core';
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
  IonListHeader,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';
import { AMOUNT_STEP, amountLabel, amountOf, applyAmount } from '../../../shared/amount';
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
    IonCheckbox, IonItemSliding, IonItemOptions, IonItemOption, IonInput, IonListHeader, IonSelect, IonSelectOption, IonSpinner,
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
          <ion-button (click)="menu()" aria-label="Opções do cesto"><ion-icon slot="icon-only" name="ellipsis-vertical" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="wrap">
        @if (!lists.loaded()) {
          <div class="empty"><ion-spinner /><p>A abrir o teu cesto…</p></div>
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

          <div class="add">
            <ion-input
              fill="outline"
              placeholder="Adicionar outro artigo…"
              aria-label="Adicionar outro artigo"
              enterkeyhint="done"
              [value]="query()"
              (ionInput)="query.set($any($event.target).value ?? '')"
              (keyup.enter)="addAny()"
              [clearInput]="true"
            />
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
                <ion-list class="suggest" lines="full">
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
            <div class="empty">
              <ion-icon name="basket-outline" />
              <h2>O teu cesto está vazio</h2>
              <p>Vai às Ofertas e toca em “+ Adicionar ao cesto”, ou escreve acima o que precisas.</p>
              <ion-button (click)="goOffers()"><ion-icon slot="start" name="pricetag-outline" />Ver ofertas</ion-button>
            </div>
          } @else {
            @if (basket().covered > 0) {
              <section class="summary" aria-live="polite">
                <div class="total">Total: <strong>{{ eur(summary().total) }}</strong></div>
                <div class="muted">em {{ summary().storeCount }} {{ summary().storeCount === 1 ? 'loja' : 'lojas' }}</div>
                @if (summary().savingsVsWorst; as s) {
                  <div class="good">Poupas {{ eur(s) }} face à loja única mais cara</div>
                }
                @if (noPrice().length) {
                  <p class="warn-line"><ion-icon name="warning-outline" aria-hidden="true" />{{ noPrice().length }} sem preço nos folhetos (fora do total).</p>
                }
                @if (expiring(); as n) {
                  <p class="warn-line"><ion-icon name="time-outline" aria-hidden="true" />{{ n }} {{ n === 1 ? 'oferta acaba' : 'ofertas acabam' }} antes do fim da semana.</p>
                }
                @if (basket().moved.length; as n) {
                  <p class="warn-line"><ion-icon name="swap-horizontal-outline" aria-hidden="true" />{{ n }} {{ n === 1 ? 'item mudou' : 'itens mudaram' }} de loja: a escolhida já não o tem.</p>
                }
                @if (options().length > 1) {
                  <ion-button size="small" fill="outline" class="alt" (click)="alternatives()">Ver alternativas</ion-button>
                }
              </section>
            }

            @for (sp of basket().stores; track sp.storeId) {
              <ion-list-header class="store-head">
                <ion-label>{{ data.storeName(sp.storeId) }} <span class="muted small">· {{ sp.lines.length }} {{ sp.lines.length === 1 ? 'item' : 'itens' }}</span></ion-label>
                <span class="price sub">{{ eur(sp.subtotal) }}</span>
              </ion-list-header>
              <ion-list>
                @for (l of sp.lines; track l.item.id) {
                  <ion-item-sliding>
                    <ion-item>
                      <ion-checkbox slot="start" [checked]="false" (ionChange)="mark(l.item, true)" [aria-label]="'Marcar ' + l.item.name + ' como comprado'" />
                      <ion-label class="ion-text-wrap" (click)="edit(l.item)" role="button" tabindex="0" (keyup.enter)="edit(l.item)">
                        <div class="row1">
                          <span class="strong">{{ l.item.name }}</span>
                          @if (inFamily() && lists.active().shared && l.item.addedBy) {
                            <span class="who" [title]="'Adicionado por ' + (family.memberNames().get(l.item.addedBy) ?? '')">{{ family.initials(l.item.addedBy) }}</span>
                          }
                        </div>
                        <div class="muted small">{{ productLine(l) }}</div>
                      </ion-label>
                      <div slot="end" class="end">
                        <div class="stepper">
                          <button (click)="step(l.item, -1)" [disabled]="!canDec(l.item)" [attr.aria-label]="'Menos ' + l.item.name"><ion-icon name="remove-outline" /></button>
                          <span class="amt">{{ amount(l.item) }}</span>
                          <button (click)="step(l.item, 1)" [attr.aria-label]="'Mais ' + l.item.name"><ion-icon name="add-outline" /></button>
                        </div>
                        <span class="price">{{ eur(l.choice.cost.total) }}</span>
                      </div>
                    </ion-item>
                    <ion-item-options side="end">
                      <ion-item-option color="danger" (click)="remove(l.item)" aria-label="Apagar"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                    </ion-item-options>
                  </ion-item-sliding>
                }
              </ion-list>
            }

            @if (noPrice().length) {
              <ion-list-header class="store-head"><ion-label>Sem preço nos folhetos</ion-label></ion-list-header>
              <ion-list>
                @for (i of noPrice(); track i.id) {
                  <ion-item-sliding>
                    <ion-item>
                      <ion-checkbox slot="start" [checked]="false" (ionChange)="mark(i, true)" [aria-label]="'Marcar ' + i.name + ' como comprado'" />
                      <ion-label class="ion-text-wrap" (click)="edit(i)" role="button" tabindex="0" (keyup.enter)="edit(i)">
                        <div class="strong">{{ i.name }} <span class="muted small">· {{ amount(i) }}</span></div>
                        <div class="muted small">{{ i.mode === 'especifico' && i.pinned ? 'Já não está em folheto' : 'Não aparece nos folhetos desta semana' }}</div>
                      </ion-label>
                    </ion-item>
                    <ion-item-options side="end">
                      <ion-item-option color="danger" (click)="remove(i)" aria-label="Apagar"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                    </ion-item-options>
                  </ion-item-sliding>
                }
              </ion-list>
            }

            @if (done().length) {
              <ion-list-header>
                <ion-label>Comprados ({{ done().length }})</ion-label>
                <ion-button size="small" (click)="clearDone()">Limpar</ion-button>
              </ion-list-header>
              <ion-list>
                @for (i of done(); track i.id) {
                  <ion-item>
                    <ion-checkbox slot="start" [checked]="true" (ionChange)="mark(i, false)" [aria-label]="'Desmarcar ' + i.name" />
                    <ion-label class="muted done">{{ i.name }}</ion-label>
                  </ion-item>
                }
              </ion-list>
            }
            @if (basket().covered > 0) {
              <p class="muted tiny pad">Preços de folheto, que podem variar em cada loja física.</p>
            }
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .list-select { max-width: 70vw; font-weight: 600; --padding-start: 0; }
    .shared-note { display: flex; align-items: center; gap: 6px; margin: 10px 16px 0; font-size: 0.9rem; color: var(--cesto-muted); }
    .add { padding: 12px 16px 4px; }
    .add ion-input { --border-radius: 14px; min-height: 52px; font-size: 1.05rem; }
    .choose { padding: 4px 16px 8px; }
    .choose .big { min-height: 60px; margin: 6px 0; --border-radius: 14px; text-transform: none; }
    .btn-text { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 2px; width: 100%; padding: 6px 0; }
    .btn-text strong { font-size: 1rem; }
    .btn-text span { font-size: 0.85rem; opacity: 0.85; font-weight: 400; white-space: normal; }
    .dym { margin: 0; }
    .hint { margin: 8px 2px 4px; }
    .suggest { border-radius: 12px; border: 1px solid var(--cesto-line); }
    .summary { margin: 12px; padding: 16px; border-radius: 18px; background: var(--ion-item-background); border: 1px solid var(--cesto-line); }
    .summary .total { font-size: 1.35rem; }
    .summary .good { color: var(--cesto-good); font-weight: 600; margin-top: 4px; }
    .warn-line { display: flex; gap: 6px; align-items: flex-start; margin: 8px 0 0; font-size: 0.9rem; color: var(--cesto-warn-text); }
    .warn-line ion-icon { flex: none; margin-top: 2px; }
    .alt { margin: 12px 0 0; min-height: 44px; text-transform: none; }
    .store-head { margin-top: 8px; padding-right: 16px; }
    .store-head ion-label { font-size: 1.05rem; font-weight: 700; }
    .sub { font-size: 0.95rem; }
    .row1 { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .who { font-size: 0.7rem; font-weight: 700; color: var(--cesto-muted); border: 1px solid var(--cesto-line); border-radius: 10px; padding: 1px 6px; }
    .end { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
    .stepper { display: flex; align-items: center; gap: 2px; }
    .stepper button { all: unset; box-sizing: border-box; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 50%; cursor: pointer; color: var(--ion-color-primary); font-size: 1.1rem; }
    .stepper button:disabled { color: var(--cesto-line); cursor: default; }
    .stepper button:focus-visible { outline: 2px solid var(--ion-color-primary); }
    .amt { min-width: 3.5ch; text-align: center; font-size: 0.9rem; }
    .done { text-decoration: line-through; }
    .pad { padding: 8px 16px; }
    ion-label[role='button'] { cursor: pointer; }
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

  protected amount(i: ListItem): string {
    return amountLabel(i);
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
