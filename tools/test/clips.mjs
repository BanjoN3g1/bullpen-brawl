// clips.mjs URL OUT clip1,clip2,...  -> one contact sheet row per clip (8 frames)
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, list, charS='0', camS=''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 300, height: 300, deviceScaleFactor: 1 });
const logs = [];
page.on('console', m => { if (m.type()==='error') logs.push(m.type()+': '+m.text()); });
page.on('pageerror', e => logs.push('PAGEERROR: '+e.message));
await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForSelector('#clockin', {timeout: 30000});
await new Promise(r=>setTimeout(r,500));
await page.evaluate(()=>document.querySelector('#clockin').click());
await new Promise(r=>setTimeout(r,1200));
await page.evaluate(()=>document.querySelector('#m-quick').click());
await new Promise(r=>setTimeout(r,600));
await page.evaluate(()=>document.querySelector('#go').click());
await new Promise(r=>setTimeout(r,4000));
await page.evaluate(()=>{ window.__bbManual = true; });
await page.evaluate(()=>{ const g=window.__bb.game; while (g.state.phase!=='fight' && g.state.t<2000) window.__bb.advance(10); });
await page.addStyleTag({ content: '.hud,.controls,#controls,.touch,.coach,.toast,.banner{display:none!important}' });
const ci = +charS;
await page.evaluate((ci, cam)=>{ const g=window.__bb.game, r=window.__bb.renderer; const s=g.state;
  s.fighters[ci].x=0; s.fighters[ci].y=0; s.fighters[ci].face=Math.PI/2; s.fighters[ci].st='idle'; s.fighters[1-ci].x=40; s.fighters[1-ci].y=-30;
  r.debugCam = cam ? cam.split(',').map(Number) : [0.3, 1.3, -5.2, 0.3, 1.0, 0]; }, ci, camS);
const info = await page.evaluate((ci)=>{ const r=window.__bb.renderer.rigs[ci].rig; return r.anim ? Object.fromEntries(Object.entries(r.anim.db.clips).map(([k,c])=>[k,c.dur])) : null; }, ci);
if (!info) { console.log('NO ANIM', logs.join('\n')); await browser.close(); process.exit(1); }
const names = list === 'all' ? Object.keys(info) : list.split(',');
for (const name of names) {
  const dur = info[name]; if (dur === undefined) { console.log('missing', name); continue; }
  for (let k = 0; k < 8; k++) {
    const t = dur * k / 7.999;
    await page.evaluate((ci, name, t)=>{ window.__bb.renderer.rigs[ci].rig.debugClip = { name, t }; window.__bb.draw(); }, ci, name, t);
    await page.screenshot({ path: `${out}/${name}-${k}.jpg`, type: 'jpeg', quality: 75 });
  }
}
console.log(JSON.stringify(Object.fromEntries(names.map(n=>[n, info[n]]))));
console.log(logs.slice(0,5).join('\n'));
await browser.close();
