// Things that stand about and are not built in: jars, chests, tables,
// instruments, standing lamps, and the great lamps that hang. Each has a true
// weight and shape. He can shoulder them along, knock them over, send them
// flying with the mace; jars break. What is still is asleep and costs nothing,
// and is then as solid as a wall for everyone, the camera too.

import * as THREE from 'three';
import { assets } from './assets.js';
import { meshSolid, solidOf } from './solid.js';
import { heightAt } from './terrain.js';
import { clamp, damp } from '../core/math.js';

// kg at its modelled size; round: a turned shape; grip on the floor; what it sounds like.
const KIND = {
  jar: { kg: 52, round: 0.46, mu: 0.55, bounce: 0.12, sound: ['thud', 1.5], frail: 5.2 },
  chest: { kg: 210, mu: 0.6, bounce: 0.03, sound: ['thud', 0.8] },
  feast: { kg: 95, mu: 0.5, bounce: 0.05, sound: ['thud', 1.0] },
  vina: { kg: 7, mu: 0.45, bounce: 0.18, sound: ['bell', 0.8] },
  mridanga: { kg: 9, mu: 0.4, bounce: 0.3, sound: ['thud', 2.0] },
  lamppost: { kg: 64, mu: 0.5, bounce: 0.1, sound: ['clang', 0.7], low: 0.55 },
  claypot: { kg: 11, round: 0.30, mu: 0.5, bounce: 0.12, sound: ['thud', 1.9], frail: 3.6 },
  basketful: { kg: 9, round: 0.30, mu: 0.7, bounce: 0.06, sound: ['thud', 1.7] },
  sack: { kg: 34, round: 0.31, mu: 0.8, bounce: 0.01, sound: ['thud', 1.2] },
  crownpot: { kg: 22, mu: 0.5, bounce: 0.1, sound: ['clang', 1.1] },
};
const G = 22, SUB = 2, R = 0.045;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _r = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** The sheet's material wants a painter's colour, baked shade and a room beside each corner. */
export function dressed(g) {
  const n = g.attributes.position.count, ao = g.attributes.color, out = new THREE.BufferGeometry();
  const col = new Uint8Array(n * 4).fill(255);
  for (let i = 0; i < n; i++) col[i * 4 + 3] = ao.getX(i) * 255;
  out.setAttribute('position', g.attributes.position); out.setAttribute('normal', g.attributes.normal); out.setAttribute('uv', g.attributes.uv);
  out.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  out.setAttribute('room', new THREE.BufferAttribute(new Float32Array(n), 1));
  out.setIndex(g.index);
  return out;
}

/** Its outermost corners about its middle: where it touches the ground. */
function corners(g, s, mid) {
  const P = g.attributes.position, seen = new Set(), out = [];
  const dirs = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 1]) for (const z of [-1, 0, 1]) dirs.push([x, y, z]);
  for (let i = 0; i < 8; i++) dirs.push([Math.cos(i * 0.785), 0, Math.sin(i * 0.785)]);
  for (const d of dirs) {
    let best = -1e9, at = 0;
    for (let i = 0; i < P.count; i++) { const v = P.getX(i) * s.x * d[0] + P.getY(i) * s.y * d[1] + P.getZ(i) * s.z * d[2]; if (v > best + 1e-5) { best = v; at = i; } }
    const v = new THREE.Vector3(P.getX(at) * s.x, P.getY(at) * s.y, P.getZ(at) * s.z).sub(mid);
    const k = `${Math.round(v.x * 14)},${Math.round(v.y * 14)},${Math.round(v.z * 14)}`;
    if (seen.has(k)) continue;
    seen.add(k); v.multiplyScalar(Math.max(0.2, 1 - R / v.length())); out.push(v);
  }
  return out;
}

