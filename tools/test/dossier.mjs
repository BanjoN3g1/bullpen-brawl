// dossier.mjs URL OUT char [yaw,pitch,dist] -> shots of the personnel file: idle + each power
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, ch='APTR', cam=''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: true });
const logs = [];
page.on('console', m => { if (m.type()==='error') logs.push(m.text()); });
page.on('pageerror', e => logs.push('PAGEERROR: '+e.message+' '+(e.stack||'').split('\n')[1]));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#clockin', {timeout: 30000});
await page.evaluate((ch)=>{ localStorage.setItem('bb_char', ch); document.querySelector('#clockin').click(); }, ch);
await new Promise(r=>setTimeout(r,1000));
await page.screenshot({ path: `${out}/inbox.jpg`, type: 'jpeg', quality: 75 });
await page.evaluate(()=>document.querySelector('#m-files').click());
await new Promise(r=>setTimeout(r,5000));
await page.evaluate((cam)=>{ window.__bbManual = true; if (cam) { const v=cam.split(',').map(Number); const w=window.__bb.renderer.viewer; w.yaw=v[0]; w.pitch=v[1]; w.dist=v[2]; if (v[3]!==undefined) w.off=v[3]; } }, cam);
await page.evaluate(()=>window.__bb.advance(30));
await page.screenshot({ path: `${out}/idle.jpg`, type: 'jpeg', quality: 80 });
for (const m of ['nspec','sspec','uspec','dspec','smash','superm']) {
  await page.evaluate((m)=>{ document.querySelector(`.dz-power[data-m=${m}]`).click(); }, m);
  for (let k=0;k<4;k++) { await page.evaluate((n)=>window.__bb.advance(n), k===0?14:m==='superm'?22:9); await page.screenshot({ path: `${out}/${m}-${k}.jpg`, type: 'jpeg', quality: 75 }); }
  await page.evaluate(()=>window.__bb.advance(90));
}
console.log(logs.slice(0,8).join('\n'));
await browser.close();
