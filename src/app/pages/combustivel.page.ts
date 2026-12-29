import { UpdateBannerComponent } from '../ui/update-banner.component';
import { Component, computed, effect, inject, signal } from '@angular/core';
import {
  IonButton,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import {
  FUEL_FAMILIES,
  type FuelFamily,
  type Partnership,
  type Row,
  ago,
  brandInitials,
  cents,
  fuelEur,
  fuelInfo,
  hasAdditive,
  tankSaving,
} from '../../../shared/fuel';
import { ActionSheetController } from '@ionic/angular';
import { ddmm } from '../core/format';
import { FuelService } from '../core/fuel.service';

const PAGE = 10;

/**
 * Combustível: o posto mais barato da zona, os 10 mais baratos, média por marca e os descontos
 * de supermercado. Preços oficiais da DGEG (o preço afixado); descontos só como estimativa.
 */
@Component({
  selector: 'app-combustivel',
  imports: [UpdateBannerComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonSegment, IonSegmentButton, IonLabel, IonToggle, IonSelect, IonSelectOption, IonButton, IonIcon, IonCheckbox],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Combustível</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-segment class="wide-seg" [value]="tab()" (ionChange)="tab.set($any($event.detail.value))">
          <ion-segment-button value="precos"><ion-label>Preços</ion-label></ion-segment-button>
          <ion-segment-button value="descontos"><ion-label>Descontos</ion-label></ion-segment-button>
        </ion-segment>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <app-update-banner />
      <div class="wrap">
        @if (fuel.state() === 'error') {
          <div class="empty">
            <ion-icon name="cloud-offline-outline" />
            <h2>Sem preços por agora</h2>
            <p>Não consegui carregar os preços dos combustíveis. Verifica a ligação.</p>
            <ion-button (click)="fuel.load(true)">Tentar de novo</ion-button>
          </div>
        } @else if (tab() === 'precos') {
          <!-- 1. escolher em 2 toques -->
          <div class="fuels" role="radiogroup" aria-label="Combustível">
            @for (f of families; track f.id) {
              <button class="fchip glass-chip" role="radio" [class.on]="p().family === f.id" [attr.aria-checked]="p().family === f.id" (click)="pickFamily(f.id)">{{ f.label }}</button>
            }
          </div>
          @if (additiveOk()) {
            <div class="additive">
              <ion-toggle [checked]="p().additive" (ionChange)="fuel.update({ additive: $event.detail.checked })" labelPlacement="end" justify="start">Aditivado</ion-toggle>
            </div>
          }

          <div class="zone">
            <button class="near glass-chip" [class.on]="fuel.here()" (click)="near()" [attr.aria-pressed]="!!fuel.here()">
              <ion-icon name="locate-outline" aria-hidden="true" />{{ fuel.here() ? 'Perto de mim ✓' : 'Perto de mim' }}
            </button>
            <ion-select class="sel" label="Distrito" labelPlacement="stacked" interface="popover" [value]="p().district ?? ''" (ionChange)="pickDistrict($event.detail.value)">
              <ion-select-option value="">Todo o país</ion-select-option>
              @for (d of districts(); track d.name) {
                <ion-select-option [value]="d.name">{{ d.name }}</ion-select-option>
              }
            </ion-select>
            @if (p().district && !fuel.here()) {
              <ion-select class="sel" label="Concelho" labelPlacement="stacked" interface="popover" [value]="p().municipality ?? ''" (ionChange)="fuel.setZone(p().district, $event.detail.value || null)">
                <ion-select-option value="">Todo o distrito</ion-select-option>
                @for (m of municipalities(); track m) {
                  <ion-select-option [value]="m">{{ m }}</ion-select-option>
                }
              </ion-select>
            }
          </div>
          @if (fuel.here()) {
            <div class="radius" role="radiogroup" aria-label="Distância">
              @for (r of radii; track r) {
                <button class="rchip glass-chip" role="radio" [class.on]="p().radiusKm === r" [attr.aria-checked]="p().radiusKm === r" (click)="fuel.update({ radiusKm: r })">{{ r }} km</button>
              }
              <button class="link" (click)="fuel.stopLocating()">Escolher zona</button>
            </div>
          }
          @switch (fuel.geo()) {
            @case ('asking') {
              <p class="note"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> A procurar a tua localização…</p>
            }
            @case ('denied') {
              <p class="note warn" role="status"><ion-icon name="location-outline" />Sem acesso à localização. Podes escolher o concelho manualmente.</p>
            }
            @case ('unavailable') {
              <p class="note warn" role="status"><ion-icon name="location-outline" />Não consegui saber onde estás. Podes escolher o concelho manualmente.</p>
            }
          }
          @if (staleText(); as s) {
            <p class="note warn" role="status"><ion-icon name="time-outline" />{{ s }}</p>
          }

          @if (fuel.state() !== 'ready') {
            <div aria-busy="true" aria-label="A carregar os preços">
              <div class="skeleton sk-answer"></div>
              @for (n of [1, 2, 3, 4]; track n) {
                <div class="skeleton sk-row"></div>
              }
            </div>
          } @else if (!sum().cheapest) {
            <div class="empty">
              <ion-icon name="car-outline" />
              <h2>Não encontrei postos nesta zona</h2>
              <p>{{ fuel.here() ? 'Aumenta o raio.' : 'Escolhe outra zona ou outro combustível.' }}</p>
              @if (fuel.here() && p().radiusKm < 25) {
                <ion-button (click)="fuel.update({ radiusKm: 25 })">Procurar até 25 km</ion-button>
              }
            </div>
          } @else {
            @let c = sum().cheapest!;
            @let eff = fuel.effective(c);
            <!-- 2. cartão de resposta -->
            <section class="answer glass-card fade-in" aria-labelledby="ans-title">
              <p class="eyebrow">Mais barato agora · {{ fuel.zoneLabel() }}</p>
              <div class="who">
                <span class="badge" aria-hidden="true">{{ initials(c.station.brand) }}</span>
                <div class="who-t">
                  <h2 id="ans-title" class="one">{{ c.station.name }}</h2>
                  <p class="muted small one">{{ c.station.brand }} · {{ c.station.locality || c.station.municipality }}{{ km(c) }}</p>
                </div>
              </div>
              <p class="big">
                @for (v of [c.station.id + c.price]; track v) {
                  <span class="swap">{{ fuelEur(c.price) }}</span>
                }<span class="u">/{{ unit() }}</span>
              </p>
              <p class="muted small">{{ fuelName() }} · atualizado {{ ago(c.updatedAt) }}</p>
              @if (eff) {
                <p class="eff">≈ {{ fuelEur(eff.price) }}/{{ unit() }} com {{ eff.partnership.cardLabel }} <span class="est">estimativa</span></p>
              }
              <div class="lines">
                <p>Média na zona: <b>{{ fuelEur(sum().average!) }}/{{ unit() }}</b>@if (sum().savingPerUnit > 0) { · poupas <b class="good">{{ cents(sum().savingPerUnit) }}/{{ unit() }}</b>}</p>
                @if (sum().savingPerUnit > 0 && unit() === 'L') {
                  <p class="tank">
                    Num depósito de
                    <select class="litres" aria-label="Litros do depósito" [value]="p().litres" (change)="fuel.update({ litres: +$any($event.target).value })">
                      @for (l of litreOptions; track l) {
                        <option [value]="l" [selected]="l === p().litres">{{ l }} L</option>
                      }
                    </select>
                    poupas <b class="good">~{{ eur2(tank()) }}</b>
                  </p>
                }
              </div>
              <div class="actions">
                <a class="btn primary" [href]="mapUrl(c)" target="_blank" rel="noopener noreferrer"><ion-icon name="map-outline" aria-hidden="true" />Ver no mapa</a>
                <button class="btn" (click)="seeAll()"><ion-icon name="list-outline" aria-hidden="true" />Ver todos</button>
              </div>
              @if (fuel.compensa(); as w) {
                <button class="link" (click)="showWorth.set(!showWorth())" [attr.aria-expanded]="showWorth()">Onde compensa?</button>
                @if (showWorth()) {
                  <p class="worth" role="status">{{ worthText() }}</p>
                }
              }
            </section>

            <!-- 3. os mais baratos -->
            <section id="lista" class="block" aria-labelledby="h-lista">
              <h2 class="sec" id="h-lista">Os mais baratos</h2>
              <div class="chips" role="group" aria-label="Marcas">
                <button class="bchip glass-chip" [class.on]="fuel.brandFilter() === null" (click)="pickBrand(null)">Todas</button>
                @for (b of fuel.brandChips(); track b.group) {
                  <button class="bchip glass-chip" [class.on]="fuel.brandFilter() === b.group" (click)="pickBrand(b.group)">{{ b.label }}</button>
                }
                <button class="bchip glass-chip" [class.on]="fuel.brandFilter() === 'outras'" (click)="pickBrand('outras')">Outras</button>
              </div>
              @if (fuel.here()) {
                <ion-segment class="sort" [value]="fuel.sortBy()" (ionChange)="fuel.sortBy.set($any($event.detail.value))">
                  <ion-segment-button value="preco"><ion-label>Preço</ion-label></ion-segment-button>
                  <ion-segment-button value="distancia"><ion-label>Distância</ion-label></ion-segment-button>
                </ion-segment>
              }
              @if (!fuel.rows().length) {
                <p class="muted small pad">Nenhum posto desta marca na zona.</p>
              }
              <ul class="rows" [class.stagger]="intro()">
                @for (r of fuel.rows().slice(0, limit()); track r.station.id; let i = $index) {
                  @let e = fuel.effective(r);
                  @let ps = fuel.partnershipsOf(r);
                  <li class="row-li">
                    <button class="row glass-card" (click)="openStation(r)" [attr.aria-label]="r.station.name + ', ' + fuelEur(r.price) + ' por ' + (unit() === 'L' ? 'litro' : 'quilo') + '. Abrir opções'">
                      <span class="badge" aria-hidden="true">{{ initials(r.station.brand) }}</span>
                      <span class="info">
                        <span class="nm one">{{ r.station.name }}</span>
                        <span class="ln one muted">{{ r.station.brand }}{{ km(r) }} · {{ r.station.locality || r.station.municipality }}</span>
                        <span class="meta">
                          <span class="one">
                            @if (r.price - sum().cheapest!.price > 0.0005) {
                              +{{ cents(r.price - sum().cheapest!.price) }}
                            } @else {
                              <span class="good">mais barato</span>
                            }
                            · {{ ago(r.updatedAt) }}
                          </span>
                          @if (ps.length) {
                            <span class="ptag">{{ tagText(ps[0]!) }}</span>
                          }
                        </span>
                      </span>
                      <span class="pr">
                        <b>{{ fuelEur(r.price) }}</b>
                        @if (e) {
                          <span class="effp">≈ {{ fuelEur(e.price) }} est.</span>
                        } @else {
                          <span class="unit">por {{ unit() === 'L' ? 'litro' : 'kg' }}</span>
                        }
                      </span>
                    </button>
                  </li>
                }
              </ul>
              @if (fuel.rows().length > limit()) {
                <div class="more"><ion-button fill="outline" (click)="limit.set(limit() + page)">Ver mais ({{ fuel.rows().length - limit() }})</ion-button></div>
              }
            </section>

            <!-- 4. por marca -->
            @if (fuel.brands().length > 1) {
              <section class="block" aria-labelledby="h-marca">
                <h2 class="sec" id="h-marca">Por marca</h2>
                <p class="lead">{{ fuel.brands()[0]!.label }} é, em média, a mais barata {{ fuel.here() || p().district ? 'na tua zona' : 'no país' }}.</p>
                <div class="bars glass-card">
                  @for (b of fuel.brands().slice(0, 8); track b.group) {
                    <div class="bar">
                      <span class="bl one">{{ b.label }}</span>
                      <span class="track" aria-hidden="true"><span class="fill" [class.best]="$first" [style.transform]="'scaleX(' + barScale(b.average) + ')'"></span></span>
                      <span class="bv"><b>{{ fuelEur(b.average) }}</b><small>mín. {{ fuelEur(b.min) }}</small></span>
                    </div>
                  }
                </div>
              </section>
            }
          }
          <p class="source muted small">
            Fonte: <a [href]="sourceUrl()" target="_blank" rel="noopener noreferrer">DGEG — Preços dos Combustíveis Online</a>. Preços afixados nos postos, comunicados pelos próprios postos.
            @if (fuel.index(); as ix) {
              Recolhidos {{ ago(ix.generatedAt) }} ({{ ddmm(ix.generatedAt) }}).
            }
          </p>
        } @else {
          <!-- descontos de supermercado -->
          <p class="note warn" role="note"><ion-icon name="information-circle-outline" />Os descontos mudam. Confirma as condições antes de abastecer.</p>
          <section class="count glass-card">
            <ion-toggle [checked]="p().countDiscounts" (ionChange)="fuel.update({ countDiscounts: $event.detail.checked })" justify="space-between">Contar descontos</ion-toggle>
            <p class="muted small">Mostra um preço efetivo <b>estimado</b> nos postos com desconto por litro. O preço oficial continua a ser o afixado na bomba.</p>
            @if (p().countDiscounts) {
              <p class="strong">Que cartões ou apps tens?</p>
              @for (c of fuel.cardOptions(); track c.id) {
                <ion-checkbox class="card-opt" justify="start" labelPlacement="end" [checked]="p().cards.includes(c.id)" (ionChange)="toggleCard(c.id, $event.detail.checked)">{{ c.label }}</ion-checkbox>
              }
              @if (fuel.compensa()) {
                <ion-button class="worth-btn" fill="outline" (click)="showWorth.set(true); tab.set('precos')">Onde compensa?</ion-button>
              }
            }
          </section>
          @if (fuel.state() !== 'ready') {
            @for (n of [1, 2, 3]; track n) {
              <div class="skeleton sk-row tall"></div>
            }
          }
          @for (pt of fuel.partnerships(); track pt.id) {
            <article class="partner glass-card" [id]="'p-' + pt.id" [class.flash]="flash() === pt.id">
              <div class="phead">
                <span class="badge" aria-hidden="true">{{ initials(pt.supermarket) }}</span>
                <h3>{{ pt.supermarket }} + {{ brandLabel(pt.fuelBrand) }}</h3>
              </div>
              <p class="benefit">{{ pt.benefit }}</p>
              <ul class="conds">
                @for (c of pt.conditions; track c) {
                  <li>{{ c }}</li>
                }
              </ul>
              <p class="kind small">
                @if (pt.kind === 'per_liter') {
                  <ion-icon name="checkmark-outline" aria-hidden="true" />Desconto por litro: entra no preço efetivo estimado.
                } @else {
                  <ion-icon name="information-circle-outline" aria-hidden="true" />Saldo ou cupão: não entra no preço por litro.
                }
              </p>
              @if (fuel.hasStoreCard(pt.supermarketId)) {
                <p class="hint small">Compras no {{ pt.supermarket }}? Esta marca dá-te {{ pt.kind === 'per_liter' ? 'desconto' : 'saldo' }} para combustível.</p>
              }
              <p class="muted small pfoot">Verificado em {{ ddmm(pt.verifiedAt) }} · <a [href]="pt.sourceUrl" target="_blank" rel="noopener noreferrer">Ver condições</a></p>
            </article>
          }
          <p class="muted small source">Só incluímos parcerias confirmadas nos sites oficiais. Os valores podem mudar sem aviso.</p>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .wide-seg { max-width: 760px; margin: 0 auto; }
    .pad { padding: 4px 16px; margin: 0; }
    .one { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fuels, .radius, .chips { display: flex; gap: 8px; padding: 12px 16px 0; overflow-x: auto; scroll-snap-type: x proximity; }
    /* chips: o vidro vem de .glass-chip (styles.scss) */
    .fchip, .rchip, .bchip, .near { -webkit-appearance: none; appearance: none; margin: 0; box-sizing: border-box; flex: none; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 16px; font: inherit; font-weight: 600; color: var(--ion-text-color); -webkit-tap-highlight-color: transparent; }
    .fchip { min-height: 48px; font-size: 1rem; }
    .bchip, .rchip { font-size: 0.9rem; font-weight: 500; }
    .fchip.on, .rchip.on, .bchip.on, .near.on { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); border-color: transparent; outline-color: transparent; }
    .fchip:focus-visible, .rchip:focus-visible, .bchip:focus-visible, .near:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .additive { padding: 10px 16px 0; }
    .additive ion-toggle { min-height: 44px; }
    .zone { display: grid; grid-template-columns: auto 1fr 1fr; gap: 8px; align-items: end; padding: 12px 16px 0; }
    .zone .near { height: 56px; border-radius: 14px; }
    .sel { min-height: 56px; --padding-start: 12px; border-radius: 14px; background: var(--glass-chip-bg); border: 1px solid var(--glass-border); }
    @media (max-width: 480px) {
      .zone { grid-template-columns: 1fr 1fr; }
      .zone .near { grid-column: 1 / -1; justify-content: center; height: 48px; }
    }
    .radius { align-items: center; }
    .link { all: unset; cursor: pointer; color: var(--ion-color-primary); text-decoration: underline; min-height: 44px; display: inline-flex; align-items: center; padding: 0 4px; font-size: 0.9rem; }
    .link:focus-visible { outline: 2px solid var(--ion-color-primary); }

    .answer { margin: 16px; padding: 18px; }
    .eyebrow { margin: 0 0 10px; font-size: 0.85rem; font-weight: 600; color: var(--cesto-good); }
    .who { display: flex; gap: 12px; align-items: center; min-width: 0; }
    .who-t { min-width: 0; }
    .who h2 { margin: 0; font-size: 1.1rem; }
    .who p { margin: 2px 0 0; }
    .big { margin: 12px 0 2px; font-size: 2.4rem; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .big .u { font-size: 1.1rem; font-weight: 600; color: var(--cesto-muted); margin-left: 2px; }
    .answer > .muted { margin: 0; }
    .eff { margin: 8px 0 0; font-weight: 600; }
    .est { display: inline-block; margin-left: 4px; padding: 1px 8px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: var(--cesto-warn-bg); color: var(--cesto-warn-text); }
    .lines { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--glass-sep); font-size: 0.95rem; }
    .lines p { margin: 4px 0; }
    .good { color: var(--cesto-good); }
    .tank { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .litres { min-height: 36px; padding: 0 8px; border-radius: 10px; border: 1px solid var(--glass-border); background: var(--glass-chip-bg); color: var(--ion-text-color); font: inherit; font-weight: 600; }
    .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
    .btn { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; justify-content: center; align-items: center; gap: 6px; min-height: 48px; border-radius: 12px; font-weight: 600; border: 1px solid var(--ion-color-primary); color: var(--ion-color-primary); transition: transform var(--dur-fast, 140ms) var(--ease-spring, ease-out); }
    .btn.primary { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); }
    .btn:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .worth { margin: 4px 0 0; padding: 10px 12px; border-radius: 12px; background: var(--glass-accent-soft); font-size: 0.95rem; line-height: 1.4; }

    .block { margin-top: var(--section-gap, 18px); }
    .sec { margin: 0; padding: 0 16px; font-size: 1.2rem; font-weight: 700; }
    .lead { margin: 6px 16px 0; color: var(--cesto-muted); font-size: 0.95rem; }
    .sort { margin: 10px 16px 0; width: auto; max-width: 320px; }
    .rows { list-style: none; margin: 0; padding: 10px 16px 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; align-items: stretch; }
    /* altura igual em todas as linhas */
    .row-li { min-width: 0; }
    .row { -webkit-appearance: none; appearance: none; font: inherit; color: inherit; text-align: left; cursor: pointer; width: 100%; display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; align-items: center; gap: 10px; height: var(--fuel-row-h); box-sizing: border-box; padding: 10px 14px 10px 12px; margin: 0; overflow: hidden; -webkit-tap-highlight-color: transparent; }
    .row:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    .info { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .nm { font-size: 0.98rem; font-weight: 600; }
    .ln, .meta { font-size: 0.85rem; }
    .meta { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--cesto-muted); }
    .meta > .one { min-width: 0; }
    .ptag { flex: none; padding: 1px 8px; white-space: nowrap; border-radius: 999px; background: var(--glass-accent-soft); color: var(--ion-text-color); font-size: 0.78rem; font-weight: 600; }
    .pr { display: flex; flex-direction: column; align-items: flex-end; text-align: right; white-space: nowrap; }
    .pr b { font-size: 1.3rem; font-variant-numeric: tabular-nums; }
    .pr .unit { font-size: 0.75rem; color: var(--cesto-muted); }
    .effp { font-size: 0.78rem; font-weight: 600; color: var(--cesto-warn-text); }
    .badge { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--glass-accent-soft); color: var(--ion-color-primary); font-weight: 700; font-size: 0.9rem; }
    .more { text-align: center; padding: 12px; }

    .bars { margin: 10px 16px 0; padding: 12px 14px; }
    .bar { display: grid; grid-template-columns: 96px minmax(0, 1fr) auto; gap: 10px; align-items: center; min-height: 44px; }
    .bar + .bar { border-top: 1px solid var(--glass-sep); }
    .bl { font-size: 0.9rem; font-weight: 600; }
    .track { height: 10px; border-radius: 999px; background: var(--glass-sep); overflow: hidden; }
    .fill { display: block; height: 100%; border-radius: 999px; background: var(--cesto-muted); transform-origin: left center; transition: transform var(--dur-slow, 360ms) var(--ease-spring, ease-out); }
    .fill.best { background: var(--cesto-good); }
    .bv { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; }
    .bv small { font-size: 0.72rem; color: var(--cesto-muted); }
    .source { margin: 20px 16px 0; line-height: 1.5; }
    .source a { color: var(--ion-color-primary); }

    .count { margin: 0 16px 12px; padding: 14px 16px; }
    .count ion-toggle { min-height: 44px; font-weight: 600; width: 100%; }
    .count p { margin: 6px 0; }
    .card-opt { display: flex; min-height: 44px; }
    .card-opt::part(label) { white-space: normal; line-height: 1.3; }
    .worth-btn { margin-top: 8px; }
    .partner { margin: 0 16px 12px; padding: 14px 16px; }
    .partner.flash { outline: 2px solid var(--ion-color-primary); }
    .phead { display: flex; align-items: center; gap: 12px; }
    .phead h3 { margin: 0; font-size: 1.05rem; }
    .benefit { margin: 10px 0 6px; font-weight: 600; line-height: 1.35; }
    .conds { margin: 0; padding-left: 18px; font-size: 0.9rem; line-height: 1.45; }
    .kind { margin: 8px 0 0; color: var(--cesto-muted); }
    .kind ion-icon { vertical-align: -2px; margin-right: 4px; }
    .hint { margin: 8px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--glass-accent-soft); }
    .pfoot { margin: 8px 0 0; }
    .pfoot a { color: var(--ion-color-primary); display: inline-flex; min-height: 44px; align-items: center; }

    .sk-answer { height: 250px; margin: 16px; border-radius: var(--glass-radius); }
    .sk-row { height: var(--fuel-row-h); margin: 10px 16px; border-radius: var(--glass-radius); }
    .sk-row.tall { height: 180px; }
  `,
})
export class CombustivelPage {
  protected readonly fuel = inject(FuelService);
  private readonly sheet = inject(ActionSheetController);
  protected readonly families = FUEL_FAMILIES;
  protected readonly radii = [5, 10, 25] as const;
  protected readonly litreOptions = [20, 30, 40, 50, 60, 70];
  protected readonly page = PAGE;
  protected readonly fuelEur = fuelEur;
  protected readonly cents = cents;
  protected readonly ddmm = ddmm;
  protected readonly ago = ago;

  protected readonly tab = signal<'precos' | 'descontos'>('precos');
  protected readonly limit = signal(PAGE);
  protected readonly showWorth = signal(false);
  protected readonly flash = signal<string | null>(null);
  /** Cascata só na 1.ª vez que a lista aparece. */
  protected readonly intro = signal(true);

  protected readonly p = this.fuel.prefs;
  protected readonly sum = this.fuel.summary;
  protected readonly additiveOk = computed(() => hasAdditive(this.p().family));
  protected readonly unit = computed(() => fuelInfo(this.fuel.fuel()).unit);
  protected readonly fuelName = computed(() => fuelInfo(this.fuel.fuel()).label);
  protected readonly districts = computed(() => this.fuel.index()?.districts ?? []);
  protected readonly municipalities = computed(() => this.districts().find((d) => d.name === this.p().district)?.municipalities ?? []);
  protected readonly tank = computed(() => tankSaving(this.sum().savingPerUnit, this.p().litres));
  protected readonly sourceUrl = computed(() => this.fuel.index()?.source.url ?? 'https://precoscombustiveis.dgeg.gov.pt');

  /** Barras: o intervalo de médias ocupa 35%–100% da barra (diferenças pequenas ficam visíveis). */
  private readonly barRange = computed(() => {
    const v = this.fuel.brands().slice(0, 8).map((b) => b.average);
    return { lo: Math.min(...v), hi: Math.max(...v) };
  });

  protected readonly staleText = computed(() => {
    const ix = this.fuel.index();
    if (!ix) return null;
    if (this.fuel.offline()) return `Sem ligação: a mostrar os preços recolhidos ${ago(ix.generatedAt)}.`;
    const hours = (Date.now() - Date.parse(ix.generatedAt)) / 3600_000;
    return hours > 24 ? `Última atualização ${ago(ix.generatedAt)}.` : null;
  });

  protected readonly worthText = computed(() => {
    const w = this.fuel.compensa();
    if (!w) return '';
    const plain = `${w.plain.station.brand} ${w.plain.station.locality || w.plain.station.name}`;
    if (!w.withDiscount) return `Com os cartões que escolheste, nenhum posto da zona tem desconto por litro. O mais barato continua a ser ${plain}, a ${fuelEur(w.plain.price)}/L.`;
    const d = w.withDiscount;
    const who = `${d.row.station.brand} ${d.row.station.locality || d.row.station.name}`;
    if (d.row.station.id === w.plain.station.id) return `${who} já é o mais barato e, com ${d.eff.partnership.cardLabel}, fica a cerca de ${fuelEur(d.eff.price)}/L efetivos (estimativa).`;
    if (w.gain > 0)
      return `Com ${d.eff.partnership.cardLabel}, ${who} fica a cerca de ${fuelEur(d.eff.price)}/L efetivos, mais barato que ${plain} a ${fuelEur(w.plain.price)}/L. Poupas ~${cents(w.gain)}/L (estimativa).`;
    return `Mesmo com ${d.eff.partnership.cardLabel}, ${plain} a ${fuelEur(w.plain.price)}/L continua mais barato que ${who} a ~${fuelEur(d.eff.price)}/L efetivos.`;
  });

  constructor() {
    void this.fuel.load();
    effect(() => {
      if (this.fuel.state() === 'ready' && this.intro()) setTimeout(() => this.intro.set(false), 900);
    });
    // nova zona, combustível ou filtro: volta aos 10 primeiros
    effect(() => {
      this.fuel.zone();
      this.fuel.fuel();
      this.fuel.brandFilter();
      this.limit.set(PAGE);
    });
  }

  protected initials(name: string): string {
    return brandInitials(name);
  }

  protected brandLabel(group: string): string {
    const map: Record<string, string> = { galp: 'Galp', bp: 'bp', repsol: 'Repsol', auchan: 'Auchan', intermarche: 'Intermarché', prio: 'Prio' };
    return map[group] ?? group;
  }

  protected km(r: Row): string {
    return r.distance == null ? '' : ` · ${r.distance < 10 ? r.distance.toFixed(1).replace('.', ',') : Math.round(r.distance)} km`;
  }

  protected eur2(n: number): string {
    return `${n.toFixed(2).replace('.', ',')} €`;
  }

  protected barScale(avg: number): number {
    const { lo, hi } = this.barRange();
    if (hi - lo < 0.0005) return 1;
    return Math.round((0.35 + (0.65 * (avg - lo)) / (hi - lo)) * 1000) / 1000;
  }

  protected tagText(p: Partnership): string {
    if (p.kind === 'per_liter') return `${p.supermarket} −${cents(p.value)}`;
    return `${p.supermarket}: saldo`;
  }

  protected mapUrl(r: Row): string {
    return `https://www.google.com/maps/search/?api=1&query=${r.station.lat},${r.station.lon}`;
  }


  protected pickFamily(f: FuelFamily): void {
    this.fuel.update({ family: f });
  }

  protected pickDistrict(v: string): void {
    this.fuel.setZone(v || null, null);
  }

  protected pickBrand(g: string | null): void {
    this.fuel.brandFilter.set(g);
  }

  protected near(): void {
    if (this.fuel.here()) this.fuel.stopLocating();
    else this.fuel.locate();
  }

  protected toggleCard(id: string, on: boolean): void {
    const cur = new Set(this.p().cards);
    if (on) cur.add(id);
    else cur.delete(id);
    this.fuel.update({ cards: [...cur] });
  }

  protected seeAll(): void {
    this.limit.set(Math.max(this.limit(), 30));
    document.getElementById('lista')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  /** Tocar num posto: ver no mapa ou as condições do desconto. */
  protected async openStation(r: Row): Promise<void> {
    const ps = this.fuel.partnershipsOf(r);
    const s = r.station;
    const a = await this.sheet.create({
      header: s.name,
      subHeader: `${s.address} · ${s.municipality}. ${fuelEur(r.price)}/${this.unit()}, atualizado ${ago(r.updatedAt)}.`,
      buttons: [
        { text: 'Ver no mapa', icon: 'map-outline', handler: () => void window.open(this.mapUrl(r), '_blank', 'noopener,noreferrer') },
        ...ps.map((p) => ({ text: `Desconto ${p.supermarket}: ver condições`, icon: 'pricetag-outline', handler: () => this.openPartner(p) })),
        { text: 'Fechar', role: 'cancel' },
      ],
    });
    await a.present();
  }

  /** Etiqueta de parceria num posto: abre a explicação no separador dos descontos. */
  protected openPartner(p: Partnership): void {
    this.tab.set('descontos');
    this.flash.set(p.id);
    setTimeout(() => document.getElementById('p-' + p.id)?.scrollIntoView({ block: 'center' }), 60);
    setTimeout(() => this.flash.set(null), 2400);
  }
}
