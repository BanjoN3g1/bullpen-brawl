// Fighters built from simple shapes with bold outlines, plus procedural animation.
import { preloadClips, clipsReady, Animator } from './animator.js';
import { MeshBuilder, TransformNode, StandardMaterial, DynamicTexture, Color3, Mesh, Vector3, Matrix, Quaternion, LoadAssetContainerAsync, FresnelParameters } from './bjs.js';

const matCache = new Map();
export function toonMat(scene, hex, opts = {}) {
  const key = hex + JSON.stringify(opts) + scene.uid;
  if (matCache.has(key)) return matCache.get(key);
  const m = new StandardMaterial('m' + hex, scene);
  const c = Color3.FromHexString(hex);
  m.diffuseColor = c;
  m.specularColor = new Color3(0.08, 0.08, 0.08);
  m.emissiveColor = c.scale(opts.glow ?? 0.18);
  if (opts.alpha !== undefined) m.alpha = opts.alpha;
  if (opts.spec) m.specularColor = new Color3(opts.spec, opts.spec, opts.spec);
  matCache.set(key, m);
  return m;
}

function outline(mesh, w = 0.025) {
  mesh.renderOutline = true;
  mesh.outlineWidth = w;
  mesh.outlineColor = new Color3(0.06, 0.07, 0.09);
}

let curBody = null; // collects the stand-in body meshes so a 3D model can replace them
function part(scene, name, mesh, parent, mat, pos, ol = true) {
  if (curBody) curBody.push(mesh);
  mesh.material = mat;
  mesh.parent = parent;
  if (pos) mesh.position.copyFromFloats(pos[0], pos[1], pos[2]);
  if (ol) outline(mesh);
  mesh.isPickable = false;
  return mesh;
}

function node(name, parent, pos) {
  const n = new TransformNode(name, parent.getScene ? parent.getScene() : undefined);
  n.parent = parent;
  if (pos) n.position.copyFromFloats(pos[0], pos[1], pos[2]);
  return n;
}

