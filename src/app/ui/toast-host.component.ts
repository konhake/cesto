import { Component, inject } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { type ToastItem, ToastService } from '../core/toast.service';

const ICON: Record<ToastItem['kind'], string> = {
  success: 'checkmark-circle',
  info: 'information-circle-outline',
  warning: 'warning-outline',
  error: 'alert-circle-outline',
};

/**
 * Onde aparecem os toasts: no topo, por baixo da barra de estado (safe-area), por cima de tudo,
 * nunca sobre a barra inferior. Só transform/opacity; desliza para cima para fechar.
 */
@Component({
  selector: 'app-toast-host',
  imports: [IonIcon],
  template: `
    <div class="region" role="status" aria-live="polite" aria-atomic="true">
      @for (t of toasts.items(); track t.id) {
        <div
          class="toast"
          [class.leaving]="t.leaving"
          [attr.data-kind]="t.kind"
          [attr.aria-hidden]="t.leaving ? 'true' : null"
          (pointerdown)="down($event, t)"
          (pointermove)="move($event)"
          (pointerup)="up($event, t)"
          (pointercancel)="up($event, t)"
        >
          <ion-icon class="ic" [name]="icon(t)" aria-hidden="true" />
          <span class="msg">{{ t.message }}</span>
          @if (t.action) {
            <button class="act" (click)="toasts.run(t)" (pointerdown)="$event.stopPropagation(); toasts.pause()" (pointerup)="$event.stopPropagation(); toasts.resume()" (pointercancel)="toasts.resume()" (pointerleave)="toasts.resume()">{{ t.action.text }}</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host { position: fixed; z-index: 100000; left: 0; right: 0; top: 0; pointer-events: none; }
    .region { display: grid; justify-items: center; padding: calc(env(safe-area-inset-top, 0px) + 8px) 12px 0; }
    .toast {
      grid-area: 1 / 1; /* o que sai e o que entra ocupam o mesmo sítio */
      pointer-events: auto;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
      box-sizing: border-box;
      width: 100%;
      max-width: 520px;
      min-height: 56px;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 6px 6px 14px;
      border-radius: 18px;
      background: var(--glass-sticky-bg);
      border: 1px solid var(--glass-border);
      outline: 1px solid var(--glass-edge);
      outline-offset: -1px;
      box-shadow: var(--glass-highlight), var(--glass-shadow);
      color: var(--ion-text-color);
      /* backwards: depois de entrar, o arrasto (transform inline) volta a mandar */
      animation: toast-in var(--dur-base) var(--ease-spring) backwards;
      transition: transform var(--dur-fast) var(--ease-out), opacity var(--dur-fast) var(--ease-out);
    }
    .toast.leaving { animation: toast-out var(--dur-fast) var(--ease-in) forwards; pointer-events: none; }
    /* interrompível: agarrar a meio da entrada para a animação e segue o dedo */
    .toast.dragging { transition: none; animation: none; }
    @keyframes toast-in {
      from { opacity: 0; transform: translateY(-16px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @keyframes toast-out {
      to { opacity: 0; transform: translateY(-16px); }
    }
    .ic { flex: none; font-size: 20px; color: var(--cesto-muted); }
    [data-kind='success'] .ic { color: var(--cesto-good); }
    [data-kind='warning'] .ic { color: var(--cesto-warn-text); }
    [data-kind='error'] .ic { color: var(--ion-color-danger); }
    [data-kind='error'] { border-color: color-mix(in srgb, var(--ion-color-danger) 45%, transparent); }
    .msg { flex: 1; min-width: 0; font-size: 0.95rem; line-height: 1.35; padding: 8px 0; }
    .act {
      flex: none;
      min-height: 44px;
      min-width: 44px;
      padding: 0 14px;
      border: 0;
      border-radius: 12px;
      background: var(--glass-accent-soft);
      color: var(--ion-color-primary);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
      transition: transform var(--dur-fast) var(--ease-spring);
    }
    .act:active { transform: scale(var(--press-scale)); }
    .act:focus-visible { outline: 2px solid var(--ion-color-primary); outline-offset: 2px; }
    /* movimento reduzido: só fade */
    @keyframes toast-fade-in {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    @keyframes toast-fade-out {
      to { opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .toast { animation-name: toast-fade-in; }
      .toast.leaving { animation-name: toast-fade-out; }
    }
  `,
})
export class ToastHostComponent {
  protected readonly toasts = inject(ToastService);
  private startY = 0;
  private dy = 0;
  private el: HTMLElement | null = null;

  protected icon(t: ToastItem): string {
    return ICON[t.kind];
  }

  protected down(e: PointerEvent, t: ToastItem): void {
    if (t.leaving) return;
    this.toasts.pause();
    this.startY = e.clientY;
    this.dy = 0;
    this.el = e.currentTarget as HTMLElement;
    this.el.classList.add('dragging');
    this.el.setPointerCapture?.(e.pointerId);
  }

  protected move(e: PointerEvent): void {
    if (!this.el) return;
    // só para cima (para baixo resiste)
    const raw = e.clientY - this.startY;
    this.dy = raw < 0 ? raw : raw / 4;
    this.el.style.transform = `translateY(${this.dy}px)`;
    this.el.style.opacity = String(Math.max(0.2, 1 + Math.min(0, this.dy) / 120));
  }

  protected up(_e: PointerEvent, t: ToastItem): void {
    if (!this.el) return;
    const el = this.el;
    this.el = null;
    el.classList.remove('dragging');
    if (this.dy < -28) {
      el.style.transform = `translateY(${Math.min(this.dy, -40)}px)`;
      el.style.opacity = '0';
      this.toasts.dismiss(t.id);
      return;
    }
    el.style.transform = '';
    el.style.opacity = '';
    this.toasts.resume();
  }
}
