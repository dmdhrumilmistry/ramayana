// A body that has lost its footing: sixteen points held together by its bones,
// falling, folding at the joints and lying as they come to rest.

import * as THREE from 'three';
import { setWorld } from './body.js';

const POINTS = {
  hips: ['Hips', 0.13], chest: ['Spine2', 0.14], neck: ['Neck', 0.08], head: ['HeadTop_End', 0.07],
  lSh: ['LeftArm', 0.08], lEl: ['LeftForeArm', 0.05], lHa: ['LeftHand', 0.045], rSh: ['RightArm', 0.08], rEl: ['RightForeArm', 0.05], rHa: ['RightHand', 0.045],
  lHi: ['LeftUpLeg', 0.10], lKn: ['LeftLeg', 0.065], lFo: ['LeftFoot', 0.06], rHi: ['RightUpLeg', 0.10], rKn: ['RightLeg', 0.065], rFo: ['RightFoot', 0.06],
};
const RODS = [
  // The trunk is braced so that it bends a little and does not fold.
  ['hips', 'chest'], ['chest', 'neck'], ['neck', 'head'], ['lSh', 'rSh'], ['lSh', 'neck'], ['rSh', 'neck'], ['lSh', 'chest'], ['rSh', 'chest'],
  ['lHi', 'rHi'], ['lHi', 'hips'], ['rHi', 'hips'], ['lHi', 'chest'], ['rHi', 'chest'], ['lSh', 'lHi', 0.4], ['rSh', 'rHi', 0.4], ['lSh', 'rHi', 0.4], ['rSh', 'lHi', 0.4],
  ['lSh', 'lEl'], ['lEl', 'lHa'], ['rSh', 'rEl'], ['rEl', 'rHa'], ['lHi', 'lKn'], ['lKn', 'lFo'], ['rHi', 'rKn'], ['rKn', 'rFo'],
];
// No nearer than this share of the way the bones between them allow.
const APART = [['lSh', 'lHa', 0.4], ['rSh', 'rHa', 0.4], ['lHi', 'lFo', 0.45], ['rHi', 'rFo', 0.45], ['head', 'chest', 0.8], ['lKn', 'rKn', 0], ['lFo', 'rFo', 0], ['lHa', 'hips', 0], ['rHa', 'hips', 0], ['lHi', 'neck', 0.75], ['rHi', 'neck', 0.75]];
const STEP = 1 / 90;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _w0 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _w = new THREE.Quaternion();

