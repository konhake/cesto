import { UpdateBannerComponent } from '../ui/update-banner.component';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonChip, IonContent, IonHeader, IonIcon, IonSearchbar, IonTitle, IonToolbar } from '@ionic/angular';
import type { ProductGroup } from '../../../shared/product-grouping';
import { SECTIONS } from '../../../shared/product-grouping';
import { searchOffers } from '../../../shared/search';
import { CompareService } from '../core/compare.service';
import { DataService } from '../core/data.service';
import { ddmm } from '../core/format';
import { ListsService } from '../core/lists.service';
import { OffersService } from '../core/offers.service';
import { GroupCardComponent } from '../ui/group-card.component';

const PER_SECTION = 8;

/** Página inicial: as promoções da semana, por secções, comparadas entre lojas. */
@Component({
  selector: 'app-ofertas',
  imports: [UpdateBannerComponent, RouterLink, GroupCardComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonSearchbar, IonChip, IonButton, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Ofertas</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar class="wide" placeholder="Procura um produto…" [value]="query()" (ionInput)="query.set($any($event.target).value ?? '')" [debounce]="250" />
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <app-update-banner />
      <div class="wrap">
        <div class="chips" role="group" aria-label="Lojas">
          <ion-chip [outline]="offers.picked() !== null" (click)="offers.picked.set(null)">Todas as lojas</ion-chip>
          @for (id of compare.storeIds(); track id) {
            <ion-chip [outline]="offers.picked() === null || !offers.isPicked(id)" (click)="offers.toggleStore(id)">{{ data.storeName(id) }}</ion-chip>
          } @empty {
            @if (data.state() === 'loading' || data.state() === 'idle') {
              @for (n of [1, 2, 3]; track n) {
                <span class="skeleton sk-chip" aria-hidden="true"></span>
              }
            }
          }
        </div>
        @for (s of offers.stale(); track s.id) {
          <p class="stale">{{ s.name }}: dados de {{ ddmm(s.updatedAt) }}</p>
        }

        @if (query().trim().length >= 2) {
          @if (found().didYouMean; as dym) {
            <p class="note pad">Não encontrei “{{ query().trim() }}”. A mostrar “{{ dym }}”.</p>
          }
          @if (foundGroups().length) {
            <div class="grid" [class.stagger]="intro()">
              @for (g of foundGroups().slice(0, 60); track g.key) {
                <app-group-card [group]="g" [inCart]="offers.inCart(g)" (add)="offers.add(g)" (variants)="offers.variants(g)" (openCart)="goCart()" />
              }
            </div>
          } @else {
            <div class="empty">
              <ion-icon name="search-outline" />
              <h2>Não está em promoção</h2>
              <p>“{{ query().trim() }}” não aparece nos folhetos desta semana.</p>
              <ion-button (click)="addFree()"><ion-icon slot="start" name="add-outline" />Pôr no cesto na mesma</ion-button>
            </div>
          }
        } @else if (data.state() === 'error' && !offers.groups().length) {
          <div class="empty">
            <ion-icon name="cloud-offline-outline" />
            <h2>Sem folhetos por agora</h2>
            <p>{{ data.error() }}</p>
            <ion-button (click)="data.load(true)">Tentar de novo</ion-button>
          </div>
        } @else if (data.state() !== 'ready') {
          <div aria-busy="true" aria-label="A carregar as ofertas">
            @for (w of [55, 40]; track w) {
              <section>
                <span class="skeleton sk-line sk-head" [style.width.%]="w"></span>
                <div class="row">
                  @for (n of [1, 2, 3]; track n) {
                    <div class="glass-card sk-offer" aria-hidden="true">
                      <div class="sk-top"><span class="skeleton sk-thumb"></span><span class="sk-ttl"><span class="skeleton sk-l"></span><span class="skeleton sk-l short"></span></span></div>
                      <span class="skeleton sk-l" style="width: 70%"></span>
                      <span class="skeleton sk-l" style="width: 100%"></span>
                      <span class="skeleton sk-l" style="width: 100%"></span>
                      <span class="skeleton sk-btn"></span>
                    </div>
                  }
                </div>
              </section>
            }
          </div>
        } @else {
          @if (offers.top().length) {
            <section aria-labelledby="sec-top">
              <h2 class="sec" id="sec-top"><ion-icon name="trending-down-outline" aria-hidden="true" />Melhores poupanças desta semana</h2>
              <div class="row" [class.stagger]="intro()">
                @for (g of offers.top(); track g.key) {
                  <app-group-card class="tile" [group]="g" [inCart]="offers.inCart(g)" (add)="offers.add(g)" (variants)="offers.variants(g)" (openCart)="goCart()" />
                }
              </div>
            </section>
          }

          @for (s of sections.slice(0, shown()); track s.id) {
            @let list = offers.bySection().get(s.id) ?? [];
            <section [attr.aria-labelledby]="'sec-' + s.id">
              <div class="sec-head">
                <h2 class="sec" [id]="'sec-' + s.id"><ion-icon [name]="s.icon" aria-hidden="true" />{{ s.label }}</h2>
                @if (list.length > perSection) {
                  <a class="all" [routerLink]="['/ofertas/seccao', s.id]">Ver tudo ({{ list.length }})</a>
                }
              </div>
              @if (list.length) {
                <div class="row" [class.stagger]="intro()">
                  @for (g of list.slice(0, perSection); track g.key) {
                    <app-group-card class="tile" [group]="g" [inCart]="offers.inCart(g)" (add)="offers.add(g)" (variants)="offers.variants(g)" (openCart)="goCart()" />
                  }
                </div>
              } @else {
                <p class="muted small pad">Sem promoções nesta secção{{ offers.picked() ? ' nas lojas escolhidas' : '' }}.</p>
              }
            </section>
          }
        }
      </div>
    </ion-content>
  `,
  styles: `
    .pad { padding: 4px 16px; margin: 0; }
    .chips { padding: 8px 10px 0; overflow-x: auto; white-space: nowrap; }
    .chips ion-chip { min-height: 36px; }
    .stale { margin: 4px 16px 0; font-size: 0.85rem; color: var(--cesto-muted); }
    /* um só espaço entre secções (token --section-gap); o carrossel não deixa vazio por baixo */
    section { margin-top: var(--section-gap); }
    .sec-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding-right: 16px; min-height: 44px; }
    .sec { display: flex; align-items: center; gap: 8px; margin: 0; padding: 0 16px; font-size: 1.2rem; font-weight: 700; min-height: 44px; }
    .sec ion-icon { color: var(--cesto-muted); }
    .all { color: var(--ion-color-primary); font-size: 0.9rem; min-height: 44px; display: inline-flex; align-items: center; white-space: nowrap; }
    /* largura igual em todos (o próximo espreita à direita); altura vem do cartão (--offer-card-h) */
    .row { display: grid; align-items: stretch; grid-auto-flow: column; grid-auto-columns: min(300px, 84%); gap: 12px; overflow-x: auto; padding: 10px 16px 6px; scroll-snap-type: x mandatory; scroll-padding: 16px; }
    .row > * { scroll-snap-align: start; min-width: 0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); align-items: stretch; gap: 12px; padding: 12px 16px; }
    .sk-head { height: 18px; margin: 13px 16px; }
    .sk-chip { display: inline-block; vertical-align: middle; width: 64px; height: 32px; margin: 4px; border-radius: 16px; }
    .sk-top { display: flex; gap: 12px; }
    .sk-ttl { flex: 1; display: flex; flex-direction: column; gap: 8px; padding-top: 4px; }
    .sk-l { height: 12px; }
    .sk-l.short { width: 50%; }
  `,
})
export class OfertasPage {
  protected readonly offers = inject(OffersService);
  protected readonly compare = inject(CompareService);
  protected readonly data = inject(DataService);
  private readonly lists = inject(ListsService);
  private readonly router = inject(Router);
  protected readonly sections = SECTIONS;
  protected readonly perSection = PER_SECTION;
  protected readonly ddmm = ddmm;

  protected readonly query = signal('');
  /** Cascata só na 1.ª vez que os cartões aparecem; depois a classe sai (nunca re-anima). */
  protected readonly intro = signal(true);
  /**
   * Quantas secções estão desenhadas. No arranque só a 1.ª (com as "Melhores poupanças" é o que cabe no ecrã):
   * desenhar as 12 de uma vez (~100 cartões) bloqueava a thread principal 2–3 s num Android médio e a pintura
   * da app à saída do loading perdia frames. As restantes entram uma a uma depois de o loading sair.
   */
  protected readonly shown = signal(1);
  protected readonly found = computed(() => {
    const ids = new Set(this.offers.storeIds());
    return searchOffers(this.query(), this.compare.validOffers().filter((o) => ids.has(o.storeId)), 200);
  });
  protected readonly foundGroups = computed<ProductGroup[]>(() => this.offers.groupsFor(this.found().offers));

  constructor() {
    effect(() => {
      if (this.data.state() === 'ready' && this.intro()) setTimeout(() => this.intro.set(false), 900);
    });
    this.revealSections();
  }

  /** Desenha as secções que faltam, uma por tarefa, a seguir a cada frame pintado (o scroll nunca encrava). */
  private revealSections(): void {
    const w = window as Window & { cestoArranqueFora?: boolean };
    let alive = true;
    inject(DestroyRef).onDestroy(() => (alive = false));
    const next = () => {
      if (!alive || this.shown() >= this.sections.length) return;
      this.shown.update((n) => n + 1);
      // deixa o Angular desenhar esta secção e o browser pintar, e só depois a seguinte
      requestAnimationFrame(() => setTimeout(next, 0));
    };
    const start = () => setTimeout(next, 0);
    if (w.cestoArranqueFora || !document.getElementById('arranque')) start();
    else window.addEventListener('cesto-arranque-fora', start, { once: true });
  }

  protected goCart(): void {
    void this.router.navigateByUrl('/cesto');
  }

  /** Sem resultados: põe no cesto como texto, sem preço. */
  protected async addFree(): Promise<void> {
    const name = this.query().trim();
    if (!name) return;
    if (this.lists.mode() === 'off') {
      await this.router.navigate(['/entrar'], { queryParams: { voltar: '/ofertas' } });
      return;
    }
    this.lists.addItem({ name });
    this.query.set('');
    await this.router.navigateByUrl('/cesto');
  }
}
