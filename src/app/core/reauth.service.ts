import { Injectable, inject } from '@angular/core';
import { AlertController } from '@ionic/angular';
import { authMessage, describeAuthError } from '../../../shared/auth-errors';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';

/**
 * Pede para confirmar quem é antes de operações sensíveis (apagar conta, mudar a palavra-passe,
 * dono a desfazer o plano). Email: pede a palavra-passe. Google: abre o Google outra vez.
 * Devolve true se confirmou.
 */
@Injectable({ providedIn: 'root' })
export class ReauthService {
  private readonly auth = inject(AuthService);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastService);

  async confirm(what: string): Promise<boolean> {
    if (!this.auth.user()) return false;
    return this.auth.isGoogle() ? this.withGoogle(what) : this.withPassword(what);
  }

  private async withPassword(what: string): Promise<boolean> {
    for (;;) {
      const a = await this.alert.create({
        header: 'Confirma que és tu',
        message: `Para ${what}, escreve a tua palavra-passe.`,
        inputs: [{ name: 'pw', type: 'password', placeholder: 'Palavra-passe', attributes: { autocomplete: 'current-password' } }],
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          { text: 'Confirmar', role: 'confirm' },
        ],
      });
      await a.present();
      const r = await a.onDidDismiss<{ values: { pw: string } }>();
      if (r.role !== 'confirm') return false;
      const pw = r.data?.values?.pw ?? '';
      if (!pw) continue;
      try {
        await this.auth.reauthWithPassword(pw);
        return true;
      } catch (e) {
        this.toast.error(authMessage(e));
        const code = describeAuthError(e).code;
        if (code === 'auth/too-many-requests' || code === 'auth/network-request-failed') return false;
      }
    }
  }

  private async withGoogle(what: string): Promise<boolean> {
    const a = await this.alert.create({
      header: 'Confirma que és tu',
      message: `Para ${what}, entra outra vez com o Google.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Continuar com Google', role: 'confirm' },
      ],
    });
    await a.present();
    if ((await a.onDidDismiss()).role !== 'confirm') return false;
    try {
      await this.auth.reauthWithGoogle();
      return true;
    } catch (e) {
      const m = describeAuthError(e, { method: 'google' }).message;
      if (m) this.toast.error(m);
      return false;
    }
  }
}
