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
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

declare const CESTO_EMULATORS: boolean;

/**
 * Emuladores locais (Auth + Firestore) em vez do projeto real. Desligado por defeito;
 * os testes ligam-no ao compilar com --define "CESTO_EMULATORS=true".
 */
export const useEmulators: boolean = typeof CESTO_EMULATORS !== 'undefined' ? CESTO_EMULATORS : false;
