// Cloth ends, hair, braids, earrings and long necklaces that move on their
// own. Blender gives each a chain of bones (scripts/blender/figure/soft.py)
// and records where every node of it rests on the body. Here each node is a
// particle that seeks that place, carried along by the pose, while it has its
// own weight and speed and the air drags on it. So a sash streams behind a
// run, swings on after a stop, and hangs straight down when he flies level;
// and because each node knows how far it may stray and which way the body
// lies, nothing sinks into him or flies off.

import * as THREE from 'three';
import { clamp } from '../core/math.js';

const STEP = 1 / 60;
const _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _toModel = new THREE.Matrix4();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _before = new THREE.Vector3();

/** The breeze: slow gusts, shared by everyone. */
export const wind = new THREE.Vector3(0.6, 0, 0.35);

/** Limbs that cloth must stay outside of: [from, to, radius]. */
const LIMBS = [
  ['LeftUpLeg', 'LeftLeg', 0.082, 0.062], ['RightUpLeg', 'RightLeg', 0.082, 0.062],
  ['LeftLeg', 'LeftFoot', 0.060, 0.042], ['RightLeg', 'RightFoot', 0.060, 0.042],
];

/** Arms, which hair and shawls slide off. */
const ARMS = [
  ['LeftArm', 'LeftForeArm', 0.062, 0.050], ['RightArm', 'RightForeArm', 0.062, 0.050],
];

const _n1 = new THREE.Vector3();
/** How far p stands off the chest, whose nearest points (at, facing out) are given; its outward way is left in _n1. */
function off(pad, near, at, out, p, lx, ly, lz, scale) {
  if (!pad) return Infinity;
  let f = 0, all = 0, nx = 0, ny = 0, nz = 0;
  const e = 2e-4 * scale * scale;
  for (let k = 0; k < near.length; k++) {
    const q = at[near[k]], n = out[near[k]], dx = p.x - q.x + lx, dy = p.y - q.y + ly, dz = p.z - q.z + lz;
    const d2 = dx * dx + dy * dy + dz * dz + e, w = 1 / (d2 * d2);
    f += w * (dx * n.x + dy * n.y + dz * n.z); all += w; nx += n.x * w; ny += n.y * w; nz += n.z * w;
  }
  _n1.set(nx, ny, nz).normalize();
  return f / all;
}

