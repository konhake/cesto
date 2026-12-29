import { Component, computed, inject } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { UpdateService } from '../core/update.service';

/**
 * Folha em baixo durante a atualização: autorização, "A descarregar… 42%" com Cancelar,
 * instalador aberto, ou o erro com "Tentar outra vez" e "Abrir página de descarga". Nunca fica presa:
 * há sempre um botão para sair.
 */
@Component({
  selector: 'app-update-sheet',
  imports: [IonButton, IonIcon],
  template: `
    @if (f().phase !== 'idle') {
      <div class="backdrop" (click)="up.closeFlow()" aria-hidden="true"></div>
      <section class="sheet glass-card" role="dialog" aria-modal="true" aria-labelledby="upd-title">
        @switch (f().phase) {
          @case ('permission') {
            <h2 id="upd-title">Autorizar a instalação</h2>
            <p>Para instalar a versão nova, o Android pede uma autorização única: liga <strong>“Permitir desta fonte”</strong> para o Cesto e volta aqui.</p>
            @if (f().message) {
              <p class="warn" role="alert">{{ f().message }}</p>
            }
            <div class="row">
              <ion-button (click)="up.grant()">Abrir definições</ion-button>
              <ion-button fill="clear" (click)="up.closeFlow()">Agora não</ion-button>
            </div>
          }
          @case ('downloading') {
            <h2 id="upd-title">A descarregar… {{ f().percent >= 0 ? f().percent + '%' : '' }}</h2>
            <div class="bar" role="progressbar" aria-label="Progresso da descarga" [attr.aria-valuenow]="f().percent" aria-valuemin="0" aria-valuemax="100">
              <span [style.transform]="'scaleX(' + scale() + ')'"></span>
            </div>
            <p class="muted small">Depois de descarregar, o ficheiro é verificado e o Android pede para confirmares a instalação. Os teus dados ficam.</p>
            <div class="row">
              <ion-button fill="outline" (click)="up.cancel()">Cancelar</ion-button>
            </div>
          }
          @case ('opening') {
            <h2 id="upd-title">A abrir o instalador…</h2>
            <p class="muted small">Ficheiro verificado.</p>
          }
          @case ('done') {
            <h2 id="upd-title"><ion-icon name="checkmark-circle-outline" class="pop" aria-hidden="true" /> Confirma no Android</h2>
            <p>O instalador do Android abriu: toca em <strong>Atualizar</strong>. O Android pede sempre confirmação; não há instalação sem a tua autorização. As listas e a conta ficam.</p>
            <div class="row">
              <ion-button fill="clear" (click)="up.closeFlow()">Fechar</ion-button>
            </div>
          }
          @case ('error') {
            <h2 id="upd-title">Não deu para atualizar</h2>
            <p role="alert">{{ f().message }}</p>
            <div class="row">
              @if (up.native) {
                <ion-button (click)="up.update()">Tentar outra vez</ion-button>
              }
              <ion-button fill="outline" (click)="up.openPage()">Abrir página de descarga</ion-button>
              <ion-button fill="clear" (click)="up.closeFlow()">Fechar</ion-button>
            </div>
          }
        }
      </section>
    }
  `,
  styles: `
    .backdrop { position: fixed; inset: 0; z-index: 99990; background: rgba(0, 0, 0, 0.32); animation: cesto-fade var(--dur-base) var(--ease-out) both; }
    .sheet {
      position: fixed; z-index: 99991; left: 0; right: 0; bottom: 0; margin: 0 auto; max-width: 560px;
      padding: 18px 18px calc(18px + env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0;
      /* folha modal: fundo quase opaco (o vidro das listas deixaria ver o conteúdo por baixo) */
      background: var(--glass-sticky-bg);
      animation: upd-in var(--dur-slow) var(--ease-spring) both;
    }
    @keyframes upd-in { from { transform: translateY(24px); opacity: 0; } to { transform: none; opacity: 1; } }
    h2 { margin: 0 0 8px; font-size: 1.15rem; display: flex; align-items: center; gap: 8px; }
    h2 ion-icon { color: var(--cesto-good); font-size: 1.4rem; }
    p { margin: 0 0 10px; line-height: 1.45; }
    .warn { color: var(--ion-color-warning-shade); }
    .row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .row ion-button { min-height: 44px; margin: 0; }
    .bar { height: 8px; border-radius: 99px; background: var(--cesto-soft); overflow: hidden; margin: 4px 0 12px; }
    .bar span { display: block; height: 100%; background: var(--ion-color-primary); transform-origin: left center; transition: transform var(--dur-base) var(--ease-out); }
    @media (prefers-reduced-motion: reduce) {
      .sheet { animation: cesto-fade var(--dur-base) var(--ease-out) both; }
      .bar span { transition: none; }
    }
  `,
})
export class UpdateSheetComponent {
  protected readonly up = inject(UpdateService);
  protected readonly f = this.up.flow;
  protected readonly scale = computed(() => Math.max(0.02, (this.f().percent < 0 ? 0 : this.f().percent) / 100));
}
