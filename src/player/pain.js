// Pain, and sleep: what a body does when it is not its own master.
//
// Struck, he shows where: a blow to the belly folds him over it, one to the
// head throws it aside and brings a hand to his face, a struck arm hangs and
// is held, a struck leg gives way and he limps on it. The face screws up,
// the breath goes out, and it all eases as the pain does. The nearer to
// death, the lower he stoops.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math.js';
import { turnWorld, shift } from './body.js';
import { aimBone } from './character.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _q = new THREE.Quaternion();
const TIME = { belly: 1.25, chest: 0.95, back: 0.9, head: 1.15, arm: 1.3, leg: 1.2 };

/** A hand to a place in the world: the elbow stays out, down and to its side. */
export function handTo(B, side, to, D, w, pole = null) {
  const S = B[side + 'Arm'], E = B[side + 'ForeArm'], H = B[side + 'Hand'];
  if (!S || !E || !H || w < 0.01) return;
  _a.setFromMatrixPosition(S.matrixWorld);
  _b.setFromMatrixPosition(E.matrixWorld);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_d.setFromMatrixPosition(H.matrixWorld)) * 1.12; // the palm, not the wrist
  _d.subVectors(to, _a);
  const L = clamp(_d.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.995);
  _d.normalize();
  _k.copy(pole ?? D(side === 'Left' ? -0.8 : 0.8, -0.75, -0.25));
  _k.addScaledVector(_d, -_k.dot(_d)).normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const elbow = _k.multiplyScalar(y).addScaledVector(_d, x);
  const upper = elbow.clone().normalize(), fore = _d.multiplyScalar(L).sub(elbow).normalize().clone();
  aimBone(S, E, upper, w);
  aimBone(E, H, fore, w);
}

export class Pain {
  constructor(char) {
    this.char = char;
    this.part = null; this.side = 'Left';
    this.k = 0; this.t = 9; this.time = 1;
    this.on = 0;     // how much of it shows now
    this.limp = 0;   // 0..1, a leg that will not carry him
    this.worn = 0;   // 0..1, how spent he is (set from his life)
    this.stoop = 0;
    this.away = new THREE.Vector3();
  }

  /** Struck on a part, driven along dir; k about 1 for a hard blow. */
  hit(part, side, dir, k) {
    if (this.t < 0.25 && this.k > k) return;
    this.part = part; this.side = side; this.k = clamp(k, 0.3, 1.2); this.t = 0;
    this.time = TIME[part] * (0.7 + 0.5 * this.k);
    this.away.copy(dir);
    if (part === 'leg') this.limp = Math.max(this.limp, Math.min(1, 0.55 + 0.4 * k));
  }

  clear() { this.t = 9; this.on = 0; this.limp = 0; this.worn = 0; this.stoop = 0; }

  /** The place on him, in the world. fwd: the way he faces; s: his size. */
  spot(part, side, fwd, s, out) {
    const B = this.char.bones, at = (n) => out.setFromMatrixPosition((B[n] ?? B.Hips).matrixWorld);
    switch (part) {
      case 'head': return at('Head').addScaledVector(fwd, 0.10 * s).setY(out.y + 0.06 * s);
      case 'chest': return at('Spine2').addScaledVector(fwd, 0.15 * s);
      case 'back': return at('Spine1').addScaledVector(fwd, -0.13 * s);
      case 'arm': return at(side + 'Arm').lerp(_b.setFromMatrixPosition(B[side + 'ForeArm'].matrixWorld), 0.55);
      case 'leg': return at(side + 'UpLeg').lerp(_b.setFromMatrixPosition(B[side + 'Leg'].matrixWorld), 0.62).addScaledVector(fwd, 0.08 * s);
      default: return at('Spine').addScaledVector(fwd, 0.14 * s);
    }
  }

  /** What it puts on his face. */
  get mood() {
    if (this.t < 0.13) return 'gasp';
    if (this.on > 0.25) return 'pain';
    if (this.limp > 0.4 || this.worn > 0.6) return 'ache';
    return null;
  }

  /** How far his knees give (for body.stand). */
  get knees() {
    const p = this.part, o = this.on;
    const give = p === 'leg' ? 1.05 : p === 'belly' ? 0.62 : p === 'head' ? 0.4 : 0.28;
    return clamp(o * give + 0.16 * this.stoop + this.hitch, 0, 1.2);
  }

