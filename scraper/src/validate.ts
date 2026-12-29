/**
 * Valida public/data/** antes de publicar (esquema, tamanhos, preços, URLs https, sem HTML).
 * Uso: npx tsx scraper/src/validate.ts [--restore]
 *   --restore: um ficheiro anómalo volta à versão do último commit (o último JSON bom) em vez de seguir.
 * Sai com erro se, no fim, ainda houver ficheiros maus.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_BYTES, validateFuelIndex, validateIndex, validatePartnerships, validateStations, validateStoreFile } from '../../shared/data-schema';

const ROOT = join(import.meta.dirname, '..', '..');
const DATA = join(ROOT, 'public', 'data');
const restore = process.argv.includes('--restore');

type Check = { file: string; max: number; run: (v: unknown) => string[] };

function checks(): Check[] {
  const list: Check[] = [{ file: 'index.json', max: MAX_BYTES.index, run: validateIndex }];
  try {
    const idx = JSON.parse(readFileSync(join(DATA, 'index.json'), 'utf8')) as { stores?: { id: string; file: string | null }[] };
    for (const s of idx.stores ?? []) {
      if (s.file && /^[a-z0-9-]+\.json$/.test(s.file)) list.push({ file: s.file, max: MAX_BYTES.store, run: (v) => validateStoreFile(v, s.id) });
    }
  } catch {
    // o index.json mau é apanhado na sua própria verificação
  }
  list.push(
    { file: 'fuel/index.json', max: MAX_BYTES.fuelIndex, run: validateFuelIndex },
    { file: 'fuel/stations.json', max: MAX_BYTES.stations, run: validateStations },
    { file: 'fuel/partnerships.json', max: MAX_BYTES.partnerships, run: validatePartnerships },
  );
  return list;
}

function problems(c: Check): string[] {
  const path = join(DATA, c.file);
  if (!existsSync(path)) return ['não existe'];
  const size = statSync(path).size;
  if (size > c.max) return [`tamanho absurdo: ${size} bytes (máximo ${c.max})`];
  let v: unknown;
  try {
    v = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    return [`JSON inválido: ${(e as Error).message.slice(0, 120)}`];
  }
  return c.run(v);
}

let bad = 0;
for (const c of checks()) {
  let p = problems(c);
  if (p.length && restore) {
    console.warn(`✗ ${c.file}: ${p.slice(0, 5).join(' · ')}`);
    try {
      execFileSync('git', ['checkout', 'HEAD', '--', `public/data/${c.file}`], { cwd: ROOT, stdio: 'pipe' });
      p = problems(c);
      console.warn(p.length ? `  reposto, mas o anterior também falha` : `  reposto o último ficheiro bom (commit anterior)`);
    } catch {
      console.warn('  sem versão anterior no git');
    }
  }
  if (p.length) {
    bad++;
    console.error(`✗ ${c.file}: ${p.slice(0, 10).join(' · ')}`);
  } else {
    console.log(`✓ ${c.file}`);
  }
}
if (bad) {
  console.error(`\n${bad} ficheiro(s) com problemas: não publicar.`);
  process.exit(1);
}
console.log('\nDados válidos.');
