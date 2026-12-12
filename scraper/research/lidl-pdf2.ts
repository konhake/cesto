import { getJson } from '../src/http';
const j = await getJson<any>('https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=promocoes-semanais-a-partir-de-07-12&region_id=0&region_code=0');
const f = j.flyer ?? j;
const small: Record<string, unknown> = {};
for (const [k, v] of Object.entries(f)) small[k] = typeof v === 'object' ? (Array.isArray(v) ? `array(${v.length})` : 'obj') : v;
console.log(small);
console.log(JSON.stringify(f.pages?.[2])?.slice(0, 800));
console.log(JSON.stringify(f.products)?.slice(0, 300));