  /** Laid over the pose. D(x right, y up, z forward): a direction in the world. */
  apply(dt, D, fwd, s, busy) {
    const B = this.char.bones;
    this.t += dt;
    this.limp = Math.max(0, this.limp - dt / 9);
    this.stoop = damp(this.stoop, this.worn, 2, dt);
    const on = (this.on = this.part ? this.k * smoothstep(0, 0.09, this.t) * (1 - smoothstep(this.time * 0.45, this.time, this.t)) : 0);
    // A step on the bad leg is a short one: he drops onto it and is quickly off.
    const walk = this.char.actions.run?.getEffectiveWeight() > 0.4 ? this.char.actions.run : this.char.actions.walk;
    const w = walk ? walk.getEffectiveWeight() : 0;
    const ph = walk ? (walk.time / walk.getClip().duration) * Math.PI * 2 + (this.side === 'Left' ? 0 : Math.PI) : 0;
    this.hitch = this.limp * w * 0.42 * Math.max(0, Math.sin(ph)) ** 2;
    if (on < 0.01 && this.stoop < 0.02 && this.limp < 0.02) return;
    const turn = (n, axis, a) => { if (B[n] && Math.abs(a) > 1e-4) turnWorld(B[n], _q.setFromAxisAngle(axis, a).clone()); };
    const R = D(1, 0, 0), F = D(0, 0, 1), U = D(0, 1, 0), sd = this.side === 'Left' ? -1 : 1, free = busy ? 0 : 1;
    const breath = Math.sin(this.t * 7) * 0.025 * Math.min(1, on + this.stoop);
    // Bending forward is a turn to his right hand's axis, downward.
    const bow = (a) => { turn('Spine', R, -a * 0.4); turn('Spine1', R, -a * 0.35); turn('Spine2', R, -a * 0.25); };
    bow(0.30 * this.stoop + breath);
    turn('Head', R, 0.12 * this.stoop);
    if (this.limp > 0.02) turn('Hips', F, sd * -0.10 * this.limp * w * Math.sin(ph));
    if (on < 0.01) return;
    const T = (part = this.part, side = this.side) => this.spot(part, side, F, s, new THREE.Vector3());
    switch (this.part) {
      case 'belly':
        bow(0.95 * on);
        turn('Neck', R, -0.25 * on);
        handTo(B, 'Left', T(), D, on * free);
        handTo(B, 'Right', T('belly').addScaledVector(U, 0.05 * s), D, on * free * (this.char.arm ? 0.4 : 0.9));
        break;
      case 'chest':
        bow(0.36 * on);
        turn('Spine1', U, sd * 0.28 * on);
        handTo(B, 'Left', T().addScaledVector(R, sd * 0.05 * s), D, on * free);
        break;
      case 'back':
        bow(-0.42 * on);
        turn('Head', R, 0.35 * on);
        aimBone(B.LeftArm, B.LeftForeArm, D(-0.9, -0.2, -0.5), on * free * 0.8);
        aimBone(B.RightArm, B.RightForeArm, D(0.9, -0.2, -0.5), on * free * 0.6);
        break;
      case 'head': {
        // It goes where the blow sent it, then hangs in his hand.
        const jolt = 1 - smoothstep(0.1, 0.5, this.t);
        turn('Neck', U, -sd * 0.55 * on * jolt); turn('Head', U, -sd * 0.45 * on * jolt);
        turn('Head', F, sd * 0.30 * on);
        bow(0.34 * on * (1 - jolt));
        turn('Head', R, -0.35 * on * (1 - jolt));
        this.char.root.updateMatrixWorld(true);
        handTo(B, 'Left', T().addScaledVector(R, -0.05 * s), D, on * free * (1 - 0.8 * jolt));
        break;
      }
      case 'arm': {
        const o = this.side === 'Left' ? 'Right' : 'Left';
        turn('Spine1', F, -sd * 0.22 * on);
        bow(0.22 * on);
        aimBone(B[this.side + 'Arm'], B[this.side + 'ForeArm'], D(sd * 0.16, -1, 0.10), on * free);
        aimBone(B[this.side + 'ForeArm'], B[this.side + 'Hand'], D(-sd * 0.35, -0.75, 0.55), on * free);
        this.char.root.updateMatrixWorld(true);
        handTo(B, o, T().addScaledVector(F, 0.06 * s), D, on * free * (o === 'Right' && this.char.arm ? 0.4 : 1));
        break;
      }
      case 'leg':
        bow(0.55 * on);
        turn('Hips', F, sd * 0.12 * on);
        this.char.root.updateMatrixWorld(true);
        handTo(B, this.side === 'Right' && this.char.arm ? 'Left' : this.side, T(), D, on * free);
        break;
    }
  }
}