export function buildFighter(scene, charId, data, opts = {}) {
  const c = data.colors;
  const casual = opts.casual;
  const root = new TransformNode('fighter' + charId, scene);
  const body = new TransformNode('body', scene); body.parent = root; body.position.y = 0.92;
  const m = {
    shirt: toonMat(scene, casual ? (charId === 'SBH' ? '#d7d2c4' : '#6d7b8c') : c.shirt),
    pants: toonMat(scene, casual ? '#3b4b66' : c.pants),
    skin: toonMat(scene, c.skin, { glow: 0.25 }),
    hair: toonMat(scene, c.hair),
    shoes: toonMat(scene, c.shoes),
    black: toonMat(scene, '#101114', { glow: 0 }),
    silver: toonMat(scene, '#d9dde3', { spec: 0.9, glow: 0.3 }),
    gold: toonMat(scene, c.belt || '#c9a13a', { spec: 0.6, glow: 0.3 }),
    white: toonMat(scene, '#f7f7f5', { glow: 0.35 }),
    blouse: toonMat(scene, '#2a2d33'),
  };
  const rig = { root, body, charId, parts: {}, bodyMeshes: [] };
  curBody = rig.bodyMeshes;

  // ---- legs ----
  for (const side of [-1, 1]) {
    const hip = node('hip', body, [0.14 * side, -0.02, 0]);
    let thigh, shin;
    if (charId === 'AGR') {
      thigh = MeshBuilder.CreateCylinder('thigh', { height: 0.46, diameterTop: 0.2, diameterBottom: 0.24, tessellation: 12 }, scene);
      shin = MeshBuilder.CreateCylinder('shin', { height: 0.44, diameterTop: 0.24, diameterBottom: 0.34, tessellation: 12 }, scene);
    } else {
      thigh = MeshBuilder.CreateCapsule('thigh', { height: 0.48, radius: 0.1, tessellation: 10 }, scene);
      shin = MeshBuilder.CreateCapsule('shin', { height: 0.46, radius: 0.09, tessellation: 10 }, scene);
    }
    part(scene, 'thigh', thigh, hip, m.pants, [0, -0.22, 0]);
    const knee = node('knee', hip, [0, -0.44, 0]);
    part(scene, 'shin', shin, knee, m.pants, [0, -0.22, 0]);
    const foot = MeshBuilder.CreateBox('foot', { width: 0.15, height: 0.1, depth: 0.3 }, scene);
    part(scene, 'foot', foot, knee, m.shoes, [0, -0.45, 0.06]);
    if (charId === 'AGR') {
      const sole = MeshBuilder.CreateBox('sole', { width: 0.16, height: 0.03, depth: 0.31 }, scene);
      part(scene, 'sole', sole, knee, m.white, [0, -0.5, 0.06], false);
    }
    rig.parts[side < 0 ? 'hipL' : 'hipR'] = hip;
    rig.parts[side < 0 ? 'kneeL' : 'kneeR'] = knee;
  }

  // ---- torso ----
  const spine = node('spine', body, [0, 0.02, 0]);
  rig.parts.spine = spine;
  const torso = charId === 'AGR'
    ? MeshBuilder.CreateCylinder('torso', { height: 0.62, diameterTop: 0.5, diameterBottom: 0.38, tessellation: 14 }, scene)
    : MeshBuilder.CreateCylinder('torso', { height: 0.62, diameterTop: 0.46, diameterBottom: 0.36, tessellation: 14 }, scene);
  torso.scaling.z = 0.62;
  part(scene, 'torso', torso, spine, m.shirt, [0, 0.32, 0]);
  if (charId === 'AGR') {
    // blouse V and gold-accent belt
    const blouse = MeshBuilder.CreateBox('blouse', { width: 0.14, height: 0.26, depth: 0.02 }, scene);
    part(scene, 'blouse', blouse, spine, m.blouse, [0, 0.46, 0.15], false);
    const belt = MeshBuilder.CreateTorus('belt', { diameter: 0.38, thickness: 0.05, tessellation: 18 }, scene);
    belt.scaling.z = 0.66;
    part(scene, 'belt', belt, spine, m.black, [0, 0.03, 0], false);
    const buckle = MeshBuilder.CreateBox('buckle', { width: 0.09, height: 0.06, depth: 0.03 }, scene);
    part(scene, 'buckle', buckle, spine, m.gold, [0, 0.03, 0.13], false);
  } else {
    // shirt placket and collar
    const placket = MeshBuilder.CreateBox('placket', { width: 0.03, height: 0.5, depth: 0.02 }, scene);
    part(scene, 'placket', placket, spine, toonMat(scene, '#7fb0dc'), [0, 0.32, 0.145], false);
    const belt = MeshBuilder.CreateTorus('belt', { diameter: 0.36, thickness: 0.045, tessellation: 18 }, scene);
    belt.scaling.z = 0.66;
    part(scene, 'belt', belt, spine, m.black, [0, 0.03, 0], false);
  }
  const collar = MeshBuilder.CreateCylinder('collar', { height: 0.06, diameterTop: 0.18, diameterBottom: 0.22, tessellation: 12 }, scene);
  part(scene, 'collar', collar, spine, charId === 'AGR' ? m.blouse : m.shirt, [0, 0.64, 0], false);

  // ---- head ----
  const neck = node('neck', spine, [0, 0.66, 0]);
  rig.parts.neck = neck;
  const head = MeshBuilder.CreateSphere('head', { diameter: 0.46, segments: 14 }, scene);
  head.scaling.y = 1.08;
  part(scene, 'head', head, neck, m.skin, [0, 0.24, 0]);
  if (charId === 'SBH') {
    const hair = MeshBuilder.CreateSphere('hair', { diameter: 0.49, segments: 12, slice: 0.5 }, scene);
    hair.scaling.y = 0.75;
    part(scene, 'hair', hair, neck, m.hair, [0, 0.29, -0.015]);
    const quiff = MeshBuilder.CreateSphere('quiff', { diameter: 0.22, segments: 8 }, scene);
    quiff.scaling.copyFromFloats(1.6, 0.6, 1);
    part(scene, 'quiff', quiff, neck, m.hair, [0.02, 0.47, 0.1], false);
    // stubble
    const stub = MeshBuilder.CreateSphere('stub', { diameter: 0.4, segments: 10, slice: 0.45 }, scene);
    stub.rotation.x = Math.PI;
    part(scene, 'stub', stub, neck, toonMat(scene, '#b99b80', { glow: 0.2 }), [0, 0.18, 0.04], false);
    // round black acrylic glasses
    for (const sd of [-1, 1]) {
      const lens = MeshBuilder.CreateTorus('lens', { diameter: 0.13, thickness: 0.032, tessellation: 16 }, scene);
      lens.rotation.x = Math.PI / 2;
      part(scene, 'lens', lens, neck, m.black, [0.085 * sd, 0.27, 0.215], false);
      const glass = MeshBuilder.CreateDisc('glass', { radius: 0.055, tessellation: 14 }, scene);
      glass.rotation.y = Math.PI;
      part(scene, 'glass', glass, neck, toonMat(scene, '#bfe3ff', { alpha: 0.35, glow: 0.4 }), [0.085 * sd, 0.27, 0.218], false);
    }
    const bridge = MeshBuilder.CreateBox('bridge', { width: 0.05, height: 0.018, depth: 0.018 }, scene);
    part(scene, 'bridge', bridge, neck, m.black, [0, 0.275, 0.22], false);
  } else {
    // long dark hair
    const hairTop = MeshBuilder.CreateSphere('hair', { diameter: 0.5, segments: 12, slice: 0.55 }, scene);
    hairTop.scaling.y = 0.8;
    part(scene, 'hair', hairTop, neck, m.hair, [0, 0.27, -0.02]);
    const hairBack = MeshBuilder.CreateCapsule('hairBack', { height: 0.72, radius: 0.2, tessellation: 10 }, scene);
    hairBack.scaling.z = 0.55;
    part(scene, 'hairBack', hairBack, neck, m.hair, [0, 0.05, -0.12]);
    for (const sd of [-1, 1]) {
      const strand = MeshBuilder.CreateCapsule('strand', { height: 0.55, radius: 0.07, tessellation: 8 }, scene);
      part(scene, 'strand', strand, neck, m.hair, [0.19 * sd, 0.1, 0.03], false);
    }
    // eyes
  }
  for (const sd of [-1, 1]) {
    const eye = MeshBuilder.CreateSphere('eye', { diameter: 0.05, segments: 6 }, scene);
    part(scene, 'eye', eye, neck, m.black, [0.085 * sd, 0.27, 0.2], false);
  }
  const mouth = MeshBuilder.CreateBox('mouth', { width: 0.08, height: 0.015, depth: 0.01 }, scene);
  part(scene, 'mouth', mouth, neck, toonMat(scene, '#8a4b3d'), [0, 0.14, 0.215], false);

  // ---- arms ----
  for (const side of [-1, 1]) {
    const sh = node('shoulder', spine, [0.29 * side, 0.56, 0]);
    const upper = MeshBuilder.CreateCapsule('upper', { height: 0.38, radius: 0.075, tessellation: 10 }, scene);
    part(scene, 'upper', upper, sh, m.shirt, [0, -0.17, 0]);
    const elbow = node('elbow', sh, [0, -0.34, 0]);
    const fore = MeshBuilder.CreateCapsule('fore', { height: 0.34, radius: 0.065, tessellation: 10 }, scene);
    // SBH: rolled sleeves show skin on forearms
    part(scene, 'fore', fore, elbow, charId === 'SBH' ? m.skin : m.shirt, [0, -0.15, 0]);
    if (charId === 'SBH') {
      const cuff = MeshBuilder.CreateTorus('cuff', { diameter: 0.15, thickness: 0.05, tessellation: 12 }, scene);
      part(scene, 'cuff', cuff, elbow, m.shirt, [0, -0.02, 0], false);
    }
    const hand = MeshBuilder.CreateSphere('hand', { diameter: 0.13, segments: 8 }, scene);
    part(scene, 'hand', hand, elbow, m.skin, [0, -0.34, 0]);
    if (side < 0) {
      const watch = MeshBuilder.CreateTorus('watch', { diameter: 0.12, thickness: 0.035, tessellation: 12 }, scene);
      part(scene, 'watch', watch, elbow, m.silver, [0, -0.27, 0], false);
    }
    const handNode = node('handN', elbow, [0, -0.36, 0]);
    rig.parts[side < 0 ? 'shL' : 'shR'] = sh;
    rig.parts[side < 0 ? 'elL' : 'elR'] = elbow;
    rig.parts[side < 0 ? 'handL' : 'handR'] = handNode;
  }

  curBody = null;
  // ---- props (shown during moves) ----
  rig.props = buildProps(scene, rig, charId, m);
  // ---- shield bubble ----
  const bubble = MeshBuilder.CreateSphere('shield', { diameter: 1.9, segments: 16 }, scene);
  bubble.material = toonMat(scene, charId === 'SBH' ? '#ffe14a' : '#33d6e8', { alpha: 0.28, glow: 0.8 });
  bubble.parent = root; bubble.position.y = 0.95; bubble.isVisible = false; bubble.isPickable = false;
  rig.bubble = bubble;
  // ---- ring under fighter for team color ----
  return rig;
}

