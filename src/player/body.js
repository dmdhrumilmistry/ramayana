// What the captured clips cannot know: the ground under each foot, the pull of
// a turn or a stop on the body's weight, the knees taking a landing, and where
// the eyes are looking. Laid over the clips, before the cloth and hair follow.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math.js';

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _t = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _w = new THREE.Quaternion(), _f = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _upright = new THREE.Quaternion(), _o = new THREE.Vector3();

/** Give a bone a rotation in the world. */
export function setWorld(bone, q) {
  bone.parent.getWorldQuaternion(_p).invert();
  bone.quaternion.copy(_p).multiply(q);
  bone.updateMatrixWorld(true);
}

/** Turn a bone by q, given in the world. */
export function turnWorld(bone, q) {
  bone.getWorldQuaternion(_w).premultiply(q);
  setWorld(bone, _w);
}

/** Point a bone along a direction in the world, toward its child. */
function point(bone, child, dir) {
  bone.getWorldQuaternion(_w);
  _t.copy(child.position).normalize().applyQuaternion(_w);
  _q.setFromUnitVectors(_t, dir);
  setWorld(bone, _w.premultiply(_q));
}

/** Move a bone by v in the world. */
export function shift(bone, v) {
  _m.copy(bone.parent.matrixWorld).invert();
  _t.setFromMatrixPosition(bone.matrixWorld).add(v).applyMatrix4(_m);
  bone.position.copy(_t);
  bone.updateMatrixWorld(true);
}

const _k0 = new THREE.Vector3(), _k1 = new THREE.Vector3(), _k2 = new THREE.Vector3(), _k3 = new THREE.Vector3();
const _fwd = new THREE.Vector3(0, 0, 1), _cl = new THREE.Vector3();
/** Bend a leg so that the ankle comes to `to`, the foot keeping its turn. */
function reach(hip, knee, foot, to) {
  _a.setFromMatrixPosition(hip.matrixWorld);
  _b.setFromMatrixPosition(knee.matrixWorld);
  _c.setFromMatrixPosition(foot.matrixWorld);
  foot.getWorldQuaternion(_f);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
  _d.subVectors(to, _a);
  const L = clamp(_d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
  _d.normalize();
  // The knee stays on the side it already bends to, and a nearly straight
  // leg bends forward.
  _k.subVectors(_b, _a).addScaledVector(_fwd, 0.05 * l1);
  _k.addScaledVector(_d, -_k.dot(_d));
  if (_k.lengthSq() < 1e-8) _k.copy(_fwd).addScaledVector(_d, -_d.dot(_fwd));
  _k.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _k.multiplyScalar(y).addScaledVector(_d, x); // from the hip to the knee
  const end = _c.copy(_a).addScaledVector(_d, L);
  const kneeAt = _b.copy(_a).add(_k);
  point(hip, knee, _k.normalize());
  point(knee, foot, _d.subVectors(end, kneeAt).normalize());
  setWorld(foot, _w.copy(_f));
}

// How fast each clip walks, in metres a second for the figure as modelled.
const GAIT = new WeakMap();
export function gait(char) {
  const { walk, run } = char.actions;
  if (GAIT.has(walk?.getClip() ?? char)) return GAIT.get(walk?.getClip() ?? char);
  const B = char.bones, out = { walk: 1.4, run: 4 };
  for (const [name, act] of [['walk', walk], ['run', run]]) {
    if (!act || !B.LeftToeBase || !B.RightToeBase) continue;
    for (const a of Object.values(char.actions)) a.setEffectiveWeight(a === act ? 1 : 0);
    const T = act.getClip().duration, n = 40, prev = [new THREE.Vector3(), new THREE.Vector3()];
    let sum = 0, cnt = 0;
    for (let i = 0; i <= n; i++) {
      act.time = (T * i) / n;
      char.mixer.update(0);
      char.root.updateMatrixWorld(true);
      const pos = [B.LeftToeBase, B.RightToeBase].map((b) => char.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())));
      if (i) {
        // The lower foot is the one on the ground: it goes back as he goes on.
        const s = pos[0].y < pos[1].y ? 0 : 1, v = (prev[s].z - pos[s].z) / (T / n);
        if (v > 0.2) { sum += v; cnt++; }
      }
      prev[0].copy(pos[0]); prev[1].copy(pos[1]);
    }
    if (cnt > 5) out[name] = sum / cnt;
    act.time = 0;
  }
  for (const a of Object.values(char.actions)) a.setEffectiveWeight(0);
  if (walk) GAIT.set(walk.getClip(), out);
  return out;
}

