import { MiniCestoComponent } from '../ui/mini-cesto.component';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { authMessage } from '../../../shared/auth-errors';
import { FamilyError, type InviteDoc } from '../../../shared/family-ops';
import { AuthService } from '../core/auth.service';
import { FamilyService } from '../core/family.service';
import { ListsService } from '../core/lists.service';
import { ToastService } from '../core/toast.service';
import { VerifyEmailComponent } from '../ui/verify-email.component';

/** /convite/:code — "Juntar-te ao plano de …?" */
@Component({
  selector: 'app-convite',
  imports: [MiniCestoComponent, IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, VerifyEmailComponent],
  template: `
    <ion-header>
      <ion-toolbar><ion-title>Convite</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap narrow">
        @if (state() === 'loading') {
          <div class="empty"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><p role="status">A confirmar o código…</p></div>
        } @else if (state() === 'error') {
          <div class="empty">
            <ion-icon name="alert-circle-outline" />
            <h2>Não deu</h2>
            <p>{{ error() }}</p>
            <ion-button (click)="router.navigateByUrl('/conta/familia')">Voltar</ion-button>
          </div>
        } @else if (invite(); as inv) {
          <div class="empty">
            <ion-icon name="people-outline" />
            <h2>Juntar-te ao plano de {{ inv.ownerName || 'família' }}?</h2>
            <p>“{{ inv.familyName }}”. Passas a ver e editar as listas da família, em tempo real. Podes sair quando quiseres.</p>
          </div>
          <app-verificar-email reason="Para entrar no plano, falta confirmar o email." />
          <div class="stack">
            <ion-button expand="block" (click)="join()" [disabled]="busy() || !auth.emailVerified()">
              @if (busy()) {
                <app-mini-cesto slot="start" />
              }
              Juntar-me
            </ion-button>
            <ion-button expand="block" fill="clear" (click)="router.navigateByUrl('/cesto')" [disabled]="busy()">Agora não</ion-button>
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .narrow { max-width: 460px; margin: 0 auto; padding: 0 16px; }
    .stack { display: flex; flex-direction: column; gap: 8px; }
  `,
})
export class ConvitePage implements OnInit {
  protected readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly auth = inject(AuthService);
  private readonly family = inject(FamilyService);
  private readonly lists = inject(ListsService);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastService);

  protected readonly invite = signal<InviteDoc | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly state = computed(() => (this.error() ? 'error' : this.invite() ? 'ready' : 'loading'));

  async ngOnInit(): Promise<void> {
    await this.auth.whenReady();
    // espera o perfil (para saber se já está noutro plano)
    for (let i = 0; i < 30 && !this.auth.profile(); i++) await new Promise((r) => setTimeout(r, 100));
    try {
      this.invite.set(await this.family.preview(this.route.snapshot.paramMap.get('code') ?? ''));
    } catch (e) {
      this.error.set(e instanceof FamilyError ? e.message : authMessage(e));
    }
  }

  protected async join(): Promise<void> {
    const inv = this.invite();
    if (!inv) return;
    const mine = this.lists.lists().filter((l) => !l.shared && l.spaceId === this.auth.uid());
    const ids = mine.length ? await this.askShare(mine.map((l) => ({ id: l.id, name: l.name }))) : [];
    if (ids === null) return;
    this.busy.set(true);
    try {
      await this.family.join(inv, ids);
      this.toast.success(`Entraste no plano “${inv.familyName}”.`);
      await this.router.navigateByUrl('/cesto', { replaceUrl: true });
    } catch (e) {
      this.error.set(e instanceof FamilyError ? e.message : authMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  /** Lista de ids a partilhar, [] para nenhuma, null se cancelou. */
  private async askShare(mine: { id: string; name: string }[]): Promise<string[] | null> {
    return new Promise((resolve) => {
      void this.alert
        .create({
          header: 'Partilhar as tuas listas?',
          message: 'As que escolheres passam a ser da família. As outras continuam só tuas.',
          inputs: mine.map((l) => ({ type: 'checkbox' as const, label: l.name, value: l.id, checked: true })),
          buttons: [
            { text: 'Ficam só minhas', handler: () => resolve([]) },
            { text: 'Partilhar', handler: (v: string[]) => resolve(v ?? []) },
          ],
          backdropDismiss: false,
        })
        .then((a) => a.present());
    });
  }
}