let paperMat = null;
// The Bullpen Crier front page, drawn once and shared
function newspaperMat(scene) {
  if (paperMat && paperMat.getScene() === scene) return paperMat;
  const tex = new DynamicTexture('crier', { width: 256, height: 340 }, scene, true);
  const g = tex.getContext();
  g.translate(256, 0); g.scale(-1, 1); // drawn mirrored: the camera sees the box's back face
  g.fillStyle = '#f3efe3'; g.fillRect(0, 0, 256, 340);
  g.fillStyle = '#141414'; g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center';
  g.fillText('THE BULLPEN', 128, 40); g.fillText('CRIER', 128, 72);
  g.fillRect(14, 82, 228, 3); g.fillRect(14, 88, 228, 1);
  g.font = 'bold 24px Georgia, serif'; g.fillText('FOLLOW-UP', 128, 118); g.fillText('QUESTIONS', 128, 144);
  g.fillStyle = '#9a958a'; g.fillRect(16, 156, 108, 76);
  g.fillStyle = '#555';
  for (let col = 0; col < 2; col++) for (let r = 0; r < 16; r++) {
    const x = col ? 134 : 16, y = col ? 160 + r * 10 : 240 + r * 10;
    if (y > 326) continue;
    g.fillRect(x, y, 104 - ((r * 37) % 23), 4);
  }
  tex.update();
  const m = new StandardMaterial('crierMat', scene);
  m.diffuseTexture = tex; m.emissiveTexture = tex; m.emissiveColor = new Color3(0.55, 0.55, 0.55);
  m.specularColor = new Color3(0, 0, 0);
  paperMat = m;
  return m;
}

function buildProps(scene, rig, charId, m) {
  const props = {};
  const hide = (mesh) => { mesh.isVisible = false; mesh.getChildMeshes().forEach((c) => (c.isVisible = false)); return mesh; };
  if (charId === 'SBH') {
    // giant newspaper (Exposé)
    const paper = MeshBuilder.CreateBox('paper', { width: 0.9, height: 1.2, depth: 0.04 }, scene);
    paper.material = newspaperMat(scene);
    outline(paper, 0.02);
    paper.parent = rig.parts.handR; paper.position.y = -0.4;
    props.paper = hide(paper);
    // notepad (counter)
    const pad = MeshBuilder.CreateBox('pad', { width: 0.32, height: 0.42, depth: 0.04 }, scene);
    pad.material = toonMat(scene, '#ffe14a', { glow: 0.4 }); outline(pad, 0.02);
    pad.parent = rig.parts.handL; pad.position.y = -0.1;
    props.pad = hide(pad);
    // laptop (reach)
    const lap = MeshBuilder.CreateBox('laptop', { width: 0.5, height: 0.03, depth: 0.34 }, scene);
    lap.material = toonMat(scene, '#c8ccd2', { spec: 0.6 }); outline(lap, 0.02);
    lap.parent = rig.parts.handR; lap.position.y = -0.15;
    props.laptop = hide(lap);
    // wine glass (taunt)
    const glass = MeshBuilder.CreateCylinder('wine', { height: 0.22, diameterTop: 0.12, diameterBottom: 0.02 }, scene);
    glass.material = toonMat(scene, '#7a1030', { glow: 0.3 }); glass.parent = rig.parts.handR; glass.position.y = -0.05;
    props.wine = hide(glass);
  } else if (charId === 'APTR') {
    const dev = (name, w, h, d, col, scr, parent, y) => {
      const b = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      b.material = toonMat(scene, col, { spec: 0.6 }); outline(b, 0.02); b.parent = parent; b.position.y = y;
      if (scr) { const g = MeshBuilder.CreateBox(name + 'Scr', { width: w * 0.86, height: h * 0.86, depth: d + 0.012 }, scene); g.material = toonMat(scene, scr, { glow: 1.3 }); g.parent = b; }
      return b;
    };
    // work laptop (right hand) and personal laptop (left hand): open, screens lit
    for (const [k, hand, col, scr] of [['laptop', rig.parts.handR, '#2b2f36', '#35e08a'], ['laptop2', rig.parts.handL, '#c8ccd2', '#7fb6ff']]) {
      const base = dev(k, 0.56, 0.03, 0.38, col, null, hand, -0.15);
      const lid = dev(k + 'Lid', 0.56, 0.36, 0.03, col, scr, base, 0.19); lid.position.z = 0.19; lid.rotation.x = 0.25;
      props[k] = hide(base);
    }
    // work phone and personal phone
    props.phone = hide(dev('phone', 0.16, 0.3, 0.03, '#15171a', '#35e08a', rig.parts.handR, -0.12));
    props.phone2 = hide(dev('phone2', 0.16, 0.3, 0.03, '#e8eaee', '#7fb6ff', rig.parts.handL, -0.12));
    // AirPods: always in
    const pods = new Mesh('pods', scene);
    for (const sx of [-1, 1]) {
      const bud = MeshBuilder.CreateSphere('bud', { diameter: 0.036, segments: 6 }, scene); bud.material = toonMat(scene, '#e9ecef', { glow: 0.15 }); bud.parent = pods; bud.position.copyFromFloats(sx * 0.118, 0, 0);
      const stem = MeshBuilder.CreateCylinder('stem', { height: 0.06, diameter: 0.014, tessellation: 6 }, scene); stem.material = bud.material; stem.parent = pods; stem.position.copyFromFloats(sx * 0.118, -0.034, 0.01);
    }
    pods.parent = rig.parts.neck; pods.position.y = 0.3;
    props.pods = pods; pods.alwaysOn = true;
  } else {
    // I-beam
    const beam = new Mesh('beam', scene);
    const web = MeshBuilder.CreateBox('web', { width: 0.06, height: 0.3, depth: 2.4 }, scene);
    const fl1 = MeshBuilder.CreateBox('fl1', { width: 0.28, height: 0.05, depth: 2.4 }, scene);
    const fl2 = fl1.clone('fl2');
    fl1.position.y = 0.15; fl2.position.y = -0.15;
    const steel = toonMat(scene, '#8f9aa6', { spec: 0.6 });
    for (const p of [web, fl1, fl2]) { p.material = steel; p.parent = beam; outline(p, 0.02); }
    beam.parent = rig.parts.handR; beam.position.copyFromFloats(0, -0.05, 1.1);
    props.beam = hide(beam);
    // measuring tape (reach)
    const tape = MeshBuilder.CreateBox('tape', { width: 0.08, height: 0.01, depth: 2.2 }, scene);
    tape.material = toonMat(scene, '#ffd23f', { glow: 0.5 }); tape.parent = rig.parts.handR; tape.position.copyFromFloats(0, -0.05, 1.1);
    props.tape = hide(tape);
    // wrench (fair)
    const wrench = MeshBuilder.CreateBox('wrench', { width: 0.08, height: 0.5, depth: 0.05 }, scene);
    wrench.material = steel; outline(wrench, 0.02); wrench.parent = rig.parts.handR; wrench.position.y = -0.25;
    props.wrench = hide(wrench);
    // hard hat (up tilt / column)
    const hat = MeshBuilder.CreateSphere('hat', { diameter: 0.54, segments: 10, slice: 0.5 }, scene);
    hat.material = toonMat(scene, '#ffcc00', { glow: 0.3 }); outline(hat, 0.02);
    hat.parent = rig.parts.neck; hat.position.y = 0.38;
    props.hat = hide(hat);
  }
  // held items
  const book = MeshBuilder.CreateBox('heldBook', { width: 0.36, height: 0.46, depth: 0.12 }, scene);
  book.material = toonMat(scene, '#123a7a', { glow: 0.3 }); outline(book, 0.02);
  book.parent = rig.parts.handR; book.position.y = -0.1;
  props.heldBook = hide(book);
  const stapler = MeshBuilder.CreateBox('heldStapler', { width: 0.12, height: 0.1, depth: 0.32 }, scene);
  stapler.material = toonMat(scene, '#cc2b2b', { glow: 0.3 }); outline(stapler, 0.02);
  stapler.parent = rig.parts.handR; stapler.position.y = -0.08;
  props.heldStapler = hide(stapler);
  return props;
}

