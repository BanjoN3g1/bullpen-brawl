// film.mjs URL OUTDIR [frames] [every] [setup-js]
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, framesS = '240', everyS = '4', setup = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1, isMobile: true, hasTouch: true, isLandscape: true });
const logs = [];
page.on('console', m => { if (m.type()==='error'||m.type()==='warning') logs.push(m.type()+': '+m.text()); });
page.on('pageerror', e => logs.push('PAGEERROR: '+e.message));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#clockin', {timeout: 30000});
await new Promise(r=>setTimeout(r,500));
await page.evaluate(()=>document.querySelector('#clockin').click());
await new Promise(r=>setTimeout(r,1200));
await page.evaluate(()=>document.querySelector('#m-quick').click());
await new Promise(r=>setTimeout(r,600));
await page.evaluate(()=>document.querySelector('#go').click());
await new Promise(r=>setTimeout(r,4000)); // model load
await page.evaluate(()=>{ window.__bbManual = true; });
// skip intro/countdown
await page.evaluate(()=>{ const g=window.__bb.game; while (g.state.phase!=='fight' && g.state.t<2000) window.__bb.advance(10); });
await page.evaluate((s)=>{ const g=window.__bb.game; g.state.fighters[g.local].bot = 2; g.demo = true; g.mems[g.local] = g.mems[g.local] || {}; if (s) eval(s); }, setup);
const N = +framesS, E = +everyS;
for (let i = 0, k = 0; i < N; i += E, k++) {
  await page.evaluate((e)=>window.__bb.advance(e), E);
  await page.screenshot({ path: `${out}/f${String(k).padStart(3,'0')}.jpg`, type: 'jpeg', quality: 70 });
}
console.log(logs.slice(0,10).join('\n'));
await browser.close();