export class Soft {
  /**
   * data: the chains, as Blender wrote them. bones: name -> bone. model: the
   * figure's own space (its bones at rest when this is made).
   */
  constructor(data, bones, model) {
    this.model = model;
    this.chains = [];
    this.time = Math.random() * 20;
    this.h = STEP;
    this.live = false;
    this.idle = 0;
    this.water = -Infinity; // height of the water he is in
    this.wet = 0;           // 0 dry .. 1 dripping: heavy, and slow to stir
    this.flow = new THREE.Vector3(); // the air as he meets it
    model.updateMatrixWorld(true);
    _toModel.copy(model.matrixWorld).invert();
    // The body bones that anything hangs from, and their places at rest.
    this.anchors = new Map();
    const anchor = (name) => {
      let a = this.anchors.get(name);
      if (!a && bones[name]) {
        const rest = _m.multiplyMatrices(_toModel, bones[name].matrixWorld).clone();
        a = { bone: bones[name], inv: rest.invert(), now: new THREE.Matrix4() };
        this.anchors.set(name, a);
      }
      return a;
    };
    for (const c of data) {
      if (c.b.length && !bones[c.b[0]]) continue;
      const n = c.p.length;
      const ch = {
        ...c, n, at: c.p.map((p) => new THREE.Vector3(...p)), out: c.n.map((p) => new THREE.Vector3(...p)),
        links: c.b.map((b) => ({ bone: bones[b], rest: new THREE.Matrix4().multiplyMatrices(_toModel, bones[b].matrixWorld) })),
        w: c.w.map((row) => row.map(([b, w]) => [anchor(b), w]).filter((x) => x[0])),
        // Per node, in the world: place of rest, outward, turn; particle now and before.
        T: [], O: [], Q: [], p: [], o: [], len: [], pull: [], loose: [], legs: !['hair', 'braid', 'beard', 'drop', 'string', 'hang', 'pad'].includes(c.kind), phase: Math.random() * 6,
      };
      ch.e = ch.w.map((r) => r.map(([a]) => a.now.elements));
      // Weights are rounded in the file: they must add to exactly 1, or far from
      // the origin the whole garment slides off.
      ch.g = ch.w.map((r) => { const all = r.reduce((n, [, w]) => n + w, 0) || 1; return Float64Array.from(r, ([, w]) => w / all); });
      let L = 0;
      for (let i = 0; i < n; i++) {
        if (i) { ch.len.push(ch.at[i].distanceTo(ch.at[i - 1])); L += ch.len[i - 1]; }
        ch.T.push(new THREE.Vector3()); ch.O.push(new THREE.Vector3()); ch.Q.push(new THREE.Quaternion());
        ch.p.push(new THREE.Vector3()); ch.o.push(new THREE.Vector3());
      }
      let d = 0;
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 1;
        if (i) d += ch.len[i - 1];
        const w = c.pull[0] + (c.pull[1] - c.pull[0]) * t;
        ch.pull.push(w * w);
        ch.loose.push(c.loose * d);
      }
      this.chains.push(ch);
    }
    // Strings of beads, their pendants, and the chest they lie on.
    const pad = (this.pad = this.chains.find((c) => c.kind === 'pad'));
    this.strings = this.chains.filter((c) => c.kind === 'string');
    for (const c of this.strings) {
      c.L = c.T.map(() => new THREE.Vector3());
      const beads = c.at.map((p, i) => ({ p, i }));
      c.hang = this.chains.find((h) => h.on?.[0] === c.id);
      if (c.hang) { c.hang.L = c.hang.T.map(() => new THREE.Vector3()); beads.push({ p: c.hang.at[1] }); }
      // What of the chest is near each bead, and how far off it lies at rest.
      c.near = beads.map(({ p }) => pad ? pad.at.map((q, k) => [q.distanceToSquared(p), k]).sort((a, b) => a[0] - b[0]).slice(0, 9).map((x) => x[1]) : []);
      c.off = beads.map(({ p }, i) => Math.min(c.r, off(pad, c.near[i], pad?.at, pad?.out, p, 0, 0, 0, 1)));
      // No bead can be further from where the string is held than there is thread.
      c.far = [];
      const first = c.pin.indexOf(0) - 1, last = c.pin.lastIndexOf(0) + 1;
      c.first = first; c.last = last;
      for (let i = first + 1, d = 0; i < last; i++) { d += c.len[i - 1]; c.far[i] = [d]; }
      for (let i = last - 1, d = 0; i > first; i--) { d += c.len[i]; c.far[i].push(d); }
    }
    this.list = [...this.anchors.values()];
    // Neighbours in one garment keep their distance.
    this.pairs = [];
    const rings = new Map();
    for (const c of this.chains) if (c.ring !== undefined) (rings.get(c.ring) ?? rings.set(c.ring, []).get(c.ring)).push(c);
    for (const r of rings.values()) {
      for (let i = 0; i < r.length - (r[0].closed && r.length > 2 ? 0 : 1); i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        for (let k = 1; k < Math.min(a.n, b.n); k++) this.pairs.push([a, b, k, a.at[k].distanceTo(b.at[k])]);
      }
    }
    const rods = (list) => list.filter((l) => bones[l[0]] && bones[l[1]]).map((l) => ({ a: bones[l[0]], b: bones[l[1]], ra: l[2], rb: l[3], A: new THREE.Vector3(), B: new THREE.Vector3() }));
    this.limbs = rods(LIMBS);
    this.arms = rods(ARMS);
    for (const c of this.chains) c.rods = c.kind === 'hair' || c.kind === 'braid' ? this.arms : c.legs ? this.limbs : null;
    // Skirts go round both legs, a trouser's hem round its own.
    this.skirts = [...rings.values()].filter((r) => r[0].kind === 'skirt' || r[0].kind === 'hem');
    for (const r of this.skirts) {
      const mid = r.reduce((x, c) => x + c.at[c.n - 1].x, 0) / r.length;
      const own = this.limbs.filter((l) => r[0].kind === 'skirt' || Math.sign(_a.setFromMatrixPosition(l.b.matrixWorld).applyMatrix4(_toModel).x) === Math.sign(mid))
        // A man's calf swells behind, just under the knee.
        .map((l) => (r[0].kind === 'hem' && l.rb < 0.05 ? { ...l, ra: 0.088, rb: 0.056 } : l));
      for (const c of r) { c.round = own; c.S = c.T.map(() => new THREE.Vector3()); }
    }
  }

  /** Where the pose puts every node. */
  rest(scale) {
    for (const a of this.list) a.now.multiplyMatrices(a.bone.matrixWorld, a.inv);
    // Written out flat: this runs for every node of every figure, every tick.
    for (const c of this.chains) {
      for (let i = 0; i < c.n; i++) {
        const E = c.e[i], G = c.g[i];
        let a0 = 0, a1 = 0, a2 = 0, a4 = 0, a5 = 0, a6 = 0, a8 = 0, a9 = 0, a10 = 0, tx = 0, ty = 0, tz = 0;
        for (let k = 0; k < G.length; k++) {
          const f = E[k], w = G[k];
          a0 += f[0] * w; a1 += f[1] * w; a2 += f[2] * w;
          a4 += f[4] * w; a5 += f[5] * w; a6 += f[6] * w;
          a8 += f[8] * w; a9 += f[9] * w; a10 += f[10] * w;
          tx += f[12] * w; ty += f[13] * w; tz += f[14] * w;
        }
        const p = c.at[i], o = c.out[i], T = c.T[i], O = c.O[i];
        T.x = a0 * p.x + a4 * p.y + a8 * p.z + tx; T.y = a1 * p.x + a5 * p.y + a9 * p.z + ty; T.z = a2 * p.x + a6 * p.y + a10 * p.z + tz;
        const ox = a0 * o.x + a4 * o.y + a8 * o.z, oy = a1 * o.x + a5 * o.y + a9 * o.z, oz = a2 * o.x + a6 * o.y + a10 * o.z;
        const ol = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
        O.x = ox * ol; O.y = oy * ol; O.z = oz * ol;
        // Its turn: x as it is, y squared to it, z across both.
        const xl = 1 / (Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2) || 1);
        const x0 = a0 * xl, x1 = a1 * xl, x2 = a2 * xl, d = a4 * x0 + a5 * x1 + a6 * x2;
        let y0 = a4 - x0 * d, y1 = a5 - x1 * d, y2 = a6 - x2 * d;
        const yl = 1 / (Math.sqrt(y0 * y0 + y1 * y1 + y2 * y2) || 1);
        y0 *= yl; y1 *= yl; y2 *= yl;
        const e = _n.elements;
        e[0] = x0; e[1] = x1; e[2] = x2; e[4] = y0; e[5] = y1; e[6] = y2;
        e[8] = x1 * y2 - x2 * y1; e[9] = x2 * y0 - x0 * y2; e[10] = x0 * y1 - x1 * y0;
        c.Q[i].setFromRotationMatrix(_n);
      }
    }
    // A skirt's outward is away from its middle, however the legs bend.
    for (const r of this.skirts) {
      for (let i = 1; i < r[0].n; i++) {
        _a.set(0, 0, 0);
        for (const c of r) _a.add(c.T[i]);
        _a.multiplyScalar(1 / r.length);
        for (const c of r) c.S[i].subVectors(c.T[i], _a).normalize();
      }
    }
    for (const l of this.limbs) { l.A.setFromMatrixPosition(l.a.matrixWorld); l.B.setFromMatrixPosition(l.b.matrixWorld); }
    for (const l of this.arms) { l.A.setFromMatrixPosition(l.a.matrixWorld); l.B.setFromMatrixPosition(l.b.matrixWorld); }
    this.scale = scale;
  }

  /** Put every particle on its place, at rest. */
  settle() {
    for (const c of this.chains) for (let i = 0; i < c.n; i++) { c.p[i].copy(c.T[i]); c.o[i].copy(c.T[i]); c.L?.[i].copy(c.T[i]); }
    this.live = true;
  }

  /**
   * dt: seconds. scale: metres in the world per metre of the figure.
   * full: false for a figure too far off to need it (it only follows the pose).
   * floor: world height nothing hangs below.
   */
  update(dt, scale, full = true, floor = -Infinity) {
    if (!this.chains.length) return;
    // Far off it only follows the pose, and not on every tick.
    if (!full && this.live && this.idle++ % 4) return;
    const before = _before.copy(this.chains[0].T[0]);
    this.rest(scale);
    if (dt > 0 && this.live) this.flow.lerp(_a.subVectors(before, this.chains[0].T[0]).divideScalar(dt).clampLength(0, 120).add(wind), 1 - Math.exp(-6 * dt));
    // A cut, a respawn: start again from the pose.
    if (!full || !this.live || before.distanceTo(this.chains[0].T[0]) > 6 * Math.max(1, scale)) this.settle();
    if (full && dt > 0) {
      // Slow frames are cut into even steps, the body moving on evenly between.
      const all = Math.min(dt, STEP * 4), steps = Math.ceil(all / STEP - 0.05), h = all / steps;
      for (let s = 0; s < steps; s++) { this.step(h, (s + 1) / steps, before, scale, floor); this.h = h; }
    }
    this.pose();
  }

  step(h, t, before, scale, floor) {
    this.time += h;
    const G = 9.8 * Math.sqrt(scale);
    const gust = 0.75 + 0.45 * Math.sin(this.time * 0.9) + 0.3 * Math.sin(this.time * 2.3 + 1);
    const wx = wind.x * gust, wz = wind.z * gust;
    // How far the whole body still has to go this frame.
    const T0 = this.chains[0].T[0];
    // Swift air makes cloth and hair ripple: a wave runs down from the root.
    const F = this.flow, speed = F.length() / Math.sqrt(scale), flap = Math.min(1, speed / 26) * (1 - 0.6 * this.wet);
    const lag = 1 - t, lx = (T0.x - before.x) * lag, ly = (T0.y - before.y) * lag, lz = (T0.z - before.z) * lag;
    for (const c of this.strings) this.string(c, h, scale, lx, ly, lz, G);
    for (const c of this.chains) {
      if (c.kind === 'string' || c.kind === 'hang' || c.kind === 'pad') continue;
      const air = (c.air / Math.sqrt(scale)) * (1 - 0.45 * this.wet);
      const dry = Math.exp(-(1.6 + air) * h) * (h / this.h), under = Math.exp(-(5.5 + 3 * c.air) * h) * (h / this.h);
      const light = c.kind !== 'drop'; // gold sinks, cloth and hair hang in the water
      for (let i = 0; i < c.n; i++) {
        const p = c.p[i], o = c.o[i], T = c.T[i];
        const tx = T.x - lx, ty = T.y - ly, tz = T.z - lz;
        if (i === 0) { o.copy(p); p.set(tx, ty, tz); continue; }
        const sunk = p.y < this.water, damp = sunk ? under : dry, g = sunk && light ? G * 0.06 : G;
        const vx = (p.x - o.x) * damp, vy = (p.y - o.y) * damp, vz = (p.z - o.z) * damp;
        o.copy(p);
        // The shape at rest already carries its own weight: what is left is
        // the difference between down and what the pose calls down.
        _a.set(0, sunk ? g : G, 0).applyQuaternion(c.Q[i]);
        const k = c.pull[i] * (sunk && light ? 0.45 : 1), hh = h * h;
        const flick = 0.5 + 0.5 * Math.sin(this.time * 5.1 + i * 1.7 + T.x * 3 + T.z * 2);
        p.x += vx + hh * (k * (tx - p.x) + _a.x + air * wx * (1 + flick));
        p.y += vy + hh * (k * (ty - p.y) + _a.y - g);
        p.z += vz + hh * (k * (tz - p.z) + _a.z + air * wz * (1 + flick));
        if (sunk && light) {
          // A slow swell carries it about.
          const s = this.time * 1.3 + i * 0.9;
          p.x += hh * 2.2 * Math.sin(s + T.z * 2); p.y += hh * 1.6 * Math.sin(s * 0.8 + 2); p.z += hh * 2.2 * Math.cos(s + T.x * 2);
        } else if (flap > 0.08 && light) {
          const O = c.O[i], w = hh * flap * flap * c.air * 95 * (i / (c.n - 1)) * Math.sin(this.time * (13 + 12 * flap) - i * 1.9 + c.phase);
          p.x += O.x * w; p.y += O.y * w; p.z += O.z * w;
        }
      }
    }
    for (let it = 0; it < 2; it++) {
      // A skirt goes over the legs between its folds as well as at them.
      for (const [a, b, k] of this.pairs) {
        if (!a.round) continue;
        _a.addVectors(a.p[k], b.p[k]).multiplyScalar(0.5);
        _b.addVectors(a.S[k], b.S[k]).normalize();
        const e = this.over(a.round, _a, _b, scale, lx, ly, lz);
        if (e > 0) { a.p[k].addScaledVector(_b, e); b.p[k].addScaledVector(_b, e); }
      }
      for (const [a, b, k, d0] of this.pairs) {
        const p = a.p[k], q = b.p[k];
        _a.subVectors(q, p);
        const d = _a.length() || 1e-6, r = d0 * scale;
        const e = d > r * 1.12 ? d - r * 1.12 : d < r * 0.6 ? d - r * 0.6 : 0;
        if (e) { _a.multiplyScalar((e / d) * 0.5); p.add(_a); q.sub(_a); }
      }
      for (const c of this.chains) {
        if (c.kind === 'string' || c.kind === 'hang' || c.kind === 'pad') continue;
        for (let i = 1; i < c.n; i++) {
          const p = c.p[i], T = c.T[i], O = c.O[i];
          const tx = T.x - lx, ty = T.y - ly, tz = T.z - lz;
          // Not into the body.
          let dx = p.x - tx, dy = p.y - ty, dz = p.z - tz;
          const inn = dx * O.x + dy * O.y + dz * O.z + c.back * scale;
          if (inn < 0) { p.addScaledVector(O, -inn); dx = p.x - tx; dy = p.y - ty; dz = p.z - tz; }
          if (c.rods && !c.round) { this.clear(c.rods, p, scale, lx, ly, lz); dx = p.x - tx; dy = p.y - ty; dz = p.z - tz; }
          // Not too far from its place; softly near the limit.
          const d = Math.hypot(dx, dy, dz);
          let lim = c.loose[i] * scale;
          if (c.free && d > 1e-6) lim *= 1 + c.free * Math.max(0, (dx * O.x + dy * O.y + dz * O.z) / d) ** 2;
          if (d > lim * 0.6) {
            const to = lim * (0.6 + 0.4 * (1 - Math.exp(-(d - lim * 0.6) / (lim * 0.4)))), f = to / d;
            p.set(tx + dx * f, ty + dy * f, tz + dz * f);
          }
          if (c.round) {
            p.addScaledVector(c.S[i], this.over(c.round, p, c.S[i], scale, lx, ly, lz));
            _b.addVectors(p, c.p[i - 1]).multiplyScalar(0.5);
            p.addScaledVector(c.S[i], this.over(c.round, _b, c.S[i], scale, lx, ly, lz) * 1.5);
          }
          // And no longer than it is.
          const q = c.p[i - 1];
          _a.subVectors(p, q);
          const l = _a.length() || 1e-6;
          p.copy(q).addScaledVector(_a, (c.len[i - 1] * scale) / l);
          if (p.y < floor + 0.01) p.y = floor + 0.01;
        }
      }
    }
  }

  /**
   * A string of beads: a thread that cannot stretch, held at the nape and over
   * the shoulders, with the weight of the beads on it. It lies on the chest
   * and drags there, slides as he turns, and swings clear when he leans over.
   */
  string(c, h, scale, lx, ly, lz, G) {
    const P = this.pad, H = c.hang, mid = H?.on[1], a = c.first, b = c.last, hh = h * h, r = h / this.h;
    const most = 1.5 * Math.sqrt(scale) * h, own = Math.exp(-4 * h), air = Math.exp((-c.air * h) / Math.sqrt(scale)), sunk = Math.exp(-4 * h);
    const fall = (p, o, T, L) => {
      // Where the body carried this place since the last step.
      const bx = T.x - lx - L.x, by = T.y - ly - L.y, bz = T.z - lz - L.z, w = p.y < this.water ? sunk : air;
      let ex = (p.x - o.x) * r - bx, ey = (p.y - o.y) * r - by, ez = (p.z - o.z) * r - bz;
      // Lying on cloth and skin it is carried along: it swings, but does not fly in his face.
      const e = Math.hypot(ex, ey, ez), cap = most / Math.max(e, 1e-9), q = own * Math.min(1, cap); ex *= q; ey *= q; ez *= q;
      const vx = (bx + ex) * w, vy = (by + ey) * w, vz = (bz + ez) * w;
      o.copy(p);
      p.x += vx; p.y += vy - hh * G; p.z += vz;
    };
    for (let i = 0; i < c.n; i++) {
      if (i > a && i < b) fall(c.p[i], c.o[i], c.T[i], c.L[i]);
      else { c.o[i].copy(c.p[i]); c.p[i].set(c.T[i].x - lx, c.T[i].y - ly, c.T[i].z - lz); }
    }
    if (H) fall(H.p[1], H.o[1], H.T[1], H.L[1]);
    const tie = (p, q, len, wp, wq, least) => {
      const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const want = d > len ? len : d < len * least ? len * least : d;
      if (want === d) return;
      const f = (d - want) / d / (wp + wq), x = dx * f, y = dy * f, z = dz * f;
      p.x += x * wp; p.y += y * wp; p.z += z * wp; q.x -= x * wq; q.y -= y * wq; q.z -= z * wq;
    };
    // Out of the chest, and held back by it where it rubs.
    const lie = (p, o, T, L, near, gap, last) => {
      const e = gap * scale - off(P, near, P.T, P.O, p, lx, ly, lz, scale);
      if (e <= 0) return;
      const k = Math.min(e, 0.04 * scale);
      p.x += _n1.x * k; p.y += _n1.y * k; p.z += _n1.z * k;
      if (!last) return;
      const vx = p.x - o.x - (T.x - lx - L.x), vy = p.y - o.y - (T.y - ly - L.y), vz = p.z - o.z - (T.z - lz - L.z), n = vx * _n1.x + vy * _n1.y + vz * _n1.z;
      p.x -= (vx - n * _n1.x) * 0.22; p.y -= (vy - n * _n1.y) * 0.22; p.z -= (vz - n * _n1.z) * 0.22;
    };
    for (let it = 0; it < 6; it++) {
      for (let k = a; k < b; k++) {
        const i = it % 2 ? a + b - 1 - k : k; // from one end, then from the other
        tie(c.p[i], c.p[i + 1], c.len[i] * scale, i > a ? 1 : 0, i + 1 < b ? 1 : 0, 0.93);
      }
      for (let i = a + 1; i < b; i++) { tie(c.p[a], c.p[i], c.far[i][0] * scale, 0, 1, 0); tie(c.p[b], c.p[i], c.far[i][1] * scale, 0, 1, 0); }
      if (H) tie(c.p[mid], H.p[1], H.len[0] * scale, 0.25, 1, 1);
      if (P && it % 2) {
        for (let i = a + 1; i < b; i++) lie(c.p[i], c.o[i], c.T[i], c.L[i], c.near[i], c.off[i], it === 5);
        if (H) lie(H.p[1], H.o[1], H.T[1], H.L[1], c.near[c.n], c.off[c.n], it === 5);
      }
    }
    for (let i = 0; i < c.n; i++) c.L[i].set(c.T[i].x - lx, c.T[i].y - ly, c.T[i].z - lz);
    if (H) { H.o[0].copy(H.p[0]); H.p[0].copy(c.p[mid]); H.L[1].set(H.T[1].x - lx, H.T[1].y - ly, H.T[1].z - lz); }
  }

  /** Hold a point outside these limbs (they are tapered rods). */
  clear(rods, p, scale, lx, ly, lz) {
    for (const l of rods) {
      const ax = l.A.x - lx, ay = l.A.y - ly, az = l.A.z - lz;
      const bx = l.B.x - l.A.x, by = l.B.y - l.A.y, bz = l.B.z - l.A.z;
      const t = clamp(((p.x - ax) * bx + (p.y - ay) * by + (p.z - az) * bz) / (bx * bx + by * by + bz * bz), 0, 1);
      const dx = p.x - ax - bx * t, dy = p.y - ay - by * t, dz = p.z - az - bz * t;
      const r = (l.ra + (l.rb - l.ra) * t) * scale, d = Math.hypot(dx, dy, dz);
      if (d < r && d > 1e-5) { const k = r / d - 1; p.x += dx * k; p.y += dy * k; p.z += dz * k; }
    }
  }

  /** How far a point of a skirt must go out, along O, to lie over these limbs. */
  over(limbs, p, O, scale, lx, ly, lz) {
    let e = 0;
    for (const l of limbs) {
      const ax = l.A.x - lx, ay = l.A.y - ly, az = l.A.z - lz;
      const bx = l.B.x - l.A.x, by = l.B.y - l.A.y, bz = l.B.z - l.A.z;
      const t = clamp(((p.x - ax) * bx + (p.y - ay) * by + (p.z - az) * bz) / (bx * bx + by * by + bz * bz), 0, 1);
      const dx = p.x - ax - bx * t, dy = p.y - ay - by * t, dz = p.z - az - bz * t;
      const r = (l.ra + (l.rb - l.ra) * t + 0.012) * scale, out = dx * O.x + dy * O.y + dz * O.z;
      const side = dx * dx + dy * dy + dz * dz - out * out;
      if (side < r * r) e = Math.max(e, Math.sqrt(r * r - side) - out);
    }
    return Math.min(e, 0.35 * scale);
  }

  /** Turn the bones so that each reaches from its node to the next. */
  pose() {
    let parent = null;
    for (const c of this.chains) {
      for (let i = 0; i < c.links.length; i++) {
        const { bone, rest } = c.links[i];
        _a.subVectors(c.at[i + 1], c.at[i]).normalize().applyQuaternion(c.Q[i]);
        _b.subVectors(c.p[i + 1], c.p[i]).normalize();
        _q.setFromUnitVectors(_a, _b).multiply(c.Q[i]);
        // world = place . turn . scale . (rest, about its node)
        _m.compose(c.p[i], _q, _s.setScalar(this.scale));
        _n.copy(rest);
        _n.elements[12] -= c.at[i].x; _n.elements[13] -= c.at[i].y; _n.elements[14] -= c.at[i].z;
        _m.multiply(_n);
        if (bone.parent !== parent) { parent = bone.parent; _inv.copy(parent.matrixWorld).invert(); }
        bone.matrixWorld.copy(_m);
        _m.premultiply(_inv).decompose(_p, _q2, _s);
        bone.position.copy(_p); bone.quaternion.copy(_q2); bone.scale.copy(_s);
      }
    }
  }
}
