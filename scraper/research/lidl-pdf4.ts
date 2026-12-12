import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'node:fs';
const file = process.argv[2]!;
const pageNo = Number(process.argv[3] ?? 3);
const doc = await getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise;
const page = await doc.getPage(pageNo);
const vp = page.getViewport({ scale: 1 });
const tc = await page.getTextContent();
console.log('page', vp.width, vp.height, tc.items.length);
for (const it of tc.items as any[]) {
  if (!it.str.trim()) continue;
  const [a, b, c, d, x, y] = it.transform;
  console.log(`${Math.round(x)}\t${Math.round(vp.height - y)}\t${Math.round(Math.hypot(c, d))}\t${it.fontName}\t${it.str}`);
}
