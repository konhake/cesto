import { Component, inject } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { UpdateService } from '../core/update.service';

/** Aviso no topo do conteúdo: "Nova versão disponível: X.Y.Z" (APK) ou "Recarregar para atualizar" (web). */
@Component({
  selector: 'app-update-banner',
  imports: [IonButton, IonIcon],
  template: `
    @if (up.banner(); as r) {
      <section class="upd glass-card fade-in" role="status" aria-live="polite">
        <ion-icon name="sparkles-outline" aria-hidden="true" />
        <div class="txt">
          <p class="title">Nova versão disponível: {{ r.version }}</p>
          @if (r.summary) {
            <p class="sum">{{ r.summary }}</p>
          }
          <div class="row">
            <ion-button size="small" (click)="up.update()">Atualizar</ion-button>
            <ion-button size="small" fill="clear" (click)="up.later()">Mais tarde</ion-button>
          </div>
        </div>
      </section>
    } @else if (up.swReady() && !up.swDismissed()) {
      <section class="upd glass-card fade-in" role="status" aria-live="polite">
        <ion-icon name="refresh-outline" aria-hidden="true" />
        <div class="txt">
          <p class="title">Há uma versão nova da app</p>
          <div class="row">
            <ion-button size="small" (click)="up.reloadWeb()">Recarregar para atualizar</ion-button>
            <ion-button size="small" fill="clear" (click)="up.swDismissed.set(true)">Mais tarde</ion-button>
          </div>
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .upd { display: flex; gap: 12px; margin: 10px 12px 4px; padding: 12px 14px; max-width: 760px; }
    @media (min-width: 800px) { .upd { margin: 12px auto 4px; } }
    .upd > ion-icon { font-size: 1.4rem; color: var(--ion-color-primary); flex: none; margin-top: 2px; }
    .txt { min-width: 0; flex: 1; }
    .title { margin: 0; font-weight: 700; }
    .sum { margin: 2px 0 0; font-size: 0.9rem; color: var(--cesto-muted); overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
    .row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .row ion-button { min-height: 44px; margin: 0; }
  `,
})
export class UpdateBannerComponent {
  protected readonly up = inject(UpdateService);
}
