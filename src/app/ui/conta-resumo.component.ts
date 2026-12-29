import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertController, IonButton, IonIcon, IonItem, IonLabel, IonList, IonListHeader } from '@ionic/angular';
import { authMessage } from '../../../shared/auth-errors';
import { passwordProblem } from '../../../shared/security';
import { AuthService } from '../core/auth.service';
import { FamilyService } from '../core/family.service';
import { ListsService, readLocalLists } from '../core/lists.service';
import { ReauthService } from '../core/reauth.service';
import { ToastService } from '../core/toast.service';
import { VerifyEmailComponent } from './verify-email.component';

/** Topo da página Conta: quem está ligado, plano familiar, sair e apagar conta. */
@Component({
  selector: 'app-conta-resumo',
  imports: [RouterLink, IonList, IonListHeader, IonItem, IonLabel, IonButton, IonIcon, VerifyEmailComponent],
  template: `
    @if (part() === 'fim') {
      @if (auth.enabled && auth.signedIn()) {
        <div class="row pad">
          <ion-button fill="outline" (click)="signOut()">Terminar sessão</ion-button>
          <ion-button fill="clear" color="danger" (click)="deleteAccount()" [disabled]="busy()">Apagar conta</ion-button>
        </div>
      }
    } @else {
    <ion-list-header>Perfil</ion-list-header>
    @if (!auth.enabled) {
      <p class="note pad">As contas ainda não estão configuradas: as listas ficam só neste dispositivo.</p>
    } @else if (!auth.signedIn()) {
      <p class="muted pad">Entra para guardar as listas e partilhá-las com a família. As ofertas veem-se sem conta.</p>
      <div class="row pad">
        <ion-button routerLink="/entrar">Entrar</ion-button>
        <ion-button fill="outline" routerLink="/criar-conta">Criar conta</ion-button>
      </div>
    } @else {
      <ion-list class="glass-card glass-list">
        <ion-item>
          <ion-label class="ion-text-wrap">
            <div class="strong">{{ auth.displayName() }}</div>
            <div class="small muted">{{ auth.user()?.email }}</div>
            <div class="small" [class.ok]="auth.emailVerified()" [class.warn]="!auth.emailVerified()">
              {{ auth.isGoogle() ? 'Google · email confirmado' : auth.emailVerified() ? 'Email confirmado' : 'Email por confirmar' }}
            </div>
          </ion-label>
          <ion-button slot="end" fill="clear" (click)="rename()" aria-label="Alterar o nome"><ion-icon slot="icon-only" name="create-outline" /></ion-button>
        </ion-item>
        @if (!auth.isGoogle()) {
          <ion-item button detail="false" (click)="changePassword()" [disabled]="busy()">
            <ion-icon slot="start" name="key-outline" aria-hidden="true" />
            <ion-label>Mudar a palavra-passe</ion-label>
          </ion-item>
        }
        <ion-item button detail="true" routerLink="/conta/familia">
          <ion-icon slot="start" name="people-outline" aria-hidden="true" />
          <ion-label class="ion-text-wrap">
            <div>Plano familiar</div>
            <div class="small muted">
              @if (family.family(); as f) {
                {{ f.name }} · {{ f.memberCount }} {{ f.memberCount === 1 ? 'pessoa' : 'pessoas' }}
              } @else {
                Partilha as listas com quem vive contigo
              }
            </div>
          </ion-label>
        </ion-item>
        @if (localLists().length) {
          <ion-item button detail="false" (click)="importLocal()" [disabled]="busy()">
            <ion-icon slot="start" name="cloud-download-outline" aria-hidden="true" />
            <ion-label class="ion-text-wrap">
              <div>Importar listas deste dispositivo</div>
              <div class="small muted">{{ localLists().join(', ') }} · ficam também aqui</div>
            </ion-label>
          </ion-item>
        }
      </ion-list>
      <app-verificar-email />
    }
    }
  `,
  styles: `
    .pad { padding: 0 16px; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
    .ok { color: var(--cesto-good); }
    .warn { color: var(--ion-color-warning-shade); }
  `,
})
export class ContaResumoComponent {
  /** 'topo' = perfil e plano familiar; 'fim' = terminar sessão e apagar conta. */
  readonly part = input<'topo' | 'fim'>('topo');
  protected readonly auth = inject(AuthService);
  protected readonly family = inject(FamilyService);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly lists = inject(ListsService);
  private readonly reauth = inject(ReauthService);
  protected readonly busy = signal(false);
  /** Listas com itens guardadas neste dispositivo antes da conta. */
  protected readonly localLists = signal<string[]>((readLocalLists()?.lists ?? []).filter((l) => l.items.length > 0).map((l) => l.name));

