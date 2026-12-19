import { Injectable, computed, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Unsubscribe } from 'firebase/firestore';
import { type AuthErrorInfo, type AuthMethod, describeAuthError, technicalReport } from '../../../shared/auth-errors';
import { accountsEnabled, firebaseAuth, firestore } from './firebase';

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
    return JSON.parse(localStorage.getItem(LAST_ERROR_KEY) ?? 'null') as LastAuthError | null;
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
    console.warn(`[Cesto] erro ao entrar (${method}, ${where}): code=${info.code || '(sem código)'} message=${info.detail}`, e);
    const last: LastAuthError = { ...info, method, where, at: at.toISOString(), report: technicalReport(info, `${where} · ${method}`, at) };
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

  async signOut(): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
      await FirebaseAuthentication.signOut().catch(() => undefined);
    }
    await signOut(firebaseAuth());
  }

  /** O Firebase só deixa apagar a conta nos minutos seguintes a entrar. */
  recentlySignedIn(): boolean {
    const t = Date.parse(this.user()?.metadata.lastSignInTime ?? '');
    return isFinite(t) && Date.now() - t < 4 * 60_000;
  }

  /** Apaga o perfil e a conta (as listas são apagadas antes, por quem chama). */
  async deleteProfileAndUser(): Promise<void> {
    const u = this.user();
    if (!u) return;
    await deleteDoc(doc(firestore(), 'users', u.uid));
    await deleteUser(u);
  }
}