/** The turn of a frame whose up and right are given (right-handed). */
function frame(up, right, out) {
  _y.copy(up).normalize();
  _x.copy(right).addScaledVector(_y, -right.dot(_y)).normalize();
  _z.crossVectors(_x, _y);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

export class Ragdoll {
  /** char: as posed now. vel: how fast it is thrown. from: where the blow came. */
  constructor(char, vel, scale, at) {
    this.char = char;
    const B = char.bones;
    this.scale = scale;
    this.pt = {};
    this.time = 0; this.still = 0; this.touched = 0; this.left = 0;
    for (const [k, [bone, r]] of Object.entries(POINTS)) {
      const p = new THREE.Vector3().setFromMatrixPosition((B[bone] ?? B.Head).matrixWorld);
      this.pt[k] = { p, o: p.clone(), r: r * scale, m: k === 'hips' || k === 'chest' ? 0.4 : 1, down: false };
    }
    // Thrown: what was struck goes first, the limbs trail after it.
    const low = this.pt.lFo.p.y, tall = Math.max(0.5, this.pt.head.p.y - low);
    for (const [k, q] of Object.entries(this.pt)) {
      const h = (q.p.y - low) / tall, limb = /Ha|Fo|El|Kn/.test(k) ? 0.75 : 1;
      _a.copy(vel).multiplyScalar(limb * (at ? 0.5 + 0.95 * Math.exp(-2.6 * at.distanceTo(q.p) / scale) : 0.62 + 0.55 * h));
      _a.x += (Math.random() - 0.5) * 1.6; _a.y += (Math.random() - 0.5) * 1.6; _a.z += (Math.random() - 0.5) * 1.6;
      q.o.copy(q.p).addScaledVector(_a, -STEP);
    }
    const L = (a, b) => char.span[a + b] * scale;
    char.span ??= measure(char);
    this.rods = RODS.map(([a, b, k = 1]) => [this.pt[a], this.pt[b], L(a, b), k]);
    const reach = (a, b) => ({ lShlHa: L('lSh', 'lEl') + L('lEl', 'lHa'), rShrHa: L('rSh', 'rEl') + L('rEl', 'rHa'), lHilFo: L('lHi', 'lKn') + L('lKn', 'lFo'), rHirFo: L('rHi', 'rKn') + L('rKn', 'rFo') }[a + b] ?? L(a, b));
    this.apart = APART.map(([a, b, k]) => [this.pt[a], this.pt[b], k ? reach(a, b) * k : 0.17 * scale]);
    // The clip's bones as at rest, to be turned from.
    this.rest = char.restPose;
  }

  update(dt, ground, collider) {
    this.time += dt;
    if (this.still > 0.8) return; // asleep
    this.left = Math.min(this.left + dt, 0.1);
    let moved = 0;
    while (this.left >= STEP) { this.left -= STEP; moved = this.step(ground, collider); }
    if (moved) this.speed = moved;
    if (moved && moved < 0.25 * this.scale && this.touched > 0.4) this.still += dt; else if (moved) this.still = 0;
    if (this.pt.hips.down || this.pt.chest.down) this.touched += dt;
  }

  step(ground, collider) {
    const P = this.pt, g = 14 * STEP * STEP * Math.sqrt(this.scale);
    let v = 0;
    for (const q of Object.values(P)) {
      const f = q.down ? 0.86 : 0.999;
      const dx = (q.p.x - q.o.x) * f, dy = (q.p.y - q.o.y) * 0.999, dz = (q.p.z - q.o.z) * f;
      q.o.copy(q.p);
      q.p.x += dx; q.p.y += dy - g; q.p.z += dz;
      v = Math.max(v, Math.hypot(dx, dy, dz) / STEP);
    }
    // Which way the body faces, for the joints that bend one way only.
    _x.subVectors(P.lHi.p, P.rHi.p); _y.subVectors(P.chest.p, P.hips.p);
    const face = _c.crossVectors(_x, _y).normalize();
    this.writhe(face);
    for (let i = 0; i < 6; i++) {
      for (const [a, b, d, k] of this.rods) {
        _a.subVectors(b.p, a.p);
        const l = _a.length() || 1e-6, w = a.m + b.m;
        _a.multiplyScalar(((l - d) / l) * k);
        a.p.addScaledVector(_a, a.m / w); b.p.addScaledVector(_a, -b.m / w);
      }
      for (const [a, b, d] of this.apart) {
        _a.subVectors(b.p, a.p);
        const l = _a.length() || 1e-6;
        if (l < d) { _a.multiplyScalar(((l - d) / l) * 0.5); a.p.add(_a); b.p.sub(_a); }
      }
      this.hinge(P.lHi, P.lKn, P.lFo, face, 1); this.hinge(P.rHi, P.rKn, P.rFo, face, 1);
      this.hinge(P.lSh, P.lEl, P.lHa, face, -1); this.hinge(P.rSh, P.rEl, P.rHa, face, -1);
      for (const q of Object.values(P)) {
        if (i === 0) q.g = ground(q.p.x, q.p.z, q.p.y + 0.6 * this.scale);
        q.down = q.p.y < q.g + q.r;
        if (q.down) q.p.y = q.g + q.r;
      }
    }
    if (collider) for (const k of ['hips', 'chest', 'head']) collider.resolveSphere(P[k].p, P[k].r);
    return v;
  }

  /** While there is life in him he curls about the place that hurts: his hand
   * goes to it, his knees come up, he rolls and is slowly still. */
  writhe(face) {
    const W = this.hurt;
    if (!W || W.t <= 0 || !this.touched) return;
    W.t -= STEP;
    this.still = 0;
    const all = Object.values(this.pt), sum = _w0.set(0, 0, 0);
    for (const q of all) sum.sub(q.p);
    const P = this.pt, s = this.scale, k = Math.min(1, W.t / 0.8) * 0.02, sway = Math.sin(this.time * 5.5) * 0.35;
    const at = { head: P.head, chest: P.chest, back: P.chest, belly: P.hips, arm: W.side === 'Left' ? P.lEl : P.rEl, leg: W.side === 'Left' ? P.lKn : P.rKn }[W.part] ?? P.hips;
    _a.copy(at.p).addScaledVector(face, 0.16 * s);
    if (W.part === 'belly') _a.addScaledVector(_y.subVectors(P.chest.p, P.hips.p), 0.35);
    const hands = W.part === 'arm' ? [W.side === 'Left' ? P.rHa : P.lHa] : [P.lHa, P.rHa];
    for (const h of hands) h.p.addScaledVector(_b.subVectors(_a, h.p), k * 1.6);
    _z.copy(P.hips.p).lerp(P.chest.p, 0.5).addScaledVector(face, 0.38 * s);
    P.lKn.p.addScaledVector(_b.subVectors(_z, P.lKn.p), k * (0.75 + sway)); P.rKn.p.addScaledVector(_b.subVectors(_z, P.rKn.p), k * (0.75 - sway));
    P.head.p.addScaledVector(_b.subVectors(_z, P.head.p), k * 0.35);
    // All this is his own doing: it cannot carry him along the ground.
    for (const q of all) sum.add(q.p);
    sum.multiplyScalar(1 / all.length);
    for (const q of all) { q.p.x -= sum.x; q.p.z -= sum.z; }
  }

  /** Struck again in the air: all of it goes this way now. */
  kick(v) {
    for (const [k, q] of Object.entries(this.pt)) q.o.copy(q.p).addScaledVector(v, -STEP * (/Ha|Fo|El|Kn/.test(k) ? 0.8 : 1));
    this.still = 0; this.touched = 0;
  }

  /** Pushed by something round at c, moving at v: feet, or a mace. */
  shove(c, r, v) {
    let any = false;
    for (const q of Object.values(this.pt)) {
      _a.subVectors(q.p, c);
      const l = _a.length(), want = r + q.r;
      if (l >= want || l < 1e-4) continue;
      _a.multiplyScalar((want - l) / l * 0.6);
      _a.y = Math.max(_a.y, 0) * 0.5;
      q.p.add(_a);
      any = true;
    }
    if (any && (v.x * v.x + v.z * v.z > 0.3)) this.still = 0;
    return any;
  }

  /** The middle joint stays to one side of the line between the others. */
  hinge(a, b, c, face, sign) {
    _a.addVectors(a.p, c.p).multiplyScalar(0.5);
    const out = _b.subVectors(b.p, _a).dot(face) * sign;
    if (out < 0) { b.p.addScaledVector(face, -out * sign * 0.5); a.p.addScaledVector(face, out * sign * 0.25); c.p.addScaledVector(face, out * sign * 0.25); }
  }

  /** Lay the character's bones along the points. sink: metres into the earth. */
  pose(sink = 0) {
    const B = this.char.bones, P = this.pt, R = this.rest;
    for (const [b, q] of R.local) b.quaternion.copy(q);
    if (!B.Hips) return;
    // Trunk: the hips' own frame, the chest's own, the spine between.
    frame(_a.subVectors(P.chest.p, P.hips.p), _b.subVectors(P.lHi.p, P.rHi.p), _q).multiply(R.hipsInv);
    frame(_a.subVectors(P.neck.p, P.chest.p), _b.subVectors(P.lSh.p, P.rSh.p), _r).multiply(R.chestInv);
    _m.copy(B.Hips.parent.matrixWorld).invert();
    B.Hips.position.copy(_a.copy(P.hips.p).setY(P.hips.p.y - sink)).applyMatrix4(_m);
    const hip = _q.clone(), chest = _r.clone();
    const spine = [['Hips', 0], ['Spine', 0.33], ['Spine1', 0.66], ['Spine2', 1], ['Neck', 1]];
    for (const [n, t] of spine) if (B[n]) setWorld(B[n], _w.copy(hip).slerp(chest, t).multiply(R.world.get(B[n])).clone());
    const aim = (bone, child, a, b) => {
      if (!B[bone] || !B[child]) return;
      B[bone].getWorldQuaternion(_w);
      _x.copy(B[child].position).normalize().applyQuaternion(_w);
      _y.subVectors(P[b].p, P[a].p).normalize();
      setWorld(B[bone], _w.premultiply(_q.setFromUnitVectors(_x, _y)).clone());
    };
    aim('Head', 'HeadTop_End', 'neck', 'head');
    aim('LeftArm', 'LeftForeArm', 'lSh', 'lEl'); aim('LeftForeArm', 'LeftHand', 'lEl', 'lHa');
    aim('RightArm', 'RightForeArm', 'rSh', 'rEl'); aim('RightForeArm', 'RightHand', 'rEl', 'rHa');
    aim('LeftUpLeg', 'LeftLeg', 'lHi', 'lKn'); aim('LeftLeg', 'LeftFoot', 'lKn', 'lFo');
    aim('RightUpLeg', 'RightLeg', 'rHi', 'rKn'); aim('RightLeg', 'RightFoot', 'rKn', 'rFo');
  }

  /** The way he will face when he gets up, from how he lies. */
  yaw() {
    const P = this.pt;
    _x.subVectors(P.lHi.p, P.rHi.p); _y.subVectors(P.chest.p, P.hips.p);
    _z.crossVectors(_x, _y);
    // On his back he sits up toward his feet; on his face he rises along his head.
    if (Math.hypot(_z.x, _z.z) < Math.abs(_z.y)) _z.copy(_y).multiplyScalar(_z.y > 0 ? -1 : 1);
    return Math.atan2(_z.x, _z.z);
  }
}

/** The lengths between points for the figure at rest, metres at scale 1. */
function measure(char) {
  const out = {}, P = char.restPose.at;
  for (const [a, b] of [...RODS, ...APART]) out[a + b] = P[a].distanceTo(P[b]);
  return out;
}

/** What a ragdoll needs of the figure at rest: call before any clip plays. */
export function restPose(char) {
  const B = char.bones, at = {}, local = new Map(), world = new Map();
  char.root.updateMatrixWorld(true);
  for (const [k, [bone]] of Object.entries(POINTS)) at[k] = (B[bone] ?? B.Head)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  for (const [n, b] of Object.entries(B)) if (!n.startsWith('soft')) { local.set(b, b.quaternion.clone()); world.set(b, b.getWorldQuaternion(new THREE.Quaternion())); }
  const hipsInv = frame(_a.subVectors(at.chest, at.hips), _b.subVectors(at.lHi, at.rHi), new THREE.Quaternion()).invert();
  const chestInv = frame(_a.subVectors(at.neck, at.chest), _b.subVectors(at.lSh, at.rSh), new THREE.Quaternion()).invert();
  return { at, local, world, hipsInv, chestInv };
}
