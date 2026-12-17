// Soft, glowing particle effects drawn as camera-facing sprites: hit sparks, impact rings,
// dust, launch smoke and KO blasts. Replaces the old cube particles.
import { MeshBuilder, StandardMaterial, DynamicTexture, Color3, Vector3, Mesh } from './bjs.js';

const ADD = 1, COMBINE = 2; // Engine.ALPHA_ADD, Engine.ALPHA_COMBINE

function makeTex(scene, name, draw, size = 128) {
  const t = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const c = t.getContext();
  c.clearRect(0, 0, size, size);
  draw(c, size);
  t.hasAlpha = true;
  t.update();
  return t;
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.tex = {
      soft: makeTex(scene, 'fxSoft', (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, s, s);
      }),
      star: makeTex(scene, 'fxStar', (c, s) => {
        const h = s / 2;
        c.translate(h, h);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, h);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        for (let k = 0; k < 8; k++) {
          const L = k % 2 ? h * 0.55 : h, W = k % 2 ? 0.1 : 0.16;
          c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos((k / 8) * Math.PI * 2 - W) * L * 0.25, Math.sin((k / 8) * Math.PI * 2 - W) * L * 0.25);
          c.lineTo(Math.cos((k / 8) * Math.PI * 2) * L, Math.sin((k / 8) * Math.PI * 2) * L);
          c.lineTo(Math.cos((k / 8) * Math.PI * 2 + W) * L * 0.25, Math.sin((k / 8) * Math.PI * 2 + W) * L * 0.25);
          c.closePath(); c.fill();
        }
        c.beginPath(); c.arc(0, 0, h * 0.22, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
      }),
      ring: makeTex(scene, 'fxRing', (c, s) => {
        const g = c.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(0, 0, s, s);
      }),
      smoke: makeTex(scene, 'fxSmoke', (c, s) => {
        for (let i = 0; i < 6; i++) {
          const x = s / 2 + Math.cos(i * 1.7) * s * 0.14, y = s / 2 + Math.sin(i * 2.3) * s * 0.14;
          const g = c.createRadialGradient(x, y, 0, x, y, s * 0.34);
          g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g; c.fillRect(0, 0, s, s);
        }
      }),
      streak: makeTex(scene, 'fxStreak', (c, s) => {
        const g = c.createLinearGradient(0, 0, s, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.6, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,1)');
        c.fillStyle = g; c.fillRect(0, s * 0.4, s, s * 0.2);
      }),
    };
    this.mats = new Map();
    this.pool = [];
    for (let i = 0; i < 220; i++) {
      const m = MeshBuilder.CreatePlane('fx', { size: 1 }, scene);
      m.isPickable = false; m.setEnabled(false);
      m.billboardMode = Mesh.BILLBOARDMODE_ALL;
      this.pool.push({ m, life: 0 });
    }
    this.cursor = 0;
  }

  mat(tex, hex, add) {
    const key = tex + hex + add;
    let m = this.mats.get(key);
    if (!m) {
      m = new StandardMaterial('fxm' + key, this.scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.FromHexString(hex);
      m.diffuseTexture = this.tex[tex]; m.opacityTexture = this.tex[tex];
      m.alphaMode = add ? ADD : COMBINE;
      m.backFaceCulling = false; m.disableDepthWrite = true;
      m.fogEnabled = false;
      this.mats.set(key, m);
    }
    return m;
  }

  // One sprite. o: { tex, col, add, size, grow, life, vx, vy, vz, g, drag, spin, alpha, stretch }
  spawn(x, y, z, o) {
    let p = null;
    for (let k = 0; k < this.pool.length; k++) {
      const q = this.pool[(this.cursor + k) % this.pool.length];
      if (q.life <= 0) { p = q; this.cursor = (this.cursor + k + 1) % this.pool.length; break; }
    }
    if (!p) { p = this.pool[this.cursor]; this.cursor = (this.cursor + 1) % this.pool.length; }
    p.m.material = this.mat(o.tex || 'soft', o.col || '#ffffff', o.add !== false);
    p.m.position.copyFromFloats(x, y, z);
    p.life = p.max = o.life || 20;
    p.v = new Vector3(o.vx || 0, o.vy || 0, o.vz || 0);
    p.g = o.g || 0; p.drag = o.drag ?? 0.92;
    p.s0 = o.size || 0.5; p.grow = o.grow ?? 0; p.spin = o.spin || 0;
    p.alpha = o.alpha ?? 1; p.stretch = o.stretch || 0; p.fixedScale = null;
    p.m.rotation.z = o.rot ?? Math.random() * Math.PI * 2;
    p.m.billboardMode = o.stretch ? Mesh.BILLBOARDMODE_NONE : Mesh.BILLBOARDMODE_ALL;
    if (o.stretch) { p.m.rotation.x = 0; p.m.rotation.y = 0; p.m.rotation.z = Math.atan2(p.v.y, p.v.x); }
    p.m.scaling.setAll(p.s0);
    p.m.visibility = p.alpha;
    p.m.setEnabled(true);
    return p;
  }

  update(dt) {
    const k = dt * 60;
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= k;
      if (p.life <= 0) { p.m.setEnabled(false); continue; }
      const t = 1 - p.life / p.max;
      p.v.y -= p.g * dt;
      p.v.scaleInPlace(Math.pow(p.drag, k));
      p.m.position.addInPlaceFromFloats(p.v.x * dt, p.v.y * dt, p.v.z * dt);
      const s = p.s0 * (1 + p.grow * t);
      if (p.fixedScale) p.m.scaling.copyFromFloats(p.fixedScale[0] * (1 + t * 0.4), p.fixedScale[1] * Math.max(0.05, 1 - t), 1);
      else if (p.stretch) { const sp = Math.hypot(p.v.x, p.v.y); p.m.scaling.copyFromFloats(s * (1 + sp * p.stretch), s * 0.35, 1); p.m.rotation.z = Math.atan2(p.v.y, p.v.x); }
      else p.m.scaling.setAll(s);
      p.m.rotation.z += p.spin * dt;
      p.m.visibility = p.alpha * (t < 0.15 ? 1 : 1 - (t - 0.15) / 0.85);
    }
  }

  // ---- recipes ----
  // Classic hit spark: a big star flash, a ring, and sparks flying out along the launch.
  hit(x, y, z, col, power, dirX = 0) {
    const P = Math.min(1.25, 0.5 + power / 18);
    this.spawn(x, y, z - 0.3, { tex: 'star', col: '#ffffff', size: 0.8 * P, grow: 0.6, life: 6, rot: Math.random() });
    this.spawn(x, y, z - 0.31, { tex: 'star', col, size: 1.25 * P, grow: 0.5, life: 9, rot: Math.random() + 0.4 });
    this.spawn(x, y, z - 0.32, { tex: 'ring', col, size: 0.6 * P, grow: 3.2, life: 14, alpha: 0.9 });
    const n = Math.floor(5 + power * 0.7);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 10 * P;
      const vx = Math.cos(a) * sp + dirX * 6, vy = Math.sin(a) * sp;
      this.spawn(x, y, z - 0.3, { tex: 'streak', col: i % 3 ? col : '#ffffff', size: 0.22 + Math.random() * 0.2, life: 10 + Math.random() * 8, vx, vy, drag: 0.86, stretch: 0.09 });
    }
  }
  block(x, y, z) {
    this.spawn(x, y, z - 0.3, { tex: 'ring', col: '#9cf7ff', size: 0.5, grow: 2, life: 12 });
    for (let i = 0; i < 6; i++) this.spawn(x, y, z - 0.3, { tex: 'soft', col: '#9cf7ff', size: 0.2, life: 12, vx: (Math.random() - 0.5) * 8, vy: Math.random() * 6, drag: 0.88 });
  }
  dust(x, y, z, dir = 0, n = 5, big = 1) {
    for (let i = 0; i < n; i++) {
      this.spawn(x + (Math.random() - 0.5) * 0.4, y + 0.15, z - 0.2, { tex: 'smoke', col: '#e9e3d8', add: false, size: (0.45 + Math.random() * 0.3) * big, grow: 1.2, life: 22 + Math.random() * 10, vx: dir * (2 + Math.random() * 2) + (Math.random() - 0.5) * 2, vy: 0.6 + Math.random() * 0.8, drag: 0.9, alpha: 0.75 });
    }
  }
  ringFloor(x, y, z, col = '#ffffff', size = 1) {
    this.spawn(x, y + 0.08, z, { tex: 'ring', col, size: 0.4 * size, grow: 3, life: 14, alpha: 0.8 });
  }
  trail(x, y, z, col, heavy) {
    this.spawn(x, y, z + 0.05, { tex: 'smoke', col: heavy ? '#ffffff' : '#d9dde3', add: false, size: heavy ? 0.9 : 0.6, grow: 0.8, life: heavy ? 30 : 22, alpha: 0.7, drag: 0.9 });
    if (heavy) this.spawn(x, y, z, { tex: 'soft', col, size: 0.7, grow: 0.4, life: 14, alpha: 0.8 });
  }
  burst(x, y, z, n, col, speed = 6, size = 1, life = 30, grav = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.3) * Math.PI;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.spawn(x, y, z, { tex: i % 4 === 0 ? 'star' : 'soft', col, size: 0.28 * size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.6), vx: Math.cos(a) * Math.cos(b) * sp, vy: (Math.sin(b) + 0.3) * sp, vz: Math.sin(a) * Math.cos(b) * sp * 0.4, g: grav, drag: 0.95, spin: 4 });
    }
  }
  koBlast(x, y, z, col, dx, dy) {
    // a long beam of light pointing back along the launch, plus a big flash
    const ang = Math.atan2(dy, dx);
    for (let i = 0; i < 3; i++) {
      const p = this.spawn(x - dx * i * 1.2, y - dy * i * 1.2, z, { tex: 'streak', col: i ? col : '#ffffff', size: 3.2 - i * 0.6, life: 36, alpha: 1 });
      p.m.billboardMode = 0; p.m.rotation.copyFromFloats(0, 0, ang); p.m.scaling.copyFromFloats(9 - i * 2, 2.4 - i * 0.5, 1); p.stretch = 0;
      p.fixedScale = [9 - i * 2, 2.4 - i * 0.5];
    }
    this.spawn(x, y, z, { tex: 'star', col: '#ffffff', size: 4, grow: 1.5, life: 18 });
    this.spawn(x, y, z, { tex: 'ring', col, size: 2, grow: 4, life: 26 });
    this.burst(x, y, z, 28, col, 14, 1.6, 40, 0);
  }
}
