// The camera as a film would use it: shots for talk, chosen by who speaks and
// how, and a slow opening view of each chapter's place.

import * as THREE from 'three';
import { angleDelta, clamp, smoothstep } from '../core/math.js';
import { U } from '../render/look.js';
import { heightAt } from '../world/terrain.js';

const _d = new THREE.Vector3();

/** How much of the way from `look` to `pos` is open. */
function open(g, look, pos) {
  _d.subVectors(pos, look);
  const L = _d.length();
  if (L < 0.3) return 1;
  _d.divideScalar(L);
  const h = g.world.collider.raycast(look.x + _d.x * 0.3, look.y + _d.y * 0.3, look.z + _d.z * 0.3, _d.x, _d.y, _d.z, L);
  return Math.min(h ? clamp((h.t + 0.1) / L, 0, 1) : 1, g.world.collider.leaves(look.x, look.y, look.z, pos.x, pos.y, pos.z));
}

/** Where someone's head is, and how large they are. */
export function headOf(char, pos, scale) {
  const b = char?.bones?.Head;
  if (b) { const v = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); if (Math.abs(v.x - pos.x) + Math.abs(v.z - pos.z) < 3 * scale) return v.setY(v.y + 0.07 * scale); }
  return pos.clone().setY(pos.y + 1.62 * scale);
}

/** By how much the lens must rise for the ground between to leave the view of `look` open. */
export function overLand(look, pos, clear = 0.22) {
  let up = 0;
  for (let i = 1; i < 9; i++) {
    const t = i / 10, x = pos.x + (look.x - pos.x) * t, z = pos.z + (look.z - pos.z) * t; // from the lens
    up = Math.max(up, (heightAt(x, z) + clear - (pos.y + (look.y - pos.y) * t)) / (1 - t));
  }
  return up;
}

/** Those who stand about and are neither speaking nor spoken to. */
const bystanders = (g, A, B) => {
  const out = [];
  for (const n of g.cast.list) if (n.char !== A.char && n.char !== B.char && !n.veiled && n.root.visible !== false && n.behave !== 'down') out.push({ x: n.pos.x, z: n.pos.z, y: n.pos.y, r: 0.3 * n.scale, h: 1.85 * n.scale });
  if (g.hero.char && g.hero.char !== A.char && g.hero.char !== B.char) out.push({ x: g.m.pos.x, z: g.m.pos.z, y: g.m.pos.y, r: 0.3 * g.m.size, h: 1.85 * g.m.size });
  return out;
};
/** Does p stand between the lens and the face? */
const hides = (p, pos, at) => {
  const dx = at.x - pos.x, dz = at.z - pos.z, L = dx * dx + dz * dz || 1, t = ((p.x - pos.x) * dx + (p.z - pos.z) * dz) / L;
  if (t < 0 || t > 0.97) return false;
  const y = pos.y + (at.y - pos.y) * t;
  return Math.hypot(pos.x + dx * t - p.x, pos.z + dz * t - p.z) < p.r && y > p.y && y < p.y + p.h;
};
/** Does the lens look into a low sun with nothing before it? Then the face is a shadow in a blaze. */
const facesSun = (g, { pos, look }) => {
  const s = U.uSunDir.value;
  if (s.y < -0.02 || s.y > 0.55 || U.uNight.value > 0.5) return false;
  if (_d.subVectors(look, pos).normalize().dot(s) < 0.90) return false;
  return !g.world.collider.raycast(pos.x, pos.y, pos.z, s.x, s.y, s.z, 160);
};
/** Is it so near the lens that it would fill the picture? */
const looms = (x, z, r, { pos, look, fov }, least, wideAs = 1.6) => {
  const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz), L = Math.hypot(look.x - pos.x, look.z - pos.z) || 1;
  if (d < r) return true;
  const c = (dx * (look.x - pos.x) + dz * (look.z - pos.z)) / (d * L), wide = Math.asin(Math.min(1, r / d));
  return wide > least && Math.acos(clamp(c, -1, 1)) - wide * 0.8 < Math.atan(Math.tan(fov * Math.PI / 360) * wideAs);
};

