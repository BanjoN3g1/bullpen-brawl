// Stage 1: the 333 Market St office floor, built to match the daytime side-view concept art.
// Glass back wall onto the bay (Ferry Building, Bay Bridge), hanging light panels, kitchenette on the
// left, glass conference table in the middle, printer, plant and server rack on the right, cubicles at
// both ends, polished beige carpet-tile floor and a dark front ledge.
import {
  MeshBuilder, StandardMaterial, Color3, Color4, Vector3, HemisphericLight, DirectionalLight,
  DynamicTexture, TransformNode, GlowLayer, Mesh,
} from './bjs.js';
import { ARENA } from '../sim/data.js';
import { toonMat } from './character.js';

const INK = new Color3(0.07, 0.08, 0.1);
function ol(mesh, w = 0.025) { mesh.renderOutline = true; mesh.outlineWidth = w; mesh.outlineColor = INK; mesh.isPickable = false; return mesh; }
function np(m) { m.isPickable = false; return m; }

const DROP = 1.7;           // the office floor sits this far below the stage
const CEIL = 11.5 + DROP;   // ceiling height (above the office floor)
const BACK = ARENA.room.maxZ + 0.7; // window wall
const SIDE = ARENA.room.maxX + 0.7;
const BGZ = 3.1;            // the office floor starts here; in front of it is the atrium the stage floats in

// Panorama: the generated bay view in the middle, with sky and water continued on both sides so the
// view never runs out when the camera turns.
function panoramaTexture(scene, url, name) {
  const W = 4096, H = 872, IW = 2048;
  const tex = new DynamicTexture(name, { width: W, height: H }, scene, true);
  const ctx = tex.getContext();
  ctx.fillStyle = '#88c0ea'; ctx.fillRect(0, 0, W, H);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const x0 = (W - IW) / 2;
    // per-row edge colours, stretched outward as soft bands
    const c = document.createElement('canvas'); c.width = 24; c.height = H;
    const cx = c.getContext('2d');
    cx.drawImage(img, 0, 0, 12, img.height, 0, 0, 12, H);
    cx.drawImage(img, img.width - 12, 0, 12, img.height, 12, 0, 12, H);
    const d = cx.getImageData(0, 0, 24, H).data;
    for (let y = 0; y < H; y++) {
      let l = [0, 0, 0], r = [0, 0, 0];
      for (let k = 0; k < 12; k++) for (let ch = 0; ch < 3; ch++) { l[ch] += d[(y * 24 + k) * 4 + ch] / 12; r[ch] += d[(y * 24 + 12 + k) * 4 + ch] / 12; }
      ctx.fillStyle = `rgb(${l[0] | 0},${l[1] | 0},${l[2] | 0})`; ctx.fillRect(0, y, x0 + 2, 1);
      ctx.fillStyle = `rgb(${r[0] | 0},${r[1] | 0},${r[2] | 0})`; ctx.fillRect(x0 + IW - 2, y, W - x0 - IW + 2, 1);
    }
    ctx.drawImage(img, x0, 0, IW, H);
    // soften the seams
    for (const sx of [x0, x0 + IW]) {
      const g = ctx.createLinearGradient(sx - 60, 0, sx + 60, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.0)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    }
    tex.update();
  };
  img.src = url;
  return tex;
}

function tileTexture(scene) {
  // beige carpet tiles with alternating grain, polished look
  const S = 512, t = new DynamicTexture('floorTex', { width: S, height: S }, scene, true);
  const c = t.getContext();
  const q = S / 2;
  const cols = ['#c2b49b', '#b5a68c', '#bcad93', '#b09f85'];
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * q, y = (i >> 1) * q;
    c.fillStyle = cols[i]; c.fillRect(x, y, q, q);
    c.strokeStyle = 'rgba(90,75,55,0.13)'; c.lineWidth = 2;
    const vert = (i === 0 || i === 3);
    for (let k = 4; k < q; k += 7) {
      c.beginPath();
      if (vert) { c.moveTo(x + k, y); c.lineTo(x + k, y + q); } else { c.moveTo(x, y + k); c.lineTo(x + q, y + k); }
      c.stroke();
    }
    c.strokeStyle = 'rgba(80,68,52,0.35)'; c.lineWidth = 3; c.strokeRect(x + 1, y + 1, q - 2, q - 2);
  }
  t.update();
  t.uScale = 11; t.vScale = 6.5;
  return t;
}

function lightShafts(scene) {
  // sun streaming through the window wall: diagonal bright bands with mullion shadows on the floor
  const t = new DynamicTexture('shafts', { width: 1024, height: 512 }, scene, true);
  const c = t.getContext();
  c.clearRect(0, 0, 1024, 512);
  for (let i = -4; i < 14; i++) {
    const x = i * 100;
    c.fillStyle = 'rgba(255,250,235,0.16)';
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 86, 0); c.lineTo(x - 140, 512); c.lineTo(x - 226, 512); c.closePath(); c.fill();
  }
  t.hasAlpha = true; t.update();
  return t;
}

