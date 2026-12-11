const UA = 'CestoBot/0.1 (uso pessoal; comparador de folhetos nao comercial)';
const hosts = process.argv.slice(2);
const fs = await import('node:fs');
fs.mkdirSync('robots', {recursive:true});
for (const h of hosts) {
  try {
    const r = await fetch(`https://${h}/robots.txt`, {headers:{'User-Agent':UA}, redirect:'follow', signal: AbortSignal.timeout(20000)});
    const t = await r.text();
    fs.writeFileSync(`robots/${h}.txt`, t);
    console.log(`== ${h} ${r.status} ${r.url} len=${t.length}`);
  } catch(e) { console.log(`== ${h} ERR ${e.message}`); }
  await new Promise(r=>setTimeout(r,1000));
}