/**
 * A shot of a speaker. A, B: { head, size } of the speaker and the listener;
 * n: which line of the talk this is; how: what the speaker feels.
 * side: which side of the line between them the camera keeps to.
 */
export function shoot(g, A, B, { n, how = '', long = false, side = 1, alone = false }) {
  const f = new THREE.Vector3(B.head.x - A.head.x, 0, B.head.z - A.head.z), dist = Math.max(0.6, f.length());
  f.normalize();
  const across = new THREE.Vector3(-f.z * side, 0, f.x * side), a = A.size, b = B.size;
  // One who sits, or stands turned away, is shown from where he faces.
  const turn = A.yaw === undefined ? 0 : angleDelta(Math.atan2(f.x, f.z), A.yaw), way = Math.atan2(f.x, f.z) + Math.sign(turn) * Math.max(0, Math.abs(turn) - 0.45);
  const front = new THREE.Vector3(Math.sin(way), 0, Math.cos(way)), aside = new THREE.Vector3(-front.z * side, 0, front.x * side);
  // Room enough for both in a narrow window too.
  const room = Math.max(dist * 0.95 + 2.0 * Math.max(a, b), (dist / 2 + 0.55 * Math.max(a, b)) / (Math.tan(19 * Math.PI / 180) * 0.9 * (g.camera?.aspect ?? 1.6)));
  const alike = Math.max(a, b) / Math.min(a, b) < 3;
  const S = {
    // Both of them, from the side.
    two: () => ({ pos: A.head.clone().lerp(B.head, 0.5).addScaledVector(across, room).add(new THREE.Vector3(0, 0.05 * a, 0)), look: A.head.clone().lerp(B.head, 0.5).add(new THREE.Vector3(0, -0.28 * a, 0)), fov: 38, push: 0.10, blur: 0.5 }),
    // Over the listener's shoulder.
    over: () => ({ pos: B.head.clone().addScaledVector(f, 1.35 * b + dist * 0.1).addScaledVector(across, 0.72 * b).add(new THREE.Vector3(0, 0.16 * b, 0)), look: A.head.clone().add(new THREE.Vector3(0, -0.16 * a, 0)), fov: clamp(Math.atan(2.1 * a / (dist + 1.35 * b)) * 360 / Math.PI + 4, 13, 40), push: 0.06, blur: 0.85 }),
    // The face.
    close: () => ({ pos: A.head.clone().addScaledVector(front, 1.42 * a).addScaledVector(aside, 0.62 * a).add(new THREE.Vector3(0, -0.02 * a, 0)), look: A.head.clone().add(new THREE.Vector3(0, -0.07 * a, 0)), fov: 33, push: 0.045 * a, blur: 1 }),
    // From the chest up, a little below the eye: strength, or threat.
    low: () => ({ pos: A.head.clone().addScaledVector(front, 1.9 * a).addScaledVector(aside, 0.85 * a).add(new THREE.Vector3(0, -0.55 * a, 0)), look: A.head.clone().add(new THREE.Vector3(0, -0.10 * a, 0)), fov: 36, push: 0.09 * a, blur: 0.9 }),
    // From the waist up, square to him.
    mid: () => ({ pos: A.head.clone().addScaledVector(front, 2.3 * a).addScaledVector(aside, 1.5 * a).add(new THREE.Vector3(0, 0.02, 0)), look: A.head.clone().add(new THREE.Vector3(0, -0.28 * a, 0)), fov: 36, push: 0.05 * a, blur: 0.9 }),
  };
  const strong = /angry|resolve|stern|scorn/.test(how), tender = /sad|plead|fear|joy|wonder|heart/.test(how);
  let order = n === 0 || how === "teller" ? ['two', 'mid', 'over'] : strong ? ['low', 'close', 'mid', 'over'] : tender ? ['close', 'mid', 'over'] : long ? [n % 2 ? 'mid' : 'close', 'over'] : [['over', 'close', 'mid', 'over', 'two'][n % 5], 'mid', 'close'];
  // Giants and small folk: over the small one's shoulder at the great one; the small one close.
  if (!alike) order = a > b ? (n % 3 === 1 ? ['low', 'over'] : ['over', 'low']) : ['close', 'mid'];
  if (alone) order = [['mid', 'close', 'low', 'mid'][n % 4], 'mid', 'close'];
  // Far apart, they would be two specks at the edges of one picture.
  if (dist > 6.5 * Math.max(a, b) || room > 11 * Math.max(a, b)) order = order.filter((k) => k !== 'two');
  const others = bystanders(g, A, B), mace = g.hero.char?.mace && B.char === g.hero.char
    // Slung on his back it stands over his right shoulder.
    ? new THREE.Vector3(B.head.x + (f.z * 0.32 + f.x * 0.18) * b, B.head.y, B.head.z + (-f.x * 0.32 + f.z * 0.18) * b) : null;
  let best = null, bs = -9;
  // From his own side of the two first, and across the line only if nothing there is any good.
  search: for (const flip of [1, -1]) {
    if (flip < 0) { across.negate(); aside.negate(); }
    for (const k of new Set([...order, ...(alone ? [] : ['over']), 'mid', 'close'])) {
      const s = S[k](), rise = overLand(s.look, s.pos);
      s.pos.y += Math.min(rise, 1.2 * a);
      const low = g.m.groundAt(s.pos.x, s.pos.z, s.pos.y + 0.5) + 0.35;
      if (s.pos.y < low) s.pos.y = low;
      const o = open(g, s.look, s.pos);
      let v = o - (flip < 0 ? 0.12 : 0) - (rise > 1.2 * a ? 0.4 : 0);
      if (others.some((p) => hides(p, s.pos, A.head)) || (k === 'two' && others.some((p) => hides(p, s.pos, B.head)))) v -= 0.5;
      if (others.some((p) => looms(p.x, p.z, p.r, s, 0.12, g.camera?.aspect)) || (mace && mace.y > s.pos.y - 0.9 * b && looms(mace.x, mace.z, 0.17 * b, s, 0.07, g.camera?.aspect))) v -= 0.35;
      if (!alone && k !== 'two' && k !== 'over' && looms(B.head.x, B.head.z, 0.3 * b, s, 0.12, g.camera?.aspect)) v -= 0.25;
      if (facesSun(g, s)) v -= 0.3;
      if (v > bs + 0.04) { best = s; bs = v; best.kind = k; best.open = o; }
      if (v >= 1) break search;
    }
  }
  if (best.open < 1) best.pos.sub(best.look).multiplyScalar(Math.max(0.35, best.open * 0.94)).add(best.look);
  return { ...best, cut: true, rate: 9 };
}