export function disposeFighter(rig) {
  if (rig.model) rig.model.dispose();
  rig.root.dispose(false, false);
}

// ---------------- 3D models ----------------
// Rigged models generated from the character art. The stand-in rig above keeps running the
// animation; every frame its joint rotations are copied onto the model's skeleton.
const MODEL_FILES = { SBH: 'models/sbh.glb', AGR: 'models/agr.glb', APTR: 'models/aptr.glb' };
const containers = {};
export function preloadModels(scene) {
  preloadClips();
  for (const id in MODEL_FILES) {
    containers[id] = { ready: false };
    const load = typeof __MODEL_B64__ !== 'undefined' && __MODEL_B64__
      ? fetch(MODEL_FILES[id] + '.b64.txt').then((r) => r.text()).then((t) => {
        const bin = atob(t.trim()); const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return LoadAssetContainerAsync(u8, scene, { pluginExtension: '.glb' });
      })
      : LoadAssetContainerAsync(MODEL_FILES[id], scene);
    load.then((c) => {
      // flat cel-style material from the model's own texture, outlined like the rest of the game
      for (const mat of c.materials.slice()) {
        const tex = mat.albedoTexture || mat.diffuseTexture;
        const sm = new StandardMaterial('modelMat' + id, scene);
        sm.diffuseTexture = tex; sm.specularColor = new Color3(0.06, 0.06, 0.06);
        sm.emissiveColor = new Color3(1, 1, 1);
        if (tex) sm.emissiveTexture = tex; // self-lit from its own colours so fighters never go dark against the windows
        // bright rim light so fighters pop off the background
        try {
          sm.emissiveFresnelParameters = new FresnelParameters({ bias: 0.15, power: 2.4, leftColor: new Color3(0.95, 0.95, 0.95), rightColor: new Color3(0.62, 0.62, 0.62) });
        } catch (e) { /* older builds */ }
        for (const mesh of c.meshes) if (mesh.material === mat) mesh.material = sm;
      }
      containers[id] = { ready: true, c };
    }).catch((e) => { console.warn('model load failed', id, e); containers[id] = { ready: false, failed: true }; });
  }
}
export function modelReady(id) { return !!containers[id]?.ready && clipsReady(id); }

const S = Matrix.Scaling(-1, 1, 1); // Babylon (left-handed) <-> glTF (right-handed) mirror
const BONES = {
  Spine01: 'spine', neck: 'neck',
  LeftArm: 'shL', LeftForeArm: 'elL', RightArm: 'shR', RightForeArm: 'elR',
  LeftUpLeg: 'hipL', LeftLeg: 'kneeL', RightUpLeg: 'hipR', RightLeg: 'kneeR',
};
function rotOnly(m) {
  const sc = new Vector3(), q = new Quaternion(), t = new Vector3();
  m.decompose(sc, q, t);
  return Matrix.FromQuaternionToRef ? (() => { const r = new Matrix(); Matrix.FromQuaternionToRef(q, r); return r; })() : q.toRotationMatrix(new Matrix());
}

