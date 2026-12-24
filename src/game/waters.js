// Life in the waters. Carp in the moats and the grove's pools; round the coast
// a reef with its own fish; out at sea sardines in their hundreds, rays,
// sharks, turtles, and dolphins that leap beside whoever crosses. And on the
// still water, lotuses in colonies that open with the sun.
//
// The sea is cut into cells. What lives in each comes from the cell's own
// number, so it is found again where it was; only cells round the camera are
// awake.

import * as THREE from 'three';
import { Beds, Swimmers, bedList, uOpen } from '../world/waterlife.js';
import { heightAt } from '../world/terrain.js';
import { LANKA, PAMPA } from '../world/layout.js';
import { WATER } from '../render/post.js';
import { U } from '../render/look.js';
import { clamp, damp, rng, angleDelta, smoothstep, makeNoise2, TAU } from '../core/math.js';

const AVENUES = LANKA.gates.map((g) => g.a);
const patchy = makeNoise2(71);

// long: metres. speed: at ease, and in fright. n: how many keep together.
// room: how far apart. shy: how near he may come. beat: strokes a second.
const KIND = {
  rohu: { long: 0.80, speed: 0.45, dash: 4, n: [3, 6], room: 0.55, shy: 2.4, beat: 1.1, tints: ['#ffffff', '#e8e4d0', '#cfd4b8'], size: [0.7, 1.2] },
  gold: { long: 0.80, speed: 0.4, dash: 4, n: [4, 8], room: 0.45, shy: 2.0, beat: 1.2, tints: ['#ffffff', '#ffe0c0', '#fff4ea', '#ffc8a0'], size: [0.5, 0.95] },
  sardine: { long: 0.245, speed: 1.3, dash: 6, n: [45, 90], room: 0.26, shy: 4.5, beat: 3.4, tints: ['#ffffff', '#e0f0f8'], size: [0.9, 1.25] },
  butterfly: { long: 0.23, speed: 0.35, dash: 3, n: [2, 3], room: 0.4, shy: 1.4, beat: 1.6, tints: ['#ffffff'], size: [1, 1.4] },
  tang: { long: 0.28, speed: 0.6, dash: 3.5, n: [6, 12], room: 0.42, shy: 1.7, beat: 1.8, tints: ['#ffffff', '#d8e4ff'], size: [0.9, 1.3] },
  parrot: { long: 0.535, speed: 0.55, dash: 4, n: [2, 4], room: 0.8, shy: 2, beat: 1.2, tints: ['#ffffff', '#ffd8e8', '#d0f0ff'], size: [0.85, 1.3] },
  snapper: { long: 0.42, speed: 0.6, dash: 4, n: [12, 22], room: 0.42, shy: 2, beat: 1.5, tints: ['#ffffff', '#fff0d8'], size: [0.8, 1.1] },
  grouper: { long: 1.03, speed: 0.25, dash: 3, n: [1, 1], room: 1, shy: 2.5, beat: 0.6, tints: ['#ffffff', '#d8c0a8'], size: [0.9, 1.4] },
  shark: { long: 2.32, speed: 1.5, dash: 5, n: [1, 2], room: 4, shy: 3, beat: 0.75, tints: ['#ffffff'], size: [0.8, 1.15], gait: 'shark', shadow: true },
  ray: { long: 1.14, speed: 1.2, dash: 5, n: [1, 3], room: 2.4, shy: 3, beat: 0.42, tints: ['#ffffff'], size: [1.1, 1.7], gait: 'ray', shadow: true },
  turtle: { long: 1.17, speed: 0.6, dash: 2, n: [1, 2], room: 3, shy: 1.6, beat: 0.4, tints: ['#ffffff', '#f0e8d0'], size: [0.8, 1.15], gait: 'turtle', shadow: true },
  dolphin: { long: 2.34, speed: 5.5, dash: 9, n: [3, 6], room: 2.6, shy: 0, beat: 1.4, tints: ['#ffffff', '#f0f4f8'], size: [0.9, 1.15], gait: 'dolphin', shadow: true },
};
const CAPS = { sardine: [60, 260], tang: [24, 40], snapper: [30, 60], dolphin: [10, 24], rohu: [16, 40], gold: [16, 40] };
const TIER = {
  high: { sea: 96, near: 15, reef: [58, 13], lotus: [120, 13], school: 1 },
  medium: { sea: 74, near: 10, reef: [40, 8], lotus: [85, 8], school: 0.65 },
  low: { sea: 52, near: 0, reef: [26, 0], lotus: [55, 0], school: 0.35 },
};
const CELL = 46, REEF = 9, POND = 12, POD = 150, AFAR = 330;

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _v = new THREE.Vector3(), _c = new THREE.Vector3();
const INLAND = -3600; // north of this the water is sweet: Pampā and the Sarayū
const seedOf = (i, j, k = 0) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791)) >>> 0;
const hue = (r, list) => list[Math.floor(r() * list.length)];

