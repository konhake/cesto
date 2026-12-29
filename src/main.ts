import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig).catch((err: unknown) => {
  console.error(err);
  // o ecrã de loading (arranque.js) mostra "Algo correu mal ao abrir a app" com o erro (sem dados pessoais)
  const w = window as Window & { cestoFalhou?: (motivo: string) => void };
  w.cestoFalhou?.(`Arranque: ${err instanceof Error ? err.message : String(err)}`);
});
