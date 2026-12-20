import { Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { SECTIONS, type SectionId } from '../../../shared/product-grouping';
import { OffersService } from '../core/offers.service';
import { GroupCardComponent } from '../ui/group-card.component';

const PAGE = 40;

/** "Ver tudo" de uma secção: todos os produtos, do que mais se poupa para o que menos. */
@Component({
  selector: 'app-ofertas-seccao',
  imports: [GroupCardComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonContent, IonButton, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/ofertas" text="" aria-label="Voltar" /></ion-buttons>
        <ion-title>{{ section()?.label ?? 'Ofertas' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        @if (list().length) {
          <p class="muted small pad">{{ list().length }} produtos{{ compared() ? ', ' + compared() + ' comparados entre lojas' : '' }}.</p>
          <div class="grid" [class.stagger]="intro()">
            @for (g of list().slice(0, limit()); track g.key) {
              <app-group-card [group]="g" [inCart]="offers.inCart(g)" (add)="offers.add(g)" (variants)="offers.variants(g)" (openCart)="goCart()" />
            }
          </div>
          @if (list().length > limit()) {
            <div class="more"><ion-button fill="outline" (click)="limit.set(limit() + page)">Mostrar mais ({{ list().length - limit() }})</ion-button></div>
          }
        } @else {
          <div class="empty">
            <ion-icon name="pricetag-outline" />
            <h2>Sem promoções nesta secção</h2>
            <ion-button (click)="goOffers()">Ver todas as ofertas</ion-button>
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .pad { padding: 12px 16px 0; margin: 0; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); align-items: stretch; gap: 12px; padding: 12px 16px; }
    .more { text-align: center; padding: 12px; }
  `,
})
export class OfertasSeccaoPage {
  /** Parâmetro da rota (withComponentInputBinding). */
  readonly id = input<string>('');
  protected readonly offers = inject(OffersService);
  private readonly router = inject(Router);
  protected readonly page = PAGE;
  protected readonly limit = signal(PAGE);
  protected readonly intro = signal(true);

  constructor() {
    setTimeout(() => this.intro.set(false), 900);
  }

  protected readonly section = computed(() => SECTIONS.find((s) => s.id === this.id()) ?? null);
  protected readonly list = computed(() => this.offers.bySection().get(this.id() as SectionId) ?? []);
  protected readonly compared = computed(() => this.list().filter((g) => g.compared).length);

  protected goCart(): void {
    void this.router.navigateByUrl('/cesto');
  }

  protected goOffers(): void {
    void this.router.navigateByUrl('/ofertas');
  }
}
