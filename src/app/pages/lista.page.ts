import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
  IonReorder,
  IonReorderGroup,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
  ToastController,
} from '@ionic/angular';
import type { ReorderEndCustomEvent } from '@ionic/angular';
import { amountLabel } from '../../../shared/amount';
import type { ListItem } from '../../../shared/compare';
import type { Offer } from '../../../shared/offer';
import { searchOffers } from '../../../shared/search';
import { normalize } from '../../../shared/text';
import { AuthService } from '../core/auth.service';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { FamilyService } from '../core/family.service';
import { eur } from '../core/format';
import { type ListSummary, ListsService, parseLine } from '../core/lists.service';
import { ItemEditorComponent } from '../ui/item-editor.component';

interface Status {
  kind: 'preco' | 'escolhido' | 'fora' | 'sem';
  text: string;
  extra?: string;
}

@Component({
  selector: 'app-lista',
  imports: [
    FormsModule, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonList, IonItem, IonLabel,
    IonCheckbox, IonReorderGroup, IonReorder, IonItemSliding, IonItemOptions, IonItemOption, IonInput, IonListHeader,
    IonSelect, IonSelectOption, IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>
          @if (lists.visibleLists().length > 1) {
            <ion-select class="list-select" interface="popover" aria-label="Escolher lista" [value]="lists.keyOf(lists.active())" (ionChange)="lists.setActive($any($event.detail.value))">
              @for (l of lists.visibleLists(); track lists.keyOf(l)) {
                <ion-select-option [value]="lists.keyOf(l)">{{ l.name }}{{ inFamily() ? (l.shared ? ' · família' : ' · só minha') : '' }}</ion-select-option>
              }
            </ion-select>
          } @else {
            {{ lists.active().name }}
          }
        </ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="menu()" aria-label="Opções da lista"><ion-icon slot="icon-only" name="ellipsis-vertical" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="wrap">
        @if (!lists.loaded()) {
          <div class="empty"><ion-spinner /><p>A abrir as tuas listas…</p></div>
        } @else if (!lists.active().id) {
          <div class="empty">
            <ion-icon name="basket-outline" />
            <h2>Ainda não tens listas</h2>
            <ion-button (click)="newList()"><ion-icon slot="start" name="add-outline" />Criar a tua primeira lista</ion-button>
          </div>
        } @else {
          @if (lists.active().shared) {
            <p class="shared-note small muted"><ion-icon name="people-outline" aria-hidden="true" />Lista da família: todos veem as alterações.</p>
          }
          <div class="add">
            <ion-input
              fill="outline"
              placeholder="O que queres comprar?"
              aria-label="O que queres comprar?"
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
                        <div class="muted small">{{ data.storeName(o.storeId) }} · {{ eur(o.price) }}{{ o.brand ? ' · ' + o.brand : '' }}</div>
                      </ion-label>
                      <ion-icon slot="end" name="add-outline" aria-hidden="true" />
                    </ion-item>
                  }
                </ion-list>
              }
              <p class="muted tiny hint">“{{ t }}”: podes juntar quantidade, por exemplo “2 {{ t }}” ou “{{ t }} 1 kg”.</p>
            </div>
          }

          @if (data.state() === 'loading' && !data.index()) {
            <div class="empty"><ion-spinner /><p>A carregar folhetos…</p></div>
          }

          @if (lists.items().length === 0 && !typed()) {
            <div class="empty">
              <ion-icon name="basket-outline" />
              <h2>A lista está vazia</h2>
              <p>Escreve acima o que precisas: “leite”, “pizza”, “batata 3 kg”.</p>
            </div>
          } @else {
            <ion-list>
              <ion-reorder-group [disabled]="false" (ionReorderEnd)="reorder($event)">
                @for (i of pending(); track i.id) {
                  @let s = status().get(i.id);
                  <ion-item-sliding>
                    <ion-item>
                      <ion-checkbox slot="start" [checked]="false" (ionChange)="mark(i, true)" [aria-label]="'Marcar ' + i.name + ' como comprado'" />
                      <ion-label class="ion-text-wrap" (click)="edit(i)" role="button" tabindex="0" (keyup.enter)="edit(i)">
                        <div class="row1">
                          <span class="strong">{{ i.name }}</span>
                          @if (amount(i); as a) {
                            <span class="muted small"> · {{ a }}</span>
                          }
                          @if (inFamily() && lists.active().shared && i.addedBy) {
                            <span class="who" [title]="'Adicionado por ' + (family.memberNames().get(i.addedBy) ?? '')">{{ family.initials(i.addedBy) }}</span>
                          }
                        </div>
                        <div class="small row2">
                          @if (s?.kind === 'preco' || s?.kind === 'escolhido') {
                            <span>{{ s!.text }}</span>
                            @if (s!.extra) {
                              <span class="muted">{{ s!.extra }}</span>
                            }
                          } @else if (s?.kind === 'fora') {
                            <span class="pill warn">{{ s!.text }}</span>
                          } @else {
                            <span class="pill warn">Sem preço nos folhetos</span>
                          }
                          @if (proposals().get(i.id); as n) {
                            <span class="pill warn">{{ n }} parecido{{ n > 1 ? 's' : '' }} por rever</span>
                          }
                        </div>
                      </ion-label>
                      <ion-reorder slot="end" />
                    </ion-item>
                    <ion-item-options side="end">
                      <ion-item-option color="danger" (click)="remove(i)" aria-label="Apagar"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                    </ion-item-options>
                  </ion-item-sliding>
                }
              </ion-reorder-group>
            </ion-list>

            @if (compare.unpriced().length) {
              <p class="note warn">
                <ion-icon name="information-circle-outline" />Sem preço nos folhetos desta semana, por isso fora das contas:
                <strong>{{ unpricedNames() }}</strong>.
              </p>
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
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .list-select { max-width: 70vw; font-weight: 600; --padding-start: 0; }
    .shared-note { display: flex; align-items: center; gap: 6px; margin: 10px 16px 0; }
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
    .row2 { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .who { margin-left: 6px; font-size: 0.7rem; font-weight: 700; color: var(--cesto-muted); border: 1px solid var(--cesto-line); border-radius: 10px; padding: 1px 6px; }
    .done { text-decoration: line-through; }
    ion-label[role='button'] { cursor: pointer; }
  `,
})
export class ListaPage {
  protected readonly lists = inject(ListsService);
  protected readonly data = inject(DataService);
  protected readonly compare = inject(CompareService);
  protected readonly family = inject(FamilyService);
  private readonly auth = inject(AuthService);
  private readonly modalCtrl = inject(ModalController);
  private readonly sheet = inject(ActionSheetController);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastController);
  protected readonly eur = eur;

  protected readonly query = signal('');
  protected readonly pending = computed(() => this.lists.items().filter((i) => !i.done));
  protected readonly done = computed(() => this.lists.items().filter((i) => i.done));
  protected readonly unpricedNames = computed(() => this.compare.unpriced().map((i) => i.name).join(', '));
  protected readonly inFamily = computed(() => !!this.family.family());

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
    if (!r.offers.length || r.didYouMean) return 'Não está nos folhetos desta semana · fica na lista sem preço';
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

  /** Linha de estado de cada item, em linguagem normal. */
  protected readonly status = computed(() => {
    const m = new Map<string, Status>();
    for (const q of this.compare.quotes()) {
      const i = q.item;
      const choices = [...q.best.values()].sort((a, b) => a.cost.total - b.cost.total);
      const best = choices[0];
      if (i.mode === 'especifico' && i.pinned) {
        const exact = choices.find((c) => c.kind === 'exato');
        if (exact) {
          m.set(i.id, { kind: 'escolhido', text: `Escolhido: ${i.pinned.name}`, extra: `${eur(exact.cost.total)} no ${this.data.storeName(exact.offer.storeId)}` });
        } else if (best) {
          m.set(i.id, { kind: 'escolhido', text: `Escolhido: ${i.pinned.name}`, extra: `já não está em folheto · parecido desde ${eur(best.cost.total)}` });
        } else {
          m.set(i.id, { kind: 'fora', text: 'Já não está em folheto' });
        }
      } else if (best) {
        m.set(i.id, { kind: 'preco', text: `Mais barato: ${this.data.storeName(best.offer.storeId)} · ${eur(best.cost.total)}`, extra: q.best.size > 1 ? `${q.best.size} lojas` : undefined });
      }
    }
    return m;
  });

  protected readonly proposals = computed(() => {
    const m = new Map<string, number>();
    for (const q of this.compare.quotes()) if (q.proposals.length) m.set(q.item.id, q.proposals.length);
    return m;
  });

  protected amount(i: ListItem): string {
    return amountLabel(i);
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

  protected reorder(ev: ReorderEndCustomEvent): void {
    const pending = this.pending();
    const all = this.lists.items();
    const from = all.indexOf(pending[ev.detail.from]!);
    const to = all.indexOf(pending[ev.detail.to]!);
    ev.detail.complete(false);
    if (from >= 0 && to >= 0 && from !== to) void this.lists.move(from, to).catch(() => undefined);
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
        { text: 'Exportar (texto)', icon: 'document-text-outline', handler: () => void this.share(this.lists.exportText(), 'Lista copiada como texto') },
        { text: 'Exportar (JSON)', icon: 'share-outline', handler: () => void this.share(this.lists.exportJson(), 'Lista copiada (JSON)') },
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
      message: 'Cola uma lista exportada do Cesto (JSON) ou texto com um item por linha.',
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
              (r) => this.say(r.asNewList ? `Lista importada com ${r.count} itens` : `${r.count} itens adicionados`),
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
