// Core match simulation. Pure data in, pure data out, so the host can run it
// and send snapshots to the other phones. No rendering code in here.
import { ARENA, PHYS, CHARS, ITEMS, CONDITIONS, BREAKS, DT, PZ } from './data.js';
const RIGHT = Math.PI / 2, LEFT = -Math.PI / 2;
const sideOf = (v, fallback) => (v > 0.05 ? RIGHT : v < -0.05 ? LEFT : fallback);

// ---------- small helpers ----------
export function rng(state) {
  // mulberry32, kept in state so the host is the single source of truth
  let t = (state.seed = (state.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (s, arr) => arr[Math.floor(rng(s) * arr.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const len2 = (x, z) => Math.sqrt(x * x + z * z);
const F = ARENA.floor;

function fx(s, e) {
  e.id = ++s.fxSeq;
  e.t = s.t;
  s.fx.push(e);
}

function weightedPick(s, table) {
  let total = 0;
  for (const k in table) total += table[k];
  let r = rng(s) * total;
  for (const k in table) {
    r -= table[k];
    if (r <= 0) return k;
  }
  return Object.keys(table)[0];
}

// ---------- match creation ----------
export function createMatch(opts) {
  const s = {
    t: 0,
    seed: opts.seed ?? (Math.random() * 1e9) | 0,
    phase: 'intro', // intro -> countdown -> fight -> over
    phaseT: 0,
    timeLeft: (opts.time ?? 180) * 60,
    mode: opts.mode || '1v1',
    lives: opts.lives ?? 3,
    day: opts.day ?? true,
    fighters: [],
    projectiles: [],
    items: [],
    structs: [],
    npcs: [],
    fx: [],
    fxSeq: 0,
    nextId: 1,
    conds: [],
    brk: null, // active deal break { id, until }
    nextBreak: 60 * 22,
    itemsBlockedUntil: 0,
    nextItem: 60 * 6,
    winner: null,
    buckets: { top: -1, bottom: -1 },
    stats: {},
    hitFreeze: 0,
  };
  // Market conditions
  if (opts.conds) s.conds = opts.conds.slice();
  else if (opts.randomize !== false) {
    const c = pick(s, ['bull', 'bear', 'earnings', 'lowfee', 'casual', 'quiet', 'busy', 'bull', 'earnings']);
    if (c === 'busy') {
      const pool = ['bull', 'bear', 'earnings', 'lowfee', 'casual'];
      const a = pick(s, pool);
      let b = pick(s, pool);
      while (b === a) b = pick(s, pool);
      s.conds = ['busy', a, b];
    } else s.conds = [c];
  }
  opts.players.forEach((p, i) => {
    const sp = ARENA.spawns[i];
    s.fighters.push(newFighter(s, i, p, sp));
  });
  lockTeams(s);
  return s;
}

function newFighter(s, slot, p, sp) {
  return {
    slot,
    name: p.name || CHARS[p.char].name,
    char: p.char,
    baseChar: p.char,
    team: p.team ?? slot,
    bot: p.bot || 0,
    x: sp[0], y: sp[1], z: sp[2],
    vx: 0, vy: 0, vz: 0,
    lx: 0, ly: 0, lz: 0, // launch velocity, decays separately
    face: sp[0] < 0 ? Math.PI / 2 : -Math.PI / 2,
    st: 'idle', sf: 0,
    move: null, mf: 0, aimX: 0, aimZ: 0, charge: 0, hitList: [],
    jab: 0, jabWindow: 0,
    stress: 0,
    lives: s.lives,
    meter: 0,
    ground: true,
    onFloor: true,
    jumps: 1,
    hitstun: 0,
    freeze: 0,
    inv: 0,
    shieldHP: 100,
    helpless: false,
    respawnT: 0,
    ledgeT: 0,
    grabbing: -1,
    grabbedBy: -1,
    buffs: { speed: 0, refin: 0, armor: 0, vp: 0, pto: 0, rogoGood: 0, alpha: 0, nocom: 0 },
    held: null, // { type, uses }
    notes: {},
    goodwill: 0,
    lastHit: -1,
    stats: { kos: 0, falls: 0, dmg: 0, biggest: 0, items: 0 },
    taunt: 0,
    mdSins: 0,
  };
}

// ---------- geometry ----------
function onMainFloor(x, z, pad = 0) {
  return x >= F.minX - pad && x <= F.maxX + pad && z >= F.minZ - pad && z <= F.maxZ + pad;
}
function outsideDist(x, z) {
  const dx = Math.max(F.minX - x, 0, x - F.maxX);
  const dz = Math.max(F.minZ - z, 0, z - F.maxZ);
  return len2(dx, dz);
}
export function allPlatforms(s) {
  const list = ARENA.platforms.slice();
  for (const st of s.structs) {
    if (st.plat) list.push(st.plat);
  }
  return list;
}
function onPlatform(p, x, z) {
  if (p.yaw) {
    // rotated rectangle (bridges)
    const dx = x - p.x, dz = z - p.z;
    const c = Math.cos(-p.yaw), sn = Math.sin(-p.yaw);
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    return Math.abs(lx) <= p.w / 2 && Math.abs(lz) <= p.d / 2;
  }
  return Math.abs(x - p.x) <= p.w / 2 && Math.abs(z - p.z) <= p.d / 2;
}

// ---------- main step ----------
export function step(s, inputs) {
  s.t++;
  // keep only recent fx so snapshots stay small
  if (s.fx.length) s.fx = s.fx.filter((e) => s.t - e.t < 30);

  if (s.phase === 'intro') {
    if (++s.phaseT > 150) { s.phase = 'countdown'; s.phaseT = 0; }
    return;
  }
  if (s.phase === 'countdown') {
    if (s.phaseT % 60 === 0) fx(s, { k: 'count', n: 3 - s.phaseT / 60 });
    if (++s.phaseT > 180) { s.phase = 'fight'; s.phaseT = 0; fx(s, { k: 'go' }); }
    // allow moving in place? no: frozen
    return;
  }
  if (s.phase === 'over') {
    s.phaseT++;
    for (const f of s.fighters) animateIdle(f);
    return;
  }
  if (s.hitFreeze > 0) { s.hitFreeze--; return; }

  s.phaseT++;
  if (!s.sandbox) s.timeLeft--;

  for (let i = 0; i < s.fighters.length; i++) {
    const f = s.fighters[i];
    updateFighter(s, f, inputs[i] || EMPTY);
    // keep everyone on the fight plane, facing left or right
    if (f.st !== 'dead' && f.st !== 'out') { f.z = PZ; f.face = Math.sin(f.face) >= 0 ? RIGHT : LEFT; }
  }
  separateFighters(s);
  updateProjectiles(s);
  updateStructs(s);
  if (s.sandbox) { resolveHits(s); return; } // personnel-file showcase: no items, events, clock or win check
  updateItems(s);
  updateNpcs(s);
  resolveHits(s);
  updateBreaks(s);
  if (s.t % 30 === 0) updateBuckets(s);
  checkEnd(s);
}

// Showcase helper: make a fighter perform a move right now.
export function demoMove(s, f, id) {
  const m = CHARS[f.char].moves[id];
  if (!m) return;
  if (m.air) { f.ground = false; f.y = Math.max(f.y, 1.4); f.vy = 6; }
  if (id === 'superm') fx(s, { k: 'super', who: f.slot, name: CHARS[f.char].superName });
  f.charge = 30; startMove(s, f, id, Math.sin(f.face), 0);
}

const EMPTY = { mx: 0, mz: 0, jump: false, shield: false, charge: false, acts: [] };

function hasCond(s, c) { return s.conds.includes(c); }

function animateIdle(f) { f.sf++; }

function speedMult(s, f) {
  let m = CHARS[f.char].speed;
  if (f.buffs.speed > 0) m *= 1.35;
  if (f.buffs.alpha > 0) m *= 1.15;
  if (hasCond(s, 'casual')) m *= 1.1;
  return m;
}

function canAct(f) {
  return (f.st === 'idle' || f.st === 'run' || f.st === 'air') && f.hitstun <= 0 && f.freeze <= 0;
}
// Directional input from the stick at the moment a button was pressed: [x (screen right), y (up)]
function dirOf(a, inp) {
  if (a.dir && Array.isArray(a.dir)) return a.dir;
  if (a.aim) return [a.aim[0], 0];
  return [inp.mx || 0, inp.sy || 0];
}
function startSquat(s, f) {
  f.st = 'squat'; f.sqT = PHYS.jumpSquat; f.shortHop = false; f.vx *= 0.8;
}

function updateFighter(s, f, inp) {
  // timers
  for (const k in f.buffs) if (f.buffs[k] > 0 && k !== 'armor' && k !== 'vp') f.buffs[k]--;
  if (f.inv > 0) f.inv--;
  if (f.taunt > 0) f.taunt--;
  if (f.jabWindow > 0) f.jabWindow--;

  if (f.st === 'dead') {
    if (--f.respawnT <= 0) {
      if (f.lives <= 0) { f.st = 'out'; return; }
      f.st = 'air'; f.x = 0; f.y = 7; f.z = PZ; f.vx = f.vy = f.vz = 0; f.lx = f.ly = f.lz = 0;
      f.inv = 150; f.jumps = 1; f.helpless = false; f.stress = 0; f.hitstun = 0;
      fx(s, { k: 'respawn', who: f.slot });
    }
    return;
  }
  if (f.st === 'out') return;
  if (f.freeze > 0) {
    f.freeze--;
    // directional influence: hold the stick when you get hit to bend the launch angle
    if (f.freeze === 0 && f.diPend) {
      f.diPend = false;
      const dx = inp.mx || 0, dy = inp.sy || 0, L = Math.hypot(f.lx, f.ly);
      if (L > 1 && Math.hypot(dx, dy) > 0.3) {
        const cross = (f.lx * dy - f.ly * dx) / (L * Math.hypot(dx, dy));
        const th = clamp(cross, -1, 1) * 0.3;
        const c = Math.cos(th), sn = Math.sin(th);
        const nx = f.lx * c - f.ly * sn, ny = f.lx * sn + f.ly * c;
        f.lx = nx; f.ly = ny;
      }
    }
    return;
  }

  f.sf++;
  const g = PHYS.gravity * (hasCond(s, 'bear') ? 1.22 : 1);

  // grabbed: follow the grabber
  if (f.grabbedBy >= 0) {
    const gb = s.fighters[f.grabbedBy];
    if (!gb || gb.grabbing !== f.slot || gb.st !== 'attack') { f.grabbedBy = -1; f.st = 'air'; }
    else {
      f.x = gb.x + Math.sin(gb.face) * 0.9; f.z = gb.z + Math.cos(gb.face) * 0.9; f.y = gb.y; f.face = gb.face + Math.PI;
      return;
    }
  }

  // ledge hang
  if (f.st === 'ledge') {
    f.ledgeT++;
    const inward = { x: -Math.sign(f.x) * (Math.abs(f.x) > F.maxX ? 1 : 0), z: -Math.sign(f.z) * (Math.abs(f.z) > F.maxZ ? 1 : 0) };
    const wants = inp.jump || inp.acts.length > 0 || (inp.mx * inward.x + inp.mz * inward.z) > 0.5;
    if (wants && f.ledgeT > 8) {
      f.x = clamp(f.x, F.minX + 0.6, F.maxX - 0.6); f.z = PZ;
      f.y = 0; f.vy = 0; f.st = 'idle'; f.ground = true; f.inv = Math.max(f.inv, 20);
      fx(s, { k: 'climb', who: f.slot });
    } else if (f.ledgeT > 170) {
      f.st = 'air'; f.vy = -2; f.helpless = false; f.ledgeT = 0;
    }
    return;
  }

  // jump squat: release before it ends for a short hop
  if (f.st === 'squat') {
    if (!inp.jump) f.shortHop = true;
    if (--f.sqT <= 0) {
      f.vy = f.shortHop ? PHYS.hopV : PHYS.jumpV;
      f.ground = false; f.st = 'air'; f.jumps = 1; f.y += 0.01;
      if (Math.abs(inp.mx) > 0.3) f.vx = inp.mx * PHYS.airSpeed;
      fx(s, { k: 'jump', who: f.slot, hop: f.shortHop });
    } else return;
  }
  // landing lag
  if (f.st === 'lag') { f.vx *= 0.8; if (--f.lagT <= 0) f.st = 'idle'; }
  // dodges: invincible frames, then vulnerable recovery
  if (f.st === 'dodge' || f.st === 'roll' || f.st === 'spot') {
    f.dT++;
    const dur = f.st === 'dodge' ? 30 : f.st === 'roll' ? 24 : 22;
    if (f.dT === 3) f.inv = Math.max(f.inv, f.st === 'dodge' ? 18 : 14);
    if (f.st === 'roll') { f.vx = f.dDir * (f.dT < 16 ? 9.5 * (1 - f.dT / 18) : 0); }
    if (f.st === 'spot') f.vx = 0;
    if (f.st === 'dodge') {
      if (f.dT < 12) { f.vx = f.dVx * (1 - f.dT / 14); f.vy = f.dVy * (1 - f.dT / 14); }
      else { f.vx *= 0.9; f.vy -= PHYS.gravity * DT; }
    }
    const nx = f.x + f.vx * DT, ny = f.y + (f.st === 'dodge' ? f.vy * DT : 0);
    if (f.st === 'dodge') {
      if (ny <= 0 && onMainFloor(nx, PZ) && f.vy <= 0) { f.y = 0; f.ground = true; f.onFloor = true; f.vy = 0; f.st = 'lag'; f.lagT = 10; fx(s, { k: 'land', who: f.slot }); }
      else { f.x = nx; f.y = ny; }
    } else f.x = clamp(nx, F.minX + 0.05, F.maxX - 0.05);
    f.z = PZ;
    if (f.dT >= dur) f.st = f.ground ? (inp.shield && f.st !== 'dodge' ? 'shield' : 'idle') : 'air';
    const od = outsideDist(f.x, f.z);
    if (od > ARENA.blast.out || f.y < ARENA.blast.low || f.y > ARENA.blast.high) koFighter(s, f);
    return;
  }

  // hitstun / launch
  if (f.hitstun > 0) {
    f.hitstun--;
    if (f.hitstun <= 0 && f.st === 'hurt') f.st = f.ground ? 'idle' : 'air';
  }

  // shield
  if (f.st === 'shield' && f.sf > 2 && (Math.abs(inp.mx || 0) > 0.75 || (inp.sy || 0) < -0.75)) {
    if ((inp.sy || 0) < -0.75) { f.st = 'spot'; f.dT = 0; }
    else { f.st = 'roll'; f.dT = 0; f.dDir = Math.sign(inp.mx); f.face = f.dDir > 0 ? LEFT : RIGHT; }
    fx(s, { k: 'dodge', who: f.slot });
    return;
  }
  if (f.st === 'shield') {
    f.shieldHP -= 0.25;
    if (!inp.shield || f.hitstun > 0) f.st = 'idle';
    if (f.shieldHP <= 0) {
      f.st = 'dizzy'; f.sf = 0; f.shieldHP = 35; fx(s, { k: 'shieldbreak', who: f.slot });
    }
  } else if (f.shieldHP < 100) f.shieldHP += 0.18;

  if (f.st === 'dizzy') {
    if (f.sf > 140) f.st = 'idle';
  }

  // ---- actions ----
  const acts = inp.acts || [];
  if (!f.ground && canAct(f) && !f.helpless && !f.dodged && acts.some((a) => a.k === 'shield')) {
    const dx = inp.mx || 0, dy = inp.sy || 0, l = Math.hypot(dx, dy);
    f.st = 'dodge'; f.dT = 0; f.dodged = true; f.lx = f.ly = 0;
    if (l > 0.3) { f.dVx = (dx / l) * PHYS.dodgeSpeed; f.dVy = (dy / l) * PHYS.dodgeSpeed; }
    else { f.dVx = f.vx * 0.3; f.dVy = 0; }
    fx(s, { k: 'dodge', who: f.slot, air: true });
    return;
  }
  if (canAct(f) || f.st === 'shield') {
    for (const a of acts) {
      if (doAction(s, f, a, inp)) break;
    }
  }
  if (f.st === 'shield' && inp.acts?.some((a) => a.k === 'grab')) { /* handled in doAction */ }
  if ((f.st === 'idle' || f.st === 'run') && inp.shield && f.hitstun <= 0 && f.shieldHP > 10) {
    f.st = 'shield'; f.sf = 0;
  }

  // charging smash
  if (f.st === 'charge') {
    f.charge++;
    if (!inp.charge || f.charge >= 60) startMove(s, f, f.smashId || 'smash', f.aimX, f.aimZ);
  }

  // ---- move progression ----
  if (f.st === 'attack') advanceMove(s, f, inp);

  // ---- movement ----
  const sp = speedMult(s, f);
  let mx = inp.mx || 0, mz = inp.mz || 0;
  const ml = len2(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const controllable = f.hitstun <= 0 && f.st !== 'dizzy' && f.st !== 'shield' && f.st !== 'charge';
  const inMove = f.st === 'attack';

  if (f.ground) {
    const busy = inMove || f.st === 'lag';
    let tx = 0;
    if (controllable && !busy && Math.abs(mx) > 0.2) {
      // dash burst when starting a run, then a steady run
      if (f.st === 'idle' && Math.abs(mx) > 0.6) { f.dashT = PHYS.dashFrames; fx(s, { k: 'dash', who: f.slot }); }
      const want = sideOf(mx, f.face);
      if (f.st === 'run' && want !== f.face && Math.abs(f.vx) > 3) fx(s, { k: 'skid', who: f.slot });
      f.face = want;
      tx = mx * (f.dashT > 0 ? PHYS.dashSpeed / Math.max(0.6, Math.abs(mx)) * Math.abs(mx) : PHYS.runSpeed) * sp;
      if (f.dashT > 0) tx = Math.sign(mx) * PHYS.dashSpeed * sp;
      f.st = 'run';
    } else if (controllable && !busy && f.st === 'run') f.st = 'idle';
    if (f.dashT > 0) f.dashT--;
    const a = (f.dashT > 0 ? 90 : PHYS.groundAccel) * DT;
    f.vx += clamp(tx - f.vx, -a, a);
    f.vz = 0;
    // jump (with a short squat first)
    if (controllable && !busy && acts.some((a) => a.k === 'jump')) startSquat(s, f);
  } else {
    if (controllable && !(inMove && f.move?.recovery)) {
      const a = PHYS.airAccel * DT;
      const tx = mx * PHYS.airSpeed * sp;
      if (Math.abs(mx) > 0.1) f.vx += clamp(tx - f.vx, -a, a);
      else f.vx *= 0.985;
      f.vz = 0;
      // double jump
      if (!inMove && !f.helpless && f.jumps > 0 && acts.some((a) => a.k === 'jump')) {
        f.vy = PHYS.doubleJumpV; f.jumps--; f.lx *= 0.5; f.lz *= 0.5; f.ly = Math.min(f.ly, 0);
        if (Math.abs(mx) > 0.3) { f.vx = mx * PHYS.airSpeed; f.face = sideOf(mx, f.face); }
        fx(s, { k: 'djump', who: f.slot });
      }
    }
    if (!(f.move && f.move.crane && f.mf >= f.move.s && f.mf < f.move.s + f.move.a)) {
      f.vy -= g * DT;
      if (inp.fastfall && f.vy < 2 && f.hitstun <= 0 && !f.ffall) { f.ffall = true; f.vy = Math.min(f.vy, -PHYS.fastFall * 0.8); fx(s, { k: 'ffall', who: f.slot }); }
      const maxF = f.ffall ? PHYS.fastFall : PHYS.maxFall;
      if (f.vy < -maxF) f.vy = -maxF;
    }
  }

  // launch velocity decay
  f.lx *= PHYS.launchDrag; f.lz *= PHYS.launchDrag;
  if (f.ly > 0) f.ly -= g * 0.5 * DT; else f.ly *= 0.9;
  if (Math.abs(f.lx) < 0.05) f.lx = 0;
  if (Math.abs(f.lz) < 0.05) f.lz = 0;

  // integrate
  const nx = f.x + (f.vx + f.lx) * DT;
  f.vz = 0; f.lz = 0;
  const nz = PZ;
  const ny = f.y + (f.vy + f.ly) * DT;

  // ground walking: don't walk off the main floor unless launched
  // attacks, shields and walking stop at the edge; running or being launched carries you off it
  const edgeHold = f.ground && f.onFloor && f.hitstun <= 0 && Math.abs(f.lx) < 1 && (f.st !== 'run' || Math.abs(f.vx) < PHYS.walkSpeed + 0.5);
  if (edgeHold) f.x = clamp(nx, F.minX + 0.05, F.maxX - 0.05); else f.x = nx;
  f.z = nz;

  // the stage is solid from the side: slide down its wall instead of drifting underneath
  if (!f.ground && ny < -0.08 && ny > -5 && f.x > F.minX - 0.3 && f.x < F.maxX + 0.3 && f.y < 0.05) {
    f.x = f.x < 0 ? F.minX - 0.3 : F.maxX + 0.3;
    if (Math.sign(f.vx) === -Math.sign(f.x)) f.vx = 0;
    if (Math.sign(f.lx) === -Math.sign(f.x)) f.lx *= -0.4;
  }

  // landing
  const wasGround = f.ground;
  f.ground = false; f.onFloor = false;
  const vyTot = f.vy + f.ly;
  if (vyTot <= 0) {
    if (onMainFloor(f.x, f.z) && f.y >= -0.05 && ny <= 0) {
      f.y = 0; f.ground = true; f.onFloor = true;
    } else {
      for (const p of allPlatforms(s)) {
        if (onPlatform(p, f.x, f.z) && f.y >= p.y - 0.06 && ny <= p.y && !(inp.drop && wasGround)) {
          f.y = p.y; f.ground = true; f.platId = p.id; break;
        }
      }
    }
  }
  if (f.ground) {
    if (!wasGround) {
      // land
      if (f.hitstun > 0 && vyTot < -14) { f.ly = -vyTot * 0.45; f.vy = 0; f.ground = false; fx(s, { k: 'bounce', who: f.slot }); f.y = f.y + 0.01; }
      else {
        f.vy = 0; f.ly = 0; f.jumps = 1; f.helpless = false; f.dodged = false; f.ffall = false;
        if (f.st === 'air') f.st = 'idle';
        if (f.st === 'attack' && f.move?.air) { f.st = 'lag'; f.lagT = PHYS.landLag; f.move = null; } // landing cancels aerials, with a little lag
        fx(s, { k: 'land', who: f.slot, hard: vyTot < -12 });
      }
    } else { f.vy = 0; }
  } else {
    f.y = ny;
    if (f.st === 'idle' || f.st === 'run') f.st = 'air';
  }

  if (f.helpless && f.ground) f.helpless = false;
  // ledge grab
  if (!f.ground && f.vy + f.ly < 0 && f.hitstun <= 0 && f.st !== 'attack' && f.grabbedBy < 0) {
    const od = outsideDist(f.x, f.z);
    if (od > 0.05 && od < 1.25 && f.y < 0.25 && f.y > -2.2 && !(f.ledgeCd > s.t)) {
      f.st = 'ledge'; f.ledgeT = 0; f.vx = f.vy = f.vz = f.lx = f.ly = f.lz = 0;
      f.y = -1.3; f.jumps = 1; f.helpless = false; f.dodged = false; f.ffall = false; f.inv = Math.max(f.inv, 40);
      // snap to just outside the edge, facing in
      const cx = clamp(f.x, F.minX, F.maxX), cz = clamp(f.z, F.minZ, F.maxZ);
      const dx = f.x - cx, dz = f.z - cz, d = len2(dx, dz) || 1;
      f.x = cx + (dx / d) * 0.5; f.z = cz + (dz / d) * 0.5;
      f.face = Math.atan2(-dx, -dz);
      fx(s, { k: 'ledge', who: f.slot });
    }
  }

  // blast zones
  const od = outsideDist(f.x, f.z);
  if (od > ARENA.blast.out || f.y < ARENA.blast.low || f.y > ARENA.blast.high) koFighter(s, f);
}

function turnToward(a, b, rate) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * rate;
}

// ---------- KOs ----------
function koFighter(s, f) {
  // VP in the Backup saves you once
  if (f.buffs.vp > 0) {
    f.buffs.vp = 0;
    f.x = clamp(f.x, F.minX + 1, F.maxX - 1); f.z = PZ; f.y = 2;
    f.lx = f.ly = f.lz = 0; f.vx = f.vz = 0; f.vy = 4; f.hitstun = 0; f.st = 'air'; f.inv = 90;
    fx(s, { k: 'vpsave', who: f.slot });
    return;
  }
  f.lives--;
  f.stats.falls++;
  const killer = f.lastHit >= 0 ? s.fighters[f.lastHit] : null;
  if (killer && killer !== f) {
    killer.stats.kos++;
    // knocking out the top bucket fills the attacker's meter
    if (s.buckets.top === f.slot) { killer.meter = 100; fx(s, { k: 'bounty', who: killer.slot, vic: f.slot }); }
  }
  let side = 'window';
  if (f.y > ARENA.blast.high) side = 'ceiling';
  else if (f.y < ARENA.blast.low) side = 'floor';
  fx(s, { k: 'ko', who: f.slot, by: killer ? killer.slot : -1, x: f.x, y: f.y, z: f.z, side });
  f.st = 'dead'; f.respawnT = 100; f.move = null; f.held = null; f.grabbing = -1; f.grabbedBy = -1;
  f.lastHit = -1; f.notes = {}; f.buffs.armor = 0;
  f.x = 0; f.y = 7; f.z = 0; f.vx = f.vy = f.vz = f.lx = f.ly = f.lz = 0;
  if (f.char !== f.baseChar && !(s.brk && s.brk.id === 'rogue')) f.char = f.baseChar;
}

// ---------- actions ----------
function nearestRival(s, f, maxD = 99) {
  let best = null, bd = maxD;
  for (const o of s.fighters) {
    if (o === f || o.team === f.team || o.st === 'dead' || o.st === 'out') continue;
    const d = Math.hypot(o.x - f.x, (o.y - f.y) * 0.6, o.z - f.z);
    if (d < bd) { bd = d; best = o; }
  }
  return best ? { o: best, d: bd } : null;
}

function aimAt(f, o) {
  return sideOf(o.x - f.x, f.face);
}

function doAction(s, f, a, inp) {
  if (f.st === 'shield') {
    if (a.k === 'grab' || a.k === 'atk') { startMove(s, f, 'grab', a.aim?.[0], a.aim?.[1]); return true; }
    return false;
  }
  const air = !f.ground;
  const char = CHARS[f.char];
  switch (a.k) {
    case 'atk': {
      if (s.brk?.id === 'mdwalk') mdSin(s, f);
      if (f.held) { useHeld(s, f, a.aim || (a.dir ? [a.dir[0], 0] : null)); return true; }
      const nr = nearestRival(s, f);
      if (a.easy) {
        // Easy mode: the game picks the move from where the rival is
        if (nr) f.face = aimAt(f, nr.o);
        const dy = nr ? nr.o.y - f.y : 0, dxa = nr ? Math.abs(nr.o.x - f.x) : 9;
        if (air) startMove(s, f, dy > 1.2 && dxa < 1.5 ? 'uair' : dy < -1.0 && dxa < 1.5 ? 'dair' : nr && nr.d < 2.0 ? 'nair' : 'fair');
        else if (dy > 1.5 && dxa < 2) startMove(s, f, 'utilt');
        else if (nr && nr.d < 1.6) { const j = f.jabWindow > 0 && f.jab < 3 ? f.jab + 1 : 1; f.jab = j; startMove(s, f, 'jab' + j); }
        else startMove(s, f, f.st === 'run' ? 'dashatk' : 'reach');
        return true;
      }
      const [dx, dy] = dirOf(a, inp);
      const up = dy > 0.5 && dy >= Math.abs(dx), down = dy < -0.5 && -dy >= Math.abs(dx), side = Math.abs(dx) > 0.5 && !up && !down;
      if (air) {
        const fwd = dx * Math.sin(f.face);
        startMove(s, f, up ? 'uair' : down ? 'dair' : side ? (fwd > 0 ? 'fair' : 'bair') : 'nair');
        return true;
      }
      if (up) { startMove(s, f, 'utilt'); return true; }
      if (down) { startMove(s, f, 'dtilt'); return true; }
      if (side) {
        f.face = sideOf(dx, f.face);
        startMove(s, f, (f.dashT > 0 || (f.st === 'run' && Math.abs(f.vx) > PHYS.runSpeed * 0.8)) ? 'dashatk' : 'reach');
        return true;
      }
      // neutral: jab combo, turning to face the closest rival
      if (nr && Math.abs(nr.o.x - f.x) < 3) f.face = aimAt(f, nr.o);
      const j = f.jabWindow > 0 && f.jab < 3 ? f.jab + 1 : 1;
      f.jab = j > 3 ? 1 : j;
      startMove(s, f, 'jab' + f.jab);
      return true;
    }
    case 'smashStart': {
      if (s.brk?.id === 'mdwalk') mdSin(s, f);
      if (f.held) { useHeld(s, f, a.aim || (a.dir ? [a.dir[0], 0] : null)); return true; }
      const [dx, dy] = dirOf(a, inp);
      const up = dy > 0.5 && dy >= Math.abs(dx), down = dy < -0.5 && -dy >= Math.abs(dx);
      if (air) {
        const fwd = dx * Math.sin(f.face);
        startMove(s, f, up ? 'uair' : down ? 'dair' : Math.abs(dx) > 0.5 ? (fwd > 0 ? 'fair' : 'bair') : 'nair');
        return true;
      }
      if (Math.abs(dx) > 0.3 && !up && !down) f.face = sideOf(dx, f.face);
      else if (!up && !down) { const nr = nearestRival(s, f); if (nr) f.face = aimAt(f, nr.o); }
      f.st = 'charge'; f.charge = 0; f.sf = 0; f.move = null;
      f.smashId = up ? 'upsmash' : down ? 'dsmash' : 'smash';
      f.aimX = Math.sin(f.face); f.aimZ = 0;
      fx(s, { k: 'charge', who: f.slot });
      return true;
    }
    case 'spc': {
      if (s.brk?.id === 'mdwalk') mdSin(s, f);
      let dir = a.dir || 'n';
      if (Array.isArray(dir)) {
        const [dx, dy] = dir;
        dir = dy > 0.5 && dy >= Math.abs(dx) ? 'up' : dy < -0.5 && -dy >= Math.abs(dx) ? 'down' : Math.abs(dx) > 0.5 ? 'side' : 'n';
        if (dir === 'side') f.face = sideOf(dx, f.face);
      } else if (a.aim && Math.abs(a.aim[0]) > 0.1) f.face = sideOf(a.aim[0], f.face);
      if (dir === 'up') {
        if (f.helpless) return false;
        startMove(s, f, 'uspec');
        return true;
      }
      if (dir === 'down') { startMove(s, f, 'dspec'); return true; }
      if (dir === 'side') { startMove(s, f, 'sspec'); return true; }
      const nr = nearestRival(s, f);
      if (nr) f.face = aimAt(f, nr.o);
      startMove(s, f, 'nspec');
      return true;
    }
    case 'super': {
      if (f.meter < 100) return false;
      if (s.brk?.id === 'mdwalk') mdSin(s, f);
      f.meter = 0;
      startMove(s, f, 'superm');
      f.inv = Math.max(f.inv, 80);
      fx(s, { k: 'super', who: f.slot, name: char.superName });
      s.hitFreeze = 30;
      return true;
    }
    case 'grab': {
      if (air) return false;
      const nr = nearestRival(s, f);
      if (nr) f.face = aimAt(f, nr.o);
      startMove(s, f, 'grab');
      return true;
    }
    case 'taunt': {
      if (!f.ground) return false;
      f.taunt = 70; f.st = 'idle';
      fx(s, { k: 'taunt', who: f.slot });
      return true;
    }
  }
  return false;
}

function mdSin(s, f) {
  if (f.mdSins++ === 0 || s.t % 20 === 0) {
    f.meter = Math.floor(f.meter / 2);
    fx(s, { k: 'mdcaught', who: f.slot });
  }
}

function startMove(s, f, id, ax, az) {
  const m = CHARS[f.char].moves[id];
  if (!m) return;
  f.st = 'attack'; f.move = m; f.moveId = id; f.mf = 0; f.hitList = [];
  if (id.startsWith('jab')) f.jabWindow = m.s + m.a + m.e + 14;
  if (id === 'smash' || id === 'upsmash' || id === 'dsmash') {
    f.chargeMult = 1 + Math.min(f.charge, 60) / 60 * 0.45;
  } else f.chargeMult = 1;
  if (f.chargeMult === 1) f.charge = 0;
  if (m.lunge) {
    f.vx = Math.sin(f.face) * m.lunge; f.vz = Math.cos(f.face) * m.lunge;
  }
  fx(s, { k: 'move', who: f.slot, move: id });
}

function advanceMove(s, f, inp) {
  const m = f.move;
  if (!m) { f.st = f.ground ? 'idle' : 'air'; return; }
  f.mf++;
  const t = f.mf;
  // on the first active frame
  if (t === m.s) {
    if (m.proj) { spawnProjectile(s, f, m.proj); if (m.proj === 'notif') { const q = spawnProjectile(s, f, 'notif'); q.x -= Math.sin(f.face) * 1.3; q.y += 0.35; q.second = true; } }
    if (m.spawn) spawnStruct(s, f, m.spawn);
    if (m.recovery) {
      // drift with the stick, or toward the stage when it's neutral
      let dx = Math.abs(inp.mx || 0) > 0.2 ? inp.mx : (Math.abs(f.x) > F.maxX - 1 ? -Math.sign(f.x) : 0);
      if (dx) f.face = sideOf(dx, f.face);
      f.vy = m.recovery.vy; f.vx = clamp(dx, -1, 1) * m.recovery.fwd; f.vz = 0;
      f.lx = f.lz = f.ly = 0; f.ground = false; f.helpless = true;
      fx(s, { k: 'upB', who: f.slot });
    }
    if (m.crane) {
      f.lx = f.lz = f.ly = 0; f.helpless = true; f.ground = false;
      let dx = Math.abs(inp.mx || 0) > 0.2 ? inp.mx : (Math.abs(f.x) > F.maxX - 1 ? -Math.sign(f.x) : 0);
      f.vx = clamp(dx, -1, 1) * 3.2; f.vz = 0;
      fx(s, { k: 'crane', who: f.slot });
    }
    if (m.superMove) doSuper(s, f, m.superMove);
    if (m.counter) f.countering = true;
  }
  if (m.crane && t >= m.s && t < m.s + m.a) { f.vy = m.crane.vy; }
  if (m.recovery && t === m.s + 8 && m.spawnBar) {
    spawnStruct(s, f, 'bar');
  }
  if (m.counter && t >= m.s + m.a) f.countering = false;
  if (m.grab && t >= m.s && t < m.s + m.a && f.grabbing < 0) {
    // check grab hitbox
    const hb = m.hb[0];
    const hx = f.x + Math.sin(f.face) * hb.f, hz = f.z + Math.cos(f.face) * hb.f, hy = f.y + hb.u;
    for (const o of s.fighters) {
      if (o === f || o.team === f.team || o.inv > 0 || o.st === 'dead' || o.st === 'out' || o.st === 'ledge') continue;
      if (hitTest(hx, hy, hz, hb.r, o)) {
        f.grabbing = o.slot; o.grabbedBy = f.slot; o.st = 'grabbed'; o.move = null; o.hitstun = 0;
        f.mf = m.s + m.a; // hold
        f.grabT = 0;
        fx(s, { k: 'grab', who: f.slot, vic: o.slot });
        break;
      }
    }
  }
  if (f.grabbing >= 0) {
    f.grabT = (f.grabT || 0) + 1;
    const o = s.fighters[f.grabbing];
    if (f.grabT % 20 === 0 && o) { applyDamage(s, o, f, 1.5); fx(s, { k: 'pummel', who: f.slot, vic: o.slot }); }
    // throw after 50 frames or on aim
    let thr = f.grabT > 55;
    let aim = null;
    for (const a of inp.acts || []) if (a.k === 'atk' || a.k === 'smashStart' || a.k === 'spc') { thr = true; aim = a.aim; }
    if (thr && o) {
      const td = (inp.acts || []).find((a) => a.dir && Array.isArray(a.dir));
      if (td && Math.abs(td.dir[0]) > 0.3) f.face = sideOf(td.dir[0], f.face);
      else if (aim && Math.abs(aim[0]) > 0.1) f.face = sideOf(aim[0], f.face);
      else f.face = sideOf(f.x, f.face); // throw toward the nearer edge
      o.grabbedBy = -1; o.st = 'hurt';
      f.grabbing = -1;
      startMove(s, f, 'throw');
      // throw hits instantly
      const hb = CHARS[f.char].moves.throw.hb[0];
      launch(s, o, f, hb, Math.sin(f.face), Math.cos(f.face), 1);
      fx(s, { k: 'throw', who: f.slot, vic: o.slot });
    }
    return;
  }
  const total = m.s + m.a + m.e;
  if (t >= total) {
    f.move = null; f.st = f.ground ? 'idle' : 'air'; f.countering = false;
    if (m.recovery || m.crane) { f.helpless = true; f.st = 'air'; }
  }
}

// ---------- supers ----------
function doSuper(s, f, kind) {
  if (kind === 'specialEdition') {
    fx(s, { k: 'specialEdition', who: f.slot });
    for (const o of s.fighters) {
      if (o.team === f.team || o.st === 'dead' || o.st === 'out') continue;
      const d = Math.hypot(o.x - f.x, o.z - f.z);
      if (d < 9.5) {
        const dx = o.x - f.x, dz = o.z - f.z, l = len2(dx, dz) || 1;
        launch(s, o, f, { dmg: 24, base: 60, grow: 105, ang: 50 }, dx / l, dz / l, 1, true);
        fx(s, { k: 'headline', who: f.slot, vic: o.slot, kind: 'special' });
      }
    }
  } else if (kind === 'earningsCall') {
    fx(s, { k: 'earningsCall', who: f.slot });
    for (const o of s.fighters) {
      if (o.team === f.team || o.st === 'dead' || o.st === 'out') continue;
      const dx = o.x - f.x, dz = o.z - f.z, l = len2(dx, dz) || 1;
      if (Math.abs(dx) < 11 && Math.abs(o.y - f.y) < 6) {
        launch(s, o, f, { dmg: 22, base: 58, grow: 104, ang: 62 }, dx / l, dz / l, 1, true);
        fx(s, { k: 'candleUp', x: o.x, y: o.y, z: o.z });
      }
    }
  } else if (kind === 'zeroDowntime') {
    fx(s, { k: 'zeroDowntime', who: f.slot });
    const id = s.nextId++;
    s.structs.push({ id, kind: 'bigbridge', owner: f.slot, team: f.team, x: 0, y: 2.2, z: 0, yaw: f.face, life: 600,
      plat: { id: 'bb' + id, x: 0, z: 0, w: 2.6, d: 22, y: 2.2, yaw: f.face } });
    for (const o of s.fighters) {
      if (o.team === f.team || o.st === 'dead' || o.st === 'out') continue;
      if (o.y < 3.5) {
        const dx = o.x - f.x, dz = o.z - f.z, l = len2(dx, dz) || 1;
        launch(s, o, f, { dmg: 22, base: 62, grow: 100, ang: 72 }, dx / l, dz / l, 1, true);
      }
    }
  }
}

// ---------- hits ----------
function hitTest(hx, hy, hz, r, o) {
  // capsule: vertical segment from y+0.3 to y+1.5, radius 0.45
  const cy = clamp(hy, o.y + 0.3, o.y + 1.5);
  const d = Math.hypot(hx - o.x, hy - cy, hz - o.z);
  return d < r + 0.45;
}

function resolveHits(s) {
  for (const f of s.fighters) {
    if (f.st !== 'attack' || !f.move || !f.move.hb || f.move.grab || f.moveId === 'throw') continue;
    const m = f.move;
    if (f.mf < m.s || f.mf >= m.s + m.a) continue;
    const sn = Math.sin(f.face), cs = Math.cos(f.face);
    for (const hb of m.hb) {
      if (hb.dmg === undefined) continue;
      const hx = f.x + sn * hb.f, hz = f.z + cs * hb.f, hy = f.y + hb.u;
      for (const o of s.fighters) {
        if (o === f || o.team === f.team || o.inv > 0 || o.st === 'dead' || o.st === 'out' || o.st === 'ledge') continue;
        if (f.hitList.includes(o.slot)) continue;
        if (!hitTest(hx, hy, hz, hb.r, o)) continue;
        f.hitList.push(o.slot);
        // counter
        if (o.countering) { counterHit(s, o, f, hb); continue; }
        // shield
        if (o.st === 'shield') {
          o.shieldHP -= hb.dmg * 1.6 * (f.chargeMult || 1);
          o.lx += sn * 2; o.lz += cs * 2;
          fx(s, { k: 'block', who: o.slot, x: hx, y: hy, z: hz });
          f.freeze = 4; o.freeze = 4;
          continue;
        }
        let mult = f.chargeMult || 1;
        let kbMult = 1;
        if (m.publish && f.char === 'SBH' && (f.notes[o.slot] || 0) >= 3) {
          kbMult = 1.35; f.notes[o.slot] = 0;
          fx(s, { k: 'headline', who: f.slot, vic: o.slot, kind: 'publish' });
        }
        if (m.beat && f.char === 'APTR' && f.goodwill >= 3) {
          kbMult *= 1.32; f.goodwill = 0; fx(s, { k: 'headline', who: f.slot, vic: o.slot, kind: 'beat' });
        }
        if (m.goodwill && f.char === 'AGR' && f.goodwill >= 3) {
          kbMult *= 1.3; f.goodwill = 0; fx(s, { k: 'goodwill', who: f.slot });
        }
        // knockback direction: radial for round hitboxes, forward otherwise
        let dx = sn, dz = cs;
        if (hb.f < 0.5) { const ex = o.x - f.x, ez = o.z - f.z, l = len2(ex, ez); if (l > 0.1) { dx = ex / l; dz = ez / l; } }
        launch(s, o, f, hb, dx, dz, mult * kbMult);
        if (f.char === 'SBH' && f.moveId !== 'superm') f.notes[o.slot] = Math.min(3, (f.notes[o.slot] || 0) + 1);
        fx(s, { k: 'hit', who: f.slot, vic: o.slot, x: (hx + o.x) / 2, y: hy, z: (hz + o.z) / 2, dmg: hb.dmg * mult, style: m.fx || 'hit', move: f.moveId });
      }
    }
  }
}

function counterHit(s, o, f, hb) {
  // o is countering, f attacked
  o.countering = false;
  const dx = f.x - o.x, dz = f.z - o.z, l = len2(dx, dz) || 1;
  o.face = Math.atan2(dx, dz);
  const dmg = Math.max(8, (hb.dmg || 8) * 1.3);
  launch(s, f, o, { dmg, base: 40, grow: 95, ang: 40 }, dx / l, dz / l, 1);
  o.notes[f.slot] = Math.min(3, (o.notes[f.slot] || 0) + 1);
  o.move = CHARS[o.char].moves.throw; o.moveId = 'counterHit'; o.mf = 0; o.st = 'attack'; o.hitList = [f.slot];
  fx(s, { k: 'counter', who: o.slot, vic: f.slot, x: f.x, y: f.y + 1, z: f.z });
}

function applyDamage(s, o, by, dmg) {
  o.stress = Math.min(999, o.stress + dmg);
  if (by) {
    by.stats.dmg += dmg;
    o.lastHit = by.slot;
    let gain = dmg * 0.32;
    if (hasCond(s, 'earnings')) gain *= 2;
    if (s.buckets.bottom === by.slot) gain *= 1.5;
    by.meter = Math.min(100, by.meter + gain);
  }
  let g2 = dmg * 0.18;
  if (hasCond(s, 'earnings')) g2 *= 2;
  o.meter = Math.min(100, o.meter + g2);
}

export function knockback(stress, dmg, weight, base, grow) {
  const p = stress;
  return ((((p / 10 + (p * dmg) / 20) * 200) / (weight + 100)) * 1.4 + 18) * (grow / 100) + base;
}

function launch(s, o, by, hb, dx, dz, mult, noArmor) {
  // fights are side-on: knockback goes left or right
  dx = Math.abs(dx) > 0.05 ? Math.sign(dx) : (by ? Math.sin(by.face) >= 0 ? 1 : -1 : 1); dz = 0;
  let dmg = hb.dmg * mult;
  if (by) {
    if (by.buffs.refin > 0) dmg *= 1.1;
    if (by.buffs.rogoGood > 0) { dmg *= 2; by.buffs.rogoGood--; }
    if (by.buffs.alpha > 0) dmg *= 3;
    if (s.buckets.top === by.slot && s.fighters.length > 1) dmg *= 1.1;
  }
  if (o.buffs.pto > 0) { fx(s, { k: 'pto', who: o.slot }); return; }
  applyDamage(s, o, by, dmg);
  // armor absorbs flinch and launch
  if (o.buffs.armor > 0 && !noArmor) {
    o.buffs.armor--; fx(s, { k: 'armor', who: o.slot });
    if (by) by.freeze = 5;
    return;
  }
  let kb = knockback(o.stress, dmg, CHARS[o.char].weight, hb.base, hb.grow) * mult;
  if (hasCond(s, 'lowfee')) kb *= 0.85;
  if (hasCond(s, 'bear')) kb *= 0.92;
  const speed = kb * PHYS.kbToSpeed;
  let ang = (hb.ang * Math.PI) / 180;
  if (o.ground && hb.ang < 0) ang = (25 * Math.PI) / 180; // spikes on ground pop up
  const h = Math.cos(ang) * speed, v = Math.sin(ang) * speed;
  o.lx = dx * h; o.lz = dz * h; o.ly = Math.max(0, v); o.vy = v < 0 ? v : 0;
  o.vx = 0; o.vz = 0;
  if (v > 0.5) { o.ground = false; o.y += 0.02; }
  o.hitstun = Math.floor(kb * 0.4);
  o.diPend = true; o.ffall = false; o.dodged = false;
  o.st = 'hurt'; o.move = null; o.countering = false; o.helpless = false; o.sf = 0;
  if (o.grabbing >= 0) { const g = s.fighters[o.grabbing]; if (g) { g.grabbedBy = -1; g.st = 'air'; } o.grabbing = -1; }
  o.face = dx > 0 ? LEFT : RIGHT;
  const fr = Math.min(16, 4 + Math.floor(dmg / 2));
  o.freeze = fr; if (by) by.freeze = fr;
  if (by) by.stats.biggest = Math.max(by.stats.biggest, kb);
  if (kb > 120) fx(s, { k: 'bigHit', who: by ? by.slot : -1, vic: o.slot, kb });
}

// ---------- projectiles ----------
function spawnProjectile(s, f, kind) {
  const sn = Math.sin(f.face), cs = Math.cos(f.face);
  const p = { id: s.nextId++, kind, owner: f.slot, team: f.team, x: f.x + sn * 0.8, y: f.y + 1.1, z: f.z + cs * 0.8, vx: 0, vy: 0, vz: 0, life: 90, hit: [] };
  if (kind === 'formula') {
    const big = f.meter >= 50;
    p.vx = sn * 15; p.vz = cs * 15; p.dmg = big ? 11 : 8; p.base = 18; p.grow = 60; p.ang = 30; p.r = big ? 0.55 : 0.4; p.bounces = big ? 2 : 0; p.big = big;
    // light homing toward nearest rival
    p.home = 0.025;
  } else if (kind === 'paper') {
    p.vx = sn * 13; p.vz = cs * 13; p.dmg = 7; p.base = 22; p.grow = 55; p.ang = 35; p.r = 0.55; p.boomerang = true; p.life = 110;
  } else if (kind === 'notif') {
    p.vx = sn * 19; p.vz = cs * 19; p.dmg = 5; p.base = 14; p.grow = 45; p.ang = 28; p.r = 0.34; p.life = 55; p.home = 0.012;
  } else if (kind === 'take') {
    p.vx = sn * 9.5; p.vz = cs * 9.5; p.dmg = 6; p.base = 20; p.grow = 60; p.ang = 40; p.r = 0.35; p.life = 95; p.growR = 0.012; p.pierce = true;
  } else if (kind === 'pulse') {
    p.dmg = 4; p.base = 12; p.grow = 30; p.ang = 25; p.r = 0.3; p.life = 70;
  } else if (kind === 'pitchbook') {
    p.vx = sn * 14; p.vz = cs * 14; p.vy = 3; p.dmg = 14; p.base = 30; p.grow = 85; p.ang = 35; p.r = 0.5; p.grav = true;
  } else if (kind === 'staple') {
    p.vx = sn * 22; p.vz = cs * 22; p.dmg = 3; p.base = 6; p.grow = 20; p.ang = 20; p.r = 0.25; p.life = 40;
  } else if (kind === 'redpen') {
    p.owner = -1; p.team = -1; p.dmg = 6; p.base = 20; p.grow = 50; p.ang = -40; p.r = 0.35; p.life = 200; p.grav = true;
  }
  s.projectiles.push(p);
  return p;
}

function updateProjectiles(s) {
  const out = [];
  for (const p of s.projectiles) {
    p.life--;
    if (p.home) {
      const owner = s.fighters[p.owner];
      const nr = owner && nearestRival(s, owner, 12);
      if (nr) {
        const dx = nr.o.x - p.x, dz = nr.o.z - p.z, l = len2(dx, dz) || 1, sp = len2(p.vx, p.vz);
        p.vx += (dx / l * sp - p.vx) * p.home; p.vz += (dz / l * sp - p.vz) * p.home;
      }
    }
    if (p.boomerang) {
      const owner = s.fighters[p.owner];
      if (p.life < 70 && owner) {
        const dx = owner.x - p.x, dz = owner.z - p.z, dy = owner.y + 1 - p.y, l = Math.hypot(dx, dy, dz) || 1;
        p.vx += (dx / l * 14 - p.vx) * 0.12; p.vz += (dz / l * 14 - p.vz) * 0.12; p.vy = dy / l * 6;
        if (l < 0.8) p.life = 0;
      }
    }
    if (p.growR) { p.r += p.growR; p.dmg += 0.09; p.base += 0.18; }
    if (p.grav) p.vy -= 22 * DT;
    p.x += p.vx * DT; p.y += p.vy * DT; p.z += p.vz * DT;
    if (p.bounces > 0) {
      if (Math.abs(p.x) > F.maxX && Math.sign(p.vx) === Math.sign(p.x)) { p.vx *= -1; p.bounces--; }
      if (Math.abs(p.z) > F.maxZ && Math.sign(p.vz) === Math.sign(p.z)) { p.vz *= -1; p.bounces--; }
    }
    if (p.grav && p.y < 0.2 && onMainFloor(p.x, p.z)) { p.life = 0; fx(s, { k: 'splat', x: p.x, y: 0.1, z: p.z, kind: p.kind }); }
    // hits
    for (const o of s.fighters) {
      if (o.slot === p.owner || (p.team >= 0 && o.team === p.team) || o.inv > 0 || o.st === 'dead' || o.st === 'out' || o.st === 'ledge') continue;
      if (p.hit.includes(o.slot)) continue;
      if (!hitTest(p.x, p.y, p.z, p.r, o)) continue;
      p.hit.push(o.slot);
      const by = p.owner >= 0 ? s.fighters[p.owner] : null;
      if (o.countering) { if (by) counterHit(s, o, by, p); else o.countering = false; p.life = 0; continue; }
      if (o.st === 'shield') { o.shieldHP -= p.dmg * 1.5; fx(s, { k: 'block', who: o.slot, x: p.x, y: p.y, z: p.z }); p.life = 0; continue; }
      const l = len2(p.vx, p.vz) || 1;
      launch(s, o, by, p, p.vx / l, p.vz / l, 1);
      if (by && by.char === 'SBH') by.notes[o.slot] = Math.min(3, (by.notes[o.slot] || 0) + 1);
      if (by && by.char === 'APTR' && (p.kind === 'notif' || p.kind === 'take') && by.goodwill < 3) { by.goodwill++; if (by.goodwill === 3) fx(s, { k: 'beatReady', who: by.slot }); }
      fx(s, { k: 'hit', who: p.owner, vic: o.slot, x: p.x, y: p.y, z: p.z, dmg: p.dmg, style: p.kind });
      if (!p.boomerang && !p.pierce) p.life = 0;
    }
    if (p.life > 0 && Math.abs(p.x) < 40 && Math.abs(p.z) < 40 && p.y > -10) out.push(p);
  }
  s.projectiles = out;
}

// ---------- structures (nodes, bridges, bowl, bars, tombstone, cash) ----------
function spawnStruct(s, f, kind) {
  const sn = Math.sin(f.face), cs = Math.cos(f.face);
  const id = s.nextId++;
  if (kind === 'node') {
    const mine = s.structs.filter((t) => t.kind === 'node' && t.owner === f.slot);
    if (mine.length >= 2) s.structs.splice(s.structs.indexOf(mine[0]), 1);
    s.structs.push({ id, kind: 'node', owner: f.slot, team: f.team, x: f.x + sn * 0.9, y: f.y, z: f.z + cs * 0.9, life: 60 * 14, uptime: 100, cd: 40 });
    fx(s, { k: 'build', who: f.slot });
  } else if (kind === 'bridge') {
    const L = 5.2;
    const cx = f.x + sn * (L / 2 + 0.3), cz = f.z + cs * (L / 2 + 0.3);
    s.structs.push({ id, kind: 'bridge', owner: f.slot, team: f.team, x: cx, y: f.y, z: cz, yaw: f.face, life: 60 * 4, len: L,
      plat: { id: 'br' + id, x: cx, z: cz, w: 1.3, d: L, y: f.y, yaw: f.face } });
    if (!f.ground) { f.vy = Math.max(f.vy, 2); f.jumps = Math.max(f.jumps, 0); f.helpless = false; }
    fx(s, { k: 'build', who: f.slot });
  } else if (kind === 'bowl') {
    const existing = s.structs.find((t) => t.kind === 'bowl' && t.owner === f.slot);
    if (existing && Math.hypot(existing.x - f.x, existing.z - f.z) < 2) {
      existing.pieces = 6; fx(s, { k: 'restock', who: f.slot });
      return;
    }
    if (existing) s.structs.splice(s.structs.indexOf(existing), 1);
    if (!f.ground) return;
    s.structs.push({ id, kind: 'bowl', owner: f.slot, team: f.team, x: f.x + sn * 0.9, y: f.y, z: f.z + cs * 0.9, pieces: 6, refill: 0, life: 99999, cd: {} });
    fx(s, { k: 'bowl', who: f.slot });
  } else if (kind === 'bar') {
    s.structs.push({ id, kind: 'bar', owner: f.slot, x: f.x, y: f.y - 0.2, z: f.z, life: 120, plat: { id: 'bar' + id, x: f.x, z: f.z, w: 1.4, d: 1.4, y: f.y - 0.2 } });
  }
}

function updateStructs(s) {
  const out = [];
  for (const t of s.structs) {
    t.life--;
    if (t.kind === 'node') {
      if (--t.cd <= 0) {
        t.cd = 110;
        const owner = s.fighters[t.owner];
        let best = null, bd = 12;
        for (const o of s.fighters) {
          if (o.team === t.team || o.st === 'dead' || o.st === 'out') continue;
          const d = Math.hypot(o.x - t.x, o.y - t.y, o.z - t.z);
          if (d < bd) { bd = d; best = o; }
        }
        if (best && owner) {
          const p = spawnProjectile(s, owner, 'pulse');
          p.x = t.x; p.y = t.y + 0.9; p.z = t.z;
          const dx = best.x - t.x, dy = best.y + 1 - p.y, dz = best.z - t.z, l = Math.hypot(dx, dy, dz) || 1;
          p.vx = dx / l * 12; p.vy = dy / l * 12; p.vz = dz / l * 12;
          fx(s, { k: 'pulse', x: t.x, y: t.y + 0.9, z: t.z });
        }
      }
      // network link between two nodes
      const mate = s.structs.find((u) => u !== t && u.kind === 'node' && u.owner === t.owner);
      if (mate && t.id < mate.id && s.t % 18 === 0) {
        for (const o of s.fighters) {
          if (o.team === t.team || o.inv > 0 || o.st === 'dead' || o.st === 'out') continue;
          if (o.y > t.y + 1.6) continue;
          const d = segDist(o.x, o.z, t.x, t.z, mate.x, mate.z);
          if (d < 0.5) {
            launch(s, o, s.fighters[t.owner], { dmg: 3, base: 10, grow: 30, ang: 60 }, 0, 0, 1);
            fx(s, { k: 'hit', who: t.owner, vic: o.slot, x: o.x, y: o.y + 1, z: o.z, dmg: 3, style: 'ping' });
          }
        }
      }
      // structures take damage from hits nearby (uptime)
      for (const f of s.fighters) {
        if (f.team === t.team || f.st !== 'attack' || !f.move?.hb || f.mf !== f.move.s) continue;
        const hb = f.move.hb[0];
        const hx = f.x + Math.sin(f.face) * hb.f, hz = f.z + Math.cos(f.face) * hb.f;
        if (Math.hypot(hx - t.x, hz - t.z) < hb.r + 0.6) { t.uptime -= (hb.dmg || 5) * 4; fx(s, { k: 'hit', x: t.x, y: t.y + 0.6, z: t.z, dmg: 2, style: 'ping' }); }
      }
      if (t.uptime <= 0) { t.life = 0; fx(s, { k: 'crash', x: t.x, y: t.y, z: t.z }); }
    } else if (t.kind === 'bowl') {
      if (t.pieces < 6 && ++t.refill > 60 * 5) { t.pieces++; t.refill = 0; }
      for (const o of s.fighters) {
        if (o.st === 'dead' || o.st === 'out') continue;
        if ((t.cd[o.slot] || 0) > s.t) continue;
        if (t.pieces > 0 && Math.hypot(o.x - t.x, o.z - t.z) < 0.9 && Math.abs(o.y - t.y) < 0.6) {
          t.pieces--; t.cd[o.slot] = s.t + 90;
          const choc = rng(s) < 0.4;
          if (choc) { o.buffs.speed = Math.max(o.buffs.speed, 180); }
          else o.stress = Math.max(0, o.stress - 3);
          const owner = s.fighters[t.owner];
          if (owner && o.slot !== owner.slot) { owner.goodwill = Math.min(3, owner.goodwill + 1); fx(s, { k: 'goodwillGain', who: owner.slot }); }
          fx(s, { k: 'candy', who: o.slot, choc, x: t.x, y: t.y + 0.4, z: t.z });
        }
      }
    } else if (t.kind === 'tomb') {
      if (t.y > 0) {
        t.vy = (t.vy || 0) - 30 * DT; t.y = Math.max(0, t.y + t.vy * DT);
        if (t.plat) t.plat.y = t.y + 1.6;
        if (t.y <= 0 && !t.landed) {
          t.landed = true; fx(s, { k: 'tombland', x: t.x, y: 0, z: t.z });
          for (const o of s.fighters) if (o.st !== 'dead' && o.st !== 'out' && Math.hypot(o.x - t.x, o.z - t.z) < 1.6 && o.y < 1.5) {
            const dx = o.x - t.x, dz = o.z - t.z, l = len2(dx, dz) || 1;
            launch(s, o, null, { dmg: 12, base: 40, grow: 70, ang: 50 }, dx / l, dz / l, 1);
          }
        }
      }
    } else if (t.kind === 'cash') {
      if (t.y > 0.3) t.y -= 3.5 * DT;
      for (const o of s.fighters) {
        if (o.st === 'dead' || o.st === 'out') continue;
        if (Math.hypot(o.x - t.x, o.z - t.z) < 0.9 && Math.abs(o.y + 0.6 - t.y) < 1.2) {
          o.meter = Math.min(100, o.meter + 12); t.life = 0;
          fx(s, { k: 'cash', who: o.slot, x: t.x, y: t.y, z: t.z });
          break;
        }
      }
    }
    if (t.life > 0) out.push(t);
  }
  s.structs = out;
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// ---------- items ----------
function itemTable(s) {
  const t = {};
  for (const k in ITEMS) t[k] = ITEMS[k].weight;
  // bottom bucket gets better odds of good stuff when items are near them (handled at pickup), keep table plain
  return t;
}

function spawnItem(s, type, x, z) {
  if (x === undefined) {
    x = (rng(s) * 2 - 1) * (F.maxX - 1.5);
    z = PZ;
  }
  s.items.push({ id: s.nextId++, type, x, y: 6, z, vy: 0, life: 60 * 16 });
  fx(s, { k: 'itemDrop', type, x, z });
}

function updateItems(s) {
  if (!hasCond(s, 'quiet') && s.t >= s.itemsBlockedUntil) {
    if (--s.nextItem <= 0) {
      const rate = hasCond(s, 'bull') ? 0.5 : 1;
      s.nextItem = Math.floor((60 * 7 + rng(s) * 60 * 6) * rate);
      if (s.items.length < 4) spawnItem(s, weightedPick(s, itemTable(s)));
    }
  }
  const out = [];
  for (const it of s.items) {
    it.life--;
    // fall to floor or platform
    if (it.y > 0) {
      it.vy -= 9 * DT; it.vy = Math.max(it.vy, -4); // little parachute drift
      let ny = it.y + it.vy * DT, floorY = 0;
      for (const p of allPlatforms(s)) if (onPlatform(p, it.x, it.z) && it.y >= p.y && ny <= p.y) floorY = Math.max(floorY, p.y);
      if (ny <= floorY) { ny = floorY; it.vy = 0; it.landed = true; }
      it.y = ny;
    }
    let taken = false;
    for (const o of s.fighters) {
      if (o.st === 'dead' || o.st === 'out' || o.st === 'grabbed') continue;
      if (Math.hypot(o.x - it.x, o.z - it.z) < 0.95 && it.y - o.y < 1.8 && it.y - o.y > -0.6) {
        if (ITEMS[it.type].kind === 'throw' && o.held) continue;
        pickup(s, o, it.type);
        taken = true;
        break;
      }
    }
    if (!taken && it.life > 0) out.push(it);
  }
  s.items = out;
}

function pickup(s, f, type) {
  f.stats.items++;
  const b = f.buffs;
  let result = null;
  switch (type) {
    case 'coldbrew': b.speed = 60 * 8; break;
    case 'dinner': f.stress = Math.max(0, f.stress - 30); break;
    case 'pitchbook': f.held = { type: 'pitchbook', uses: 1 }; break;
    case 'stapler': f.held = { type: 'stapler', uses: 3 }; break;
    case 'dealtoy': b.armor = 3; break;
    case 'refinitiv': b.refin = 60 * 10; break;
    case 'rogo': {
      const good = rng(s) < (s.buckets.bottom === f.slot ? 0.65 : 0.5);
      if (good) { b.rogoGood = 3; result = 'sourced'; }
      else {
        result = 'wrong';
        f.stress += 8; f.st = 'dizzy'; f.sf = 60; f.move = null;
      }
      break;
    }
    case 'alphasense': {
      const ok = rng(s) < 0.3;
      if (ok) { b.alpha = 60 * 8; f.meter = 100; result = 'granted'; }
      else result = 'denied';
      break;
    }
    case 'nocomments': b.armor = Math.max(b.armor, 2); f.shieldHP = 100; f.meter = Math.min(100, f.meter + 50); f.hitstun = 0; b.nocom = 120; if (f.st === 'dizzy') f.st = 'idle'; break;
    case 'vp': b.vp = 1; break;
    case 'pto': b.pto = 60 * 6; break;
  }
  fx(s, { k: 'pickup', who: f.slot, type, result });
}

function useHeld(s, f, aim) {
  if (aim && len2(aim[0], aim[1]) > 0.1) f.face = Math.atan2(aim[0], aim[1]);
  else { const nr = nearestRival(s, f); if (nr) f.face = aimAt(f, nr.o); }
  const h = f.held;
  spawnProjectile(s, f, h.type === 'pitchbook' ? 'pitchbook' : 'staple');
  h.uses--;
  if (h.uses <= 0) f.held = null;
  f.st = 'attack'; f.move = CHARS[f.char].moves.sspec; f.moveId = 'itemThrow'; f.mf = f.move.s + 1; f.hitList = [];
  fx(s, { k: 'throwItem', who: f.slot, type: h.type });
}

// ---------- NPCs (MD walk-by, VP) ----------
function updateNpcs(s) {
  const out = [];
  for (const n of s.npcs) {
    n.t++;
    if (n.kind === 'md') {
      n.x = -14 + (n.t / n.dur) * 28;
    }
    if (n.t < n.dur) out.push(n);
  }
  s.npcs = out;
}

// ---------- deal breaks ----------
function updateBreaks(s) {
  if (s.brk && s.t >= s.brk.until) endBreak(s);
  if (--s.nextBreak > 0 || s.brk) return;
  s.nextBreak = 60 * (30 + Math.floor(rng(s) * 16));
  const bottom = s.buckets.bottom;
  const pool = ['dealdies', 'pitchmoved', 'printshop', 'comments', 'rogue', 'mdwalk', 'nocomments', 'signed'];
  if (bottom >= 0) pool.push('vpbackup', 'vpbackup');
  if (hasCond(s, 'quiet')) { pool.splice(pool.indexOf('printshop'), 1); pool.splice(pool.indexOf('nocomments'), 1); }
  if (s.fighters.length < 2) pool.splice(pool.indexOf('rogue'), 1);
  const id = pick(s, pool);
  startBreak(s, id);
}

function startBreak(s, id) {
  const b = { id, until: s.t + 60 * 4 };
  switch (id) {
    case 'dealdies': {
      for (const f of s.fighters) f.meter = 0;
      const tid = s.nextId++;
      const x = (rng(s) * 2 - 1) * 6, z = (rng(s) * 2 - 1) * 3;
      s.structs.push({ id: tid, kind: 'tomb', x, y: 9, z, vy: 0, life: 60 * 11, plat: { id: 'tomb' + tid, x, z, w: 1.6, d: 0.9, y: 10.6 } });
      break;
    }
    case 'pitchmoved': {
      const earlier = rng(s) < 0.5 && s.timeLeft > 60 * 45;
      s.timeLeft += earlier ? -60 * 30 : 60 * 30;
      s.day = !s.day;
      b.earlier = earlier;
      break;
    }
    case 'printshop': s.itemsBlockedUntil = s.t + 60 * 20; b.until = s.t + 60 * 20;
      for (const f of s.fighters) if (f.held?.type === 'pitchbook') f.held = null;
      break;
    case 'comments': b.until = s.t + 60 * 10; break;
    case 'rogue': {
      b.until = s.t + 60 * 10;
      const fs = s.fighters.filter((f) => f.st !== 'out');
      if (s.mode === '2v2' && fs.length === 4) {
        // one player from each team swaps sides
        const t0 = fs.filter((f) => f.team === 0), t1 = fs.filter((f) => f.team === 1);
        const a = pick(s, t0), c = pick(s, t1);
        b.swapTeams = [a.slot, c.slot];
        a.team = 1; c.team = 0;
      } else if (fs.length >= 2) {
        const chars = fs.map((f) => f.char);
        fs.forEach((f, i) => { f.char = chars[(i + 1) % chars.length]; });
        b.swapChars = true;
      }
      break;
    }
    case 'mdwalk': {
      b.until = s.t + 60 * 6;
      s.npcs.push({ id: s.nextId++, kind: 'md', t: 0, dur: 60 * 6, x: -14, z: F.minZ - 0.2 + 0.0 });
      for (const f of s.fighters) f.mdSins = 0;
      break;
    }
    case 'nocomments': spawnItem(s, 'nocomments', 0, 0); break;
    case 'vpbackup': {
      const f = s.fighters[s.buckets.bottom];
      if (f) { f.buffs.vp = 1; b.who = f.slot; }
      break;
    }
    case 'signed': b.until = s.t + 60 * 10; break;
  }
  s.brk = b;
  fx(s, { k: 'break', id, who: b.who, earlier: b.earlier });
}

function endBreak(s) {
  const b = s.brk;
  if (b.id === 'rogue') {
    if (b.swapTeams) {
      for (const sl of b.swapTeams) s.fighters[sl].team = s.fighters[sl].baseTeam;
    }
    if (b.swapChars) for (const f of s.fighters) f.char = f.baseChar;
    fx(s, { k: 'breakEnd', id: 'rogue' });
  }
  s.brk = null;
}

// ongoing break effects run inside updateBreaks via timers; comments + signed drop things every few frames
function breakTick(s) {
  if (!s.brk) return;
  if (s.brk.id === 'comments' && s.t % 14 === 0) {
    const p = spawnProjectile(s, { slot: -1, team: -1, x: 0, y: 0, z: 0, face: 0 }, 'redpen');
    p.x = (rng(s) * 2 - 1) * F.maxX; p.z = PZ; p.y = 9; p.vx = 0; p.vz = 0; p.vy = -2;
  }
  if (s.brk.id === 'signed' && s.t % 24 === 0) {
    const x = (rng(s) * 2 - 1) * (F.maxX - 1), z = PZ;
    s.structs.push({ id: s.nextId++, kind: 'cash', x, y: 7, z, life: 60 * 6 });
  }
}

// ---------- buckets and end ----------
function updateBuckets(s) {
  const alive = s.fighters.filter((f) => f.st !== 'out');
  if (alive.length < 2) return;
  const score = (f) => f.lives * 1000 - f.stress;
  const sorted = alive.slice().sort((a, b) => score(b) - score(a));
  const best = sorted[0], worst = sorted[sorted.length - 1];
  const gap = score(best) - score(worst);
  const top = gap >= 40 ? best.slot : -1;
  const bottom = gap >= 40 ? worst.slot : -1;
  if (top !== s.buckets.top && top >= 0) fx(s, { k: 'topBucket', who: top });
  s.buckets.top = top; s.buckets.bottom = bottom;
}

function checkEnd(s) {
  breakTick(s);
  const teamsAlive = new Set(s.fighters.filter((f) => f.st !== 'out' && !(f.st === 'dead' && f.lives <= 0)).map((f) => f.baseTeam ?? f.team));
  let over = false;
  if (teamsAlive.size <= 1 && s.fighters.length > 1) over = true;
  if (s.timeLeft <= 0) over = true;
  if (!over) return;
  // winner: most lives, then lowest stress, per team
  const teams = {};
  for (const f of s.fighters) {
    const t = f.baseTeam ?? f.team;
    teams[t] = teams[t] || { lives: 0, stress: 0, slots: [] };
    teams[t].lives += Math.max(0, f.lives);
    teams[t].stress += f.stress;
    teams[t].slots.push(f.slot);
  }
  const ranked = Object.entries(teams).sort((a, b) => b[1].lives - a[1].lives || a[1].stress - b[1].stress);
  s.winner = Number(ranked[0][0]);
  s.phase = 'over'; s.phaseT = 0;
  fx(s, { k: 'gameover', team: s.winner });
}

// Team identity must survive Rogue Staffing swaps
export function lockTeams(s) { for (const f of s.fighters) f.baseTeam = f.team; }

function separateFighters(s) {
  const fs = s.fighters;
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    const a = fs[i], b = fs[j];
    if (a.st === 'dead' || b.st === 'dead' || a.st === 'out' || b.st === 'out' || a.grabbedBy >= 0 || b.grabbedBy >= 0) continue;
    if (Math.abs(a.y - b.y) > 1.2) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 0.75 && d > 0.0001) {
      const push = (0.75 - d) * 0.25;
      a.x -= dx / d * push; a.z -= dz / d * push; b.x += dx / d * push; b.z += dz / d * push;
    } else if (d <= 0.0001) { a.x -= 0.05; b.x += 0.05; }
  }
}
