import { createMatch, step, knockback } from '/home/user/bullpen-brawl/src/sim/sim.js';
import { CHARS } from '/home/user/bullpen-brawl/src/sim/data.js';
for (const X0 of [-0.6, 5]) for (const pct of [0,40,80,100,120,140,170]) {
  const s = createMatch({ players:[{char:'SBH'},{char:'AGR'}], conds:[], seed:1 });
  s.phase='fight'; s.nextItem=1e9; s.nextBreak=1e9;
  const a=s.fighters[0], b=s.fighters[1];
  a.x=X0; a.z=0; b.x=X0+1.3; b.z=0; a.face=Math.PI/2; b.stress=pct;
  const acts=[{k:'smashStart',aim:[1,0]}];
  let ko=false, maxX=0, maxY=0, t=0;
  for (t=0;t<400;t++){ step(s,[{mx:0,mz:0,charge:false,acts:t===0?acts:[]},{mx:0,mz:0,acts:[]}]); maxX=Math.max(maxX,b.x); maxY=Math.max(maxY,b.y); if(b.st==='dead'){ko=true;break;} if(b.hitstun===0&&t>60&&b.ground)break;}
  console.log('x',X0,'stress',pct,'ko',ko,'maxX',maxX.toFixed(1),'maxY',maxY.toFixed(1),'frames',t,'stressAfter',b.stress.toFixed(0));
}
