// The builder that lays out the city from Blender-made pieces. Pieces are
// pushed through a transform stack and merged into two meshes per district:
// the bodies of buildings, and the fine detail that only shows near by. All
// of it wears one texture sheet, so a district is one or two draw calls.
// Solid pieces register true collision shapes as they go, and builders mark
// grip anchors (where the tail can catch) and roofs (which can burn).

import { FAR } from '../render/farshade.js';
import * as THREE from 'three';
import { assets, tiles } from './assets.js';
import { meshSolid, solidOf } from './solid.js';

const CHUNK = 180, DETAIL_CHUNK = 90;
// Pieces small enough to leave out of the far skyline.
const ORNAMENT = new Set(['jharokha', 'balcony', 'finial', 'crownpot', 'chhatri_legs', 'chhatri_top', 'chhatri_top_white', 'post', 'arch', 'merlon', 'corbel', 'gem']);
// Too light to stop him: cloth, flowers, and what is only laid on a wall.
const SOFT = new Set(['garland', 'pennant', 'gem', 'corbel', 'flame', 'lantern', 'dome_d']);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const _n = new THREE.Matrix3();
const _v = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _nn = new THREE.Vector3();
const WHITE = new THREE.Color(1, 1, 1);

/** A fixed random byte (0-127) for the room behind a window. */
let dark = false; // no lamp behind these screens
function room(x, y, z) {
  if (dark) return 126;
  const h = Math.sin(Math.round(x) * 12.99 + Math.round(y) * 37.72 + Math.round(z) * 78.23) * 43758.55;
  return (h - Math.floor(h)) * 127;
}