// ---- sleep ---------------------------------------------------------------------------------

const _x = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();

/** Lay the figure down at `at` (the bedding under his middle), his head along
 * yaw. side: 0 on his back, -1 or 1 rolled onto his right or left. */
export function layDown(root, at, yaw, side, scale) {
  const h = _a.set(Math.sin(yaw), 0, Math.cos(yaw));
  _z.set(0, 1, 0).applyAxisAngle(h, side * 1.18);
  _x.crossVectors(h, _z);
  root.quaternion.setFromRotationMatrix(_m.makeBasis(_x, h, _z));
  root.position.copy(at).addScaledVector(h, -0.90 * scale);
  root.position.y += (side ? 0.185 : 0.105) * scale;
  root.updateMatrixWorld(true);
}

/** Asleep: which way the limbs fell. Directions in the sleeper's own terms. */
export function sleepPose(char, D, side, t, holds) {
  const B = char.bones, turn = (n, axis, a) => { if (B[n]) turnWorld(B[n], _q.setFromAxisAngle(axis, a).clone()); };
  const aim = (a, b, x, y, z) => aimBone(B[a], B[b], D(x, y, z), 1);
  const breath = 0.022 * Math.sin(t * 1.35);
  turn('Spine1', D(1, 0, 0), breath);
  if (!side) {
    aim('LeftUpLeg', 'LeftLeg', -0.16, -1, 0.03); aim('LeftLeg', 'LeftFoot', -0.05, -1, -0.05);
    aim('RightUpLeg', 'RightLeg', 0.42, -0.90, 0.22); aim('RightLeg', 'RightFoot', -0.42, -0.90, -0.24);
    aim('LeftFoot', 'LeftToeBase', -0.35, -0.55, 0.75); aim('RightFoot', 'RightToeBase', 0.6, -0.55, 0.55);
    aim('LeftArm', 'LeftForeArm', -0.55, -0.82, -0.05); aim('LeftForeArm', 'LeftHand', 0.86, -0.18, 0.46 + breath);
    aim('RightArm', 'RightForeArm', 0.50, -0.86, -0.06); aim('RightForeArm', 'RightHand', 0.22, -0.97, 0.02 + breath);
    // Head and shoulders up on the pillow, his face fallen a little to one side.
    turn('Spine2', D(1, 0, 0), -0.13); turn('Neck', D(1, 0, 0), -0.17); turn('Head', D(1, 0, 0), -0.05);
    turn('Neck', D(0, 1, 0), 0.12); turn('Head', D(0, 1, 0), 0.22);
    return;
  }
  // On one side: that arm goes under the cheek, the knees are drawn up.
  const [dn, up, s] = side > 0 ? ['Left', 'Right', -1] : ['Right', 'Left', 1];
  aim(dn + 'UpLeg', dn + 'Leg', 0.03 * s, -0.86, 0.50); aim(dn + 'Leg', dn + 'Foot', 0.02 * s, -0.86, -0.52);
  aim(up + 'UpLeg', up + 'Leg', 0.12 * s, -0.62, 0.78); aim(up + 'Leg', up + 'Foot', 0.20 * s, -0.84, -0.50);
  aim(dn + 'Foot', dn + 'ToeBase', 0, -0.8, 0.6); aim(up + 'Foot', up + 'ToeBase', 0.1 * s, -0.8, 0.6);
  aim(dn + 'Arm', dn + 'ForeArm', 0.12 * s, 0.10, 1); aim(dn + 'ForeArm', dn + 'Hand', -0.04 * s, 0.96, -0.32);
  if (holds) { aim(up + 'Arm', up + 'ForeArm', 0.10 * s, -0.45, 0.88); aim(up + 'ForeArm', up + 'Hand', 0.55 * s, 0.05, 0.84); }
  else { aim(up + 'Arm', up + 'ForeArm', 0.05 * s, -0.80, 0.58); aim(up + 'ForeArm', up + 'Hand', 0.50 * s, 0.10, 0.80); }
  turn('Spine', D(1, 0, 0), -0.16); turn('Neck', D(1, 0, 0), -0.14);
  turn('Head', D(0, 0, 1), s * -0.10);
}