/** The first sight of a chapter: high and wide, coming down to him. */
export class Opening {
  constructor(g) { this.g = g; this.t = -1; }

  begin() { this.stop(); this.t = -0.05; this.mine = null; this.pass = null; }

  /** The take-off: the lens waits out in the air and he comes flying past it. */
  launch() {
    const g = this.g, m = g.m, f = new THREE.Vector3(-Math.sin(g.cam.yaw), 0, -Math.cos(g.cam.yaw)), chest = new THREE.Vector3(m.pos.x, m.pos.y + 1.2 * m.size, m.pos.z);
    for (const [on, up, side] of [[95, 7, 5], [95, 7, -5], [95, 14, 6], [70, 20, 8]]) {
      const p = chest.clone().addScaledVector(f, on).add(new THREE.Vector3(-f.z * side, up, f.x * side));
      p.y = Math.max(p.y, m.groundAt(p.x, p.z, p.y + 40) + 4);
      if (open(g, chest, p) < 1) continue;
      this.t = 0; this.pass = { f, p };
      this.mine = g.cam.cinematic = { pos: p, look: chest, rate: 9999, fov: 15, cut: true, blur: 0.4 };
      return;
    }
  }

  stop() { if (this.t === -1) return; this.t = -1; if (this.mine && this.g.cam.cinematic === this.mine) { this.g.cam.cinematic = null; this.g.cam.cut = false; } this.mine = null; }

