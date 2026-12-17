// Turns simulation state into a 3D scene. Owns the camera that follows the local player.
import {
  Matrix, Engine, Scene, FreeCamera, Vector3, MeshBuilder, Color3, TransformNode, StandardMaterial, DynamicTexture, Mesh,
} from './bjs.js';
import { buildWorld } from './world.js';
import { buildFighter, poseFighter, toonMat, disposeFighter, preloadModels, attachModel, modelReady, driveModel } from './character.js';
import { CHARS, ARENA } from '../sim/data.js';

const TEAM_COLORS = ['#ff4d5a', '#2f86e0', '#3fc46b', '#ffb020'];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: true, antialias: true, adaptToDeviceRatio: false });
    this.engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.75));
    this.scene = new Scene(this.engine);
    this.scene.skipPointerMovePicking = true;
    this.world = buildWorld(this.scene);
    preloadModels(this.scene);
    this.cam = new FreeCamera('cam', new Vector3(0, 6, -14), this.scene);
    this.cam.minZ = 0.2; this.cam.maxZ = 900; this.cam.fov = 0.82;
    this.camYaw = 0; this.camPitch = 0.25; this.camDist = 10;
    this.camManualT = 0;
    this.camTarget = new Vector3(0, 1, 0);
    this.rigs = [];
    this.meshes = new Map(); // id -> mesh for projectiles, items, structs, npcs
    this.particles = [];
    this.shake = 0;
    this.seenFx = 0;
    this.time = 0;
    this.local = 0;
    this.lastDay = true;
    this.onFx = null;
    this.makeParticlePool();
    window.addEventListener('resize', () => this.engine.resize());
  }

  setupFighters(state) {
    for (const r of this.rigs) if (r) { disposeFighter(r.rig); r.ring.dispose(); r.shadow.dispose(); }
    this.rigs = state.fighters.map((f) => this.makeRig(f, state));
    for (const [id, m] of this.meshes) m.dispose();
    this.meshes.clear();
    this.seenFx = 0;
    this.world.setDay(state.day); this.lastDay = state.day;
    for (const p of this.world.glassPanes) p.setEnabled(true);
  }

  makeRig(f, state) {
    const casual = state.conds.includes('casual');
    const rig = buildFighter(this.scene, f.char, CHARS[f.char], { casual });
    attachModel(rig, this.scene);
    const ring = MeshBuilder.CreateTorus('ring', { diameter: 1.0, thickness: 0.07, tessellation: 24 }, this.scene);
    ring.material = toonMat(this.scene, TEAM_COLORS[f.baseTeam ?? f.team], { glow: 1.0 });
    ring.isPickable = false;
    const shadow = MeshBuilder.CreateDisc('shadow', { radius: 0.45, tessellation: 16 }, this.scene);
    shadow.rotation.x = Math.PI / 2;
    const sm = new StandardMaterial('sh', this.scene); sm.diffuseColor = new Color3(0, 0, 0); sm.alpha = 0.35; sm.disableLighting = true;
    shadow.material = sm; shadow.isPickable = false;
    return { rig, ring, shadow, char: f.char, casual };
  }

  // camera helpers for input mapping
  camForward() { return [Math.sin(this.camYaw), Math.cos(this.camYaw)]; }
  rotateCamera(dx, dy) {
    this.camYaw += dx * 0.006;
    this.camPitch = Math.max(0.12, Math.min(0.75, this.camPitch + dy * 0.004));
    this.camManualT = 1.4;
  }
  snapCamera() { this.camManualT = 0; this.snapReq = true; }

  makeParticlePool() {
    const mats = {};
    this.pool = [];
    for (let i = 0; i < 90; i++) {
      const m = MeshBuilder.CreateBox('pt', { size: 0.16 }, this.scene);
      m.isPickable = false; m.setEnabled(false);
      this.pool.push({ m, life: 0 });
    }
    this.ptMats = {};
  }
  ptMat(hex) {
    if (!this.ptMats[hex]) this.ptMats[hex] = toonMat(this.scene, hex, { glow: 1.0 });
    return this.ptMats[hex];
  }
  burst(x, y, z, n, hex, speed = 6, size = 1, life = 30, grav = 10) {
    for (let i = 0; i < n; i++) {
      const p = this.pool.find((q) => q.life <= 0);
      if (!p) return;
      p.life = life + Math.random() * 10; p.max = p.life;
      p.m.setEnabled(true); p.m.material = this.ptMat(hex);
      p.m.position.copyFromFloats(x, y, z);
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.3) * Math.PI;
      p.v = new Vector3(Math.cos(a) * Math.cos(b), Math.sin(b) + 0.3, Math.sin(a) * Math.cos(b)).scale(speed * (0.4 + Math.random() * 0.8));
      p.g = grav; p.s = size * (0.6 + Math.random() * 0.8);
      p.m.scaling.setAll(p.s);
      p.m.rotation.copyFromFloats(Math.random() * 3, Math.random() * 3, 0);
    }
  }
  updateParticles(dt) {
    for (const p of this.pool) {
      if (p.life <= 0) continue;
      p.life -= dt * 60;
      p.v.y -= p.g * dt;
      p.m.position.addInPlace(p.v.scale(dt));
      p.m.rotation.x += dt * 6;
      p.m.scaling.setAll(p.s * Math.max(0.05, p.life / p.max));
      if (p.life <= 0) p.m.setEnabled(false);
    }
  }

  // ---------- per frame ----------
  render(state, localSlot, dt) {
    this.time += dt;
    this.local = localSlot;
    const W = this.world;
    if (state.day !== this.lastDay) { W.setDay(state.day); this.lastDay = state.day; }
    W.update(this.time);

    // fighters
    state.fighters.forEach((f, i) => {
      let r = this.rigs[i];
      const casual = state.conds.includes('casual');
      if (!r || r.char !== f.char || r.casual !== casual) {
        if (r) { disposeFighter(r.rig); r.ring.dispose(); r.shadow.dispose(); }
        r = this.rigs[i] = this.makeRig(f, state);
        this.burst(f.x, f.y + 1, f.z, 12, '#ffffff', 5);
      }
      const visible = f.st !== 'dead' && f.st !== 'out';
      r.rig.root.setEnabled(visible);
      r.ring.setEnabled(visible); r.shadow.setEnabled(visible && f.st !== 'ledge');
      if (!visible) return;
      r.rig.root.position.copyFromFloats(f.x, f.y, f.z);
      r.rig.root.rotation.y = f.face;
      if (!r.rig.model && modelReady(f.char)) attachModel(r.rig, this.scene);
      poseFighter(r.rig, f, this.time + i * 0.7, CHARS[f.char].moves);
      driveModel(r.rig);
      // invulnerability blink
      const blink = f.inv > 0 && Math.floor(this.time * 20) % 2 === 0;
      r.rig.root.getChildMeshes().forEach((m) => { if (m.name !== 'shield') m.visibility = blink ? 0.4 : 1; });
      r.ring.position.copyFromFloats(f.x, f.y + 0.03, f.z);
      r.ring.material.emissiveColor = Color3.FromHexString(TEAM_COLORS[f.team]);
      // shadow onto the surface below
      const gy = surfaceBelow(state, f.x, f.y, f.z);
      if (gy === null) r.shadow.setEnabled(false);
      else { r.shadow.position.copyFromFloats(f.x, gy + 0.02, f.z); const s = Math.max(0.3, 1 - (f.y - gy) * 0.08); r.shadow.scaling.setAll(s); }
      // buff auras
      if (f.buffs.alpha > 0 && Math.random() < 0.5) this.burst(f.x, f.y + 1, f.z, 1, '#b56cff', 2, 0.8, 20, -2);
      if (f.buffs.speed > 0 && Math.random() < 0.3) this.burst(f.x, f.y + 0.2, f.z, 1, '#8b5a2b', 1.5, 0.6, 18, -1);
      if (f.buffs.pto > 0 && Math.random() < 0.5) this.burst(f.x, f.y + 1, f.z, 1, '#ffffff', 3, 0.7, 18, 0);
      if (state.buckets.top === f.slot && Math.random() < 0.25) this.burst(f.x, f.y + 1.9, f.z, 1, '#ffd23f', 1.5, 0.6, 24, -3);
      if (f.st === 'charge' && Math.random() < 0.6) this.burst(f.x, f.y + 1.2, f.z, 1, f.char === 'SBH' ? '#ffe14a' : '#33d6e8', 3, 0.6, 14, 0);
      if (f.st === 'dizzy' && Math.random() < 0.3) this.burst(f.x, f.y + 2, f.z, 1, '#ffe14a', 1, 0.6, 20, -1);
    });

    this.syncEntities(state);
    this.handleFx(state);
    this.updateParticles(dt);
    this.updateCamera(state, dt);
    this.scene.render();
  }

  syncEntities(state) {
    const live = new Set();
    const t = this.time;
    for (const p of state.projectiles) {
      const key = 'p' + p.id; live.add(key);
      let m = this.meshes.get(key);
      if (!m) { m = this.makeProjectile(p); this.meshes.set(key, m); }
      m.position.copyFromFloats(p.x, p.y, p.z);
      m.rotation.y += 0.3; m.rotation.x += 0.15;
    }
    for (const it of state.items) {
      const key = 'i' + it.id; live.add(key);
      let m = this.meshes.get(key);
      if (!m) { m = this.makeItem(it); this.meshes.set(key, m); }
      m.position.copyFromFloats(it.x, it.y + 0.35 + Math.sin(t * 3 + it.id) * 0.08, it.z);
      m.rotation.y = t * 1.5;
      const chute = m.getChildMeshes().find((c) => c.name === 'chute');
      if (chute) chute.setEnabled(!it.landed);
    }
    for (const s of state.structs) {
      const key = 's' + s.id; live.add(key);
      let m = this.meshes.get(key);
      if (!m) { m = this.makeStruct(s); this.meshes.set(key, m); }
      m.position.copyFromFloats(s.x, s.y, s.z);
      if (s.kind === 'bridge' || s.kind === 'bigbridge') m.rotation.y = s.yaw;
      if (s.kind === 'node') {
        const link = this.meshes.get('link' + s.owner);
        m.getChildMeshes().forEach((c) => { if (c.name === 'nodeLight') c.visibility = 0.5 + 0.5 * Math.sin(t * 8); });
      }
      if (s.kind === 'cash') m.rotation.y = t * 4;
      if (s.kind === 'bowl') {
        const n = m.getChildMeshes().filter((c) => c.name === 'candy');
        n.forEach((c, i) => c.setEnabled(i < s.pieces));
      }
    }
    // network links between AGR nodes
    const byOwner = {};
    for (const s of state.structs) if (s.kind === 'node') (byOwner[s.owner] = byOwner[s.owner] || []).push(s);
    for (const o in byOwner) {
      const ns = byOwner[o];
      const key = 'link' + o;
      if (ns.length === 2) {
        live.add(key);
        let m = this.meshes.get(key);
        const a = ns[0], b = ns[1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (!m) { m = MeshBuilder.CreateBox('link', { width: 0.06, height: 0.06, depth: 1 }, this.scene); m.material = toonMat(this.scene, '#33d6e8', { glow: 1.5 }); m.isPickable = false; this.meshes.set(key, m); }
        m.position.copyFromFloats((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.6, (a.z + b.z) / 2);
        m.scaling.z = len; m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        m.visibility = 0.6 + 0.4 * Math.sin(t * 20);
      }
    }
    for (const n of state.npcs) {
      const key = 'n' + n.id; live.add(key);
      let m = this.meshes.get(key);
      if (!m) { m = this.makeMD(); this.meshes.set(key, m); }
      m.position.copyFromFloats(n.x, 0, n.z + 0.9);
      m.rotation.y = Math.PI / 2;
      const legs = m.getChildMeshes().filter((c) => c.name === 'mdleg');
      legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 7 + i * Math.PI) * 0.6));
    }
    for (const [k, m] of this.meshes) if (!live.has(k)) { m.dispose(); this.meshes.delete(k); }
  }

  makeProjectile(p) {
    const sc = this.scene;
    let m;
    if (p.kind === 'formula') {
      m = MeshBuilder.CreateSphere('formula', { diameter: p.r * 2, segments: 8 }, sc);
      m.material = toonMat(sc, '#ffe14a', { glow: 1.4 });
      const grid = MeshBuilder.CreateBox('grid', { size: p.r * 2.4 }, sc);
      grid.material = toonMat(sc, '#9cf7ff', { glow: 1.0, alpha: 0.35 }); grid.parent = m;
    } else if (p.kind === 'paper') {
      m = MeshBuilder.CreateCylinder('paperRoll', { height: 0.7, diameter: 0.25, tessellation: 8 }, sc);
      m.rotation.z = Math.PI / 2; m.material = toonMat(sc, '#f2efe6', { glow: 0.5 });
      const zap = MeshBuilder.CreateTorus('zap', { diameter: 0.6, thickness: 0.05 }, sc); zap.parent = m; zap.material = toonMat(sc, '#ffe14a', { glow: 1.5 });
    } else if (p.kind === 'pulse') {
      m = MeshBuilder.CreateSphere('pulse', { diameter: 0.4, segments: 6 }, sc); m.material = toonMat(sc, '#33d6e8', { glow: 1.6 });
    } else if (p.kind === 'pitchbook') {
      m = MeshBuilder.CreateBox('pbook', { width: 0.4, height: 0.5, depth: 0.14 }, sc); m.material = toonMat(sc, '#123a7a', { glow: 0.4 });
    } else if (p.kind === 'staple') {
      m = MeshBuilder.CreateBox('staple', { width: 0.18, height: 0.04, depth: 0.04 }, sc); m.material = toonMat(sc, '#e0e4e8', { glow: 0.8 });
    } else if (p.kind === 'redpen') {
      m = MeshBuilder.CreateCylinder('redpen', { height: 0.6, diameter: 0.08 }, sc); m.material = toonMat(sc, '#e02424', { glow: 1.0 });
      const page = MeshBuilder.CreatePlane('markup', { width: 0.5, height: 0.65, sideOrientation: 2 }, sc); page.parent = m; page.position.x = 0.3;
      page.material = toonMat(sc, '#fff4f4', { glow: 0.6 });
    } else {
      m = MeshBuilder.CreateSphere('proj', { diameter: 0.4 }, sc); m.material = toonMat(sc, '#ffffff', { glow: 1 });
    }
    m.isPickable = false;
    return m;
  }

  makeItem(it) {
    const sc = this.scene;
    const root = new Mesh('item', sc);
    const colors = {
      coldbrew: '#6b3e1f', dinner: '#e8c27a', pitchbook: '#123a7a', stapler: '#cc2b2b', dealtoy: '#bfeaff', rogo: '#7b5cff',
      refinitiv: '#ff7a00', alphasense: '#1d1d1d', nocomments: '#ffffff', vp: '#2f86e0', pto: '#3fc46b',
    };
    let body;
    if (it.type === 'coldbrew') body = MeshBuilder.CreateCylinder('cb', { height: 0.5, diameter: 0.3 }, sc);
    else if (it.type === 'dinner') body = MeshBuilder.CreateBox('bag', { width: 0.45, height: 0.5, depth: 0.3 }, sc);
    else if (it.type === 'dealtoy') body = MeshBuilder.CreateBox('cube', { size: 0.42 }, sc);
    else if (it.type === 'alphasense' || it.type === 'nocomments') body = MeshBuilder.CreateBox('card', { width: 0.55, height: 0.38, depth: 0.05 }, sc);
    else if (it.type === 'refinitiv') body = MeshBuilder.CreateBox('term', { width: 0.6, height: 0.42, depth: 0.12 }, sc);
    else body = MeshBuilder.CreateBox('itemBox', { width: 0.45, height: 0.45, depth: 0.3 }, sc);
    body.material = toonMat(sc, colors[it.type] || '#ffffff', { glow: it.type === 'dealtoy' || it.type === 'nocomments' ? 0.9 : 0.5, alpha: it.type === 'dealtoy' ? 0.75 : undefined });
    body.parent = root;
    body.renderOutline = true; body.outlineWidth = 0.02; body.outlineColor = new Color3(0.05, 0.05, 0.05);
    // label so players can read what it is
    const lbl = MeshBuilder.CreatePlane('lbl', { width: 1.6, height: 0.4 }, sc);
    const tx = new DynamicTexture('lblT', { width: 256, height: 64 }, sc, false); tx.hasAlpha = true;
    const ctx = tx.getContext(); ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(10,12,18,0.75)'; roundRect(ctx, 4, 8, 248, 48, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center';
    const names = { coldbrew: 'Cold Brew', dinner: 'Late-Night Dinner', pitchbook: 'Pitchbook', stapler: 'Stapler', dealtoy: 'Deal Toy', rogo: 'Rogo Pull', refinitiv: 'Refinitiv', alphasense: 'AlphaSense Login', nocomments: 'NO COMMENTS', vp: 'VP Backup', pto: 'PTO Approved' };
    ctx.fillText(names[it.type] || it.type, 128, 41); tx.update();
    const lm = new StandardMaterial('lblM', sc); lm.diffuseTexture = tx; lm.emissiveTexture = tx; lm.useAlphaFromDiffuseTexture = true; lm.disableLighting = true; lm.backFaceCulling = false;
    lbl.material = lm; lbl.parent = root; lbl.position.y = 0.75; lbl.billboardMode = Mesh.BILLBOARDMODE_ALL;
    const chute = MeshBuilder.CreateSphere('chute', { diameter: 1.2, slice: 0.5, segments: 8 }, sc);
    chute.material = toonMat(sc, '#ffd23f', { glow: 0.4 }); chute.parent = root; chute.position.y = 1.4;
    root.getChildMeshes().forEach((c) => (c.isPickable = false));
    return root;
  }

  makeStruct(s) {
    const sc = this.scene;
    const root = new Mesh('struct', sc);
    if (s.kind === 'node') {
      const rack = MeshBuilder.CreateBox('rack', { width: 0.5, height: 1.0, depth: 0.45 }, sc);
      rack.material = toonMat(sc, '#1f242b'); rack.position.y = 0.5; rack.parent = root; rack.renderOutline = true; rack.outlineWidth = 0.02;
      for (let i = 0; i < 3; i++) {
        const l = MeshBuilder.CreateBox('nodeLight', { width: 0.4, height: 0.05, depth: 0.02 }, sc);
        l.material = toonMat(sc, '#33d6e8', { glow: 1.5 }); l.parent = root; l.position.copyFromFloats(0, 0.3 + i * 0.25, 0.235);
      }
    } else if (s.kind === 'bridge' || s.kind === 'bigbridge') {
      const L = s.kind === 'bridge' ? s.len : 22;
      const deck = MeshBuilder.CreateBox('girder', { width: s.kind === 'bridge' ? 1.3 : 2.6, height: 0.16, depth: L }, sc);
      deck.material = toonMat(sc, '#d0452f', { glow: 0.3 }); deck.position.y = -0.08; deck.parent = root; deck.renderOutline = true; deck.outlineWidth = 0.03;
      const w = s.kind === 'bridge' ? 0.6 : 1.25;
      for (const sx of [-w, w]) {
        const rail = MeshBuilder.CreateBox('rail', { width: 0.08, height: 0.5, depth: L }, sc);
        rail.material = toonMat(sc, '#8f9aa6'); rail.position.copyFromFloats(sx, 0.2, 0); rail.parent = root;
      }
      for (let z = -L / 2 + 0.5; z < L / 2; z += 1.0) {
        const brace = MeshBuilder.CreateBox('brace', { width: w * 2, height: 0.05, depth: 0.08 }, sc);
        brace.material = toonMat(sc, '#8f9aa6'); brace.position.copyFromFloats(0, 0.42, z); brace.rotation.z = 0.0; brace.parent = root;
      }
    } else if (s.kind === 'bowl') {
      const bowl = MeshBuilder.CreateSphere('bowl', { diameter: 0.7, slice: 0.5, sideOrientation: 2 }, sc);
      bowl.rotation.x = Math.PI; bowl.position.y = 0.32; bowl.material = toonMat(sc, '#bfe8ff', { alpha: 0.6, glow: 0.4 }); bowl.parent = root;
      const cols = ['#ff4d5a', '#ffd23f', '#3fc46b', '#6b3e1f', '#ff8ad8', '#6b3e1f'];
      for (let i = 0; i < 6; i++) {
        const c = MeshBuilder.CreateSphere('candy', { diameter: 0.14, segments: 6 }, sc);
        c.material = toonMat(sc, cols[i], { glow: 0.5 }); c.parent = root;
        c.position.copyFromFloats(Math.cos(i) * 0.15, 0.2 + (i % 2) * 0.08, Math.sin(i) * 0.15);
      }
    } else if (s.kind === 'bar') {
      const bar = MeshBuilder.CreateBox('chartBar', { width: 1.4, height: 0.2, depth: 1.4 }, sc);
      bar.material = toonMat(sc, '#ffe14a', { glow: 1.0 }); bar.parent = root; bar.position.y = -0.1;
    } else if (s.kind === 'tomb') {
      const t = MeshBuilder.CreateBox('tomb', { width: 1.6, height: 1.6, depth: 0.9 }, sc);
      t.material = toonMat(sc, '#d9f2ff', { alpha: 0.8, glow: 0.6 }); t.position.y = 0.8; t.parent = root; t.renderOutline = true; t.outlineWidth = 0.03;
      const lbl = MeshBuilder.CreatePlane('rip', { width: 1.4, height: 0.9 }, sc);
      const tx = new DynamicTexture('ripT', { width: 256, height: 160 }, sc, false); tx.hasAlpha = true;
      const ctx = tx.getContext(); ctx.clearRect(0, 0, 256, 160); ctx.fillStyle = '#1b2530'; ctx.font = 'bold 44px Arial'; ctx.textAlign = 'center';
      ctx.fillText('R.I.P.', 128, 60); ctx.font = 'bold 26px Arial'; ctx.fillText('Project Falcon', 128, 104); ctx.fillText('2026 to 2026', 128, 140); tx.update();
      const lm = new StandardMaterial('ripM', sc); lm.diffuseTexture = tx; lm.emissiveTexture = tx; lm.useAlphaFromDiffuseTexture = true; lm.disableLighting = true; lm.backFaceCulling = false;
      lbl.material = lm; lbl.parent = root; lbl.position.copyFromFloats(0, 0.85, -0.46);
      const lbl2 = lbl.clone('rip2'); lbl2.parent = root; lbl2.position.z = 0.46; lbl2.rotation.y = Math.PI;
    } else if (s.kind === 'cash') {
      const c = MeshBuilder.CreateBox('cash', { width: 0.5, height: 0.12, depth: 0.26 }, sc);
      c.material = toonMat(sc, '#3fae5a', { glow: 0.8 }); c.parent = root;
    }
    root.getChildMeshes().forEach((c) => (c.isPickable = false));
    return root;
  }

  makeMD() {
    const sc = this.scene;
    const root = new Mesh('md', sc);
    const suit = toonMat(sc, '#2a2f3a');
    const body = MeshBuilder.CreateCapsule('mdbody', { height: 1.1, radius: 0.3 }, sc); body.material = suit; body.parent = root; body.position.y = 1.35;
    const head = MeshBuilder.CreateSphere('mdhead', { diameter: 0.48 }, sc); head.material = toonMat(sc, '#e3b996', { glow: 0.25 }); head.parent = root; head.position.y = 2.15;
    const hair = MeshBuilder.CreateSphere('mdhair', { diameter: 0.5, slice: 0.5 }, sc); hair.material = toonMat(sc, '#b9bcc2'); hair.parent = root; hair.position.y = 2.2;
    const tie = MeshBuilder.CreateBox('tie', { width: 0.08, height: 0.5, depth: 0.04 }, sc); tie.material = toonMat(sc, '#c21d2b'); tie.parent = root; tie.position.copyFromFloats(0, 1.55, 0.3);
    const phone = MeshBuilder.CreateBox('phone', { width: 0.1, height: 0.2, depth: 0.03 }, sc); phone.material = toonMat(sc, '#111'); phone.parent = root; phone.position.copyFromFloats(0.3, 2.1, 0.1);
    for (const sx of [-0.13, 0.13]) {
      const leg = MeshBuilder.CreateCapsule('mdleg', { height: 0.85, radius: 0.1 }, sc); leg.material = suit; leg.parent = root; leg.position.copyFromFloats(sx, 0.45, 0);
      leg.setPivotPoint(new Vector3(0, 0.4, 0));
    }
    const lbl = MeshBuilder.CreatePlane('mdlbl', { width: 1.2, height: 0.35 }, sc);
    const tx = new DynamicTexture('mdT', { width: 256, height: 72 }, sc, false); tx.hasAlpha = true;
    const ctx = tx.getContext(); ctx.fillStyle = 'rgba(194,29,43,0.95)'; roundRect(ctx, 4, 6, 248, 60, 14); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 40px Arial'; ctx.textAlign = 'center'; ctx.fillText('THE MD', 128, 50); tx.update();
    const lm = new StandardMaterial('mdlm', sc); lm.diffuseTexture = tx; lm.emissiveTexture = tx; lm.useAlphaFromDiffuseTexture = true; lm.disableLighting = true;
    lbl.material = lm; lbl.parent = root; lbl.position.y = 2.75; lbl.billboardMode = Mesh.BILLBOARDMODE_ALL;
    root.getChildMeshes().forEach((c) => { c.isPickable = false; c.renderOutline = true; c.outlineWidth = 0.02; });
    lbl.renderOutline = false;
    return root;
  }

  handleFx(state) {
    for (const e of state.fx) {
      if (e.id <= this.seenFx) continue;
      this.seenFx = e.id;
      const f = e.who >= 0 ? state.fighters[e.who] : null;
      switch (e.k) {
        case 'hit': {
          const col = { zap: '#ffe14a', news: '#ffffff', cells: '#9cf7ff', ping: '#33d6e8', tape: '#ffd23f', steel: '#ff8a3d', column: '#c9ccd1', packets: '#33d6e8', formula: '#ffe14a', paper: '#ffffff', pulse: '#33d6e8', redpen: '#e02424', pitchbook: '#4a7bd4' }[e.style] || '#ffffff';
          const n = Math.min(22, 5 + Math.floor(e.dmg * 1.1));
          this.burst(e.x, e.y, e.z, n, col, 4 + e.dmg * 0.4, 1 + e.dmg / 14);
          this.burst(e.x, e.y, e.z, 4, '#ffffff', 3, 1.4, 10);
          if (e.vic === this.local || e.who === this.local) this.shake = Math.max(this.shake, Math.min(0.5, e.dmg / 30));
          break;
        }
        case 'bigHit': this.shake = Math.max(this.shake, 0.6); break;
        case 'ko': {
          this.shake = 0.9;
          const cx = Math.max(ARENA.floor.minX, Math.min(ARENA.floor.maxX, e.x)), cz = Math.max(ARENA.floor.minZ, Math.min(ARENA.floor.maxZ, e.z));
          const pane = this.world.shatter(cx, cz);
          if (pane) this.burst(pane.x, pane.y, pane.z, 30, '#cfefff', 9, 1.1, 50, 14);
          const col = TEAM_COLORS[state.fighters[e.who]?.team ?? 0];
          this.burst(e.x * 0.6, Math.min(12, Math.max(-6, e.y)), e.z * 0.6, 30, col, 12, 1.6, 50, 0);
          break;
        }
        case 'jump': case 'djump': if (f) this.burst(f.x, f.y + 0.1, f.z, e.k === 'djump' ? 8 : 4, '#ffffff', 3, 0.7, 16, 2); break;
        case 'land': if (f && e.hard) this.burst(f.x, f.y + 0.05, f.z, 6, '#d8dde3', 3, 0.7, 16, 4); break;
        case 'block': this.burst(e.x, e.y, e.z, 6, '#9cf7ff', 4, 0.8); break;
        case 'shieldbreak': if (f) this.burst(f.x, f.y + 1, f.z, 24, '#ffe14a', 8, 1.2); break;
        case 'counter': this.burst(e.x, e.y, e.z, 18, '#ffe14a', 8, 1.2); this.shake = 0.4; break;
        case 'specialEdition': this.shake = 1.0; if (f) this.burst(f.x, f.y + 1, f.z, 50, '#ffe14a', 14, 1.5, 50, 0); break;
        case 'zeroDowntime': this.shake = 1.0; for (let i = -10; i <= 10; i += 2) this.burst(i, 1, 0, 3, '#33d6e8', 8, 1.2, 40, 6); break;
        case 'build': if (f) this.burst(f.x, f.y + 0.5, f.z, 8, '#33d6e8', 4, 0.8); break;
        case 'pickup': if (f) this.burst(f.x, f.y + 1, f.z, 14, e.result === 'wrong' || e.result === 'denied' ? '#ff4d5a' : '#ffd23f', 5, 0.9); break;
        case 'candy': this.burst(e.x, e.y, e.z, 6, e.choc ? '#6b3e1f' : '#ff8ad8', 3, 0.6); break;
        case 'cash': this.burst(e.x, e.y, e.z, 8, '#3fae5a', 4, 0.7); break;
        case 'crash': this.burst(e.x, e.y + 0.6, e.z, 16, '#33d6e8', 6, 0.9); break;
        case 'tombland': this.shake = 0.5; this.burst(e.x, 0.2, e.z, 20, '#d9f2ff', 7, 1.0); break;
        case 'vpsave': if (f) this.burst(f.x, f.y + 1, f.z, 26, '#2f86e0', 8, 1.2); break;
        case 'respawn': if (f) this.burst(0, 7, 0, 20, TEAM_COLORS[f.team], 5, 1, 40, -2); break;
        case 'splat': this.burst(e.x, e.y, e.z, 5, e.kind === 'redpen' ? '#e02424' : '#ffffff', 3, 0.7); break;
        case 'upB': if (f && f.char === 'SBH') for (let i = 0; i < 5; i++) this.burst(f.x, f.y + i * 0.4, f.z, 2, '#ffe14a', 2, 1, 20, 0); break;
      }
      if (this.onFx) this.onFx(e, state);
    }
  }

  updateCamera(state, dt) {
    const me = state.fighters[this.local];
    if (!me) return;
    let tx = me.x, ty = me.y + 1.2, tz = me.z;
    if (me.st === 'dead' || me.st === 'out') { tx = 0; ty = 2; tz = 0; }
    // nearest rival
    let riv = null, rd = 1e9;
    for (const o of state.fighters) {
      if (o === me || o.team === me.team || o.st === 'dead' || o.st === 'out') continue;
      const d = Math.hypot(o.x - me.x, o.z - me.z);
      if (d < rd) { rd = d; riv = o; }
    }
    this.camManualT -= dt;
    let wantDist = 9.5;
    if (riv) {
      const dx = riv.x - tx, dz = riv.z - tz;
      // look a little toward the rival so both fit
      tx += dx * 0.35; tz += dz * 0.35; ty += (riv.y + 1.2 - ty) * 0.25;
      wantDist = Math.min(17, 8.5 + rd * 0.55);
    }
    // The stage is framed like the concept art: camera on the open side, looking at the window wall.
    // It swings a little with the action and can be dragged, but never turns away from the bay.
    if (this.camManualT <= 0) {
      const want = Math.max(-0.4, Math.min(0.4, tx * 0.035));
      this.camYaw += (want - this.camYaw) * (this.snapReq ? 1 : Math.min(1, dt * 1.4));
      this.camPitch += (0.25 - this.camPitch) * Math.min(1, dt * 1.2);
      this.snapReq = false;
    }
    this.camYaw = Math.max(-0.6, Math.min(0.6, this.camYaw));
    this.camDist += (wantDist - this.camDist) * Math.min(1, dt * 3);
    this.camTarget.x += (tx - this.camTarget.x) * Math.min(1, dt * 8);
    this.camTarget.y += (ty - this.camTarget.y) * Math.min(1, dt * 6);
    this.camTarget.z += (tz - this.camTarget.z) * Math.min(1, dt * 8);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const px = this.camTarget.x - Math.sin(this.camYaw) * cp * this.camDist;
    const pz = this.camTarget.z - Math.cos(this.camYaw) * cp * this.camDist;
    const py = this.camTarget.y + sp * this.camDist + 0.6;
    this.shake *= 0.88;
    const sh = this.shake * 0.25;
    this.cam.position.copyFromFloats(px + (Math.random() - 0.5) * sh, py + (Math.random() - 0.5) * sh, pz + (Math.random() - 0.5) * sh);
    this.cam.setTarget(this.camTarget);
    // fade window frames, glass and plants that sit between the camera and the action
    const cx = this.cam.position.x, cz = this.cam.position.z, ax = this.camTarget.x, az = this.camTarget.z;
    const sx = ax - cx, sz = az - cz, sl = sx * sx + sz * sz || 1;
    for (const m of this.world.occluders) {
      const px = m.position.x - cx, pz = m.position.z - cz;
      const t = (px * sx + pz * sz) / sl;
      let v = 1;
      if (t > -0.15 && t < 0.85) {
        const qx = px - sx * t, qz = pz - sz * t;
        if (qx * qx + qz * qz < 2.6) v = 0.12;
      }
      if (Math.hypot(px, pz) < 2.2) v = 0.12;
      if (m.visibility !== v) m.visibility = v;
    }
  }

  // project world point to CSS pixels (for HUD off-screen bubbles)
  project(x, y, z) {
    const w = this.engine.getRenderWidth(), h = this.engine.getRenderHeight();
    const v = Vector3.Project(new Vector3(x, y, z), Matrix.IdentityReadOnly, this.scene.getTransformMatrix(), this.cam.viewport.toGlobal(w, h));
    const k = this.canvas.clientWidth / w;
    return { x: v.x * k, y: v.y * k, behind: v.z > 1 || v.z < 0 };
  }
}

function surfaceBelow(state, x, y, z) {
  const F = ARENA.floor;
  let best = null;
  if (x >= F.minX && x <= F.maxX && z >= F.minZ && z <= F.maxZ && y >= -0.1) best = 0;
  for (const p of ARENA.platforms) {
    if (Math.abs(x - p.x) <= p.w / 2 && Math.abs(z - p.z) <= p.d / 2 && y >= p.y - 0.05) best = Math.max(best ?? -1, p.y);
  }
  return best;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
