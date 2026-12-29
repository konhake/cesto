import { Capacitor } from '@capacitor/core';
import { type FirebaseApp, initializeApp } from 'firebase/app';
import {
  type Auth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  type Firestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
} from 'firebase/firestore';
import { firebaseConfig, useEmulators, withoutAccounts } from '../../environments/environment';

const EMULATOR_CONFIG = { apiKey: 'demo-key', authDomain: 'demo-cesto.firebaseapp.com', projectId: 'demo-cesto', appId: 'demo-app' };

/** Há contas? (configuração preenchida ou emuladores ligados) */
export const accountsEnabled = (): boolean => useEmulators || (!withoutAccounts && !!firebaseConfig.apiKey);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

function ensureApp(): FirebaseApp {
  if (!accountsEnabled()) throw new Error('Firebase não configurado');
  app ??= initializeApp(useEmulators ? EMULATOR_CONFIG : firebaseConfig);
  return app;
}

export function firebaseAuth(): Auth {
  if (!auth) {
    auth = initializeAuth(ensureApp(), {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      // na app Android não há janelas (popup): o Google entra pelo plugin nativo
      ...(Capacitor.isNativePlatform() ? {} : { popupRedirectResolver: browserPopupRedirectResolver }),
    });
    if (useEmulators) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  return auth;
}

export function firestore(): Firestore {
  if (!db) {
    db = initializeFirestore(ensureApp(), {
      // offline: o telemóvel não perde itens no supermercado sem rede
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      // o Firestore rejeita `undefined`: campos assim são simplesmente omitidos
      ignoreUndefinedProperties: true,
    });
    if (useEmulators) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return db;
}

/**
 * Ao terminar sessão: fecha o Firestore (todos os listeners param) e apaga a cópia local
 * das listas da conta (IndexedDB). A próxima sessão abre uma instância nova.
 */
export async function closeFirestore(): Promise<void> {
  const d = db;
  if (!d) return;
  db = null;
  await terminate(d).catch(() => undefined);
  // falha se outro separador ainda tiver a app aberta: nesse caso a cópia fica até ao próximo logout
  await clearIndexedDbPersistence(d).catch(() => undefined);
}
