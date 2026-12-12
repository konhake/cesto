// Lidl — plano B: ler o PDF do folheto (texto com posições, via pdfjs-dist).
// Cada produto no PDF é um bloco alinhado à esquerda: marca/nome (letra ~10), embalagem e
// €/kg (~8) e o nº de artigo (~6). O preço grande (~45) fica à direita, na mesma linha de
// base do nº; por cima do preço ficam o preço antigo, o desconto e o selo "Com Lidl Plus".
import { readFileSync } from 'node:fs';
import { isoFromDayMonth } from '../build-offer';

export interface PdfItem {
  x: number;
  /** Distância ao topo da página. */
  y: number;
  size: number;
  str: string;
}

export interface PdfProduct {
  nameLines: string[];
  info: string[];
  price: number;
  oldPrice: number | null;
  discountPct: number | null;
  lidlPlus: boolean;
  /** O preço antigo é o PVPR (recomendado pela marca), não o preço anterior da loja. */
  pvpr: boolean;
  labels: string[];
}

const ANCHOR = /^n[º°o]\s*\d/i;
const PRICE = /^\d{1,3}[.,]\d{2}$/;
const BIG = 28;

export function parseLidlPage(items: readonly PdfItem[]): PdfProduct[] {
  const text = items.filter((i) => i.str.trim());
  const anchors = text.filter((i) => i.size <= 7.5 && ANCHOR.test(i.str.trim()));
  const prices = text.filter((i) => i.size >= BIG && PRICE.test(i.str.trim()));

  // Emparelhar âncora ↔ preço, os pares mais próximos primeiro. Dois layouts:
  //  - preço à direita, na mesma linha de base do nº (±10);
  //  - preço por baixo do bloco, no mesmo alinhamento (±30), até 110 abaixo.
  const pairs: Array<{ a: PdfItem; p: PdfItem; d: number }> = [];
  for (const a of anchors) {
    for (const p of prices) {
      const dy = p.y - a.y;
      const dx = p.x - a.x;
      if (Math.abs(dy) <= 10 && dx > 20 && dx < 260) pairs.push({ a, p, d: dx + Math.abs(dy) * 4 });
      else if (dy > 15 && dy <= 110 && Math.abs(dx) <= 30) pairs.push({ a, p, d: dy + Math.abs(dx) * 2 });
    }
  }
  pairs.sort((u, v) => u.d - v.d);
  const usedA = new Set<PdfItem>();
  const usedP = new Set<PdfItem>();
  const out: PdfProduct[] = [];
  for (const { a, p } of pairs) {
    if (usedA.has(a) || usedP.has(p)) continue;
    usedA.add(a);
    usedP.add(p);
    const block = blockAbove(text, a);
    if (block.nameLines.length === 0) continue;
    out.push({ ...block, ...decorations(text, p), price: num(p.str) });
  }
  return out;
}

/** Linhas alinhadas com a âncora (mesmo x), por cima dela e coladas umas às outras. */
function blockAbove(items: readonly PdfItem[], a: PdfItem): { nameLines: string[]; info: string[] } {
  const col = items
    .filter((i) => i !== a && Math.abs(i.x - a.x) <= 3 && i.y < a.y && i.y > a.y - 110 && i.size < 17)
    .sort((u, v) => v.y - u.y); // de baixo para cima
  const lines: PdfItem[] = [];
  let lastY = a.y;
  for (const i of col) {
    if (lastY - i.y > 13) break;
    lines.unshift(i);
    lastY = i.y;
  }
  return {
    nameLines: lines.filter((l) => l.size > 8.6).map((l) => l.str.trim()),
    info: lines.filter((l) => l.size <= 8.6).map((l) => l.str.trim()),
  };
}

/** Preço antigo, desconto, Lidl Plus e outros selos por cima do preço. */
function decorations(items: readonly PdfItem[], p: PdfItem): Pick<PdfProduct, 'oldPrice' | 'discountPct' | 'lidlPlus' | 'pvpr' | 'labels'> {
  let oldPrice: number | null = null;
  let discountPct: number | null = null;
  let lidlPlus = false;
  let pvpr = false;
  const labels: string[] = [];
  let oldDist = Infinity;
  for (const i of items) {
    if (i === p || i.x < p.x - 15 || i.x > p.x + 110 || i.y >= p.y - 4 || i.y < p.y - 80) continue;
    const s = i.str.trim();
    if (i.size >= BIG) continue;
    const pct = /^-\s?(\d{1,2})\s?%$/.exec(s);
    if (pct) discountPct = Number(pct[1]);
    else if (PRICE.test(s) && i.size >= 9) {
      const d = p.y - i.y + Math.abs(i.x - p.x) / 4;
      if (d < oldDist) {
        oldDist = d;
        oldPrice = num(s);
      }
    } else if (/lidl\s*plus/i.test(s)) lidlPlus = true;
    else if (/^pvpr$/i.test(s)) pvpr = true;
    // só selos que descrevem uma mecânica de promoção (o resto são nomes de produtos vizinhos)
    else if (/leve|pague|gr[aá]tis|\d\s?[ªa]\s?unid|sai a|oferta/i.test(s)) labels.push(s);
  }
  return { oldPrice, discountPct, lidlPlus, pvpr, labels };
}

function num(s: string): number {
  return Number(s.trim().replace(',', '.'));
}

/** "A partir de seg. 7/12 a dom. 13/12" → datas da página (se houver). */
export function pageDates(items: readonly PdfItem[], ref = new Date()): { from: string; to: string | null } | null {
  const head = items.find((i) => i.size >= 14 && /a partir de|de \d{1,2}\/\d{1,2}/i.test(i.str) && /\d{1,2}\/\d{1,2}/.test(i.str));
  if (!head) return null;
  const ds = [...head.str.matchAll(/(\d{1,2})\/(\d{1,2})/g)].map((m) => isoFromDayMonth(+m[1]!, +m[2]!, ref));
  if (ds.length === 0) return null;
  return { from: ds[0]!, to: ds[1] ?? null };
}

/** Lê todas as páginas de um PDF e devolve os itens de texto com posições. */
export async function readPdfPages(file: string): Promise<PdfItem[][]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const pages: PdfItem[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const h = page.getViewport({ scale: 1 }).height;
    const tc = await page.getTextContent();
    const items: PdfItem[] = [];
    for (const it of tc.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [, , c, d, x, y] = it.transform as number[];
      items.push({ x: x!, y: h - y!, size: Math.hypot(c!, d!), str: it.str });
    }
    pages.push(items);
    page.cleanup();
  }
  await task.destroy();
  return pages;
}
