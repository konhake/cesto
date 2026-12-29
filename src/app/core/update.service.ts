import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { bannerFor, isNewer, RELEASES_API, RELEASES_PAGE, readRelease, type ReleaseInfo, shouldCheck } from '../../../shared/update';

/** Plugin nativo local (android/app/src/main/java/pt/cesto/app/UpdaterPlugin.java). */
interface UpdaterPlugin {
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<{ allowed: boolean }>;
  download(o: { url: string; shaUrl: string }): Promise<{ size: number }>;
  cancel(): Promise<void>;
  install(): Promise<void>;
  addListener(event: 'progress', cb: (p: { percent: number }) => void): Promise<PluginListenerHandle>;
}
const Updater = registerPlugin<UpdaterPlugin>('CestoUpdater');

export interface Installed {
  version: string;
  build: string;
  /** Data da build: no APK vem do versionCode (minutos desde 1970); na web, do ngsw.json. */
  builtAt: string | null;
}

export type FlowPhase = 'idle' | 'permission' | 'downloading' | 'opening' | 'done' | 'error';
export interface Flow {
  phase: FlowPhase;
  percent: number;
  message: string;
  /** Mostrar "Abrir página de descarga"? */
  fallback: boolean;
}

const K_LAST = 'cesto.update.ultima-consulta';
const K_RELEASE = 'cesto.update.release';
const K_DISMISSED = 'cesto.update.ignorada';
/** Só para testes no browser: finge que está instalada esta versão do APK (sem plugin, cai na página de descarga). */
const K_TEST_INSTALLED = 'cesto.teste.versao-instalada';
const IDLE: Flow = { phase: 'idle', percent: 0, message: '', fallback: false };

const ERRORS: Record<string, string> = {
  BAD_HASH: 'O ficheiro descarregado não é válido. Tenta outra vez.',
  NETWORK: 'Não foi possível descarregar. Verifica a internet e tenta outra vez.',
  NO_HASH: 'Esta versão não tem o código de verificação. Descarrega-a pela página.',
  BAD_URL: 'O ficheiro não veio das Releases do Cesto. Descarrega-o pela página.',
  BAD_APK: 'O ficheiro não é uma versão válida do Cesto.',
  NO_PERMISSION: 'Falta autorizar a instalação de apps.',
  NO_INSTALLER: 'Não foi possível abrir o instalador. Descarrega pela página.',
  NOT_READY: 'Descarrega a versão outra vez.',
  BUSY: 'Já está a descarregar.',
};

const readNum = (k: string): number | null => {
  const n = Number(localStorage.getItem(k));
  return localStorage.getItem(k) && Number.isFinite(n) ? n : null;
};

