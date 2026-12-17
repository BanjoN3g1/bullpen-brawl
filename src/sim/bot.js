// CPU opponents: Summer Intern (1), Associate (2), MD (3).
import { ARENA } from './data.js';

const F = ARENA.floor;

export function botInput(s, slot, mem) {
  const f = s.fighters[slot];
  const out = { mx: 0, mz: 0, sy: 0, jump: false, shield: false, charge: false, acts: [] };
  if (!f || f.st === 'dead' || f.st === 'out' || s.phase !== 'fight') return out;
  const lvl = f.bot || 2;
  mem.cd = (mem.cd || 0) - 1;
  if (mem.chargeT > 0) { mem.chargeT--; out.charge = true; }
  const react = lvl === 1 ? 26 : lvl === 2 ? 14 : 7;

  // pick target
  let tgt = null, td = 1e9;
  for (const o of s.fighters) {
    if (o === f || o.team === f.team || o.st === 'dead' || o.st === 'out') continue;
    const d = Math.hypot(o.x - f.x, o.z - f.z);
    if (d < td) { td = d; tgt = o; }
  }

  // ---- recovery: get back to the floor ----
  const off = f.x < F.minX || f.x > F.maxX || f.z < F.minZ || f.z > F.maxZ;
  if (f.st === 'ledge') { if (Math.random() < 0.08) out.acts.push({ k: 'jump' }); out.jump = true; return out; }
  if (off && !f.ground) {
    const dx = -f.x, dz = -f.z, l = Math.hypot(dx, dz) || 1;
    out.mx = dx / l; out.mz = dz / l;
    if (f.vy + f.ly < 1) {
      if (f.jumps > 0) { out.acts.push({ k: 'jump' }); out.jump = true; }
      else if (!f.helpless && f.y < 1.5) {
        if (f.char === 'AGR' && Math.random() < 0.4 && f.y > -1) out.acts.push({ k: 'spc', dir: 'side', aim: [dx / l, dz / l] });
        else out.acts.push({ k: 'spc', dir: 'up', aim: null });
      }
    }
    return out;
  }
  if (!tgt) return out;

  // items nearby are tempting
  let goal = tgt;
  if (!f.held) {
    for (const it of s.items) {
      const d = Math.hypot(it.x - f.x, it.z - f.z);
      if (d < 4 && d < td && it.y < 1.5) { goal = it; break; }
    }
  }
  // avoid MD walk-by
  const mdWalk = s.brk?.id === 'mdwalk';

  const dx = goal.x - f.x, dz = goal.z - f.z, dl = Math.hypot(dx, dz) || 1;
  // keep away from the edge if hurt
  let mx = dx / dl, mz = dz / dl;
  const nearEdge = f.x < F.minX + 1.2 || f.x > F.maxX - 1.2 || f.z < F.minZ + 1.2 || f.z > F.maxZ - 1.2;
  if (nearEdge && f.stress > 60) { mx = -f.x / 10 + mx * 0.3; mz = -f.z / 10 + mz * 0.3; }
  const wantRange = f.char === 'AGR' ? 1.5 : 1.4;
  if (goal === tgt && td < wantRange * 0.8) { mx *= 0.15; mz *= 0.15; }
  if (lvl === 1) { mx *= 0.75; mz *= 0.75; }
  out.mx = mx; out.mz = mz;

  // jump to reach targets above
  if (tgt.y > f.y + 1.2 && td < 3 && f.ground && Math.random() < 0.05 * lvl) { out.acts.push({ k: 'jump' }); out.jump = true; }

  // shield when a rival is attacking close by
  if (lvl >= 2 && tgt.st === 'attack' && td < 2.2 && f.ground && Math.random() < (lvl === 3 ? 0.35 : 0.15)) {
    out.shield = true; mem.shieldT = 12;
  }
  if (mem.shieldT > 0) { mem.shieldT--; out.shield = true; if (mem.shieldT === 0 && td < 1.5) out.acts.push({ k: 'grab' }); return out; }

  if (mem.cd > 0 || mdWalk) return out;

  // super when ready and close
  if (f.meter >= 100 && td < 6) { out.acts.push({ k: 'super' }); mem.cd = 60; return out; }

  const aim = [(tgt.x - f.x) / (td || 1), (tgt.z - f.z) / (td || 1)];
  if (td < 1.9 && Math.abs(tgt.y - f.y) < 1.5) {
    const r = Math.random();
    const sx = Math.sign(tgt.x - f.x) || 1;
    const above = tgt.y > f.y + 1.1, below = tgt.y < f.y - 0.9;
    const dir = above ? [0, 1] : below && !f.ground ? [0, -1] : r < 0.45 ? [0, 0] : r < 0.75 ? [sx, 0] : f.ground ? [0, -1] : [sx, 0];
    if (tgt.stress > 85 && r < 0.35 && f.ground) { out.acts.push({ k: 'smashStart', dir: above ? [0, 1] : [sx, 0] }); mem.chargeT = lvl === 3 ? 6 : 14; }
    else if (r < 0.12 && f.ground) out.acts.push({ k: 'grab' });
    else out.acts.push({ k: 'atk', dir });
    mem.cd = react;
  } else if (td < 7 && Math.random() < 0.03 * lvl) {
    out.acts.push({ k: 'spc', dir: Math.random() < 0.6 ? 'n' : 'side', aim: [Math.sign(tgt.x - f.x) || 1, 0] });
    mem.cd = react + 10;
  } else if (f.char === 'AGR' && Math.random() < 0.004 && f.ground) {
    out.acts.push({ k: 'spc', dir: 'down' });
    mem.cd = react;
  }
  return out;
}