export class Waters {
  constructor(game, tier) {
    this.game = game;
    this.group = new THREE.Group();
    this.kinds = {};
    for (const [k, K] of Object.entries(KIND)) {
      const [a, b] = CAPS[k] ?? [8, 16], o = { gait: K.gait ?? 'fish', long: K.long, shadow: !!K.shadow };
      this.kinds[k] = { near: new Swimmers(k, a, o), far: new Swimmers(k, b, { ...o, far: true }) };
      this.group.add(this.kinds[k].near.mesh, this.kinds[k].far.mesh);
      K.colours = K.tints.map((c) => new THREE.Color(c));
    }
    this.schools = new Map(); // key -> school
    this.still = this.ponds();
    this.reef = new Beds(['brain', 'branch', 'table', 'fan', 'sponge', 'anemone', 'seagrass', 'kelp', 'starfish', 'oyster'], (i, j) => this.seabed(i, j),
      { cell: REEF, reach: 58, near: 13, caps: { branch: [14, 380], table: [20, 200], brain: [40, 200], fan: [24, 240], sponge: [20, 200], anemone: [14, 160], seagrass: [260, 2600], kelp: [20, 200], starfish: [16, 160], oyster: [8, 60] } });
    this.lotus = new Beds(['lotus', 'whitelotus', 'bud', 'pod', 'leaf', 'leafup', 'lily', 'lilypad'], (i, j) => this.colony.get(i + ',' + j),
      { cell: POND, reach: 120, near: 13, lotus: true, caps: { lotus: [30, 340], whitelotus: [20, 200], bud: [24, 240], pod: [16, 160], leaf: [60, 900], leafup: [60, 900], lily: [20, 240], lilypad: [60, 900] } });
    this.colony = this.plant();
    this.group.add(this.reef.group, this.lotus.group);
    this.motes = this.dust();
    this.group.add(this.motes);
    game.scene.add(this.group);
    this.setTier(tier);
    this.beat = 0;
    this.still_t = 0;
  }

  setTier(t) {
    this.T = TIER[t] ?? TIER.medium;
    this.reef.setReach(...this.T.reef);
    this.lotus.setReach(...this.T.lotus);
    this.schools.clear();
    this.where = null;
  }

  // -- what grows ------------------------------------------------------------------------------

