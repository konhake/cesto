import { readPdfPages, parseLidlPage, pageDates } from '../src/stores/lidl-pdf';
const pages = await readPdfPages(process.argv[2]!);
let anchors = 0, got = 0;
const sample: string[] = [];
pages.forEach((items, i) => {
  const a = items.filter((x) => x.size <= 7.5 && /^n[º°o]\s*\d/i.test(x.str.trim())).length;
  const ps = parseLidlPage(items);
  anchors += a; got += ps.length;
  const dt = pageDates(items);
  if (a !== ps.length) console.log(`p${i + 1}: ${ps.length}/${a} ${dt ? dt.from + '→' + dt.to : ''}`);
  for (const p of ps) sample.push(`p${i + 1} | ${p.nameLines.join(' / ')} | ${p.info.join(' ; ')} | ${p.price}${p.oldPrice ? ' antes ' + p.oldPrice : ''}${p.discountPct ? ' -' + p.discountPct + '%' : ''}${p.lidlPlus ? ' L+' : ''}${p.labels.length ? ' [' + p.labels.join(', ') + ']' : ''}`);
});
console.log('total', got, '/', anchors);
console.log(sample.filter((_, i) => i % 6 === 0).join('\n'));
