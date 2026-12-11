import { Component, computed, inject, signal, OnInit } from '@angular/core';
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
import { type Choice, type ListItem, offerWords } from '../../../shared/compare';
import { CATEGORIES, type Offer, type Unit } from '../../../shared/offer';
import { matchesWords, queryWords } from '../../../shared/text';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { eur } from '../core/format';
import { ListsService, pinFrom } from '../core/lists.service';
import { OfferLineComponent } from './offer-line.component';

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
            <ion-input label="Nome" labelPlacement="stacked" [ngModel]="d.name" (ngModelChange)="set({ name: $event })" placeholder="ex.: pizza, leite meio-gordo" />
          </ion-item>
          <ion-item>
            <ion-label>Quantidade</ion-label>
            <div class="stepper" slot="end">
              <ion-button fill="clear" (click)="set({ qty: Math.max(1, d.qty - 1) })" aria-label="Menos"><ion-icon slot="icon-only" name="remove-outline" /></ion-button>
              <span class="strong" aria-live="polite">{{ d.qty }}</span>
              <ion-button fill="clear" (click)="set({ qty: Math.min(99, d.qty + 1) })" aria-label="Mais"><ion-icon slot="icon-only" name="add-outline" /></ion-button>
            </div>
          </ion-item>
          <ion-item>
            <ion-input label="Peso/volume total (opcional)" labelPlacement="stacked" type="number" inputmode="decimal" min="0"
              [ngModel]="d.target?.value ?? null" (ngModelChange)="setTarget($event, d.target?.unit ?? 'kg')" placeholder="ex.: 2" />
            <ion-select slot="end" aria-label="Unidade" interface="popover" [ngModel]="d.target?.unit ?? 'kg'" (ngModelChange)="setTarget(d.target?.value ?? null, $event)">
              @for (u of units; track u) {
                <ion-select-option [value]="u">{{ u }}</ion-select-option>
              }
            </ion-select>
          </ion-item>
        </ion-list>
        @if (d.target) {
          <p class="muted small hint">Com peso/volume, a quantidade é ignorada e conta-se quantas embalagens são precisas.</p>
        }

        <ion-segment [value]="d.mode" (ionChange)="setMode($any($event.detail.value))" class="mode">
          <ion-segment-button value="geral"><ion-label>Geral</ion-label></ion-segment-button>
          <ion-segment-button value="especifico"><ion-label>Específico</ion-label></ion-segment-button>
        </ion-segment>
        <p class="muted small hint">
          @if (d.mode === 'geral') {
            O Cesto escolhe o produto mais barato que corresponda ao nome.
          } @else {
            Escolhes um produto concreto. Noutras lojas procura o mesmo ou um equivalente.
          }
        </p>

        @if (d.mode === 'geral') {
          <ion-list>
            <ion-item>
              <ion-label>Comparar</ion-label>
              <ion-select slot="end" interface="popover" [ngModel]="d.compareBy" (ngModelChange)="set({ compareBy: $event })" aria-label="Comparar">
                <ion-select-option value="unit">Por kg / l / un</ion-select-option>
                <ion-select-option value="package">Por embalagem</ion-select-option>
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-toggle [ngModel]="!!d.filters?.storeBrandOnly" (ngModelChange)="setFilter({ storeBrandOnly: $event })">Só marca da loja</ion-toggle>
            </ion-item>
            <ion-item>
              <ion-select label="Categoria" interface="popover" [ngModel]="d.filters?.category ?? ''" (ngModelChange)="setFilter({ category: $event || null })">
                <ion-select-option value="">Qualquer</ion-select-option>
                @for (c of categories; track c.id) {
                  <ion-select-option [value]="c.id">{{ c.label }}</ion-select-option>
                }
              </ion-select>
            </ion-item>
            <ion-item>
              <ion-input label="Embalagem mínima (kg, l ou un)" labelPlacement="stacked" type="number" inputmode="decimal" min="0"
                [ngModel]="d.filters?.minSize ?? null" (ngModelChange)="setFilter({ minSize: num($event) })" placeholder="sem mínimo" />
            </ion-item>
            <ion-item>
              <ion-input label="Embalagem máxima (kg, l ou un)" labelPlacement="stacked" type="number" inputmode="decimal" min="0"
                [ngModel]="d.filters?.maxSize ?? null" (ngModelChange)="setFilter({ maxSize: num($event) })" placeholder="automático (evita packs gigantes)" />
            </ion-item>
          </ion-list>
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
          <ion-button (click)="save()" [disabled]="!d.name.trim() && !d.pinned">Guardar</ion-button>
        </div>
      </ion-toolbar>
    </ion-footer>
  `,
  styles: `
    .stepper { display: flex; align-items: center; gap: 4px; }
    .stepper span { min-width: 24px; text-align: center; font-size: 1.05rem; }
    .mode { margin: 16px 16px 0; width: auto; }
    .hint { margin: 6px 16px 10px; }
    .reason { padding: 0 16px 10px; margin-top: -4px; }
    .actions { display: flex; gap: 8px; padding: 0 16px 12px; }
    .foot { display: flex; justify-content: flex-end; gap: 8px; padding: 6px 12px; }
  `,
})
export class ItemEditorComponent implements OnInit {
  /** Passado pelo ModalController. */
  item!: ListItem;
  isNew = false;

  protected readonly data = inject(DataService);
  private readonly compare = inject(CompareService);
  private readonly lists = inject(ListsService);
  private readonly modal = inject(ModalController);

  protected readonly Math = Math;
  protected readonly eur = eur;
  protected readonly units: Unit[] = ['g', 'kg', 'ml', 'l', 'un'];
  protected readonly categories = CATEGORIES;
  protected readonly draft = signal<ListItem>({ id: '', name: '', qty: 1, mode: 'geral', compareBy: 'unit' });
  protected readonly pickQuery = signal('');

  protected readonly quote = computed(() => this.compare.quoteFor(this.draft()));
  protected readonly preview = computed<Choice[]>(() =>
    [...this.quote().best.values()].sort((a, b) => a.cost.total - b.cost.total),
  );
  protected readonly proposals = computed(() => this.quote().proposals);

  protected readonly pickResults = computed<Offer[]>(() => {
    const q = queryWords(this.pickQuery());
    if (q.length === 0) return [];
    return this.compare
      .validOffers()
      .filter((o) => matchesWords(q, offerWords(o)))
      .sort((a, b) => (a.unitPrice ?? a.price) - (b.unitPrice ?? b.price))
      .slice(0, 40);
  });

  ngOnInit(): void {
    this.draft.set(structuredClone(this.item));
    this.pickQuery.set(this.item.name);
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

  protected setTarget(value: unknown, unit: Unit): void {
    const v = this.num(value);
    this.set({ target: v && v > 0 ? { value: v, unit } : null });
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

  protected save(): void {
    const d = this.draft();
    const final = { ...d, name: d.name.trim() || d.pinned?.name || 'Item' };
    if (this.isNew) this.lists.addItem(final);
    else this.lists.updateItem(d.id, final);
    void this.modal.dismiss(final, 'save');
  }

  protected remove(): void {
    this.lists.removeItem(this.draft().id);
    void this.modal.dismiss(null, 'delete');
  }

  protected close(): void {
    void this.modal.dismiss(null, 'cancel');
  }
}
