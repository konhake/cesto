import { Injectable } from '@angular/core';
import { type PreloadingStrategy, type Route } from '@angular/router';
import { Observable } from 'rxjs';

type ArranqueWindow = Window & { cestoArranqueFora?: boolean };

/** Resolve quando o ecrã de loading (index.html) saiu do DOM; logo, se não houver loading. */
function arranqueFora(): Promise<void> {
  const w = window as ArranqueWindow;
  if (w.cestoArranqueFora || !document.getElementById('arranque')) return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener('cesto-arranque-fora', () => resolve(), { once: true });
    // segurança: se o evento nunca vier, carrega na mesma (o failsafe do loading é aos 8 s)
    setTimeout(resolve, 10000);
  });
}

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Pré-carrega as páginas como o PreloadAllModules, mas só depois de o loading sair e uma de cada vez,
 * com uma pausa entre elas: avaliar o código de uma página chega a ~1 s num Android antigo e,
 * durante a animação do loading, isso roubava frames.
 */
@Injectable({ providedIn: 'root' })
export class PreloadDepoisDoArranque implements PreloadingStrategy {
  private fila: Promise<void> = arranqueFora().then(() => pausa(800));

  preload(_route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return new Observable((sub) => {
      // a próxima só começa quando esta acabar de carregar (e mais uma pausa)
      this.fila = this.fila
        .then(
          () =>
            new Promise<void>((done) => {
              load().subscribe({
                next: (v) => sub.next(v),
                error: (e: unknown) => (sub.error(e), done()),
                complete: () => (sub.complete(), done()),
              });
            }),
        )
        .then(() => pausa(400));
    });
  }
}
