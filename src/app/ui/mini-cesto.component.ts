import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Espera curta (botões a gravar, a verificar, a recarregar): um cesto pequeno onde vai caindo uma bola.
 * Usa a cor do texto (currentColor). Só transform/opacity; com movimento reduzido fica parado.
 */
@Component({
  selector: 'app-mini-cesto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'progressbar', 'aria-label': 'A carregar' },
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle class="bola" cx="12" cy="9" r="3.2" />
      <path class="asa" d="M6.5 11.5 C6.5 4.5 17.5 4.5 17.5 11.5" />
      <path class="corpo" d="M3.5 11 H20.5 A1.4 1.4 0 0 1 20.5 13.8 H20 L18.4 20 Q18 21.5 16.6 21.5 H7.4 Q6 21.5 5.6 20 L4 13.8 H3.5 A1.4 1.4 0 0 1 3.5 11 Z" />
    </svg>
  `,
  styles: `
    :host { display: inline-flex; width: 1.25em; height: 1.25em; vertical-align: middle; }
    :host([slot='start']) { margin-inline-end: 0.4em; }
    svg { width: 100%; height: 100%; overflow: visible; }
    .corpo { fill: currentColor; }
    .asa { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; opacity: 0.8; }
    .bola { fill: currentColor; opacity: 0; animation: mini-cai 1s cubic-bezier(0.5, 0, 0.75, 0.4) infinite; }
    @keyframes mini-cai {
      0% { opacity: 0; transform: translateY(-9px); }
      25% { opacity: 0.9; }
      60% { opacity: 0.9; transform: translateY(2px); }
      100% { opacity: 0; transform: translateY(2px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .bola { animation: none; opacity: 0.9; transform: translateY(2px); }
    }
  `,
})
export class MiniCestoComponent {}
