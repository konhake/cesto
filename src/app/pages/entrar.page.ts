import { MiniCestoComponent } from '../ui/mini-cesto.component';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonIcon, IonInput, IonInputPasswordToggle, IonItem, IonList, IonTitle, IonToolbar } from '@ionic/angular';
import { type AuthMethod, checkSignIn, checkSignUp } from '../../../shared/auth-errors';
import { AuthService, type LastAuthError } from '../core/auth.service';
import { ToastService } from '../core/toast.service';

type Mode = 'entrar' | 'criar' | 'recuperar';

/** Entrar, criar conta e recuperar palavra-passe (o modo vem da rota). */
@Component({
  selector: 'app-entrar',
  imports: [MiniCestoComponent, FormsModule, RouterLink, IonHeader, IonToolbar, IonTitle, IonContent, IonList, IonItem, IonInput, IonInputPasswordToggle, IonButton, IonIcon],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-title>{{ title() }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap narrow">
        @if (mode() === 'entrar') {
          <p class="lead">Entra para guardar as listas na tua conta e partilhá-las com a família. As ofertas veem-se sem conta.</p>
        } @else if (mode() === 'criar') {
          <p class="lead">Uma conta guarda as listas e deixa partilhá-las com quem vive contigo.</p>
        } @else {
          <p class="lead">Escreve o email da conta. Enviamos um link para escolheres uma palavra-passe nova.</p>
        }

        <form (ngSubmit)="submit()">
          <ion-list lines="full">
            @if (mode() === 'criar') {
              <ion-item>
                <ion-input label="Nome" labelPlacement="stacked" name="name" autocomplete="name" [(ngModel)]="name" placeholder="Como te chamam" />
              </ion-item>
            }
            <ion-item>
              <ion-input label="Email" labelPlacement="stacked" name="email" type="email" inputmode="email" autocomplete="email" [(ngModel)]="email" />
            </ion-item>
            @if (mode() !== 'recuperar') {
              <ion-item>
                <ion-input label="Palavra-passe" labelPlacement="stacked" name="password" type="password"
                  [autocomplete]="mode() === 'criar' ? 'new-password' : 'current-password'" [(ngModel)]="password"
                  [helperText]="mode() === 'criar' ? 'Pelo menos 10 caracteres. Uma frase curta serve bem.' : ''">
                  <ion-input-password-toggle slot="end" showLabel="Mostrar a palavra-passe" hideLabel="Esconder a palavra-passe" />
                </ion-input>
              </ion-item>
            }
          </ion-list>
          @if (error(); as e) {
            <p class="field-error" role="alert">{{ e }}</p>
            @if (tech(); as t) {
              <details class="tech">
                <summary>Detalhes técnicos</summary>
                <pre>{{ t.report }}</pre>
                <ion-button size="small" fill="clear" (click)="copyTech(t.report)"><ion-icon slot="start" name="copy-outline" />Copiar</ion-button>
              </details>
            }
          }
          @if (info(); as i) {
            <p class="note" role="status">{{ i }}</p>
          }
          <ion-button class="main" expand="block" type="submit" [disabled]="busy()">
            @if (busy()) {
              <app-mini-cesto />
            } @else {
              {{ mode() === 'entrar' ? 'Entrar' : mode() === 'criar' ? 'Criar conta' : 'Enviar link' }}
            }
          </ion-button>
        </form>

        @if (mode() !== 'recuperar') {
          <div class="or"><span>ou</span></div>
          <ion-button expand="block" fill="outline" (click)="google()" [disabled]="busy()">
            <ion-icon slot="start" name="logo-google" />Continuar com Google
          </ion-button>
        }

        <div class="links">
          @if (mode() === 'entrar') {
            <a routerLink="/criar-conta" [queryParams]="back()">Ainda não tenho conta</a>
            <a routerLink="/recuperar">Esqueci-me da palavra-passe</a>
          } @else {
            <a routerLink="/entrar" [queryParams]="back()">Já tenho conta: entrar</a>
          }
          <a routerLink="/ofertas">Ver as ofertas sem conta</a>
        </div>
      </div>
    </ion-content>
  `,
  styles: `
    .tech { margin: 0 16px 10px; font-size: 0.8rem; color: var(--cesto-muted); }
    .tech summary { cursor: pointer; padding: 12px 0; }
    .tech pre { white-space: pre-wrap; word-break: break-word; user-select: text; margin: 0; padding: 8px; border-radius: 8px; background: var(--cesto-soft); }
    .narrow { max-width: 460px; margin: 0 auto; padding: 8px 16px 32px; }
    .lead { margin: 16px 4px; line-height: 1.45; }
    .main { margin-top: 16px; min-height: 48px; }
    .or { display: flex; align-items: center; gap: 12px; margin: 20px 0; color: var(--cesto-muted); }
    .or::before, .or::after { content: ''; flex: 1; border-top: 1px solid var(--cesto-line); }
    .links { display: flex; flex-direction: column; gap: 4px; margin-top: 24px; }
    .links a { min-height: 44px; display: flex; align-items: center; color: var(--ion-color-primary); }
  `,
})
export class EntrarPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  protected readonly mode = signal<Mode>((this.route.snapshot.data['mode'] as Mode) ?? 'entrar');
  protected readonly title = computed(() => ({ entrar: 'Entrar', criar: 'Criar conta', recuperar: 'Recuperar palavra-passe' })[this.mode()]);
  protected name = '';
  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly info = signal<string | null>(null);
  /** Código e mensagem reais do último erro nesta página (para copiar). */
  protected readonly tech = signal<LastAuthError | null>(null);

  private fail(e: unknown, method: AuthMethod): void {
    const r = this.auth.recordError(e, method);
    this.error.set(r.message); // null quando a pessoa cancelou: não se mostra nada
    this.tech.set(r.message ? r : null);
  }

  protected async copyTech(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success('Detalhes copiados.');
    } catch {
      this.toast.warn('Não deu para copiar. Seleciona o texto à mão.');
    }
  }

  /** Para onde voltar depois de entrar (ex.: um convite). */
  protected back(): Record<string, string> {
    const v = this.route.snapshot.queryParamMap.get('voltar');
    return v ? { voltar: v } : {};
  }

  private async done(): Promise<void> {
    // quem já entrou não precisa do "Bem-vindo"
    localStorage.setItem('cesto.bem-vindo', '1');
    const v = this.route.snapshot.queryParamMap.get('voltar');
    await this.router.navigateByUrl(v && v.startsWith('/') ? v : '/cesto', { replaceUrl: true });
  }

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.tech.set(null);
    this.info.set(null);
    const m = this.mode();
    const problem =
      m === 'criar' ? checkSignUp(this.name, this.email, this.password) : m === 'entrar' ? checkSignIn(this.email, this.password) : !this.email.trim() ? 'Escreve o teu email.' : null;
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.busy.set(true);
    try {
      if (m === 'entrar') await this.auth.signIn(this.email, this.password);
      else if (m === 'criar') await this.auth.signUp(this.name, this.email, this.password);
      else {
        // não diz se o email existe ou não: a mesma mensagem para "enviado" e "não existe"
        await this.auth.resetPassword(this.email).catch((e: unknown) => {
          const code = String((e as { code?: unknown })?.code ?? '');
          if (code === 'auth/network-request-failed' || code === 'auth/too-many-requests' || code === 'auth/invalid-email') throw e;
        });
        this.info.set('Se existir uma conta com este email, vais receber o link em poucos minutos. Vê também o spam.');
        return;
      }
      await this.done();
    } catch (e) {
      this.fail(e, 'email');
    } finally {
      this.busy.set(false);
    }
  }

  protected async google(): Promise<void> {
    this.error.set(null);
    this.tech.set(null);
    this.busy.set(true);
    try {
      await this.auth.signInWithGoogle();
      await this.done();
    } catch (e) {
      this.fail(e, 'google');
    } finally {
      this.busy.set(false);
    }
  }
}
