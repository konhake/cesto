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
};

export default config;
