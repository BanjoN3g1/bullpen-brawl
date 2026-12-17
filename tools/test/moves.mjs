// moves.mjs URL OUT charIndex moves  -> per move 6 frames: wind 0, wind mid, hit, hit end, recover mid, recover end
import puppeteer from 'puppeteer-core';
import fs from 'fs';
const [url, out, charS='0', list='all', camS=''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 320, height: 300, deviceScaleFactor: 1 });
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
const moves = await page.evaluate((ci, cam)=>{ const g=window.__bb.game, r=window.__bb.renderer; const s=g.state; const f=s.fighters[ci];
  // put the wanted character in slot ci's seat
  f.x=0; f.y=0; f.face=Math.PI/2; f.st='idle'; s.fighters[1-ci].x=40; s.fighters[1-ci].y=-30; s.fighters[1-ci].st='dead'; s.fighters[1-ci].respawnT=1e9;
  r.debugCam = cam ? cam.split(',').map(Number) : [0.5, 1.5, -6.4, 0.5, 1.2, 0];
  return Object.keys(window.__bb.CHARS[f.char].moves); }, ci, camS);
const names = list === 'all' ? moves : list.split(',');
for (const id of names) {
  const fr = await page.evaluate((ci, id)=>{ const f=window.__bb.game.state.fighters[ci]; const m=window.__bb.CHARS[f.char].moves[id]; return [0, Math.floor(m.s*0.6), m.s, m.s+m.a-1, m.s+m.a+Math.floor(m.e*0.4), m.s+m.a+m.e-1]; }, ci, id);
  for (let k = 0; k < fr.length; k++) {
    await page.evaluate((ci, id, mf)=>{ const f=window.__bb.game.state.fighters[ci]; const m=window.__bb.CHARS[f.char].moves[id];
      f.st='attack'; f.move=m; f.moveId=id; f.mf=mf; f.ground=!m.air; f.y=m.air?1.2:0; f.vy=0; f.vx=0;
      for (let i=0;i<10;i++) window.__bb.draw(); }, ci, id, fr[k]);
    await page.screenshot({ path: `${out}/${id}-${k}.jpg`, type: 'jpeg', quality: 75 });
  }
}
console.log(names.join(','));
console.log(logs.slice(0,5).join('\n'));
await browser.close();
