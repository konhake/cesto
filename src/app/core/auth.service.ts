import { Injectable, computed, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Unsubscribe } from 'firebase/firestore';
import { type AuthErrorInfo, type AuthMethod, describeAuthError, technicalReport } from '../../../shared/auth-errors';
import { redact } from '../../../shared/security';
import { accountsEnabled, closeFirestore, firebaseAuth, firestore } from './firebase';

/** Último erro de entrada, guardado no dispositivo para "Detalhes técnicos" / Diagnóstico. */
export interface LastAuthError extends AuthErrorInfo {
  method: AuthMethod;
  where: 'android' | 'web';
  at: string;
  report: string;
}

const LAST_ERROR_KEY = 'cesto.ultimo-erro-login';

function readLastError(): LastAuthError | null {
  try {
    const e = JSON.parse(localStorage.getItem(LAST_ERROR_KEY) ?? 'null') as LastAuthError | null;
    // erros guardados por versões antigas: passam pelo mesmo filtro
    return e ? { ...e, detail: redact(String(e.detail ?? '')), report: redact(String(e.report ?? '')) } : null;
  } catch {
    return null;
  }
}

export interface Profile {
  displayName: string;
  email: string;
  familyId: string | null;
}

/**
 * Sessão e perfil (users/{uid}). A sessão persiste no dispositivo.
 * Google: na web com janela (popup); na app Android com o plugin nativo. Nunca por redirect
 * (dá ecrã branco no WebView).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly enabled = accountsEnabled();
  /** undefined = ainda a verificar a sessão guardada. */
  readonly user = signal<User | null | undefined>(this.enabled ? undefined : null);
  readonly profile = signal<Profile | null>(null);
  readonly lastError = signal<LastAuthError | null>(readLastError());
  readonly ready = computed(() => this.user() !== undefined);
  readonly signedIn = computed(() => !!this.user());
  readonly uid = computed(() => this.user()?.uid ?? null);
  readonly displayName = computed(() => this.profile()?.displayName || this.user()?.displayName || this.user()?.email?.split('@')[0] || '');
  /** Sobe quando o objeto User muda por dentro (ex.: depois de confirmar o email). */
  private readonly userTick = signal(0);
  /** Entrou com Google (o email conta como confirmado). */
  readonly isGoogle = computed(() => !!this.user()?.providerData.some((p) => p.providerId === 'google.com'));
  /** Email confirmado: preciso para criar ou entrar num plano familiar (as regras também o exigem). */
  readonly emailVerified = computed(() => {
    this.userTick();
    const u = this.user();
    return !!u && (u.emailVerified || this.isGoogle());
  });

  private profileSub: Unsubscribe | null = null;
  private readyWaiters: (() => void)[] = [];

  constructor() {
    if (!this.enabled) return;
    onAuthStateChanged(firebaseAuth(), (u) => {
      this.profileSub?.();
      this.profileSub = null;
      this.profile.set(null);
      this.user.set(u);
      if (u) this.watchProfile(u);
      this.readyWaiters.splice(0).forEach((f) => f());
    });
  }

  /** Espera até se saber se há sessão (para o guard). */
  whenReady(): Promise<void> {
    if (this.ready()) return Promise.resolve();
    return new Promise((r) => this.readyWaiters.push(r));
  }

  private watchProfile(u: User): void {
    const ref = doc(firestore(), 'users', u.uid);
    this.profileSub = onSnapshot(
      ref,
      (s) => {
        if (s.exists()) {
          const d = s.data();
          this.profile.set({ displayName: d['displayName'] ?? '', email: d['email'] ?? '', familyId: d['familyId'] ?? null });
        }
      },
      (e) => console.error('Cesto: perfil', e),
    );
  }

  /** Cria o perfil no primeiro login (idempotente). */
  private async ensureProfile(u: User, name?: string): Promise<void> {
    const ref = doc(firestore(), 'users', u.uid);
    const s = await getDoc(ref);
    if (!s.exists()) {
      await setDoc(ref, {
        displayName: (name || u.displayName || u.email?.split('@')[0] || 'Eu').slice(0, 60),
        email: u.email ?? '',
        familyId: null,
        createdAt: serverTimestamp(),
      });
    }
  }

  async signIn(email: string, password: string): Promise<void> {
    const c = await signInWithEmailAndPassword(firebaseAuth(), email.trim(), password);
    await this.ensureProfile(c.user);
  }

  async signUp(name: string, email: string, password: string): Promise<void> {
    const c = await createUserWithEmailAndPassword(firebaseAuth(), email.trim(), password);
    await updateProfile(c.user, { displayName: name.trim() });
    await this.ensureProfile(c.user, name.trim());
    // o email de confirmação segue logo; se falhar, há "Enviar outra vez" em Conta
    await sendEmailVerification(c.user).catch(() => undefined);
  }

  /** Volta a enviar o email de confirmação. */
  async sendVerification(): Promise<void> {
    const u = this.user();
    if (u) await sendEmailVerification(u);
  }

  /** Depois de carregar no link do email: atualiza o estado e o token (as regras leem email_verified do token). */
  async refreshVerification(): Promise<boolean> {
    const u = this.user();
    if (!u) return false;
    await reload(u);
    await u.getIdToken(true);
    this.userTick.update((n) => n + 1);
    return this.emailVerified();
  }

  /** Confirma outra vez quem é, com a palavra-passe (contas por email). */
  async reauthWithPassword(password: string): Promise<void> {
    const u = this.user();
    if (!u?.email) throw Object.assign(new Error('sem sessão'), { code: 'auth/requires-recent-login' });
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
  }

  /** Confirma outra vez quem é, com o Google (popup na web, plugin nativo no Android; nunca redirect). */
  async reauthWithGoogle(): Promise<void> {
    const u = this.user();
    if (!u) throw Object.assign(new Error('sem sessão'), { code: 'auth/requires-recent-login' });
    if (Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const r = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const idToken = r.credential?.idToken;
      if (!idToken) throw Object.assign(new Error('cancelado'), { code: 'cancelled' });
      await reauthenticateWithCredential(u, GoogleAuthProvider.credential(idToken));
    } else {
      await reauthenticateWithPopup(u, new GoogleAuthProvider());
    }
  }

  /** Muda a palavra-passe (pede reautenticação antes, por quem chama). */
  async changePassword(newPassword: string): Promise<void> {
    const u = this.user();
    if (u) await updatePassword(u, newPassword);
  }

  /**
   * Regista um erro de entrada: escreve o código real na consola, guarda-o para o
   * Diagnóstico e devolve a mensagem curta (null = a pessoa cancelou, não mostrar nada).
   */
  recordError(e: unknown, method: AuthMethod): LastAuthError {
    const native = Capacitor.isNativePlatform();
    const info = describeAuthError(e, { method, native });
    const where = native ? 'android' : 'web';
    const at = new Date();
    const detail = redact(info.detail);
    console.warn(`[Cesto] erro ao entrar (${method}, ${where}): code=${info.code || '(sem código)'} message=${detail}`);
    const last: LastAuthError = { ...info, detail, method, where, at: at.toISOString(), report: technicalReport(info, `${where} · ${method}`, at) };
    // cancelar não apaga o último erro "a sério"
    if (info.message !== null) {
      this.lastError.set(last);
      localStorage.setItem(LAST_ERROR_KEY, JSON.stringify(last));
    }
    return last;
  }

  clearLastError(): void {
    this.lastError.set(null);
    localStorage.removeItem(LAST_ERROR_KEY);
  }

  /** Google: na app Android com o plugin nativo; na web com janela (popup). Nunca signInWithRedirect. */
  async signInWithGoogle(): Promise<void> {
    const auth = firebaseAuth();
    let user: User;
    if (Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      const r = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const idToken = r.credential?.idToken;
      if (!idToken) throw Object.assign(new Error('cancelado'), { code: 'cancelled' });
      user = (await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))).user;
    } else {
      user = (await signInWithPopup(auth, new GoogleAuthProvider())).user;
    }
    await this.ensureProfile(user);
  }

  async resetPassword(email: string): Promise<void> {
    await sendPasswordResetEmail(firebaseAuth(), email.trim());
  }

  async updateName(name: string): Promise<void> {
    const u = this.user();
    if (!u) return;
    const n = name.trim().slice(0, 60);
    await updateDoc(doc(firestore(), 'users', u.uid), { displayName: n });
    await updateProfile(u, { displayName: n });
  }

  /**
   * Terminar sessão: sai do Firebase (e do Google nativo), fecha os listeners do Firestore,
   * apaga a cópia local das listas da conta e o que ficou guardado desta conta no dispositivo
   * (lista ativa, último erro do Diagnóstico). As listas "só neste dispositivo" e as preferências ficam.
   */
  async signOut(): Promise<void> {
    const uid = this.uid();
    if (Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
    this.profileSub?.();
    this.profileSub = null;
    await signOut(firebaseAuth());
    await closeFirestore();
    this.clearAccountData(uid);
  }

  /** Apaga do dispositivo o que é desta conta. */
  private clearAccountData(uid: string | null): void {
    this.clearLastError();
    if (!uid) return;
    for (const k of Object.keys(localStorage)) if (k.endsWith(`.${uid}`)) localStorage.removeItem(k);
  }

  /** Apaga o perfil e a conta (as listas, convites e a família são tratados antes, por quem chama). */
  async deleteProfileAndUser(): Promise<void> {
    const u = this.user();
    if (!u) return;
    await deleteDoc(doc(firestore(), 'users', u.uid));
    await deleteUser(u);
    await closeFirestore();
    this.clearAccountData(u.uid);
  }
}
