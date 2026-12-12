// Exploração do plano B do Lidl: lista de folhetos + JSON do folheto (PDF)
import { getText, getJson } from '../src/http';
const html = await getText('https://www.lidl.pt/c/folhetos/s10020672').catch((e) => `ERRO ${e}`);
console.log('pagina folhetos:', html.length, html.slice(0, 80).replace(/\s+/g, ' '));
const ids = [...new Set([...html.matchAll(/folhetos\/([a-z0-9-]+)\/ar\/0/g)].map((m) => m[1]))];
console.log('ids:', ids);
const j = await getJson<any>('https://endpoints.leaflets.schwarz/v4/flyer?flyer_identifier=promocoes-semanais-a-partir-de-07-12&region_id=0&region_code=0');
const f = j.flyer ?? j;
console.log(Object.keys(f));
console.log(JSON.stringify({ name: f.name, title: f.title, startDate: f.startDate, endDate: f.endDate, offerStartDate: f.offerStartDate, offerEndDate: f.offerEndDate, pdfUrl: f.pdfUrl, hiResPdfUrl: f.hiResPdfUrl, pages: f.pages?.length }, null, 1));