export class Body {
  constructor(char) {
    this.char = char;
    const B = char.bones;
    this.legs = ['Left', 'Right'].filter((s) => B[s + 'UpLeg'] && B[s + 'Leg'] && B[s + 'Foot']).map((s) => ({ hip: B[s + 'UpLeg'], knee: B[s + 'Leg'], foot: B[s + 'Foot'], toe: B[s + 'ToeBase'], lift: 0, n: new THREE.Vector3(0, 1, 0), at: new THREE.Vector3() }));
    this.drop = 0;      // how far the hips sink for the lower foot
    this.squat = 0; this.squatV = 0; // the knees' spring
    this.pitch = 0; this.pitchV = 0; this.roll = 0; this.rollV = 0;
    this.last = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.has = false;
    this.yaw = 0; this.tilt = 0; this.gaze = 0; // head
    this.eyeT = 0; this.eyeX = 0; this.eyeY = 0; this.ex = 0; this.ey = 0;
    // Heel, ball and toe tip: the points of the sole that can bear weight,
    // each held by its own bone. Taken as he stands at rest, facing +z.
    const y0 = char.root.getWorldPosition(new THREE.Vector3()).y;
    const under = (b, dz) => { const v = b.getWorldPosition(new THREE.Vector3()); return b.worldToLocal(v.set(v.x, y0, v.z + dz)); };
    for (const l of this.legs) l.sole = [[l.foot, under(l.foot, -0.075)], ...(l.toe ? [[l.toe, under(l.toe, 0)], [l.toe, under(l.toe, 0.08)]] : [])];
    this.air = 0;       // how far the clip holds the lower foot off the ground
    const rest = (b) => b && b.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.headRest = rest(B.Head); this.chestRest = rest(B.Spine2);
  }

  /** The body takes a blow from below: 0 a step, 1 a hard landing. */
  land(k) { this.squatV -= 0.75 * k; }

  /** Weight: he leans into what drives him and out of what stops him. */
  weigh(dt, pos, yaw, scale, on) {
    const c = this.char;
    if (dt <= 0) return;
    if (!this.has || this.last.distanceTo(pos) > 6 * Math.max(1, scale)) { this.last.copy(pos); this.vel.set(0, 0, 0); this.has = true; }
    _a.subVectors(pos, this.last).divideScalar(dt);
    this.last.copy(pos);
    // Acceleration in his own terms, smoothed: forward and to his left.
    _b.subVectors(_a, this.vel);
    this.vel.addScaledVector(_b, 1 - Math.exp(-12 * dt));
    const ax = _b.x * 12, az = _b.z * 12, s = Math.sin(yaw), co = Math.cos(yaw);
    const fwd = (ax * s + az * co) / scale, left = (ax * co - az * s) / scale;
    // (and into the wind of his own running)
    const pace = clamp((this.vel.x * s + this.vel.z * co) / scale, 0, 16);
    const tp = on * clamp(fwd * 0.011 + pace * 0.012, -0.24, 0.32), tr = on * clamp(-left * 0.012, -0.30, 0.30);
    const h = Math.min(dt, 1 / 30);
    this.pitchV += ((tp - this.pitch) * 90 - this.pitchV * 13) * h; this.pitch += this.pitchV * h;
    this.rollV += ((tr - this.roll) * 90 - this.rollV * 13) * h; this.roll += this.rollV * h;
    this.squatV += (-this.squat * 130 - this.squatV * 14) * h; this.squat = clamp(this.squat + this.squatV * h, -0.13, 0.04);
    c.model.rotation.set(this.pitch, 0, this.roll);
  }

