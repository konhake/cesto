import { getFile } from '../src/http';
const t = Date.now();
const f = await getFile('https://assets.leaflets.schwarz/leaflets/pdfs/01a23d30-5afd-7ac8-aac0-cbbaeabd1e52/Promocoes-Semanais-A-partir-de-07-12-00.pdf', { ext: '.pdf' });
console.log(f, Math.round((Date.now() - t) / 1000), 's');
