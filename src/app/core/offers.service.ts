import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ModalController, ToastController } from '@ionic/angular';
import { itemFromOffers, itemMatchesGroup } from '../../../shared/basket';
import type { Offer } from '../../../shared/offer';
import { buildGroups, compareGroups, type PricedOffer, type ProductGroup, SECTIONS, type SectionId, topSavings } from '../../../shared/product-grouping';
import { AddSheetComponent, type AddSheetResult, type SheetOption } from '../ui/add-sheet.component';
import { VariantsComponent } from '../ui/variants.component';
import { CompareService } from './compare.service';
import { DataService } from './data.service';
import { ListsService } from './lists.service';

/** Ofertas da semana agrupadas para comparar, por secção, e o "Adicionar ao cesto". */
@Injectable({ providedIn: 'root' })
export class OffersService {
  private readonly compare = inject(CompareService);
  private readonly data = inject(DataService);
  private readonly lists = inject(ListsService);
  private readonly modalCtrl = inject(ModalController);
  private readonly toast = inject(ToastController);
  private readonly router = inject(Router);

  /** Lojas escolhidas nos chips (null = todas as lojas ativas nas definições). */
  readonly picked = signal<ReadonlySet<string> | null>(null);
  readonly storeIds = computed(() => {
    const p = this.picked();
    const all = this.compare.storeIds();
    return p ? all.filter((id) => p.has(id)) : all;
  });

  private readonly offers = computed(() => {
    const ids = new Set(this.storeIds());
    return this.compare.validOffers().filter((o) => ids.has(o.storeId));
  });

  readonly groups = computed(() => buildGroups(this.offers(), this.compare.ctx().price));
  readonly top = computed(() => topSavings(this.groups(), 8));
  readonly bySection = computed(() => {
    const m = new Map<SectionId, ProductGroup[]>();
    for (const s of SECTIONS) m.set(s.id, []);
    for (const g of this.groups()) m.get(g.section)!.push(g);
    for (const arr of m.values()) arr.sort(compareGroups);
    return m;
  });
  readonly comparedCount = computed(() => this.groups().filter((g) => g.compared).length);

  /** Lojas com dados antigos ("Aldi: dados de 12/12"). */
  readonly stale = computed(() => this.data.allStores().filter((s) => s.file && s.status === 'desatualizada'));

  toggleStore(id: string): void {
    const p = this.picked();
    // com "Todas as lojas", tocar numa loja mostra só essa
    if (!p) {
      this.picked.set(new Set([id]));
      return;
    }
    const cur = new Set(p);
    if (cur.has(id)) cur.delete(id);
    else cur.add(id);
    // escolher todas (ou nenhuma) volta a "Todas as lojas"
    this.picked.set(cur.size === 0 || cur.size === this.compare.storeIds().length ? null : cur);
  }

  isPicked(id: string): boolean {
    const p = this.picked();
    return !p || p.has(id);
  }

  /** Grupos (ou ofertas) que já estão no cesto ativo. */
  inCart(g: ProductGroup): boolean {
    return this.lists.items().some((i) => !i.done && itemMatchesGroup(i, g));
  }

  /** Para pesquisar: as ofertas encontradas, agrupadas da mesma forma. */
  groupsFor(offers: readonly Offer[]): ProductGroup[] {
    return buildGroups(offers, this.compare.ctx().price).sort(
      (a, b) => Number(b.compared) - Number(a.compared) || (a.stores[0]!.best.unitPrice ?? a.stores[0]!.best.price) - (b.stores[0]!.best.unitPrice ?? b.stores[0]!.best.price),
    );
  }

  /** "+ Adicionar ao cesto": escolhe a loja (sugere a mais barata) e a quantidade. */
  async add(g: ProductGroup, variant?: PricedOffer): Promise<void> {
    if (!(await this.canAdd())) return;
    const options: SheetOption[] = variant
      ? [this.option(variant, true)]
      : g.stores.map((s, i) => this.option(s.best, i === 0 && g.compared, s.diff));
    const m = await this.modalCtrl.create({
      component: AddSheetComponent,
      componentProps: { title: variant ? variant.offer.name : g.label, options, dim: g.dim },
      breakpoints: [0, 0.65, 0.95],
      initialBreakpoint: options.length > 3 ? 0.95 : 0.65,
      handle: true,
    });
    await m.present();
    const r = await m.onDidDismiss<AddSheetResult>();
    if (r.role !== 'add' || !r.data) return;
    const item = this.lists.addItem(itemFromOffers(g, r.data.storeId, r.data.qty, variant?.offer));
    const t = await this.toast.create({
      message: 'Adicionado ao cesto',
      duration: 4000,
      buttons: [{ text: 'Desfazer', handler: () => void this.lists.removeItem(item.id).catch(() => undefined) }],
    });
    await t.present();
  }

  /** "Ver outras opções (N)": marcas e tamanhos, do mais barato por kg/l/un. */
  async variants(g: ProductGroup): Promise<void> {
    const m = await this.modalCtrl.create({ component: VariantsComponent, componentProps: { group: g } });
    await m.present();
    const r = await m.onDidDismiss<PricedOffer>();
    if (r.role === 'pick' && r.data) await this.add(g, r.data);
  }

  private option(p: PricedOffer, cheapest: boolean, diff = 0): SheetOption {
    return { storeId: p.offer.storeId, storeName: this.data.storeName(p.offer.storeId), offer: p.offer, price: p.price, unitPrice: p.unitPrice, note: p.note, cheapest, diff };
  }

  /** Sem sessão (com contas ligadas) não há cesto: explica e oferece entrar. */
  private async canAdd(): Promise<boolean> {
    if (this.lists.mode() !== 'off') return true;
    const t = await this.toast.create({
      message: 'Para guardar no cesto, entra na tua conta.',
      duration: 5000,
      buttons: [{ text: 'Entrar', handler: () => void this.router.navigate(['/entrar'], { queryParams: { voltar: '/ofertas' } }) }],
    });
    await t.present();
    return false;
  }
}
