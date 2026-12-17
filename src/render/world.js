// The 333 Market St office floor, the bay, the skyline and the Ferry Building.
import {
  MeshBuilder, StandardMaterial, Color3, Color4, Vector3, HemisphericLight, DirectionalLight,
  DynamicTexture, TransformNode, GlowLayer, PointLight,
} from './bjs.js';
import { ARENA } from '../sim/data.js';
import { toonMat } from './character.js';

function ol(mesh, w = 0.03) { mesh.renderOutline = true; mesh.outlineWidth = w; mesh.outlineColor = new Color3(0.07, 0.08, 0.1); mesh.isPickable = false; return mesh; }

function gradientTex(scene, name, stops, size = 256) {
  const t = new DynamicTexture(name, { width: 4, height: size }, scene, false);
  const ctx = t.getContext();
  const g = ctx.createLinearGradient(0, 0, 0, size);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 4, size);
  t.update();
  return t;
}

export function buildWorld(scene) {
  const W = { day: true, nodes: {}, occluders: [] };
  scene.clearColor = new Color4(0.55, 0.78, 0.95, 1);
  scene.ambientColor = new Color3(0.3, 0.3, 0.3);

  const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, -0.3), scene);
  hemi.intensity = 0.85; hemi.groundColor = new Color3(0.35, 0.33, 0.38);
  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, 0.5), scene);
  sun.intensity = 0.9;
  W.hemi = hemi; W.sun = sun;

  const glow = new GlowLayer('glow', scene, { mainTextureFixedSize: 256, blurKernelSize: 24 });
  glow.intensity = 0.55;
  W.glow = glow;

  // ---- sky dome ----
  const sky = MeshBuilder.CreateSphere('sky', { diameter: 600, segments: 12, sideOrientation: 1 }, scene);
  const skyMat = new StandardMaterial('skyMat', scene);
  skyMat.disableLighting = true; skyMat.backFaceCulling = false;
  W.skyDay = gradientTex(scene, 'skyDay', [[0, '#3f8fdc'], [0.45, '#8cc7f0'], [0.55, '#d8ecf7'], [1, '#d8ecf7']]);
  W.skyNight = gradientTex(scene, 'skyNight', [[0, '#05070f'], [0.45, '#141a35'], [0.55, '#2b2448'], [1, '#2b2448']]);
  skyMat.emissiveTexture = W.skyDay;
  sky.material = skyMat; sky.isPickable = false; sky.infiniteDistance = true;
  W.skyMat = skyMat;

  // ---- bay water far below ----
  const water = MeshBuilder.CreateGround('water', { width: 900, height: 900 }, scene);
  water.position.y = -60;
  const wMat = new StandardMaterial('water', scene);
  wMat.diffuseColor = Color3.FromHexString('#2f6f9a'); wMat.emissiveColor = Color3.FromHexString('#1d4d70'); wMat.specularColor = new Color3(0.5, 0.5, 0.5);
  water.material = wMat; W.waterMat = wMat;

  // ---- city: streets and buildings below and around ----
  const city = new TransformNode('city', scene);
  const bMats = ['#c9d3dd', '#a9b6c4', '#dfe5ea', '#8e9cab', '#b7c2cc'].map((h) => toonMat(scene, h, { glow: 0.12 }));
  const winMat = toonMat(scene, '#7fb6dc', { glow: 0.25 });
  W.cityWinMat = winMat;
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // land is "south/west" (negative z and both sides), water to the north-east (+z, +x)
  const land = MeshBuilder.CreateGround('land', { width: 400, height: 260 }, scene);
  land.position.copyFromFloats(-40, -59.5, -150);
  land.material = toonMat(scene, '#6b737c');
  for (let i = 0; i < 70; i++) {
    const ang = r() * Math.PI * 2;
    const dist = 30 + r() * 120;
    const x = Math.cos(ang) * dist, z = Math.sin(ang) * dist;
    if (z > 25 && x > -60) continue; // keep the bay view open
    const h = 20 + r() * 90, w = 6 + r() * 12;
    const b = MeshBuilder.CreateBox('bld', { width: w, height: h, depth: w * (0.6 + r() * 0.8) }, scene);
    b.position.copyFromFloats(x, -60 + h / 2, z);
    b.material = bMats[i % bMats.length]; b.parent = city; b.isPickable = false;
    b.freezeWorldMatrix();
  }
  // a few lit window bands per building at night: one shared emissive grid plane per tall building would be costly; keep simple
  // Ferry Building with clock tower, toward the water
  const fb = new TransformNode('ferry', scene);
  const fbBody = MeshBuilder.CreateBox('fbBody', { width: 60, height: 10, depth: 10 }, scene);
  fbBody.position.copyFromFloats(0, -55, 0); fbBody.parent = fb; fbBody.material = toonMat(scene, '#e8dcc3', { glow: 0.2 });
  const fbTower = MeshBuilder.CreateBox('fbTower', { width: 7, height: 40, depth: 7 }, scene);
  fbTower.position.copyFromFloats(0, -40, 0); fbTower.parent = fb; fbTower.material = fbBody.material;
  const fbTop = MeshBuilder.CreateCylinder('fbTop', { height: 8, diameterTop: 0.5, diameterBottom: 6, tessellation: 8 }, scene);
  fbTop.position.copyFromFloats(0, -16, 0); fbTop.parent = fb; fbTop.material = toonMat(scene, '#7f8f86');
  const clock = MeshBuilder.CreateCylinder('clock', { height: 0.5, diameter: 4, tessellation: 20 }, scene);
  clock.rotation.x = Math.PI / 2; clock.position.copyFromFloats(0, -26, -3.6); clock.parent = fb; clock.material = toonMat(scene, '#fff6d8', { glow: 0.6 });
  fb.position.copyFromFloats(15, 0, 95); fb.rotation.y = 0.15;
  W.clockMat = clock.material;
  // Bay Bridge silhouette off to the right
  const bridge = new TransformNode('baybridge', scene);
  const deck = MeshBuilder.CreateBox('deck', { width: 260, height: 2, depth: 4 }, scene);
  deck.parent = bridge; deck.position.y = -42; deck.material = toonMat(scene, '#9aa6b2');
  for (let i = -2; i <= 2; i++) {
    const tw = MeshBuilder.CreateBox('tower', { width: 3, height: 40, depth: 3 }, scene);
    tw.parent = bridge; tw.position.copyFromFloats(i * 55, -30, 0); tw.material = deck.material;
  }
  bridge.position.copyFromFloats(140, 0, 150); bridge.rotation.y = -0.55;
  // boats
  W.boats = [];
  for (let i = 0; i < 4; i++) {
    const boat = MeshBuilder.CreateBox('boat', { width: 3, height: 1.2, depth: 9 }, scene);
    boat.material = toonMat(scene, i === 0 ? '#ffffff' : '#e8eef2', { glow: 0.3 });
    boat.position.copyFromFloats(-60 + i * 50, -59.2, 60 + i * 18);
    W.boats.push(boat);
  }

  // ---- the office floor slab ----
  const F = ARENA.floor;
  const fw = F.maxX - F.minX, fd = F.maxZ - F.minZ;
  const slab = MeshBuilder.CreateBox('slab', { width: fw, height: 0.6, depth: fd }, scene);
  slab.position.y = -0.3;
  const carpet = new DynamicTexture('carpet', { width: 512, height: 512 }, scene, true);
  {
    const ctx = carpet.getContext();
    ctx.fillStyle = '#5b6a7a'; ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#556373';
    for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) if (((x + y) / 64) % 2 === 0) ctx.fillRect(x, y, 64, 64);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 2;
    for (let i = 0; i < 512; i += 16) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke(); }
    carpet.update();
  }
  carpet.uScale = 3; carpet.vScale = 2;
  const slabMat = new StandardMaterial('slabMat', scene);
  slabMat.diffuseTexture = carpet; slabMat.specularColor = new Color3(0.02, 0.02, 0.02); slabMat.emissiveColor = new Color3(0.12, 0.12, 0.14);
  slab.material = slabMat; ol(slab, 0.04);
  // edge trim so the drop is easy to read
  const trimMat = toonMat(scene, '#ffd23f', { glow: 0.5 });
  for (const [w, d, x, z] of [[fw, 0.12, 0, F.maxZ], [fw, 0.12, 0, F.minZ], [0.12, fd, F.maxX, 0], [0.12, fd, F.minX, 0]]) {
    const tr = MeshBuilder.CreateBox('trim', { width: w + 0.1, height: 0.08, depth: d + 0.1 }, scene);
    tr.position.copyFromFloats(x, 0.01, z); tr.material = trimMat; tr.isPickable = false;
  }
  // concrete underside
  const under = MeshBuilder.CreateBox('under', { width: fw + 0.4, height: 1.2, depth: fd + 0.4 }, scene);
  under.position.y = -1.2; under.material = toonMat(scene, '#9aa1a8'); ol(under);

  // ---- window mullions at the perimeter (glass is mostly gone: "blown out") ----
  const mullMat = toonMat(scene, '#2c3138');
  const glassMat = toonMat(scene, '#bfe3ff', { alpha: 0.16, glow: 0.4 });
  W.glassPanes = [];
  const addRow = (along, fixed, axis) => {
    for (let a = along[0]; a <= along[1] + 0.01; a += 2.75) {
      const m = MeshBuilder.CreateBox('mull', { width: 0.14, height: 7.5, depth: 0.14 }, scene);
      if (axis === 'x') m.position.copyFromFloats(a, 3.75, fixed); else m.position.copyFromFloats(fixed, 3.75, a);
      m.material = mullMat; m.isPickable = false;
      W.occluders.push(m);
    }
  };
  addRow([F.minX, F.maxX], F.maxZ + 0.35, 'x');
  addRow([F.minX, F.maxX], F.minZ - 0.35, 'x');
  addRow([F.minZ, F.maxZ], F.maxX + 0.35, 'z');
  addRow([F.minZ, F.maxZ], F.minX - 0.35, 'z');
  // header beam on top of the windows
  for (const [w, d, x, z] of [[fw + 0.8, 0.3, 0, F.maxZ + 0.35], [fw + 0.8, 0.3, 0, F.minZ - 0.35], [0.3, fd + 0.8, F.maxX + 0.35, 0], [0.3, fd + 0.8, F.minX - 0.35, 0]]) {
    const hb = MeshBuilder.CreateBox('header', { width: w, height: 0.4, depth: d }, scene);
    hb.position.copyFromFloats(x, 7.6, z); hb.material = mullMat; hb.isPickable = false;
  }
  // a few intact panes on the far side, they shatter on KO
  for (let x = F.minX + 1.375; x < F.maxX; x += 2.75) {
    for (const z of [F.maxZ + 0.35, F.minZ - 0.35]) {
      const p = MeshBuilder.CreatePlane('pane', { width: 2.6, height: 7.2, sideOrientation: 2 }, scene);
      p.position.copyFromFloats(x, 3.7, z); p.material = glassMat; p.isPickable = false;
      W.glassPanes.push(p); W.occluders.push(p);
    }
  }
  for (let z = F.minZ + 1.375; z < F.maxZ; z += 2.75) {
    for (const x of [F.maxX + 0.35, F.minX - 0.35]) {
      const p = MeshBuilder.CreatePlane('pane', { width: 2.6, height: 7.2, sideOrientation: 2 }, scene);
      p.rotation.y = Math.PI / 2;
      p.position.copyFromFloats(x, 3.7, z); p.material = glassMat; p.isPickable = false;
      W.glassPanes.push(p); W.occluders.push(p);
    }
  }
  // ceiling beams (open ceiling, exposed ducts)
  const ductMat = toonMat(scene, '#d4d8dc');
  for (let x = -9; x <= 9; x += 6) {
    const d = MeshBuilder.CreateBox('beam', { width: 0.5, height: 0.5, depth: fd + 0.6 }, scene);
    d.position.copyFromFloats(x, 7.9, 0); d.material = ductMat; d.isPickable = false;
  }

  // ---- furniture ----
  const wood = toonMat(scene, '#6a4a32');
  const white = toonMat(scene, '#eef0f2', { glow: 0.25 });
  const darkM = toonMat(scene, '#22262c');
  for (const p of ARENA.platforms) {
    if (p.id === 'table') {
      const top = MeshBuilder.CreateBox('tableTop', { width: p.w, height: 0.12, depth: p.d }, scene);
      top.position.copyFromFloats(p.x, p.y - 0.06, p.z); top.material = wood; ol(top);
      for (const sx of [-1, 1]) {
        const leg = MeshBuilder.CreateBox('tleg', { width: 0.2, height: p.y - 0.12, depth: p.d * 0.6 }, scene);
        leg.position.copyFromFloats(p.x + sx * (p.w / 2 - 0.6), (p.y - 0.12) / 2, p.z); leg.material = darkM; leg.isPickable = false;
      }
      // chairs
      for (let i = -2; i <= 2; i++) for (const sz of [-1, 1]) {
        const ch = MeshBuilder.CreateBox('chair', { width: 0.5, height: 0.08, depth: 0.5 }, scene);
        ch.position.copyFromFloats(p.x + i * 1.0, 0.5, p.z + sz * (p.d / 2 + 0.45)); ch.material = darkM; ch.isPickable = false;
        const back = MeshBuilder.CreateBox('chairb', { width: 0.5, height: 0.55, depth: 0.08 }, scene);
        back.position.copyFromFloats(p.x + i * 1.0, 0.8, p.z + sz * (p.d / 2 + 0.68)); back.material = darkM; back.isPickable = false;
      }
      // pitchbooks on table
      for (let i = 0; i < 4; i++) {
        const bk = MeshBuilder.CreateBox('pb', { width: 0.3, height: 0.05, depth: 0.4 }, scene);
        bk.position.copyFromFloats(p.x - 1.6 + i * 1.05, p.y + 0.025, p.z + (i % 2 ? 0.3 : -0.3)); bk.material = toonMat(scene, '#123a7a'); bk.isPickable = false;
      }
    } else if (p.id.startsWith('desk')) {
      const top = MeshBuilder.CreateBox('deskTop', { width: p.w, height: 0.08, depth: p.d }, scene);
      top.position.copyFromFloats(p.x, p.y - 0.04, p.z); top.material = white; ol(top);
      const base = MeshBuilder.CreateBox('deskBase', { width: p.w - 0.2, height: p.y - 0.08, depth: 0.1 }, scene);
      base.position.copyFromFloats(p.x, (p.y - 0.08) / 2, p.z); base.material = darkM; base.isPickable = false;
      // monitors (decor, sit at the back edge)
      for (const sx of [-0.7, 0.7]) {
        const mon = MeshBuilder.CreateBox('mon', { width: 0.7, height: 0.42, depth: 0.04 }, scene);
        mon.position.copyFromFloats(p.x + sx, p.y + 0.35, p.z - p.d / 2 + 0.1); mon.material = toonMat(scene, '#1b2530', { glow: 0.1 }); mon.isPickable = false;
        const scr = MeshBuilder.CreatePlane('scr', { width: 0.62, height: 0.34 }, scene);
        scr.position.copyFromFloats(p.x + sx, p.y + 0.35, p.z - p.d / 2 + 0.125); scr.rotation.y = Math.PI;
        scr.material = toonMat(scene, '#1f8f4e', { glow: 0.9 }); scr.isPickable = false;
      }
    } else if (p.id.startsWith('light')) {
      const panel = MeshBuilder.CreateBox('lightPanel', { width: p.w, height: 0.14, depth: p.d }, scene);
      panel.position.copyFromFloats(p.x, p.y - 0.07, p.z); panel.material = toonMat(scene, '#f4f6f8', { glow: 0.3 }); ol(panel);
      const under = MeshBuilder.CreatePlane('lightGlow', { width: p.w - 0.2, height: p.d - 0.2 }, scene);
      under.rotation.x = -Math.PI / 2; under.position.copyFromFloats(p.x, p.y - 0.15, p.z);
      under.material = toonMat(scene, '#fff8dc', { glow: 1.2 }); under.isPickable = false;
      for (const sx of [-1, 1]) {
        const cable = MeshBuilder.CreateCylinder('cable', { height: 7.9 - p.y, diameter: 0.04 }, scene);
        cable.position.copyFromFloats(p.x + sx * (p.w / 2 - 0.2), p.y + (7.9 - p.y) / 2, p.z); cable.material = darkM; cable.isPickable = false;
      }
    }
  }
  // printer and plants at edges (decor)
  const printer = MeshBuilder.CreateBox('printer', { width: 1.0, height: 1.0, depth: 0.8 }, scene);
  printer.position.copyFromFloats(9.6, 0.5, -5.4); printer.material = toonMat(scene, '#e4e6e8'); ol(printer);
  W.printer = printer;
  for (const [x, z] of [[-10.2, 5.7], [10.2, 5.7], [-10.2, -5.7]]) {
    const pot = MeshBuilder.CreateCylinder('pot', { height: 0.5, diameterTop: 0.5, diameterBottom: 0.38 }, scene);
    pot.position.copyFromFloats(x, 0.25, z); pot.material = toonMat(scene, '#f0f0f0'); ol(pot);
    const leaves = MeshBuilder.CreateSphere('leaves', { diameter: 1.0, segments: 6 }, scene);
    leaves.position.copyFromFloats(x, 1.0, z); leaves.scaling.y = 1.4; leaves.material = toonMat(scene, '#3f8f4a'); ol(leaves);
    W.occluders.push(leaves, pot);
  }
  // logo wall sign: generic, no real bank
  const sign = MeshBuilder.CreatePlane('sign', { width: 4, height: 1 }, scene);
  const st = new DynamicTexture('signTex', { width: 512, height: 128 }, scene, true);
  { const c = st.getContext(); c.fillStyle = '#0f1724'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#ffd23f'; c.font = 'bold 54px Arial'; c.textAlign = 'center'; c.fillText('TMT GROUP · 333', 256, 84); st.update(); }
  const sm = new StandardMaterial('signM', scene); sm.diffuseTexture = st; sm.emissiveTexture = st; sm.disableLighting = true; sign.material = sm;
  sign.position.copyFromFloats(0, 6.6, F.minZ - 0.3); sign.isPickable = false;

  // ---- day / night ----
  W.setDay = (day) => {
    W.day = day;
    skyMat.emissiveTexture = day ? W.skyDay : W.skyNight;
    hemi.intensity = day ? 0.85 : 0.45;
    hemi.diffuse = day ? new Color3(1, 1, 1) : new Color3(0.6, 0.65, 1);
    sun.intensity = day ? 0.9 : 0.25;
    wMat.emissiveColor = day ? Color3.FromHexString('#1d4d70') : Color3.FromHexString('#0a1426');
    winMat.emissiveColor = day ? Color3.FromHexString('#7fb6dc').scale(0.25) : Color3.FromHexString('#ffd88a').scale(0.9);
    glow.intensity = day ? 0.5 : 0.95;
    scene.clearColor = day ? new Color4(0.55, 0.78, 0.95, 1) : new Color4(0.03, 0.04, 0.09, 1);
  };
  W.update = (t) => {
    W.boats.forEach((b, i) => { b.position.x += 0.02 * (i % 2 ? 1 : -1); if (b.position.x > 160) b.position.x = -160; if (b.position.x < -160) b.position.x = 160; });
  };
  W.shatter = (x, z) => {
    // remove nearest pane
    let best = null, bd = 3;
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
