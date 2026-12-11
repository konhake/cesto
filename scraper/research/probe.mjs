// node probe.mjs <nome> <url>  -> regista respostas JSON/XHR, screenshot e html
import { chromium } from 'playwright';
import fs from 'node:fs';
const [name, url] = process.argv.slice(2);
fs.mkdirSync('probe/'+name,{recursive:true});
const b = await chromium.launch();
const ctx = await b.newContext({ locale:'pt-PT', viewport:{width:1280,height:900}
  });
const p = await ctx.newPage();
const log = [];
let i=0;
p.on('response', async r => {
  const ct = r.headers()['content-type']||'';
  const rt = r.request().resourceType();
  if (rt==='xhr'||rt==='fetch'||ct.includes('json')) {
    let body=''; try { body = await r.text(); } catch {}
    const f = `probe/${name}/r${String(i++).padStart(3,'0')}.txt`;
    fs.writeFileSync(f, r.url()+'\n'+ct+'\n\n'+body);
    log.push(`${r.status()} ${rt} ${ct.split(';')[0]} ${body.length} ${r.url().slice(0,200)}  [${f}]`);
  }
});
try { await p.goto(url,{waitUntil:'networkidle',timeout:60000}); } catch(e){ log.push('GOTO '+e.message.split('\n')[0]); }
await p.waitForTimeout(4000);
await p.screenshot({path:`probe/${name}/shot.png`});
fs.writeFileSync(`probe/${name}/page.html`, await p.content());
console.log('FINAL', p.url(), await p.title());
console.log(log.join('\n'));
await b.close(); process.exit(0);
