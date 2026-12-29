import { MiniCestoComponent } from '../ui/mini-cesto.component';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { authMessage } from '../../../shared/auth-errors';
import { FamilyError, type InviteDoc } from '../../../shared/family-ops';
import { expiresLabel, inviteLink, normalizeInviteCode } from '../../../shared/invite';
import { AuthService } from '../core/auth.service';
import { FamilyService } from '../core/family.service';
import { ListsService } from '../core/lists.service';
import { ReauthService } from '../core/reauth.service';
import { ToastService } from '../core/toast.service';
import { VerifyEmailComponent } from '../ui/verify-email.component';

@Component({
  selector: 'app-familia',
  imports: [MiniCestoComponent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton, IonButton, IonContent, IonList, IonListHeader, IonItem, IonLabel, IonIcon, VerifyEmailComponent],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button defaultHref="/conta" text="" /></ion-buttons>
        <ion-title>Plano familiar</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="help()" aria-label="Ajuda"><ion-icon slot="icon-only" name="help-circle-outline" /></ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        @if (family.family(); as f) {
          <div class="hero">
            <ion-icon name="people-outline" aria-hidden="true" />
            <div>
              <h2>{{ f.name }}</h2>
              <p class="muted">Todas as listas deste plano são partilhadas e atualizam em tempo real.</p>
            </div>
          </div>

          <ion-list-header>Quem está no plano ({{ f.memberCount }} de {{ f.maxMembers }})</ion-list-header>
          <ion-list class="glass-card glass-list">
            @for (m of family.members(); track m.uid) {
              <ion-item>
                <span class="avatar" slot="start" aria-hidden="true">{{ family.initials(m.uid) }}</span>
                <ion-label>
                  {{ m.displayName || 'Sem nome' }}{{ m.uid === auth.uid() ? ' (tu)' : '' }}
                  @if (m.uid === f.ownerUid) {
                    <span class="pill">criou o plano</span>
                  }
                </ion-label>
                @if (family.isOwner() && m.uid !== auth.uid()) {
                  <ion-button slot="end" fill="clear" color="danger" (click)="remove(m.uid, m.displayName)">Remover</ion-button>
                }
              </ion-item>
            }
          </ion-list>

          @if (family.isOwner()) {
            <ion-list-header>Convidar</ion-list-header>
            @if (shown(); as inv) {
              <div class="code-card" role="group" aria-label="Código de convite">
                <div class="code">{{ inv.code }}</div>
                <p class="muted small">{{ expires(inv) }} · dá para várias pessoas</p>
                <div class="row">
                  <ion-button (click)="copy(inv)"><ion-icon slot="start" name="copy-outline" />Copiar</ion-button>
                  <ion-button fill="outline" (click)="share(inv)"><ion-icon slot="start" name="share-outline" />Partilhar</ion-button>
                </div>
                <p class="muted small">Quem recebe: Conta → Plano familiar → “Tenho um código”.</p>
              </div>
            }
            <div class="pad">
              <ion-button expand="block" [fill]="shown() ? 'outline' : 'solid'" (click)="invite()" [disabled]="busy() || f.memberCount >= f.maxMembers">
                <ion-icon slot="start" name="person-add-outline" />{{ shown() ? 'Gerar outro código' : 'Convidar alguém' }}
              </ion-button>
              @if (f.memberCount >= f.maxMembers) {
                <p class="muted small">O plano já tem o máximo de {{ f.maxMembers }} pessoas.</p>
              }
            </div>
            @if (family.invites().length) {
              <ion-list class="glass-card glass-list">
                @for (i of family.invites(); track i.code) {
                  <ion-item>
                    <ion-label><span class="mono">{{ i.code }}</span> <span class="muted small">· {{ expires(i) }}</span></ion-label>
                    <ion-button slot="end" fill="clear" (click)="revoke(i.code)">Cancelar</ion-button>
                  </ion-item>
                }
              </ion-list>
            }
          } @else {
            <p class="muted pad">Só quem criou o plano pode convidar ou remover pessoas.</p>
          }

          @if (personalLists().length) {
            <ion-list-header>As tuas listas privadas</ion-list-header>
            <p class="muted small pad">Só tu as vês: {{ personalNames() }}.</p>
            <div class="pad"><ion-button fill="outline" (click)="shareMine()">Partilhar com a família</ion-button></div>
          }

          <ion-list-header>Sair do plano</ion-list-header>
          <p class="muted small pad">Cada pessoa volta a ficar só com as suas listas. As listas que outros criaram ficam com a família.</p>
          <div class="pad">
            <ion-button color="danger" fill="outline" expand="block" (click)="leave()" [disabled]="busy()">
              @if (busy()) {
                <app-mini-cesto slot="start" />
              }
              Romper ligação
            </ion-button>
          </div>
          @if (leaveError(); as e) {
            <div class="note warn pad" role="alert">
              {{ e }}
              <ion-button size="small" (click)="leave(lastLeave())">Repetir</ion-button>
            </div>
          }
        } @else {
          <div class="empty">
            <ion-icon name="people-outline" />
            <h2>Partilha as listas com a família</h2>
            <p>Num plano familiar, todos veem e editam as mesmas listas, em tempo real. Podes sair quando quiseres.</p>
          </div>
          <app-verificar-email />
          <div class="pad stack">
            <ion-button expand="block" (click)="create()" [disabled]="busy() || !auth.emailVerified()"><ion-icon slot="start" name="add-outline" />Criar plano familiar</ion-button>
            <ion-button expand="block" fill="outline" (click)="haveCode()" [disabled]="busy() || !auth.emailVerified()"><ion-icon slot="start" name="key-outline" />Tenho um código</ion-button>
          </div>
        }
      </div>
    </ion-content>
  `,
  styles: `
    .pad { padding: 0 16px; }
    .stack { display: flex; flex-direction: column; gap: 10px; }
    .hero { display: flex; gap: 14px; align-items: center; padding: 16px; }
    .hero ion-icon { font-size: 2.4rem; color: var(--ion-color-primary); flex: none; }
    .hero h2 { margin: 0 0 4px; }
    .hero p { margin: 0; }
    .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--cesto-soft); color: var(--cesto-good); font-weight: 700; font-size: 0.85rem; }
    .code-card { margin: 0 16px 12px; padding: 16px; border: 1px solid var(--cesto-line); border-radius: 14px; text-align: center; }
    .code { font-size: 2rem; letter-spacing: 0.3em; font-weight: 700; font-family: ui-monospace, monospace; }
    .row { display: flex; justify-content: center; gap: 8px; flex-wrap: wrap; }
    .mono { font-family: ui-monospace, monospace; letter-spacing: 0.15em; font-weight: 600; }
  `,
})
export class FamiliaPage {
  protected readonly auth = inject(AuthService);
  protected readonly family = inject(FamilyService);
  private readonly lists = inject(ListsService);
  private readonly alert = inject(AlertController);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly reauth = inject(ReauthService);

  protected readonly busy = signal(false);
  protected readonly justCreated = signal<InviteDoc | null>(null);
  protected readonly leaveError = signal<string | null>(null);
  protected readonly lastLeave = signal({ takeMine: true, takeShared: false });

  protected readonly shown = computed(() => this.justCreated() ?? this.family.invites()[0] ?? null);
  protected readonly personalLists = computed(() => this.lists.lists().filter((l) => !l.shared && l.spaceId === this.auth.uid()));
  protected readonly personalNames = computed(() => this.personalLists().map((l) => l.name).join(', '));

  private async say(message: string, color?: string): Promise<void> {
    if (color === 'danger') this.toast.error(message);
    else if (color === 'warning') this.toast.warn(message);
    else this.toast.info(message);
  }

  protected expires(i: InviteDoc): string {
    return expiresLabel(i.expiresAt);
  }

  protected async help(): Promise<void> {
    const a = await this.alert.create({
      header: 'Plano familiar',
      message:
        'Quem está no plano vê e edita as mesmas listas, em tempo real. Para convidar, partilha um código (vale 24 horas). ' +
        'Para sair, usa “Romper ligação”: levas uma cópia das listas que criaste.',
      buttons: ['Percebi'],
    });
    await a.present();
  }

  protected async create(): Promise<void> {
    const a = await this.alert.create({
      header: 'Criar plano familiar',
      message: 'Dá um nome ao plano (por exemplo, o da casa).',
      inputs: [{ name: 'name', value: `Casa de ${this.auth.displayName()}`.slice(0, 60), attributes: { maxlength: 60 } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Criar',
          handler: (v: { name: string }) => {
            if (!v.name?.trim()) {
              void this.say('Escreve um nome para o plano.');
              return false;
            }
            void this.run(async () => {
              const f = await this.family.create(v.name);
              await this.offerShare(true, f.id);
            });
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  /** Pergunta uma vez se as listas pessoais passam para a família. */
  private async offerShare(afterCreate: boolean, familyId?: string): Promise<void> {
    const mine = this.personalLists();
    if (mine.length === 0) {
      if (afterCreate) await this.say('Plano criado. Agora convida alguém.');
      return;
    }
    const a = await this.alert.create({
      header: 'Partilhar as tuas listas?',
      message: 'As que escolheres passam a ser da família. As outras continuam só tuas.',
      inputs: mine.map((l) => ({ type: 'checkbox' as const, label: l.name, value: l.id, checked: true })),
      buttons: [
        { text: 'Ficam só minhas', role: 'cancel' },
        {
          text: 'Partilhar',
          handler: (ids: string[]) => {
            void this.run(async () => {
              const n = await this.family.share(ids ?? [], familyId);
              await this.say(n ? `${n} ${n === 1 ? 'lista partilhada' : 'listas partilhadas'}.` : 'Nenhuma lista partilhada.');
            });
          },
        },
      ],
    });
    await a.present();
  }

  protected async shareMine(): Promise<void> {
    await this.offerShare(false);
  }

  protected async haveCode(): Promise<void> {
    const a = await this.alert.create({
      header: 'Tenho um código',
      message: 'Escreve o código de 8 letras e números que recebeste.',
      inputs: [{ name: 'code', placeholder: 'ex.: K7PX3MQ2', attributes: { maxlength: 60, autocapitalize: 'characters' } }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Continuar',
          handler: (v: { code: string }) => {
            const code = normalizeInviteCode(v.code ?? '');
            if (!code) {
              void this.say('Escreve o código.');
              return false;
            }
            void this.router.navigate(['/convite', code]);
            return true;
          },
        },
      ],
    });
    await a.present();
  }

  protected async invite(): Promise<void> {
    await this.run(async () => this.justCreated.set(await this.family.invite()));
  }

  protected async copy(i: InviteDoc): Promise<void> {
    try {
      await navigator.clipboard.writeText(i.code);
      await this.say('Código copiado.');
    } catch {
      await this.say(`O código é ${i.code}.`);
    }
  }

  protected async share(i: InviteDoc): Promise<void> {
    const link = inviteLink(location.href, i.code);
    const text = `Junta-te ao meu plano familiar no Cesto. Código: ${i.code} (vale 24 horas). ${link}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        await this.say('Mensagem copiada: cola-a numa conversa.');
      }
    } catch {
      /* partilha cancelada */
    }
  }

  protected async revoke(code: string): Promise<void> {
    await this.run(async () => {
      await this.family.revoke(code);
      if (this.justCreated()?.code === code) this.justCreated.set(null);
      await this.say('Convite cancelado.');
    });
  }

  protected async remove(uid: string, name: string): Promise<void> {
    const a = await this.alert.create({
      header: `Remover ${name || 'esta pessoa'}?`,
      message: 'Deixa de ver as listas da família. As listas continuam no plano.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Remover', role: 'destructive', handler: () => void this.run(() => this.family.remove(uid)) },
      ],
    });
    await a.present();
  }

  protected async leave(preset?: { takeMine: boolean; takeShared: boolean }): Promise<void> {
    if (preset) return this.doLeave(preset);
    const owner = this.family.isOwner();
    const alone = (this.family.family()?.memberCount ?? 1) <= 1;
    const a = await this.alert.create({
      header: 'Romper ligação?',
      message: alone
        ? 'És a única pessoa no plano: o plano acaba. Escolhe o que levas para as tuas listas.'
        : owner
          ? 'O plano passa para a pessoa que está lá há mais tempo. Escolhe o que levas.'
          : 'Deixas de ver as listas da família. Escolhe o que levas.',
      inputs: [
        { type: 'checkbox', label: 'Levar as listas que criei', value: 'mine', checked: true },
        { type: 'checkbox', label: 'Levar também uma cópia das outras', value: 'shared', checked: alone },
      ],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Romper ligação', role: 'destructive', handler: (v: string[]) => void this.doLeave({ takeMine: v.includes('mine'), takeShared: v.includes('shared') }) },
      ],
    });
    await a.present();
  }

  private async doLeave(opts: { takeMine: boolean; takeShared: boolean }): Promise<void> {
    // o dono desfaz ou passa o plano: confirma primeiro que é mesmo a pessoa
    if (this.family.isOwner() && !(await this.reauth.confirm('romper o plano familiar'))) return;
    this.lastLeave.set(opts);
    this.leaveError.set(null);
    this.busy.set(true);
    try {
      const r = await this.family.leave(opts);
      await this.say(
        r.dissolved
          ? `Plano terminado.${r.copied ? ` Levaste ${r.copied} ${r.copied === 1 ? 'lista' : 'listas'}.` : ''}`
          : `Saíste do plano.${r.copied ? ` Levaste ${r.copied} ${r.copied === 1 ? 'lista' : 'listas'}.` : ''}`,
      );
      await this.router.navigateByUrl('/cesto');
    } catch (e) {
      console.error('Cesto: sair do plano', e);
      this.leaveError.set(`Não foi possível terminar a saída. ${e instanceof FamilyError ? e.message : authMessage(e)} Nada se perdeu: podes repetir.`);
    } finally {
      this.busy.set(false);
    }
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await fn();
    } catch (e) {
      console.error('Cesto: plano familiar', e);
      await this.say(e instanceof FamilyError ? e.message : authMessage(e), 'danger');
    } finally {
      this.busy.set(false);
    }
  }
}