export class Loose {
  constructor(list, hung, world, mats, parent) {
    this.world = world; this.all = []; this.sets = {}; this.group = new THREE.Group(); parent.add(this.group);
    const by = {};
    for (const l of list) (by[l.name] ??= []).push(l);
    for (const [name, L] of Object.entries(by)) {
      const g = assets.parts.get(name), K = KIND[name], mesh = new THREE.InstancedMesh(dressed(g), mats.sheet, L.length);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.group.add(mesh); this.sets[name] = mesh;
      g.computeBoundingBox();
      L.forEach((l, i) => {
        const bb = g.boundingBox, s = l.s, half = bb.getSize(new THREE.Vector3()).multiply(s).multiplyScalar(0.5);
        const mid = bb.getCenter(new THREE.Vector3()).multiply(s);
        // A lamp's weight is in its foot.
        if (K.low) mid.y = bb.min.y * s.y + half.y * 2 * (K.low - 0.2);
        const vol = s.x * s.y * s.z, kg = K.kg * vol, w = half.x * 2, h = half.y * 2, d = half.z * 2, J = kg / 12 * 1.15;
        const o = { name, K, i, mesh, s, half, mid, off: bb.getCenter(new THREE.Vector3()).multiply(s).sub(mid), kg, pts: corners(g, s, mid),
          inv: new THREE.Vector3(1 / (J * (h * h + d * d)), 1 / (J * (w * w + d * d)), 1 / (J * (w * w + h * h))), reach: half.length(),
          p: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), awake: false, quiet: 0, broken: false, loud: 0, lamp: l.lamp ?? null, glow: l.glow ?? null, home: l, set: { off: false } };
        this.all.push(o); this.back(o);
      });
    }
    this.hung = hung.map((h) => this.hang(h, mats));
    this.shards = []; this.shardMesh = null; this.mats = mats;
  }

  /** As it stood at first. */
  back(o) {
    const l = o.home;
    o.q.setFromAxisAngle(_u.set(0, 1, 0), l.yaw); o.p.copy(o.mid).applyQuaternion(o.q).add(l.at);
    o.v.set(0, 0, 0); o.w.set(0, 0, 0); o.awake = false; o.broken = false;
    if (o.lamp) o.lamp.out = false;
    if (o.glow) o.glow.dim = 1;
    this.still(o, true); this.place(o);
  }

  reset() { for (const o of this.all) if (o.moved || o.broken) { o.moved = false; this.back(o); } for (const h of this.hung) { h.x = h.z = h.vx = h.vz = 0; h.live = true; } for (const s of this.shards) s.t = 1e9; }

  place(o) {
    if (o.broken) _m.copy(ZERO);
    else _m.compose(_a.copy(o.mid).negate().applyQuaternion(o.q).add(o.p), o.q, o.s);
    o.mesh.setMatrixAt(o.i, _m); o.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Asleep: part of the world, in the shape and pose it has. */
  still(o, upright = false) {
    const C = this.world.collider;
    if (o.box) C.remove(o.box);
    _a.copy(o.mid).negate().applyQuaternion(o.q).add(o.p);
    const g = assets.parts.get(o.name);
    if (upright) o.box = C.addMesh(solidOf(o.name, g), _a.x, _a.y, _a.z, o.s.x, o.s.y, o.s.z, o.home.yaw, 'loose');
    else {
      const P = g.attributes.position, V = new Float32Array(P.count * 3);
      _m.compose(_b.set(0, 0, 0), o.q, o.s);
      for (let i = 0; i < P.count; i++) _c.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(_m).toArray(V, i * 3);
      o.box = C.addMesh(meshSolid(V, g.index.array), _a.x, _a.y, _a.z, 1, 1, 1, 0, 'loose');
    }
    o.box.loose = o; o.box.set = o.set; o.set.off = false;
  }

  wake(o) { o.quiet = 0; if (o.awake || o.broken) return; o.awake = o.moved = true; o.set.off = true; }

  // ------------------------------------------------------------- shapes
  /** The way out of o for a ball at c of radius r: fills _n, returns the depth. */
  out(o, c, r) {
    _a.copy(c).sub(o.p).sub(_b.copy(o.off).applyQuaternion(o.q)).applyQuaternion(_q.copy(o.q).invert());
    const h = o.half;
    if (o.K.round || o.name === 'lamppost') {
      const post = o.name === 'lamppost' && Math.abs(_a.y) < h.y * 0.84, R0 = post ? h.x * 0.24 : Math.max(h.x, h.z), d = Math.hypot(_a.x, _a.z), side = R0 + r - d, up = h.y + r - Math.abs(_a.y);
      if (side <= 0 || up <= 0) return 0;
      if (side < up || d > R0) { if (d < 1e-4) _n.set(1, 0, 0); else _n.set(_a.x / d, 0, _a.z / d); _n.applyQuaternion(o.q); return side; }
      _n.set(0, Math.sign(_a.y), 0).applyQuaternion(o.q); return up;
    }
    const x = h.x + r - Math.abs(_a.x), y = h.y + r - Math.abs(_a.y), z = h.z + r - Math.abs(_a.z);
    if (x <= 0 || y <= 0 || z <= 0) return 0;
    if (x < y && x < z) _n.set(Math.sign(_a.x), 0, 0); else if (y < z) _n.set(0, Math.sign(_a.y), 0); else _n.set(0, 0, Math.sign(_a.z));
    _n.applyQuaternion(o.q); return Math.min(x, y, z);
  }

  /** An impulse J (kg m/s) at a point of the world. */
  kick(o, J, at) {
    o.v.addScaledVector(J, 1 / o.kg);
    _r.copy(at).sub(o.p).cross(J).applyQuaternion(_q.copy(o.q).invert()).multiply(o.inv).applyQuaternion(o.q);
    o.w.add(_r);
    const w = o.w.length(); if (w > 16) o.w.multiplyScalar(16 / w);
  }

  /** How readily the point at r (from its middle) gives way along n. */
  give(o, r, n) {
    _t.copy(r).cross(n).applyQuaternion(_q.copy(o.q).invert()); const k = _t.x * _t.x * o.inv.x + _t.y * _t.y * o.inv.y + _t.z * _t.z * o.inv.z;
    return 1 / o.kg + k;
  }

  /** A contact at point `at`, pushed out along n by something moving at `u`. */
  touch(o, at, n, depth, u, mu, bounce, dt) {
    const r = _c.copy(at).sub(o.p), rx = r.x, ry = r.y, rz = r.z;
    const vx = o.v.x + o.w.y * rz - o.w.z * ry - u.x, vy = o.v.y + o.w.z * rx - o.w.x * rz - u.y, vz = o.v.z + o.w.x * ry - o.w.y * rx - u.z;
    const vn = vx * n.x + vy * n.y + vz * n.z;
    let j = 0;
    if (vn < 0) {
      j = -(1 + (vn < -1 ? bounce : 0)) * vn / this.give(o, r, n);
      const J = _s.copy(n).multiplyScalar(j), tx = vx - vn * n.x, ty = vy - vn * n.y, tz = vz - vn * n.z, tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-3) {
        _u.set(tx / tl, ty / tl, tz / tl);
        const f = Math.min(mu * j, tl / this.give(o, r, _u));
        J.addScaledVector(_u, -f);
      }
      this.kick(o, J, at);
      if (-vn > 1.3) this.knock(o, -vn);
    }
    return -Math.min(0, vn);
  }

  knock(o, v) {
    const g = this.g;
    if (o.K.frail && v > o.K.frail) { this.shatter(o); return; }
    if (o.loud > 0 || !g) return;
    o.loud = 0.16;
    const d = o.p.distanceTo(g.camera.position);
    g.audio.play(o.K.sound[0], clamp(v / 7, 0.08, 0.8) / (1 + d * 0.06), o.K.sound[1] * (0.92 + Math.random() * 0.16));
  }

  // ------------------------------------------------------------- breaking
  shatter(o, dir = null) {
    if (o.broken) return;
    const g = this.g;
    o.broken = true; o.awake = false; o.moved = true; o.set.off = true; this.place(o);
    g.audio.play('clang', 0.35, 2.1); g.audio.play('thud', 0.8, 1.7); g.audio.play('splash', 0.35, 1.5);
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * 6.28, h = Math.random();
      this.shard(_a.set(o.p.x + Math.cos(a) * o.half.x * 0.7, o.p.y + (h - 0.5) * o.half.y * 1.6, o.p.z + Math.sin(a) * o.half.z * 0.7), _b.set(Math.cos(a) * (1 + 2 * Math.random()), 1 + 2.4 * Math.random(), Math.sin(a) * (1 + 2 * Math.random())).addScaledVector(o.v, 0.6).add(dir ? _c.copy(dir).multiplyScalar(2.4 * Math.random()) : _c.set(0, 0, 0)), 0.10 + 0.16 * Math.random());
    }
    for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, v = Math.random() * 2.6; g.fx.spawn('splash', o.p.x, o.p.y - 0.1, o.p.z, Math.cos(a) * v, 1 + Math.random() * 2, Math.sin(a) * v, 0.7, 0.06 + Math.random() * 0.09, 0.4); }
    for (let i = 0; i < 8; i++) g.fx.spawn('dust', o.p.x, o.p.y - o.half.y * 0.6, o.p.z, (Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2, 0.9, 0.25, 1.6);
  }

  shard(at, v, size) {
    if (!this.shardMesh) {
      // A curved piece of a pot's wall.
      const P = [], I = [], n = 4, src = dressed(assets.parts.get('jar')), uv = src.attributes.uv;
      const lip = [0.9, 0.55, 1, 0.7, 0.8], U = [];
      for (const side of [0.5, 0.42]) for (let i = 0; i <= n; i++) for (const k of [-1, 1]) { const a = (i / n - 0.5) * 1.5; P.push(Math.sin(a) * side, k * 0.42 * lip[(i + (k > 0 ? 2 : 0)) % 5], Math.cos(a) * side - 0.45); U.push(uv.getX(30 + i), uv.getY(30 + i)); }
      const m = (n + 1) * 2;
      for (let i = 0; i < n; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3, m + a, m + a + 1, m + a + 2, m + a + 1, m + a + 3, m + a + 2, a, m + a, a + 2, a + 2, m + a, m + a + 2, a + 1, a + 3, m + a + 1, a + 3, m + a + 3, m + a + 1); }
      const G0 = new THREE.BufferGeometry(); G0.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G0.setIndex(I); G0.computeVertexNormals();
      this.shardMesh = new THREE.InstancedMesh(G0, new THREE.MeshStandardMaterial({ color: 0x5a3320, roughness: 0.7, side: THREE.DoubleSide }), 160);
      this.shardMesh.castShadow = this.shardMesh.receiveShadow = true; this.shardMesh.frustumCulled = false; this.shardMesh.count = 0;
      this.group.add(this.shardMesh);
    }
    if (this.shards.length >= 160) this.shards.shift();
    this.shards.push({ p: at.clone(), v: v.clone(), q: new THREE.Quaternion().random(), w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18), s: size, t: 0, rest: false });
  }

  flying(dt) {
    const L = this.shards, C = this.world.collider;
    if (!L.length) return;
    for (const s of L) {
      s.t += dt;
      if (s.rest) continue;
      s.v.y -= G * 0.6 * dt; s.p.addScaledVector(s.v, dt);
      const w = s.w.length(); if (w > 1e-3) s.q.premultiply(_q.setFromAxisAngle(_u.copy(s.w).divideScalar(w), w * dt));
      const y = Math.max(heightAt(s.p.x, s.p.z), C.floorAt(s.p.x, s.p.z, s.p.y + 0.4)) + s.s * 0.12;
      if (s.p.y < y) {
        s.p.y = y;
        if (s.v.y < -1.6) { s.v.y *= -0.28; s.v.x *= 0.6; s.v.z *= 0.6; s.w.multiplyScalar(0.5); }
        else { s.v.set(s.v.x * 0.7, 0, s.v.z * 0.7); s.w.multiplyScalar(0.6);
          // It comes to lie on its broad side.
          _u.set(0, 0, 1).applyQuaternion(s.q); _t.set(0, Math.sign(_u.y) || 1, 0); s.q.premultiply(_q.setFromUnitVectors(_u, _t).slerp(new THREE.Quaternion(), 0.6));
          if (s.v.lengthSq() < 0.01 && s.t > 1) s.rest = true; }
      }
    }
    while (L.length && L[0].t > 40) L.shift();
    const M = this.shardMesh; M.count = L.length;
    L.forEach((s, i) => { const k = s.s * (1 - clamp((s.t - 38) / 2, 0, 1)); M.setMatrixAt(i, _m.compose(s.p, s.q, _s.set(k, k, k))); });
    M.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------- hanging lamps
  hang(h, mats) {
    const g = dressed(assets.parts.get('chandelier')), mesh = new THREE.Mesh(g, mats.sheet);
    mesh.castShadow = mesh.receiveShadow = true; mesh.position.copy(h.at); mesh.scale.copy(h.s); this.group.add(mesh);
    return { ...h, mesh, x: 0, z: 0, vx: 0, vz: 0, L: 2.3 * h.s.y, r: 1.28 * h.s.x, live: true };
  }

  swing(dt) {
    const m = this.g.m, U = this.g;
    for (const h of this.hung) {
      const near = Math.hypot(m.pos.x - h.at.x, m.pos.z - h.at.z) < h.r + 6 && m.pos.y < h.at.y + 1;
      if (near && m.mode !== 'locked') {
        const cx = h.at.x + Math.sin(h.x) * h.L, cz = h.at.z + Math.sin(h.z) * h.L, y = h.at.y - h.L, r = 0.4 * m.size;
        for (const o of [0.3, 1.0, 1.6]) {
          const py = m.pos.y + o * m.size;
          if (Math.abs(py - y) > 0.45 * h.s.y + r) continue;
          let dx = m.pos.x - cx, dz = m.pos.z - cz, d = Math.hypot(dx, dz) || 0.01; const deep = h.r + r - d;
          if (deep <= 0) continue;
          dx /= d; dz /= d;
          // It weighs about what he does: each gives half, and takes half the speed.
          const vn = (m.vel.x - h.vx * h.L) * dx + (m.vel.z - h.vz * h.L) * dz, share = 0.5;
          h.x -= dx * deep * share / h.L; h.z -= dz * deep * share / h.L; m.pos.x += dx * deep * (1 - share); m.pos.z += dz * deep * (1 - share);
          if (vn < 0) { h.vx += dx * vn * 0.6 / h.L; h.vz += dz * vn * 0.6 / h.L; m.vel.x -= dx * vn * 0.55; m.vel.z -= dz * vn * 0.55; if (vn < -2) this.g.audio.play('clang', clamp(-vn / 14, 0.1, 0.5), 1.5); }
          break;
        }
      }
      const e = Math.abs(h.x) + Math.abs(h.z) + Math.abs(h.vx) + Math.abs(h.vz);
      if (e < 1e-3 && !h.live) continue;
      h.vx -= (9.8 / h.L) * Math.sin(h.x) * dt; h.vz -= (9.8 / h.L) * Math.sin(h.z) * dt;
      const k = Math.exp(-0.28 * dt); h.vx *= k; h.vz *= k; h.x = clamp(h.x + h.vx * dt, -1, 1); h.z = clamp(h.z + h.vz * dt, -1, 1);
      h.live = e > 1e-3;
      h.mesh.quaternion.setFromUnitVectors(_u.set(0, -1, 0), _t.set(Math.sin(h.x), -Math.sqrt(Math.max(0.1, 1 - Math.sin(h.x) ** 2 - Math.sin(h.z) ** 2)), Math.sin(h.z)).normalize());
      h.mesh.updateMatrixWorld();
      for (const f of h.flames) { _a.copy(f.at).applyQuaternion(h.mesh.quaternion).add(h.at); this.flame(f.lamp, _a, f.lamp.s); }
      if (h.glow) { _a.set(0, -h.L * 1.2, 0).applyQuaternion(h.mesh.quaternion).add(h.at); h.glow.x = _a.x; h.glow.y = _a.y; h.glow.z = _a.z; }
    }
  }

  flame(l, p, s) { if (l.mesh) { l.mesh.setMatrixAt(l.i, _m.makeScale(s, s * 1.3, s).setPosition(p)); l.mesh.instanceMatrix.needsUpdate = true; } }

  // ------------------------------------------------------------- those who move them
  /** The head of a mace going through at v. Returns whether it met anything. */
  struck(at, r, dir, speed, kg = 26) {
    let any = false;
    for (const o of this.all) {
      if (o.broken || o.p.distanceToSquared(at) > (o.reach + r) ** 2 || !this.out(o, at, r)) continue;
      any = true; this.wake(o);
      const J = _s.copy(dir).multiplyScalar(kg * speed * (o.kg / (o.kg + kg)) * 1.2); J.y += 0.12 * J.length();
      if (o.K.frail) { this.shatter(o, dir); continue; }
      this.kick(o, J.clone(), at.clone()); this.knock(o, 5);
    }
    return any;
  }

  /** A shock along the floor: everything near jumps. */
  shock(p, k, r) {
    for (const o of this.all) {
      if (o.broken) continue;
      _a.subVectors(o.p, p); const y = Math.abs(_a.y - o.half.y); _a.y = 0; const d = _a.length();
      if (d > r + o.half.x || y > 2.5) continue;
      this.wake(o); const f = k * (1 - d / (r + o.half.x + 0.01)) * Math.min(1, 60 / o.kg + 0.25);
      if (o.K.frail && f > 0.62) { this.shatter(o, _a.normalize()); continue; }
      o.v.addScaledVector(_a.normalize(), 5 * f); o.v.y += 3.4 * f; o.w.set(_a.z * 4 * f, (Math.random() - 0.5) * 2 * f, -_a.x * 4 * f);
    }
  }

  /** A body (of the hero, or a man) of `kg`, its feet at pos, going at vel. Fixed ones only push. */
  body(pos, size, vel, kg, wish, hero) {
    const r = 0.36 * size;
    for (const o of this.all) {
      if (o.broken || Math.abs(o.p.x - pos.x) > o.reach + r || Math.abs(o.p.z - pos.z) > o.reach + r || o.p.y - o.reach > pos.y + 1.9 * size || o.p.y + o.reach < pos.y - 0.1) continue;
      for (const h of [0.42, 0.95, 1.45]) {
        _u.set(pos.x, pos.y + h * size, pos.z);
        const at = this._at ??= new THREE.Vector3(); at.copy(_u);
        const depth = this.out(o, at, r + (o.awake ? 0 : 0.09 * size));
        if (!depth) continue;
        const n = this._no ??= new THREE.Vector3(); n.copy(_n);
        if (Math.abs(n.y) > 0.7) continue; // he stands on it, or it lies on him
        n.y = 0; n.normalize();
        // Which way he leans on it, and how hard: a man can shove about his own weight.
        const push = Math.max(-(wish.x * n.x + wish.z * n.z), 0), hs = Math.max(-(vel.x * n.x + vel.z * n.z), 0);
        if (!o.awake) { if (push < 0.35 && hs < 1.5) continue; if (o.kg > kg * 4) continue; this.wake(o); }
        const go = Math.min(3.4, Math.max(hs * 0.7, push * 2.6)) * clamp(kg * 1.7 / o.kg, 0, 1); // a shin, not a bat
        const at2 = this._a2 ??= new THREE.Vector3(); at2.copy(at).addScaledVector(n, -r);
        const J = this._j ??= new THREE.Vector3();
        const rx = at2.x - o.p.x, ry = at2.y - o.p.y, rz = at2.z - o.p.z, vx = o.v.x + o.w.y * rz - o.w.z * ry, vz = o.v.z + o.w.x * ry - o.w.y * rx;
        const need = go + (vx * n.x + vz * n.z); // how much faster it must go away from him
        if (need > 0 && go > 0) { _c.set(rx, ry, rz); const first = o.met === undefined || this.now - o.met > 0.4, j = Math.min(need / this.give(o, _c, n), kg * 9 * this.dt + (first && hs > 2 ? kg * hs * 0.45 : 0)); o.met = this.now; J.copy(n).multiplyScalar(-j); this.kick(o, J, at2); o.quiet = 0; }
        if (hero && o.awake) {
          // Neither passes into the other: the lighter gives more.
          const mine = clamp(o.kg / (o.kg + kg), 0.25, 0.9), deep = Math.max(0, depth - 0.005);
          pos.x += n.x * deep * mine; pos.z += n.z * deep * mine; o.p.x -= n.x * deep * (1 - mine) * 0.7; o.p.z -= n.z * deep * (1 - mine) * 0.7;
          const keep = Math.max(0, hs - go); if (keep > 0) { vel.x += n.x * keep * 0.6; vel.z += n.z * keep * 0.6; }
        }
      }
    }
  }

  update(dt, g) {
    this.g = g; this.dt = dt; this.now = (this.now ?? 0) + dt;
    if (dt <= 0) return;
    const m = g.m, cam = g.camera.position, I = g.input.move, yaw = g.cam.yaw;
    // Each kind is drawn while one of them is near enough to be seen, and moved while he is about.
    let inside = Math.hypot(m.pos.x, m.pos.z) < 220;
    for (const mesh of Object.values(this.sets)) mesh.visible = false;
    for (const o of this.all) {
      if (Math.abs(o.p.y - cam.y) < 110 && Math.hypot(o.p.x - cam.x, o.p.z - cam.z) < 95) o.mesh.visible = true;
      if (!inside && Math.hypot(o.p.x - m.pos.x, o.p.z - m.pos.z) < 60) inside = true;
    }
    for (const h of this.hung) h.mesh.visible = inside && Math.hypot(cam.x - h.at.x, cam.z - h.at.z) < 60;
    if (!inside) { this.flying(dt); return; }
    const wish = this._w ??= new THREE.Vector3(), L = m.locked ? 0 : 1;
    wish.set((-Math.sin(yaw) * I.y + Math.cos(yaw) * I.x) * L, 0, (-Math.cos(yaw) * I.y - Math.sin(yaw) * I.x) * L);
    if (!g.hero.char?.ragdoll) this.body(m.pos, m.size, m.vel, 95 * m.size ** 2.6 + 25, wish, true);
    for (const n of g.cast.list) if (n.behave === 'patrol' || n.behave === 'chase' || n.behave === 'walkTo') this.body(n.pos, n.scale, n.vel, 80 * n.scale ** 3, _t.set(Math.sin(n.yaw), 0, Math.cos(n.yaw)).clone(), false);
    const h = Math.min(dt, 1 / 30) / SUB;
    for (const o of this.all) {
      if (!o.awake) continue;
      o.loud -= dt;
      for (let k = 0; k < SUB && o.awake; k++) this.step(o, h);
      if (!o.awake) continue;
      this.place(o); this.light(o);
      // Still enough, long enough: it sleeps where it is.
      if (o.v.lengthSq() < 0.012 && o.w.lengthSq() < 0.03) { if ((o.quiet += dt) > 0.45) { o.awake = false; o.v.set(0, 0, 0); o.w.set(0, 0, 0); this.still(o); } } else o.quiet = 0;
    }
    this.swing(dt); this.flying(dt);
  }

  step(o, h) {
    const C = this.world.collider, T = this._con ??= [];
    o.v.y -= G * h * 0.75;
    o.v.multiplyScalar(1 - 0.15 * h); o.w.multiplyScalar(1 - 0.9 * h);
    o.p.addScaledVector(o.v, h);
    const w = o.w.length(); if (w > 1e-4) o.q.premultiply(_q.setFromAxisAngle(_u.copy(o.w).divideScalar(w), w * h)).normalize();
    // Its corners against the world.
    T.length = 0;
    const p = this._p ??= new THREE.Vector3();
    for (const c of o.pts) {
      p.copy(c).applyQuaternion(o.q).add(o.p);
      const x = p.x, y = p.y, z = p.z;
      for (const hit of C.resolveSphere(p, R, this._hits ??= [])) if (hit.box !== o.box && hit.box.tag !== 'canopy') T.push({ x: x - hit.nx * R, y: y - hit.ny * R, z: z - hit.nz * R, nx: hit.nx, ny: hit.ny, nz: hit.nz, d: hit.depth });
      const gy = heightAt(x, z); if (y - R < gy) T.push({ x, y: y - R, z, nx: 0, ny: 1, nz: 0, d: gy - y + R });
    }
    // Against others of its kind that are awake (the still ones are in the world).
    for (const b of this.all) {
      if (b === o || !b.awake || b.p.distanceToSquared(o.p) > (b.reach + o.reach) ** 2) continue;
      for (const c of o.pts) { p.copy(c).applyQuaternion(o.q).add(o.p); const d = this.out(b, p, R); if (d) T.push({ x: p.x - _n.x * R, y: p.y - _n.y * R, z: p.z - _n.z * R, nx: _n.x, ny: _n.y, nz: _n.z, d, b }); }
    }
    const n = this._cn ??= new THREE.Vector3(), at = this._cp ??= new THREE.Vector3(), v = this._cv ??= new THREE.Vector3(), J = this._cj ??= new THREE.Vector3();
    for (let i = 0; i < 4; i++) for (const c of T) {
      n.set(c.nx, c.ny, c.nz); at.set(c.x, c.y, c.z);
      if (c.b) v.copy(c.b.v); else v.set(0, 0, 0);
      const hit = this.touch(o, at, n, c.d, v, o.K.mu, i ? 0 : o.K.bounce, h);
      if (o.broken) return;
      if (c.b && hit > 0) { this.wake(c.b); this.kick(c.b, J.copy(n).multiplyScalar(-hit * Math.min(o.kg, c.b.kg) * 0.5), at); }
    }
    // Out of what it has sunk into: the deepest each way.
    let up = 0, sx = 0, sz = 0, dn = 0;
    for (const c of T) { const d = Math.max(0, c.d - 0.004) * 0.5; if (c.ny > 0) up = Math.max(up, d * c.ny); else dn = Math.min(dn, d * c.ny); if (Math.abs(d * c.nx) > Math.abs(sx)) sx = d * c.nx; if (Math.abs(d * c.nz) > Math.abs(sz)) sz = d * c.nz; }
    o.p.x += sx; o.p.y += up + dn; o.p.z += sz;
    if (o.p.y < heightAt(o.p.x, o.p.z) - 4) this.back(o);
  }

  /** The flame of a standing lamp goes with it, and goes out when it falls. */
  light(o) {
    if (!o.lamp || o.lamp.out) return;
    _u.set(0, 1, 0).applyQuaternion(o.q);
    const top = _a.set(0, o.home.flame - o.mid.y, 0).applyQuaternion(o.q).add(o.p);
    if (_u.y < 0.62) {
      o.lamp.out = true; this.flame(o.lamp, top, 0); if (o.glow) o.glow.dim = 0;
      for (let i = 0; i < 14; i++) this.g.fx.spawn('smoke', top.x, top.y, top.z, (Math.random() - 0.5) * 0.7, 0.9 + Math.random(), (Math.random() - 0.5) * 0.7, 1.6, 0.16, 1.6);
      this.g.audio.play('whip', 0.3, 0.5);
      return;
    }
    this.flame(o.lamp, top, o.lamp.s);
    if (o.glow) { o.glow.x = top.x; o.glow.y = top.y; o.glow.z = top.z; }
  }
}