  get on() { return this.t !== -1 && !!this.mine; }

  update(dt, I) {
    const g = this.g, m = g.m;
    if (this.t === -1) return;
    if (this.pass) {
      // Followed until he is by, then back behind him.
      const c = this.mine, d = _d.subVectors(m.pos, this.pass.p), by = d.dot(this.pass.f) > 14;
      this.t += dt;
      if (this.t > 3.4 || by || m.mode !== 'fly' || g.dialogue.active || g.cam.cinematic !== c) { this.pass = null; const mine = g.cam.cinematic === c; this.t = -1; this.mine = null; if (mine) { g.cam.cinematic = null; g.cam.cut = true; } return; }
      c.look.lerp(_d.set(m.pos.x, m.pos.y + 0.6 * m.size, m.pos.z), 1 - Math.exp(-dt * 18));
      c.fov = 15 + 40 * smoothstep(80, 10, m.pos.distanceTo(this.pass.p));
      return;
    }
    const moved = Math.abs(I.move.x) + Math.abs(I.move.y) > 0.3 || I.pressed.jump || I.pressed.act || I.pressed.swing || I.pressed.next;
    if (g.dialogue.active || moved || m.mode === 'fly' || (g.cam.cinematic && g.cam.cinematic !== this.mine)) { this.stop(); return; }
    const LONG = 6.2;
    this.t += dt;
    if (this.t > LONG) { this.stop(); return; }
    const s = m.size, head = new THREE.Vector3(m.pos.x, m.pos.y + 1.5 * s, m.pos.z);
    if (!this.mine) {
      // The widest open view of him from behind and to one side.
      let best = null, bs = -1;
      for (const turn of [0.75, -0.75, 1.3, -1.3, 0.25, 2.2, -2.2]) for (const [far, up] of [[42, 20], [26, 13], [15, 8]]) {
        const y = g.cam.yaw + turn, p = new THREE.Vector3(head.x + Math.sin(y) * far, head.y + up, head.z + Math.cos(y) * far);
        const o = open(g, head, p), k = o < 1 ? o * 0.88 : 1, score = far * k * (1 - 0.1 * Math.abs(turn));
        if (score > bs && far * k > 7) { bs = score; best = { turn, far: far * k, up: up * k }; }
      }
      if (!best) { this.t = -1; return; }
      this.way = best;
      this.mine = g.cam.cinematic = { pos: new THREE.Vector3(), look: head.clone(), rate: 9999, fov: 44, cut: true, blur: 0 };
    }
    // Down along a curve to where the lens rides behind him.
    const k = smoothstep(0, 1, smoothstep(0, 1, this.t / LONG)), w = this.way;
    const arm = 6.2 * Math.max(0.55, s ** 0.85), y = g.cam.yaw + w.turn * (1 - k), r = w.far * (1 - k) ** 1.4 + arm * Math.min(1, k * 1.2);
    const c = this.mine, up = w.up * (1 - k) ** 1.2 + arm * Math.sin(g.cam.pitch) * k;
    c.pos.set(head.x + Math.sin(y) * r, head.y + up, head.z + Math.cos(y) * r);
    c.pos.y = Math.max(c.pos.y, m.groundAt(c.pos.x, c.pos.z, c.pos.y + 0.5) + 0.5);
    c.look.copy(head).addScaledVector(_d.set(-Math.sin(g.cam.yaw), 0.10, -Math.cos(g.cam.yaw)), 9 * (1 - k));
    c.fov = 44 + 8 * k;
  }
}