  /** The plants of one cell of sea bed. */
  seabed(i, j) {
    const cx = (i + 0.5) * REEF, cz = (j + 0.5) * REEF, h = heightAt(cx, cz);
    if (h > -1.2 || h < -29 || cz < INLAND) return null;
    const r = rng(seedOf(i, j, 5)), L = bedList();
    // Gardens of coral, with sand and grass between them.
    const lush = patchy(cx * 0.021, cz * 0.021) * 0.5 + 0.5 + 0.35 * patchy(cx * 0.075 + 9, cz * 0.075);
    const try_ = (kind, n, want, size, tint, o = {}) => {
      for (let k = 0; k < n; k++) {
        const x = (i + r()) * REEF, z = (j + r()) * REEF, yaw = r() * TAU, s = size[0] + (size[1] - size[0]) * r() ** 1.6, u = r(), c = tint(r);
        if (u > want) continue;
        const y = heightAt(x, z), e = 0.6 * s;
        if (y > -1.0 - s * (o.high ?? 0.5) || y < -29) continue;
        const tx = clamp((heightAt(x - e, z) - heightAt(x + e, z)) / (2 * e), -0.8, 0.8), tz = clamp((heightAt(x, z - e) - heightAt(x, z + e)) / (2 * e), -0.8, 0.8), k2 = o.flat ?? 0.5;
        L.put(kind, x, y - 0.03 * s, z, yaw, s, c, { tx: tx * k2, tz: tz * k2, tall: o.tall?.(r) ?? 1 });
      }
    };
    const shade = (...list) => (q) => { const c = list[Math.floor(q() * list.length)], v = 0.8 + 0.4 * q(); return [c[0] * v, c[1] * v, c[2] * v]; };
    const coral = smoothstep(0.46, 0.80, lush) * smoothstep(-1.5, -3.5, h) * smoothstep(-29, -20, h), grass = smoothstep(0.50, 0.25, lush) * smoothstep(-15, -7, h);
    try_('branch', 9, coral, [0.7, 2.0], shade([1, 1, 1], [1.05, 0.72, 0.95], [0.72, 0.85, 1.2], [0.8, 1.1, 0.7], [1.2, 0.8, 0.6]), { flat: 0.6 });
    try_('table', 3, coral, [0.8, 2.2], shade([1, 1, 1], [0.8, 0.9, 1.15], [1.1, 0.85, 0.75]), { flat: 0.25 });
    try_('brain', 3, coral * 0.8 + 0.05, [0.4, 1.8], shade([1, 1, 1], [1.05, 0.9, 0.7], [0.8, 1.05, 0.9]), { flat: 0.9 });
    try_('fan', 4, coral, [0.6, 1.5], shade([1, 1, 1], [1.3, 0.8, 0.5], [1.4, 1.2, 0.4], [0.9, 0.9, 1.4]), { flat: 0.3 });
    try_('sponge', 4, coral * 0.7, [0.6, 1.4], shade([1, 1, 1], [0.9, 0.6, 1.1], [1.1, 0.7, 0.5]), { flat: 0.6 });
    try_('anemone', 2, coral * 0.8, [0.8, 1.8], shade([1, 1, 1], [0.9, 1.1, 0.8]), { flat: 0.9 });
    try_('seagrass', 34, grass, [0.7, 1.5], shade([1, 1, 1], [0.9, 1.1, 0.9], [1.1, 1.05, 0.7]), { flat: 0.3, tall: (q) => 0.7 + 0.6 * q() });
    try_('kelp', 3, smoothstep(-9, -13, h) * smoothstep(0.75, 0.45, lush) * 0.7, [0.9, 1.6], shade([1, 1, 1], [1.1, 1, 0.8]), { flat: 0.1, high: 4.6, tall: (q) => 0.9 + 0.5 * q() });
    try_('starfish', 1, 0.4, [0.8, 1.6], shade([1, 1, 1], [0.7, 0.8, 1.6], [1.2, 1.1, 0.5]), { flat: 1 });
    try_('oyster', 1, 0.12 * smoothstep(-3, -6, h), [0.9, 1.3], shade([1, 1, 1]), { flat: 1 });
    return L.done();
  }

