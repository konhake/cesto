import { MiniCestoComponent } from './mini-cesto.component';
import { Component, inject, input, signal } from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular';
import { authMessage } from '../../../shared/auth-errors';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';

/** Aviso "Confirma o teu email" com "Já confirmei" e "Enviar outra vez". Só aparece se faltar confirmar. */
@Component({
  selector: 'app-verificar-email',
  imports: [MiniCestoComponent, IonButton, IonIcon],
  template: `
    @if (auth.signedIn() && !auth.emailVerified()) {
      <div class="verify glass-card" role="status">
        <ion-icon name="mail-outline" aria-hidden="true" />
        <div class="txt">
          <p class="strong">Confirma o teu email</p>
          <p class="small">{{ reason() }} Enviámos um link para {{ auth.user()?.email }}. Vê também o spam.</p>
          <div class="row">
            <ion-button size="small" (click)="check()" [disabled]="busy()">
              @if (busy()) {
                <app-mini-cesto slot="start" />
              }
              Já confirmei
            </ion-button>
            <ion-button size="small" fill="clear" (click)="resend()" [disabled]="busy() || sent()">{{ sent() ? 'Enviado' : 'Enviar outra vez' }}</ion-button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .verify { display: flex; gap: 12px; margin: 8px 16px 12px; padding: 14px; }
    .verify > ion-icon { font-size: 1.5rem; color: var(--ion-color-warning-shade); flex: none; margin-top: 2px; }
    .txt p { margin: 0 0 4px; line-height: 1.4; }
    .row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
    .row ion-button { min-height: 44px; }
  `,
})
export class VerifyEmailComponent {
  readonly reason = input('Para criar ou entrar num plano familiar, falta confirmar o email.');
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);

  protected async check(): Promise<void> {
    this.busy.set(true);
    try {
      const ok = await this.auth.refreshVerification();
      if (ok) this.toast.success('Email confirmado.');
      else this.toast.info('Ainda não está confirmado. Abre o link do email e volta aqui.');
    } catch (e) {
      this.toast.error(authMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend(): Promise<void> {
    this.busy.set(true);
    try {
      await this.auth.sendVerification();
      this.sent.set(true);
      this.toast.success('Enviámos outra vez o link.');
    } catch (e) {
      this.toast.error(authMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
