// node ipaper.mjs <flyerUrl> -> todos os produtos dos enrichments iPaper
const UA='Mozilla/5.0 (compatible; CestoBot/0.1; uso pessoal nao comercial)';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const html=await (await fetch(process.argv[2],{headers:{'User-Agent':UA}})).text();
const urls=[...new Set([...html.matchAll(/https:\/\/cdn\.ipaper\.io\/[^"]*?Page\d+-\d+\.json[^"]*/g)].map(m=>m[0].replace(/\\u0026/g,'&')))];
console.log('blocos',urls.length);
const all=[];
for(const u of urls){await sleep(1000);const r=await fetch(u,{headers:{'User-Agent':UA}});if(!r.ok){console.log('falhou',r.status);continue}const j=await r.json();all.push(...j.enrichments)}
const prods=all.filter(e=>e.productId);
const uniq=new Map(prods.map(e=>[e.productId,e]));
console.log('enrichments',all.length,'produtos',prods.length,'unicos',uniq.size,'paginas',new Set(all.map(e=>e.pageIndex)).size);
console.log('campos',[...new Set(prods.flatMap(Object.keys))].join(','));
const fs=await import('node:fs');fs.writeFileSync(process.argv[3]||'dl/ipaper-out.json',JSON.stringify([...uniq.values()],null,1));
for(const e of [...uniq.values()].slice(40,48))console.log('-',e.productId,e.name,e.price,e.desc?('desc:'+e.desc.slice(0,80)):'');