export function attachModel(rig, scene) {
  const ct = containers[rig.charId];
  if (!ct || !ct.ready) return false;
  const inst = ct.c.instantiateModelsToScene((n) => n, false, { doNotInstantiate: true });
  const top = inst.rootNodes[0];
  top.parent = rig.body;
  top.position.copyFromFloats(0, -0.92, 0);
  const nodes = {};
  for (const n of top.getChildTransformNodes(false)) nodes[n.name] = n;
  const meshes = top.getChildMeshes(false);
  for (const mesh of meshes) {
    mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true;
    mesh.renderOutline = true; mesh.outlineWidth = 0.012; mesh.outlineColor = new Color3(0.06, 0.07, 0.09);
  }
  // rest pose, measured in model space (under the loader's root)
  top.computeWorldMatrix(true);
  const topInv = top.getWorldMatrix().clone().invert();
  const restW = (n) => { n.computeWorldMatrix(true); return rotOnly(n.getWorldMatrix().multiply(topInv)); };
  const restPos = (n) => Vector3.TransformCoordinates(n.getAbsolutePosition(), topInv);
  const bones = [];
  for (const name in BONES) {
    const n = nodes[name];
    if (!n) continue;
    if (!n.rotationQuaternion) n.rotationQuaternion = Quaternion.FromEulerVector(n.rotation);
    const L0 = new Matrix(); Matrix.FromQuaternionToRef(n.rotationQuaternion, L0);
    const Wp0 = n.parent ? restW(n.parent) : Matrix.Identity();
    bones.push({ n, part: BONES[name], L0, Wp0, Wp0i: Wp0.clone().invert(), C: null, Ci: null });
  }
  // arms are modelled in an A-pose; the animation assumes arms hanging straight down
  for (const side of ['Left', 'Right']) {
    const a = nodes[side + 'Arm'], f = nodes[side + 'ForeArm'];
    if (!a || !f) continue;
    const u = restPos(f).subtract(restPos(a)).normalize();
    const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(u, new Vector3(0, -1, 0), q);
    let C = new Matrix(); Matrix.FromQuaternionToRef(q, C);
    if (Vector3.TransformNormal(u, C).y > -0.9) C = C.transpose();
    for (const b of bones) if (b.n === a || b.n === f) { b.C = C; b.Ci = C.clone().invert(); }
  }
  rig.model = top;
  rig.bones = bones;
  rig.nodes = nodes;
  if (clipsReady(rig.charId)) rig.anim = new Animator(rig.charId, nodes);
  for (const m of rig.bodyMeshes) m.dispose();
  rig.bodyMeshes = [];
  return true;
}

const _R = new Matrix(), _T = new Matrix(), _U = new Matrix(), _q = new Quaternion();
export function driveModel(rig) {
  if (!rig.bones) return;
  for (const b of rig.bones) {
    const p = rig.parts[b.part];
    const r = p.rotation;
    Matrix.RotationYawPitchRollToRef(r.y, r.x, r.z, _R);
    S.multiplyToRef(_R, _T); _T.multiplyToRef(S, _R); // into glTF space
    let D = _R;
    if (b.C) {
      if (b.part.startsWith('sh')) { b.C.multiplyToRef(_R, _U); D = _U; }          // C * R
      else { b.C.multiplyToRef(_R, _T); _T.multiplyToRef(b.Ci, _U); D = _U; }    // C * R * C^-1
    }
    // L = L0 * Wp0 * D * Wp0^-1
    b.L0.multiplyToRef(b.Wp0, _T); _T.multiplyToRef(D, _R); _R.multiplyToRef(b.Wp0i, _T);
    Quaternion.FromRotationMatrixToRef(_T, _q);
    b.n.rotationQuaternion.copyFrom(_q);
  }
}

// ---------------- animation ----------------
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

function setR(n, x, y, z) { n.rotation.x = x; n.rotation.y = y; n.rotation.z = z; }

// Returns 0..1 progress through startup / active / endlag
function phases(m, mf) {
  const s = m.s, a = m.a, e = m.e;
  if (mf < s) return { ph: 'wind', t: mf / Math.max(1, s) };
  if (mf < s + a) return { ph: 'hit', t: (mf - s) / Math.max(1, a) };
  return { ph: 'end', t: Math.min(1, (mf - s - a) / Math.max(1, e)) };
}

