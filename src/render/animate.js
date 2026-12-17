// Maps the sim's fighter state onto animation clips: which clip, at what time, with what layered motion.
// Attacks follow the move's frame data: startup plays the wind-up (slow, then a snap), the active frames
// hold the strike, endlag plays the follow-through and recovery.
import { TransformNode } from './bjs.js';
import { PHYS } from '../sim/data.js';

const M = (clip, t0, hit, end, o = {}) => ({ clip, t0, hit, end, ...o });
// t0 = where the wind-up starts in the clip, hit = the moment of impact, end = where recovery ends (seconds)
const BASE = {
  jab1: M('uJab', 0.08, 0.27, 0.6),
  jab2: M('uCross', 0.12, 0.42, 0.85),
  jab3: M('kick', 0.1, 0.4, 0.9),
  reach: M('punch', 0.12, 0.47, 1.1),
  dashatk: M('dwSlice', 0.2, 0.6, 1.1),
  utilt: M('magicRaise', 0.0, 0.32, 1.0),
  dtilt: M('dwStab', 0.12, 0.4, 1.0),
  smash: M('chop2h', 0.15, 0.82, 1.6),
  upsmash: M('cheer', 0.0, 0.2, 0.9),
  dsmash: M('spinning', 0.0, 0.3, 0.66),
  nair: M('spinning', 0.0, 0.2, 0.66),
  fair: M('sliceDiag', 0.1, 0.48, 0.95),
  bair: M('kick', 0.1, 0.4, 0.9, { turn: true }),
  uair: M('cheer', 0.0, 0.2, 0.8),
  dair: M('chop1h', 0.2, 0.62, 1.0),
  nspec: M('uSpell', 0.0, 0.18, 0.5),
  sspec: M('throw', 0.25, 0.66, 1.3),
  uspec: M('jumpChop', 0.2, 0.42, 0.62, { hip: [0, 0, 0] }),
  dspec: M('block', 0.0, 0.3, 1.0),
  grab: M('interact', 0.0, 0.2, 1.0),
  throw: M('throw', 0.4, 0.66, 1.3),
  superm: M('magicSummon', 0.0, 1.2, 2.6),
};
const PER_CHAR = {
  SBH: {
    reach: { prop: 'laptop' }, smash: { prop: 'paper' }, dspec: { prop: 'pad' }, dashatk: { prop: 'laptop' },
  },
  APTR: {
    jab1: { prop: 'phone' }, jab2: { prop: 'phone2' }, reach: { prop: 'laptop' }, dashatk: { prop: 'laptop' },
    smash: M('dwChop', 0.2, 0.6, 1.3, { prop: 'laptop', prop2: 'laptop2' }),
    dsmash: { prop: 'laptop', prop2: 'laptop2' },
    fair: { prop: 'laptop' }, dair: { prop: 'laptop2' },
    nspec: M('dwStab', 0.1, 0.38, 1.0, { prop: 'phone', prop2: 'phone2' }),
    sspec: M('uPistol', 0.0, 0.25, 0.8, { prop: 'phone' }),
    dspec: M('idleB', 0.0, 0.3, 0.9),
    superm: M('uTalk', 0.0, 1.0, 2.2, { prop: 'phone' }),
  },
  AGR: {
    reach: M('stab1h', 0.1, 0.42, 1.0, { prop: 'tape' }),
    smash: M('uSword', 0.15, 0.55, 1.4, { prop: 'beam' }),
    upsmash: { prop: 'hat' }, utilt: { prop: 'hat' }, fair: { prop: 'wrench' }, dair: { prop: 'wrench' },
    nspec: M('magicCast', 0.0, 0.3, 0.66),
    sspec: M('stab2h', 0.1, 0.4, 1.1),
    uspec: M('ledge', 0, 0, 0, { hip: [0, 0, 0] }),
    dspec: M('pickup', 0.1, 0.55, 1.2),
  },
};
const specCache = {};
export function moveSpec(char, id) {
  const k = char + id;
  if (!(k in specCache)) specCache[k] = BASE[id] ? { ...BASE[id], ...(PER_CHAR[char]?.[id] || {}) } : null;
  return specCache[k];
}