function ceilingTexture(scene) {
  const S = 256, t = new DynamicTexture('ceilTex', { width: S, height: S }, scene, true);
  const c = t.getContext();
  c.fillStyle = '#e4e6e8'; c.fillRect(0, 0, S, S);
  c.fillStyle = '#d8dbde'; for (let i = 0; i < 400; i++) c.fillRect(Math.random() * S, Math.random() * S, 2, 2);
  c.strokeStyle = '#9ea4aa'; c.lineWidth = 6; c.strokeRect(0, 0, S, S);
  t.update(); t.uScale = 12; t.vScale = 8;
  return t;
}

function ventTexture(scene) {
  const t = new DynamicTexture('ventTex', { width: 128, height: 64 }, scene, true);
  const c = t.getContext();
  c.fillStyle = '#5d646b'; c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#2a2f35'; for (let x = 6; x < 128; x += 8) c.fillRect(x, 6, 4, 52);
  c.strokeStyle = '#3a3f45'; c.lineWidth = 4; c.strokeRect(0, 0, 128, 64);
  t.update(); return t;
}

function screenTexture(scene, hue) {
  const t = new DynamicTexture('scr' + hue, { width: 128, height: 80 }, scene, true);
  const c = t.getContext();
  c.fillStyle = '#0f1a26'; c.fillRect(0, 0, 128, 80);
  c.fillStyle = hue; for (let y = 8; y < 76; y += 9) c.fillRect(6, y, 30 + Math.random() * 80, 4);
  t.update(); return t;
}

// The stage: a slab of office floor floating in the atrium, with lit edges so the ledges read clearly.
function buildStage(scene, W, floorMat, M) {
  const ST = ARENA.floor, w = ST.maxX - ST.minX, D = 2.4;
  const top = MeshBuilder.CreateBox('stageTop', { width: w, height: 0.36, depth: D }, scene);
  top.position.copyFromFloats(0, -0.18, 0);
  const tm = new StandardMaterial('stageMat', scene);
  const tex = new DynamicTexture('stageTex', { width: 1024, height: 256 }, scene, true);
  { const c = tex.getContext(); c.fillStyle = '#2b3442'; c.fillRect(0, 0, 1024, 256);
    for (let x = 0; x < 1024; x += 64) for (let y = 0; y < 256; y += 64) { c.fillStyle = (x / 64 + y / 64) % 2 ? '#283140' : '#303a4a'; c.fillRect(x + 1, y + 1, 62, 62); }
    c.strokeStyle = '#ffd23f'; c.lineWidth = 8; c.strokeRect(12, 12, 1000, 232);
    c.fillStyle = 'rgba(255,210,63,0.5)'; c.font = 'bold 84px Arial'; c.textAlign = 'center'; c.fillText('TMT · 333', 512, 158); tex.update(); }
  tm.diffuseTexture = tex; tm.emissiveColor = new Color3(0.05, 0.055, 0.07); tm.specularColor = new Color3(0.12, 0.12, 0.14); tm.specularPower = 40;
  top.material = tm; ol(top, 0.03);
  W.shadowReceivers.push(top);
  // lit lip around the edge
  const lipM = toonMat(scene, '#c9a13a', { glow: 0.45 });
  const lip = MeshBuilder.CreateBox('stageLip', { width: w + 0.06, height: 0.05, depth: D + 0.06 }, scene);
  lip.position.y = -0.40; lip.material = lipM; np(lip);
  // tapering steel underside
  const steel = toonMat(scene, '#3a424c', { glow: 0.1 }), dark = toonMat(scene, '#232931', { glow: 0.06 });
  const tiers = [[w - 0.5, 0.55, D - 0.3, -0.72, steel], [w - 3.2, 0.7, D - 1.0, -1.34, dark], [w - 7.5, 0.9, D - 1.8, -2.14, steel], [w - 12.5, 1.1, D - 2.2, -3.14, dark]];
  for (const [tw, th, td, y, mat] of tiers) {
    const t = MeshBuilder.CreateBox('stageTier', { width: tw, height: th, depth: td }, scene);
    t.position.y = y; t.material = mat; ol(t, 0.025);
  }
  const glowM = toonMat(scene, '#33d6e8', { glow: 1.3 });
  for (const sx of [-1, 1]) {
    const strip = MeshBuilder.CreateBox('stageStrip', { width: 2.4, height: 0.06, depth: 0.05 }, scene);
    strip.position.copyFromFloats(sx * (w / 2 - 2.2), -0.86, -(D - 0.3) / 2 - 0.02); strip.material = glowM; np(strip);
  }
  const core = MeshBuilder.CreateCylinder('stageCore', { height: 0.5, diameterTop: 1.6, diameterBottom: 0.5, tessellation: 12 }, scene);
  core.position.y = -3.95; core.material = glowM; np(core);
  // suspension cables up to the ceiling
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cable = MeshBuilder.CreateCylinder('stageCable', { height: 14, diameter: 0.05, tessellation: 5 }, scene);
    cable.position.copyFromFloats(sx * (w / 2 - 0.25), 7 - 0.2, sz * (D / 2 - 0.2)); cable.material = M.black; np(cable);
  }
  // sit the slab back from the camera so a fighter hanging on a ledge is never hidden by its front edge
  for (const m of scene.meshes) if (m.name.startsWith('stage')) m.position.z += 0.4;
}