export function poseFighter(rig, f, time, moves) {
  const P = rig.parts;
  // reset
  rig.body.position.y = 0.92; rig.body.position.z = 0; rig.body.position.x = 0;
  setR(rig.body, 0, 0, 0);
  setR(P.spine, 0, 0, 0); setR(P.neck, 0, 0, 0);
  setR(P.shL, 0, 0, 0.12); setR(P.shR, 0, 0, -0.12);
  setR(P.elL, 0, 0, 0); setR(P.elR, 0, 0, 0);
  setR(P.hipL, 0, 0, 0); setR(P.hipR, 0, 0, 0);
  setR(P.kneeL, 0, 0, 0); setR(P.kneeR, 0, 0, 0);
  for (const k in rig.props) { const p = rig.props[k]; if (p.isVisible) { p.isVisible = false; p.getChildMeshes().forEach((c) => (c.isVisible = false)); } }
  const show = (k) => { const p = rig.props[k]; if (!p) return; p.isVisible = true; p.getChildMeshes().forEach((c) => (c.isVisible = true)); };
  rig.bubble.isVisible = false;

  const st = f.st;
  const t = time;
  const fightStance = () => {
    const br = Math.sin(t * 3.4) * 0.035;
    rig.body.position.y = 0.86 + br;
    P.spine.rotation.x = 0.16 + Math.sin(t * 3.4) * 0.04; P.spine.rotation.y = 0.25;
    P.neck.rotation.y = -0.2;
    setR(P.shL, -0.9, 0, 0.35); setR(P.elL, -1.5, 0, 0);
    setR(P.shR, -0.7, 0, -0.3); setR(P.elR, -1.7, 0, 0);
    P.hipL.rotation.x = -0.15; P.kneeL.rotation.x = 0.3;
    P.hipR.rotation.x = 0.15; P.kneeR.rotation.x = 0.2;
    P.hipL.rotation.z = 0.08; P.hipR.rotation.z = -0.08;
  };

  if (f.held) show(f.held.type === 'pitchbook' ? 'heldBook' : 'heldStapler');

  if (st === 'squat' || st === 'lag') {
    // crouch: anticipation before a jump, impact after a landing
    rig.body.position.y = st === 'squat' ? 0.66 : 0.72;
    P.spine.rotation.x = 0.45; P.neck.rotation.x = -0.25;
    P.hipL.rotation.x = -1.1; P.kneeL.rotation.x = 1.7; P.hipR.rotation.x = -0.7; P.kneeR.rotation.x = 1.5;
    setR(P.shL, 0.3, 0, 0.5); setR(P.shR, 0.3, 0, -0.5); P.elL.rotation.x = -0.6; P.elR.rotation.x = -0.6;
    return;
  }
  if (st === 'dodge' || st === 'spot') {
    // tuck and turn sideways, slightly see-through (sold by the blink in the renderer)
    const k = Math.min(1, f.dT / 6);
    rig.body.rotation.y = (st === 'spot' ? 1.3 : 0.9) * k * (f.dT < 18 ? 1 : 0);
    P.spine.rotation.x = 0.5 * k; P.neck.rotation.x = 0.3 * k;
    P.hipL.rotation.x = -1.2 * k; P.kneeL.rotation.x = 1.8 * k; P.hipR.rotation.x = -0.9 * k; P.kneeR.rotation.x = 1.6 * k;
    setR(P.shL, -0.6, 0, 0.9 * k); setR(P.shR, -0.6, 0, -0.9 * k); P.elL.rotation.x = -1.6; P.elR.rotation.x = -1.6;
    if (st === 'dodge') rig.body.position.y = 0.92;
    return;
  }
  if (st === 'roll') {
    rig.body.position.y = 0.55;
    rig.body.rotation.x = -(f.dT / 20) * Math.PI * 2;
    P.hipL.rotation.x = -1.6; P.kneeL.rotation.x = 2.0; P.hipR.rotation.x = -1.6; P.kneeR.rotation.x = 2.0;
    setR(P.shL, -1.2, 0, 0.3); setR(P.shR, -1.2, 0, -0.3); P.elL.rotation.x = -1.8; P.elR.rotation.x = -1.8;
    P.spine.rotation.x = 0.8;
    return;
  }
  if (st === 'idle' || st === 'charge' && false) {
    if (f.taunt > 0) return tauntPose(rig, f, t, show);
    fightStance();
    return;
  }
  if (st === 'run') {
    const sp = 11;
    const c = Math.sin(t * sp), c2 = Math.cos(t * sp);
    rig.body.position.y = 0.9 + Math.abs(c2) * 0.06;
    P.spine.rotation.x = 0.28;
    P.hipL.rotation.x = c * 0.9; P.hipR.rotation.x = -c * 0.9;
    P.kneeL.rotation.x = Math.max(0, -c) * 1.2 + 0.2; P.kneeR.rotation.x = Math.max(0, c) * 1.2 + 0.2;
    P.shL.rotation.x = -c * 0.9; P.shR.rotation.x = c * 0.9;
    P.elL.rotation.x = -1.2; P.elR.rotation.x = -1.2;
    P.shL.rotation.z = 0.2; P.shR.rotation.z = -0.2;
    return;
  }
  if (st === 'air') {
    const up = f.vy + f.ly > 0;
    P.spine.rotation.x = up ? -0.1 : 0.15;
    P.hipL.rotation.x = -0.9; P.kneeL.rotation.x = 1.4;
    P.hipR.rotation.x = up ? 0.2 : -0.3; P.kneeR.rotation.x = up ? 0.4 : 0.9;
    setR(P.shL, -0.4, 0, 0.9); setR(P.shR, -0.4, 0, -0.9);
    P.elL.rotation.x = -0.6; P.elR.rotation.x = -0.6;
    if (f.helpless) { rig.body.rotation.x = Math.sin(t * 6) * 0.1; P.neck.rotation.x = 0.3; }
    return;
  }
  if (st === 'ledge') {
    rig.body.position.y = 0.6;
    setR(P.shL, -2.9, 0, 0.1); setR(P.shR, -2.9, 0, -0.1);
    P.hipL.rotation.x = 0.2 + Math.sin(t * 4) * 0.2; P.hipR.rotation.x = -Math.sin(t * 4) * 0.2;
    return;
  }
  if (st === 'hurt' || st === 'grabbed') {
    const sp = Math.abs(f.lx) + Math.abs(f.ly) + Math.abs(f.lz);
    if (sp > 9 && st === 'hurt') {
      // tumble
      rig.body.rotation.x = t * 12;
      setR(P.shL, -2.5, 0, 0.6); setR(P.shR, -2.5, 0, -0.6);
      P.hipL.rotation.x = -1.2; P.hipR.rotation.x = 0.6; P.kneeL.rotation.x = 1.4;
    } else {
      P.spine.rotation.x = -0.35; P.neck.rotation.x = -0.4;
      setR(P.shL, -0.5, 0, 1.2); setR(P.shR, -0.5, 0, -1.2);
      P.hipL.rotation.x = 0.3; P.hipR.rotation.x = -0.2;
      rig.body.position.z = -0.05;
    }
    return;
  }
  if (st === 'shield') {
    fightStance();
    setR(P.shL, -1.4, 0.5, 0); setR(P.shR, -1.4, -0.5, 0);
    P.elL.rotation.x = -1.6; P.elR.rotation.x = -1.6;
    rig.bubble.isVisible = true;
    const s = 0.55 + (f.shieldHP / 100) * 0.5;
    rig.bubble.scaling.copyFromFloats(s, s, s);
    return;
  }
  if (st === 'dizzy') {
    rig.body.rotation.z = Math.sin(t * 5) * 0.2;
    P.neck.rotation.z = Math.sin(t * 5 + 1) * 0.4;
    setR(P.shL, 0, 0, 0.3); setR(P.shR, 0, 0, -0.3);
    return;
  }
  if (st === 'charge' && f.smashId === 'upsmash') {
    rig.body.position.x = Math.sin(t * 60) * 0.03 * Math.min(1, f.charge / 30);
    rig.body.position.y = 0.72;
    P.spine.rotation.x = 0.5; P.hipL.rotation.x = -1.0; P.kneeL.rotation.x = 1.5; P.hipR.rotation.x = -0.6; P.kneeR.rotation.x = 1.2;
    setR(P.shL, 0.4, 0, 0.3); setR(P.shR, 0.4, 0, -0.3); P.elL.rotation.x = -0.4; P.elR.rotation.x = -0.4;
    return;
  }
  if (st === 'charge' && f.smashId === 'dsmash') {
    rig.body.position.x = Math.sin(t * 60) * 0.03 * Math.min(1, f.charge / 30);
    rig.body.position.y = 0.7; rig.body.rotation.y = -0.6;
    P.spine.rotation.x = 0.35; P.hipL.rotation.x = -1.0; P.kneeL.rotation.x = 1.4; P.hipR.rotation.x = 0.4; P.kneeR.rotation.x = 0.9;
    setR(P.shL, -1.2, 0, 1.0); setR(P.shR, -1.2, 0, -1.0);
    return;
  }
  if (st === 'charge') {
    const shake = Math.sin(t * 60) * 0.03 * Math.min(1, f.charge / 30);
    rig.body.position.x = shake;
    P.spine.rotation.x = -0.25; P.spine.rotation.y = 0.6;
    if (f.char === 'SBH') { setR(P.shR, -2.6, 0, -0.3); P.elR.rotation.x = -0.4; setR(P.shL, -2.4, 0, 0.3); show('paper'); }
    else { setR(P.shR, -2.2, 0, -0.2); P.elR.rotation.x = -0.6; setR(P.shL, -2.2, 0, 0.2); show('beam'); rig.props.beam.rotation.x = -1.2; }
    P.hipL.rotation.x = -0.4; P.kneeL.rotation.x = 0.6; P.hipR.rotation.x = 0.4; P.kneeR.rotation.x = 0.2;
    rig.body.position.y = 0.82;
    return;
  }
  if (st === 'attack' && f.move) {
    attackPose(rig, f, t, show);
    return;
  }
  fightStance();
}

