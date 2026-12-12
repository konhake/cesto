/**
 * HTTP "educado": robots.txt, 1 pedido/s por domínio, User-Agent identificável, cache em disco.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const USER_AGENT = 'Mozilla/5.0 (compatible; CestoBot/0.1; comparador de folhetos para uso pessoal, nao comercial)';
const MIN_INTERVAL_MS = 1000;
/** Alguns sites limitam mais: intervalo mínimo por domínio (ms). */
const HOST_INTERVAL_MS: Record<string, number> = {
  'www.lidl.pt': 20000, // a API de pesquisa recusa (401) com pedidos seguidos; 1 pedido a cada 20 s
};
const ROOT = join(import.meta.dirname, '..');
export const CACHE_DIR = join(ROOT, '.cache');
const HTTP_CACHE = join(CACHE_DIR, 'http');
mkdirSync(HTTP_CACHE, { recursive: true });

export class RobotsDisallowedError extends Error {
  constructor(url: string) {
    super(`Proibido pelo robots.txt: ${url}`);
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    url: string,
  ) {
    super(`HTTP ${status} em ${url}`);
  }
}

// ---------- rate limit por domínio ----------
const nextSlot = new Map<string, number>();
async function waitTurn(host: string): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, slot + (HOST_INTERVAL_MS[host] ?? MIN_INTERVAL_MS));
  if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
}

// ---------- robots.txt ----------
interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}
const robotsCache = new Map<string, Promise<Rule[]>>();

/** Faz parse das regras que se aplicam ao nosso bot (grupo "CestoBot" ou, se não houver, "*"). */
export function parseRobots(txt: string, agent = 'cestobot'): Rule[] {
  const groups: Array<{ agents: string[]; rules: Rule[] }> = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current || (key !== 'allow' && key !== 'disallow')) continue;
    if (key === 'disallow' && value === '') continue; // "Disallow:" vazio = tudo permitido
    const path = value.replace(/^https?:\/\/[^/]+/, '');
    const re = '^' + path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
    current.rules.push({ allow: key === 'allow', pattern: new RegExp(re.endsWith('$') ? re : re), length: path.length });
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  const star = groups.find((g) => g.agents.includes('*'));
  return (mine ?? star)?.rules ?? [];
}

export function isAllowed(rules: Rule[], pathAndQuery: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    if (r.pattern.test(pathAndQuery) && (!best || r.length > best.length || (r.length === best.length && r.allow))) best = r;
  }
  return best ? best.allow : true;
}

async function robotsFor(origin: string): Promise<Rule[]> {
  let p = robotsCache.get(origin);
  if (!p) {
    p = (async () => {
      const cached = readCache(`${origin}/robots.txt`, 24 * 3600_000);
      let txt = cached;
      if (txt == null) {
        await waitTurn(new URL(origin).host);
        try {
          const r = await fetch(`${origin}/robots.txt`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
          // 4xx = sem robots.txt (tudo permitido); 5xx/erro = por prudência, proibido
          txt = r.ok ? await r.text() : r.status >= 500 ? 'User-agent: *\nDisallow: /' : '';
        } catch {
          txt = 'User-agent: *\nDisallow: /';
        }
        writeCache(`${origin}/robots.txt`, txt);
      }
      return parseRobots(txt);
    })();
    robotsCache.set(origin, p);
  }
  return p;
}

// ---------- cache em disco ----------
function cachePath(url: string): string {
  return join(HTTP_CACHE, createHash('sha1').update(url).digest('hex') + '.txt');
}
function readCache(url: string, ttlMs: number): string | null {
  if (ttlMs <= 0) return null;
  const f = cachePath(url);
  if (!existsSync(f)) return null;
  const raw = readFileSync(f, 'utf8');
  const nl = raw.indexOf('\n');
  const ts = Number(raw.slice(0, nl));
  if (!(Date.now() - ts < ttlMs)) return null;
  return raw.slice(nl + 1);
}
function writeCache(url: string, body: string): void {
  writeFileSync(cachePath(url), `${Date.now()}\n${body}`);
}

/** TTL por defeito da cache HTTP (min). Útil em desenvolvimento: CESTO_CACHE_MIN=120 */
const DEFAULT_TTL_MS = Number(process.env['CESTO_CACHE_MIN'] ?? 0) * 60_000;

export interface GetOptions {
  /** Tempo de vida na cache (ms). 0 = sem cache. */
  ttlMs?: number;
  accept?: string;
  /** Não verificar robots.txt (só para recursos estáticos ligados pela própria página, ex.: CDN de imagens/JSON do visualizador). */
  skipRobots?: boolean;
  retries?: number;
}

let requestCount = 0;
export function requestsMade(): number {
  return requestCount;
}

export async function getText(url: string, opts: GetOptions = {}): Promise<string> {
  const ttl = opts.ttlMs ?? DEFAULT_TTL_MS;
  const cached = readCache(url, ttl);
  if (cached != null) return cached;
  const u = new URL(url);
  if (!opts.skipRobots) {
    const rules = await robotsFor(u.origin);
    if (!isAllowed(rules, u.pathname + u.search)) throw new RobotsDisallowedError(url);
  }
  const retries = opts.retries ?? 3;
  for (let attempt = 0; ; attempt++) {
    await waitTurn(u.host);
    requestCount++;
    try {
      const r = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'pt-PT,pt;q=0.9',
          Accept: opts.accept ?? 'text/html,application/json;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(45_000),
      });
      if (r.status === 429 || r.status === 401 || r.status === 403 || r.status >= 500) throw new HttpError(r.status, url);
      if (!r.ok) {
        const e = new HttpError(r.status, url);
        (e as HttpError & { final?: boolean }).final = true;
        throw e;
      }
      const body = await r.text();
      if (ttl > 0) writeCache(url, body);
      return body;
    } catch (e) {
      if ((e as { final?: boolean }).final || attempt >= retries) throw e;
      // 401/403/429: o site pede para abrandar → esperar mais (30 s, 60 s, 90 s)
      const status = (e as HttpError).status;
      const wait = status === 401 || status === 403 || status === 429 ? 30_000 : 10_000;
      await new Promise((res) => setTimeout(res, wait * (attempt + 1)));
    }
  }
}

export async function getJson<T>(url: string, opts: GetOptions = {}): Promise<T> {
  return JSON.parse(await getText(url, { accept: 'application/json', ...opts })) as T;
}

/** Corre tarefas com concorrência limitada (o rate limit por domínio continua a aplicar-se). */
export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!, idx);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Descarrega um ficheiro binário (ex.: PDF de folheto) para a cache em disco e devolve o caminho.
 * Usa as mesmas regras (robots.txt, ritmo por domínio). Por omissão fica 14 dias em cache:
 * cada folheto tem um URL próprio, por isso não muda.
 */
export async function getFile(url: string, opts: { ttlMs?: number; ext?: string } = {}): Promise<string> {
  const ttl = opts.ttlMs ?? 14 * 24 * 3600_000;
  const dir = join(CACHE_DIR, 'files');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, createHash('sha1').update(url).digest('hex') + (opts.ext ?? ''));
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < ttl) return file;
  const u = new URL(url);
  const rules = await robotsFor(u.origin);
  if (!isAllowed(rules, u.pathname + u.search)) throw new RobotsDisallowedError(url);
  for (let attempt = 0; ; attempt++) {
    await waitTurn(u.host);
    requestCount++;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow', signal: AbortSignal.timeout(600_000) });
      if (!r.ok) throw new HttpError(r.status, url);
      writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      return file;
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((res) => setTimeout(res, 15_000 * (attempt + 1)));
    }
  }
}