  /**
   * Feet on the ground as it is. on: 0..1; ground(x, z, y): its height;
   * crouch: 0..1, how far he gathers himself: his weight sinks over his feet.
   */
  stand(dt, scale, on, ground, seated = false, crouch = 0) {
    const B = this.char.bones;
    if (!this.legs.length || !B.Hips) return;
    const y0 = this.char.root.matrixWorld.elements[13], h = this.char.root.rotation.y;
    _fwd.set(Math.sin(h), 0, Math.cos(h));
    let low = 0;
    // The trunk leans; the feet stay where the step put them.
    const root = this.char.root, leant = Math.abs(this.pitch) + Math.abs(this.roll) > 1e-3 && on > 0.01;
    if (leant) {
      root.getWorldQuaternion(_f);
      _upright.copy(_f).multiply(_w.copy(this.char.model.quaternion).invert()).multiply(_f.invert());
      _o.setFromMatrixPosition(root.matrixWorld);
    }
    for (const l of this.legs) {
      l.at.setFromMatrixPosition(l.foot.matrixWorld);
      if (leant) l.at.sub(_o).applyQuaternion(_upright).add(_o);
      let lift = 0;
      if (on > 0.01 && ground) {
        const g = ground(l.at.x, l.at.z, y0 + 0.45 * scale);
        lift = g > y0 - 0.5 * scale ? clamp(g - y0, -0.35 * scale, 0.45 * scale) : 0;
        const e = 0.12 * scale;
        const gx = ground(l.at.x + e, l.at.z, y0 + 0.45 * scale) - ground(l.at.x - e, l.at.z, y0 + 0.45 * scale);
        const gz = ground(l.at.x, l.at.z + e, y0 + 0.45 * scale) - ground(l.at.x, l.at.z - e, y0 + 0.45 * scale);
        const steep = Math.abs(gx) > e * 2.4 || Math.abs(gz) > e * 2.4; // an edge, not a slope
        _d.set(steep ? 0 : -gx, 2 * e, steep ? 0 : -gz).normalize();
      } else _d.copy(UP);
      l.lift = damp(l.lift, lift * on, 16, dt);
      l.n.lerp(_d, 1 - Math.exp(-14 * dt)).normalize();
      low = Math.min(low, l.lift);
    }
    this.drop = damp(this.drop, seated ? 0 : low, 14, dt); // a seat holds the hips where they are
    // Whatever the clips and poses make of the legs, one sole at least bears
    // his weight. (A run has its moment in the air, and a seat its own.)
    let off = Infinity;
    for (const l of this.legs) for (const [b, p] of l.sole) off = Math.min(off, _t.copy(p).applyMatrix4(b.matrixWorld).y - y0);
    const w = this.char.weights, bears = on * (seated ? 0 : 1) * (1 - clamp((w.run ?? 0) * 2, 0, 1));
    this.air = damp(this.air, Number.isFinite(off) ? clamp(off, -0.2 * scale, 0.5 * scale) * bears : 0, 25, dt);
    const settle = leant ? 0 : this.air;
    if (settle) for (const l of this.legs) l.at.y -= settle;
    // Gathering for the leap: the hips go down, the feet stay put.
    const deep = 0.30 * scale * crouch * on;
    const sink = this.drop + this.squat * scale * on - settle - deep;
    if (Math.abs(sink) > 1e-4) {
      shift(B.Hips, _d.set(-Math.sin(h) * deep * 0.12, sink, -Math.cos(h) * deep * 0.12));
    }
    for (const l of this.legs) {
      const flat = l.n.y > 0.99995;
      if (Math.abs(l.lift - sink - settle) < 1e-4 && flat && !leant) continue;
      reach(l.hip, l.knee, l.foot, _k.copy(l.at).setY(l.at.y + l.lift).clone());
      if (leant) turnWorld(l.foot, _upright);
      if (!flat) {
        // The sole lies along the slope while it is down.
        const up = (l.at.y - y0) / scale, w = on * (1 - smoothstep(0.14, 0.30, up));
        if (w > 0.01) turnWorld(l.foot, _q.setFromUnitVectors(UP, l.n).slerp(_f.identity(), 1 - w));
      }
    }
  }

