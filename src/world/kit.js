// An immediate-mode builder for architecture. Primitives are pushed through a
// transform stack and merged into one mesh per (district, material), with a
// colour per vertex. Solid pieces register collision boxes as they go, and
// builders mark grip anchors (where the tail can catch) and roofs (which the
// burning tail can set alight).

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CHUNK = 180;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();

const baseCache = new Map();
function base(key, make) {
  let g = baseCache.get(key);
  if (!g) {
    g = make();
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    baseCache.set(key, g);
  }
  return g;
}

export const geo = {
  box: () => base('box', () => new THREE.BoxGeometry(1, 1, 1)),
  cyl: (seg = 12, top = 1, open = false) => base(`cyl${seg}-${top}-${open}`, () => new THREE.CylinderGeometry(0.5 * top, 0.5, 1, seg, 1, open)),
  cone: (seg = 12) => base(`cone${seg}`, () => new THREE.ConeGeometry(0.5, 1, seg, 1)),
  sphere: (w = 12, h = 8) => base(`sph${w}-${h}`, () => new THREE.SphereGeometry(0.5, w, h)),
  ico: (d = 1) => base(`ico${d}`, () => new THREE.IcosahedronGeometry(0.5, d)),
  // Onion dome with a pointed tip, the crown of a palace.
  dome: (seg = 16) => base(`dome${seg}`, () => {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const y = t;
      const r = 0.5 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.82 + 0.25) * (1 - Math.pow(t, 3)) + 0.02;
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, seg);
  }),
  // A kalaśa finial: pot, neck and spike.
  kalasha: () => base('kalasha', () => {
    const pts = [[0.001, 0], [0.32, 0.02], [0.5, 0.18], [0.45, 0.36], [0.2, 0.45], [0.28, 0.52], [0.14, 0.62], [0.1, 0.8], [0.02, 1]].map(([r, y]) => new THREE.Vector2(r, y));
    return new THREE.LatheGeometry(pts, 10);
  }),
  // Stepped shikhara/vimana tier stack, square in plan.
  vimana: (tiers = 5) => base(`vim${tiers}`, () => {
    const parts = [];
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const w = 1 - t * 0.72;
      const g = new THREE.BoxGeometry(w, 1 / tiers * 0.82, w);
      g.translate(0, (i + 0.41) / tiers, 0);
      parts.push(g);
      const lip = new THREE.BoxGeometry(w + 0.06, 1 / tiers * 0.18, w + 0.06);
      lip.translate(0, (i + 0.91) / tiers, 0);
      parts.push(lip);
    }
    return mergeGeometries(parts.map((g) => g.toNonIndexed()));
  }),
  // Barrel-vault śālā roof, the crest of a gate tower.
  barrel: () => base('barrel', () => {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1, false, 0, Math.PI);
    g.rotateZ(Math.PI / 2);
    g.rotateX(Math.PI / 2);
    return g;
  }),
  arch: () => base('arch', () => {
    // A cusped arch lintel: half torus.
    const g = new THREE.TorusGeometry(0.5, 0.08, 6, 16, Math.PI);
    return g;
  }),
};

export class Kit {
  constructor(materials, collider) {
    this.mats = materials;
    this.collider = collider;
    this.chunks = new Map();
    this.stack = [new THREE.Matrix4()];
    this.anchors = [];
    this.roofs = [];
    this.lamps = [];
    this.chunkKey = '0,0';
  }

  get top() { return this.stack[this.stack.length - 1]; }

  /** Start a building at world (x, z): picks the district it merges into. */
  site(x, z) {
    this.chunkKey = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
  }

  push(x = 0, y = 0, z = 0, yaw = 0, sx = 1) {
    _m.makeRotationY(yaw);
    _m.setPosition(x, y, z);
    if (sx !== 1) _m.scale(_s.set(sx, sx, sx));
    this.stack.push(this.top.clone().multiply(_m));
    return this;
  }

