// Swing trails: ribbons that follow fast-moving hands and feet during attacks.
import { Mesh, VertexData, StandardMaterial, Color3, Vector3 } from './bjs.js';

const N = 9;
const LIMBS = [['RightForeArm', 'RightHand'], ['LeftForeArm', 'LeftHand'], ['RightLeg', 'RightFoot'], ['LeftLeg', 'LeftFoot']];
const _a = new Vector3(), _b = new Vector3();

export class LimbTrails {
  constructor(scene, hex) {
    this.scene = scene;
    const col = Color3.FromHexString(hex);
    this.rgb = [0.55 + col.r * 0.45, 0.55 + col.g * 0.45, 0.55 + col.b * 0.45];
    const mat = new StandardMaterial('trailMat', scene);
    mat.disableLighting = true; mat.emissiveColor = new Color3(1, 1, 1); mat.backFaceCulling = false;
    mat.alphaMode = 1; // additive
    this.mat = mat;
    this.ribbons = LIMBS.map(() => this.make());
  }
  make() {
    const mesh = new Mesh('trail', this.scene);
    const pos = new Float32Array(N * 2 * 3), colr = new Float32Array(N * 2 * 4), idx = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const vd = new VertexData(); vd.positions = pos; vd.colors = colr; vd.indices = idx;
    vd.applyToMesh(mesh, true);
    mesh.material = this.mat; mesh.hasVertexAlpha = true; mesh.useVertexColors = true; mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true; mesh.setEnabled(false);
    return { mesh, pos, colr, alpha: new Float32Array(N), last: null, live: 0 };
  }
  // hot: trails may appear this frame. ext: how far past the hand/foot each ribbon reaches (per limb).
  update(rig, hot, dt, ext) {
    if (!rig.nodes) return;
    for (let l = 0; l < LIMBS.length; l++) {
      const R = this.ribbons[l];
      const jn = rig.nodes[LIMBS[l][0]], en = rig.nodes[LIMBS[l][1]];
      if (!jn || !en) continue;
      if (!hot && R.live <= 0) { if (R.mesh.isEnabled()) R.mesh.setEnabled(false); R.last = null; continue; }
      en.computeWorldMatrix(true); jn.computeWorldMatrix(true);
      _a.copyFrom(jn.getAbsolutePosition()); _b.copyFrom(en.getAbsolutePosition());
      const dx = _b.x - _a.x, dy = _b.y - _a.y, dz = _b.z - _a.z, L = Math.hypot(dx, dy, dz) || 1;
      const e = ext[l];
      const tx = _b.x + (dx / L) * e, ty = _b.y + (dy / L) * e, tz = _b.z + (dz / L) * e;
      const bx = _b.x - (dx / L) * 0.12, by = _b.y - (dy / L) * 0.12, bz = _b.z - (dz / L) * 0.12;
      let sp = 0;
      if (R.last) sp = Math.hypot(tx - R.last[0], ty - R.last[1], tz - R.last[2]) / Math.max(dt, 1e-3);
      R.last = [tx, ty, tz];
      // shift history back one slot
      R.pos.copyWithin(6, 0, (N - 1) * 6);
      R.alpha.copyWithin(1, 0, N - 1);
      R.pos[0] = bx; R.pos[1] = by; R.pos[2] = bz - 0.05; R.pos[3] = tx; R.pos[4] = ty; R.pos[5] = tz - 0.05;
      R.alpha[0] = hot && sp > 7 ? Math.min(1, (sp - 7) / 8) : 0;
      let live = 0;
      for (let i = 0; i < N; i++) {
        if (i) R.alpha[i] *= 0.74;
        const a = R.alpha[i] * (1 - i / N);
        live = Math.max(live, a);
        const k = i * 8;
        R.colr[k] = this.rgb[0]; R.colr[k + 1] = this.rgb[1]; R.colr[k + 2] = this.rgb[2]; R.colr[k + 3] = a * 0.15;
        R.colr[k + 4] = 1; R.colr[k + 5] = 1; R.colr[k + 6] = 1; R.colr[k + 7] = a * 0.85;
      }
      R.live = live > 0.02 ? 1 : 0;
      if (R.live) {
        R.mesh.setEnabled(true);
        R.mesh.updateVerticesData('position', R.pos); R.mesh.updateVerticesData('color', R.colr);
      } else if (R.mesh.isEnabled()) R.mesh.setEnabled(false);
    }
  }
  dispose() { for (const R of this.ribbons) R.mesh.dispose(); }
}