  /**
   * Hands and feet on the rock or the wall he climbs. at: where his feet are;
   * up, right: along the face; n: out of it; phase: hand over hand;
   * touch(p): moves p onto the face, or returns false where there is none.
   */
  cling(on, scale, { at, up, right, n, phase, touch }) {
    const B = this.char.bones;
    if (on < 0.02) return;
    const s = Math.sin(phase), lift = Math.cos(phase);
    for (const [side, k] of [['Left', -1], ['Right', 1]]) {
      // The left hand goes with the right foot.
      const w = s * k, off = Math.max(0, lift * k) * 0.13;
      const hand = [B[side + 'Arm'], B[side + 'ForeArm'], B[side + 'Hand']], leg = [B[side + 'UpLeg'], B[side + 'Leg'], B[side + 'Foot']];
      for (const [bones, x, y, gap, out] of [[hand, 0.31, 1.70 + 0.24 * w, 0.05 + off, 0.5], [leg, 0.23, 0.20 - 0.22 * w, 0.08 + 0.13 - Math.min(off, 0.13), 0.9]]) {
        if (bones.some((b) => !b)) continue;
        const to = _cl.copy(at).addScaledVector(right, x * k * scale).addScaledVector(up, y * scale);
        if (!touch(to)) continue;
        to.addScaledVector(n, gap * scale);
        to.lerp(_t.setFromMatrixPosition(bones[2].matrixWorld), 1 - on);
        _fwd.copy(right).multiplyScalar(k * 0.8).addScaledVector(n, out).addScaledVector(up, bones === hand ? -0.8 : 0.5).normalize();
        reach(bones[0], bones[1], bones[2], to.clone());
      }
      // Palms and soles against it.
      const lay = (b, c, dir) => { if (b && c) { b.getWorldQuaternion(_w); _t.copy(c.position).normalize().applyQuaternion(_w); _q.setFromUnitVectors(_t, _d.copy(dir).normalize()).slerp(_f.identity(), 1 - on); setWorld(b, _w.premultiply(_q)); } };
      lay(B[side + 'Foot'], B[side + 'ToeBase'], _k.copy(up).addScaledVector(n, -0.55).addScaledVector(right, k * 0.5));
      lay(B[side + 'Hand'], B[side + 'HandMiddle1'] ?? B[side + 'HandIndex1'], _k.copy(up).addScaledVector(n, -0.12));
    }
  }

  /**
   * Nothing of him goes into what is solid: the head and chest are borne back
   * from it, and a hand or a foot that would pass into it is laid against it.
   */
  clear(dt, C, scale) {
    const B = this.char.bones, k = 1 - Math.exp(-20 * dt), off = (this.off ??= new THREE.Vector3());
    const want = _k0.set(0, 0, 0);
    for (const [bone, r, up] of [[B.Head, 0.125, 0.07], [B.Spine2, 0.165, 0]]) {
      if (!bone) continue;
      _o.setFromMatrixPosition(bone.matrixWorld); _o.y += up * scale; _o.add(off);
      const x = _o.x, z = _o.z;
      if (!C.resolveSphere(_o, r * scale, this._cs ??= []).length) continue;
      const dx = _o.x - x + off.x, dz = _o.z - z + off.z;
      if (dx * dx + dz * dz > want.lengthSq()) want.set(dx, 0, dz);
    }
    if (want.length() > 0.45 * scale) want.setLength(0.45 * scale);
    // (What he already gives way by is kept while it is still needed.)
    if (want.lengthSq() === 0 && off.lengthSq() > 1e-6) want.copy(off).multiplyScalar(Math.exp(-5 * dt));
    off.lerp(want, want.lengthSq() > off.lengthSq() ? k : 1);
    if (off.lengthSq() > 1e-6) shift(B.Hips, off);
    const L = (this.ends ??= ['Left', 'Right'].flatMap((s) => [[B[s + 'Arm'], B[s + 'ForeArm'], B[s + 'Hand'], B[s + 'HandMiddle1']], [B[s + 'UpLeg'], B[s + 'Leg'], B[s + 'Foot'], B[s + 'ToeBase']]].map((b, i) => ({ b, leg: !!i, by: new THREE.Vector3() }))).filter((l) => l.b.every(Boolean)));
    for (const l of L) {
      const [a, e, h, t] = l.b, from = _k1.setFromMatrixPosition(a.matrixWorld), end = _k2.setFromMatrixPosition(h.matrixWorld), tip = _k3.setFromMatrixPosition(t.matrixWorld);
      const wish = _k0.set(0, 0, 0), pad = (l.leg ? 0.05 : 0.045) * scale;
      _o.subVectors(tip, from); const D = _o.length(); _o.divideScalar(D);
      const hit = C.raycast(from.x, from.y, from.z, _o.x, _o.y, _o.z, D + pad);
      if (hit && hit.t > 0.05 * scale && Math.abs(hit.ny) < 0.6) {
        // The place it meets, and from there back to the wrist or ankle.
        const over = D + pad - hit.t, into = Math.abs(_o.x * hit.nx + _o.z * hit.nz);
        wish.set(hit.nx, 0, hit.nz).normalize().multiplyScalar(over * into + pad * 0.5);
      } else {
        _o.copy(tip); const x = _o.x, y = _o.y, z = _o.z;
        for (const c of C.resolveSphere(_o, pad, this._cs)) if (Math.abs(c.ny) < 0.6 || !l.leg) { wish.set(_o.x - x, l.leg ? 0 : _o.y - y, _o.z - z); break; }
      }
      l.by.lerp(wish, 1 - Math.exp(-(wish.lengthSq() > l.by.lengthSq() ? 24 : 9) * dt));
      if (l.by.lengthSq() < 1e-5) continue;
      const keep = _fwd.clone();
      if (!l.leg) _fwd.set(-l.by.x, -0.8 * l.by.length(), -l.by.z).normalize().negate().setY(-0.6).normalize();
      reach(a, e, h, end.add(l.by));
      _fwd.copy(keep);
    }
  }

