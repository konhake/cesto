// Gera os splash.png (Android < 12) com o cesto vazio do ecrã de loading (src/index.html),
// à mesma escala (158 dp) e centrado, sobre o fundo claro/escuro. Uso: node scripts/splash.mjs
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const RES = join(import.meta.dirname, '..', 'android', 'app', 'src', 'main', 'res');
const html = await readFile(join(import.meta.dirname, '..', 'src', 'index.html'), 'utf8');
// o cesto vazio = svg.tras (asa + parede de trás) + svg.frente (corpo, ripas, bordo), sem os itens
const parte = (cls) => html.match(new RegExp(`<svg class="${cls}" viewBox="0 0 240 232">([\\s\\S]*?)<\\/svg>`))[1];
const svg = `<svg viewBox="0 0 240 232">${parte('tras')}${parte('frente')}</svg>`;
const css = html.match(/\.k-corpo[\s\S]*?k-ripa \{[^}]*\}\s*\n[^\n]*\n[^\n]*\n/)[0];
const DENS = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const browser = await chromium.launch();
for (const dir of readdirSync(RES).filter((d) => d.startsWith('drawable'))) {
  const file = join(RES, dir, 'splash.png');
  let buf;
  try { buf = await readFile(file); } catch { continue; }
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  const dark = dir.includes('night');
  const d = DENS[dir.split('-').find((p) => p in DENS)] ?? 1;
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<!doctype html><html class="${dark ? 'ion-palette-dark' : ''}"><style>
    html,body{margin:0;height:100%;background:${dark ? '#0e1311' : '#eef1ed'}}
    body{display:flex;align-items:center;justify-content:center}
    svg{width:${158 * d}px;height:${153 * d}px;overflow:visible}${css}</style><body>${svg}</body></html>`);
  await writeFile(file, await page.screenshot({ type: 'png' }));
  await page.close();
  console.log(`${dir}/splash.png ${w}x${h} (${d}x${dark ? ', escuro' : ''})`);
}
await browser.close();
