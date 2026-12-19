import type { CapacitorConfig } from '@capacitor/cli';

// App Android do Cesto (uso pessoal, instalada a partir do APK; sem Play Store).
const config: CapacitorConfig = {
  appId: 'pt.cesto.app',
  appName: 'Cesto',
  webDir: 'dist/cesto/browser',
  android: {
    // a app só abre os próprios ficheiros e os dados publicados (https)
    allowMixedContent: false,
  },
  plugins: {
    // Login Google nativo (nunca signInWithRedirect: dá ecrã branco no WebView).
    // skipNativeAuth: o plugin só devolve o token; quem entra no Firebase é o SDK web (signInWithCredential).
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
};

export default config;
