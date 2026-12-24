// Grass he wades through: single blades, only close about the camera, standing
// on the painted turf and taking its colour. Beyond, the turf itself is enough.
// Small squares of land each have their own blades, always the same ones; as
// he goes, squares fallen behind are sown again ahead.

import * as THREE from 'three';
import { smoothstep } from '../core/math.js';
import { heightAt, landAt } from './terrain.js';
import { paint } from '../render/paint.js';

const CELL = 3;
const BLADES = 15;

/** A hand's breadth of turf: fifteen blades, each bent its own way. */
function clump() {
  const pos = [], nor = [], col = [], idx = [];
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < BLADES; b++) {
    const a = r() * 6.283, d = 0.30 * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const face = r() * 6.283, w = 0.010 + r() * 0.008, h = 0.55 + r() * 0.45, bend = 0.12 + r() * 0.42;
    const sx = Math.cos(face), sz = Math.sin(face), base = pos.length / 3;
    const tone = 0.85 + r() * 0.3, dry = r() < 0.16 ? 1 : 0;
    // Two widths and a point.
    for (const [t, k] of [[0, 1], [0.55, 0.85]]) for (const s of [-1, 1]) {
      pos.push(x + sx * w * k * s - sz * bend * h * t * t, h * t, z + sz * w * k * s + sx * bend * h * t * t);
    }
    pos.push(x - sz * bend * h, h * (1 - bend * 0.3), z + sx * bend * h);
    for (let i = 0; i < 5; i++) {
      const t = [0, 0, 0.55, 0.55, 1][i], k = (0.5 + 0.62 * t) * tone;
      nor.push(-sz * 0.3, 1, sx * 0.3);
      col.push(k * (1 + 0.55 * dry + 0.12 * t), k * (1 + 0.12 * dry), k * (1 - 0.1 * dry - 0.10 * t));
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

const rand = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export class Meadow {
  /** clear(x, z): where it is kept down; floor(x, z, y): the height of anything built there. */
  constructor(clear, floor, { reach = 20, each = 34 } = {}) {
    this.clear = clear; this.floor = floor;
    this.each = each;
    this.R = Math.ceil(reach / CELL);
    this.uReach = { value: reach };
    const cells = [];
    for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) if (Math.hypot(i, j) <= this.R + 0.3) cells.push([i, j]);
    cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    this.around = cells;
    this.free = cells.map((_, k) => k);
    this.at = new Map();
    const mat = paint(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { surface: 'blade', reach: this.uReach });
    const im = (this.mesh = new THREE.InstancedMesh(clump(), mat, each * cells.length));
    im.instanceMatrix.array.fill(0);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.setColorAt(0, new THREE.Color(1, 1, 1));
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.receiveShadow = true;
  }

  fill(i, j, slot) {
    const r = rand((i * 73856093) ^ (j * 83492791)), n = this.each, im = this.mesh, M = im.instanceMatrix.array, C = im.instanceColor.array;
    M.fill(0, slot * n * 16, (slot + 1) * n * 16);
    im.instanceMatrix.addUpdateRange(slot * n * 16, n * 16);
    im.instanceColor.addUpdateRange(slot * n * 3, n * 3);
    im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true;
    const mx = (i + 0.5) * CELL, mz = (j + 0.5) * CELL;
    if (heightAt(mx, mz) < 1) return;
    for (let k = 0; k < n; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, u = r(), yaw = r() * 6.283, v = r();
      const h = heightAt(x, z);
      if (h < 1.3) continue;
      // Trodden ground keeps a short nap, and under a floor there is none.
      const worn = this.clear(x, z);
      if (worn && (z > -4100 || this.floor(x, z, h + 1.2) > h - 0.3)) continue;
      const L = landAt(x, z);
      if (L.paved > 0) continue;
      const grass = smoothstep(0.45, 0.85, 1 - L.rock - L.scree - L.sand);
      if (u > grass * (0.80 + 0.5 * L.drift)) continue;
      // It lies along the slope; deeper where the drifts are, and in the shade.
      const e = 0.3, gx = (heightAt(x + e, z) - h) / e, gz = (heightAt(x, z + e) - h) / e;
      const s = 0.85 + 0.4 * v, tall = (0.12 + 0.12 * v + 0.24 * L.drift * L.drift) * (worn ? 0.30 : L.garden ? 0.7 : 1);
      const c = Math.cos(yaw) * s, sn = Math.sin(yaw) * s, o = (slot * n + k) * 16, q = (slot * n + k) * 3;
      M[o] = c; M[o + 1] = c * gx - sn * gz; M[o + 2] = -sn; M[o + 5] = tall; M[o + 8] = sn; M[o + 9] = sn * gx + c * gz; M[o + 10] = c;
      M[o + 12] = x; M[o + 13] = h - 0.012; M[o + 14] = z; M[o + 15] = 1;
      C[q] = L.r; C[q + 1] = L.g; C[q + 2] = L.b;
    }
  }

  update(cam, budget = 6) {
    this.mesh.visible = this.on !== false && cam.y - heightAt(cam.x, cam.z) < this.uReach.value;
    if (!this.mesh.visible) return;
    const ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL);
    if (ci !== this.ci || cj !== this.cj) {
      // Borne off by more than its own breadth: sow the whole of it at once.
      if (this.ci === undefined || Math.hypot(ci - this.ci, cj - this.cj) > this.R) budget = 1e9;
      this.ci = ci; this.cj = cj;
      for (const [key, c] of this.at) if (Math.hypot(c.i - ci, c.j - cj) > this.R + 0.3) { this.at.delete(key); this.free.push(c.slot); }
      this.todo = this.around.map(([i, j]) => [i + ci, j + cj]).filter(([i, j]) => !this.at.has(i * 65536 + j));
    }
    while (budget-- && this.todo.length) {
      const [i, j] = this.todo.shift(), slot = this.free.pop();
      this.at.set(i * 65536 + j, { i, j, slot });
      this.fill(i, j, slot);
    }
  }
}