function moveTime(sp, m, mf) {
  const s = Math.max(1, m.s), a = Math.max(1, m.a), e = Math.max(1, m.e);
  const hold = 0.05;
  if (mf < s) { const u = mf / s; return sp.t0 + (sp.hit - sp.t0) * (u * u * (1.6 - 0.6 * u)); }
  if (mf < s + a) return sp.hit + ((mf - s) / a) * hold;
  const u = Math.min(1, (mf - s - a) / e);
  return sp.hit + hold + (sp.end - sp.hit - hold) * (1 - (1 - u) * (1 - u));
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HIP_Y = [0, 1, 0], HIP_ALL = [1, 1, 1], HIP_NONE = [0, 0, 0];

function setupAttach(rig) {
  // props hang off the model's hand bones; the holder undoes the skeleton's centimetre scale
  const mk = (bone, name) => {
    const n = new TransformNode(name, rig.root.getScene());
    n.parent = rig.nodes[bone];
    const s = 1 / rig.anim.db.hipScale; n.scaling.copyFromFloats(s, s, s);
    return n;
  };
  const R = mk('RightHand', 'attR'), L = mk('LeftHand', 'attL'), H = mk('Head', 'attH');
  R.rotation.x = Math.PI; L.rotation.x = Math.PI;
  for (const k in rig.props) {
    const p = rig.props[k];
    if (p.parent === rig.parts.handR) { p.parent = R; if (k === 'beam') { p.rotation.x = Math.PI / 2; p.position.copyFromFloats(0, -1.15, 0); } else if (k === 'tape') { p.rotation.x = 0; p.position.copyFromFloats(0, 0, -1.15); } }
    else if (p.parent === rig.parts.handL) p.parent = L;
    else if (p.parent === rig.parts.neck) { p.parent = H; p.position.y = k === 'pods' ? 0.085 : 0.2; if (k === 'pods') p.position.z = 0.02; }
  }
  rig.attached = true;
}

export function animateFighter(rig, f, time, moves, dt) {
  const A = rig.anim;
  if (!A) return false;
  if (!rig.attached) setupAttach(rig);
  if (rig.debugClip) {
    A.play(rig.debugClip.name, rig.debugClip.t, 1, { fade: 0, key: rig.debugClip.name + rig.debugClip.t }); A.apply(HIP_ALL); return true;
  }
  const st = f.st;
  const body = rig.body;
  body.position.copyFromFloats(0, 0.92, 0); body.rotation.copyFromFloats(0, 0, 0);
  for (const k in rig.props) { const p = rig.props[k]; if (p.alwaysOn) continue; if (p.isVisible) { p.isVisible = false; p.getChildMeshes().forEach((c) => (c.isVisible = false)); } }
  const show = (k) => { const p = rig.props[k]; if (!p) return; p.isVisible = true; p.getChildMeshes().forEach((c) => (c.isVisible = true)); };
  rig.bubble.isVisible = false;
  if (f.held) show(f.held.type === 'pitchbook' ? 'heldBook' : 'heldStapler');

  // transitions the sim does not flag: landings and double jumps
  if (rig.prevGround === false && f.ground && st !== 'hurt') rig.landA = 0.2;
  if (rig.prevJumps !== undefined && f.jumps < rig.prevJumps && !f.ground) rig.flipT = 0;
  rig.prevGround = f.ground; rig.prevJumps = f.jumps;
  if (rig.landA > 0) rig.landA -= dt;
  if (f.ground) rig.flipT = undefined;
  if (st !== 'hurt') rig.spin = 0;
  const speed = Math.abs(f.vx);
  let hip = HIP_Y;

  if (st === 'attack' && f.move) {
    const sp = moveSpec(f.char, f.moveId) || BASE.jab1;
    const t = moveTime(sp, f.move, f.mf);
    A.play(sp.clip, t, dt, { key: 'atk:' + f.moveId, fade: 0.05 });
    hip = sp.hip || HIP_ALL;
    if (sp.prop) show(sp.prop); if (sp.prop2) show(sp.prop2);
    if (sp.turn) { const tot = f.move.s + f.move.a + f.move.e; body.rotation.y = Math.PI * clamp(Math.min(f.mf / Math.max(1, f.move.s), (tot - f.mf) / Math.max(1, f.move.e * 0.6)), 0, 1); }
    if (f.moveId === 'uspec' && f.char !== 'AGR') body.rotation.x = 0.5;
    if (f.moveId === 'nair' || f.moveId === 'dsmash') { /* the clip already spins */ }
  } else if (st === 'charge') {
    const id = f.smashId || 'smash';
    const sp = moveSpec(f.char, id) || BASE.smash;
    const t = sp.t0 + (sp.hit - sp.t0) * 0.55 + Math.sin(time * 40) * 0.008;
    A.play(sp.clip, t, dt, { key: 'charge:' + id, fade: 0.12 });
    hip = HIP_ALL;
    if (sp.prop) show(sp.prop); if (sp.prop2) show(sp.prop2);
    A.nudge('Spine', Math.sin(time * 38) * 0.02, 0, Math.sin(time * 31) * 0.02);
  } else if (st === 'squat') {
    const u = 1 - (f.sqT || 0) / PHYS.jumpSquat;
    A.play('jumpStart', 0.08 + u * 0.22, dt, { key: 'squat', fade: 0.03 });
  } else if (st === 'lag') {
    const u = 1 - (f.lagT || 0) / 10;
    A.play('land', 0.2 + clamp(u, 0, 1) * 0.3, dt, { key: 'land', fade: 0.04 });
  } else if (st === 'roll') {
    A.play('uRoll', 0.15 + (f.dT / 24) * 1.0, dt, { key: 'roll', fade: 0.04 });
  } else if (st === 'spot') {
    const u = f.dT / 22;
    A.play('dodgeB', Math.sin(u * Math.PI) * 0.16, dt, { key: 'spot', fade: 0.04 });
    hip = HIP_NONE; body.rotation.y = Math.sin(u * Math.PI) * 1.2;
  } else if (st === 'dodge') {
    A.play('uRoll', 0.55, dt, { key: 'airdodge', fade: 0.06 });
    hip = HIP_NONE;
    body.rotation.x = clamp(f.dT / 18, 0, 1) * Math.PI * 2;
  } else if (st === 'shield') {
    A.play('block', time, dt, { key: 'shield', loop: true, fade: 0.06 });
    rig.bubble.isVisible = true;
    const s = 0.45 + 0.55 * clamp(f.shieldHP / 100, 0, 1);
    rig.bubble.scaling.copyFromFloats(s, s, s);
  } else if (st === 'hurt' || st === 'grabbed') {
    const lsp = Math.hypot(f.lx, f.ly);
    if (st === 'hurt' && (lsp > 5 || !f.ground)) {
      // launched: flung-back pose, tumbling faster the harder the hit
      if (f.freeze > 0) A.play('hitB', 0.1, dt, { key: 'impact', fade: 0.02 });
      else {
        A.play('deathA', 0.3, dt, { key: 'tumble', fade: 0.1 });
        rig.spin = (rig.spin || 0) + dt * clamp(lsp * 0.9, 5, 20);
        body.rotation.x = -rig.spin;
      }
      hip = HIP_NONE;
    } else {
      if (f.freeze > 0 || rig.hurtKey !== f.lastHitT) { rig.hurtT = 0; rig.hurtKey = f.lastHitT; }
      rig.hurtT = (rig.hurtT || 0) + (f.freeze > 0 ? 0 : dt);
      A.play('hitA', 0.06 + rig.hurtT, dt, { key: 'flinch', fade: 0.03 });
      hip = HIP_NONE;
    }
  } else if (st === 'dizzy') {
    A.play('hitB', 0.3 + Math.sin(time * 2.4) * 0.12, dt, { key: 'dizzy', fade: 0.15 });
    A.nudge('Spine', 0, 0, Math.sin(time * 2.4) * 0.15); hip = HIP_NONE;
  } else if (st === 'ledge') {
    A.play('ledge', 0, dt, { key: 'ledge', fade: 0.06 });
    body.position.y = 0.92 - 0.62;
    A.nudge('LeftUpLeg', Math.sin(time * 2.2) * 0.08 - 0.1, 0, 0); A.nudge('RightUpLeg', Math.sin(time * 2.2 + 1) * 0.08 + 0.05, 0, 0);
  } else if (!f.ground) {
    if (rig.flipT !== undefined && rig.flipT < 0.42) {
      rig.flipT += dt;
      const u = clamp(rig.flipT / 0.42, 0, 1);
      A.play('uRoll', 0.55, dt, { key: 'flip', fade: 0.05 });
      body.rotation.x = (u * u * (3 - 2 * u)) * Math.PI * 2;
      hip = HIP_NONE;
    } else if (f.vy > 1.5) {
      A.play('jumpStart', 0.6, dt, { key: 'rise', fade: 0.07, mixWith: { name: 'jumpIdle', t: time, loop: true, w: clamp(1 - f.vy / 9, 0, 1) } });
    } else {
      A.play('jumpIdle', time * (f.ffall ? 2.2 : 1), dt, { key: 'fall', loop: true, fade: 0.14 });
    }
    // lean into the drift
    body.rotation.x += clamp(speed * 0.02, 0, 0.2);
  } else if (rig.landA > 0 && speed < 4) {
    A.play('land', 0.22 + (0.2 - rig.landA) * 1.4, dt, { key: 'landing', fade: 0.03 });
  } else if (st === 'run' || speed > 1.2) {
    rig.ph = (rig.ph || 0) + dt * clamp(speed / 3.3, 0.6, 3.4);
    const dur = 0.8;
    const walkW = clamp(1 - (speed - 2.5) / 3, 0, 1);
    A.play('run', rig.ph * dur, dt, { key: 'run', loop: true, fade: 0.08, mixWith: walkW > 0 ? { name: 'walk', t: rig.ph * 1.0667, loop: true, w: walkW } : null });
    A.nudge('Hips', clamp(speed * 0.022, 0, 0.3) + (f.dashT > 0 ? 0.12 : 0), 0, 0);
  } else if (f.taunt > 0) {
    A.play(f.char === 'AGR' ? 'wave' : 'uTalk', time, dt, { key: 'taunt', loop: true, fade: 0.12 });
    if (f.char === 'SBH') show('wine'); if (f.char === 'APTR') show('phone');
  } else {
    A.play('idle', time * 1.15, dt, { key: 'idle', loop: true, fade: 0.14 });
  }
  A.apply(hip);
  return true;
}

// a pose for menus and the results screen
export function poseClip(rig, name, t, dt) {
  if (!rig.anim) return false;
  if (!rig.attached) setupAttach(rig);
  rig.body.position.copyFromFloats(0, 0.92, 0); rig.body.rotation.copyFromFloats(0, 0, 0);
  rig.anim.play(name, t, dt, { key: 'pose:' + name, loop: true, fade: 0.2 });
  rig.anim.apply(HIP_Y);
  return true;
}
