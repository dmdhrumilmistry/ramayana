// The bazaars: stalls under striped awnings, carts, wells, and the pots and
// baskets that stand about between them. They go wherever the streets leave
// room. Each kind is one drawing repeated, and only near by.

import * as THREE from 'three';
import { assets } from './assets.js';
import { dressed } from './loose.js';
import { solidOf } from './solid.js';
import { heightAt } from './terrain.js';
import { rng } from '../core/math.js';
import { U } from '../render/look.js';

const GOODS = ['fruitstand', 'spices', 'clothstand', 'potstand', 'brassstand'];
const CLOTHS = ['#c23a2a', '#d98a1e', '#2f7a5a', '#2c5a94', '#8a2f5c', '#c9a227', '#b5522a'].map((c) => new THREE.Color(c));
// What each is to walk into: boxes [x, y0, z, width, height, depth], z toward the buyer.
const BULK = {
  fruitstand: [[0, 0, 0.64, 2.96, 0.84, 0.76], [1.28, 0, 1.32, 0.52, 0.3, 0.52]],
  spices: [[0, 0, 0.76, 2.86, 0.74, 1.08]],
  clothstand: [[0, 0, 0.65, 2.94, 0.82, 0.74], [0, 0.62, -1.13, 2.9, 1.78, 0.08]],
  potstand: [[0, 0, 0.53, 2.74, 0.8, 0.54], [-0.1, 0, 1.22, 2.6, 0.72, 0.48], [1.22, 0, 1.24, 0.58, 0.52, 0.58]],
  brassstand: [[0, 0, 0.65, 2.96, 0.92, 0.76]],
};
const FAR = { awning: 210, awningtop: 210, cart: 140, well: 140 };

