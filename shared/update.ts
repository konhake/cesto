/**
 * Aviso de nova versão (APK nas Releases do GitHub): lógica pura, sem Angular nem Capacitor,
 * para testar à parte. A app consulta a API pública do GitHub (sem token) e só avisa se a versão
 * publicada for MAIOR do que a instalada.
 */

export const UPDATE_REPO = 'konhake/cesto';
export const RELEASES_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${UPDATE_REPO}/releases/latest`;
export const APK_NAME = 'cesto.apk';
export const SHA_NAME = 'cesto.apk.sha256';
/** No máximo uma consulta a cada 6 horas (abrir a app e voltar do segundo plano). */
export const CHECK_EVERY_MS = 6 * 3600_000;

export interface Version {
  major: number;
  minor: number;
  patch: number;
  /** "beta.2" em 1.5.0-beta.2; vazio numa versão final. */
  pre: string[];
}

/** "v1.10.0", "1.10", "1.10.0-beta.1" → Version; null se não for uma versão. */
export function parseVersion(raw: string | null | undefined): Version | null {
  const m = /^\s*v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(raw ?? '');
  if (!m) return null;
  return { major: +m[1]!, minor: +(m[2] ?? 0), patch: +(m[3] ?? 0), pre: m[4] ? m[4].split('.') : [] };
}

/** <0 se a < b, 0 se iguais, >0 se a > b (regras do semver; uma pré-versão é menor que a final). */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return 0;
  for (const k of ['major', 'minor', 'patch'] as const) if (x[k] !== y[k]) return x[k] - y[k];
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? -1 : 0) - (y.pre.length ? -1 : 0);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn && +p !== +q) return +p - +q;
    if (pn !== qn) return pn ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

export const isNewer = (candidate: string, installed: string) => !!parseVersion(candidate) && !!parseVersion(installed) && compareVersions(candidate, installed) > 0;

/** Pode consultar outra vez? (passaram 6 h desde a última consulta, ou nunca consultou) */
export function shouldCheck(lastCheck: number | null, now: number, every = CHECK_EVERY_MS): boolean {
  return lastCheck == null || !Number.isFinite(lastCheck) || now - lastCheck >= every || now < lastCheck;
}

/**
 * O APK só se descarrega das Releases deste repositório, por https:
 * https://github.com/konhake/cesto/releases/download/vX.Y.Z/cesto.apk (o GitHub redireciona depois
 * para o armazenamento dele; o plugin nativo confere cada salto com `isAllowedRedirect`).
 */
export function isAllowedApkUrl(url: string, repo = UPDATE_REPO, file = APK_NAME): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hostname !== 'github.com' || u.username || u.password || u.port) return false;
    const re = new RegExp(`^/${repo.replace('/', '\\/')}/releases/download/v\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?/${file.replace('.', '\\.')}$`);
    return re.test(u.pathname);
  } catch {
    return false;
  }
}

/** Saltos de redirecionamento aceites ao descarregar (o GitHub guarda os ficheiros nestes anfitriões). */
export const ALLOWED_DOWNLOAD_HOSTS = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];

export function isAllowedRedirect(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && ALLOWED_DOWNLOAD_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/** Conteúdo de cesto.apk.sha256 ("<64 hex>  cesto.apk" ou só o hash) → hash em minúsculas, ou null. */
export function parseSha256File(text: string): string | null {
  const m = /^\s*([0-9a-fA-F]{64})(?:\s+\*?[\w.-]+)?\s*$/.exec(text.split(/\r?\n/).find((l) => l.trim()) ?? '');
  return m ? m[1]!.toLowerCase() : null;
}

export interface ReleaseInfo {
  version: string;
  /** Primeira linha útil das notas, curta, para o aviso. */
  summary: string;
  notes: string;
  pageUrl: string;
  apkUrl: string | null;
  shaUrl: string | null;
  publishedAt: string | null;
}

interface GhAsset {
  name?: unknown;
  browser_download_url?: unknown;
}

/** Resposta de /releases/latest → ReleaseInfo (null se não for uma release válida, rascunho ou pré-versão). */
export function readRelease(json: unknown, repo = UPDATE_REPO): ReleaseInfo | null {
  if (typeof json !== 'object' || json === null) return null;
  const r = json as Record<string, unknown>;
  if (r['draft'] === true || r['prerelease'] === true) return null;
  const tag = typeof r['tag_name'] === 'string' ? r['tag_name'] : '';
  const v = parseVersion(tag);
  if (!v || !/^v?\d+\.\d+\.\d+/.test(tag)) return null;
  const version = tag.replace(/^v/, '');
  const assets = Array.isArray(r['assets']) ? (r['assets'] as GhAsset[]) : [];
  const url = (name: string) => {
    const a = assets.find((x) => x?.name === name);
    const u = typeof a?.browser_download_url === 'string' ? a.browser_download_url : null;
    return u && isAllowedApkUrl(u, repo, name) ? u : null;
  };
  const notes = typeof r['body'] === 'string' ? r['body'].slice(0, 4000) : '';
  const page = typeof r['html_url'] === 'string' && r['html_url'].startsWith(`https://github.com/${repo}/releases/`) ? r['html_url'] : RELEASES_PAGE;
  return {
    version,
    summary: summarize(notes),
    notes,
    pageUrl: page,
    apkUrl: url(APK_NAME),
    shaUrl: url(SHA_NAME),
    publishedAt: typeof r['published_at'] === 'string' ? r['published_at'] : null,
  };
}

/** Primeira frase/linha das notas, sem markdown, até 120 caracteres. */
export function summarize(notes: string, max = 120): string {
  const line =
    notes
      .split(/\r?\n/)
      .map((l) => l.replace(/^[#>*\-\s]+/, '').replace(/[*_`]/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim())
      .find((l) => l.length > 0) ?? '';
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** O que mostrar ao abrir: aviso só se houver versão maior e a pessoa não a tiver adiado. */
export function bannerFor(release: ReleaseInfo | null, installed: string | null, dismissed: string | null): ReleaseInfo | null {
  if (!release || !installed || !isNewer(release.version, installed)) return null;
  if (dismissed && compareVersions(dismissed, release.version) === 0) return null;
  return release;
}
