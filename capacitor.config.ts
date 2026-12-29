import type { CapacitorConfig } from '@capacitor/cli';

// App Android do Cesto (uso pessoal, instalada a partir do APK; sem Play Store).
const config: CapacitorConfig = {
  appId: 'pt.cesto.app',
  appName: 'Cesto',
  webDir: 'dist/cesto/browser',
  // a app é servida de https://localhost (o defeito do Capacitor 9). Fixo aqui: mudar o esquema mudava a
  // origem e a app perdia os dados locais (listas sem conta, definições).
  server: {
    androidScheme: 'https',
  },
  android: {
    // a app só abre os próprios ficheiros e os dados publicados (https)
    allowMixedContent: false,
    // só para diagnóstico: CESTO_WEBVIEW_DEBUG=1 npm run android:apk → consola em chrome://inspect
    webContentsDebuggingEnabled: process.env['CESTO_WEBVIEW_DEBUG'] === '1',
  },
  plugins: {
    // Splash nativo: sai quando o ecrã de loading está pintado (arranque.js chama hide()), para não haver
    // "flash". Segurança: sai SEMPRE ao fim de 4 s, pelo próprio plugin (nativo), mesmo que o JS falhe.
    // Cor = fundo do tema claro; o escuro vem de values-night.
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 4000,
      launchFadeOutDuration: 200,
      backgroundColor: '#eef1ed',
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
