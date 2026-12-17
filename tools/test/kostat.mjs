import { createMatch, step } from '/home/user/bullpen-brawl/src/sim/sim.js';
import { botInput } from '/home/user/bullpen-brawl/src/sim/bot.js';
for (let seed=1; seed<=5; seed++){
  const players = [{char:'SBH',bot:2,team:0},{char:'AGR',bot:2,team:1}];
  const s = createMatch({ players, mode:'1v1', seed, conds:[] });
  const mems = players.map(()=>({}));
  let frames=0; const prev=s.fighters.map(f=>({stress:0,x:0,y:0,lives:f.lives})); const log=[]; let hits=0; const moves={};
  while (s.phase!=='over' && frames<60*240){
    step(s, s.fighters.map((f,i)=>botInput(s,i,mems[i]))); frames++;
    for(const e of s.fx) if(e.t===s.t){ if(e.k==='hit')hits++; if(e.k==='move') moves[e.move]=(moves[e.move]||0)+1; }
    s.fighters.forEach((f,i)=>{ if(f.lives<prev[i].lives){ log.push(`${f.char}@${Math.round(prev[i].stress)}%(${prev[i].x.toFixed(0)},${prev[i].y.toFixed(0)})`);} prev[i]={stress:f.stress,x:f.x,y:f.y,lives:f.lives}; });
  }
  console.log('seed',seed,'sec',(frames/60).toFixed(0),'hits',hits,'KOs',log.join(' '));
  console.log('  moves',Object.entries(moves).map(([k,v])=>k+':'+v).join(' '));
}
