import { Component, Input, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import type { Choice, ListItem } from '../../../shared/compare';
import { AMOUNT_STEP, AMOUNT_UNITS, amountOf, applyAmount, convertAmount, formatAmount, parseAmount, unitConflict } from '../../../shared/amount';
import { CATEGORIES, type Offer, type Unit } from '../../../shared/offer';
import { searchOffers } from '../../../shared/search';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { eur } from '../core/format';
import { ListsService, pinFrom } from '../core/lists.service';
import { OfferLineComponent } from './offer-line.component';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'app-item-editor',
  imports: [
    FormsModule, OfferLineComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonList, IonItem,
    IonInput, IonLabel, IonSegment, IonSegmentButton, IonToggle, IonSelect, IonSelectOption, IonSearchbar, IonListHeader,
    IonIcon, IonFooter,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="close()" aria-label="Fechar"><ion-icon slot="icon-only" name="close-outline" /></ion-button>
        </ion-buttons>
        <ion-title>{{ isNew ? 'Novo item' : 'Editar item' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @let d = draft();
      <div class="wrap">
        <ion-list>
          <ion-item>
            <ion-input #nameInput label="Nome" labelPlacement="stacked" [ngModel]="d.name" (ngModelChange)="set({ name: $event }); nameError.set(null)"
              placeholder="ex.: pizza, leite meio-gordo" />
          </ion-item>
          @if (nameError(); as e) {
            <p class="field-error" role="alert">{{ e }}</p>
          }
          <ion-item class="amount">
            <ion-button fill="clear" slot="start" (click)="step(-1)" aria-label="Menos"><ion-icon slot="icon-only" name="remove-outline" /></ion-button>
            <ion-input #amountInput label="Quantidade" labelPlacement="stacked" type="text" inputmode="decimal" enterkeyhint="done"
              [ngModel]="amountText()" (ngModelChange)="amountText.set($event ?? ''); amountError.set(null)" (keyup.enter)="save()" />
            <ion-select class="cesto-select" slot="end" aria-label="Unidade" toggleIcon="chevron-down-outline" justify="space-between" interface="popover" [ngModel]="unit()" (ngModelChange)="setUnit($event)">
              @for (u of units; track u) {
                <ion-select-option [value]="u">{{ u === 'l' ? 'L' : u }}</ion-select-option>
              }
            </ion-select>
            <ion-button fill="clear" slot="end" (click)="step(1)" aria-label="Mais"><ion-icon slot="icon-only" name="add-outline" /></ion-button>
          </ion-item>
          @if (amountError(); as e) {
            <p class="field-error" role="alert">{{ e }}</p>
          }
          <ion-item>
            <ion-select class="cesto-select" label="Loja" toggleIcon="chevron-down-outline" justify="space-between" interface="popover" [ngModel]="d.filters?.store ?? ''" (ngModelChange)="setFilter({ store: $event || null })">
              <ion-select-option value="">A mais barata</ion-select-option>
              @for (c of preview(); track c.offer.storeId) {
                <ion-select-option [value]="c.offer.storeId">{{ data.storeName(c.offer.storeId) }} · {{ eur(c.cost.total) }}</ion-select-option>
              }
            </ion-select>
          </ion-item>
        </ion-list>
        <p class="muted small hint">
          @if (unit() === 'un') {
            Em "un" contam-se embalagens ou peças.
          } @else {
            Peso ou volume total: o Cesto conta quantas embalagens são precisas.
          }
        </p>
        @if (conflict(); as c) {
          <p class="note warn conflict" role="alert">
            <ion-icon name="information-circle-outline" />{{ c }}
            <ion-button size="small" fill="outline" (click)="setMode('geral')">Mudar para “Qualquer um”</ion-button>
          </p>
        }

        <ion-segment [value]="d.mode" (ionChange)="setMode($any($event.detail.value))" class="mode">
          <ion-segment-button value="geral"><ion-label>Qualquer um</ion-label></ion-segment-button>
          <ion-segment-button value="especifico"><ion-label>Escolher produto</ion-label></ion-segment-button>
        </ion-segment>
        <p class="muted small hint">
          @if (d.mode === 'geral') {
            Qualquer marca serve: o Cesto escolhe o mais barato que corresponda ao nome.
          } @else {
            Escolhes um produto concreto. Noutras lojas procura o mesmo ou um parecido.
          }
        </p>

        @if (d.mode === 'geral') {
          <details class="more">
          <summary>Mais opções</summary>
          <ion-list>
            <ion-item>
              <ion-label>Comparar</ion-label>
              <ion-select class="cesto-select" slot="end" toggleIcon="chevron-down-outline" justify="space-between" interface="popover" [ngModel]="d.compareBy" (ngModelChange)="set({ compareBy: $event })" aria-label="Comparar">
                <ion-select-option value="unit">Por kg / l / un</ion-select-option>
                <ion-select-option value="package">Por embalagem</ion-select-option>
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-toggle [ngModel]="!!d.filters?.storeBrandOnly" (ngModelChange)="setFilter({ storeBrandOnly: $event })">Só marca da loja</ion-toggle>
            </ion-item>
            <ion-item>
              <ion-select class="cesto-select" label="Categoria" toggleIcon="chevron-down-outline" justify="space-between" interface="popover" [ngModel]="d.filters?.category ?? ''" (ngModelChange)="setFilter({ category: $event || null })">
                <ion-select-option value="">Qualquer</ion-select-option>
                @for (c of categories; track c.id) {
                  <ion-select-option [value]="c.id">{{ c.label }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-input label="Embalagem mínima (kg, l ou un)" labelPlacement="stacked" type="text" inputmode="decimal"
                [ngModel]="d.filters?.minSize ?? null" (ngModelChange)="setFilter({ minSize: num($event) })" placeholder="sem mínimo" />
            </ion-item>
            <ion-item>
              <ion-input label="Embalagem máxima (kg, l ou un)" labelPlacement="stacked" type="text" inputmode="decimal"
                [ngModel]="d.filters?.maxSize ?? null" (ngModelChange)="setFilter({ maxSize: num($event) })" placeholder="automático (evita packs gigantes)" />
            </ion-item>
          </ion-list>
          </details>
        } @else {
          <ion-list-header>Produto escolhido</ion-list-header>
          @if (d.pinned; as p) {
            <ion-list>
              <ion-item lines="none">
                <ion-label>
                  <div class="strong">{{ p.name }}</div>
                  <div class="muted small">{{ data.storeName(p.storeId) }}{{ p.brand ? ' · ' + p.brand : '' }}</div>
                </ion-label>
                <ion-button slot="end" fill="clear" (click)="set({ pinned: null })">Trocar</ion-button>
              </ion-item>
            </ion-list>
          } @else {
            <ion-searchbar placeholder="Procurar produto" [value]="pickQuery()" (ionInput)="pickQuery.set($any($event.target).value ?? '')" [debounce]="200" />
            <ion-list>
              @for (o of pickResults(); track o.id) {
                <ion-item button (click)="pin(o)" detail="false">
                  <app-offer-line [offer]="o" [storeName]="data.storeName(o.storeId)" />
                </ion-item>
              } @empty {
                <p class="muted small hint">Sem produtos com esse nome nos folhetos desta semana.</p>
              }
            </ion-list>
          }
        }

        <ion-list-header>{{ d.mode === 'geral' ? 'Melhor em cada loja' : 'Noutras lojas' }}</ion-list-header>
        <ion-list>
          @for (c of preview(); track c.offer.id) {
            <ion-item lines="full">
              <app-offer-line [offer]="c.offer" [storeName]="data.storeName(c.offer.storeId)" [extra]="c.kind === 'equivalente' ? 'Equivalente' : null" />
            </ion-item>
            <div class="reason muted small">{{ c.reason }} · total {{ eur(c.cost.total) }}{{ c.cost.units > 1 ? ' (' + c.cost.units + ' emb.)' : '' }}</div>
          } @empty {
            @if (d.mode === 'geral' || d.pinned) {
              <p class="muted small hint">Ainda sem preços. Fica em "Sem preço nos folhetos" e não entra no total.</p>
            }
          }
        </ion-list>

        @if (proposals().length) {
          <ion-list-header>Equivalentes por rever</ion-list-header>
          <p class="muted small hint">Produto parecido noutra loja (mesma categoria, mesma marca ou marca da loja, tamanho semelhante). Só conta se aceitares.</p>
          <ion-list>
            @for (c of proposals(); track c.offer.id) {
              <ion-item lines="none">
                <app-offer-line [offer]="c.offer" [storeName]="data.storeName(c.offer.storeId)" extra="Equivalente" />
              </ion-item>
              <div class="actions">
                <ion-button size="small" (click)="accept(c.offer.id)"><ion-icon slot="start" name="checkmark-outline" />Aceitar</ion-button>
                <ion-button size="small" fill="outline" (click)="ignore(c.offer.id)">Ignorar</ion-button>
              </div>
            }
          </ion-list>
        }
        @if ((d.acceptedEquivalents?.length ?? 0) + (d.ignoredEquivalents?.length ?? 0) > 0) {
          <ion-button fill="clear" size="small" (click)="set({ acceptedEquivalents: [], ignoredEquivalents: [] })">
            <ion-icon slot="start" name="arrow-undo-outline" />Rever equivalentes de novo
          </ion-button>
        }
      </div>
    </ion-content>
    <ion-footer>
      <ion-toolbar>
        <div class="foot wrap">
          @if (!isNew) {
            <ion-button fill="clear" color="danger" (click)="remove()"><ion-icon slot="start" name="trash-outline" />Apagar</ion-button>
          }
          <ion-button (click)="save()" [disabled]="saving()">{{ saving() ? 'A guardar…' : 'Guardar' }}</ion-button>
        </div>
      </ion-toolbar>
    </ion-footer>
  `,
  styles: `
    .more { margin: 4px 0 8px; }
    .more summary { cursor: pointer; padding: 12px 16px; color: var(--ion-color-primary); min-height: 44px; box-sizing: border-box; }
    .amount ion-input { flex: 1; }
    .amount ion-select { max-width: 76px; }
    .conflict { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 16px 10px; }
    .mode { margin: 16px 16px 0; width: auto; }
    .hint { margin: 6px 16px 10px; }
    .reason { padding: 0 16px 10px; margin-top: -4px; }
    .actions { display: flex; gap: 8px; padding: 0 16px 12px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; padding: 6px 12px; }
  `,
})
export class ItemEditorComponent implements OnInit {
  /** Passado pelo ModalController (componentProps → setInput). */
  @Input({ required: true }) item!: ListItem;
  @Input() isNew = false;

  protected readonly data = inject(DataService);
  private readonly compare = inject(CompareService);
  private readonly lists = inject(ListsService);
  // não pode chamar-se `modal`: o Ionic usa esse nome nos componentes abertos num ion-modal
  private readonly modalCtrl = inject(ModalController);
  private readonly toast = inject(ToastService);

  protected readonly eur = eur;
  protected readonly units = AMOUNT_UNITS;
  protected readonly categories = CATEGORIES;
  protected readonly draft = signal<ListItem>({ id: '', name: '', qty: 1, mode: 'geral', compareBy: 'unit' });
  protected readonly pickQuery = signal('');
  protected readonly amountText = signal('1');
  protected readonly unit = signal<Unit>('un');
  protected readonly amountError = signal<string | null>(null);
  protected readonly nameError = signal<string | null>(null);
  protected readonly saving = signal(false);
  private readonly nameInput = viewChild<IonInput>('nameInput');
  private readonly amountInput = viewChild<IonInput>('amountInput');

  /** Item com a quantidade escrita (quando válida), para a pré-visualização de preços. */
  private readonly effective = computed<ListItem>(() => {
    const a = parseAmount(this.amountText(), this.unit());
    return a.ok ? { ...this.draft(), ...applyAmount(a.value, this.unit()) } : this.draft();
  });
  protected readonly conflict = computed(() => (this.draft().mode === 'especifico' ? unitConflict(this.draft().pinned, this.unit()) : null));

  protected readonly quote = computed(() => this.compare.quoteFor(this.effective()));
  protected readonly preview = computed<Choice[]>(() =>
    [...this.quote().best.values()].sort((a, b) => a.cost.total - b.cost.total),
  );
  protected readonly proposals = computed(() => this.quote().proposals);

  protected readonly pickResults = computed<Offer[]>(() => searchOffers(this.pickQuery(), this.compare.validOffers(), 40).offers);

  ngOnInit(): void {
    this.draft.set(structuredClone(this.item));
    this.pickQuery.set(this.item.name);
    const a = amountOf(this.item);
    this.amountText.set(formatAmount(a.value));
    this.unit.set(a.unit);
  }

  protected set(patch: Partial<ListItem>): void {
    this.draft.update((d) => ({ ...d, ...patch }));
  }

  protected setFilter(patch: Partial<NonNullable<ListItem['filters']>>): void {
    this.draft.update((d) => ({ ...d, filters: { ...d.filters, ...patch } }));
  }

  protected setMode(mode: ListItem['mode']): void {
    this.set({ mode, compareBy: mode === 'especifico' ? 'package' : this.draft().compareBy });
    if (mode === 'especifico' && !this.pickQuery()) this.pickQuery.set(this.draft().name);
  }

  /** Muda a unidade e converte o número quando faz sentido (500 g → 0,5 kg). */
  protected setUnit(to: Unit): void {
    const from = this.unit();
    if (!to || to === from) return;
    const a = parseAmount(this.amountText(), from);
    if (a.ok) {
      let v = convertAmount(a.value, from, to);
      if (to === 'un') v = Math.max(1, Math.round(v));
      this.amountText.set(formatAmount(v));
    }
    this.unit.set(to);
    this.amountError.set(null);
  }

  protected step(dir: 1 | -1): void {
    const u = this.unit();
    const a = parseAmount(this.amountText(), u);
    const cur = a.ok ? a.value : 0;
    const s = AMOUNT_STEP[u];
    const next = Math.max(s, Math.round((cur + dir * s) * 1000) / 1000);
    this.amountText.set(formatAmount(u === 'un' ? Math.min(99, next) : next));
    this.amountError.set(null);
  }

  protected num(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return isFinite(n) && n >= 0 ? n : null;
  }

  protected pin(o: Offer): void {
    this.set({ pinned: pinFrom(o), name: this.draft().name || o.name, acceptedEquivalents: [], ignoredEquivalents: [] });
  }

  protected accept(id: string): void {
    this.set({ acceptedEquivalents: [...(this.draft().acceptedEquivalents ?? []), id] });
  }

  protected ignore(id: string): void {
    this.set({ ignoredEquivalents: [...(this.draft().ignoredEquivalents ?? []), id] });
  }

  /** Guardar nunca fica calado: grava e fecha, ou mostra o que falta. */
  protected async save(): Promise<void> {
    if (this.saving()) return;
    const d = this.draft();
    const name = d.name.trim() || d.pinned?.name || '';
    if (!name) {
      this.nameError.set('Escreve o nome do item.');
      void this.nameInput()?.setFocus();
      return;
    }
    const a = parseAmount(this.amountText(), this.unit());
    if (!a.ok) {
      this.amountError.set(a.error);
      void this.amountInput()?.setFocus();
      return;
    }
    const final: ListItem = { ...d, name, ...applyAmount(a.value, this.unit()) };
    this.saving.set(true);
    try {
      if (this.isNew) {
        const { id: _id, ...rest } = final;
        this.lists.addItem(rest);
      } else {
        // só os campos que mudaram (duas pessoas a editar campos diferentes não se apagam)
        const patch: Partial<ListItem> = {};
        for (const k of Object.keys(final) as (keyof ListItem)[]) {
          if (JSON.stringify(final[k]) !== JSON.stringify(this.item[k])) (patch as Record<string, unknown>)[k] = final[k];
        }
        if (Object.keys(patch).length) await this.lists.updateItem(d.id, patch);
      }
      await this.modalCtrl.dismiss(final, 'save');
    } catch (e) {
      console.error('Cesto: não foi possível guardar o item', e);
      this.toast.error('Não foi possível guardar. Tenta outra vez.');
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(): Promise<void> {
    try {
      await this.lists.removeItem(this.draft().id);
      await this.modalCtrl.dismiss(null, 'delete');
    } catch {
      /* o erro já foi mostrado */
    }
  }

  protected close(): void {
    void this.modalCtrl.dismiss(null, 'cancel');
  }
}