/** The stalls' own stuff: at night each is lit by the lamp that hangs in it. */
function lamplit(base) {
  const mat = base.clone(), was = base.onBeforeCompile, key = base.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    was.call(mat, sh, r);
    sh.uniforms.uDusk = U.uNight; sh.uniforms.uBeat = U.uTime;
    sh.vertexShader = 'varying vec3 vLampAt; varying float vLampSeed;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vLampAt = (modelViewMatrix * instanceMatrix * vec4(0., 1.98, .62, 1.)).xyz; vLampSeed = dot(instanceMatrix[3].xz, vec2(1.7, 2.9));`);
    sh.fragmentShader = 'uniform float uDusk, uBeat; varying vec3 vLampAt; varying float vLampSeed;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 toLamp = vLampAt + vViewPosition; float d2 = dot(toLamp, toLamp), nl = dot(normal, toLamp) / sqrt(d2);
        float beat = 1. + .08 * sin(uBeat * 11. + vLampSeed) + .05 * sin(uBeat * 27. + vLampSeed * 3.);
        // What is thin lets some of it through.
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .52, .19) * uDusk * beat * 1.5 * max(nl, .16) / (.22 + d2); }`);
  };
  mat.customProgramCacheKey = () => key + '-lamplit';
  return mat;
}

export class Bazaar {
  constructor(kit, collider) {
    this.kit = kit; this.C = collider; this.R = rng(90210);
    this.sets = {}; this.stalls = []; this.taken = [];
    this.group = new THREE.Group(); this.group.name = 'bazaar';
    this.at = new THREE.Vector3(1e9, 0, 0);
  }

  /** Is there level, open ground here for something r across? Its height, or null. */
  room(x, z, r, yaw = 0, long = r, gap = 0.6, even = 0.16) {
    if (this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r + gap)) return null;
    const c = Math.cos(yaw), s = Math.sin(yaw), C = this.C, y = Math.max(heightAt(x, z), C.floorAt(x, z, heightAt(x, z) + 1.4));
    for (const [u, v] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const px = x + u * r * c + v * long * s, pz = z - u * r * s + v * long * c, g = heightAt(px, pz);
      if (Math.abs(Math.max(g, C.floorAt(px, pz, y + 0.9)) - y) > even) return null;
      // Nothing overhead, and nothing standing in it.
      if (C.raycast(px, y + 3.6, pz, 0, -1, 0, 3.4)) return null;
    }
    for (let k = 0; k < 12; k++) for (const h of [0.35, 1.2, 2.4]) if (C.raycast(x, y + h, z, Math.cos(k * 0.5236), 0, Math.sin(k * 0.5236), Math.max(r, long) + 0.35)) return null;
    return y;
  }

  put(name, x, y, z, yaw, tint = null, solid = true) {
    (this.sets[name] ??= []).push({ x, y, z, yaw, tint });
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    if (BULK[name]) for (const [u, y0, v, w, h, d] of BULK[name]) { const [px, pz] = at(u, v); this.C.add(px, y + y0 + h / 2, pz, w / 2, h / 2, d / 2, yaw, 'carved'); }
    else if (name === 'awning') for (const u of [-1.6, 1.6]) for (const [v, h] of [[1.1, 2.24], [-1.1, 2.62]]) { const [px, pz] = at(u, v); this.C.addCylinder(px, y + h / 2, pz, 0.05, h / 2, 'pole'); }
    else if (solid) this.C.addMesh(solidOf(name, assets.parts.get(name)), x, y, z, 1, 1, 1, yaw, name === 'awningtop' ? 'eave' : 'carved');
  }

  /** A stall facing `yaw`, if it fits. */
  stall(x, z, yaw, place, goods = this.R.pick(GOODS)) {
    const y = this.room(x, z, 1.9, yaw, 1.75, 0.6, place === 'city' || place === 'ayodhya' ? 0.16 : 0.32);
    if (y == null) return false;
    const R = this.R, tint = R.pick(CLOTHS), fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
    this.put('awning', x, y, z, yaw); this.put('awningtop', x, y, z, yaw, tint); this.put(goods, x, y, z, yaw, tint);
    this.taken.push({ x, z, r: 2.2 });
    this.stalls.push({ x, y, z, yaw, place, goods, keeper: new THREE.Vector3(x - fx * 0.42, y, z - fz * 0.42), buyer: new THREE.Vector3(x + fx * 2.35 + rx * R.range(-0.9, 0.9), y, z + fz * 2.35 + rz * R.range(-0.9, 0.9)) });
    // A lamp hangs from the front tie, for the evening trade.
    this.kit.stack.push(new THREE.Matrix4()); this.kit.lamp(x + fx * 0.62, y + 1.94, z + fz * 0.62, 0.13).floor = y; this.kit.stack.pop();
    // What did not find room beneath it.
    for (const e of [-1, 1]) if (R() < 0.62) this.odds(x + rx * e * 2.3 + fx * R.range(-0.5, 0.8), z + rz * e * 2.3 + fz * R.range(-0.5, 0.8));
    return true;
  }

  /** A pot, a basket or a sack that he can knock over. */
  odds(x, z) {
    const y = this.room(x, z, 0.32, 0, 0.32, -0.5);
    if (y == null) return;
    const s = this.R.range(0.85, 1.15);
    this.kit.stack.push(new THREE.Matrix4());
    this.kit.stand(this.R.pick(['claypot', 'claypot', 'basketful', 'sack']), x, y + 0.005, z, s, s, s, { yaw: this.R() * 6.28 });
    this.kit.stack.pop();
    this.taken.push({ x, z, r: 0.35 });
  }

  single(name, x, z, r, yaw = this.R() * 6.28, long = r) {
    const y = this.room(x, z, r, yaw, long);
    if (y == null) return false;
    this.put(name, x, y, z, yaw); this.taken.push({ x, z, r: Math.max(r, long) });
    return true;
  }

  /** Both sides of a street that starts at (x, z) and runs along `a`: how far from its middle, from where to where. */
  street(cx, cz, a, off, r0, r1, step, place, chance = 0.75) {
    const c = Math.cos(a), s = Math.sin(a);
    for (let r = r0; r < r1; r += step) for (const e of [-1, 1]) {
      if (this.R() > chance) continue;
      const nx = -s * e, nz = c * e;
      for (const o of [off, off - 0.8, off + 0.9]) {
        if (this.stall(cx + c * r + nx * o, cz + s * r + nz * o, Math.atan2(-nx, -nz), place)) break;
      }
    }
  }

  /** Round a square or along a ring: facing in (or out). */
  ring(cx, cz, r, n, place, { out = false, from = 0, chance = 1, skip = null } = {}) {
    for (let i = 0; i < n; i++) {
      const a = from + (i / n) * Math.PI * 2;
      if (this.R() > chance || skip?.(a)) continue;
      const x = Math.cos(a), z = Math.sin(a), f = out ? 1 : -1;
      this.stall(cx + x * r, cz + z * r, Math.atan2(x * f, z * f), place);
    }
  }

  build(mats, parent) {
    const lit = lamplit(mats.sheet);
    for (const [name, L] of Object.entries(this.sets)) {
      const mesh = new THREE.InstancedMesh(dressed(assets.parts.get(name)), name === 'cart' || name === 'well' ? mats.sheet : lit, L.length), white = new THREE.Color(1, 1, 1);
      mesh.name = name; mesh.receiveShadow = true; mesh.castShadow = !!FAR[name]; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
      mesh.setColorAt(0, white);
      this.group.add(mesh); this.sets[name] = { L, mesh, far: FAR[name] ?? 85 };
      for (const l of L) l.m = new THREE.Matrix4().makeRotationY(l.yaw).setPosition(l.x, l.y, l.z), (l.tint ??= white);
    }
    parent.add(this.group);
  }

  /** Those near the lens are drawn, and no others. */
  update(cam, k = 1, way = null) {
    const e = way?.elements, fx = e ? -e[8] : 0, fz = e ? -e[10] : 0, fl = Math.hypot(fx, fz);
    if (cam.distanceToSquared(this.at) < 9 && k === this.k && fx * this.fx + fz * this.fz > 0.985 * fl * Math.hypot(this.fx, this.fz)) return;
    this.at.copy(cam); this.k = k; this.fx = fx; this.fz = fz;
    // Looking steeply down or up, all round him; else only what lies ahead.
    const ahead = fl > 0.5 ? 0.42 : -1;
    for (const { L, mesh, far } of Object.values(this.sets)) {
      let n = 0;
      for (const l of L) {
        const dx = l.x - cam.x, dz = l.z - cam.z, d = Math.hypot(dx, l.y - cam.y, dz);
        if (d > far * k || (d > 16 && dx * fx + dz * fz < ahead * fl * d)) continue;
        mesh.setMatrixAt(n, l.m); mesh.setColorAt(n, l.tint); n++;
      }
      mesh.count = n; mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    }
  }
}
