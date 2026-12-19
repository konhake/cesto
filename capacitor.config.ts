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
    // Splash nativo: fica até o ecrã de loading da app estar pintado (index.html chama hide()),
    // para não haver "flash" branco/preto. Cor = fundo do tema claro; o escuro vem de values-night.
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#f6f5f1',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    // Login Google nativo (nunca signInWithRedirect: dá ecrã branco no WebView).
    // skipNativeAuth: o plugin só devolve o token; quem entra no Firebase é o SDK web (signInWithCredential).
    FirebaseAuthentication: {
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
};

export default config;
