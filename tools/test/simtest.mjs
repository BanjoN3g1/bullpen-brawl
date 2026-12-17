import { createMatch, step } from '/home/user/bullpen-brawl/src/sim/sim.js';
import { botInput } from '/home/user/bullpen-brawl/src/sim/bot.js';
let tot={};
for (let seed=1; seed<=6; seed++){
  const mode = seed%2? '1v1':'2v2';
  const players = mode==='1v1'? [{char:'SBH',bot:3,team:0},{char:'AGR',bot:2,team:1}] : [{char:'SBH',bot:3,team:0},{char:'AGR',bot:2,team:0},{char:'AGR',bot:2,team:1},{char:'SBH',bot:3,team:1}];
  const s = createMatch({ players, mode, seed });
  const mems = players.map(()=>({}));
  const fxCount={};
  let frames=0;
  while (s.phase!=='over' && frames<60*200){ step(s, s.fighters.map((f,i)=>botInput(s,i,mems[i]))); frames++; for(const e of s.fx) if(e.t===s.t) fxCount[e.k]=(fxCount[e.k]||0)+1; }
  console.log(mode,'seed',seed,'conds',s.conds.join('+'),'frames',frames,'winner',s.winner,'lives',s.fighters.map(f=>f.lives+'/'+Math.round(f.stress)).join(' '),'kos',fxCount.ko||0,'breaks',fxCount.break||0,'items',fxCount.pickup||0,'hits',fxCount.hit||0, 'supers', fxCount.super||0, 'ledge', fxCount.ledge||0);
}