export function buildWorld(scene) {
  const W = { day: true, occluders: [], glassPanes: [] };
  scene.clearColor = new Color4(0.55, 0.78, 0.95, 1);
  scene.ambientColor = new Color3(0.3, 0.3, 0.3);
  const F = ARENA.room, ST = ARENA.floor;
  const fw = F.maxX - F.minX, fd = F.maxZ - BGZ, fz = (F.maxZ + BGZ) / 2;

  const hemi = new HemisphericLight('hemi', new Vector3(0.1, 1, 0.25), scene);
  hemi.intensity = 0.95; hemi.groundColor = new Color3(0.42, 0.4, 0.38);
  const sun = new DirectionalLight('sun', new Vector3(0.45, -0.8, -0.6), scene);
  sun.intensity = 0.75; sun.diffuse = new Color3(1, 0.97, 0.9);
  // key light from the camera side: the windows are behind the fight, so without it everyone is backlit
  const key = new DirectionalLight('key', new Vector3(-0.3, -0.45, 0.85), scene);
  key.intensity = 0.8; key.diffuse = new Color3(1, 0.96, 0.9); key.specular = new Color3(0.2, 0.2, 0.2);
  W.hemi = hemi; W.sun = sun; W.key = key;
  const glow = new GlowLayer('glow', scene, { mainTextureFixedSize: 256, blurKernelSize: 24 });
  glow.intensity = 0.45; W.glow = glow;

  const M = {
    mull: toonMat(scene, '#3b4148', { glow: 0.12 }),
    frame: toonMat(scene, '#555c64', { glow: 0.15 }),
    column: toonMat(scene, '#7f868d', { glow: 0.06 }),
    ceilBand: toonMat(scene, '#c9cdd1', { glow: 0.25 }),
    black: toonMat(scene, '#1c1f24', { glow: 0.05 }),
    mesh: toonMat(scene, '#2b2f35', { glow: 0.06 }),
    chrome: toonMat(scene, '#c4cad0', { spec: 0.8, glow: 0.25 }),
    white: toonMat(scene, '#f1f2f3', { glow: 0.3 }),
    offwhite: toonMat(scene, '#dfe2e4', { glow: 0.25 }),
    wood: toonMat(scene, '#8a6440', { glow: 0.18 }),
    counter: toonMat(scene, '#eeeae2', { glow: 0.3 }),
    partition: toonMat(scene, '#b9c0c6', { glow: 0.22 }),
    leaf: toonMat(scene, '#4f9a48', { glow: 0.16 }),
    leafDark: toonMat(scene, '#2f7436', { glow: 0.12 }),
    terracotta: toonMat(scene, '#c07a4e', { glow: 0.2 }),
    ledge: toonMat(scene, '#2d3238', { glow: 0.08 }),
    rack: toonMat(scene, '#24282e', { glow: 0.05 }),
  };

  // ---- the view: panorama on a big curved screen outside the windows ----
  const R = 90, IMG_ARC = Math.PI * 0.5, ARC = IMG_ARC * 2; // generated view spans the middle half of the texture
  const height = (R * IMG_ARC) / (2048 / 872);
  const pano = MeshBuilder.CreateCylinder('pano', { height, diameter: R * 2, tessellation: 64, arc: ARC / (Math.PI * 2), enclose: false, sideOrientation: Mesh.BACKSIDE }, scene);
  // horizon in the image sits about 68% down; put it a little below eye level for a high-floor view
  pano.position.y = -4 + height * (0.68 - 0.5);
  pano.rotation.y = -ARC / 2 - Math.PI / 2; // centre of the arc faces +z
  const panoMat = new StandardMaterial('panoMat', scene);
  W.viewDay = panoramaTexture(scene, 'art/view-day.jpg', 'viewDay');
  W.viewNight = panoramaTexture(scene, 'art/view-night.jpg', 'viewNight');
  panoMat.emissiveTexture = W.viewDay; panoMat.disableLighting = true; panoMat.backFaceCulling = false;
  W.viewDay.level = 0.86; W.viewNight.level = 0.9;
  pano.material = panoMat; np(pano); pano.infiniteDistance = false;
  W.panoMat = panoMat;
  // water below the screen and sky cap so nothing shows the clear colour
  const water = MeshBuilder.CreateDisc('water', { radius: R * 1.2, tessellation: 32 }, scene);
  water.rotation.x = Math.PI / 2; water.position.y = pano.position.y - height / 2 + 0.5;
  const wMat = new StandardMaterial('waterMat', scene); wMat.disableLighting = true; wMat.emissiveColor = Color3.FromHexString('#4f8fbf');
  water.material = wMat; np(water); W.waterMat = wMat;

  // ---- office floor (behind and below the stage) ----
  const slab = MeshBuilder.CreateBox('slab', { width: fw + 1.4, height: 0.5, depth: fd + 0.7 }, scene);
  slab.position.copyFromFloats(0, -0.25, fz + 0.35);
  const floorMat = new StandardMaterial('floorMat', scene);
  floorMat.diffuseTexture = tileTexture(scene);
  floorMat.specularColor = new Color3(0.32, 0.3, 0.27); floorMat.specularPower = 28;
  floorMat.emissiveColor = new Color3(0.12, 0.11, 0.1);
  slab.material = floorMat; np(slab);
  W.shadowReceivers = [slab];
  const shafts = MeshBuilder.CreateGround('shafts', { width: fw, height: fd }, scene);
  shafts.position.copyFromFloats(0, 0.012, fz);
  const shMat = new StandardMaterial('shMat', scene);
  shMat.diffuseTexture = lightShafts(scene); shMat.useAlphaFromDiffuseTexture = true; shMat.disableLighting = true;
  shMat.emissiveColor = new Color3(1, 1, 1); shMat.opacityTexture = shMat.diffuseTexture;
  shafts.material = shMat; np(shafts); W.shaftMat = shMat;
  // atrium edge: a glass balustrade, then the floors below dropping away
  const rail = MeshBuilder.CreateBox('rail', { width: fw + 1.4, height: 0.07, depth: 0.09 }, scene);
  rail.position.copyFromFloats(0, 1.05, BGZ + 0.05); rail.material = toonMat(scene, '#c9cfd4', { glow: 0.3, spec: 0.6 }); np(rail);
  const railGlass = MeshBuilder.CreatePlane('railGlass', { width: fw + 1.4, height: 1.0, sideOrientation: 2 }, scene);
  railGlass.position.copyFromFloats(0, 0.52, BGZ + 0.05); railGlass.material = toonMat(scene, '#d6efff', { alpha: 0.12, glow: 0.5 }); np(railGlass);
  const fascia = MeshBuilder.CreatePlane('fascia', { width: fw + 1.4, height: 30 }, scene);
  const fasTex = new DynamicTexture('fasTex', { width: 512, height: 512 }, scene, true);
  { const c = fasTex.getContext(); const gr = c.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#3a424c'); gr.addColorStop(1, '#0d1118'); c.fillStyle = gr; c.fillRect(0, 0, 512, 512);
    for (let fl = 0; fl < 8; fl++) { const y = 8 + fl * 62; c.fillStyle = '#59636e'; c.fillRect(0, y, 512, 7); c.fillStyle = `rgba(255,236,190,${0.5 - fl * 0.055})`; c.fillRect(0, y + 9, 512, 3);
      c.fillStyle = `rgba(150,200,235,${0.16 - fl * 0.017})`; for (let x = 0; x < 512; x += 32) c.fillRect(x + 2, y + 16, 28, 40); }
    fasTex.update(); }
  const fasMat = new StandardMaterial('fasMat', scene); fasMat.emissiveTexture = fasTex; fasMat.disableLighting = true; fascia.material = fasMat;
  fascia.position.copyFromFloats(0, -15.5, BGZ - 0.01); np(fascia);
  const pit = MeshBuilder.CreateGround('pit', { width: fw + 40, height: 40 }, scene);
  pit.position.copyFromFloats(0, -26, 0); pit.material = toonMat(scene, '#0b0f15', { glow: 0 }); np(pit);

  // ---- window walls (back and both sides) ----
  const addWall = (axis, fixed, from, to, step) => {
    const len = to - from;
    // sill, transom near the top, header
    for (const [y, h] of [[0.06, 0.12], [CEIL - 0.95, 0.1], [CEIL - 0.25, 0.5]]) {
      const b = MeshBuilder.CreateBox('wallBar', axis === 'x' ? { width: len, height: h, depth: 0.16 } : { width: 0.16, height: h, depth: len }, scene);
      if (axis === 'x') b.position.copyFromFloats((from + to) / 2, y, fixed); else b.position.copyFromFloats(fixed, y, (from + to) / 2);
      b.material = M.mull; np(b);
      if (axis !== 'x') W.occluders.push(b);
    }
    for (let a = from; a <= to + 0.01; a += step) {
      const m = MeshBuilder.CreateBox('mull', { width: 0.12, height: CEIL, depth: 0.12 }, scene);
      if (axis === 'x') m.position.copyFromFloats(a, CEIL / 2, fixed); else m.position.copyFromFloats(fixed, CEIL / 2, a);
      m.material = M.mull; np(m); W.occluders.push(m);
    }
    for (let a = from + step / 2; a < to; a += step) {
      const p = MeshBuilder.CreatePlane('pane', { width: step - 0.12, height: CEIL - 0.2, sideOrientation: 2 }, scene);
      if (axis === 'x') p.position.copyFromFloats(a, CEIL / 2, fixed); else { p.rotation.y = Math.PI / 2; p.position.copyFromFloats(fixed, CEIL / 2, a); }
      p.material = W.glassMat || (W.glassMat = toonMat(scene, '#d6efff', { alpha: 0.07, glow: 0.5 }));
      np(p); W.glassPanes.push(p); W.occluders.push(p);
    }
  };
  addWall('x', BACK, -SIDE, SIDE, (2 * SIDE) / 9);
  addWall('z', SIDE, F.minZ - 0.5, BACK, (BACK - F.minZ + 0.5) / 5);
  addWall('z', -SIDE, F.minZ - 0.5, BACK, (BACK - F.minZ + 0.5) / 5);

  // columns
  for (const x of [-8.3, 8.3]) {
    const col = MeshBuilder.CreateBox('column', { width: 0.95, height: CEIL, depth: 0.95 }, scene);
    col.position.copyFromFloats(x, CEIL / 2, BACK - 0.6); col.material = M.column; ol(col, 0.02);
  }

  // ---- ceiling: tiles, a dropped bulkhead along the front, vents ----
  const ceil = MeshBuilder.CreatePlane('ceiling', { width: 2 * SIDE + 1, height: BACK - F.minZ + 3 }, scene);
  ceil.rotation.x = -Math.PI / 2; ceil.position.copyFromFloats(0, CEIL, (BACK + F.minZ - 3) / 2);
  const ceilMat = new StandardMaterial('ceilMat', scene);
  ceilMat.diffuseTexture = ceilingTexture(scene); ceilMat.emissiveColor = new Color3(0.35, 0.36, 0.37); ceilMat.backFaceCulling = false;
  ceil.material = ceilMat; np(ceil);
  const bulk = MeshBuilder.CreateBox('bulkhead', { width: 2 * SIDE + 1, height: 0.7, depth: 1.6 }, scene);
  bulk.position.copyFromFloats(0, CEIL - 0.35, F.minZ - 1.4); bulk.setEnabled(false); bulk.material = M.ceilBand; np(bulk);
  const vMat = new StandardMaterial('ventMat', scene); vMat.diffuseTexture = ventTexture(scene); vMat.emissiveColor = new Color3(0.3, 0.3, 0.3);
  for (const x of [-4.2, 4.2]) {
    const v = MeshBuilder.CreatePlane('vent', { width: 2.6, height: 1.1 }, scene);
    v.rotation.x = Math.PI / 2; v.position.copyFromFloats(x, CEIL - 0.01, BACK - 1.6); v.material = vMat; np(v);
  }

  // ---- hanging light panels (the two high platforms) plus decor panels at the ends ----
  const panelGlow = toonMat(scene, '#fffbe8', { glow: 1.1 });
  W.panelGlow = panelGlow;
  const stageStart = scene.meshes.length; // everything made before this line belongs to the office and gets lowered
  const hangPanel = (x, y, z, w, d, platform) => {
    const frame = MeshBuilder.CreateBox('lightPanel', { width: w, height: 0.14, depth: d }, scene);
    frame.position.copyFromFloats(x, y - 0.07, z); frame.material = M.frame; ol(frame, platform ? 0.03 : 0.02);
    const lens = MeshBuilder.CreatePlane('lightGlow', { width: w - 0.2, height: d - 0.2 }, scene);
    lens.rotation.x = -Math.PI / 2; lens.position.copyFromFloats(x, y - 0.145, z); lens.material = panelGlow; np(lens);
    if (platform) {
      const top = MeshBuilder.CreatePlane('lightTop', { width: w - 0.1, height: d - 0.1 }, scene);
      top.rotation.x = Math.PI / 2; top.position.copyFromFloats(x, y + 0.002, z); top.material = toonMat(scene, '#8d949b', { glow: 0.3 }); np(top);
      (W.shadowReceivers = W.shadowReceivers || []).push(top);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cable = MeshBuilder.CreateCylinder('cable', { height: CEIL - y, diameter: 0.035, tessellation: 5 }, scene);
      cable.position.copyFromFloats(x + sx * (w / 2 - 0.25), y + (CEIL - y) / 2, z + sz * (d / 2 - 0.15)); cable.material = M.black; np(cable);
    }
  };
  for (const p of ARENA.platforms) if (p.id.startsWith('light')) hangPanel(p.x, p.y, p.z, p.w, p.d, true);
  buildStage(scene, W, floorMat, M);
  const stageEnd = scene.meshes.length;

  // ---- furniture builders ----
  const box = (name, w, h, d, x, y, z, mat, outline = 0.02, parent) => {
    const b = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    b.position.copyFromFloats(x, y, z); b.material = mat; if (parent) b.parent = parent;
    if (outline) ol(b, outline); else np(b);
    return b;
  };
  const cyl = (name, dt, db, h, x, y, z, mat, tess = 12, outline = 0.02) => {
    const c = MeshBuilder.CreateCylinder(name, { height: h, diameterTop: dt, diameterBottom: db, tessellation: tess }, scene);
    c.position.copyFromFloats(x, y, z); c.material = mat; if (outline) ol(c, outline); else np(c);
    return c;
  };
  // black mesh office chair, facing direction yaw (0 = facing -z)
  const chairProtos = (() => {
    const groups = new Map();
    const add = (m) => { if (!groups.has(m.material)) groups.set(m.material, []); groups.get(m.material).push(m); return m; };
    add(box('seat', 0.56, 0.09, 0.52, 0, 0.5, 0, M.mesh, 0));
    add(box('back', 0.52, 0.62, 0.07, 0, 0.9, 0.27, M.mesh, 0));
    add(box('backFrame', 0.56, 0.05, 0.09, 0, 1.22, 0.28, M.chrome, 0));
    for (const sx of [-1, 1]) {
      add(box('arm', 0.05, 0.04, 0.34, sx * 0.3, 0.72, 0.03, M.black, 0));
      add(box('armPost', 0.04, 0.2, 0.04, sx * 0.3, 0.61, 0.12, M.chrome, 0));
    }
    add(cyl('lift', 0.06, 0.06, 0.36, 0, 0.29, 0, M.chrome, 8, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const leg = box('starLeg', 0.05, 0.04, 0.34, Math.sin(a) * 0.16, 0.08, Math.cos(a) * 0.16, M.chrome, 0); leg.rotation.y = a; add(leg);
      add(cyl('caster', 0.06, 0.06, 0.05, Math.sin(a) * 0.32, 0.03, Math.cos(a) * 0.32, M.black, 6, 0));
    }
    const out = [];
    for (const [mat, list] of groups) {
      const merged = Mesh.MergeMeshes(list, true, true);
      merged.material = mat; merged.name = 'chairPart'; merged.setEnabled(false); out.push(merged);
    }
    return out;
  })();
  const chair = (x, z, yaw) => {
    const root = new TransformNode('chair', scene);
    for (const p of chairProtos) {
      const c = p.clone('chairPart'); c.setEnabled(true); c.parent = root; ol(c, p.material === M.mesh ? 0.02 : 0.012);
    }
    root.position.copyFromFloats(x, 0, z); root.rotation.y = yaw;
    return root;
  };
  const plant = (x, z, s = 1, potMat = M.white) => {
    cyl('pot', 0.55 * s, 0.4 * s, 0.55 * s, x, 0.275 * s, z, potMat);
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const l = MeshBuilder.CreateSphere('leaf', { diameter: 0.55 * s, segments: 5 }, scene);
      l.scaling.copyFromFloats(1, 0.45, 1.6);
      l.position.copyFromFloats(x + Math.cos(a) * 0.25 * s, (0.75 + (i % 3) * 0.28) * s, z + Math.sin(a) * 0.25 * s);
      l.rotation.y = a; l.rotation.x = 0.5;
      l.material = i % 2 ? M.leaf : M.leafDark; ol(l, 0.015); W.occluders.push(l);
    }
  };
  const tree = (x, z) => {
    cyl('pot', 0.62, 0.46, 0.6, x, 0.3, z, M.terracotta);
    cyl('trunk', 0.06, 0.08, 1.4, x, 1.2, z, M.wood, 6, 0);
    for (let i = 0; i < 9; i++) {
      const l = MeshBuilder.CreateSphere('leaf', { diameter: 0.6, segments: 5 }, scene);
      l.position.copyFromFloats(x + Math.cos(i * 2.1) * 0.35, 1.5 + (i % 4) * 0.28, z + Math.sin(i * 2.1) * 0.3);
      l.material = i % 2 ? M.leaf : M.leafDark; ol(l, 0.015); W.occluders.push(l);
    }
  };
  const cubicle = (x, z, flip) => {
    // low partitions, a desk, a monitor and a pedestal drawer, facing the room
    box('partition', 0.08, 1.35, 2.2, x - flip * 1.0, 0.675, z, M.partition);
    box('partition', 2.0, 1.35, 0.08, x, 0.675, z + 1.1, M.partition);
    box('desk', 1.8, 0.06, 0.8, x, 0.74, z + 0.6, M.white);
    box('ped', 0.45, 0.68, 0.6, x + flip * 0.55, 0.34, z + 0.55, M.offwhite);
    const mon = box('monitor', 0.62, 0.38, 0.04, x - flip * 0.2, 1.08, z + 0.85, M.black);
    const s = MeshBuilder.CreatePlane('screen', { width: 0.56, height: 0.32 }, scene);
    s.position.copyFromFloats(x - flip * 0.2, 1.08, z + 0.825); s.rotation.y = Math.PI;
    const sm = new StandardMaterial('scrM', scene); sm.emissiveTexture = screenTexture(scene, '#46c37b'); sm.disableLighting = true; s.material = sm; np(s);
    box('binder', 0.08, 0.28, 0.22, x + flip * 0.7, 0.91, z + 0.85, toonMat(scene, '#2f6fbf'), 0.01);
    box('binder', 0.08, 0.28, 0.22, x + flip * 0.6, 0.91, z + 0.85, toonMat(scene, '#d9a83a'), 0.01);
    chair(x, z - 0.1, flip > 0 ? 0.4 : -0.4);
  };

  // ---- glass conference table (platform) with black mesh chairs ----
  const glassTop = toonMat(scene, '#bfe8f2', { alpha: 0.55, glow: 0.45, spec: 0.9 });
  for (const p of ARENA.decor) {
    if (p.id === 'table') {
      box('tableTop', p.w, 0.06, p.d, p.x, p.y - 0.03, p.z, glassTop, 0.03);
      for (const sx of [-1, 1]) {
        box('tableLeg', 0.08, p.y - 0.06, p.d * 0.75, p.x + sx * (p.w / 2 - 0.7), (p.y - 0.06) / 2, p.z, M.chrome, 0.015);
        box('tableFoot', 0.3, 0.04, p.d * 0.8, p.x + sx * (p.w / 2 - 0.7), 0.02, p.z, M.chrome, 0);
      }
      for (let i = 0; i < 4; i++) {
        const cx = p.x - p.w / 2 + 0.75 + i * ((p.w - 1.5) / 3);
        chair(cx, p.z + p.d / 2 + 0.45, Math.PI + (i % 2 ? 0.15 : -0.1));
        chair(cx + 0.2, p.z - p.d / 2 - 0.5, (i % 2 ? 0.2 : -0.25));
      }
      chair(p.x - p.w / 2 - 0.6, p.z, Math.PI / 2 + 0.2);
      chair(p.x + p.w / 2 + 0.6, p.z, -Math.PI / 2 - 0.3);
      // pitchbooks and a laptop on the glass
      box('pb', 0.32, 0.04, 0.42, p.x - 1.6, p.y + 0.02, p.z - 0.4, toonMat(scene, '#123a7a'), 0.01);
      box('pb', 0.32, 0.04, 0.42, p.x + 1.2, p.y + 0.02, p.z + 0.3, toonMat(scene, '#123a7a'), 0.01);
      box('laptop', 0.38, 0.02, 0.27, p.x + 0.2, p.y + 0.01, p.z - 0.45, M.chrome, 0.01);
    } else if (p.id === 'island') {
      // kitchenette: back counter with espresso machine against the column side, island (platform) with sink and stools
      box('islandBody', p.w, p.y - 0.06, p.d, p.x, (p.y - 0.06) / 2, p.z, M.wood);
      box('islandTop', p.w + 0.12, 0.06, p.d + 0.12, p.x, p.y - 0.03, p.z, M.counter);
      cyl('faucet', 0.04, 0.04, 0.32, p.x + 0.5, p.y + 0.16, p.z + 0.3, M.chrome, 6, 0.01);
      box('faucetArm', 0.04, 0.04, 0.2, p.x + 0.5, p.y + 0.3, p.z + 0.2, M.chrome, 0.01);
      box('sink', 0.5, 0.01, 0.34, p.x + 0.5, p.y + 0.005, p.z, toonMat(scene, '#9aa3ab'), 0);
      cyl('mug', 0.1, 0.09, 0.12, p.x - 0.9, p.y + 0.06, p.z - 0.2, M.white, 8, 0.01);
      for (const sx of [-0.7, 0.2]) {
        const st = new TransformNode('stool', scene);
        cyl('stoolSeat', 0.38, 0.38, 0.06, p.x + sx, 0.78, p.z - p.d / 2 - 0.45, M.black, 12, 0.015);
        for (const [lx, lz] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) {
          cyl('stoolLeg', 0.03, 0.03, 0.78, p.x + sx + lx, 0.39, p.z - p.d / 2 - 0.45 + lz, M.black, 5, 0);
        }
      }
      // back counter
      const bx = p.x - 0.9, bz = BACK - 1.6;
      box('counterBody', 2.6, 0.88, 0.7, bx, 0.44, bz, M.wood);
      box('counterTop', 2.7, 0.06, 0.78, bx, 0.91, bz, M.counter);
      for (let i = 0; i < 3; i++) box('door', 0.78, 0.7, 0.01, bx - 0.85 + i * 0.85, 0.45, bz - 0.36, toonMat(scene, '#7a5636'), 0);
      // espresso machine with cups on top
      box('espresso', 0.7, 0.5, 0.45, bx - 0.6, 1.19, bz + 0.05, M.chrome, 0.02);
      box('espressoFront', 0.6, 0.2, 0.02, bx - 0.6, 1.2, bz - 0.18, M.black, 0);
      for (let i = 0; i < 4; i++) cyl('cup', 0.1, 0.08, 0.09, bx - 0.85 + i * 0.16, 1.49, bz + 0.05, M.white, 8, 0.01);
      for (let i = 0; i < 3; i++) cyl('mug', 0.12, 0.1, 0.13, bx + 0.1 + i * 0.18, 1.0, bz - 0.15, M.white, 8, 0.01);
      plant(bx + 0.9, bz + 0.05, 0.6, M.white);
      // pendant lamps over the kitchen
      for (const lx of [-8.6, -7.0]) {
        cyl('pendantCord', 0.02, 0.02, CEIL - 4.3, lx, 4.3 + (CEIL - 4.3) / 2, p.z + 0.3, M.black, 4, 0);
        cyl('pendant', 0.08, 0.5, 0.36, lx, 4.15, p.z + 0.3, M.frame, 14, 0.02);
        const bulb = MeshBuilder.CreateDisc('pendantGlow', { radius: 0.22, tessellation: 14 }, scene);
        bulb.rotation.x = -Math.PI / 2; bulb.position.copyFromFloats(lx, 3.96, p.z + 0.3); bulb.material = panelGlow; np(bulb);
      }
      cyl('trash', 0.36, 0.34, 0.62, p.x - 1.9, 0.31, p.z - 0.6, M.chrome, 12, 0.02);
    } else if (p.id === 'copy') {
      // copy station counter (platform) with the printer behind it, plant and server rack
      box('copyBody', p.w, p.y - 0.05, p.d, p.x, (p.y - 0.05) / 2, p.z, M.offwhite);
      box('copyTop', p.w + 0.08, 0.05, p.d + 0.08, p.x, p.y - 0.025, p.z, toonMat(scene, '#8c949b', { glow: 0.2 }));
      for (let i = 0; i < 3; i++) box('drawer', 0.8, 0.26, 0.01, p.x - 0.9 + i * 0.9, 0.62, p.z - p.d / 2 - 0.005, M.white, 0);
      box('paperStack', 0.3, 0.12, 0.4, p.x - 0.8, p.y + 0.06, p.z, M.white, 0.01);
      const prX = p.x - 0.9, prZ = BACK - 1.6;
      const printer = box('printer', 1.0, 0.95, 0.75, prX, 0.475, prZ, M.white, 0.02);
      box('printerTop', 1.0, 0.25, 0.75, prX, 1.08, prZ, M.offwhite, 0.02);
      box('printerScan', 0.9, 0.06, 0.65, prX, 1.24, prZ, toonMat(scene, '#3a3f45'), 0.01);
      for (let i = 0; i < 3; i++) box('tray', 0.9, 0.02, 0.01, prX, 0.25 + i * 0.22, prZ - 0.38, M.partition, 0);
      W.printer = printer;
      tree(prX + 1.35, BACK - 1.3);
      // server rack with blinking lights
      const rx = prX + 2.5, rz = BACK - 1.5;
      box('rack', 0.95, 2.3, 0.85, rx, 1.15, rz, M.rack, 0.025);
      W.rackLeds = [];
      for (let i = 0; i < 9; i++) {
        box('rackUnit', 0.8, 0.16, 0.01, rx, 0.4 + i * 0.21, rz - 0.43, toonMat(scene, '#3b4047'), 0);
        const led = MeshBuilder.CreatePlane('led', { width: 0.05, height: 0.04 }, scene);
        led.position.copyFromFloats(rx - 0.3 + (i % 3) * 0.08, 0.4 + i * 0.21, rz - 0.44); led.rotation.y = Math.PI;
        led.material = toonMat(scene, i % 3 ? '#4dff7a' : '#ffb02e', { glow: 1.4 }); np(led); W.rackLeds.push(led);
      }
    }
  }
  // left plant beside the kitchen, by the window
  plant(-5.3, BACK - 1.4, 1.1, M.white);
  // cubicles at both ends
  cubicle(-10.0, 3.4, -1);
  cubicle(10.0, 3.4, 1);
  // logo plaque on the left column: generic, no real bank
  const sign = MeshBuilder.CreatePlane('sign', { width: 0.8, height: 0.32 }, scene);
  const st = new DynamicTexture('signTex', { width: 256, height: 100 }, scene, true);
  { const c = st.getContext(); c.fillStyle = '#1c2633'; c.fillRect(0, 0, 256, 100); c.fillStyle = '#ffd23f'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.fillText('TMT · 333', 128, 64); st.update(); }
  const sm = new StandardMaterial('signM', scene); sm.emissiveTexture = st; sm.disableLighting = true; sign.material = sm;
  sign.position.copyFromFloats(-8.3, 2.4, BACK - 1.08); np(sign);

  // lower the whole office so the stage reads as a platform floating in front of it
  { const keep = new Set(scene.meshes.slice(stageStart, stageEnd)); keep.add(pano); keep.add(water); keep.add(fascia); keep.add(pit);
    for (const m of scene.meshes) if (!keep.has(m) && !m.parent) m.position.y -= DROP;
    for (const n of scene.transformNodes) if (!n.parent) n.position.y -= DROP; }

  // ---- day / night ----
  W.setDay = (day) => {
    W.day = day;
    panoMat.emissiveTexture = day ? W.viewDay : W.viewNight;
    wMat.emissiveColor = Color3.FromHexString(day ? '#4f8fbf' : '#0c1a33');
    hemi.intensity = day ? 0.95 : 0.55;
    hemi.diffuse = day ? new Color3(1, 1, 1) : new Color3(0.75, 0.78, 1);
    sun.intensity = day ? 0.75 : 0.15;
    key.intensity = day ? 0.8 : 0.55;
    shafts.setEnabled(day);
    floorMat.emissiveColor = day ? new Color3(0.12, 0.11, 0.1) : new Color3(0.1, 0.1, 0.13);
    ceilMat.emissiveColor = day ? new Color3(0.35, 0.36, 0.37) : new Color3(0.18, 0.18, 0.22);
    glow.intensity = day ? 0.45 : 0.9;
    scene.clearColor = day ? new Color4(0.55, 0.78, 0.95, 1) : new Color4(0.03, 0.04, 0.09, 1);
  };
  W.update = (t) => {
    if (W.rackLeds) W.rackLeds.forEach((l, i) => { l.visibility = Math.sin(t * (3 + i) + i) > -0.2 ? 1 : 0.2; });
  };
  W.shatter = (x, z) => {
    let best = null, bd = 4;
    for (const p of W.glassPanes) {
      if (!p.isEnabled()) continue;
      const d = Math.hypot(p.position.x - x, p.position.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { best.setEnabled(false); return best.position.clone(); }
    return null;
  };
  return W;
}
