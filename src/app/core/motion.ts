import { type Animation, createAnimation } from '@ionic/angular';

/**
 * Transição entre páginas (ion-router-outlet): a nova entra com um deslize curto (24 px) e fade;
 * a anterior sai com fade e uma escala leve (0.98), sem saltar. Só transform/opacity.
 * Valores iguais aos tokens --dur-base/--ease-spring de styles.scss.
 * Com "reduzir movimento": só um fade curto.
 */
const EASE_SPRING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)';
const DUR_BASE = 240;
const DUR_REDUCED = 120;

interface NavOpts {
  enteringEl: HTMLElement;
  leavingEl?: HTMLElement;
  direction?: 'forward' | 'back' | 'root';
}

export function cestoNavAnimation(_base: HTMLElement, opts: unknown): Animation {
  const o = opts as NavOpts;
  const back = o.direction === 'back';
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = createAnimation().duration(reduce ? DUR_REDUCED : DUR_BASE).easing(reduce ? EASE_OUT : EASE_SPRING);

  const enter = createAnimation().addElement(o.enteringEl).beforeRemoveClass('ion-page-invisible').fromTo('opacity', 0, 1);
  if (!reduce) enter.fromTo('transform', `translateX(${back ? -24 : 24}px)`, 'translateX(0)');
  root.addAnimation(enter);

  if (o.leavingEl) {
    const leave = createAnimation().addElement(o.leavingEl).fromTo('opacity', 1, 0);
    if (!reduce) leave.fromTo('transform', 'none', back ? 'translateX(24px)' : 'scale(0.98)');
    root.addAnimation(leave);
  }
  return root;
}