  /** Pode repetir-se sem duplicar: cada lista local tem sempre o mesmo id na conta. */
  protected async importLocal(): Promise<void> {
    this.busy.set(true);
    try {
      const n = await this.lists.importLocalToAccount();
      const uid = this.auth.uid();
      if (uid) localStorage.setItem(`cesto.importado.${uid}`, 'feito');
      await this.say(`${n} ${n === 1 ? 'lista importada' : 'listas importadas'}.`);
    } catch {
      await this.say('Não foi possível importar. Tenta outra vez.', 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  private async say(message: string, color?: string): Promise<void> {
    if (color === 'danger') this.toast.error(message);
    else if (color === 'warning') this.toast.warn(message);
    else this.toast.info(message);
  }

  protected async rename(): Promise<void> {
    const a = await this.alert.create({
      header: 'O teu nome',
      message: 'É o nome que a família vê.',
      inputs: [{ name: 'name', value: this.auth.displayName(), attributes: { maxlength: 60 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (v: { name: string }) => {
            if (!v.name?.trim()) {
              void this.say('Escreve um nome.');
              return false;
            }
            this.auth.updateName(v.name).then(
              () => this.say('Nome guardado.'),
              (e) => this.say(authMessage(e), 'danger'),
            );
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/ofertas');
    await this.say('Sessão terminada.');
  }

  protected async deleteAccount(): Promise<void> {
    const inFamily = !!this.family.family();
    const a = await this.alert.create({
      header: 'Apagar a conta?',
      message: inFamily
        ? 'Sais do plano familiar (as listas partilhadas ficam com a família) e as tuas listas pessoais são apagadas. Não dá para desfazer.'
        : 'As tuas listas são apagadas. Não dá para desfazer.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Apagar conta', role: 'destructive', handler: () => void this.reallyDelete() },
      ],
    });
    await a.present();
  }

  /**
   * Apagar a conta, por esta ordem (cada passo pode repetir-se se algo falhar a meio):
   * 1. confirmar quem é (o Firebase exige um login recente para apagar a conta);
   * 2. apagar os convites que criei (enquanto ainda sou dono);
   * 3. sair do plano: passa ao membro mais antigo ou, sozinho, o plano acaba;
   * 4. apagar as listas pessoais; 5. apagar o perfil e a conta.
   */
  private async reallyDelete(): Promise<void> {
    const uid = this.auth.uid();
    if (!uid) return;
    if (!(await this.reauth.confirm('apagar a conta'))) return;
    this.busy.set(true);
    try {
      const store = this.family.store();
      for (const inv of await store.listMyInvites(uid).catch(() => [])) await store.deleteInvite(inv.code).catch(() => undefined);
      if (this.family.family() || this.auth.profile()?.familyId) await this.family.leave({ takeMine: false, takeShared: false });
      for (const l of await store.getLists(uid)) await store.deleteList(uid, l.id);
      await this.auth.deleteProfileAndUser();
      await this.router.navigateByUrl('/ofertas');
      await this.say('Conta apagada.');
    } catch (e) {
      await this.say(`Não foi possível acabar de apagar. ${authMessage(e)} Podes repetir: o que já foi apagado não volta a ser pedido.`, 'danger');
    } finally {
      this.busy.set(false);
    }
  }

  protected async changePassword(): Promise<void> {
    if (!(await this.reauth.confirm('mudar a palavra-passe'))) return;
    for (;;) {
      const a = await this.alert.create({
        header: 'Palavra-passe nova',
        message: 'Pelo menos 10 caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.',
        inputs: [{ name: 'pw', type: 'password', placeholder: 'Palavra-passe nova', attributes: { autocomplete: 'new-password' } }],
        buttons: [
          { text: 'Cancelar', role: 'cancel' },
          { text: 'Guardar', role: 'confirm' },
        ],
      });
      await a.present();
      const r = await a.onDidDismiss<{ values: { pw: string } }>();
      if (r.role !== 'confirm') return;
      const pw = r.data?.values?.pw ?? '';
      const problem = passwordProblem(pw, { email: this.auth.user()?.email ?? '', name: this.auth.displayName() });
      if (problem) {
        await this.say(problem, 'warning');
        continue;
      }
      try {
        await this.auth.changePassword(pw);
        await this.say('Palavra-passe mudada.');
      } catch (e) {
        await this.say(authMessage(e), 'danger');
      }
      return;
    }
  }
}