  /** Lotuses and lilies: colonies along the banks, thickest at their hearts. */
  plant() {
    const cells = new Map(), R = rng(99), P = this.game.P;
    const put = (kind, x, y, z, s, tint, o) => {
      const key = Math.floor(x / POND) + ',' + Math.floor(z / POND);
      if (!cells.has(key)) cells.set(key, bedList());
      cells.get(key).put(kind, x, y, z, R() * TAU, s, tint, o);
    };
    const grow = (x0, z0, level, rad, thick, lily, free) => {
      const n = Math.round(rad * rad * thick), spots = [];
      const place = (gap) => { // somewhere in the colony, clear of its neighbours
        for (let t = 0; t < 8; t++) {
          const a = R() * TAU, d = Math.sqrt(R()) * rad, x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d;
          if (!free(x, z) || spots.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + gap) * 0.8)) continue;
          spots.push([x, z, gap]);
          return [x, z, 1 - d / rad];
        }
        return null;
      };
      const green = () => { const v = 0.82 + 0.34 * R(), y = R(); return [v * (0.92 + 0.25 * y * y), v, v * (1 - 0.2 * y)]; };
      const lean = () => ({ level, tx: (R() - 0.5) * 0.35, tz: (R() - 0.5) * 0.35 });
      if (lily) {
        for (let i = 0; i < n * 1.6; i++) { const q = place(0.2); if (q) put('lilypad', q[0], level + 0.015, q[1], 0.7 + 0.7 * R(), green(), { level }); }
        for (let i = 0; i < n * 0.3; i++) { const q = place(0.12); if (q) put('lily', q[0], level + 0.10 + 0.12 * R(), q[1], 0.85 + 0.4 * R(), [1, 1, 1], lean()); }
        return;
      }
      for (let i = 0; i < n; i++) { const q = place(0.36); if (q) put('leaf', q[0], level + 0.018, q[1], 0.65 + 0.6 * R(), green(), { level }); }
      for (let i = 0; i < n * 0.55; i++) { const q = place(0.26); if (q) put('leafup', q[0], level + 0.25 + (0.25 + 0.55 * q[2]) * (0.5 + R()), q[1], 0.7 + 0.5 * R(), green(), lean()); }
      const white = R() < 0.35;
      for (let i = 0; i < n * 0.34; i++) {
        const q = place(0.14); if (!q) continue;
        const u = R(), kind = u < 0.58 ? (white ? 'whitelotus' : 'lotus') : u < 0.82 ? 'bud' : 'pod', v = 0.94 + 0.1 * R();
        put(kind, q[0], level + 0.42 + (0.25 + 0.5 * q[2]) * (0.4 + R()), q[1], 0.85 + 0.3 * R(), [v, v, v], lean());
      }
    };
    for (const m of P.moats) {
      const w = m.r1 - m.r0, open = m.open, edge = open ? 6.6 : 0.5;
      const free = (x, z) => { const r = Math.hypot(x, z); return r > m.r0 + edge && r < m.r1 - edge && !AVENUES.some((v) => Math.abs(angleDelta(Math.atan2(z, x), v)) * r < (open ? 10 : 7.6)); };
      const count = Math.round((TAU * (m.r0 + m.r1) / 2) / (open ? 34 : 21));
      for (let i = 0; i < count; i++) {
        const a = ((i + 0.7 * R()) / count) * TAU, bank = i % 2, rad = open ? 3.2 + 3 * R() : 1.8 + 1.8 * R();
        const r = bank ? m.r1 - edge - rad * 0.5 : m.r0 + edge + rad * 0.5;
        grow(Math.cos(a) * r, Math.sin(a) * r, m.y, rad, open ? 1.5 : 2.2, R() < 0.34, free);
      }
    }
    for (const p of P.pools) {
      if (p.indoors) continue;
      const free = (x, z) => Math.hypot(x - p.x, z - p.z) < p.r - 2.6;
      for (let i = 0; i < 4; i++) { const a = p.r + i * TAU / 4 + R(), d = p.r * 0.5; grow(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, p.y, 2.1 + 0.9 * R(), 2.4, i === 3, free); }
    }
    // Pampā, "thick with lotuses": great drifts of them out from every bank.
    const deep = (x, z) => heightAt(x, z) < -0.7;
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * TAU + 0.05 * R(), d = PAMPA.r * (0.42 + 0.46 * R());
      grow(PAMPA.x + Math.cos(a) * d, PAMPA.z + Math.sin(a) * d, 0.03, 6 + 6 * R(), 1.0, R() < 0.28, deep);
    }
    const out = new Map();
    for (const [k, l] of cells) out.set(k, l.done());
    return out;
  }

  // -- what swims ------------------------------------------------------------------------------

  /** The schools of the still waters: fixed homes along the moats and in the pools. */
  ponds() {
    const out = [], R = rng(31), P = this.game.P;
    for (const m of P.moats) for (let i = 0, n = m.open ? 60 : 20; i < n; i++) {
      const a = ((i + 0.5) / n) * TAU, r = (m.r0 + m.r1) / 2;
      out.push({ key: `m${out.length}`, kind: R() < 0.45 ? 'gold' : 'rohu', x: Math.cos(a) * r, z: Math.sin(a) * r, seed: out.length + 3, level: m.y, roam: (m.r1 - m.r0) / 2 - (m.open ? 5.5 : 1.6), long: m.open ? 14 : 10, ang: a, still: true,
        inside: (x, z) => { const q = Math.hypot(x, z), e = m.open ? 6 : 0.7; return clamp(q, m.r0 + e, m.r1 - e) / q; } });
    }
    for (const p of P.pools) if (!p.indoors) for (let i = 0; i < 2; i++) out.push({ key: `p${out.length}`, kind: i ? 'rohu' : 'gold', x: p.x, z: p.z, seed: out.length + 3, level: p.y, roam: p.r * 0.55, still: true, pool: p });
    return out;
  }

  /** What lives in one cell of the sea. */
  settle(i, j) {
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, h = heightAt(x, z);
    if (h > -2.2 || (z < INLAND && h < -9)) return [];
    const r = rng(seedOf(i, j)), out = [], u = r(), v = r();
    const add = (kind, k = 0) => out.push({ key: `${i},${j},${k}`, kind, x: x + (r() - 0.5) * CELL * 0.7, z: z + (r() - 0.5) * CELL * 0.7, seed: seedOf(i, j, k + 1), level: 0, roam: CELL * (0.22 + 0.2 * r()) });
    if (z < INLAND) { add('rohu', 0); if (u < 0.55) add('gold', 1); } else if (h > -27) { // over the reef
      add(hue(r, ['tang', 'snapper', 'snapper', 'butterfly', 'parrot']), 0);
      add(hue(r, ['butterfly', 'parrot', 'tang', 'grouper', 'sardine']), 1);
      if (u < 0.18) add('turtle', 2); else if (u < 0.30 && h < -5) add('ray', 2); else if (u < 0.38 && h < -9) add('shark', 2);
    } else {
      if (u < 0.45) add('sardine', 0);
      if (v < 0.13) add('shark', 1); else if (v < 0.27) add('ray', 1); else if (v < 0.36) add('turtle', 1); else if (v < 0.5) add('snapper', 1);
    }
    return out;
  }

  /** Wake a school: its fish begin where it would now be. */
  wake(home) {
    const K = KIND[home.kind], r = rng(home.seed), s = { home, K, kind: home.kind, r, fish: [], t: r() * 100, fear: 0 };
    let n = Math.round((K.n[0] + (K.n[1] - K.n[0]) * r()) * (K.n[1] > 8 ? this.T.school : 1));
    n = Math.max(1, n);
    s.w = (K.speed / Math.max(home.roam, 2)) * (r() < 0.5 ? -1 : 1) * (0.7 + 0.5 * r());
    s.depth = r();
    this.heart(s, _c);
    for (let i = 0; i < n; i++) {
      // Each has its own place in the school, in a loose flattened ball.
      const a = i * 2.39996, q = Math.cbrt((i + 0.5) / n) * Math.cbrt(n) * K.room, e = Math.asin(((i * 0.618) % 1) * 2 - 1);
      const slot = new THREE.Vector3(Math.cos(a) * Math.cos(e) * q * 1.3, Math.sin(e) * q * (home.kind === 'dolphin' ? 0.1 : 0.55), Math.sin(a) * Math.cos(e) * q * 1.3);
      const f = { p: _c.clone().add(slot), v: new THREE.Vector3(), slot, s: K.size[0] + (K.size[1] - K.size[0]) * r(), yaw: r() * TAU, pitch: 0, bend: 0, ph: r() * TAU, hard: 0.5, tint: hue(r, K.colours), id: r(), bed: -1e9, n: i, out: 0 };
      s.fish.push(f);
    }
    return s;
  }

  /** Where the middle of a school is now. */
  heart(s, out) {
    const h = s.home, a = s.t * s.w, wob = 0.35 * Math.sin(s.t * 0.11 + h.seed);
    if (h.ang != null) { // to and fro along a moat
      const along = Math.sin(a * 0.5) * h.long, side = Math.sin(a * 1.3 + h.seed) * h.roam;
      out.set(h.x - Math.sin(h.ang) * along + Math.cos(h.ang) * side, 0, h.z + Math.cos(h.ang) * along + Math.sin(h.ang) * side);
    } else out.set(h.x + Math.cos(a) * h.roam * (1 + wob), 0, h.z + Math.sin(a) * h.roam * (1 - wob));
    const bed = Math.max(heightAt(out.x, out.z), -38), room = h.level - bed;
    const k = s.kind, lift = k === 'grouper' ? 0.12 : k === 'ray' ? 0.35 : k === 'turtle' ? 0.55 : h.still ? 0.45 : 0.25 + 0.45 * s.depth;
    out.y = bed + clamp(room * lift, Math.min(0.5, room * 0.5), k === 'sardine' ? 25 : 14);
    // Deep water is dark: what lives over it keeps where there is light.
    if (!h.still) out.y = Math.max(out.y, h.level - (room > 26 ? 5 + 9 * s.depth : 1e9));
    return out;
  }

  update(dt, ctx) {
    const cam = this.game.camera.position, m = this.game.m, night = U.uNight.value, T = this.T;
    uOpen.value = damp(uOpen.value, 1 - smoothstep(0.35, 0.85, night), 0.5, dt);
    const high = cam.y - Math.max(0, heightAt(cam.x, cam.z)), low = high < 70;
    this.reef.update(cam, cam.y < 42);
    this.lotus.update(cam, high < 95 && (Math.hypot(cam.x, cam.z) < 640 || Math.hypot(cam.x - PAMPA.x, cam.z - PAMPA.z) < 330));
    this.stir(dt);
    // Which homes are near enough to be awake.
    if (!this.where || this.where.distanceToSquared(cam) > 64) {
      (this.where ??= new THREE.Vector3()).copy(cam);
      const want = new Map(), S = T.sea;
      if (low) {
        for (const h of this.still) if (Math.hypot(h.x - cam.x, h.z - cam.z) < S && Math.abs(h.level - cam.y) < 60) want.set(h.key, h);
        const ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL), n = Math.ceil(S / CELL);
        for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
          if (Math.hypot((i + 0.5) * CELL - cam.x, (j + 0.5) * CELL - cam.z) > S + CELL * 0.3) continue;
          for (const h of ((this.known ??= new Map()).get(i + ',' + j) ?? this.learn(i, j))) want.set(h.key, h);
        }
      }
      // Dolphins are seen from far off, and from high up.
      if (high < 200) {
        const ci = Math.floor(cam.x / POD), cj = Math.floor(cam.z / POD), n = Math.ceil(AFAR / POD);
        for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
          const x = (i + 0.5) * POD, z = (j + 0.5) * POD, r = rng(seedOf(i, j, 9));
          if (Math.hypot(x - cam.x, z - cam.z) > AFAR || r() > 0.34 || heightAt(x, z) > -20) continue;
          const key = `d${i},${j}`;
          want.set(key, { key, kind: 'dolphin', x: x + (r() - 0.5) * 60, z: z + (r() - 0.5) * 60, seed: seedOf(i, j, 9), level: 0, roam: 34 + 20 * r() });
        }
      }
      for (const k of this.schools.keys()) if (!want.has(k)) this.schools.delete(k);
      for (const [k, h] of want) if (!this.schools.has(k)) this.schools.set(k, this.wake(h));
    }
    for (const k of Object.values(this.kinds)) { k.near.begin(); k.far.begin(); }
    // Kept still a while, he is just another stone to them.
    this.still_t = ctx.speed < 0.6 ? this.still_t + dt : 0;
    const inWater = m.pos.y < m.waterY + 0.5, calm = this.still_t > 4 ? 0.35 : 1;
    this.beat++;
    for (const s of this.schools.values()) (s.kind === 'dolphin' ? this.pod : this.school).call(this, s, dt, m, inWater, calm, cam);
    for (const k of Object.values(this.kinds)) { k.near.end(); k.far.end(); }
  }

  learn(i, j) {
    if (this.known.size > 600) this.known.clear();
    const l = this.settle(i, j);
    this.known.set(i + ',' + j, l);
    return l;
  }

  school(s, dt, m, inWater, calm, cam) {
    const { K, home } = s, near = this.T.near;
    s.t += dt;
    this.heart(s, _c);
    const heading = Math.atan2(_c.x - (s.px ?? _c.x), _c.z - (s.pz ?? _c.z));
    s.px = _c.x; s.pz = _c.z;
    s.turn = (s.turn ?? heading) + clamp(angleDelta(s.turn ?? heading, heading), -dt, dt);
    const cs = Math.cos(s.turn), sn = Math.sin(s.turn), breathe = 1 + 0.18 * Math.sin(s.t * 0.7) + s.fear * 0.5;
    s.fear = damp(s.fear, 0, 0.5, dt);
    const shy = (K.shy + 0.10 * Math.min(m.speed, 12)) * calm * Math.sqrt(m.size);
    for (const f of s.fish) {
      const o = f.slot;
      _v.set(_c.x + (o.x * cs + o.z * sn) * breathe - f.p.x, _c.y + o.y * breathe + 0.12 * Math.sin(s.t * 0.9 + f.id * 9) - f.p.y, _c.z + (o.z * cs - o.x * sn) * breathe - f.p.z);
      const gap = _v.length();
      // Towards its place, no harder than it needs to; and away from him.
      const go = Math.min(K.dash * 0.7, K.speed * 0.35 + gap * 0.9);
      _v.multiplyScalar(go / Math.max(gap, 0.01));
      _v.x += Math.sin(s.turn) * K.speed * 0.8; _v.z += Math.cos(s.turn) * K.speed * 0.8;
      let rate = 1.6;
      if (inWater) {
        const dx = f.p.x - m.pos.x, dy = f.p.y - (m.pos.y + 0.9 * m.size), dz = f.p.z - m.pos.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < shy) {
          const k = (K.dash * (1.2 - d / shy)) / Math.max(d, 0.05);
          _v.set(dx * k, dy * k * 0.5, dz * k); rate = 9; s.fear = Math.max(s.fear, 0.8); f.dash = 1;
        }
      }
      f.dash = Math.max(0, (f.dash ?? 0) - dt * 1.4);
      f.v.x = damp(f.v.x, _v.x, rate, dt); f.v.y = damp(f.v.y, _v.y, rate, dt); f.v.z = damp(f.v.z, _v.z, rate, dt);
      f.p.addScaledVector(f.v, dt);
      if (((this.beat + f.n) & 3) === 0 || f.bed < -1e8) f.bed = Math.max(heightAt(f.p.x, f.p.z), -60);
      const half = 0.22 * K.long * f.s * (s.kind === 'ray' || s.kind === 'turtle' ? 0.8 : 1), top = home.level - half - 0.12;
      if (f.p.y < f.bed + half + 0.05) { f.p.y = f.bed + half + 0.05; f.v.y = Math.max(f.v.y, 0); }
      if (f.p.y > top) { f.p.y = Math.max(top, f.bed + half * 0.6); f.v.y = Math.min(f.v.y, 0); }
      if (home.inside) { const k = home.inside(f.p.x, f.p.z); f.p.x *= k; f.p.z *= k; }
      if (home.pool) { const p = home.pool, d = Math.hypot(f.p.x - p.x, f.p.z - p.z), R = p.r - 2.5; if (d > R) { f.p.x = p.x + ((f.p.x - p.x) * R) / d; f.p.z = p.z + ((f.p.z - p.z) * R) / d; } }
      this.show(s, f, dt, cam, near);
    }
  }

  /** Turn one the way it goes and hand it over to be drawn. */
  show(s, f, dt, cam, near, pitch = null) {
    const K = s.K, hs = Math.hypot(f.v.x, f.v.z), sp = Math.hypot(hs, f.v.y);
    let dy = 0;
    if (hs > 0.03) dy = angleDelta(f.yaw, Math.atan2(f.v.x, f.v.z));
    const turn = clamp(dy * 5, -7, 7) * Math.min(1, dt * 60) ;
    const step = clamp(turn * dt, -Math.abs(dy), Math.abs(dy));
    f.yaw += step;
    f.bend = damp(f.bend, clamp((step / Math.max(dt, 1e-3)) * 0.35, -0.9, 0.9), 6, dt);
    f.pitch = pitch ?? damp(f.pitch, clamp(Math.atan2(f.v.y, Math.max(hs, K.speed)), -0.8, 0.8), 4, dt);
    f.hard = damp(f.hard, clamp(0.45 + (0.55 * sp) / K.speed / 2 + f.dash * 0.8, 0.4, 1.7), 5, dt);
    f.ph += dt * TAU * K.beat * (0.55 + 0.45 * Math.min(4, sp / K.speed));
    const d = f.p.distanceTo(cam), set = this.kinds[s.kind];
    if (s.kind !== 'dolphin' && d > this.T.sea) return;
    const h = d < near * (K.long > 1 ? 1.6 : 1) ? set.near : set.far, cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(f.pitch), sp2 = Math.sin(f.pitch);
    _z.set(sy * cp, sp2, cy * cp);
    _x.set(cy, 0, -sy).addScaledVector(_y.set(0, 1, 0), f.bend * (s.kind === 'ray' || s.kind === 'dolphin' ? -0.5 : -0.12)).normalize();
    _y.crossVectors(_z, _x).normalize();
    _x.crossVectors(_y, _z);
    _m.makeBasis(_x, _y, _z).scale(_v.setScalar(f.s)).setPosition(f.p.x, f.p.y, f.p.z);
    h.put(_m, f.tint, f.ph, f.hard, -f.bend, 0);
  }

  /** Dolphins travel together, and take turns to leave the water. */
  pod(s, dt, m, inWater, calm, cam) {
    const { K, home } = s;
    s.t += dt;
    const w = s.w * 1.0;
    // Beside a flier low over the sea they turn and race him.
    const race = m.mode === 'fly' && m.pos.y < 60 && Math.hypot(m.pos.x - home.x, m.pos.z - home.z) < 160;
    s.race = damp(s.race ?? 0, race ? 1 : 0, 0.8, dt);
    if (race) { home.x += m.vel.x * 0.35 * s.race * dt; home.z += m.vel.z * 0.35 * s.race * dt; }
    const a = s.t * w, dirx = -Math.sin(a) * Math.sign(w), dirz = Math.cos(a) * Math.sign(w);
    const cx = home.x + Math.cos(a) * home.roam, cz = home.z + Math.sin(a) * home.roam, yaw = Math.atan2(dirx + (race ? m.vel.x * 0.05 : 0), dirz + (race ? m.vel.z * 0.05 : 0)), cs = Math.cos(yaw), sn = Math.sin(yaw);
    const far = Math.hypot(cx - cam.x, cz - cam.z);
    for (const f of s.fish) {
      const o = f.slot, x = cx + o.x * cs + o.z * sn, z = cz + o.z * cs - o.x * sn;
      const sea = this.game.world.swell(x, z);
      // A cycle: a glide below, a rise, a leap, and in again head first.
      const T = 4.6 + f.id * 2.4, u = ((s.t + f.id * T * 3) % T) / T, L = 1.45 / T, H = 1.5 + 1.1 * f.id;
      let y, vy;
      if (u < L) { const q = u / L; y = 4 * H * q * (1 - q) - 0.25; vy = (4 * H * (1 - 2 * q)) / 1.45; } else {
        const q = (u - L) / (1 - L); // down, along and up again
        y = -0.25 - 2.6 * Math.sin(Math.PI * q) ** 1.3; vy = -((2.6 * Math.PI) / ((1 - L) * T)) * Math.cos(Math.PI * q) * 1.4;
      }
      const wet = y > 0.15;
      if (wet !== f.air && far < 170) {
        if (f.air != null) {
          const n = far < 70 ? 26 : 12;
          for (let i = 0; i < n; i++) { const b = Math.random() * TAU, v = Math.random(); this.game.fx.spawn('splash', x + Math.cos(b) * 0.4, sea, z + Math.sin(b) * 0.4, sn * 1.5 + Math.cos(b) * v * 2, 1.5 + 3 * Math.random(), cs * 1.5 + Math.sin(b) * v * 2, 0.7 + 0.4 * Math.random(), 0.10 + 0.2 * Math.random(), 0.7); }
          if (far < 60) this.game.audio.play('splash', 0.30 * (1 - far / 60), 0.85 + 0.3 * f.id);
        }
        f.air = wet;
      }
      f.p.set(x, sea * (wet ? 0.7 : 1) + y, z);
      const v = K.speed * (1 + s.race);
      f.v.set(sn * v, vy, cs * v);
      f.dash = wet ? 0 : 0.2;
      this.show(s, f, dt, cam, this.T.near * 1.6, Math.atan2(vy, v * 0.85));
    }
  }

  // -- the water itself ------------------------------------------------------------------------

  /** Motes that hang in the water round the eye. */
  dust() {
    const n = 420, g = new THREE.BufferGeometry(), r = rng(8), a = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) a[i] = r();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uSunColor: U.uSunColor, uNight: U.uNight, uTop: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `uniform float uTime, uTop; varying float vA;
        void main(){ const float B = 11.; vec3 q = position * B + vec3(uTime * .05, sin(uTime * .3 + position.x * 40.) * .15 - uTime * .03, uTime * .035);
          q = cameraPosition + mod(q - cameraPosition, B) - B * .5; float d = distance(q, cameraPosition);
          vA = smoothstep(B * .5, B * .3, d) * smoothstep(.25, .8, d) * step(q.y, uTop) * (.4 + .6 * position.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); gl_PointSize = clamp((6. + 10. * position.z) / d, 1., 7.); }`,
      fragmentShader: /* glsl */ `uniform vec3 uSunColor; uniform float uNight; varying float vA;
        void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(uSunColor * vec3(.7, .95, .85) * vA * smoothstep(.5, .1, r) * .22 * (1. - uNight * .75), 1.); }`,
    });
    const p = new THREE.Points(g, mat);
    p.frustumCulled = false;
    p.renderOrder = 6;
    p.layers.set(WATER);
    return p;
  }

  /** Motes, his breath, and air carried down by a plunge. */
  stir(dt) {
    const { m, camera, fx, hero } = this.game, wy = m.waterAt(camera.position.x, camera.position.z);
    this.motes.visible = wy > camera.position.y && this.T.near > 0;
    this.motes.material.uniforms.uTop.value = wy;
    const head = hero.char?.bones.Head?.getWorldPosition(_v), sea = m.waterY;
    if (!head || head.y > sea - 0.15) { this.breath = 0.4; return; }
    const puff = (p, n, spread, size) => { for (let i = 0; i < n; i++) fx.spawn('bubble', p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread, m.vel.x * 0.15, 0.7 + Math.random() * 0.7, m.vel.z * 0.15, clamp((sea - p.y) / 1.3, 0.25, 4), size * (0.5 + Math.random()), 0.5); };
    this.breath = (this.breath ?? 0) - dt;
    if (this.breath < 0) { this.breath = 1.6 + Math.random() * 1.4; puff(head.addScaledVector(m.vel, 0.05), 5, 0.10 * m.size, 0.045 * m.size); }
    const fast = smoothstep(4, 14, m.vel.length());
    if (Math.random() < fast * dt * 50) puff(_c.copy(m.pos).setY(m.pos.y + 0.9 * m.size), 3, 1.0 * m.size, 0.05 * m.size);
  }
}
