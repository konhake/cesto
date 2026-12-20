import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

export interface ToastAction {
  text: string;
  handler: () => void;
}

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
  action: ToastAction | null;
  duration: number;
  leaving: boolean;
}

/** Duração por defeito: 4 s; com ação ("Desfazer", "Entrar"), 6 s. */
export const TOAST_MS = 4000;
export const TOAST_ACTION_MS = 6000;
/** Tem de bater com a animação de saída (--dur-fast + folga) em toast-host. */
const LEAVE_MS = 170;

/**
 * Avisos curtos da app, sempre no topo e um de cada vez (o novo substitui o anterior).
 * O temporizador pausa enquanto o dedo está em cima; desliza para cima para dispensar.
 * "Ação reversível = toast com Desfazer", em vez de diálogo de confirmação.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  /** O atual e, durante a transição, o que está a sair. */
  readonly items = signal<ToastItem[]>([]);
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private endsAt = 0;
  private remaining = 0;

  success(message: string, duration?: number): void {
    this.show({ message, kind: 'success', duration });
  }

  info(message: string, duration?: number): void {
    this.show({ message, kind: 'info', duration });
  }

  warn(message: string, duration?: number): void {
    this.show({ message, kind: 'warning', duration });
  }

  error(message: string, duration?: number): void {
    this.show({ message, kind: 'error', duration });
  }

  /** Ação reversível: mostra "Desfazer". */
  undo(message: string, onUndo: () => void, duration?: number): void {
    this.show({ message, kind: 'success', action: { text: 'Desfazer', handler: onUndo }, duration });
  }

  /** Aviso com uma ação (ex.: "Entrar"). */
  action(message: string, text: string, handler: () => void, kind: ToastKind = 'info'): void {
    this.show({ message, kind, action: { text, handler } });
  }

  show(o: { message: string; kind?: ToastKind; action?: ToastAction | null; duration?: number }): void {
    const item: ToastItem = {
      id: ++this.seq,
      message: o.message,
      kind: o.kind ?? 'info',
      action: o.action ?? null,
      duration: o.duration ?? (o.action ? TOAST_ACTION_MS : TOAST_MS),
      leaving: false,
    };
    // o anterior sai (fica só o tempo da animação) e o novo entra
    const prev = this.items().filter((t) => !t.leaving);
    this.items.set([...prev.map((t) => ({ ...t, leaving: true })), item]);
    if (prev.length) setTimeout(() => this.items.update((l) => l.filter((t) => !prev.some((p) => p.id === t.id))), LEAVE_MS);
    this.start(item.duration);
  }

  /** Fecha o atual (ou o indicado). */
  dismiss(id?: number): void {
    const cur = this.current();
    if (!cur || (id !== undefined && cur.id !== id)) return;
    this.clear();
    this.items.update((l) => l.map((t) => (t.id === cur.id ? { ...t, leaving: true } : t)));
    setTimeout(() => this.items.update((l) => l.filter((t) => t.id !== cur.id)), LEAVE_MS);
  }

  /** Toque na ação: corre o handler e fecha. */
  run(t: ToastItem): void {
    this.dismiss(t.id);
    try {
      t.action?.handler();
    } catch (e) {
      console.warn(e);
    }
  }

  /** Dedo pressionado: pausa. */
  pause(): void {
    if (!this.timer) return;
    this.remaining = Math.max(0, this.endsAt - Date.now());
    this.clear();
  }

  /** Dedo levantado: continua o que faltava (no mínimo 1,5 s para dar tempo de ler). */
  resume(): void {
    if (this.timer || !this.current()) return;
    this.start(Math.max(1500, this.remaining));
  }

  current(): ToastItem | null {
    return this.items().find((t) => !t.leaving) ?? null;
  }

  private start(ms: number): void {
    this.clear();
    this.endsAt = Date.now() + ms;
    this.remaining = ms;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.dismiss();
    }, ms);
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