function tauntPose(rig, f, t, show) {
  const P = rig.parts;
  if (f.char === 'SBH') {
    show('wine');
    setR(P.shR, -1.4, 0.4, 0); P.elR.rotation.x = -1.6 + Math.sin(t * 6) * 0.2;
    P.neck.rotation.x = 0.2; P.spine.rotation.z = Math.sin(t * 2) * 0.05;
  } else {
    setR(P.shR, -1.2, -0.6, 0); P.elR.rotation.x = -1.8;
    P.spine.rotation.x = -0.1; P.neck.rotation.x = -0.2;
  }
}

function attackPose(rig, f, t, show) {
  const P = rig.parts;
  const m = f.move;
  const { ph, t: k } = phases(m, f.mf);
  const w = ph === 'wind' ? ease(k) : ph === 'hit' ? 1 : 1 - ease(k);
  const anim = m.anim;
  const isS = f.char === 'SBH';
  // base stance
  rig.body.position.y = 0.88;
  P.spine.rotation.x = 0.1;
  P.hipL.rotation.x = -0.2; P.kneeL.rotation.x = 0.3; P.hipR.rotation.x = 0.25; P.kneeR.rotation.x = 0.2;
  setR(P.shL, -0.8, 0, 0.3); P.elL.rotation.x = -1.4;
  const fwd = ph === 'wind' ? -k * 0.5 : ph === 'hit' ? 1 : 1 - k;
  switch (anim) {
    case 'jab':
      setR(P.shR, lerp(-0.6, -1.6, fwd), 0, -0.1); P.elR.rotation.x = lerp(-1.7, -0.1, fwd);
      P.spine.rotation.y = -0.4 * fwd;
      break;
    case 'jab2':
      setR(P.shL, lerp(-0.6, -1.6, fwd), 0, 0.1); P.elL.rotation.x = lerp(-1.7, -0.1, fwd);
      P.spine.rotation.y = 0.4 * fwd;
      setR(P.shR, -0.8, 0, -0.3); P.elR.rotation.x = -1.5;
      break;
    case 'jab3':
      setR(P.shL, lerp(-0.6, -1.55, fwd), 0, 0); setR(P.shR, lerp(-0.6, -1.55, fwd), 0, 0);
      P.elL.rotation.x = lerp(-1.7, -0.05, fwd); P.elR.rotation.x = lerp(-1.7, -0.05, fwd);
      P.spine.rotation.x = 0.1 + 0.25 * fwd;
      break;
    case 'swipe': case 'whip': {
      const sweep = ph === 'wind' ? -1.2 * k : ph === 'hit' ? lerp(-1.2, 1.0, k) : 1.0;
      setR(P.shR, -1.5, sweep, -0.1); P.elR.rotation.x = -0.15;
      P.spine.rotation.y = sweep * 0.4;
      if (ph !== 'wind') show(anim === 'swipe' ? 'laptop' : 'tape');
      break;
    }
    case 'smash': {
      // overhead newspaper slam
      show('paper');
      const a = ph === 'wind' ? -2.8 : ph === 'hit' ? lerp(-2.8, -0.9, Math.min(1, k * 2)) : -0.9;
      setR(P.shR, a, 0, -0.2); setR(P.shL, a, 0, 0.2); P.elR.rotation.x = -0.2; P.elL.rotation.x = -0.2;
      P.spine.rotation.x = ph === 'wind' ? -0.3 : 0.45;
      break;
    }
    case 'beam': {
      show('beam');
      const sweep = ph === 'wind' ? -1.0 : ph === 'hit' ? lerp(-1.0, 0.9, k) : 0.9;
      setR(P.shR, -1.4, sweep, 0); setR(P.shL, -1.4, sweep, 0); P.elR.rotation.x = -0.1; P.elL.rotation.x = -0.3;
      P.spine.rotation.y = sweep * 0.6;
      rig.props.beam.rotation.x = 0;
      break;
    }
    case 'upsmash': case 'column':
      setR(P.shR, lerp(-0.5, -3.0, fwd), 0, -0.2); setR(P.shL, lerp(-0.5, -3.0, fwd), 0, 0.2);
      P.elR.rotation.x = -0.1; P.elL.rotation.x = -0.1;
      rig.body.position.y = 0.88 + 0.15 * fwd;
      P.spine.rotation.x = -0.2 * fwd;
      if (anim === 'column') show('hat');
      break;
    case 'utilt':
      // quick overhead swipe
      setR(P.shR, lerp(-0.4, -3.0, fwd), 0, -0.3); P.elR.rotation.x = lerp(-1.4, -0.2, fwd);
      setR(P.shL, -0.5, 0, 0.4); P.spine.rotation.x = -0.25 * fwd; P.neck.rotation.x = -0.4 * fwd;
      rig.body.position.y = 0.88 + 0.08 * fwd;
      break;
    case 'dtilt':
      // low crouching sweep
      rig.body.position.y = 0.62;
      P.spine.rotation.x = 0.55; P.hipL.rotation.x = -1.2; P.kneeL.rotation.x = 1.8; P.hipR.rotation.x = lerp(-0.4, -1.5, fwd); P.kneeR.rotation.x = lerp(1.4, 0.1, fwd);
      setR(P.shR, lerp(-0.3, -1.3, fwd), 0, -0.4); P.elR.rotation.x = -0.2; setR(P.shL, 0.2, 0, 0.6);
      break;
    case 'dash':
      // shoulder-first lunge
      P.spine.rotation.x = 0.55; P.spine.rotation.y = -0.5;
      setR(P.shR, -1.4, 0.6, -0.2); P.elR.rotation.x = -1.7; setR(P.shL, -0.2, 0, 0.8);
      P.hipL.rotation.x = -1.0; P.kneeL.rotation.x = 1.0; P.hipR.rotation.x = 0.7; P.kneeR.rotation.x = 0.5;
      rig.body.position.y = 0.8;
      break;
    case 'dsmash': {
      rig.body.position.y = 0.66;
      const sw = ph === 'wind' ? -0.8 : ph === 'hit' ? lerp(-0.8, 1.6, k) : 1.6;
      rig.body.rotation.y = sw;
      setR(P.shL, -1.5, 0, 1.4); setR(P.shR, -1.5, 0, -1.4); P.elL.rotation.x = -0.1; P.elR.rotation.x = -0.1;
      P.hipL.rotation.x = -1.1; P.kneeL.rotation.x = 1.5; P.hipR.rotation.x = 0.6; P.kneeR.rotation.x = 0.8;
      P.spine.rotation.x = 0.4;
      break;
    }
    case 'bair': {
      // back kick
      const kk = ph === 'wind' ? 0.2 : ph === 'hit' ? 1 : 1 - k;
      P.hipR.rotation.x = lerp(-0.6, 1.5, kk); P.kneeR.rotation.x = lerp(1.6, 0.1, kk);
      P.hipL.rotation.x = -0.9; P.kneeL.rotation.x = 1.4;
      P.spine.rotation.x = 0.4 * kk; P.neck.rotation.y = 0.6 * kk;
      setR(P.shL, -0.6, 0, 0.9); setR(P.shR, -0.6, 0, -0.9);
      break;
    }
    case 'uair':
      rig.body.rotation.x = ph === 'hit' ? -k * Math.PI : 0;
      setR(P.shR, lerp(-0.5, -3.1, fwd), 0, -0.2); setR(P.shL, lerp(-0.5, -3.1, fwd), 0, 0.2);
      P.hipL.rotation.x = -0.8; P.kneeL.rotation.x = 1.3; P.hipR.rotation.x = -0.3; P.kneeR.rotation.x = 0.6;
      break;
    case 'nair':
      rig.body.rotation.y = ph === 'wind' ? 0 : ph === 'hit' ? k * Math.PI * 2 : 0;
      setR(P.shL, -1.5, 0, 1.4); setR(P.shR, -1.5, 0, -1.4);
      P.hipL.rotation.x = -0.6; P.kneeL.rotation.x = 1.0; P.hipR.rotation.x = 0.4; P.kneeR.rotation.x = 0.6;
      break;
    case 'fair': {
      const a = ph === 'wind' ? -2.6 : ph === 'hit' ? lerp(-2.6, -0.4, k) : -0.4;
      setR(P.shR, a, 0, -0.1); P.elR.rotation.x = -0.1;
      if (!isS) show('wrench');
      P.hipL.rotation.x = -0.9; P.kneeL.rotation.x = 1.3; P.hipR.rotation.x = -0.4; P.kneeR.rotation.x = 1.0;
      break;
    }
    case 'dair':
      P.hipL.rotation.x = ph === 'hit' ? 0.1 : -1.2; P.kneeL.rotation.x = ph === 'hit' ? 0 : 1.6;
      P.hipR.rotation.x = ph === 'hit' ? 0.1 : -1.2; P.kneeR.rotation.x = ph === 'hit' ? 0 : 1.6;
      setR(P.shL, -0.3, 0, 1.4); setR(P.shR, -0.3, 0, -1.4);
      break;
    case 'cast':
      setR(P.shR, lerp(-0.8, -1.6, fwd), 0, 0); P.elR.rotation.x = lerp(-1.4, 0, fwd);
      setR(P.shL, -1.2, 0.3, 0); P.elL.rotation.x = -1.6;
      P.spine.rotation.y = -0.2 * fwd;
      break;
    case 'throw':
      setR(P.shR, ph === 'wind' ? -2.8 : -1.2, 0, -0.2); P.elR.rotation.x = ph === 'wind' ? -1.2 : -0.1;
      P.spine.rotation.y = ph === 'wind' ? 0.5 : -0.4; P.spine.rotation.x = ph === 'wind' ? -0.1 : 0.3;
      break;
    case 'upB': case 'crane':
      setR(P.shR, -3.0, 0, -0.1); setR(P.shL, -3.0, 0, 0.1); P.elR.rotation.x = -0.1; P.elL.rotation.x = -0.1;
      P.hipL.rotation.x = -0.2; P.hipR.rotation.x = 0.2; P.kneeL.rotation.x = 0.5;
      if (anim === 'upB') rig.body.rotation.y = f.mf * 0.5;
      break;
    case 'counter':
      show('pad');
      setR(P.shL, -1.6, 0.4, 0); P.elL.rotation.x = -1.2;
      setR(P.shR, -1.2, -0.3, 0); P.elR.rotation.x = -1.6;
      P.neck.rotation.x = 0.25;
      break;
    case 'build': case 'bowl':
      rig.body.position.y = 0.7;
      P.hipL.rotation.x = -1.0; P.kneeL.rotation.x = 1.6; P.hipR.rotation.x = 0.4; P.kneeR.rotation.x = 1.2;
      setR(P.shR, -1.3, 0, 0); P.elR.rotation.x = -0.2; setR(P.shL, -1.3, 0, 0); P.elL.rotation.x = -0.2;
      P.spine.rotation.x = 0.4;
      break;
    case 'grab':
      setR(P.shR, -1.5, -0.2, 0); setR(P.shL, -1.5, 0.2, 0); P.elR.rotation.x = -0.3; P.elL.rotation.x = -0.3;
      P.spine.rotation.x = 0.3;
      break;
    case 'super':
      rig.body.position.y = 0.92 + Math.min(1, f.mf / 30) * 0.8;
      setR(P.shR, -0.2, 0, -2.2); setR(P.shL, -0.2, 0, 2.2);
      P.neck.rotation.x = -0.3;
      P.hipL.rotation.x = -0.3; P.kneeL.rotation.x = 0.6;
      break;
    default:
      setR(P.shR, -1.4 * w, 0, -0.2);
  }
}

