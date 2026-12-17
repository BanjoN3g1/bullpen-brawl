// Skeletal animation: baked clips (see tools/bake.py) sampled onto the fighter models.
// The sim owns timing. Each frame the renderer asks for "clip X at time T" and the animator
// cross-fades from whatever pose was showing, then adds procedural layers on top.
import { Quaternion } from './bjs.js';

const DB = {};
const FILES = { SBH: 'anim/sbh.json', AGR: 'anim/agr.json', APTR: 'anim/sbh.json' }; // APTR shares SBH's skeleton

function b64bytes(s) {
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}

export function preloadClips() {
  for (const id in FILES) {
    if (DB[id]) continue;
    DB[id] = { ready: false };
    fetch(FILES[id]).then((r) => r.json()).then((j) => {
      const clips = {};
      for (const name in j.clips) {
        const c = j.clips[name];
        const i16 = new Int16Array(b64bytes(c.rot));
        const rot = new Float32Array(i16.length);
        for (let i = 0; i < i16.length; i++) rot[i] = i16[i] / 32767;
        clips[name] = { n: c.n, dur: (c.n - 1) / j.fps, rot, hip: new Float32Array(b64bytes(c.hip)) };
      }
      DB[id] = { ready: true, fps: j.fps, bones: j.bones, clips, hipScale: j.hipScale };
    }).catch((e) => { console.warn('clips failed', id, e); DB[id] = { ready: false, failed: true }; });
  }
}
export function clipsReady(id) { return !!DB[id]?.ready; }
export function clipInfo(id, name) { return DB[id]?.clips?.[name]; }

const _q = new Quaternion();

export class Animator {
  constructor(charId, nodes) {
    const db = DB[charId];
    this.db = db;
    this.bones = db.bones.map((b) => nodes[b]);
    this.index = {}; db.bones.forEach((b, i) => { this.index[b] = i; });
    const B = this.B = db.bones.length;
    for (const n of this.bones) if (n && !n.rotationQuaternion) n.rotationQuaternion = Quaternion.FromEulerVector(n.rotation);
    this.hips = this.bones[0];
    this.hipRest = this.hips.position.clone();
    this.cur = new Float32Array(B * 4 + 3);   // pose being shown
    this.from = new Float32Array(B * 4 + 3);  // pose we are fading from
    this.tmp = new Float32Array(B * 4 + 3);
    this.tmp2 = new Float32Array(B * 4 + 3);
    this.clip = null; this.fade = 1; this.fadeDur = 0.1;
    this.started = false;
  }

  // sample a clip at t seconds into out
  sample(name, t, loop, out) {
    const c = this.db.clips[name] || this.db.clips.idle;
    const B = this.B, fps = this.db.fps;
    let ft = t * fps;
    const last = c.n - 1;
    if (loop) { ft %= last; if (ft < 0) ft += last; } else ft = Math.max(0, Math.min(last, ft));
    const i0 = Math.floor(ft), i1 = Math.min(last, i0 + 1), u = ft - i0;
    const r = c.rot, o0 = i0 * B * 4, o1 = i1 * B * 4;
    for (let b = 0; b < B; b++) {
      const k = b * 4;
      let x = r[o0 + k] * (1 - u) + r[o1 + k] * u, y = r[o0 + k + 1] * (1 - u) + r[o1 + k + 1] * u;
      let z = r[o0 + k + 2] * (1 - u) + r[o1 + k + 2] * u, w = r[o0 + k + 3] * (1 - u) + r[o1 + k + 3] * u;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      out[k] = x * l; out[k + 1] = y * l; out[k + 2] = z * l; out[k + 3] = w * l;
    }
    const h = c.hip, H = B * 4;
    for (let k = 0; k < 3; k++) out[H + k] = h[i0 * 3 + k] * (1 - u) + h[i1 * 3 + k] * u;
    return out;
  }

  static mix(a, b, w, out, B) {
    for (let i = 0; i < B; i++) {
      const k = i * 4;
      let d = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3];
      const s = d < 0 ? -1 : 1, wa = 1 - w, wb = w * s;
      const x = a[k] * wa + b[k] * wb, y = a[k + 1] * wa + b[k + 1] * wb, z = a[k + 2] * wa + b[k + 2] * wb, q = a[k + 3] * wa + b[k + 3] * wb;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + q * q);
      out[k] = x * l; out[k + 1] = y * l; out[k + 2] = z * l; out[k + 3] = q * l;
    }
    const H = B * 4;
    for (let k = 0; k < 3; k++) out[H + k] = a[H + k] * (1 - w) + b[H + k] * w;
  }

  // Show clip `name` at time t. A change of `key` (defaults to the clip name) starts a cross-fade of `fade` seconds.
  // opts: loop, fade, key, mixWith {name, t, loop, w} (a second clip blended in, e.g. walk/run)
  play(name, t, dt, opts = {}) {
    const B = this.B;
    const key = opts.key || name;
    if (key !== this.clip) {
      if (this.started) { this.from.set(this.cur); this.fade = 0; this.fadeDur = opts.fade ?? 0.1; }
      this.clip = key;
    }
    this.sample(name, t, !!opts.loop, this.tmp);
    if (opts.mixWith && opts.mixWith.w > 0.001) {
      this.sample(opts.mixWith.name, opts.mixWith.t, !!opts.mixWith.loop, this.tmp2);
      Animator.mix(this.tmp, this.tmp2, opts.mixWith.w, this.tmp, B);
    }
    if (this.fade < 1 && this.fadeDur > 0) {
      this.fade = Math.min(1, this.fade + dt / this.fadeDur);
      const w = this.fade * this.fade * (3 - 2 * this.fade);
      Animator.mix(this.from, this.tmp, w, this.cur, B);
    } else { this.cur.set(this.tmp); this.fade = 1; }
    this.started = true;
  }

  // post-multiply a local rotation on a bone of the current pose (x, y, z are small euler angles in bone space)
  nudge(bone, x, y, z) {
    const i = this.index[bone]; if (i === undefined) return;
    const k = i * 4, p = this.cur;
    Quaternion.RotationYawPitchRollToRef(y, x, z, _q);
    const ax = p[k], ay = p[k + 1], az = p[k + 2], aw = p[k + 3], bx = _q.x, by = _q.y, bz = _q.z, bw = _q.w;
    p[k] = aw * bx + ax * bw + ay * bz - az * by;
    p[k + 1] = aw * by - ax * bz + ay * bw + az * bx;
    p[k + 2] = aw * bz + ax * by - ay * bx + az * bw;
    p[k + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }

  // write the current pose to the skeleton. hipMul scales the clip's hip travel: [x, y, z]
  apply(hipMul) {
    const p = this.cur, B = this.B;
    for (let i = 0; i < B; i++) {
      const n = this.bones[i]; if (!n) continue;
      const k = i * 4;
      n.rotationQuaternion.copyFromFloats(p[k], p[k + 1], p[k + 2], p[k + 3]);
    }
    const H = B * 4, s = 1 / this.db.hipScale;
    const mx = hipMul ? hipMul[0] : 0, my = hipMul ? hipMul[1] : 1, mz = hipMul ? hipMul[2] : 0;
    this.hips.position.copyFromFloats(this.hipRest.x + p[H] * s * mx, this.hipRest.y + p[H + 1] * s * my, this.hipRest.z + p[H + 2] * s * mz);
  }
}
