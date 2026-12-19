/**
 * Configuração do Firebase (plano Spark: só Auth + Firestore).
 *
 * Cola aqui o objeto `firebaseConfig` da consola do Firebase
 * (Definições do projeto → Geral → As tuas apps → app Web). Estes valores não são segredos:
 * identificam o projeto, e quem protege os dados são as regras em `firestore.rules`.
 *
 * Enquanto `apiKey` estiver vazio, a app funciona como antes: listas só neste dispositivo.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyCuTZhGEgBU2ltqft0nYMNqMLoaPCtrwb4',
  authDomain: 'cesto-app-2f32b.firebaseapp.com',
  projectId: 'cesto-app-2f32b',
  storageBucket: 'cesto-app-2f32b.firebasestorage.app',
  messagingSenderId: '160991361858',
  appId: '1:160991361858:web:361cb4119d0d06b900a6db',
};

declare const CESTO_EMULATORS: boolean;

/**
 * Emuladores locais (Auth + Firestore) em vez do projeto real. Desligado por defeito;
 * os testes ligam-no ao compilar com --define "CESTO_EMULATORS=true".
 */
export const useEmulators: boolean = typeof CESTO_EMULATORS !== 'undefined' ? CESTO_EMULATORS : false;

declare const CESTO_SEM_CONTAS: boolean;

/** Só para os testes e2e antigos (lista no dispositivo): compila com --define "CESTO_SEM_CONTAS=true". */
export const withoutAccounts: boolean = typeof CESTO_SEM_CONTAS !== 'undefined' ? CESTO_SEM_CONTAS : false;
