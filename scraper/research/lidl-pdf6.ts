import { readPdfPages, parseLidlPage } from '../src/stores/lidl-pdf';
const pages = await readPdfPages(process.argv[2]!);
let checked = 0, ok = 0;
const bad: string[] = [], all: string[] = [];
pages.forEach((items, i) => {
  for (const p of parseLidlPage(items)) {
    const line = `p${i + 1} | ${p.nameLines.join(' ')} | ${p.info.join(' ; ')} | ${p.price}${p.oldPrice ? ' antes ' + p.oldPrice : ''}${p.discountPct ? ' -' + p.discountPct + '%' : ''}${p.lidlPlus ? ' L+' : ''}${p.labels.length ? ' [' + p.labels.join(', ') + ']' : ''}`;
    all.push(line);
    if (p.oldPrice && p.discountPct) {
      checked++;
      const exp = p.oldPrice * (1 - p.discountPct / 100);
      if (Math.abs(exp - p.price) <= Math.max(0.06, p.price * 0.03)) ok++;
      else bad.push(`${line}  (esperado ~${exp.toFixed(2)})`);
    }
  }
});
console.log(`coerentes ${ok}/${checked}`);
console.log(bad.join('\n'));
console.log('---');
console.log(all.filter((_, i) => i % 8 === 3).join('\n'));
