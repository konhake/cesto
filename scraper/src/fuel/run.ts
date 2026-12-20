/**
 * Preços dos combustíveis do portal oficial da DGEG (precoscombustiveis.dgeg.gov.pt).
 * Escreve public/data/fuel/index.json + stations.json. Se algo falhar, mantém o último
 * ficheiro válido e regista o erro no índice.
 *
 *   npm run scrape:fuel
 *
 * Reutilização permitida pela DGEG, indicando a fonte e a data-hora de atualização dos preços.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  FUEL_TYPES,
  type DgegRecord,
  type FuelIndex,
  type FuelType,
  type StationsFile,
  buildStations,
  compactStation,
  districtsOf,
} from '../../../shared/fuel';
import { getJson } from '../http';

const API = 'https://precoscombustiveis.dgeg.gov.pt/api/PrecoComb';
const ROOT = join(import.meta.dirname, '..', '..', '..');
const OUT = join(ROOT, 'public', 'data', 'fuel');
const LOG_DIR = join(ROOT, 'scraper', '.logs');
/** Abaixo disto, algo correu mal (a DGEG tem ~3100 postos no continente). */
const MIN_STATIONS = 2000;
mkdirSync(OUT, { recursive: true });
mkdirSync(LOG_DIR, { recursive: true });

function log(msg: string): void {
  const line = `[${new Date().toISOString()}] combustíveis: ${msg}`;
  console.log(line);
  appendFileSync(join(LOG_DIR, `${new Date().toISOString().slice(0, 10)}.log`), line + '\n');
}

function readIndex(): FuelIndex | null {
  const f = join(OUT, 'index.json');
  try {
    return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as FuelIndex) : null;
  } catch {
    return null;
  }
}

interface DgegResponse<T> {
  status: boolean;
  mensagem: string;
  resultado: T;
}

async function fetchFuel(dgeg: number): Promise<DgegRecord[]> {
  const url = `${API}/PesquisarPostos?idsTiposComb=${dgeg}&qtdPorPagina=6000&pagina=1`;
  const r = await getJson<DgegResponse<DgegRecord[]>>(url, { ttlMs: 0 });
  if (!r.status || !Array.isArray(r.resultado)) throw new Error(`resposta inválida (${r.mensagem})`);
  return r.resultado;
}

async function main(): Promise<void> {
  const started = new Date().toISOString();
  const prev = readIndex();
  try {
    const byFuel: Partial<Record<FuelType, DgegRecord[]>> = {};
    for (const f of FUEL_TYPES) {
      byFuel[f.id] = await fetchFuel(f.dgeg);
      log(`${f.label}: ${byFuel[f.id]!.length} postos`);
    }
    const { stations, brandRaw, dropped } = buildStations(byFuel);
    if (stations.length < MIN_STATIONS) throw new Error(`só ${stations.length} postos (mínimo ${MIN_STATIONS})`);
    stations.sort((a, b) => Number(a.id) - Number(b.id));

    const fuelCounts: FuelIndex['fuelCounts'] = {};
    for (const f of FUEL_TYPES) fuelCounts[f.id] = stations.filter((s) => s.prices[f.id]).length;
    const brandCounts: Record<string, number> = {};
    for (const s of stations) brandCounts[s.brandGroup] = (brandCounts[s.brandGroup] ?? 0) + 1;

    const file: StationsFile = { v: 1, generatedAt: started, stations: stations.map((s) => compactStation(s, brandRaw.get(s.id) ?? s.brand)) };
    const index: FuelIndex = {
      generatedAt: started,
      lastAttemptAt: started,
      lastError: null,
      source: { name: 'DGEG — Preços dos Combustíveis Online', url: 'https://precoscombustiveis.dgeg.gov.pt' },
      file: 'stations.json',
      stationCount: stations.length,
      fuelCounts,
      brandCounts: Object.fromEntries(Object.entries(brandCounts).sort((a, b) => b[1] - a[1])),
      districts: districtsOf(stations),
    };
    writeFileSync(join(OUT, 'stations.json'), JSON.stringify(file));
    writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n');
    const kb = Math.round(JSON.stringify(file).length / 1024);
    log(`${stations.length} postos, ${dropped} preços descartados, stations.json ${kb} KB`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    log(`FALHOU: ${msg}. Mantém os dados anteriores.`);
    if (prev) writeFileSync(join(OUT, 'index.json'), JSON.stringify({ ...prev, lastAttemptAt: started, lastError: msg }, null, 2) + '\n');
    process.exitCode = prev ? 0 : 1;
  }
}

await main();
