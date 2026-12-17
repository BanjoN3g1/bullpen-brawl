// Turns simulation state into a 3D scene. Owns the camera that follows the local player.
import {
  Matrix, Engine, Scene, FreeCamera, Vector3, MeshBuilder, Color3, TransformNode, StandardMaterial, DynamicTexture, Mesh,
  DefaultRenderingPipeline, ShadowGenerator,
} from './bjs.js';
import { Fx } from './fx.js';
import { buildWorld } from './world.js';
import { animateFighter, moveSpec } from './animate.js';
import { LimbTrails } from './trails.js';
import { buildFighter, poseFighter, toonMat, disposeFighter, preloadModels, attachModel, modelReady, driveModel } from './character.js';
import { CHARS, ARENA, PZ } from '../sim/data.js';

const TEAM_COLORS = ['#ff4d5a', '#2f86e0', '#3fc46b', '#ffb020'];

const EXT = [0.3, 0.3, 0.35, 0.35];

const POWER_COL = { SBH: '#ffe14a', AGR: '#33d6e8', APTR: '#35e08a' };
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
    this.cam.minZ = 0.3; this.cam.maxZ = 900; this.cam.fov = 0.7;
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
    this.fx = new Fx(this.scene);
    this.punch = 0; this.punchX = 0; this.punchY = 0;
    this.setupLook();
    window.addEventListener('resize', () => this.engine.resize());
  }

  setupFighters(state) {
    for (const r of this.rigs) if (r) { disposeFighter(r.rig); r.ring.dispose(); r.shadow.dispose(); r.smear?.dispose(); }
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
    const smear = new LimbTrails(this.scene, CHARS[f.char].colors.accent);
    return { rig, ring, shadow, smear, char: f.char, casual };
  }

  // camera helpers for input mapping
  camForward() { return [Math.sin(this.camYaw), Math.cos(this.camYaw)]; }
  rotateCamera(dx, dy) {
    this.camYaw += dx * 0.006;
    this.camPitch = Math.max(0.12, Math.min(0.75, this.camPitch + dy * 0.004));
    this.camManualT = 1.4;
  }
  snapCamera() { this.camManualT = 0; this.snapReq = true; }

  // Post-processing, real shadows and a screen flash: the look that stops it feeling flat.
  setupLook() {
    const sc = this.scene;
    try {
      const pipe = new DefaultRenderingPipeline('look', true, sc, [this.cam]);
      pipe.fxaaEnabled = true;
      pipe.bloomEnabled = true; pipe.bloomThreshold = 0.86; pipe.bloomWeight = 0.22; pipe.bloomKernel = 48; pipe.bloomScale = 0.5;
      pipe.imageProcessingEnabled = true;
      pipe.imageProcessing.contrast = 1.18; pipe.imageProcessing.exposure = 0.98;
      pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.6; pipe.imageProcessing.vignetteStretch = 0.4;
      pipe.chromaticAberrationEnabled = true; pipe.chromaticAberration.aberrationAmount = 0;
      this.pipe = pipe;
    } catch (e) { console.warn('post-processing off', e); }
    try {
      const sg = new ShadowGenerator(1024, this.world.sun);
      sg.usePercentageCloserFiltering = true; sg.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
      sg.bias = 0.004; sg.normalBias = 0.02; sg.darkness = 0.35;
      this.world.sun.position = new Vector3(-8, 18, 14);
      this.world.sun.autoCalcShadowZBounds = true;
      this.shadows = sg;
      for (const m of this.world.shadowReceivers || []) m.receiveShadows = true;
    } catch (e) { console.warn('shadows off', e); }
    const flash = document.createElement('div');
    flash.className = 'screen-flash';
    document.body.appendChild(flash);
    this.flashEl = flash;
    // frame-time watchdog: drop the expensive extras on slow phones
    this.slowFrames = 0;
  }
  // darken the room while a super winds up
  updateDim(dt) {
    this.superDim = Math.max(0, (this.superDim || 0) - dt * 3.5);
    if (!this.dimEl) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0;background:radial-gradient(circle at 50% 55%, rgba(6,8,20,0.15) 0%, rgba(6,8,20,0.85) 70%)';
      el.style.zIndex = '1'; (this.canvas.parentElement || document.body).appendChild(el); this.dimEl = el;
    }
    this.dimEl.style.opacity = String(Math.min(1, this.superDim));
  }
  screenFlash(col = '#fff', ms = 160) {
    const el = this.flashEl; if (!el) return;
    el.style.transition = 'none'; el.style.background = col; el.style.opacity = '0.4';
    void el.offsetWidth;
    el.style.transition = `opacity ${ms}ms ease-out`; el.style.opacity = '0';
  }
  addCasters(root) {
    if (!this.shadows || !root) return;
    for (const m of root.getChildMeshes(false)) if (!m.name.startsWith('shield')) this.shadows.addShadowCaster(m, false);
  }
  burst(x, y, z, n, hex, speed = 6, size = 1, life = 30, grav = 10) { this.fx.burst(x, y, z, n, hex, speed, size, life, grav); }
  updateParticles(dt) { this.fx.update(dt); }

  // ---------- per frame ----------
  render(state, localSlot, dt) {
    this.time += dt;
    if (dt > 0.045) this.slowFrames++; else this.slowFrames = Math.max(0, this.slowFrames - 0.5);
    if (this.slowFrames > 90 && !this.lowFx) {
      this.lowFx = true;
      if (this.pipe) { this.pipe.bloomEnabled = false; this.pipe.chromaticAberrationEnabled = false; }
      if (this.shadows) this.shadows.mapSize = 512;
    }
    this.local = localSlot;
    const W = this.world;
    if (state.day !== this.lastDay) { W.setDay(state.day); this.lastDay = state.day; }
    W.update(this.time);

    // fighters
    state.fighters.forEach((f, i) => {
      let r = this.rigs[i];
      const casual = state.conds.includes('casual');
      if (!r || r.char !== f.char || r.casual !== casual) {
        if (r) { disposeFighter(r.rig); r.ring.dispose(); r.shadow.dispose(); r.smear?.dispose(); }
        r = this.rigs[i] = this.makeRig(f, state);
        this.burst(f.x, f.y + 1, f.z, 12, '#ffffff', 5);
      }
      const visible = f.st !== 'dead' && f.st !== 'out';
      r.rig.root.setEnabled(visible);
      r.ring.setEnabled(visible); r.shadow.setEnabled(visible && f.st !== 'ledge');
      if (!visible) return;
      // hit-freeze shake, a slight turn toward the camera, squash and stretch
      let shx = 0;
      if (f.freeze > 0 && f.st === 'hurt') shx = Math.sin(this.time * 95) * 0.07 * Math.min(1, f.freeze / 4);
      r.rig.root.position.copyFromFloats(f.x + shx, f.y, f.z);
      const calm = f.st === 'idle' || f.st === 'run' || f.st === 'shield' || f.st === 'squat' || f.st === 'lag';
      const want = f.face + Math.sign(Math.sin(f.face)) * (calm ? 0.55 : 0.28);
      let dyaw = want - (r.yaw ?? want); while (dyaw > Math.PI) dyaw -= Math.PI * 2; while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      r.yaw = (r.yaw ?? want) + dyaw * Math.min(1, dt * 22);
      r.rig.root.rotation.y = r.yaw;
      let sqx = 1, sqy = 1;
      if (f.st === 'squat') { sqx = 1.12; sqy = 0.84; }
      else if (f.st === 'air' && f.vy > 7) { sqx = 0.92; sqy = 1.1; }
      if (r.landT > 0) { r.landT -= dt; const k = Math.max(0, r.landT / 0.12); sqx = 1 + 0.14 * k; sqy = 1 - 0.18 * k; }
      r.sqx = (r.sqx ?? 1) + (sqx - (r.sqx ?? 1)) * Math.min(1, dt * 30);
      r.sqy = (r.sqy ?? 1) + (sqy - (r.sqy ?? 1)) * Math.min(1, dt * 30);
      r.rig.root.scaling.copyFromFloats(r.sqx, r.sqy, r.sqx);
      if (r.rig.model && !r.cast) { this.addCasters(r.rig.model); r.cast = true; }
      // white flash on the fighter that just got hit
      const flashOn = f.freeze > 0 && f.st === 'hurt';
      if (r.flashOn !== flashOn && r.rig.model) {
        r.flashOn = flashOn;
        for (const m of r.rig.model.getChildMeshes(false)) { m.renderOverlay = flashOn; m.overlayColor = new Color3(1, 1, 1); m.overlayAlpha = 0.55; }
      }
      // launch smoke trail
      const lsp = Math.hypot(f.lx, f.ly);
      if (f.st === 'hurt' && lsp > 7 && f.freeze <= 0) {
        r.trailT = (r.trailT || 0) + dt;
        if (r.trailT > 0.03) { r.trailT = 0; this.fx.trail(f.x, f.y + 0.9, f.z, TEAM_COLORS[f.team], lsp > 16); }
      }
      if (!r.rig.model && modelReady(f.char)) attachModel(r.rig, this.scene);
      if (!animateFighter(r.rig, f, this.time + i * 0.7, CHARS[f.char].moves, dt)) {
        poseFighter(r.rig, f, this.time + i * 0.7, CHARS[f.char].moves);
        driveModel(r.rig);
      }
      this.updateSmear(r, f, dt);
      // invulnerability blink
      const blink = f.inv > 0 && Math.floor(this.time * 20) % 2 === 0;
      r.rig.root.getChildMeshes().forEach((m) => { if (m.name !== 'shield') m.visibility = blink ? 0.4 : 1; });
      r.ring.position.copyFromFloats(f.x, f.y + 0.03, f.z);
      r.ring.material.emissiveColor = Color3.FromHexString(TEAM_COLORS[f.team]);
      // shadow onto the surface below
      const gy = surfaceBelow(state, f.x, f.y, f.z);
      if (gy === null) r.shadow.setEnabled(false);
      else { r.shadow.position.copyFromFloats(f.x, gy + 0.02, f.z); const s = Math.max(0.3, 1 - (f.y - gy) * 0.08); r.shadow.scaling.setAll(s * 0.8); }
      // buff auras
      if (f.buffs.alpha > 0 && Math.random() < 0.5) this.burst(f.x, f.y + 1, f.z, 1, '#b56cff', 2, 0.8, 20, -2);
      if (f.buffs.speed > 0 && Math.random() < 0.3) this.burst(f.x, f.y + 0.2, f.z, 1, '#8b5a2b', 1.5, 0.6, 18, -1);
      if (f.buffs.pto > 0 && Math.random() < 0.5) this.burst(f.x, f.y + 1, f.z, 1, '#ffffff', 3, 0.7, 18, 0);
      if (state.buckets.top === f.slot && Math.random() < 0.25) this.burst(f.x, f.y + 1.9, f.z, 1, '#ffd23f', 1.5, 0.6, 24, -3);
      const pc = POWER_COL[f.char] || '#ffffff';
      if (f.st === 'charge') { this.fx.aura(f.x, f.y, f.z, pc, 1.2); if (Math.random() < 0.25) this.fx.spawn(f.x, f.y + 1.1, f.z - 0.2, { tex: 'ring', col: pc, size: 2.6, grow: -0.85, life: 12, alpha: 0.7 }); if (f.char === 'SBH' && Math.random() < 0.3) this.fx.lightning(f.x, f.y + 1.2, f.x + (Math.random() - 0.5) * 2.4, f.y + Math.random() * 2.4, PZ - 0.1, pc, 0.22, 6); }
      if (f.meter >= 100 && f.st !== 'dead' && f.st !== 'out' && Math.random() < 0.7) this.fx.aura(f.x, f.y, f.z, pc, 1);
      if (f.st === 'attack' && f.moveId === 'superm' && f.move && f.mf < f.move.s) {
        this.fx.aura(f.x, f.y, f.z, pc, 1.6); this.fx.aura(f.x, f.y, f.z, '#ffffff', 1);
        if (f.mf % 6 === 0) this.fx.spawn(f.x, f.y + 1.1, f.z - 0.2, { tex: 'ring', col: pc, size: 5, grow: -0.9, life: 14, alpha: 0.8 });
        if (f.char === 'SBH' && f.mf % 3 === 0) this.fx.lightning(f.x, f.y + 1.3, f.x + (Math.random() - 0.5) * 5, f.y + Math.random() * 4.5, PZ - 0.1, pc, 0.3, 7);
        if (!this.viewer) { this.punch = Math.max(this.punch, 0.6); this.punchX = f.x; this.punchY = f.y + 1.1; } this.superDim = this.viewer ? 0.45 : 1;
      }
      if (f.st === 'dizzy' && Math.random() < 0.3) this.burst(f.x, f.y + 2, f.z, 1, '#ffe14a', 1, 0.6, 20, -1);
    });

    this.syncEntities(state);
    this.handleFx(state);
    this.updateParticles(dt); this.updateDim(dt);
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
      if (p.kind === 'take') { m.scaling.setAll(p.r * 2.6); m.rotation.set(0, 0, Math.sin(t * 9 + p.id) * 0.15); }
      else if (p.kind === 'notif') { m.rotation.y = Math.sin(t * 30) * 0.25; }
      else { m.rotation.y += 0.3; m.rotation.x += 0.15; }
      // glowing wake behind every projectile
      const tc = { formula: '#ffe14a', paper: '#fff6c2', notif: p.second ? '#7fb6ff' : '#35e08a', take: '#35e08a', pulse: '#33d6e8', redpen: '#e02424' }[p.kind] || '#ffffff';
      this.fx.spawn(p.x, p.y, p.z + 0.05, { tex: 'soft', col: tc, size: (p.r || 0.3) * 1.7, life: 12, alpha: 0.6, grow: -0.7 });
      if (p.kind === 'formula' && Math.random() < 0.35) this.fx.lightning(p.x, p.y, p.x + (Math.random() - 0.5) * 1.4, p.y + (Math.random() - 0.5) * 1.4, PZ, '#ffe14a', 0.16, 5);
      if (p.kind === 'notif' && Math.random() < 0.3) this.fx.spawn(p.x, p.y, p.z, { tex: 'ring', col: tc, size: 0.3, grow: 3, life: 12, alpha: 0.7 });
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
    } else if (p.kind === 'notif') {
      m = MeshBuilder.CreateBox('notif', { width: 0.22, height: 0.4, depth: 0.04 }, sc); m.material = toonMat(sc, '#15171a', { glow: 0.2 }); m.rotation.z = -0.35;
      const scr = MeshBuilder.CreatePlane('notifScr', { width: 0.18, height: 0.34, sideOrientation: 2 }, sc); scr.parent = m; scr.position.z = -0.03; scr.material = toonMat(sc, p.second ? '#7fb6ff' : '#35e08a', { glow: 1.6 });
    } else if (p.kind === 'take') {
      m = MeshBuilder.CreatePlane('take', { size: 1, sideOrientation: 2 }, sc);
      const tm = new StandardMaterial('takeMat', sc); tm.disableLighting = true; tm.emissiveColor = Color3.FromHexString('#35e08a'); tm.diffuseTexture = this.fx.tex.bubble; tm.opacityTexture = this.fx.tex.bubble; tm.backFaceCulling = false;
      m.material = tm;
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
      rack.material = toonMat(sc, '#3a4452', { glow: 0.15 }); rack.position.y = 0.5; rack.parent = root; rack.renderOutline = true; rack.outlineWidth = 0.02;
      for (let i = 0; i < 3; i++) {
        const l = MeshBuilder.CreateBox('nodeLight', { width: 0.4, height: 0.05, depth: 0.02 }, sc);
        l.material = toonMat(sc, '#33d6e8', { glow: 1.5 }); l.parent = root; l.position.copyFromFloats(0, 0.3 + i * 0.25, 0.235);
        const l2 = l.clone('nodeLightF'); l2.parent = root; l2.position.z = -0.235;
      }
      const cap = MeshBuilder.CreateBox('nodeCap', { width: 0.56, height: 0.06, depth: 0.5 }, sc);
      cap.material = toonMat(sc, '#33d6e8', { glow: 0.9 }); cap.parent = root; cap.position.y = 1.03;
    } else if (s.kind === 'bridge' || s.kind === 'bigbridge') {
      const L = s.kind === 'bridge' ? s.len : 22;
      const deck = MeshBuilder.CreateBox('girder', { width: s.kind === 'bridge' ? 1.3 : 2.6, height: 0.16, depth: L }, sc);
      deck.material = toonMat(sc, '#d0452f', { glow: 0.3 }); deck.position.y = -0.08; deck.parent = root; deck.renderOutline = true; deck.outlineWidth = 0.03;
      const w = s.kind === 'bridge' ? 0.6 : 1.25;
      for (const sx of [-w, w]) {
        const rail = MeshBuilder.CreateBox('rail', { width: 0.08, height: 0.5, depth: L }, sc);
        rail.material = toonMat(sc, '#4c5560'); rail.position.copyFromFloats(sx, 0.2, 0); rail.parent = root;
      }
      for (let z = -L / 2 + 0.5; z < L / 2; z += 1.0) {
        const brace = MeshBuilder.CreateBox('brace', { width: w * 2, height: 0.05, depth: 0.08 }, sc);
        brace.material = toonMat(sc, '#4c5560'); brace.position.copyFromFloats(0, 0.42, z); brace.rotation.z = 0.0; brace.parent = root;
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
          const col = { zap: '#ffe14a', news: '#ffffff', cells: '#9cf7ff', ping: '#33d6e8', tape: '#ffd23f', steel: '#ff8a3d', column: '#c9ccd1', packets: '#33d6e8', formula: '#ffe14a', paper: '#ffffff', notif: '#35e08a', take: '#35e08a', feed: '#35e08a', candle: '#35e08a', pulse: '#33d6e8', redpen: '#e02424', pitchbook: '#4a7bd4' }[e.style] || '#ffffff';
          const vic = state.fighters[e.vic];
          const dirX = f && vic ? Math.sign(vic.x - f.x) : 0;
          this.fx.hit(e.x, e.y, PZ, col, e.dmg, dirX);
          // each fighter's power shows in the hit itself
          if (f && vic && e.dmg >= 5) {
            const hy = f.y + 1.25, hx = f.x + Math.sin(f.face) * 0.5;
            if (e.style === 'zap' || e.style === 'formula' || e.style === 'cells') { this.fx.lightning(hx, hy, e.x, e.y, PZ - 0.1, '#ffe14a', 0.35 + e.dmg * 0.02); this.fx.glyphs(e.x, e.y, PZ, ['gSum', 'gBolt'], '#fff3a0', 2 + (e.dmg > 10 ? 2 : 0), 4, 0.45); }
            else if (e.style === 'news' || e.style === 'paper') this.fx.glyphs(e.x, e.y, PZ, ['gQ', 'gBang'], '#ffffff', 5, 5, 0.6);
            else if (e.style === 'steel' || e.style === 'column') { this.fx.shockwave(e.x, e.y, PZ, '#ff8a3d', 0.8 + e.dmg * 0.05, 16); }
            else if (e.style === 'ping' || e.style === 'packets' || e.style === 'pulse') this.fx.glyphs(e.x, e.y, PZ, f.char === 'APTR' ? ['gOne', 'gBang'] : ['gNode'], f.char === 'APTR' ? '#35e08a' : '#7fe9f5', 3, 4, 0.45);
            else if (e.style === 'notif' || e.style === 'take' || e.style === 'feed') this.fx.glyphs(e.x, e.y, PZ, ['gOne', 'gHash', 'gBang'], '#35e08a', 4, 5, 0.5);
            else if (e.style === 'candle') { this.fx.candleRise(e.x, e.y - 0.6, PZ, '#35e08a', 1.6 + e.dmg * 0.06, 8); this.fx.glyphs(e.x, e.y, PZ, ['gUp', 'gDollar'], '#35e08a', 4, 5, 0.5, 3); }
          }
          this.shake = Math.max(this.shake, Math.min(0.55, 0.08 + e.dmg / 28));
          if (e.dmg >= 13) { this.punch = Math.max(this.punch, 0.55); this.punchX = e.x; this.punchY = e.y; }
          break;
        }
        case 'bigHit': {
          const vic = state.fighters[e.vic];
          this.shake = Math.max(this.shake, 0.75); this.punch = 1;
          if (vic) { this.punchX = vic.x; this.punchY = vic.y + 1; }
          this.screenFlash('rgba(255,250,235,0.6)', 110);
          break;
        }
        case 'dash': if (f) this.fx.dust(f.x, f.y, f.z, -Math.sin(f.face), 4); break;
        case 'skid': if (f) this.fx.dust(f.x, f.y, f.z, Math.sin(f.face), 6, 1.2); break;
        case 'dodge': if (f) this.fx.spawn(f.x, f.y + 1, f.z - 0.3, { tex: 'ring', col: '#ffffff', size: 0.8, grow: 1.5, life: 12, alpha: 0.7 }); break;
        case 'ffall': if (f) this.fx.spawn(f.x, f.y + 1.9, f.z - 0.3, { tex: 'star', col: '#ffffff', size: 0.7, grow: 0.5, life: 8 }); break;
        case 'ko': {
          this.shake = 1.1; this.punch = 1; this.punchX = Math.max(-14, Math.min(14, e.x)); this.punchY = Math.max(0, Math.min(10, e.y));
          this.screenFlash(TEAM_COLORS[state.fighters[e.who]?.team ?? 0], 260);
          {
            const bx = Math.max(-18, Math.min(18, e.x)), by = Math.max(-5, Math.min(13, e.y));
            const dl = Math.hypot(bx, by - 3) || 1;
            this.fx.koBlast(bx, by, PZ, TEAM_COLORS[state.fighters[e.who]?.team ?? 0], bx / dl, (by - 3) / dl);
          }
          const cx = Math.max(ARENA.floor.minX, Math.min(ARENA.floor.maxX, e.x)), cz = Math.max(ARENA.floor.minZ, Math.min(ARENA.floor.maxZ, e.z));
          const pane = this.world.shatter(cx, cz);
          if (pane) this.burst(pane.x, pane.y, pane.z, 30, '#cfefff', 9, 1.1, 50, 14);
          const col = TEAM_COLORS[state.fighters[e.who]?.team ?? 0];
          this.burst(e.x * 0.6, Math.min(12, Math.max(-6, e.y)), e.z * 0.6, 30, col, 12, 1.6, 50, 0);
          break;
        }
        case 'jump': if (f) { this.fx.dust(f.x, f.y, f.z, 0, e.hop ? 3 : 5); } break;
        case 'djump': if (f) this.fx.ringFloor(f.x, f.y, f.z, '#ffffff', 1.2); break;
        case 'land': if (f) { this.fx.dust(f.x, f.y, f.z, 1, e.hard ? 4 : 2, e.hard ? 1.2 : 0.8); this.fx.dust(f.x, f.y, f.z, -1, e.hard ? 4 : 2, e.hard ? 1.2 : 0.8); const r = this.rigs[e.who]; if (r) r.landT = 0.12; } break;
        case 'block': this.fx.block(e.x, e.y, PZ); break;
        case 'shieldbreak': if (f) this.burst(f.x, f.y + 1, f.z, 24, '#ffe14a', 8, 1.2); break;
        case 'counter': { const cc = f && f.char === 'APTR' ? '#35e08a' : '#ffe14a'; this.burst(e.x, e.y, e.z, 18, cc, 8, 1.2); this.fx.shockwave(e.x, e.y, PZ, cc, 1.2, 18); this.fx.glyphs(e.x, e.y, PZ, [f && f.char === 'APTR' ? 'gBang' : 'gQ'], '#ffffff', 5, 5, 0.6); this.shake = 0.4; break; }
        case 'specialEdition': this.shake = 1.0; if (f) {
          this.burst(f.x, f.y + 1, f.z, 40, '#ffe14a', 14, 1.5, 50, 0); this.fx.shockwave(f.x, f.y + 1, PZ, '#ffe14a', 3, 30);
          for (let i = -4; i <= 4; i++) { const px = f.x + i * 2.1; this.fx.pillar(px, -0.2, PZ + 0.2, i % 2 ? '#ffe14a' : '#fff6c2', 1.0, 11, 24 + Math.abs(i) * 3); this.fx.lightning(f.x, f.y + 1.4, px, 7 + Math.random() * 2, PZ - 0.1, '#ffe14a', 0.6, 16); }
          this.fx.glyphs(f.x, f.y + 1.2, PZ, ['gQ', 'gBang', 'gSum'], '#ffffff', 16, 9, 0.8, 50);
          this.screenFlash('rgba(255,240,150,0.55)', 160);
        } break;
        case 'earningsCall': this.shake = 1.0; if (f) {
          this.fx.shockwave(f.x, f.y + 1, PZ, '#35e08a', 3, 30);
          for (let i = -5; i <= 5; i++) this.fx.candleRise(f.x + i * 1.7 + (Math.random() - 0.5), -0.4, PZ + 0.25, i % 3 === 0 ? '#ff5a5a' : '#35e08a', 2 + Math.random() * 3, 7 + Math.random() * 7);
          this.fx.glyphs(f.x, f.y + 1.3, PZ, ['gUp', 'gDollar', 'gOne'], '#aaffd0', 18, 9, 0.8, 50, 2);
          this.screenFlash('rgba(120,255,180,0.5)', 160);
        } break;
        case 'candleUp': this.fx.pillar(e.x, e.y - 0.2, PZ, '#35e08a', 1.2, 10, 26); this.fx.candleRise(e.x, e.y, PZ, '#35e08a', 3.4, 14); break;
        case 'beatReady': if (f) { this.fx.shockwave(f.x, f.y + 1, PZ, '#35e08a', 1.2, 20); this.fx.glyphs(f.x, f.y + 1.6, PZ, ['gUp'], '#35e08a', 5, 3, 0.6, 30, 4); } break;
        case 'zeroDowntime': this.shake = 1.0;
          for (let i = -8; i <= 8; i += 2) { this.fx.pillar(i, -0.2, PZ + 0.2, '#33d6e8', 1.1, 9, 22 + Math.abs(i) * 2); this.burst(i, 1, 0, 3, '#33d6e8', 8, 1.2, 40, 6); }
          this.fx.shockwave(0, 2.2, PZ, '#33d6e8', 4, 34); this.fx.glyphs(0, 2.4, PZ, ['gNode'], '#bff6ff', 14, 10, 0.7, 50);
          this.screenFlash('rgba(120,235,255,0.5)', 160); break;
        case 'build': if (f) this.burst(f.x, f.y + 0.5, f.z, 8, '#33d6e8', 4, 0.8); break;
        case 'pickup': if (f) this.burst(f.x, f.y + 1, f.z, 14, e.result === 'wrong' || e.result === 'denied' ? '#ff4d5a' : '#ffd23f', 5, 0.9); break;
        case 'candy': this.burst(e.x, e.y, e.z, 6, e.choc ? '#6b3e1f' : '#ff8ad8', 3, 0.6); break;
        case 'cash': this.burst(e.x, e.y, e.z, 8, '#3fae5a', 4, 0.7); break;
        case 'crash': this.burst(e.x, e.y + 0.6, e.z, 16, '#33d6e8', 6, 0.9); break;
        case 'tombland': this.shake = 0.5; this.burst(e.x, 0.2, e.z, 20, '#d9f2ff', 7, 1.0); break;
        case 'vpsave': if (f) this.burst(f.x, f.y + 1, f.z, 26, '#2f86e0', 8, 1.2); break;
        case 'respawn': if (f) this.burst(0, 7, 0, 20, TEAM_COLORS[f.team], 5, 1, 40, -2); break;
        case 'splat': this.burst(e.x, e.y, e.z, 5, e.kind === 'redpen' ? '#e02424' : '#ffffff', 3, 0.7); break;
        case 'upB': if (f) {
          if (f.char === 'SBH') { for (let i = 0; i < 4; i++) this.fx.candleRise(f.x - 0.9 + i * 0.6, f.y - 0.3, PZ + 0.2, '#ffe14a', 0.8 + i * 0.5, 6 + i * 2); this.fx.lightning(f.x, f.y, f.x + Math.sin(f.face) * 1.2, f.y + 3, PZ, '#ffe14a', 0.4, 12); }
          else if (f.char === 'APTR') { this.fx.candleRise(f.x, f.y - 0.3, PZ + 0.2, '#35e08a', 3.2, 12); this.fx.glyphs(f.x, f.y + 0.5, PZ, ['gUp', 'gDollar'], '#35e08a', 6, 4, 0.5, 30, 5); }
        } break;
      }
      if (this.onFx) this.onFx(e, state);
    }
  }

  updateSmear(r, f, dt) {
    const m = f.move;
    const hot = f.st === 'attack' && !!m && !m.grab && f.mf >= Math.max(0, m.s - 4) && f.mf < m.s + m.a + 3 && f.freeze <= 0;
    const sp = hot ? moveSpec(f.char, f.moveId) : null;
    const reach = sp && sp.prop ? (sp.prop === 'beam' || sp.prop === 'tape' ? 1.6 : 0.9) : 0.3;
    EXT[0] = reach; EXT[1] = 0.3; EXT[2] = 0.35; EXT[3] = 0.35;
    r.smear.update(r.rig, hot, dt, EXT);
  }

  // Side-on camera that frames every fighter, like a classic platform fighter.
  updateCamera(state, dt) {
    const CEIL_CAM = 7.0;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, n = 0;
    for (const o of state.fighters) {
      if (o.st === 'dead' || o.st === 'out') continue;
      const x = Math.max(-10, Math.min(10, o.x)), y = Math.max(-1, Math.min(7.5, o.y)); // launched fighters fly out of frame, like the real thing
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y + 1.8); n++;
    }
    if (!n) { minX = -4; maxX = 4; minY = 0; maxY = 3; }
    const aspect = this.engine.getRenderWidth() / Math.max(1, this.engine.getRenderHeight());
    const spanX = maxX - minX + 6.5, spanY = maxY - minY + 4.4;
    const tv = Math.tan(this.cam.fov / 2);
    let dist = Math.max(spanY / 2 / tv, spanX / 2 / (tv * aspect));
    dist = Math.max(7.6, Math.min(19, dist));
    let tx = (minX + maxX) / 2, ty = (minY + maxY) / 2 + 0.1;
    tx = Math.max(-12, Math.min(12, tx)); ty = Math.max(1.05, Math.min(4.6, ty));
    // punch-in on big hits
    this.punch = Math.max(0, this.punch - dt * 2.2);
    const pk = this.punch * this.punch;
    dist *= 1 - 0.28 * pk; tx += (this.punchX - tx) * 0.5 * pk; ty += (this.punchY - ty) * 0.5 * pk;
    this.camDist += (dist - this.camDist) * Math.min(1, dt * 3.2);
    this.camTarget.x += (tx - this.camTarget.x) * Math.min(1, dt * 4.5);
    this.camTarget.y += (ty - this.camTarget.y) * Math.min(1, dt * 4);
    this.camTarget.z = PZ + 0.6;
    const pitch = 0.15;
    this.camYaw = 0;
    const px = this.camTarget.x * 0.92;
    const py = Math.min(CEIL_CAM, this.camTarget.y + Math.sin(pitch) * this.camDist); // stay under the ceiling
    const pz = this.camTarget.z - Math.cos(pitch) * this.camDist;
    this.shake *= Math.pow(0.86, dt * 60);
    const sh = this.shake * 0.3;
    this.cam.position.copyFromFloats(px + (Math.random() - 0.5) * sh, py + (Math.random() - 0.5) * sh, pz);
    this.cam.setTarget(new Vector3(this.camTarget.x + (Math.random() - 0.5) * sh * 0.3, this.camTarget.y, this.camTarget.z));
    if (this.viewer) {
      // personnel file: orbit the fighter. yaw 0 looks at their front.
      const v = this.viewer, cp = Math.cos(v.pitch);
      this.cam.position.copyFromFloats(v.x + Math.sin(v.yaw) * cp * v.dist, v.y + Math.sin(v.pitch) * v.dist, PZ - Math.cos(v.yaw) * cp * v.dist);
      this.cam.setTarget(new Vector3(v.x, v.y, PZ));
    }
    if (this.debugCam) { const d = this.debugCam; this.cam.position.copyFromFloats(d[0], d[1], d[2]); this.cam.setTarget(new Vector3(d[3], d[4], d[5])); }
    if (this.pipe && this.pipe.chromaticAberrationEnabled) this.pipe.chromaticAberration.aberrationAmount = (this.viewer ? 0 : 22) * pk;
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
