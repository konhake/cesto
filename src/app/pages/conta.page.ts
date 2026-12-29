import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToggle,
  IonToolbar,
} from '@ionic/angular';
import type { StoreIndexEntry } from '../../../shared/offer';
import { isNativeApp } from '../core/data-source';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';
import { ddmm, ddmmHora } from '../core/format';
import { SettingsService, type Theme } from '../core/settings.service';
import { ContaResumoComponent } from '../ui/conta-resumo.component';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'app-conta',
  imports: [
    FormsModule, ContaResumoComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonListHeader, IonItem, IonLabel, IonToggle,
    IonInput, IonSegment, IonSegmentButton, IonButton, IonIcon, IonSpinner,
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>Conta</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        <app-conta-resumo />

        <ion-list-header>Supermercados que uso</ion-list-header>
        <p class="muted small pad">Desliga as lojas onde não vais. Os cartões contam os preços "com cartão".</p>
        @if (data.error()) {
          <p class="note warn"><ion-icon name="cloud-offline-outline" />{{ data.error() }}</p>
        } @else if (native && data.source() === 'incluido') {
          <p class="note">A mostrar os dados que vieram com a app. Liga-te à internet e toca em Recarregar para os atualizar.</p>
        }
        <ion-list class="glass-card glass-list">
          @for (s of available(); track s.id) {
            <ion-item>
              <ion-toggle [ngModel]="!settings.disabled().has(s.id)" (ngModelChange)="settings.setStoreEnabled(s.id, $event)">
                <div class="strong">{{ s.name }}</div>
                <div class="small muted wrap-text">
                  Dados de {{ when(s.updatedAt) }}
                  @if (s.validTo) {
                    · folheto até {{ ddmm(s.validTo) }}
                  }
                  @if (s.status !== 'ok' || data.failedStores().includes(s.id)) {
                    · <span class="warn-text">{{ statusLabel(s) }}</span>
                  }
                </div>
              </ion-toggle>
            </ion-item>
            @if (s.cardName && !settings.disabled().has(s.id)) {
              <ion-item class="sub">
                <ion-toggle [ngModel]="settings.hasCard(s.id)" (ngModelChange)="settings.setCard(s.id, $event)">
                  <div class="small">Tenho {{ s.cardName }}</div>
                </ion-toggle>
              </ion-item>
            }
            @if (s.lastError) {
              <p class="err muted tiny">A última atualização falhou ({{ when(s.lastAttemptAt) }}). Mostramos os dados anteriores.</p>
            }
          }
          @for (s of unavailable(); track s.id) {
            <ion-item>
              <ion-label class="ion-text-wrap">
                <div class="strong">{{ s.name }}</div>
                <div class="small muted">{{ s.note ?? 'Ainda sem dados.' }}</div>
              </ion-label>
              <span slot="end" class="small muted">Indisponível</span>
            </ion-item>
          }
        </ion-list>
        <div class="reload">
          <ion-button fill="outline" (click)="data.load(true)" [disabled]="data.state() === 'loading'">
            @if (data.state() === 'loading') {
              <ion-spinner slot="start" name="crescent" />
            } @else {
              <ion-icon slot="start" name="refresh-outline" />
            }
            Recarregar dados
          </ion-button>
        </div>

        <ion-list-header>Preferências</ion-list-header>
        <ion-list class="glass-card glass-list">
          <ion-item>
            <ion-icon slot="start" name="calendar-outline" aria-hidden="true" />
            <ion-label class="ion-text-wrap">
              <div>Semana</div>
              <div class="small muted">Que folhetos usar nas ofertas e no cesto.</div>
            </ion-label>
          </ion-item>
          <ion-segment class="seg" [value]="settings.week()" (ionChange)="settings.update({ week: $any($event.detail.value) })">
            <ion-segment-button value="esta"><ion-label>Esta semana</ion-label></ion-segment-button>
            <ion-segment-button value="proxima"><ion-label>Próxima</ion-label></ion-segment-button>
          </ion-segment>
          <ion-item>
            <ion-icon slot="start" name="storefront-outline" aria-hidden="true" />
            <ion-input label="Custo de ir a mais uma loja (€)" labelPlacement="stacked" type="text" inputmode="decimal"
              helperText="Tempo e deslocação. Conta ao repartir o cesto."
              [ngModel]="settings.settings().extraStoreCost" (ngModelChange)="setCost($event)" />
          </ion-item>
          @if (costError(); as e) {
            <p class="field-error" role="alert">{{ e }}</p>
          }
          <ion-item>
            <ion-icon slot="start" name="ticket-outline" aria-hidden="true" />
            <ion-toggle [ngModel]="settings.settings().countVouchers" (ngModelChange)="settings.update({ countVouchers: $event })">
              <div>Contar vales como desconto</div>
              <div class="small muted wrap-text">Descontos em vale só se recebem depois.</div>
            </ion-toggle>
          </ion-item>
          <ion-item>
            <ion-icon slot="start" name="contrast-outline" aria-hidden="true" />
            <ion-label class="ion-text-wrap">
              <div>Tema</div>
              <div class="small muted">Claro, escuro ou como o telemóvel.</div>
            </ion-label>
          </ion-item>
          <ion-segment class="seg" [value]="settings.settings().theme" (ionChange)="setTheme($any($event.detail.value))">
            <ion-segment-button value="sistema"><ion-label>Sistema</ion-label></ion-segment-button>
            <ion-segment-button value="claro"><ion-label>Claro</ion-label></ion-segment-button>
            <ion-segment-button value="escuro"><ion-label>Escuro</ion-label></ion-segment-button>
          </ion-segment>
          <details class="more">
            <summary>Mais opções…</summary>
            <ion-item>
              <ion-input label="Embalagem máxima nos artigos gerais (× a normal)" labelPlacement="stacked" type="text" inputmode="decimal"
                [ngModel]="settings.settings().sizeFactor" (ngModelChange)="setFactor($event)" helperText="Evita escolher, por exemplo, um saco de 10 kg quando o normal é 1 kg." />
            </ion-item>
            @if (factorError(); as e) {
              <p class="field-error" role="alert">{{ e }}</p>
            }
          </details>
        </ion-list>

        <ion-list-header>Ajuda</ion-list-header>
        <ion-list class="glass-card glass-list">
          <ion-item button detail="true" (click)="help()">
            <ion-icon slot="start" name="help-circle-outline" aria-hidden="true" />
            <ion-label class="ion-text-wrap">
              <div>Como funciona</div>
              <div class="small muted">Volta a ver a apresentação de 3 passos.</div>
            </ion-label>
          </ion-item>
        </ion-list>
        <ion-list-header>Privacidade</ion-list-header>
        <div class="glass-card privacy">
          <p><strong>Na tua conta</strong> (Firebase, na Google): o nome, o email, as listas e o plano familiar. A família vê o teu nome, não o teu email.</p>
          <p><strong>Só neste telemóvel</strong>: a localização de "Perto de mim" (usada aqui e esquecida ao fechar), as preferências e as listas sem conta.</p>
          <p>Nada é vendido nem partilhado. Ao terminar sessão, a cópia das listas da conta sai deste dispositivo.</p>
        </div>
        <p class="muted tiny pad">
          Os dados vêm dos folhetos e lojas online públicos, atualizados algumas vezes por semana.
          Os preços podem variar em cada loja. Uso pessoal.
          @if (data.index(); as idx) {
            Índice de {{ when(idx.generatedAt) }}.
          }
        </p>

        @if (auth.enabled) {
          <ion-list-header>Diagnóstico</ion-list-header>
          @if (auth.lastError(); as le) {
            <div class="diag">
              <p class="small">Último erro ao entrar ({{ le.method === 'google' ? 'Google' : 'email' }}, {{ when(le.at) }}):</p>
              <pre>{{ le.report }}</pre>
              <div class="row">
                <ion-button size="small" fill="outline" (click)="copy(le.report)"><ion-icon slot="start" name="copy-outline" />Copiar</ion-button>
                <ion-button size="small" fill="clear" (click)="auth.clearLastError()">Limpar</ion-button>
              </div>
            </div>
          } @else {
            <p class="muted small pad">Sem erros ao entrar registados neste dispositivo.</p>
          }
        }

        <app-conta-resumo part="fim" />
      </div>
    </ion-content>
  `,
  styles: `
    .pad { padding: 0 16px; margin: 0 0 6px; }
    .wrap-text { white-space: normal; }
    .err { padding: 0 16px 8px; margin: 0; }
    .reload { padding: 12px 16px; }
    .seg { margin: 0 16px 12px; width: auto; }
    .sub { --padding-start: 32px; }
    .warn-text { color: var(--ion-color-warning-shade); }
    .more { margin: 4px 0 8px; }
    .more summary { min-height: 44px; display: flex; align-items: center; padding: 0 16px; cursor: pointer; color: var(--ion-color-medium-shade); }
    .privacy { margin: 0 16px 12px; padding: 12px 14px; font-size: 0.9rem; line-height: 1.45; }
    .privacy p { margin: 0 0 6px; }
    .privacy p:last-child { margin: 0; }
    .diag { padding: 0 16px; }
    .diag p { margin: 0 0 6px; }
    .diag pre { white-space: pre-wrap; word-break: break-word; user-select: text; font-size: 0.8rem; margin: 0; padding: 8px; border-radius: 8px; background: var(--cesto-soft); }
    .diag .row { display: flex; gap: 8px; margin: 6px 0 8px; }
  `,
})
export class ContaPage {
  protected readonly native = isNativeApp();
  protected readonly data = inject(DataService);
  protected readonly settings = inject(SettingsService);
  protected readonly ddmm = ddmm;
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  /** Mostra outra vez a apresentação. */
  protected help(): void {
    void this.router.navigateByUrl('/bem-vindo');
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('Detalhes copiados.');
    } catch {
      this.toast.warn('Não deu para copiar. Seleciona o texto à mão.');
    }
  }

  protected readonly available = computed(() => this.data.allStores().filter((s) => s.file));
  protected readonly unavailable = computed(() => this.data.allStores().filter((s) => !s.file));
  protected readonly withCards = computed(() => this.available().filter((s) => s.cardName));

  protected when(iso: string | null): string {
    return iso ? ddmmHora(iso) : 'nunca';
  }

  protected statusLabel(s: StoreIndexEntry): string {
    if (this.data.failedStores().includes(s.id)) return 'Erro';
    return s.status === 'ok' ? 'OK' : s.status === 'desatualizada' ? 'Desatualizada' : 'Indisponível';
  }

  protected readonly costError = signal<string | null>(null);
  protected readonly factorError = signal<string | null>(null);

  /** Grava ao escrever; se o número não servir, diz porquê em vez de ignorar. */
  protected setCost(v: unknown): void {
    const n = Number(String(v ?? '').trim().replace(',', '.'));
    if (String(v ?? '').trim() === '' || !isFinite(n) || n < 0) {
      this.costError.set('Usa um número igual ou maior que 0 (ex.: 2,5).');
      return;
    }
    this.costError.set(null);
    this.settings.update({ extraStoreCost: Math.round(n * 100) / 100 });
  }

  protected setFactor(v: unknown): void {
    const n = Number(String(v ?? '').trim().replace(',', '.'));
    if (String(v ?? '').trim() === '' || !isFinite(n) || n < 1.5) {
      this.factorError.set('Usa um número a partir de 1,5.');
      return;
    }
    this.factorError.set(null);
    this.settings.update({ sizeFactor: n });
  }

  protected setTheme(t: Theme): void {
    this.settings.update({ theme: t });
  }
}
