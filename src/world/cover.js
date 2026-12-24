// What grows underfoot: grass, sedge, ferns, bushes and loose stones, only
// round the camera. The land is cut into small cells; each cell's plants come
// from its own number, so they are always found where they were left. As he
// moves, cells that fall behind hand their places to the ones ahead.

import * as THREE from 'three';
import { smoothstep } from '../core/math.js';
import { assets } from './assets.js';
import { groundRing, heightAt, landAt } from './terrain.js';

const CELL = 9;
// kind: how many are tried in a cell, how big, how wide its foot is.
const KINDS = {
  tuft: { n: 54, s: [0.55, 1.25], foot: 0.15 },
  sedge: { n: 4, s: [0.5, 1.0], foot: 0.2 },
  flowers: { n: 7, s: [0.45, 0.95], foot: 0.15 },
  herb: { n: 6, s: [0.4, 1.0], foot: 0.15 },
  fern: { n: 3, s: [0.7, 1.4], foot: 0.25 },
  bush: { n: 1, s: [0.8, 1.7], foot: 0.5 },
  stone: { n: 5, s: [0.07, 0.3], foot: 0.2 },
};

const rand = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export class Cover {
  /** `clear(x, z)` says where nothing may grow. reach: metres; density: 0..1. */
  constructor(mats, clear, { reach = 45, density = 1 } = {}) {
    this.clear = clear;
    this.density = density;
    this.R = Math.ceil(reach / CELL);
    this.group = new THREE.Group();
    this.uReach = mats.cover.userData.reach;
    this.uReach.value = reach;
    const cells = [];
    for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) if (Math.hypot(i, j) <= this.R + 0.3) cells.push([i, j]);
    cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    this.around = cells;
    this.free = cells.map((_, k) => k);
    this.at = new Map(); // "i,j" -> slot
    this.meshes = {};
    for (const [kind, K] of Object.entries(KINDS)) {
      const n = Math.max(1, Math.round(K.n * density));
      const im = new THREE.InstancedMesh(assets.nature.get(kind === 'stone' ? 'rock1' : kind), kind === 'stone' ? mats.pebble : mats.cover, n * cells.length);
      im.instanceMatrix.array.fill(0);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.setColorAt(0, new THREE.Color(1, 1, 1));
      im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      im.receiveShadow = true;
      this.meshes[kind] = { im, n, K };
      this.group.add(im);
    }
  }

  fill(i, j, slot) {
    const r = rand((i * 73856093) ^ (j * 19349663));
    for (const [kind, { im, n, K }] of Object.entries(this.meshes)) {
      const M = im.instanceMatrix.array, C = im.instanceColor.array;
      for (let k = 0; k < n; k++) {
        const o = (slot * n + k) * 16, c = (slot * n + k) * 3;
        M.fill(0, o, o + 16);
        const x = (i + r()) * CELL, z = (j + r()) * CELL, u = r(), yaw = r() * 6.283, tone = r(), v = r();
        const h = heightAt(x, z);
        if (h < 1.2 || this.clear(x, z)) continue;
        const L = landAt(x, z);
        if (L.paved > 0) continue;
        const grass = 1 - L.rock - L.scree - L.sand;
        // Each likes its own ground; and grass grows in drifts, not evenly.
        const want = kind === 'tuft' ? smoothstep(0.35, 0.8, grass) * (0.45 + 0.75 * L.drift)
          : kind === 'sedge' ? smoothstep(0.2, 0.6, grass + L.scree * 0.5) * (1 - L.damp) * 0.9
          : kind === 'flowers' ? smoothstep(0.6, 0.95, grass) * smoothstep(0.45, 0.9, L.drift) * (L.garden ? 1 : 0.7) // in drifts of their own
          : kind === 'herb' ? smoothstep(0.4, 0.8, grass) * (0.25 + 0.5 * L.damp)
          : kind === 'fern' ? grass * smoothstep(0.2, 0.5, L.damp + (0.95 - L.sky))
          : kind === 'bush' ? grass * 0.35 * (L.garden ? 0.4 : 1)
          : (L.scree + L.rock * 0.5) * 0.9 + 0.12;
        if (u > want) continue;
        const s = K.s[0] + (K.s[1] - K.s[0]) * v * (kind === 'stone' ? v : 1);
        const g = groundRing(x, z, K.foot * (kind === 'stone' ? 1 : s), ring);
        const y = kind === 'stone' ? g.lo + s * 0.25 : g.lo;
        const cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s;
        M[o] = cs; M[o + 2] = -sn; M[o + 5] = kind === 'stone' ? s * 0.7 : s * (0.8 + 0.4 * tone); M[o + 8] = sn; M[o + 10] = cs;
        M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
        const t = 0.82 + 0.36 * tone;
        C[c] = t * (kind === 'stone' ? 1 : L.r); C[c + 1] = t * (kind === 'stone' ? 1 : L.g); C[c + 2] = t * (kind === 'stone' ? 1 : L.b);
      }
      im.instanceMatrix.addUpdateRange(slot * n * 16, n * 16);
      im.instanceColor.addUpdateRange(slot * n * 3, n * 3);
      im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = true;
    }
  }

  /** Follow the camera: a few cells a frame, nearest first. */
  update(cam, budget = 4) {
    const ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL);
    this.group.visible = cam.y - heightAt(cam.x, cam.z) < this.uReach.value;
    if (!this.group.visible) return;
    if (ci !== this.ci || cj !== this.cj) {
      this.ci = ci; this.cj = cj;
      for (const [key, slot] of this.at) {
        const [i, j] = key.split(',').map(Number);
        if (Math.hypot(i - ci, j - cj) > this.R + 0.3) { this.at.delete(key); this.free.push(slot); }
      }
      this.todo = this.around.map(([i, j]) => [i + ci, j + cj]).filter(([i, j]) => !this.at.has(`${i},${j}`));
    }
    if (!this.todo?.length) return;
    while (budget-- && this.todo.length) {
      const [i, j] = this.todo.shift(), slot = this.free.pop();
      this.at.set(`${i},${j}`, slot);
      this.fill(i, j, slot);
    }
  }

  setOptions({ reach, density }) { // the graphics tier changed
    this.group.visible = false;
    this.uReach.value = Math.min(reach, this.R * CELL);
    for (const { im, n } of Object.values(this.meshes)) im.count = Math.round(n * this.around.length * (density > 0 ? 1 : 0));
  }
}
const ring = {};
