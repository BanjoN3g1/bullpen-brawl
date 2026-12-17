// Touch controls for a side-on fighter, plus keyboard for desktop testing.
// Left thumb: the move stick (up flick = jump, down = drop / fast fall).
// Right thumb: Attack, Special, Jump, Block. Stick direction + button picks the move,
// like a classic platform fighter. Hold Attack to charge a smash.

const DRAG_PX = 22;
const SMASH_HOLD_MS = 170;

export class Controls {
  constructor(root, renderer, opts = {}) {
    this.root = root;
    this.r = renderer;
    this.easy = !!opts.easy;
    this.acts = [];
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.jumpHeld = false; this.shieldHeld = false; this.chargeHeld = false;
    this.keys = new Set();
    this.buttons = {};
    this.camTouch = null;
    this.lastCamTap = 0;
    this.enabled = true;
    this.build();
    this.bindKeys();
  }

  build() {
    const el = document.createElement('div');
    el.className = 'controls';
    el.innerHTML = `
      <div class="hand-zone left"><em>LEFT THUMB · MOVE</em></div>
      <div class="hand-zone right"><em>RIGHT THUMB · ACT</em></div>
      <div class="stick-zone"></div>
      <div class="stick-base rest"><div class="stick-knob"></div><b>MOVE</b></div>
      <button class="cbtn btn-attack" data-b="attack"><span>ATTACK</span><small>hold: smash</small><i class="aim"></i></button>
      <button class="cbtn btn-special" data-b="special"><span>SPECIAL</span><i class="aim"></i></button>
      <button class="cbtn btn-jump" data-b="jump"><span>JUMP</span></button>
      <button class="cbtn btn-shield" data-b="shield"><span>BLOCK</span><small>air: dodge</small></button>
      <button class="cbtn btn-super hidden" data-b="super"><span>SUPER</span></button>
      <div class="coach hidden">
        <div class="tip l"><b>Left thumb: move</b>Flick up to jump, hold down to drop through a light or fast fall.</div>
        <div class="tip r"><b>Right thumb: act</b>Stick direction + Attack or Special picks the move. Hold Attack to charge a smash. Block in the air to dodge.</div>
      </div>
    `;
    this.root.appendChild(el);
    this.el = el;
    this.stickBase = el.querySelector('.stick-base');
    this.knob = el.querySelector('.stick-knob');
    for (const b of el.querySelectorAll('.cbtn')) this.buttons[b.dataset.b] = b;

    const zone = el.querySelector('.stick-zone');
    zone.addEventListener('touchstart', (e) => this.stickStart(e), { passive: false });
    zone.addEventListener('touchmove', (e) => this.stickMove(e), { passive: false });
    zone.addEventListener('touchend', (e) => this.stickEnd(e), { passive: false });
    zone.addEventListener('touchcancel', (e) => this.stickEnd(e), { passive: false });

    for (const name of ['attack', 'special']) this.bindAimButton(name);
    this.bindHold('jump', () => { this.jumpHeld = true; this.acts.push({ k: 'jump' }); this.buzz(8); }, () => { this.jumpHeld = false; });
    this.bindHold('shield', () => { this.shieldHeld = true; this.acts.push({ k: 'shield' }); }, () => { this.shieldHeld = false; });
    this.bindHold('super', () => { this.acts.push({ k: 'super' }); this.buzz(40); }, () => {});

    // mouse fallback for desktop clicking
    for (const [name, b] of Object.entries(this.buttons)) {
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (name === 'attack') this.acts.push(this.atkAct(null));
        if (name === 'special') this.acts.push({ k: 'spc', dir: this.stickDir() });
        if (name === 'jump') this.acts.push({ k: 'jump' });
        if (name === 'super') this.acts.push({ k: 'super' });
        if (name === 'shield') this.acts.push({ k: 'shield' });
      });
    }
  }

  buzz(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* ignore */ } }

  bindHold(name, down, up) {
    const b = this.buttons[name];
    let id = null;
    b.addEventListener('touchstart', (e) => { e.preventDefault(); if (id !== null) return; id = e.changedTouches[0].identifier; b.classList.add('down'); down(); }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; b.classList.remove('down'); up(); } };
    b.addEventListener('touchend', end); b.addEventListener('touchcancel', end);
  }

  bindAimButton(name) {
    const b = this.buttons[name];
    const aimEl = b.querySelector('.aim');
    let st = null;
    b.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (st) return;
      const t = e.changedTouches[0];
      st = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0, t: performance.now(), drag: false, smash: false };
      b.classList.add('down');
      this.buzz(6);
    }, { passive: false });
    b.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (!st) return;
      for (const t of e.changedTouches) if (t.identifier === st.id) {
        st.dx = t.clientX - st.x; st.dy = t.clientY - st.y;
        const l = Math.hypot(st.dx, st.dy);
        if (l > DRAG_PX) st.drag = true;
        if (st.drag) {
          aimEl.style.display = 'block';
          aimEl.style.transform = `rotate(${Math.atan2(st.dy, st.dx)}rad)`;
          aimEl.style.width = Math.min(90, l) + 'px';
        }
      }
    }, { passive: false });
    const end = (e) => {
      if (!st) return;
      for (const t of e.changedTouches) if (t.identifier === st.id) {
        const drag = st.drag ? this.norm(st.dx, -st.dy) : null;
        if (name === 'attack') {
          if (st.smash) this.chargeHeld = false;
          else this.acts.push(this.atkAct(drag));
        } else {
          this.acts.push({ k: 'spc', dir: drag || this.stickDir() });
        }
        st = null;
        b.classList.remove('down');
        aimEl.style.display = 'none';
      }
    };
    b.addEventListener('touchend', end); b.addEventListener('touchcancel', end);
    // smash charge check
    const tick = () => {
      if (st && name === 'attack' && !st.smash && performance.now() - st.t > SMASH_HOLD_MS) {
        st.smash = true; this.chargeHeld = true;
        this.acts.push({ k: 'smashStart', dir: st.drag ? this.norm(st.dx, -st.dy) : this.stickDir() });
        this.buzz(20);
        b.classList.add('charging');
      }
      if (!st) b.classList.remove('charging');
      requestAnimationFrame(tick);
    };
    tick();
  }

  norm(x, y) { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
  stickDir() {
    const kd = this.keyDir();
    if (kd[0] || kd[1]) return kd;
    return [this.stick.x, this.stick.y];
  }
  atkAct(drag) {
    const dir = drag || this.stickDir();
    if (this.easy && Math.hypot(dir[0], dir[1]) < 0.5) return { k: 'atk', easy: true };
    return { k: 'atk', dir };
  }
  screenToWorld(sx, sy) {
    const yaw = this.r.camYaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let x = rx * sx + fx * sy, z = rz * sx + fz * sy;
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  }

  stickStart(e) {
    e.preventDefault();
    if (this.stick.id !== null) return;
    const t = e.changedTouches[0];
    this.stick.id = t.identifier; this.stick.ox = t.clientX; this.stick.oy = t.clientY; this.stick.x = 0; this.stick.y = 0;
    this.stickBase.classList.remove('rest');
    this.stickBase.style.left = t.clientX + 'px'; this.stickBase.style.top = t.clientY + 'px';
    this.knob.style.transform = 'translate(-50%,-50%)';
  }
  stickMove(e) {
    e.preventDefault();
    for (const t of e.changedTouches) if (t.identifier === this.stick.id) {
      let dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
      const R = 55, l = Math.hypot(dx, dy);
      if (l > R) {
        // drag the base along so the stick never "runs out"
        const k = (l - R) / l;
        this.stick.ox += dx * k; this.stick.oy += dy * k;
        this.stickBase.style.left = this.stick.ox + 'px'; this.stickBase.style.top = this.stick.oy + 'px';
        dx -= dx * k; dy -= dy * k;
      }
      const prevY = this.stick.y;
      this.stick.x = dx / R; this.stick.y = -dy / R;
      // flick up to jump
      if (this.stick.y > 0.85 && prevY < 0.5 && !this.flickLock) { this.acts.push({ k: 'jump' }); this.flickLock = true; this.jumpHeld = true; }
      if (this.stick.y < 0.4) { if (this.flickLock) this.jumpHeld = false; this.flickLock = false; }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }
  }
  stickEnd(e) {
    for (const t of e.changedTouches) if (t.identifier === this.stick.id) {
      this.stick.id = null; this.stick.x = 0; this.stick.y = 0; this.flickLock = false;
      this.homeStick();
    }
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      const dir = this.keyDir();
      if (k === ' ') { this.acts.push({ k: 'jump' }); this.jumpHeld = true; e.preventDefault(); }
      if (k === 'j') this.acts.push(this.atkAct(null));
      if (k === 'u') { this.acts.push({ k: 'smashStart', dir }); this.chargeHeld = true; }
      if (k === 'k') this.acts.push({ k: 'spc', dir });
      if (k === 'l') { this.shieldHeld = true; this.acts.push({ k: 'shield' }); }
      if (k === 'h') this.acts.push({ k: 'grab' });
      if (k === 'i') this.acts.push({ k: 'super' });
      if (k === 't') this.acts.push({ k: 'taunt' });
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      this.keys.delete(k);
      if (k === ' ') this.jumpHeld = false;
      if (k === 'u') this.chargeHeld = false;
      if (k === 'l') this.shieldHeld = false;
    });
  }
  keyDir() {
    let x = 0, y = 0;
    if (this.keys.has('a')) x -= 1; if (this.keys.has('d')) x += 1;
    if (this.keys.has('w')) y += 1; if (this.keys.has('s')) y -= 1;
    return [x, y];
  }

  homeStick() {
    this.stickBase.classList.add('rest');
    this.stickBase.style.left = ''; this.stickBase.style.top = '';
    this.knob.style.transform = 'translate(-50%,-50%)';
  }
  // A short "which hand does what" card at the start of each match (first few matches only).
  coach() {
    const n = +(localStorage.getItem('bb_coach') || 0);
    if (n >= 3) return;
    localStorage.setItem('bb_coach', String(n + 1));
    const c = this.el.querySelector('.coach');
    c.classList.remove('hidden');
    clearTimeout(this.coachT);
    this.coachT = setTimeout(() => c.classList.add('hidden'), 5200);
  }

  setSuperReady(ready) {
    this.buttons.super.classList.toggle('hidden', !ready);
  }
  show(v) { this.el.style.display = v ? '' : 'none'; if (v) { this.homeStick(); this.coach(); } }

  // Called once per sim frame. Returns this frame's input and clears queued actions.
  poll() {
    let sx = this.stick.x, sy = this.stick.y;
    const kd = this.keyDir();
    if (kd[0] || kd[1]) { sx = kd[0]; sy = kd[1]; }
    const mx = Math.abs(sx) > 0.18 ? Math.max(-1, Math.min(1, sx)) : 0;
    const out = { mx, mz: 0, sy, fastfall: sy < -0.65, drop: sy < -0.7, jump: this.jumpHeld, shield: this.shieldHeld, charge: this.chargeHeld, acts: this.acts };
    this.acts = [];
    return out;
  }
}