  pop() {
    this.stack.pop();
    return this;
  }

  /** World position of a local point under the current transform. */
  world(x, y, z, out = new THREE.Vector3()) {
    return out.set(x, y, z).applyMatrix4(this.top);
  }

  yaw() {
    _e.setFromRotationMatrix(this.top, 'YXZ');
    return _e.y;
  }

  bucket(mat) {
    let c = this.chunks.get(this.chunkKey);
    if (!c) this.chunks.set(this.chunkKey, (c = new Map()));
    let b = c.get(mat);
    if (!b) c.set(mat, (b = []));
    return b;
  }

  /**
   * Place base geometry `g` at local (x,y,z) with size (w,h,d), extra local
   * rotation, colour, material name. Geometry spans y in [-.5,.5] for boxes
   * and cylinders (centred) or [0,1] for lathe shapes (base at origin).
   */
  put(g, mat, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(_p.set(x, y, z), _q, _s.set(w, h, d));
    _m.premultiply(this.top);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const n = pos.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
    _n.getNormalMatrix(_m);
    const col = color.isColor ? color : new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(_m);
      P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z;
      _v.fromBufferAttribute(nor, i).applyMatrix3(_n).normalize();
      N[i * 3] = _v.x; N[i * 3 + 1] = _v.y; N[i * 3 + 2] = _v.z;
      C[i * 3] = col.r; C[i * 3 + 1] = col.g; C[i * 3 + 2] = col.b;
    }
    this.bucket(mat).push({ P, N, C });
  }

  /** Solid box, centred at local (x, y, z). Registers collision (yaw only). */
  box(mat, color, x, y, z, w, h, d, solid = true, tag = null) {
    this.put(geo.box(), mat, color, x, y, z, w, h, d);
    if (solid) this.solid(x, y, z, w, h, d, tag);
  }

  solid(x, y, z, w, h, d, tag = null) {
    const c = this.world(x, y, z);
    return this.collider.add(c.x, c.y, c.z, w / 2, h / 2, d / 2, this.yaw(), tag);
  }

  cyl(mat, color, x, y, z, r, h, seg = 12, solid = true, top = 1) {
    this.put(geo.cyl(seg, top), mat, color, x, y, z, r * 2, h, r * 2);
    if (solid) this.solid(x, y, z, r * 1.7, h, r * 1.7);
  }

  /** Lathe-type shape standing at local (x, y, z). */
  shape(g, mat, color, x, y, z, w, h, d = w) {
    this.put(g, mat, color, x, y, z, w, h, d);
  }

  anchor(x, y, z, kind = 'spire') {
    const p = this.world(x, y, z);
    this.anchors.push({ x: p.x, y: p.y, z: p.z, kind });
  }

  roof(x, y, z, w, d, name) {
    const p = this.world(x, y, z);
    const r = { x: p.x, y: p.y, z: p.z, w, d, yaw: this.yaw(), name, burning: 0, id: this.roofs.length };
    this.roofs.push(r);
    return r;
  }

  lamp(x, y, z, size = 0.5) {
    const p = this.world(x, y, z);
    this.lamps.push({ x: p.x, y: p.y, z: p.z, s: size });
  }

  /** Merge everything into meshes. */
  build(parent) {
    for (const [, mats] of this.chunks) {
      for (const [mat, list] of mats) {
        let total = 0;
        for (const it of list) total += it.P.length;
        const P = new Float32Array(total), N = new Float32Array(total), C = new Float32Array(total);
        let o = 0;
        for (const it of list) {
          P.set(it.P, o); N.set(it.N, o); C.set(it.C, o);
          o += it.P.length;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(P, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        g.setAttribute('color', new THREE.BufferAttribute(C, 3));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, this.mats[mat]);
        mesh.castShadow = mat !== 'lamp';
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        parent.add(mesh);
      }
    }
    this.chunks.clear();
  }
}
