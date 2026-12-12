/**
 * Corre os scrapers e escreve public/data/index.json + public/data/<loja>.json.
 * Uma loja que falha mantém o último ficheiro válido e regista o erro.
 *
 *   npm run scrape                      # todas
 *   npm run scrape -- --only aldi,lidl  # só algumas
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DataIndex, Offer, StoreFile, StoreIndexEntry } from '../../shared/offer';
import { isoDate, type StoreScraper } from './build-offer';
import { scrapers, unavailableStores } from './stores';

const ROOT = join(import.meta.dirname, '..', '..');
const DATA_DIR = join(ROOT, 'public', 'data');
const LOG_DIR = join(ROOT, 'scraper', '.logs');
const MIN_OFFERS = 20;
const STALE_DAYS = 8;
mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

const onlyArg = process.argv.indexOf('--only');
const only = onlyArg > 0 ? new Set(process.argv[onlyArg + 1]!.split(',')) : null;

function log(msg: string) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  appendFileSync(join(LOG_DIR, `${isoDate(new Date())}.log`), line + '\n');
}

function readJson<T>(file: string): T | null {
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
  } catch {
    return null;
  }
}

/** Validação mínima: nada de dados absurdos a substituir dados bons. */
export function validate(offers: Offer[]): { ok: Offer[]; problem: string | null } {
  const today = isoDate(new Date());
  const ok = offers.filter((o) => o.price > 0 && o.price < 5000 && o.validTo >= today && o.name.length > 1);
  if (ok.length < MIN_OFFERS) return { ok, problem: `só ${ok.length} ofertas válidas (mínimo ${MIN_OFFERS})` };
  return { ok, problem: null };
}

function range(offers: Offer[]): { from: string | null; to: string | null } {
  if (offers.length === 0) return { from: null, to: null };
  // validade "típica": a data de fim mais comum (o folheto semanal), não a mais distante
  const ends = new Map<string, number>();
  for (const o of offers) ends.set(o.validTo, (ends.get(o.validTo) ?? 0) + 1);
  const to = [...ends.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const from = offers.map((o) => o.validFrom).sort()[0]!;
  return { from, to };
}

function statusOf(e: StoreIndexEntry, offers: Offer[] | null): StoreIndexEntry['status'] {
  if (!e.updatedAt || !offers) return 'indisponivel';
  const today = isoDate(new Date());
  const age = (Date.now() - Date.parse(e.updatedAt)) / 86400_000;
  if (age > STALE_DAYS || !offers.some((o) => o.validTo >= today)) return 'desatualizada';
  return 'ok';
}

async function runOne(s: StoreScraper, prev: StoreIndexEntry | undefined): Promise<StoreIndexEntry> {
  const file = `${s.id}.json`;
  const now = new Date().toISOString();
  const entry: StoreIndexEntry = prev ?? {
    id: s.id, name: s.name, updatedAt: null, lastAttemptAt: null, lastError: null,
    status: 'indisponivel', offerCount: 0, validFrom: null, validTo: null, file: null, cardName: s.cardName,
  };
  entry.name = s.name;
  entry.cardName = s.cardName;
  entry.lastAttemptAt = now;
  const t0 = Date.now();
  try {
    const raw = await s.fetchOffers();
    const { ok, problem } = validate(raw);
    if (problem) throw new Error(problem);
    const data: StoreFile = { storeId: s.id, name: s.name, updatedAt: now, offers: ok };
    writeFileSync(join(DATA_DIR, file), JSON.stringify(data));
    const r = range(ok);
    Object.assign(entry, { updatedAt: now, lastError: null, offerCount: ok.length, validFrom: r.from, validTo: r.to, file });
    log(`${s.name}: ${ok.length} ofertas (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  } catch (e) {
    entry.lastError = (e as Error).message.slice(0, 300);
    log(`${s.name}: FALHOU — ${entry.lastError}. Mantidos os dados de ${entry.updatedAt ?? 'nunca'}.`);
  }
  return entry;
}

const indexFile = join(DATA_DIR, 'index.json');
const prevIndex = readJson<DataIndex>(indexFile);
const prevById = new Map((prevIndex?.stores ?? []).map((e) => [e.id, e]));
const selected = scrapers.filter((s) => !only || only.has(s.id));
log(`A recolher: ${selected.map((s) => s.name).join(', ')}`);

// Lojas em paralelo (domínios diferentes); dentro de cada domínio o ritmo é 1 pedido/s.
const results = await Promise.all(selected.map((s) => runOne(s, prevById.get(s.id))));
const byId = new Map(results.map((e) => [e.id, e]));

// O índice é reconstruído a partir dos ficheiros de cada loja (fonte de verdade),
// para que corridas parciais ou em paralelo não percam lojas.
const latestIndex = readJson<DataIndex>(indexFile);
const latestById = new Map((latestIndex?.stores ?? []).map((e) => [e.id, e]));
const stores: StoreIndexEntry[] = [];
for (const s of scrapers) {
  const e: StoreIndexEntry = byId.get(s.id) ?? latestById.get(s.id) ?? prevById.get(s.id) ?? {
    id: s.id, name: s.name, updatedAt: null, lastAttemptAt: null, lastError: null,
    status: 'indisponivel', offerCount: 0, validFrom: null, validTo: null, file: null, cardName: s.cardName,
  };
  const data = readJson<StoreFile>(join(DATA_DIR, `${s.id}.json`));
  if (data) {
    const r = range(data.offers);
    Object.assign(e, { file: `${s.id}.json`, updatedAt: data.updatedAt, offerCount: data.offers.length, validFrom: r.from, validTo: r.to });
    // dados gravados depois da última tentativa falhada (ex.: outra corrida em paralelo): o erro já não vale
    if (e.lastError && e.lastAttemptAt && data.updatedAt && data.updatedAt >= e.lastAttemptAt) {
      e.lastError = null;
      e.lastAttemptAt = data.updatedAt;
    }
  }
  e.status = statusOf(e, data?.offers ?? null);
  stores.push(e);
}
for (const u of unavailableStores) {
  stores.push({
    id: u.id, name: u.name, updatedAt: null, lastAttemptAt: null, lastError: null, status: 'indisponivel',
    offerCount: 0, validFrom: null, validTo: null, file: null, cardName: null, note: u.note,
  });
}
const index: DataIndex = { generatedAt: new Date().toISOString(), stores };
writeFileSync(indexFile, JSON.stringify(index, null, 2));

// Resumo + 5 exemplos por loja
for (const e of stores.filter((x) => x.file)) {
  const data = readJson<StoreFile>(join(DATA_DIR, e.file!));
  console.log(`\n== ${e.name}: ${e.offerCount} ofertas · ${e.status}${e.lastError ? ' · erro: ' + e.lastError : ''}`);
  const all = data?.offers ?? [];
  const withBefore = all.filter((o) => o.priceBefore);
  const sample = (withBefore.length >= 5 ? withBefore : all).slice(0, 5);
  for (const o of sample) {
    const before = o.priceBefore ? ` (antes ${o.priceBefore.toFixed(2)})` : '';
    console.log(`   ${o.name}${o.brand ? ' · ' + o.brand : ''} · ${o.quantityValue ?? '?'} ${o.unit ?? ''} · ${o.price.toFixed(2)} €${before} · até ${o.validTo}`);
  }
}
const failed = results.filter((r) => r.lastError);
process.exit(failed.length === results.length && results.length > 0 ? 1 : 0);