/**
 * Aviso de nova versão. No APK: consulta as Releases do GitHub (API pública, sem token) ao abrir
 * e ao voltar do segundo plano, no máximo a cada 6 h; erros em silêncio. Na web (PWA): avisa
 * quando o service worker tem uma versão nova pronta e oferece recarregar.
 */
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly sw = inject(SwUpdate, { optional: true });

  readonly native = Capacitor.isNativePlatform();
  readonly installed = signal<Installed | null>(null);
  readonly release = signal<ReleaseInfo | null>(this.cachedRelease());
  readonly dismissed = signal<string | null>(localStorage.getItem(K_DISMISSED));
  readonly checking = signal(false);
  /** Resultado da última verificação pedida à mão (Conta > Sobre). */
  readonly status = signal<'nunca' | 'atual' | 'nova' | 'erro'>('nunca');
  readonly lastCheck = signal<number | null>(readNum(K_LAST));
  readonly flow = signal<Flow>(IDLE);
  /** Web: há uma versão nova da app pronta no service worker. */
  readonly swReady = signal(false);
  readonly swDismissed = signal(false);

  /** APK com versão maior publicada (mesmo que adiada). */
  readonly available = computed(() => {
    const r = this.release();
    const i = this.installed();
    return r && i && isNewer(r.version, i.version) ? r : null;
  });
  /** Aviso no topo: versão maior e não adiada. */
  readonly banner = computed(() => bannerFor(this.release(), this.installed()?.version ?? null, this.dismissed()));
  /** Modo APK (no telemóvel, ou o modo de teste no browser). */
  readonly apkMode = computed(() => !!this.installed());

  private started = false;
  private progress: PluginListenerHandle | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.progress?.remove());
  }

  /** Chamado uma vez ao arrancar a app. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.installed.set(await this.readInstalled());
    if (this.installed()) void this.check(false);
    if (this.sw?.isEnabled) {
      this.sw.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') this.swReady.set(true);
      });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (this.installed()) void this.check(false);
      if (this.sw?.isEnabled) void this.sw.checkForUpdate().catch(() => undefined);
    });
  }

  private async readInstalled(): Promise<Installed | null> {
    if (this.native) {
      try {
        const { App } = await import('@capacitor/app');
        const i = await App.getInfo();
        const code = Number(i.build);
        return { version: i.version, build: i.build, builtAt: Number.isFinite(code) && code > 20_000_000 ? new Date(code * 60_000).toISOString() : null };
      } catch {
        return null;
      }
    }
    const test = localStorage.getItem(K_TEST_INSTALLED);
    return test ? { version: test, build: 'teste', builtAt: null } : null;
  }

  /** Data da build web (ngsw.json), para Conta > Sobre. */
  async webBuildDate(): Promise<string | null> {
    try {
      const r = await fetch('ngsw.json', { cache: 'no-cache' });
      const j = (await r.json()) as { timestamp?: number };
      return j.timestamp ? new Date(j.timestamp).toISOString() : null;
    } catch {
      return null;
    }
  }

  private cachedRelease(): ReleaseInfo | null {
    try {
      return JSON.parse(localStorage.getItem(K_RELEASE) ?? 'null') as ReleaseInfo | null;
    } catch {
      return null;
    }
  }

  /** Consulta as Releases. `force` = botão "Verificar atualizações" (ignora as 6 h e mostra o resultado). */
  async check(force: boolean): Promise<void> {
    if (!this.installed() || this.checking()) return;
    if (!force && !shouldCheck(this.lastCheck(), Date.now())) return;
    this.checking.set(true);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' }, signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rel = readRelease(await r.json());
      if (!rel) throw new Error('release inválida');
      const now = Date.now();
      localStorage.setItem(K_LAST, String(now));
      this.lastCheck.set(now);
      localStorage.setItem(K_RELEASE, JSON.stringify(rel));
      this.release.set(rel);
      this.status.set(this.available() ? 'nova' : 'atual');
    } catch {
      // sem internet, limite da API, resposta estranha: em silêncio (só o botão mostra "não foi possível")
      this.status.set('erro');
    } finally {
      clearTimeout(t);
      this.checking.set(false);
    }
  }

  /** "Mais tarde": esconde o aviso desta versão (continua em Conta > Sobre). */
  later(): void {
    const v = this.release()?.version;
    if (!v) return;
    localStorage.setItem(K_DISMISSED, v);
    this.dismissed.set(v);
  }

  openPage(): void {
    const url = this.release()?.pageUrl ?? RELEASES_PAGE;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  closeFlow(): void {
    if (this.flow().phase === 'downloading') return;
    this.flow.set(IDLE);
  }

  /** "Atualizar": autorização → descarregar (com progresso) → verificar → instalador do Android. */
  async update(): Promise<void> {
    const rel = this.available();
    if (!rel) return;
    if (!this.native) {
      this.flow.set({ phase: 'error', percent: 0, message: 'No browser não há instalação: descarrega o APK pela página.', fallback: true });
      return;
    }
    if (!rel.apkUrl || !rel.shaUrl) {
      this.flow.set({ phase: 'error', percent: 0, message: 'Esta versão ainda não tem o ficheiro da app. Vê a página de descarga.', fallback: true });
      return;
    }
    try {
      if (!(await Updater.canInstall()).allowed) {
        this.flow.set({ phase: 'permission', percent: 0, message: '', fallback: false });
        return;
      }
    } catch {
      this.flow.set({ phase: 'error', percent: 0, message: 'Não foi possível preparar a atualização.', fallback: true });
      return;
    }
    await this.download(rel);
  }

  /** Passo da autorização "Instalar apps desconhecidas". */
  async grant(): Promise<void> {
    try {
      const { allowed } = await Updater.openInstallSettings();
      const rel = this.available();
      if (allowed && rel) await this.download(rel);
      else this.flow.set({ phase: 'permission', percent: 0, message: 'Ainda não está autorizado. Liga "Permitir desta fonte" para o Cesto.', fallback: false });
    } catch {
      this.flow.set({ phase: 'error', percent: 0, message: 'Não foi possível abrir as definições.', fallback: true });
    }
  }

  private async download(rel: ReleaseInfo): Promise<void> {
    this.flow.set({ phase: 'downloading', percent: 0, message: '', fallback: false });
    await this.progress?.remove();
    this.progress = await Updater.addListener('progress', (p) => {
      if (this.flow().phase === 'downloading') this.flow.update((f) => ({ ...f, percent: Math.max(0, Math.min(100, p.percent)) }));
    });
    try {
      await Updater.download({ url: rel.apkUrl!, shaUrl: rel.shaUrl! });
      this.flow.set({ phase: 'opening', percent: 100, message: '', fallback: false });
      await Updater.install();
      this.flow.set({ phase: 'done', percent: 100, message: '', fallback: false });
    } catch (e) {
      const code = String((e as { code?: unknown })?.code ?? '');
      if (code === 'CANCELLED') this.flow.set(IDLE);
      else this.flow.set({ phase: 'error', percent: 0, message: ERRORS[code] ?? 'Não foi possível atualizar. Tenta outra vez.', fallback: code !== 'NETWORK' && code !== 'BUSY' });
    } finally {
      await this.progress?.remove();
      this.progress = null;
    }
  }

  async cancel(): Promise<void> {
    await Updater.cancel().catch(() => undefined);
    this.flow.set(IDLE);
  }

  /** Web: ativa a versão nova do service worker e recarrega. */
  async reloadWeb(): Promise<void> {
    try {
      await this.sw?.activateUpdate();
    } finally {
      document.location.reload();
    }
  }
}
