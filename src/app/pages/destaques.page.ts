import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ActionSheetController,
  IonButton,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { validInWeek } from '../../../shared/compare';
import { CATEGORIES, type Offer } from '../../../shared/offer';
import { searchOffers } from '../../../shared/search';
import { normalize } from '../../../shared/text';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { discountPct, eur } from '../core/format';
import { ListsService } from '../core/lists.service';
import { SettingsService } from '../core/settings.service';
import { OfferLineComponent } from '../ui/offer-line.component';

type Sort = 'pct' | 'eur';
const PAGE = 60;

/** Chave de "mesmo produto" entre lojas: EAN ou marca + nome + tamanho (só marcas de fabricante). */
function productKey(o: Offer): string | null {
  if (o.ean) return 'ean:' + o.ean;
  if (!o.brand || o.isStoreBrand || o.quantityValue == null) return null;
  const words = normalize(o.name).split(' ').filter((w) => w.length > 2 && !/^\d/.test(w)).sort().join(' ');
  return `${normalize(o.brand)}|${words}|${o.quantityValue}${o.unit}`;
}

@Component({
  selector: 'app-destaques',
  imports: [
    FormsModule, OfferLineComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonSearchbar, IonChip, IonList, IonItem,
    IonSelect, IonSelectOption, IonToggle, IonButton, IonIcon,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Destaques</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar class="wide" placeholder="Procurar um produto em todas as lojas" [value]="search()" (ionInput)="search.set($any($event.target).value ?? '')" [debounce]="250" />
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        @if (search().trim().length >= 2) {
          @if (result().didYouMean; as dym) {
            <p class="note pad">Não encontrei “{{ search().trim() }}”. A mostrar resultados para <strong>“{{ dym }}”</strong>.</p>
          } @else if (found().length) {
            <p class="muted small pad">{{ found().length }} resultados: primeiro os que são mesmo o que procuras, depois do mais barato por kg/l/un.</p>
          }
          <ion-list>
            @for (o of found(); track o.id) {
              <ion-item button detail="false" (click)="actions(o)">
                <app-offer-line [offer]="o" [storeName]="data.storeName(o.storeId)" [showValidity]="true" [extra]="cheapestNote(o)" />
              </ion-item>
            } @empty {
              <div class="empty">
                <ion-icon name="search-outline" />
                <h2>Nada encontrado</h2>
                <p>Não encontrei “{{ search().trim() }}” nos folhetos {{ settings.week() === 'proxima' ? 'da próxima semana' : 'desta semana' }}.</p>
                @for (n of hiddenNotes(); track n) {
                  <p class="muted small">{{ n }}</p>
                }
                <ion-button (click)="addFree()"><ion-icon slot="start" name="add-outline" />Adicionar à lista na mesma</ion-button>
                <p class="muted small">Fica em “Sem preço nos folhetos” até aparecer num folheto.</p>
              </div>
            }
          </ion-list>
        } @else {
          <div class="chips">
            <ion-chip [outline]="store() !== null" (click)="store.set(null)">Todas</ion-chip>
            @for (id of compare.storeIds(); track id) {
              <ion-chip [outline]="store() !== id" (click)="store.set(id)">{{ data.storeName(id) }}</ion-chip>
            }
          </div>
          <div class="filters">
            <ion-select interface="popover" aria-label="Categoria" [ngModel]="category()" (ngModelChange)="category.set($event)">
              <ion-select-option value="">Todas as categorias</ion-select-option>
              @for (c of categories; track c.id) {
                <ion-select-option [value]="c.id">{{ c.label }}</ion-select-option>
              }
            </ion-select>
            <ion-select interface="popover" aria-label="Ordenar" [ngModel]="sort()" (ngModelChange)="sort.set($event)">
              <ion-select-option value="pct">Maior desconto (%)</ion-select-option>
              <ion-select-option value="eur">Maior poupança (€)</ion-select-option>
            </ion-select>
            <ion-toggle [ngModel]="storeBrand()" (ngModelChange)="storeBrand.set($event)">Marca da loja</ion-toggle>
          </div>

          @if (data.state() === 'error') {
            <div class="empty">
              <ion-icon name="cloud-offline-outline" />
              <h2>Sem folhetos por agora</h2>
              <p>{{ data.error() }}</p>
              <ion-button (click)="data.load(true)">Tentar de novo</ion-button>
            </div>
          }

          <ion-list>
            @for (o of deals().slice(0, limit()); track o.id) {
              <ion-item button detail="false" (click)="actions(o)">
                <app-offer-line [offer]="o" [storeName]="store() ? null : data.storeName(o.storeId)" [showValidity]="true" [extra]="cheapestNote(o)" />
              </ion-item>
            } @empty {
              @if (data.state() === 'ready') {
                <div class="empty">
                  <ion-icon name="pricetag-outline" />
                  <h2>Sem descontos com estes filtros</h2>
                  <p>Experimenta outra categoria ou loja.</p>
                </div>
              }
            }
          </ion-list>
          @if (deals().length > limit()) {
            <div class="more"><ion-button fill="outline" (click)="limit.set(limit() + PAGE)">Mostrar mais ({{ deals().length - limit() }})</ion-button></div>
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .pad { padding: 8px 16px 0; margin: 0; }
    .chips { padding: 8px 10px 0; overflow-x: auto; white-space: nowrap; }
    .filters { display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: center; padding: 4px 16px 8px; }
    .filters ion-select { min-height: 44px; }
    .filters ion-toggle { min-height: 44px; }
    .more { text-align: center; padding: 12px; }
  `,
})
export class DestaquesPage {
  protected readonly data = inject(DataService);
  protected readonly compare = inject(CompareService);
  private readonly lists = inject(ListsService);
  protected readonly settings = inject(SettingsService);
  private readonly sheet = inject(ActionSheetController);
  private readonly toast = inject(ToastController);
  protected readonly categories = CATEGORIES;
  protected readonly PAGE = PAGE;

  protected readonly search = signal('');
  protected readonly store = signal<string | null>(null);
  protected readonly category = signal('');
  protected readonly sort = signal<Sort>('pct');
  protected readonly storeBrand = signal(false);
  protected readonly limit = signal(PAGE);

  /** Por produto (EAN ou marca+nome+tamanho), a oferta mais barata entre lojas. */
  private readonly cheapestByKey = computed(() => {
    const m = new Map<string, { offer: Offer; stores: Set<string> }>();
    for (const o of this.compare.validOffers()) {
      const k = productKey(o);
      if (!k) continue;
      const cur = m.get(k);
      if (!cur) m.set(k, { offer: o, stores: new Set([o.storeId]) });
      else {
        cur.stores.add(o.storeId);
        if (o.price < cur.offer.price) cur.offer = o;
      }
    }
    return m;
  });

  protected readonly deals = computed<Offer[]>(() => {
    const st = this.store();
    const cat = this.category();
    const sb = this.storeBrand();
    const list = this.compare
      .validOffers()
      .filter((o) => o.priceBefore && (!st || o.storeId === st) && (!cat || o.category === cat) && (!sb || o.isStoreBrand));
    const score = this.sort() === 'pct' ? (o: Offer) => discountPct(o) ?? 0 : (o: Offer) => (o.priceBefore ?? o.price) - o.price;
    return list.sort((a, b) => score(b) - score(a));
  });

  protected readonly result = computed(() => searchOffers(this.search(), this.compare.validOffers(), 120));
  protected readonly found = computed<Offer[]>(() => this.result().offers);

  /** Sem resultados: explica se há resultados escondidos (lojas desligadas, outra semana). */
  protected readonly hiddenNotes = computed<string[]>(() => {
    if (this.found().length || this.search().trim().length < 2) return [];
    const active = new Set(this.compare.storeIds());
    const w = this.compare.week();
    const all = searchOffers(this.search(), this.data.allOffers(), 1000).offers;
    const notes: string[] = [];
    const off = [...new Set(all.filter((o) => !active.has(o.storeId)).map((o) => this.data.storeName(o.storeId)))];
    if (off.length) notes.push(`Há resultados em lojas que desligaste: ${off.join(', ')} (em Lojas).`);
    const otherWeek = all.filter((o) => active.has(o.storeId) && !validInWeek(o, w)).length;
    if (otherWeek) notes.push(`Há ${otherWeek} resultado${otherWeek > 1 ? 's' : ''} noutra semana: muda a semana em Comparar.`);
    return notes;
  });

  protected async addFree(): Promise<void> {
    const name = this.search().trim();
    if (!name) return;
    this.lists.addItem({ name });
    const t = await this.toast.create({ message: `“${name}” adicionado à lista, sem preço`, duration: 2500 });
    await t.present();
  }

  /** "Mais barato aqui" ou "Mais barato no Lidl: 1,29 €", quando o mesmo produto existe noutras lojas. */
  protected cheapestNote(o: Offer): string | null {
    const k = productKey(o);
    if (!k) return null;
    const c = this.cheapestByKey().get(k);
    if (!c || c.stores.size < 2) return null;
    if (c.offer.storeId === o.storeId || c.offer.price >= o.price) return 'Mais barato aqui';
    return `Mais barato no ${this.data.storeName(c.offer.storeId)}: ${eur(c.offer.price)}`;
  }

  protected async actions(o: Offer): Promise<void> {
    const s = await this.sheet.create({
      header: o.name,
      subHeader: `${this.data.storeName(o.storeId)} · ${eur(o.price)}`,
      buttons: [
        { text: 'Adicionar à lista', icon: 'add-outline', handler: () => void this.add(o) },
        { text: 'Ver no site da loja', icon: 'share-outline', handler: () => void window.open(o.sourceUrl, '_blank', 'noopener') },
        { text: 'Fechar', role: 'cancel' },
      ],
    });
    await s.present();
  }

  private async add(o: Offer): Promise<void> {
    this.lists.addOffer(o);
    const t = await this.toast.create({ message: `Adicionado à lista “${this.lists.active().name}”`, duration: 2000 });
    await t.present();
  }
}
