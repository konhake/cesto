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
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { eur } from '../core/format';
import { ListsService, parseLine } from '../core/lists.service';
import { ItemEditorComponent } from '../ui/item-editor.component';

interface Suggestion {
  kind: 'geral' | 'oferta' | 'corrigir';
  label: string;
  detail: string;
  offer?: Offer;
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
          <ion-select class="list-select" interface="popover" aria-label="Lista" [value]="lists.active().id" (ionChange)="lists.setActive($any($event.detail.value))">
            @for (l of lists.lists(); track l.id) {
              <ion-select-option [value]="l.id">{{ l.name }}</ion-select-option>
            }
          </ion-select>
        </ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="menu()" aria-label="Opções da lista"><ion-icon slot="icon-only" name="ellipsis-vertical" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="wrap">
        <div class="add">
          <ion-input
            #box
            fill="outline"
            placeholder="Adicionar: pizza, 2 leite, batata 3 kg…"
            aria-label="Adicionar item"
            [value]="query()"
            (ionInput)="query.set($any($event.target).value ?? '')"
            (keyup.enter)="addTyped()"
            [clearInput]="true"
          />
          <ion-button (click)="addTyped()" [disabled]="!query().trim()" aria-label="Adicionar"><ion-icon slot="icon-only" name="add-outline" /></ion-button>
        </div>
        @if (suggestions().length) {
          <ion-list class="suggest fade-in" lines="full">
            @for (s of suggestions(); track $index) {
              <ion-item button detail="false" (click)="pick(s)">
                <ion-label>
                  <div>{{ s.label }}</div>
                  <div class="muted small">{{ s.detail }}</div>
                </ion-label>
                @if (s.kind !== 'corrigir') {
                  <span class="pill" slot="end">{{ s.kind === 'geral' ? 'Geral' : 'Específico' }}</span>
                }
              </ion-item>
            }
          </ion-list>
        }

        @if (data.state() === 'loading' && !data.index()) {
          <div class="empty"><ion-spinner /><p>A carregar folhetos…</p></div>
        }