/** A growing merged mesh. */
class Batch {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.I = []; this.n = 0; }

  build(material) {
    const g = new THREE.BufferGeometry();
    const cat = (A, T, size, norm) => {
      let len = 0;
      for (const a of A) len += a.length;
      const out = new T(len);
      let o = 0;
      for (const a of A) { out.set(a, o); o += a.length; }
      return new THREE.BufferAttribute(out, size, norm);
    };
    g.setAttribute('position', cat(this.P, Float32Array, 3));
    // The spare byte beside each normal says whether a room is lit.
    const nb = new THREE.InterleavedBuffer(cat(this.N, Int8Array, 4).array, 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true));
    g.setAttribute('room', new THREE.InterleavedBufferAttribute(nb, 1, 3, true));
    g.setAttribute('uv', cat(this.U, Uint16Array, 2, true));
    g.setAttribute('color', cat(this.C, Uint8Array, 4, true));
    g.setIndex(cat(this.I, Uint32Array, 1));
    g.computeBoundingSphere();
    this.P = this.N = this.U = this.C = this.I = null;
    const mesh = new THREE.Mesh(g, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

export class Kit {
  constructor(materials, collider) {
    this.mats = materials;
    this.collider = collider;
    this.chunks = new Map();
    this.stack = [new THREE.Matrix4()];
    this.anchors = [];
    this.roofs = [];
    this.lamps = [];
    this.loose = []; this.hung = []; // what is not built in (loose.js)
    this.glows = []; // lamps whose light falls on what is round them, indoors
    this.chunkKey = '0,0';
    this.region = ''; // 'far': of the mainland, not drawn from across the sea
    this.detailMeshes = [];
    this.bodies = []; // districts, with a short list of triangles for far off
  }

  get top() { return this.stack[this.stack.length - 1]; }

  /** Start a building at world (x, z): picks the district it merges into. */
  site(x, z) {
    this.chunkKey = `${this.region} ${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    this.detailKey = `d${Math.floor(x / DETAIL_CHUNK)},${Math.floor(z / DETAIL_CHUNK)}`;
  }

  /** Start on the inside of a house: drawn only from near by. */
  inside(name) { this.chunkKey = this.detailKey = `in ${name}`; }

  /** Whether what follows is lit from behind (windows are, screens in a room are not). */
  unlit(on) { dark = on; }

  /** Lamplight, indoors: how bright it is. */
  glow(x, y, z, power) { const p = this.world(x, y, z), g = { x: p.x, y: p.y, z: p.z, power, dim: 1, ph: Math.random() * 40 }; this.glows.push(g); return g; }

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

  batch(layer) {
    const key = layer === 'body' ? this.chunkKey : this.detailKey;
    let c = this.chunks.get(key);
    if (!c) this.chunks.set(key, (c = new Map()));
    let b = c.get(layer);
    if (!b) c.set(layer, (b = new Batch()));
    return b;
  }

  /**
   * Stand a modelled piece at local (x, y, z), stretched to (w, h, d).
   * o: { yaw, rx, rz, tint, detail (near only), cloth, soft }. Pieces face
   * +Z. Unless soft, what is drawn is what he touches, triangle for triangle.
   */
  part(name, x, y, z, w = 1, h = w, d = w, o = {}) {
    const g = assets.parts.get(name);
    if (!g) throw new Error(`No part "${name}"`);
    _q.setFromEuler(_e.set(o.rx ?? 0, o.yaw ?? 0, o.rz ?? 0));
    _m.compose(_p.set(x, y, z), _q, _s.set(w, h, d));
    _m.premultiply(this.top);
    _n.getNormalMatrix(_m);
    const pos = g.attributes.position.array, nor = g.attributes.normal.array, uv = g.attributes.uv.array, ao = g.attributes.color;
    const n = pos.length / 3;
    const P = new Float32Array(n * 3), N = new Int8Array(n * 4), U = new Uint16Array(n * 2), C = new Uint8Array(n * 4);
    const t = o.tint ?? WHITE;
    const r = t.r * 255, gr = t.g * 255, bl = t.b * 255;
    const lit = room(_m.elements[12], _m.elements[13], _m.elements[14]);
    for (let i = 0; i < n; i++) {
      _v.fromArray(pos, i * 3).applyMatrix4(_m).toArray(P, i * 3);
      _v.fromArray(nor, i * 3).applyMatrix3(_n).normalize();
      N[i * 4] = _v.x * 127; N[i * 4 + 1] = _v.y * 127; N[i * 4 + 2] = _v.z * 127; N[i * 4 + 3] = lit;
      U[i * 2] = uv[i * 2] * 65535; U[i * 2 + 1] = uv[i * 2 + 1] * 65535;
      C[i * 4] = r; C[i * 4 + 1] = gr; C[i * 4 + 2] = bl; C[i * 4 + 3] = ao.getX(i) * 255;
    }
    if (!o.soft && !o.cloth && !SOFT.has(name) && !o.rx && !o.rz) {
      const e = _m.elements;
      this.collider.addMesh(solidOf(name, g), e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]), Math.atan2(-e[2], e[0]), o.tag ?? 'carved');
    }
    const b = this.batch(o.cloth ? 'cloth' : o.detail ? 'detail' : ORNAMENT.has(name) ? 'mid' : 'body');
    const idx = g.index.array, I = new Uint32Array(idx.length);
    for (let i = 0; i < idx.length; i++) I[i] = idx[i] + b.n;
    b.P.push(P); b.N.push(N); b.U.push(U); b.C.push(C); b.I.push(I);
    b.n += n;
  }

  /** Something that stands there by its own weight, and can be moved. o: { yaw, lamp, glow, flame }. */
  stand(name, x, y, z, w = 1, h = w, d = w, o = {}) {
    this.loose.push({ name, at: this.world(x, y, z), s: new THREE.Vector3(w, h, d), yaw: (o.yaw ?? 0) + this.yaw(), lamp: o.lamp, glow: o.glow, flame: o.flame ?? 0 });
  }

  /**
   * A flat four-sided face wearing a sheet tile, corners counter-clockwise
   * from the lower left. aoLow darkens its foot.
   */
  face(a, b, c, d, tile, tint = WHITE, aoLow = 1, aoTop = 1, detail = false) {
    const T = tiles[tile];
    if (!T) throw new Error(`No tile "${tile}"`);
    const q = this.batch(detail ? 'detail' : 'body');
    const P = new Float32Array(12);
    a.toArray(P, 0); b.toArray(P, 3); c.toArray(P, 6); d.toArray(P, 9);
    _nn.crossVectors(_v.subVectors(b, a), _p.subVectors(d, a)).normalize();
    const N = new Int8Array(16), C = new Uint8Array(16);
    const lit = room(a.x + c.x, a.y + c.y, a.z + c.z);
    for (let i = 0; i < 4; i++) {
      N[i * 4] = _nn.x * 127; N[i * 4 + 1] = _nn.y * 127; N[i * 4 + 2] = _nn.z * 127; N[i * 4 + 3] = lit;
      C[i * 4] = tint.r * 255; C[i * 4 + 1] = tint.g * 255; C[i * 4 + 2] = tint.b * 255; C[i * 4 + 3] = (i < 2 ? aoLow : aoTop) * 255;
    }
    const u0 = T[0] * 65535, v0 = T[1] * 65535, u1 = T[2] * 65535, v1 = T[3] * 65535;
    const U = new Uint16Array([u0, v1, u1, v1, u1, v0, u0, v0]);
    q.P.push(P); q.N.push(N); q.U.push(U); q.C.push(C);
    q.I.push(new Uint32Array([q.n, q.n + 1, q.n + 2, q.n, q.n + 2, q.n + 3]));
    q.n += 4;
  }

  /** A rectangle spanned from local corner `o` along `u` and `v` vectors, tiled
   * nu by nv. pick(i, j) may choose the tile. */
  sheet(ox, oy, oz, ux, uy, uz, vx, vy, vz, nu, nv, tile, tint, ao0 = 1, ao1 = 1, detail = false) {
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const s0 = i / nu, s1 = (i + 1) / nu, t0 = j / nv, t1 = (j + 1) / nv;
      const at = (s, t, out) => this.world(ox + ux * s + vx * t, oy + uy * s + vy * t, oz + uz * s + vz * t, out);
      const f0 = ao0 + (ao1 - ao0) * t0, f1 = ao0 + (ao1 - ao0) * t1;
      const name = typeof tile === 'function' ? tile(i, j, nu, nv) : tile;
      if (name) this.face(at(s0, t0, _a), at(s1, t0, _b), at(s1, t1, _c), at(s0, t1, _d), name, tint, f0, f1, detail); // no name: left open
    }
  }

  /**
   * Walls of a box centred at local (x, z) standing on y: tiles(side, i, n, j)
   * names each bay; sides are 0 front (+Z), 1 right, 2 back, 3 left.
   */
  walls(x, y, z, w, h, d, tile, tint, { bay = 4.6, rows = 1, ao0 = 0.75, ao1 = 1 } = {}) {
    const nw = Math.max(1, Math.round(w / bay)), nd = Math.max(1, Math.round(d / bay));
    const f = (side, n) => (typeof tile === 'function' ? (i, j) => tile(side, i, n, j) : tile);
    this.sheet(x - w / 2, y, z + d / 2, w, 0, 0, 0, h, 0, nw, rows, f(0, nw), tint, ao0, ao1);
    this.sheet(x + w / 2, y, z + d / 2, 0, 0, -d, 0, h, 0, nd, rows, f(1, nd), tint, ao0, ao1);
    this.sheet(x + w / 2, y, z - d / 2, -w, 0, 0, 0, h, 0, nw, rows, f(2, nw), tint, ao0, ao1);
    this.sheet(x - w / 2, y, z - d / 2, 0, 0, d, 0, h, 0, nd, rows, f(3, nd), tint, ao0, ao1);
  }

  /** The flat top of a box. */
  floor(x, y, z, w, d, tile, tint, size = 4.6) {
    this.sheet(x - w / 2, y, z + d / 2, w, 0, 0, 0, 0, -d, Math.max(1, Math.round(w / size)), Math.max(1, Math.round(d / size)), tile, tint);
  }

  /** A plain solid block, centred at local (x, y, z): one tile on its sides,
   * another on top. */
  box(tile, tint, x, y, z, w, h, d, { solid = true, tag = null, topTile = null, bay = null, under = false } = {}) {
    const T = tiles[tile];
    const b = bay ?? Math.max(T[4], 1);
    this.walls(x, y - h / 2, z, w, h, d, tile, tint, { bay: b, rows: Math.max(1, Math.round(h / T[5])), ao0: 0.9 });
    this.floor(x, y + h / 2, z, w, d, topTile ?? tile, tint, topTile ? tiles[topTile][4] : b);
    if (under) this.sheet(x - w / 2, y - h / 2, z - d / 2, w, 0, 0, 0, 0, d, 1, 1, 'plaster', tint, 0.6, 0.6);
    if (solid) this.solid(x, y, z, w, h, d, tag);
  }

  /** A moulding standing `out` from the walls of a box: a cornice. */
  band(tile, tint, x, y, z, w, d, h, out, { topTile = 'marble', under = true } = {}) {
    const W = w + out * 2, D = d + out * 2;
    if (out > 0.12) for (const s of [-1, 1]) {
      this.solid(x, y + h / 2, z + s * (d + out) / 2, W, h, out);
      this.solid(x + s * (w + out) / 2, y + h / 2, z, out, h, d);
    }
    this.walls(x, y, z, W, h, D, tile, tint, { ao0: 1 });
    // The front and back run the full width; the sides fit between them.
    const ring = (yy, up, tl) => {
      for (const [ox, oz, ux, uz, vx, vz, n] of [
        [-W / 2, D / 2, W, 0, 0, -out, W], [W / 2, d / 2, 0, -d, -out, 0, d], [W / 2, -D / 2, -W, 0, 0, out, W], [-W / 2, -d / 2, 0, d, out, 0, d]]) {
        const k = Math.max(1, Math.round(n / 9));
        if (up) this.sheet(x + ox, yy, z + oz, ux, 0, uz, vx, 0, vz, k, 1, tl, tint);
        else this.sheet(x + ox + vx, yy, z + oz + vz, ux, 0, uz, -vx, 0, -vz, k, 1, tl, tint, 0.55, 0.85);
      }
    };
    if (topTile) ring(y + h, true, topTile); // null: a floor laid over it covers the ledge
    if (under) ring(y, false, 'plaster');
  }

  /**
   * A length of ring wall about local (0, 0), from angle a0 to a1, its ends cut
   * on the radius so that one length meets the next edge to edge (straight
   * blocks laid in a ring overlap, and their tops flicker). `r` is its middle,
   * `t` its thickness; tiles: { out, inn, top, end, under }.
   */
  arc(r, t, a0, a1, y, h, tile, tint = WHITE, { bays = 1, rows = 1, ao0 = 0.85, ao1 = 1, inner = true, solid = null } = {}) {
    const at = (rr, a, yy, out) => this.world(Math.cos(a) * rr, yy, Math.sin(a) * rr, out);
    const R1 = r + t / 2, R0 = r - t / 2;
    // The face of a chord, bay by bay: straight between its two ends.
    const wall = (rr, from, to, name) => {
      const x0 = Math.cos(from) * rr, z0 = Math.sin(from) * rr;
      this.sheet(x0, y, z0, Math.cos(to) * rr - x0, 0, Math.sin(to) * rr - z0, 0, h, 0, bays, rows, name, tint, ao0, ao1);
    };
    if (tile.out) wall(R1, a1, a0, tile.out);
    if (tile.inn && inner) wall(R0, a0, a1, tile.inn);
    const flat = (yy, name, up, lo, hi, f) => {
      for (let i = 0; i < bays; i++) {
        const p = [[lo, i], [lo, i + 1], [hi, i], [hi, i + 1]].map(([rr, j]) => {
          const k = j / bays;
          return this.world(rr * (Math.cos(a0) * (1 - k) + Math.cos(a1) * k), yy, rr * (Math.sin(a0) * (1 - k) + Math.sin(a1) * k), new THREE.Vector3());
        });
        if (up) this.face(p[3], p[2], p[0], p[1], name, tint, f, f);
        else this.face(p[2], p[3], p[1], p[0], name, tint, f, f);
      }
    };
    if (tile.top) flat(y + h, tile.top, true, tile.topFrom ?? R0, R1, 1);
    if (tile.under) flat(y, tile.under, false, tile.topFrom ?? R0, R1, 0.6);
    if (tile.end) for (const [a, s] of [[a0, 1], [a1, 0]]) {
      const p = s ? [at(R1, a, y, _a), at(R0, a, y, _b), at(R0, a, y + h, _c), at(R1, a, y + h, _d)] : [at(R0, a, y, _a), at(R1, a, y, _b), at(R1, a, y + h, _c), at(R0, a, y + h, _d)];
      this.face(...p, tile.end, tint, ao0, ao1);
    }
    if (solid) {
      const am = (a0 + a1) / 2, half = Math.abs(a1 - a0) / 2, len = 2 * R1 * Math.sin(half) + 0.1;
      // (Its faces are chords: straight, and a little inside the ring.)
      const rm = r * Math.cos(half);
      this.push(Math.cos(am) * rm, y + h / 2, Math.sin(am) * rm, -am + Math.PI / 2);
      this.solid(0, 0, 0, len, h, t, solid);
      this.pop();
    }
  }

  /** A cornice along both faces of a ring wall (see `arc`). */
  arcBand(r, t, a0, a1, y, h, out, tile, tint = WHITE, { bays = 1, top = 'marble', end = null } = {}) {
    this.arc(r + t / 2 + out / 2, out, a0, a1, y, h, { out: tile, top, under: 'plaster', end }, tint, { bays, ao0: 1 });
    this.arc(r - t / 2 - out / 2, out, a0, a1, y, h, { inn: tile, top, under: 'plaster', end }, tint, { bays, ao0: 1 });
  }

  /** A sloping tiled canopy round a box. */
  eave(tint, x, y, z, w, d, out, drop, { edge = 'gold', roof = 'roof' } = {}) {
    const W = w + out * 2, D = d + out * 2;
    const sides = [
      [[-W / 2, D / 2], [W / 2, D / 2], [w / 2, d / 2], [-w / 2, d / 2], W], [[W / 2, D / 2], [W / 2, -D / 2], [w / 2, -d / 2], [w / 2, d / 2], D],
      [[W / 2, -D / 2], [-W / 2, -D / 2], [-w / 2, -d / 2], [w / 2, -d / 2], W], [[-W / 2, -D / 2], [-W / 2, D / 2], [-w / 2, d / 2], [-w / 2, -d / 2], D]];
    const P = [], I = [];
    for (const [p, q, r, s, L] of sides) {
      // Solid above and below, and along its edge.
      const n0 = P.length / 3;
      for (const [a, yy] of [[p, -drop], [q, -drop], [r, 0], [s, 0], [p, -drop - 0.22], [q, -drop - 0.22], [r, -0.3], [s, -0.3]]) P.push(a[0], yy, a[1]);
      for (const f of [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [4, 5, 1], [4, 1, 0]]) I.push(...f.map((i) => n0 + i));
      const n = Math.max(1, Math.round(L / 4.6));
      for (let i = 0; i < n; i++) {
        const l = (a, b, t, yy, out2) => this.world(x + a[0] + (b[0] - a[0]) * t, yy, z + a[1] + (b[1] - a[1]) * t, out2);
        const t0 = i / n, t1 = (i + 1) / n;
        this.face(l(p, q, t0, y - drop, _a), l(p, q, t1, y - drop, _b), l(s, r, t1, y, _c), l(s, r, t0, y, _d), roof, tint, 1, 0.8);
        this.face(l(p, q, t0, y - drop - 0.22, _a), l(p, q, t1, y - drop - 0.22, _b), l(p, q, t1, y - drop, _c), l(p, q, t0, y - drop, _d), edge, WHITE);
        this.face(l(s, r, t0, y - 0.3, _a), l(s, r, t1, y - 0.3, _b), l(p, q, t1, y - drop - 0.22, _c), l(p, q, t0, y - drop - 0.22, _d), 'eave', WHITE, 0.5, 0.8);
      }
    }
    const c = this.world(x, y, z);
    this.collider.addMesh(meshSolid(P, I), c.x, c.y, c.z, 1, 1, 1, this.yaw(), 'eave');
  }

  // -- collision ------------------------------------------------------------

  solid(x, y, z, w, h, d, tag = null) {
    const c = this.world(x, y, z);
    return this.collider.add(c.x, c.y, c.z, w / 2, h / 2, d / 2, this.yaw(), tag);
  }

  /** An upright round solid standing on local y. */
  solidCyl(x, y, z, r, h, tag = null) {
    const c = this.world(x, y + h / 2, z);
    return this.collider.addCylinder(c.x, c.y, c.z, r, h / 2, tag);
  }

  /** An onion dome `w` across and `h` high standing on local y. */
  solidDome(x, y, z, w, h, tag = null) {
    // A short drum under a half-ellipsoid, matching the modelled profile.
    this.solidCyl(x, y, z, w * 0.47, h * 0.20, tag);
    const c = this.world(x, y + h * 0.20, z);
    return this.collider.addDome(c.x, c.y, c.z, w * 0.49, h * 0.58, tag);
  }

  // -- places -----------------------------------------------------------------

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

  /** held: it burns in something that is already there. */
  lamp(x, y, z, size = 0.5, held = false) {
    const p = this.world(x, y, z);
    const l = { x: p.x, y: p.y, z: p.z, s: size, held };
    this.lamps.push(l);
    return l;
  }

  /** Merge everything into meshes. */
  build(parent) {
    for (const [key, layers] of this.chunks) {
      for (const [layer, batch] of layers) {
        const mesh = batch.build(this.mats[layer === 'cloth' ? 'cloth' : 'sheet']);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.reach = layer === 'body' ? 0 : layer === 'mid' ? 2.6 : 1;
        if (key.startsWith('in ')) { mesh.userData.inside = true; mesh.castShadow = layer === 'body'; this.detailMeshes.push(mesh); }
        else if (layer !== 'body') this.detailMeshes.push(mesh);
        else {
          if (key.startsWith('far')) { mesh.userData.land = true; this.detailMeshes.push(mesh); }
          this.plain(mesh);
        }
        if (layer === 'body' && !key.startsWith('in ')) mesh.layers.enable(FAR);
        parent.add(mesh);
      }
    }
    this.chunks.clear();
  }

  /** What of a district can still be made out from far off: its large faces.
   * The same corners with a shorter list of triangles, taken up at a distance. */
  plain(mesh) {
    const g = mesh.geometry, P = g.attributes.position.array, I = g.index?.array;
    if (!I) return;
    const far = [];
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 0.9) far.push(I[i], I[i + 1], I[i + 2]);
    }
    if (far.length > I.length * 0.8) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const short = new THREE.BufferAttribute(new I.constructor(far), 1);
    short.onUpload(function () { this.array = null; });
    this.bodies.push({ mesh, near: g.index, far: short });
  }

  /** Show fine detail only in districts near the camera, ornament a little
   * further off. Without `shadows` only the buildings themselves cast one. */
  updateDetail(cam, dist, shadows = true) {
    for (const b of this.bodies) {
      const s = b.mesh.geometry.boundingSphere, d = Math.hypot(cam.x - s.center.x, cam.y - s.center.y, cam.z - s.center.z) - s.radius;
      const want = d > dist * 5 ? b.far : b.near;
      if (b.mesh.geometry.index !== want) b.mesh.geometry.setIndex(want);
    }
    for (const m of this.detailMeshes) {
      const s = m.geometry.boundingSphere;
      if (m.userData.inside) { m.visible = Math.hypot(cam.x - s.center.x, cam.z - s.center.z) < s.radius + 34 && cam.y < s.center.y + 26; continue; }
      if (m.userData.land) { m.visible = Math.hypot(cam.x - s.center.x, cam.z - s.center.z) - s.radius < 2700; continue; }
      m.visible = Math.hypot(cam.x - s.center.x, cam.y - s.center.y, cam.z - s.center.z) - s.radius < dist * m.userData.reach;
      m.castShadow = shadows;
    }
  }
}
