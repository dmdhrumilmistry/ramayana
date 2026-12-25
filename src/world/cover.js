// What grows underfoot: grass, sedge, ferns, bushes and loose stones, only
// round the camera. The land is cut into small cells; each cell's plants come
// from its own number, so they are always found where they were left. As he
// moves, cells that fall behind hand their places to the ones ahead.

import * as THREE from 'three';
import { smoothstep } from '../core/math.js';
import { card } from '../render/canopy.js';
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

/**
 * Bushes, out to where one can no longer tell them from the grass: real ones
 * round the camera, and beyond them the cards that their portraits are on
 * (render/canopy.js). Both stand in the same places, and pass from one to the
 * other bush by bush.
 */
const WIDE = 44, EACH = 20;
export class Shrubs {
  constructor(mats, clear, { reach = 0, far = 420 } = {}) {
    this.clear = clear; this.group = new THREE.Group(); this.uReach = mats.cardShrub.userData.reach;
    this.uReach.value = reach; this.near = reach > 0;
    this.R = Math.ceil(far / WIDE);
    const cells = [];
    for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) if (Math.hypot(i, j) <= this.R) cells.push([i, j]);
    this.around = cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    this.free = cells.map((_, k) => k); this.at = new Map();
    const make = (geo, mat, n) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.instanceMatrix.array.fill(0); im.setColorAt(0, new THREE.Color(1, 1, 1));
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false; im.receiveShadow = true; this.group.add(im);
      return im;
    };
    this.far = make(card(mats.portraits, 'bush'), mats.cardShrub, cells.length * EACH);
    this.close = make(assets.nature.get('bush'), mats.cover, EACH * 25); this.close.count = 0;
  }

  fill(i, j, slot) {
    const r = rand((i * 83492791) ^ (j * 29986577) ^ 0x51f1), M = this.far.instanceMatrix.array, C = this.far.instanceColor.array;
    // They come up in thickets, each round a middle of its own.
    const mx = r() * WIDE, mz = r() * WIDE;
    for (let k = 0; k < EACH; k++) {
      const o = (slot * EACH + k) * 16, c = (slot * EACH + k) * 3, a = r() * 6.283, d = r() * 11, alone = r() < 0.45;
      const x = i * WIDE + (alone ? r() * WIDE : mx + Math.cos(a) * d), z = j * WIDE + (alone ? r() * WIDE : mz + Math.sin(a) * d), u = r(), yaw = r() * 6.283, v = r(), tone = r();
      M.fill(0, o, o + 16);
      const h = heightAt(x, z);
      if (h < 1.3 || this.clear(x, z)) continue;
      const L = landAt(x, z);
      if (L.paved > 0 || u > (1 - L.rock - L.scree * 0.6 - L.sand) * (0.42 + 0.6 * L.drift) * (L.garden ? 0.2 : 1)) continue;
      const s = 0.7 + 1.5 * v * v, y = groundRing(x, z, 0.5 * s, ring).lo - 0.06 * s, cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s, t = 0.72 + 0.4 * tone;
      M[o] = cs; M[o + 2] = -sn; M[o + 5] = s; M[o + 8] = sn; M[o + 10] = cs; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
      C[c] = t * (0.9 + 0.35 * v); C[c + 1] = t; C[c + 2] = t * 0.9;
    }
    this.far.instanceMatrix.addUpdateRange(slot * EACH * 16, EACH * 16); this.far.instanceColor.addUpdateRange(slot * EACH * 3, EACH * 3);
    this.far.instanceMatrix.needsUpdate = this.far.instanceColor.needsUpdate = true;
  }

  update(cam, budget = 10) {
    const ci = Math.floor(cam.x / WIDE), cj = Math.floor(cam.z / WIDE);
    if (ci !== this.ci || cj !== this.cj) {
      this.ci = ci; this.cj = cj;
      for (const [key, slot] of this.at) { const [i, j] = key.split(',').map(Number); if (Math.hypot(i - ci, j - cj) > this.R) { this.at.delete(key); this.free.push(slot); } }
      this.todo = this.around.map(([i, j]) => [i + ci, j + cj]).filter(([i, j]) => !this.at.has(`${i},${j}`));
      this.stale = true;
    }
    while (budget-- && this.todo.length) { const [i, j] = this.todo.shift(), slot = this.free.pop(); this.at.set(`${i},${j}`, slot); this.fill(i, j, slot); this.stale = true; }
    if (!this.near || !this.stale) return;
    this.stale = false;
    // The real ones: whatever stands in the squares about the camera.
    const A = this.far.instanceMatrix.array, B = this.close.instanceMatrix.array, D = this.far.instanceColor.array, E = this.close.instanceColor.array;
    let n = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      const slot = this.at.get(`${i},${j}`);
      if (slot === undefined) continue;
      for (let k = slot * EACH; k < (slot + 1) * EACH; k++) if (A[k * 16 + 15]) { B.set(A.subarray(k * 16, k * 16 + 16), n * 16); E.set(D.subarray(k * 3, k * 3 + 3), n * 3); n++; }
    }
    this.close.count = n; this.close.instanceMatrix.needsUpdate = this.close.instanceColor.needsUpdate = true;
  }
}
