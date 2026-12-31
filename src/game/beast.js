// One creature of the story, not of the herds: Jaṭāyu, Sampāti, the golden
// deer, the horses of a chariot. The scene says where it is and what it does;
// this gives it its stride and its breath.

import * as THREE from 'three';
import { Herd } from '../world/creatures.js';
import { damp, angleDelta } from '../core/math.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const LEG = { horse: 1.12, deer: 0.70, cow: 1.02 };

export class Beast {
  /** o: { at, yaw, scale, tint, metal, rough, glow } */
  constructor(g, name, o = {}) {
    this.g = g; this.name = name;
    this.herd = new Herd(name, 1);
    this.pos = (o.at ?? new THREE.Vector3()).clone(); this.last = this.pos.clone();
    this.yaw = o.yaw ?? 0; this.pitch = 0; this.roll = 0;
    this.scale = o.scale ?? 1;
    this.tint = new THREE.Color(o.tint ?? '#ffffff');
    const M = this.herd.mesh.material;
    if (o.metal != null) M.metalness = o.metal;
    if (o.rough != null) M.roughness = o.rough;
    if (o.glow) { M.emissive = new THREE.Color(o.glow); M.emissiveIntensity = o.glowing ?? 0.4; }
    this.stride = [Math.random(), 0, 0, 0]; this.hold = [0, 0, 0, 0]; this.life = [Math.random() * 9, 0, 0, 0];
    this.beat = 0; this.pace = 1; this.fold = 0; this.lie = 0; this.neck = 0; this.head = 0; this.look = 0;
    this.speed = 0; this.solid = null;
    g.deeds.group.add(this.herd.mesh);
    g.deeds.beasts.push(this);
    this.update(0.001);
  }

  /** Go to p at so many metres a second, on the ground; true when there. */
  walk(p, v, dt, near = 0.6) {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.hypot(dx, dz);
    if (d < near) return true;
    this.yaw += angleDelta(this.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 6);
    const s = Math.min(v * dt, d);
    this.pos.x += Math.sin(this.yaw) * s; this.pos.z += Math.cos(this.yaw) * s;
    this.pos.y = damp(this.pos.y, this.g.m.groundAt(this.pos.x, this.pos.z, this.pos.y + 1.2), 14, dt);
    return false;
  }

  update(dt) {
    const S = this.stride, H = this.hold, L = this.life, leg = LEG[this.name];
    L[0] += dt * this.pace;
    const v = Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z) / Math.max(dt, 1e-3);
    this.last.copy(this.pos);
    if (v < 60) this.speed = damp(this.speed, v, 10, dt);
    if (leg) {
      const run = damp(H[1], this.speed > 4 ? 1 : 0, 5, dt), amp = damp(S[1], this.speed < 0.05 ? 0 : 0.24 + 0.34 * run, 7, dt);
      H[1] = run; S[1] = amp;
      S[0] = (S[0] + (this.speed * dt) / (4 * leg * this.scale * Math.sin(Math.max(amp, 0.2)) * (1 + run * 0.7))) % 1;
    }
    S[2] = damp(S[2], this.neck + 0.03 * Math.sin(L[0] * 0.7), 5, dt); S[3] = damp(S[3], this.head + 0.05 * Math.sin(L[0] * 0.9), 5, dt);
    H[0] = damp(H[0], this.look, 4, dt); H[3] = this.lie;
    L[2] = damp(L[2], this.beat, 3, dt); L[3] = damp(L[3], this.fold, 3, dt);
    this.put();
  }

  /** Draw it where it is now. */
  put() {
    const S = this.stride, H = this.hold, L = this.life;
    _q.setFromEuler(_e.set(this.pitch, this.yaw, this.roll, 'YXZ'));
    this.herd.begin();
    this.herd.put(_m.compose(this.pos, _q, _s.setScalar(this.scale)), this.tint, S, H, L);
    this.herd.end();
  }

  /** Where a part of him is: ahead, to his left, up, in his own lengths. */
  at(ahead, left = 0, up = 0) { return new THREE.Vector3(left, up, ahead).multiplyScalar(this.scale).applyQuaternion(_q.setFromEuler(_e.set(this.pitch, this.yaw, this.roll, 'YXZ'))).add(this.pos); }

  gone() { this.g.deeds.group.remove(this.herd.mesh); this.herd.mesh.geometry.dispose?.(); this.herd.mesh.material.dispose(); this.g.deeds.beasts = this.g.deeds.beasts.filter((b) => b !== this); }
}
