// The solid shape of a figure, as capsules along its bones, and of what it
// holds; and the rule that the one does not pass through the other.

import * as THREE from 'three';
import { clamp } from '../core/math.js';

// [from, to, radius, the part it is, its side]
const LIMBS = [
  ['Hips', 'Spine2', 0.150, 'belly'], ['Spine2', 'Neck', 0.155, 'chest'], ['Head', 'HeadTop_End', 0.105, 'head'],
  ['LeftArm', 'LeftForeArm', 0.055, 'arm', 'Left'], ['RightArm', 'RightForeArm', 0.055, 'arm', 'Right'],
  ['LeftForeArm', 'LeftHand', 0.045, 'arm', 'Left'], ['RightForeArm', 'RightHand', 0.045, 'arm', 'Right'],
  ['LeftUpLeg', 'LeftLeg', 0.085, 'leg', 'Left'], ['RightUpLeg', 'RightLeg', 0.085, 'leg', 'Right'],
  ['LeftLeg', 'LeftFoot', 0.055, 'leg', 'Left'], ['RightLeg', 'RightFoot', 0.055, 'leg', 'Right'],
];

/** Where a figure's limbs are now. */
export function limbs(char) {
  const s = char.root.scale.x, B = char.bones;
  char.limbs ??= LIMBS.filter(([a, b]) => B[a] && B[b]).map(([a, b, r, part, side]) => ({ from: B[a], to: B[b], thick: r, part, side, a: new THREE.Vector3(), b: new THREE.Vector3(), r }));
  for (const l of char.limbs) {
    l.a.setFromMatrixPosition(l.from.matrixWorld); l.b.setFromMatrixPosition(l.to.matrixWorld);
    l.r = l.thick * s;
  }
  return char.limbs;
}

const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _r = new THREE.Vector3();
/** Nearest points of two segments: { s, t } along each and the distance. */
export function nearest(a, b, c, d, out) {
  _d1.subVectors(b, a); _d2.subVectors(d, c); _r.subVectors(a, c);
  const A = _d1.dot(_d1), E = _d2.dot(_d2), F = _d2.dot(_r), C = _d1.dot(_r), B = _d1.dot(_d2), den = A * E - B * B;
  let s = den > 1e-9 ? clamp((B * F - C * E) / den, 0, 1) : 0;
  let t = E > 1e-9 ? (B * s + F) / E : 0;
  if (t < 0) { t = 0; s = A > 1e-9 ? clamp(-C / A, 0, 1) : 0; } else if (t > 1) { t = 1; s = A > 1e-9 ? clamp((B - C) / A, 0, 1) : 0; }
  out.s = s; out.t = t;
  out.p.copy(a).addScaledVector(_d1, s); out.q.copy(c).addScaledVector(_d2, t);
  out.d = out.p.distanceTo(out.q);
  return out;
}
const near = () => ({ s: 0, t: 0, d: 0, p: new THREE.Vector3(), q: new THREE.Vector3() });
const _n = near();

/** A held thing's own measure: how far it runs from the grip, how thick its head is. */
export function gauge(prop, headed) {
  const g = prop.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox;
  return (prop.gauge ??= { tip: b.max.y, butt: b.min.y, head: headed ? Math.min(b.max.x, b.max.z) * 0.92 : 0.025, neck: headed ? b.max.y - 2 * Math.min(b.max.x, b.max.z) : b.max.y, shaft: 0.022 });
}

const _g = new THREE.Vector3(), _t = new THREE.Vector3(), _m = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _k = new THREE.Vector3();

/** The ends of a held thing: grip, neck (where its head begins) and tip. */
export function reachOf(prop, G, grip = _g, neck = _m, tip = _t) {
  const e = prop.matrixWorld;
  grip.set(0, 0, 0).applyMatrix4(e); neck.set(0, G.neck, 0).applyMatrix4(e); tip.set(0, G.tip - G.head * 0.6, 0).applyMatrix4(e);
  return { grip, neck, tip, k: _k.setFromMatrixColumn(e, 1).length() };
}

/**
 * Keep what he holds out of these bodies: turned aside about the grip, or, if
 * it is driven point first, stopped at the skin. others: [{ char, skip? }].
 */
export function fend(prop, headed, others, stab = false) {
  const G = gauge(prop, headed);
  prop.updateWorldMatrix(true, false);
  let turned = false;
  for (let n = 0; n < 4; n++) {
    const { grip, neck, tip, k } = reachOf(prop, G);
    let deep = 0.004, push = null;
    for (const o of others) for (const l of limbs(o.char)) {
      if (o.skip?.(l)) continue;
      for (const [a, b, r] of [[neck, tip, G.head * k], [grip, neck, G.shaft * k]]) {
        nearest(a, b, l.a, l.b, _n);
        const pen = l.r + r - _n.d;
        // What is close to the fist cannot be turned aside.
        if (pen <= deep || _n.p.distanceTo(grip) < 0.26 * k) continue;
        deep = pen; push ??= { at: new THREE.Vector3(), to: new THREE.Vector3(), l: null };
        push.at.copy(_n.p); push.l = l;
        push.to.subVectors(_n.p, _n.q);
        if (push.to.lengthSq() < 1e-8) push.to.set(0, 1, 0);
        push.to.normalize();
      }
    }
    if (!push) return turned;
    turned = true;
    if (stab) {
      // Back along its own length, through the fist.
      _u.subVectors(tip, grip).normalize();
      prop.parent.worldToLocal(_w.copy(prop.getWorldPosition(_w)).addScaledVector(_u, -Math.min(deep + push.l.r * 0.6, 0.35 * k)));
      prop.position.copy(_w);
    } else {
      _u.subVectors(push.at, grip); _w.copy(_u).addScaledVector(push.to, deep * 1.05);
      _q.setFromUnitVectors(_u.normalize(), _w.normalize());
      prop.getWorldQuaternion(_p).premultiply(_q);
      prop.quaternion.copy(prop.parent.getWorldQuaternion(_q).invert().multiply(_p));
    }
    prop.updateWorldMatrix(false, false);
  }
  return turned;
}

/** The deepest a thing between a and b, r thick, goes into a figure: the limb and the place, or null. */
export function meets(char, a, b, r, slack = 0) {
  let best = null, deep = 0;
  for (const l of limbs(char)) {
    nearest(a, b, l.a, l.b, _n);
    const pen = l.r + r + slack - _n.d;
    if (pen <= deep) continue;
    deep = pen; best ??= { p: new THREE.Vector3() };
    best.part = l.part; best.side = l.side; best.deep = pen;
    // On the skin, on the side the blow comes from.
    best.p.subVectors(_n.p, _n.q).normalize().multiplyScalar(l.r).add(_n.q);
  }
  return best;
}