  /** Eyes first, then the head, toward a point in the world (or null). */
  look(dt, target, near) {
    const B = this.char.bones;
    if (!B.Head || !B.Spine2) return;
    let yaw = 0, tilt = 0, on = 0;
    _a.setFromMatrixPosition(B.Head.matrixWorld);
    B.Spine2.getWorldQuaternion(_w).multiply(this.chestRest); // the chest's turn from rest
    if (target) {
      _b.subVectors(target, _a).normalize().applyQuaternion(_q.copy(_w).invert());
      const y = Math.atan2(_b.x, _b.z), p = Math.asin(clamp(_b.y, -1, 1));
      // He does not wring his neck for something behind him.
      if (Math.abs(y) < 1.9) { yaw = clamp(y, -1.05, 1.05); tilt = clamp(p, -0.5, 0.45); on = 1; }
    }
    this.gaze = damp(this.gaze, on, 5, dt);
    this.yaw = damp(this.yaw, yaw, 6, dt);
    this.tilt = damp(this.tilt, tilt, 6, dt);
    // Where the clip has the head now, against the chest.
    B.Head.getWorldQuaternion(_f).multiply(this.headRest);
    _c.set(0, 0, 1).applyQuaternion(_f).applyQuaternion(_q.copy(_w).invert());
    const hy = Math.atan2(_c.x, _c.z), hp = Math.asin(clamp(_c.y, -1, 1));
    const dy = (this.yaw * 0.85 - hy) * this.gaze, dp = (this.tilt * 0.8 - hp) * this.gaze;
    if (Math.abs(dy) + Math.abs(dp) > 1e-3) {
      const chest = _w.clone();
      const turn = (bone, k) => {
        _q.setFromEuler(_e.set(-dp * k, dy * k, 0, 'YXZ'));
        _q.premultiply(chest).multiply(_p.copy(chest).invert());
        const t = _q.clone();
        turnWorld(bone, t);
      };
      if (B.Neck) turn(B.Neck, 0.4);
      turn(B.Head, B.Neck ? 0.6 : 1);
    }
    if (!near || !B.LeftEye || !B.RightEye) return;
    // Eyes dart and rest; what the head has not reached they make up.
    this.eyeT -= dt;
    if (this.eyeT < 0) {
      const wide = target ? 0.05 : 0.16;
      this.eyeT = 0.35 + Math.random() * (target ? 1.6 : 2.6);
      this.eyeX = (Math.random() - 0.5) * 2 * wide; this.eyeY = (Math.random() - 0.5) * wide;
    }
    const jump = 1 - Math.exp(-40 * dt);
    this.ex += (clamp(this.eyeX + (yaw - this.yaw * 0.85) * this.gaze, -0.42, 0.42) - this.ex) * jump;
    this.ey += (clamp(this.eyeY + (tilt - this.tilt * 0.8) * this.gaze, -0.22, 0.22) - this.ey) * jump;
    B.Head.getWorldQuaternion(_f).multiply(this.headRest);
    _q.setFromEuler(_e.set(-this.ey, this.ex, 0, 'YXZ')).premultiply(_f).multiply(_f.invert());
    const t = _q.clone();
    turnWorld(B.LeftEye, t); turnWorld(B.RightEye, t);
  }
}

const _e = new THREE.Euler();
