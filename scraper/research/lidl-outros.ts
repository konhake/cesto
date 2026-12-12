import { fetchFromPdfs } from '../src/stores/lidl';
const o = await fetchFromPdfs();
const c: Record<string, number> = {};
for (const x of o) c[x.category] = (c[x.category] ?? 0) + 1;
console.log(o.length, c);
console.log(o.filter((x) => x.category === 'outros').map((x) => `${x.name} | ${x.quantityValue ?? '?'}${x.unit ?? ''}`).join('\n'));