        @if (lists.items().length === 0) {
          <div class="empty">
            <ion-icon name="basket-outline" />
            <h2>A lista está vazia</h2>
            <p>Escreve o que precisas. Pode ser geral ("pizza") ou um produto concreto.</p>
          </div>
        } @else {
          <ion-list>
            <ion-reorder-group [disabled]="false" (ionReorderEnd)="reorder($event)">
              @for (i of pending(); track i.id) {
                <ion-item-sliding>
                  <ion-item>
                    <ion-checkbox slot="start" [checked]="false" (ionChange)="lists.updateItem(i.id, { done: true })" [aria-label]="'Marcar ' + i.name + ' como comprado'" />
                    <ion-label class="ion-text-wrap" (click)="edit(i)" role="button" tabindex="0" (keyup.enter)="edit(i)">
                      <div class="row1">
                        <span class="strong">{{ i.mode === 'especifico' && i.pinned ? i.pinned.name : i.name }}</span>
                        @if (amount(i); as a) {
                          <span class="muted small"> · {{ a }}</span>
                        }
                      </div>
                      <div class="small row2">
                        <span class="pill">{{ i.mode === 'geral' ? 'Geral' : 'Específico' }}</span>
                        @if (i.filters?.storeBrandOnly) {
                          <span class="pill">Marca da loja</span>
                        }
                        @let s = summary().get(i.id);
                        @if (s) {
                          <span class="muted">desde <span class="price">{{ s.price }}</span> · {{ s.store }}{{ s.n > 1 ? ' · ' + s.n + ' lojas' : '' }}</span>
                        } @else {
                          <span class="pill warn">Sem preço</span>
                        }
                        @if (proposals().get(i.id); as n) {
                          <span class="pill warn">{{ n }} equivalente{{ n > 1 ? 's' : '' }} por rever</span>
                        }
                      </div>
                    </ion-label>
                    <ion-reorder slot="end" />
                  </ion-item>
                  <ion-item-options side="end">
                    <ion-item-option color="danger" (click)="remove(i)"><ion-icon slot="icon-only" name="trash-outline" /></ion-item-option>
                  </ion-item-options>
                </ion-item-sliding>
              }
            </ion-reorder-group>
          </ion-list>

          @if (compare.unpriced().length) {
            <ion-list-header>Sem preço nos folhetos</ion-list-header>
            <p class="note warn">
              <ion-icon name="information-circle-outline" />Estes itens não aparecem nos folhetos desta semana e não entram no total:
              <strong>{{ unpricedNames() }}</strong>.
            </p>
          }

          @if (done().length) {
            <ion-list-header>
              <ion-label>Comprados ({{ done().length }})</ion-label>
              <ion-button size="small" (click)="lists.clearDone()">Limpar</ion-button>
            </ion-list-header>
            <ion-list>
              @for (i of done(); track i.id) {
                <ion-item>
                  <ion-checkbox slot="start" [checked]="true" (ionChange)="lists.updateItem(i.id, { done: false })" [aria-label]="'Desmarcar ' + i.name" />
                  <ion-label class="muted done">{{ i.mode === 'especifico' && i.pinned ? i.pinned.name : i.name }}</ion-label>
                </ion-item>
              }
            </ion-list>
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .list-select { max-width: 70vw; font-weight: 600; --padding-start: 0; }
    .add { display: flex; gap: 8px; align-items: center; padding: 12px 16px 4px; }
    .add ion-input { --border-radius: 12px; min-height: 48px; }
    .add ion-button { height: 48px; --border-radius: 12px; }
    .suggest { margin: 0 16px; border-radius: 12px; border: 1px solid var(--cesto-line); }
    .row2 { margin-top: 4px; display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    .done { text-decoration: line-through; }
    ion-label[role='button'] { cursor: pointer; }
  `,
})
export class ListaPage {
  protected readonly lists = inject(ListsService);
  protected readonly data = inject(DataService);
  protected readonly compare = inject(CompareService);
  private readonly modalCtrl = inject(ModalController);
  private readonly sheet = inject(ActionSheetController);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastController);

  protected readonly query = signal('');
  protected readonly pending = computed(() => this.lists.items().filter((i) => !i.done));
  protected readonly done = computed(() => this.lists.items().filter((i) => i.done));
  protected readonly unpricedNames = computed(() => this.compare.unpriced().map((i) => i.name).join(', '));

  /** Resumo por item: preço mais baixo e em quantas lojas há. */
  protected readonly summary = computed(() => {
    const m = new Map<string, { price: string; store: string; n: number }>();
    for (const q of this.compare.quotes()) {
      const best = [...q.best.values()].sort((a, b) => a.cost.total - b.cost.total)[0];
      if (best) m.set(q.item.id, { price: eur(best.cost.total), store: this.data.storeName(best.offer.storeId), n: q.best.size });
    }
    return m;
  });

  protected readonly proposals = computed(() => {
    const m = new Map<string, number>();
    for (const q of this.compare.quotes()) if (q.proposals.length) m.set(q.item.id, q.proposals.length);
    return m;
  });

  /** Sugestões: o texto escrito como item geral + produtos dos folhetos (sem acentos/maiúsculas, com sinónimos). */
  protected readonly suggestions = computed<Suggestion[]>(() => {
    const text = this.query().trim();
    if (text.length < 2) return [];
    const parsed = parseLine(text);
    const name = parsed?.name ?? text;
    const r = searchOffers(name, this.compare.validOffers(), 400);
    const out: Suggestion[] = [];
    if (r.didYouMean) {
      out.push({ kind: 'corrigir', label: `Queres dizer “${r.didYouMean}”?`, detail: `Não encontrei “${name}” nos folhetos desta semana.` });
    }
    out.push({
      kind: 'geral',
      label: `“${name}”`,
      detail:
        r.offers.length && !r.didYouMean
          ? `${r.offers.length} produtos nos folhetos · escolhe o mais barato`
          : 'Não está nos folhetos desta semana · adiciona na mesma, fica sem preço',
    });
    if (r.didYouMean) return out;
    const seen = new Set<string>();
    for (const o of r.offers) {
      const key = normalize(o.name) + '|' + o.storeId;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: 'oferta', label: o.name, detail: `${this.data.storeName(o.storeId)} · ${eur(o.price)}${o.brand ? ' · ' + o.brand : ''}`, offer: o });
      if (out.length >= 7) break;
    }
    return out;
  });

  protected amount(i: ListItem): string {
    return amountLabel(i);
  }

  protected addTyped(): void {
    const p = parseLine(this.query());
    if (!p) return;
    this.lists.addItem({ ...p, compareBy: p.target ? 'unit' : 'unit' });
    this.query.set('');
  }

  protected pick(s: Suggestion): void {
    if (s.kind === 'corrigir') {
      const p = parseLine(this.query());
      const fixed = s.label.replace(/^Queres dizer “|”\?$/g, '');
      this.query.set(p && p.qty > 1 ? `${p.qty} ${fixed}` : fixed);
      return;
    }
    if (s.kind === 'oferta' && s.offer) {
      const p = parseLine(this.query());
      const item = this.lists.addOffer(s.offer);
      if (p && p.qty > 1) this.lists.updateItem(item.id, { qty: p.qty });
    } else {
      this.addTyped();
      return;
    }
    this.query.set('');
  }

  protected async edit(item: ListItem): Promise<void> {
    const m = await this.modalCtrl.create({ component: ItemEditorComponent, componentProps: { item, isNew: false } });
    await m.present();
  }

  protected async remove(item: ListItem): Promise<void> {
    const index = this.lists.items().findIndex((i) => i.id === item.id);
    this.lists.removeItem(item.id);
    const t = await this.toast.create({
      message: `“${item.name}” apagado`,
      duration: 4000,
      buttons: [{ text: 'Desfazer', handler: () => this.lists.restoreItem(item, index) }],
    });
    await t.present();
  }

  protected reorder(ev: ReorderEndCustomEvent): void {
    const pending = this.pending();
    const all = this.lists.items();
    const from = all.indexOf(pending[ev.detail.from]!);
    const to = all.indexOf(pending[ev.detail.to]!);
    ev.detail.complete(false);
    if (from >= 0 && to >= 0 && from !== to) this.lists.move(from, to);
  }

  protected async menu(): Promise<void> {
    const s = await this.sheet.create({
      header: this.lists.active().name,
      buttons: [
        { text: 'Nova lista', icon: 'add-outline', handler: () => void this.newList() },
        { text: 'Mudar o nome', icon: 'create-outline', handler: () => void this.rename() },
        { text: 'Exportar (texto)', icon: 'document-text-outline', handler: () => void this.share(this.lists.exportText(), 'Lista copiada como texto') },
        { text: 'Exportar (JSON, para outro telemóvel)', icon: 'share-outline', handler: () => void this.share(this.lists.exportJson(), 'Lista copiada (JSON)') },
        { text: 'Importar', icon: 'cloud-download-outline', handler: () => void this.import() },
        { text: 'Apagar esta lista', icon: 'trash-outline', role: 'destructive', handler: () => void this.deleteList() },
        { text: 'Fechar', role: 'cancel' },
      ],
    });
    await s.present();
  }

  private async newList(): Promise<void> {
    const a = await this.alert.create({
      header: 'Nova lista',
      inputs: [{ name: 'name', placeholder: 'ex.: Festa', attributes: { maxlength: 40 } }],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Criar', handler: (v: { name: string }) => this.lists.createList(v.name) }],
    });
    await a.present();
  }

  private async rename(): Promise<void> {
    const l = this.lists.active();
    const a = await this.alert.create({
      header: 'Mudar o nome',
      inputs: [{ name: 'name', value: l.name, attributes: { maxlength: 40 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (v: { name: string }) => {
            if (!v.name?.trim()) {
              void this.toast.create({ message: 'Escreve um nome para a lista.', duration: 2500 }).then((t) => t.present());
              return false;
            }
            this.lists.renameList(l.id, v.name);
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  private async deleteList(): Promise<void> {
    const l = this.lists.active();
    const a = await this.alert.create({
      header: 'Apagar lista?',
      message: `A lista “${l.name}” e os seus ${l.items.length} itens deixam de existir.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Apagar', role: 'destructive', handler: () => this.lists.deleteList(l.id) }],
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
      await (await this.toast.create({ message: ok, duration: 2500 })).present();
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
            try {
              const r = this.lists.importData(v.text ?? '');
              void this.toast
                .create({ message: r.asNewList ? `Lista importada com ${r.count} itens` : `${r.count} itens adicionados`, duration: 2500 })
                .then((t) => t.present());
            } catch {
              void this.toast.create({ message: 'Não reconheci este formato.', duration: 3000 }).then((t) => t.present());
              return false;
            }
            return true;
          },
        },
      ],
    });
    await a.present();
  }
}
