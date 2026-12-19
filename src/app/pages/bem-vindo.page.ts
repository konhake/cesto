import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonIcon } from '@ionic/angular';
import { AuthService } from '../core/auth.service';

const STEPS = [
  { icon: 'list-outline', title: 'Faz a lista', text: 'Escreve o que precisas: “leite”, “pizza”, “batata 3 kg”. Pode ser qualquer marca ou um produto concreto.' },
  { icon: 'wallet-outline', title: 'Vê onde sai mais barato', text: 'O Cesto compara os folhetos do Aldi, Auchan, Continente, Lidl e Pingo Doce e diz-te se compensa ir a duas lojas.' },
  { icon: 'people-outline', title: 'Partilha com a família', text: 'Com uma conta, as listas ficam guardadas e quem vive contigo vê e marca os mesmos itens, em tempo real.' },
];

/** Primeiro uso: 3 ecrãs curtos. */
@Component({
  selector: 'app-bem-vindo',
  imports: [IonContent, IonButton, IonIcon],
  template: `
    <ion-content>
      <div class="screen">
        <div class="step fade-in" aria-live="polite">
          <ion-icon [name]="step().icon" aria-hidden="true" />
          <p class="count muted">{{ i() + 1 }} de {{ steps.length }}</p>
          <h1>{{ step().title }}</h1>
          <p>{{ step().text }}</p>
        </div>
        <div class="dots" aria-hidden="true">
          @for (s of steps; track $index) {
            <span [class.on]="$index === i()"></span>
          }
        </div>
        <div class="actions">
          @if (last()) {
            <ion-button expand="block" (click)="finish(auth.enabled && !auth.signedIn() ? '/criar-conta' : '/lista')">
              {{ auth.enabled && !auth.signedIn() ? 'Criar a minha conta' : 'Começar a minha lista' }}
            </ion-button>
            @if (auth.enabled && !auth.signedIn()) {
              <ion-button expand="block" fill="clear" (click)="finish('/entrar')">Já tenho conta</ion-button>
              <ion-button expand="block" fill="clear" (click)="finish('/ofertas')">Só ver as ofertas</ion-button>
            }
          } @else {
            <ion-button expand="block" (click)="i.set(i() + 1)">Seguinte</ion-button>
            <ion-button expand="block" fill="clear" (click)="i.set(steps.length - 1)">Saltar</ion-button>
          }
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    .screen { min-height: 100%; max-width: 460px; margin: 0 auto; padding: 48px 24px 24px; display: flex; flex-direction: column; }
    .step { flex: 1; display: flex; flex-direction: column; align-items: center; text-align: center; justify-content: center; }
    .step ion-icon { font-size: 4.5rem; color: var(--ion-color-primary); margin-bottom: 8px; }
    .step h1 { font-size: 1.6rem; margin: 4px 0 12px; }
    .step p { font-size: 1.05rem; line-height: 1.5; max-width: 34ch; margin: 0; }
    .count { font-size: 0.9rem; margin-bottom: 4px !important; }
    .dots { display: flex; justify-content: center; gap: 8px; margin: 24px 0; }
    .dots span { width: 8px; height: 8px; border-radius: 50%; background: var(--cesto-line); }
    .dots span.on { background: var(--ion-color-primary); }
    .actions { display: flex; flex-direction: column; gap: 4px; }
    .actions ion-button { min-height: 48px; }
  `,
})
export class BemVindoPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly steps = STEPS;
  protected readonly i = signal(0);
  protected readonly step = computed(() => STEPS[this.i()]!);
  protected readonly last = computed(() => this.i() === STEPS.length - 1);

  protected async finish(to: string): Promise<void> {
    localStorage.setItem('cesto.bem-vindo', '1');
    await this.router.navigateByUrl(to, { replaceUrl: true });
  }
}
