// uso: node get.mjs url [url...] -> guarda em pages/, imprime status, tamanho, titulo
const UA = 'Mozilla/5.0 (compatible; CestoBot/0.1; uso pessoal nao comercial)';
import fs from 'node:fs';
fs.mkdirSync('pages',{recursive:true});
for (const u of process.argv.slice(2)) {
  try {
    const r = await fetch(u,{headers:{'User-Agent':UA,'Accept-Language':'pt-PT,pt;q=0.9'},redirect:'follow',signal:AbortSignal.timeout(30000)});
    const t = await r.text();
    const name = u.replace(/^https?:\/\//,'').replace(/[^a-z0-9]+/gi,'_').slice(0,120);
    fs.writeFileSync('pages/'+name+'.html',t);
    const title=(t.match(/<title[^>]*>([^<]*)/i)||[])[1];
    console.log(r.status, r.url, t.length, (title||'').trim().slice(0,80), '->', name);
  } catch(e){console.log('ERR',u,e.message)}
  await new Promise(r=>setTimeout(r,1100));
}
