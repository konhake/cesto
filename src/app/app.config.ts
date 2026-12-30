import { ApplicationConfig, LOCALE_ID, isDevMode, provideBrowserGlobalErrorListeners } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt-PT';
import { provideRouter, withComponentInputBinding, withHashLocation, withPreloading } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideIonicAngular } from '@ionic/angular';
import { routes } from './app.routes';
import { isNativeApp } from './core/data-source';
import { cestoNavAnimation } from './core/motion';
import { PreloadDepoisDoArranque } from './core/preload';

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // hash routing: funciona no GitHub Pages e no Capacitor sem configurar o servidor
    // as páginas carregam em segundo plano depois de o loading sair (uma a uma): mudar de separador não espera pelo código
    provideRouter(routes, withHashLocation(), withComponentInputBinding(), withPreloading(PreloadDepoisDoArranque)),
    // modo "md" em todas as plataformas: não usa backdrop-filter (ecrãs pretos no Android WebView)
    // navegação: deslize curto + fade (core/motion.ts); sem ripple: o feedback é a escala ao premir
    provideIonicAngular({ mode: 'md', animated: true, useSetInputAPI: true, navAnimation: cestoNavAnimation, rippleEffect: false }),
    { provide: LOCALE_ID, useValue: 'pt-PT' },
    provideServiceWorker('ngsw-worker.js', {
      // na app Android os ficheiros já estão no telemóvel: o service worker só serve a versão web
      enabled: !isDevMode() && !isNativeApp(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
