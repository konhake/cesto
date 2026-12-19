import { ApplicationConfig, LOCALE_ID, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt-PT';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideIonicAngular } from '@ionic/angular';
import { routes } from './app.routes';
import { isNativeApp } from './core/data-source';

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // hash routing: funciona no GitHub Pages e no Capacitor sem configurar o servidor
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
    // modo "md" em todas as plataformas: não usa backdrop-filter (ecrãs pretos no Android WebView)
    provideIonicAngular({ mode: 'md', animated: true, useSetInputAPI: true }),
    { provide: LOCALE_ID, useValue: 'pt-PT' },
    provideServiceWorker('ngsw-worker.js', {
      // na app Android os ficheiros já estão no telemóvel: o service worker só serve a versão web
      enabled: !isDevMode() && !isNativeApp(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
