// The moments that are filmed. While one runs the player's hands are off the
// controls and the world goes on; the lens is told, shot by shot, where to
// stand and what to follow. Space, F or Enter passes over it: whatever it
// would have done is still done. The list of them is in docs/film-scenes.md.

import { overLand } from './film.js';
import { threeSides } from './finisher.js';
import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (k) => smoothstep(0, 1, k);
const mix = (a, b, k) => a + (b - a) * k;

export class Scenes {
  constructor(g) { this.g = g; this.now = null; }

  get on() { return !!this.now; }

  /**
   * shots: [{ t, cam(k, s): { pos, look, fov }, start(g), each(g, k, dt), end(g), until(), say: [who, text] }]
   * k goes 0..1 through the shot. free: he is not held where he stands.
   */
  play(shots, done = null, { free = false, who = [], firm = false } = {}) {
    if (this.now) this.skip();
    this.now = { shots, i: -1, t: 0, all: 0, done, free, who, firm, lens: { pos: V(0, 0, 0), look: V(0, 0, 0), rate: 9999, fov: 45, cut: true } };
    this.g.hud.skipping?.(true);
    this.next();
  }

  next() {
    const N = this.now, last = N.shots[N.i];
    last?.end?.(this.g);
    if (this.now !== N) return;
    N.i++; N.t = 0;
    const S = N.shots[N.i];
    if (!S) { this.close(); return; }
    S.start?.(this.g);
    if (S.say && !N.skipped) this.g.say(S.say[1], S.say[0]);
    N.lens.cut = S.cut !== false;
    this.g.cam.cinematic = N.lens;
    this.aim(S, 0);
  }

  aim(S, k) {
    const g = this.g, c = this.now.lens, v = S.cam(k, S);
    c.pos.copy(v.pos); c.look.copy(v.look); c.fov = v.fov ?? 45; c.blur = v.blur ?? 0;
    // Never under the ground, nor through a wall.
    const y = g.m.groundAt(c.pos.x, c.pos.z, c.pos.y + 0.6) + 0.3;
    if (c.pos.y < y) c.pos.y = y;
    const wy = g.m.waterAt(c.pos.x, c.pos.z);
    if (!v.under && c.pos.y < wy + 0.5) c.pos.y = wy + 0.5;
    if (!v.under && v.solid !== false && c.look.y > c.pos.y - 60) { const up = overLand(v.see ?? c.look, c.pos, v.see ? 0.05 : 0.22); if (up > 0 && up < 5 * Math.max(1, g.m.size)) c.pos.y += up; }
    this.unveil(v);
    if (v.solid !== false) g.world.collider.resolveSphere(c.pos, 0.3, (this.hits ??= []));
  }

  /** Nobody who has no part in it stands before the lens; whom it looks at has. */
  unveil() {
    const g = this.g, c = this.now.lens, d = V(0, 0, 0).subVectors(c.look, c.pos), L = d.length() || 1; d.divideScalar(L);
    for (const n of g.cast.list) {
      const p = n.pos.clone().sub(c.pos), k = p.dot(d), off = Math.hypot(p.x - d.x * k, p.z - d.z * k);
      const seen = Math.hypot(n.pos.x - c.look.x, n.pos.z - c.look.z) < 0.7 * n.scale;
      n.veiled = !seen && !this.now.who.includes(n) && k > -0.5 && k < L * 0.96 && off < 0.6 * n.scale + 0.12 * k && Math.abs(p.y + 0.9 * n.scale - d.y * k) < 1.6 * n.scale;
    }
  }
  bare() { for (const n of this.g.cast.list) n.veiled = false; }

  update(dt) {
    const N = this.now, g = this.g, m = g.m;
    if (!N) return;
    N.all += dt; N.t += dt;
    if (!N.free) m.locked = true;
    g.combat.dodge = Math.max(g.combat.dodge, 0.3);
    // One that a blow has led into is not passed over by the next press of the same key.
    N.real = (N.real ?? 0) + (g.real ?? dt);
    if (N.firm ? N.real > 1.4 && (g.pressed.jump || g.pressed.next) : N.all > 0.6 && (g.pressed.jump || g.pressed.act || g.pressed.next)) { g.pressed.jump = g.pressed.act = g.pressed.next = false; this.skip(); return; }
    const S = N.shots[N.i], k = clamp(N.t / S.t, 0, 1);
    S.each?.(g, k, dt);
    if (this.now !== N) return;
    this.aim(S, k);
    if (S.until ? S.until() || N.t > S.t : N.t >= S.t) this.next();
  }

  /** Straight to the end of it, all it does being done. */
  skip() {
    const N = this.now;
    if (!N) return;
    N.skipped = true;
    this.g.hud.clearSay();
    this.g.might.time = null;
    while (this.now === N) { const S = N.shots[N.i]; S.each?.(this.g, 1, 0.016); this.next(); }
  }

  close() {
    const N = this.now, g = this.g;
    this.now = null;
    this.bare();
    if (g.cam.cinematic === N.lens) g.cam.cinematic = null;
    g.cam.cut = true;
    if (!N.free) g.m.locked = false;
    g.hud.skipping?.(false);
    N.done?.();
  }

  /** Dropped, with nothing more done: another chapter begins. */
  stop() { const N = this.now; if (!N) return; this.now = null; this.bare(); if (this.g.cam.cinematic === N.lens) this.g.cam.cinematic = null; if (!N.free) this.g.m.locked = false; this.g.hud.skipping?.(false); }
}

/** A place told from where Hanumān stands: ahead, to his left, up, in his own lengths. */
export const by = (g, ahead, left, up, size = g.m.size) => {
  const m = g.m, s = Math.sin(m.heading), c = Math.cos(m.heading);
  return V(m.pos.x + (s * ahead + c * left) * size, m.pos.y + up * size, m.pos.z + (c * ahead - s * left) * size);
};
const headAt = (n) => n.char.bones.Head.getWorldPosition(V(0, 0, 0));
const dust = (g, p, n, r, v, size = 1) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; g.fx.spawn('dust', p.x + Math.cos(a) * r * Math.random(), p.y + 0.2, p.z + Math.sin(a) * r * Math.random(), Math.cos(a) * v, 0.5 + Math.random() * v * 0.4, Math.sin(a) * v, 0.9 + Math.random() * 0.8, size * (0.6 + Math.random() * 0.7), 2); } };

// ------------------------------------------------------ onto his shoulders
/** On which side of him the ground does not stand between: 1 or -1. */
const fairSide = (g, s) => { const over = (w) => Math.max(0, overLand(by(g, 0.5, 0, 0.12, s), by(g, 2.4, -1.3 * w, 0.6, s))); return over(1) > over(-1) + 0.3 ? -1 : 1; };

/** He grows, kneels, and lifts the two princes up on his palms. */
export function mount(g, rama, lak, done, size = 2.6) {
  const m = g.m, D = g.deeds, P = [[rama, 1], [lak, -1]].filter(([n]) => n);
  const mid = P.length ? P.reduce((a, [n]) => a.add(n.pos), V(0, 0, 0)).divideScalar(P.length) : by(g, 3, 0, 0, 1);
  m.vel.set(0, 0, 0);
  m.heading = Math.atan2(mid.x - m.pos.x, mid.z - m.pos.z);
  // Room for him to grow in, and they a little way before him.
  const s = size, W = fairSide(g, s), at0 = () => by(g, 0.5, 0, 0.12, s), spot = ([n, side]) => { const p = by(g, 1.5, -side * 0.62, 0, s); p.y = m.groundAt(p.x, p.z, m.pos.y + 1.5); return p; };
  const from = m.size;
  g.sizes = [size];
  return g.film.play([
    { // Up, and up, above the two of them.
      t: 2.9,
      start: () => { for (const [n, side] of P) { const p = by(g, 1.62, -side * 0.55, 0, s); p.y = m.groundAt(p.x, p.z, m.pos.y + 1.5); n.place(p, m.heading + Math.PI); n.behave = 'idle'; n.watch = null; } g.audio.play('conch', 0.6, 0.9); D.puff(); },
      each: (_, k, dt) => { m.sizeTarget = mix(from, size, ease(clamp((k - 0.1) / 0.6, 0, 1))); m.size = m.sizeTarget; if (k > 0.1 && k < 0.7) { g.cam.shake = 0.3; if (Math.random() < dt * 30) dust(g, m.pos, 2, 1.6 * m.size, 1.6, 1.2); } },
      cam: (k) => ({ pos: by(g, 2.35, W * (-0.95), mix(0.5, 0.42, k), s), see: at0(), look: by(g, 0, 0, mix(0.9 * from / s, 1.35, ease(clamp((k - 0.1) / 0.6, 0, 1))), s), fov: 50 }),
    },
    { // Down on one knee, his palms on the ground before them.
      t: 2.4,
      start: () => { m.size = m.sizeTarget = size; for (const [n, side] of P) { D.mountUp(n, side, spot([n, side])); } g.audio.play('thud', 0.5, 0.6); },
      each: (_, k) => { D.kneel = ease(clamp(k / 0.6, 0, 1)); D.palms = ease(clamp((k - 0.3) / 0.5, 0, 1)); },
      cam: (k) => ({ pos: by(g, mix(2.6, 2.3, k), W * (1.7), 0.75, s), see: at0(), look: by(g, 0.45, 0, mix(1.05, 0.72, ease(k)), s), fov: 40 }),
    },
    { // They step up; he lifts them.
      t: 4.2,
      each: (_, k) => { D.kneel = D.palms = 1; D.climb(k * 1.12, k * 1.12 - 0.1); },
      cam: (k) => { const n = (P.find(([, q]) => q === W) ?? P[0])?.[0], h = n ? headAt(n) : by(g, 0, 0, 1, s); return { pos: by(g, mix(1.75, 1.35, ease(k)), W * (mix(-1.35, -0.95, ease(k))), mix(0.55, 1.2, ease(k)), s), see: at0(), look: h.lerp(by(g, 0.2, 0, 0.95, s), 0.35), fov: 42 }; },
    },
    { // Settled there. He looks up at them, and is happy.
      t: 2.1,
      start: () => { D.climb(1, 1); m.joy = 1; },
      each: (_, k) => { D.kneel = 1; D.palms = 1 - ease(clamp(k * 1.6, 0, 1)); },
      cam: (k) => ({ pos: by(g, mix(1.5, 1.32, k), W * (0.42), 0.98, s), see: at0(), look: by(g, 0, 0, 1.12, s), fov: 40, blur: 0.4 }),
    },
    { // And he stands.
      t: 2.6,
      start: () => { g.audio.play('conch', 0.9); },
      each: (_, k) => { D.palms = 0; D.kneel = 1 - ease(clamp(k / 0.65, 0, 1)); },
      cam: (k) => ({ pos: by(g, mix(1.9, 2.7, ease(k)), W * (mix(-1.2, -1.7, ease(k))), mix(0.12, 0.5, ease(k)), s), see: at0(), look: by(g, 0, 0, mix(1.0, 1.5, ease(k)), s), fov: 46 }),
      end: () => { D.kneel = D.palms = 0; m.joy = 0; D.settle(); },
    },
  ], done, { who: [rama, lak] });
}

/** Down again, the way they went up. at: where each is to stand. */
export function dismount(g, done, { size = 1, at = null } = {}) {
  const m = g.m, D = g.deeds, s = m.size;
  if (!D.riders.length) { m.sizeTarget = size; done?.(); return; }
  const W = fairSide(g, s), first = D.riders.find((r) => r.side === W) ?? D.riders[0], at0 = () => by(g, 0.5, 0, 0.12, s);
  g.film.play([
    {
      t: 1.8,
      start: () => { m.vel.set(0, 0, 0); g.audio.play('thud', 0.5, 0.6); for (const r of D.riders) { r.from = by(g, 1.5, -r.side * 0.62, 0, s); r.from.y = m.groundAt(r.from.x, r.from.z, m.pos.y + 1.5); } },
      each: (_, k) => { D.kneel = ease(clamp(k / 0.7, 0, 1)); D.palms = ease(clamp((k - 0.55) / 0.45, 0, 1)); },
      cam: (k) => ({ pos: by(g, 2.6, W * (mix(1.5, 1.1, k)), 0.7, s), see: at0(), look: by(g, 0.2, 0, mix(1.35, 0.95, ease(k)), s), fov: 42 }),
    },
    {
      t: 2.9,
      each: (_, k) => { D.kneel = D.palms = 1; D.climb(1 - k * 1.1, 1 - k * 1.1 + 0.1); },
      cam: (k) => ({ pos: by(g, 2.3, W * (-1.45), mix(1.0, 0.5, ease(k)), s), see: at0(), look: headAt(first.n).lerp(by(g, 0.3, 0, 0.9, s), 0.35), fov: 42 }),
      end: () => { D.climb(0, 0); D.set(at); },
    },
    {
      t: 1.7,
      start: () => { g.audio.play('bell', 0.4, 1.2); g.sizes = [size]; },
      each: (_, k, dt) => { D.palms = 0; D.kneel = 1 - ease(clamp(k / 0.5, 0, 1)); m.sizeTarget = mix(s, size, ease(k)); m.size = m.sizeTarget; if (Math.random() < dt * 20) dust(g, m.pos, 1, m.size, 1, 0.9); },
      cam: (k) => ({ pos: by(g, 3, 1.2, 0.8, s), see: at0(), look: by(g, 0, 0, mix(0.9, 1.2 * size / s, k), s), fov: 40 }),
      end: () => { D.kneel = 0; m.size = m.sizeTarget = size; },
    },
  ], done, { who: D.riders.map((r) => r.n) });
}

// ------------------------------------------------------------ the bow
/**
 * An arrow, from the eye of the archer to the mark. then(dir, at) as it strikes.
 * holy: the arrow burns on the string, and time itself waits for it.
 */
export function bowshot(g, archer, to, then, done, { holy = false, big = 1.5, say = null, tall = 1, chase = null, brisk = false, last = null } = {}) {
  const T = to.clone(), aim = () => Math.atan2(T.x - archer.pos.x, T.z - archer.pos.z);
  let a = null, hit = null;
  const dir = V(0, 0, 0), side = V(0, 0, 0), s = archer.scale;
  const set = () => { archer.yaw = aim(); archer.turnTo = undefined; dir.copy(T).sub(archer.pos).setY(0).normalize(); side.set(dir.z, 0, -dir.x); };
  const at = (f, r, u) => archer.pos.clone().addScaledVector(dir, f * s).addScaledVector(side, r * s).setY(archer.pos.y + u * s);
  set();
  const glow = (n) => { const p = at(0.55, 0, 1.45); for (let i = 0; i < n; i++) g.fx.spawn('ember', p.x + (Math.random() - 0.5) * 0.5, p.y + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.5, 0, 0.5, 0, 0.6, 0.03); };
  const loose = () => {
    if (a) return;
    const from = at(0.7, 0, 1.48), far = from.distanceTo(T);
    a = g.deeds.shoot(from, T, { speed: far / clamp(far / 26, 0.9, 1.7), big, glow: holy, chase, arc: 0, then: (d, p) => { hit = p.clone(); then(d, p); } });
    g.audio.play('whip', 0.8, 0.8);
  };
  const shots = [
    { // His eyes, as the string comes back to his ear.
      t: brisk ? 1.5 : holy ? 3.4 : 2.1, say,
      start: () => { set(); archer.drawn = brisk ? 1 : 0; },
      each: (_, k, dt) => { set(); archer.drawn = brisk || k > 0.12 ? 1 : 0; if (holy && Math.random() < dt * 50 * k) glow(2); },
      cam: (k) => { const h = headAt(archer); return { pos: at(mix(1.5, 1.2, k), mix(0.95, 0.75, k), 1.52), look: h.addScaledVector(dir, 0.16 * s), fov: mix(38, 31, ease(k)), blur: 0.7 }; },
    },
    { // Along the shaft.
      t: brisk ? 0.6 : holy ? 1.5 : 0.9,
      each: (_, k, dt) => { archer.drawn = 1; if (holy && Math.random() < dt * 90) glow(3); if (k > 0.8) loose(); },
      cam: (k) => ({ pos: at(mix(-1.0, -0.8, k), -0.42, 1.74), look: at(3, 0, 1.55).lerp(T, 0.25), fov: 38 }),
      end: loose,
    },
    { // With the arrow.
      t: 2.2, until: () => hit || !a || a.left < 0.16,
      each: (_, k) => { archer.drawn = k > 0.2 ? 0 : 1; if (a && !hit) { const p = a.o.position, w = a.v.clone().normalize(); for (let i = 0; i < 2; i++) g.fx.spawn(holy ? 'spark' : 'dust', p.x - w.x * (0.6 + Math.random()), p.y - w.y + (Math.random() - 0.5) * 0.08, p.z - w.z * (0.6 + Math.random()), 0, 0, 0, 0.35, holy ? 0.14 : 0.09, 0); } },
      cam: (k) => { const p = a?.o.position ?? T, w = a ? a.v.clone().normalize() : dir; return { pos: p.clone().addScaledVector(w, -1.25 - 0.7 * k).addScaledVector(side, 0.62 - 0.2 * k).add(V(0, 0.3, 0)), look: p.clone().addScaledVector(w, 1.6), fov: 56, solid: false }; },
    },
    { // Home.
      t: brisk ? 1.2 : holy ? 1.9 : 1.3,
      start: () => { g.might.hold(holy ? 1.5 : 0.9, 0.2); },
      each: (_, k) => { archer.drawn = 0; },
      cam: (k) => { const b = hit ?? T; return { pos: b.clone().addScaledVector(dir, 0.6 - k * 0.8).addScaledVector(side, 3.6 * tall).add(V(0, 0.2 * tall, 0)), look: b.clone().addScaledVector(dir, 0.3 + 0.6 * k).add(V(0, -0.5 * k, 0)), fov: 44 }; },
      end: () => { archer.drawn = 0; if (a && !hit) { a.left = 0; g.deeds.update(0.0001); } },
    },
  ];
  if (last) {
    // It ends the fight: the instant of it from three sides, his fall, and the bow let down.
    const f = V(0, 0, 0), chest = () => last.char.ragdoll?.pt.chest.p.clone() ?? hit?.clone() ?? T.clone();
    shots.splice(3, 1,
      threeSides(g, { at: chest, dir: dir.clone(), size: tall, title: 'The last arrow', hit: () => { archer.drawn = 0; if (a && !hit) { a.left = 0; g.deeds.update(0.0001); } } }),
      { t: 1.5, start: () => { g.might.hold(1.7, 0.32); f.copy(chest()); }, cam: (k) => { const c = chest(); return { pos: f.clone().addScaledVector(dir, (1.4 + 0.6 * k) * tall).addScaledVector(side, 4.4 * tall).setY(last.pos.y + 0.7 * tall), look: c, fov: 50 }; } },
      { t: 1.4, start: () => { g.might.time = null; }, cam: (k) => ({ pos: at(1.9, -1.0 + 0.3 * k, 1.35), look: headAt(archer).add(V(0, -0.12 * s, 0)), fov: 40 - 3 * k, blur: 0.6 }) });
  }
  g.film.play(shots, done, { firm: !!last, who: [archer, ...g.cast.list.filter((n) => n.pos.distanceTo(T) < 3 * n.scale)] });
}

// -------------------------------------------------- a crag, or a mountain
/** He gets his hands under it, and it comes up out of the ground. great: it is a mountain. */
export function heave(g, object, r, { great = false, swift = false } = {}, done = null) {
  const m = g.m, D = g.deeds, s = m.size, p0 = object.position.clone(), q0 = object.quaternion.clone();
  const w = great ? 12 : 5, t = swift ? 0.55 : 1;
  // How far off the lens must stand to be clear of the stone.
  const R = new THREE.Box3().setFromObject(object).getSize(V(0, 0, 0)).length() * 0.5 / s;
  if (!great) { m.heading = Math.atan2(p0.x - m.pos.x, p0.z - m.pos.z); }
  const rocks = (n, v) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = w * (0.3 + Math.random() * 0.5); g.fx.spawn('smoke', p0.x + Math.cos(a) * q, m.pos.y + 0.3, p0.z + Math.sin(a) * q, Math.cos(a) * v, 1 + Math.random() * v * 0.5, Math.sin(a) * v, 2, great ? 1.8 : 1, 2); } };
  const shots = [
    { // His back to it, and his hands.
      t: (great ? 2.2 : 1.6) * t,
      start: () => { g.audio.play('grunt', 0.8, 0.75); },
      each: (_, k, dt) => { D.kneel = ease(clamp(k * 1.6, 0, 1)); D.palms = 0; D.strain = k; if (k > 0.4) { g.cam.shake = great ? 0.5 : 0.25; if (Math.random() < dt * 24) rocks(2, 1.5); object.position.copy(p0).y += Math.random() * 0.05 * (great ? 3 : 1); } },
      cam: (k) => great ? { pos: by(g, 1.7, mix(1.3, 1.05, k), 0.7, s), look: by(g, 0, 0, 0.95, s), fov: 40, blur: 0.5 } : { pos: by(g, -1.0, mix(3.3, 3.0, k), 0.55, s), look: by(g, 0.5, 0, 0.7, s), fov: 46 },
    },
    { // Up.
      t: (great ? 4.2 : 1.9) * t,
      start: () => { g.audio.play('thud', 1, great ? 0.4 : 0.6); g.audio.play('roar', great ? 1 : 0.5, 0.75); g.cam.shake = great ? 1.4 : 0.6; rocks(great ? 90 : 26, great ? 6 : 3); object.position.copy(p0); object.visible = true; D.lift(object, r, 0, p0); },
      each: (_, k, dt) => { D.strain = 1 - k; const e = ease(k); D.kneel = 1 - ease(clamp(k * 1.3 - 0.15, 0, 1)); D.load.k = e; if (k < 0.85 && Math.random() < dt * (great ? 40 : 16)) { const o = object.position; g.fx.spawn('dust', o.x + (Math.random() - 0.5) * w, o.y - r * s * 0.7, o.z + (Math.random() - 0.5) * w, 0, -4 - Math.random() * 5, 0, 1.3, great ? 1.4 : 0.6, 1.4); } },
      cam: (k) => great ? { pos: by(g, mix(9, 15, ease(k)), mix(5, 10, ease(k)), mix(0.4, 2.6, ease(k)), s), look: by(g, 0, 0, mix(1, 3.2, ease(k)), s), fov: 50 } : { pos: by(g, mix(-1.0, 1.6, ease(k)), Math.max(3.2, R + 1.4), 0.3, s), look: by(g, 0.2, 0, mix(0.9, 1.9, ease(k)), s), fov: 54 },
    },
  ];
  if (great) shots.push({ // Under it, like a pillar.
    t: 2, start: () => g.audio.play('conch', 0.9, 0.8),
    cam: (k) => ({ pos: by(g, mix(2.4, 3.0, k), -1.2, 0.25, s), look: by(g, 0, 0, 1.7, s), fov: 52 }),
  });
  shots[shots.length - 1].end = () => { D.kneel = 0; D.strain = 0; if (D.load) D.load.k = 1; };
  g.film.play(shots, done);
}

// ------------------------------------------------------ Laṅkā at the gate
/** She drops out of the dark in front of him. */
export function lankaComes(g, n, done) {
  const p = n.pos.clone(), y0 = n.yaw, s = n.scale, F = V(Math.sin(y0), 0, Math.cos(y0)), L = V(F.z, 0, -F.x);
  const at = (f, l, u) => p.clone().addScaledVector(F, f * s).addScaledVector(L, l * s).add(V(0, u * s, 0));
  g.film.play([
    { // The gate, and he before it, small.
      t: 2.4, start: () => { n.hung = 14; n.clip = n.restClip = 'idle'; g.audio.play('roar', 0.9, 0.75); g.m.heading = Math.atan2(p.x - g.m.pos.x, p.z - g.m.pos.z); },
      each: () => { n.hung = 14; },
      cam: (k) => ({ pos: by(g, mix(-3.4, -2.7, k), 1.1, 0.9), look: at(0, 0, mix(2.6, 3.4, ease(k))), fov: 46 }),
    },
    { // Down she comes.
      t: 1.5,
      each: (_, k) => { const u = clamp(k / 0.32, 0, 1); n.hung = 14 * (1 - u * u); if (k >= 0.32 && !n.fellIn) { n.fellIn = true; g.cam.shake = 1.2; g.audio.play('thud', 1, 0.5); dust(g, p, 46, 1.6, 6, 1.6); g.loose?.shock(p, 0.6, 9); } },
      cam: () => ({ pos: at(3.3, 1.5, 0.35), look: at(0, 0, 0.95), fov: 50 }),
      end: () => { n.hung = 0; n.fellIn = false; },
    },
    { // From her feet to her eyes.
      t: 2.8,
      each: () => { n.char.act.flash = 'angry'; },
      cam: (k) => ({ pos: at(mix(1.7, 1.15, ease(k)), 0.45, mix(0.35, 1.5, ease(k))), look: at(0, 0, 0.5).lerp(headAt(n).add(V(0, 0.02, 0)), ease(clamp(k * 1.25, 0, 1))), fov: 40, blur: 0.5 }),
      end: () => { const q = at(2.3, 0.1, 0); q.y = g.m.groundAt(q.x, q.z, p.y + 1); g.m.place(q, y0 + Math.PI); n.clip = n.restClip = 'fight'; },
    },
  ], done, { who: [n] });
}

/** His blow has landed: she goes down like a tower. Then she gets to her knees. */
export function lankaFalls(g, n, done) {
  const p = n.pos.clone(), s = n.scale;
  g.film.play([
    {
      t: 1.5, start: () => { g.might.hold(1.3, 0.24); },
      cam: (k) => { const b = n.char.ragdoll?.pt.chest.p ?? p.clone().setY(p.y + s); const d = V(b.x - g.m.pos.x, 0, b.z - g.m.pos.z).normalize(); return { pos: b.clone().addScaledVector(d, 0.5).add(V(d.z * 4.6, 0.5 - 0.3 * k, -d.x * 4.6)), look: b, fov: 46 }; },
    },
    { // Dust; the bells on the wall still ringing.
      t: 2.2, start: () => { g.audio.play('thud', 1, 0.5); g.cam.shake = 1; dust(g, n.pos, 40, 2, 4, 1.6); g.audio.play('bellLow', 0.6); },
      cam: (k) => { const b = n.char.ragdoll?.pt.hips.p ?? n.pos; return { pos: b.clone().add(V(mix(4.5, 3.4, k), mix(6, 4.4, k), mix(4.5, 3.6, k))), look: b.clone(), fov: 46 }; },
    },
    { // On her knees, and the pride gone out of her.
      t: 2.6,
      start: () => {
        if (n.char.ragdoll) { n.yaw = n.char.ragdoll.yaw(); n.char.rise(1.6); }
        n.behave = 'idle'; n.peace = true; n.hp = 1; n.goal = null; n.down = 0; n.clip = n.restClip = 'idle'; n.knees = 1;
        n.yaw = Math.atan2(g.m.pos.x - n.pos.x, g.m.pos.z - n.pos.z);
        const f = V(Math.sin(n.yaw), 0, Math.cos(n.yaw)), q = n.pos.clone().addScaledVector(f, 1.9 * s); q.y = g.m.groundAt(q.x, q.z, n.pos.y + 1);
        g.m.place(q, n.yaw + Math.PI);
      },
      each: () => { n.char.act.flash = 'pain'; },
      cam: (k) => { const f = V(Math.sin(n.yaw), 0, Math.cos(n.yaw)); return { pos: g.m.pos.clone().addScaledVector(f, 0.7).add(V(f.z * 0.9, 1.9 + 0.1 * k, -f.x * 0.9)), look: n.pos.clone().add(V(0, 0.85 * s, 0)), fov: 40 }; },
    },
  ], done, { who: [n] });
}

// -------------------------------------------------------- coming to land
/** After the ocean: the shore, the dust, and the city on its hill. */
export function ashore(g, city, done) {
  const m = g.m, d = V(city.x - m.pos.x, 0, city.z - m.pos.z).normalize();
  g.film.play([
    {
      t: 1.8, start: () => { m.heading = Math.atan2(d.x, d.z); dust(g, m.pos, 40, 1, 5, 1.2); },
      cam: (k) => ({ pos: by(g, 2.6, 1.6, 0.3), look: by(g, 0, 0, mix(0.7, 1.35, ease(k))), fov: 44 }),
    },
    {
      t: 4.4, start: () => g.audio.play('bellLow', 0.5),
      cam: (k) => ({ pos: by(g, mix(-1.5, -4.2, ease(k)), mix(0.5, 1.4, ease(k)), mix(1.75, 3.4, ease(k))), look: m.pos.clone().addScaledVector(d, 60).add(V(0, mix(4, 16, ease(k)), 0)), fov: 48 }),
    },
  ], done);
}

// ------------------------------------------------ the mother of the nāgas
const SEA = (g, x, z, r, n, v, size) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = r * (0.75 + Math.random() * 0.5); g.fx.spawn('splash', x + Math.cos(a) * q, 0.5, z + Math.sin(a) * q, Math.cos(a) * v * 0.35, v * (0.5 + Math.random()), Math.sin(a) * v * 0.35, 1.6 + Math.random(), size * (0.6 + Math.random() * 0.8), 0.6); } };
/** He hangs in the air before her, and looks. */
const hang = (g, p, to) => { const m = g.m; if (m.mode !== 'fly') { m.place(p, 0); m.startFlight(V(0, 0, 1)); } m.pos.copy(p).y += Math.sin(g.film.now.all * 1.4) * 0.12; m.vel.set(0, 0, 0); m.heading = Math.atan2(to.x - p.x, to.z - p.z); };

/** The sea opens, and she stands up out of it. */
export function surasaRises(g, done, { back = false } = {}) {
  g.surasa.come(g, back ? 0 : Math.PI);
  const S = g.surasa, c = S.centre, f = back ? 1 : -1, at = V(c.x, 74, c.z + f * 175), face = V(c.x, 60, c.z);
  const drip = (dt, k) => { if (Math.random() < dt * 60) SEA(g, c.x, c.z, 34, 3, 16 * k + 5, 5); };
  const shots = [
    {
      t: 3.4,
      start: () => { g.audio.play('thud', 1, 0.3); g.audio.play('roar', 0.6, 0.5); },
      each: (_, k, dt) => { hang(g, at, face); g.cam.shake = 0.25 + 0.4 * k; SEA(g, c.x, c.z, 30, dt > 0.02 ? 8 : 4, 8 + 26 * k, 6); S.up = 0.36 * ease(clamp(k * 1.5 - 0.5, 0, 1)); },
      cam: (k) => ({ pos: at.clone().add(V(-3.4 * f, 0.9 + k * 0.5, 6.2 * f)), look: V(c.x, mix(18, 30, k), c.z).lerp(at, 0.08), fov: 46 }),
    },
    { // From the water: crown, eyes, shoulders, coils.
      t: 4.2,
      start: () => { g.audio.play('splash', 1, 0.4); g.audio.play('conch', 0.7, 0.55); },
      each: (_, k, dt) => { hang(g, at, face); S.up = mix(0.36, 1, ease(k)); drip(dt, 1 - k * 0.6); g.cam.shake = 0.35 * (1 - k); },
      cam: (k) => ({ pos: V(c.x - 38 * f, mix(9, 16, k), c.z + f * mix(120, 104, k)), look: V(c.x, mix(26, 56, ease(k)), c.z), fov: 52 }),
    },
    { // He has to look up.
      t: 1.8, start: () => { S.up = 1; },
      each: (_, k, dt) => { hang(g, at, face); drip(dt, 0.3); },
      cam: (k) => { const h = headAt({ char: g.hero.char }); return { pos: h.clone().add(V(-0.75 * f, -0.12, -1.75 * f + 0.25 * k * f)), look: h.add(V(0, 0.02, 0)), fov: 36, blur: 0.8 }; },
      end: () => { S.up = 1; },
    },
  ];
  if (back) shots.splice(0, 1);
  g.film.play(shots, done, { who: [S.she] });
}

/** What he asked for: she opens her mouth. */
export function surasaOpens(g, done) {
  const S = g.surasa, c = S.centre, at = V(c.x, 74, c.z - 260), face = V(c.x, 60, c.z);
  const jaws = (k) => { const n = S.she; if (n) { n.char.act.flash = 'roar'; } };
  g.film.play([
    {
      t: 1.7, start: () => { g.audio.play('roar', 1, 0.6); },
      each: (_, k) => { hang(g, at, face); jaws(k); g.cam.shake = 0.5 * k; },
      cam: (k) => { const h = S.she ? headAt(S.she) : face; return { pos: h.clone().add(V(mix(-34, -14, ease(k)), mix(-10, -3, k), mix(-104, -62, ease(k)))), look: h.clone().add(V(0, 2, 0)), fov: 38 }; },
    },
    { // Down she goes in her own foam, and the jaws come up.
      t: 3.6,
      start: () => { g.audio.play('splash', 1, 0.35); g.audio.play('thud', 1, 0.35); },
      each: (_, k, dt) => {
        hang(g, at, face);
        S.up = 1 - ease(clamp(k / 0.42, 0, 1));
        if (k > 0.26 && !S.active) { S.start(); g.cam.shake = 1.2; }
        SEA(g, c.x, c.z, 40, 7, 34 * (1 - k * 0.6), 8);
      },
      cam: (k) => ({ pos: at.clone().add(V(5.5, 1.6 + k, -9 - 3 * k)), look: V(c.x, mix(52, 60, k), c.z), fov: 50 }),
      end: () => { S.go(g); if (!S.active) S.start(); },
    },
  ], done, { who: [S.she] });
}

/** Maināka: gold breaking out of the sea. */
export function mainakaRises(g, done) {
  const M = g.mainaka, m = g.m, c = V(M.peak.x, 0, M.peak.z), d = V(c.x - m.pos.x, 0, c.z - m.pos.z).normalize(), side = V(d.z, 0, -d.x);
  const at = c.clone().addScaledVector(d, -560).setY(Math.max(110, Math.min(170, m.pos.y)));
  g.film.play([
    {
      t: 4, start: () => { g.audio.play('thud', 1, 0.3); g.audio.play('splash', 1, 0.35); },
      each: (_, k) => { hang(g, at, c); M.rise = Math.max(M.rise, 0.78 * k); g.cam.shake = 0.5; },
      cam: (k) => ({ pos: c.clone().addScaledVector(d, mix(-430, -390, k)).addScaledVector(side, 150).setY(mix(7, 14, k)), look: c.clone().setY(mix(25, 95, ease(k))), fov: 50, solid: false }),
    },
    {
      t: 2.6, start: () => g.audio.play('bell', 0.6, 0.6),
      each: (_, k) => { hang(g, at, c); M.rise = Math.max(M.rise, mix(0.78, 1, k)); },
      cam: (k) => ({ pos: at.clone().addScaledVector(d, mix(-4.4, -5.6, k)).addScaledVector(side, -2.0).add(V(0, 2.1, 0)), look: c.clone().setY(M.peak.y * 0.7), fov: 44, solid: false }),
      end: () => { M.rise = 1; },
    },
  ], done);
}

/** Siṁhikā: the shadow stops, and so does he. */
export function shadowCaught(g, done) {
  const m = g.m, at = m.pos.clone(), w = g.simhika.group.position, d = V(w.x - at.x, 0, w.z - at.z).normalize(), side = V(d.z, 0, -d.x);
  const to = w.clone();
  g.film.play([
    { // It has him.
      t: 1.5, start: () => { g.audio.play('roar', 0.6, 0.45); },
      each: (_, k) => { hang(g, at, to); m.pos.y -= 1.5 * k; m.fright = 1; g.cam.shake = 0.6; },
      cam: (k) => { const h = headAt({ char: g.hero.char }); return { pos: h.clone().addScaledVector(d, 1.9 - 0.4 * k).addScaledVector(side, 0.5).add(V(0, 0.35, 0)), look: h, fov: 40, blur: 0.8 }; },
    },
    { // And what has him.
      t: 3,
      start: () => { g.audio.play('roar', 1, 0.5); },
      each: (_, k) => { hang(g, at, to); m.pos.y -= 1.5 + 5 * k; g.cam.shake = 0.35; g.simhika.group.scale.setScalar(Math.max(g.simhika.group.scale.x, ease(k))); },
      cam: (k) => ({ pos: m.pos.clone().addScaledVector(d, -5.5).addScaledVector(side, 1.6).add(V(0, mix(4.5, 7, k), 0)), look: m.pos.clone().lerp(w, 0.6), fov: 58, solid: false }),
      end: () => { m.fright = 0; },
    },
  ], done);
}

/** He goes round a turn of the path as one man, and comes out as another. */
export function disguise(g, kind, done) {
  const m = g.m;
  m.vel.set(0, 0, 0);
  g.film.play([
    { t: 1.5, cam: (k) => ({ pos: by(g, 2.1, mix(1.5, 1.1, k), 1.25), look: by(g, 0, 0, 1.35), fov: 40, blur: 0.7 }) },
    {
      t: 2.4, start: () => { g.deeds.mask(kind); },
      cam: (k) => { const a = mix(0.45, -0.5, ease(k)); return { pos: by(g, 2.3 * Math.cos(a), 2.3 * Math.sin(a), mix(0.4, 1.35, ease(k))), look: by(g, 0, 0, mix(0.7, 1.3, ease(k))), fov: 42, blur: 0.7 }; },
    },
  ], done);
}

/** They have wrapped it in rags and oil, and put a torch to it. */
export function tailLit(g, done) {
  const m = g.m, tip = () => g.hero.tail.tip.clone();
  m.vel.set(0, 0, 0);
  const side = V(Math.cos(m.heading), 0, -Math.sin(m.heading));
  g.film.play([
    { t: 1.1, cam: () => ({ pos: tip().addScaledVector(side, 1.3).add(V(0, 0.25, 0)), look: tip(), fov: 40, blur: 0.8 }) },
    {
      t: 1.9, cut: false, start: () => { g.tailFire = true; g.audio.play('ignite', 1, 0.8); },
      cam: (k) => ({ pos: tip().addScaledVector(side, 1.3 + 0.9 * k).add(V(0, 0.25, 0)), look: tip(), fov: 42, blur: 0.8 }),
    },
    { // Cold as snow. He begins to smile.
      t: 2.4, start: () => { m.joy = 1; },
      cam: (k) => ({ pos: by(g, mix(1.35, 1.05, k), 0.55, 1.42), look: by(g, 0, 0, 1.58), fov: 36, blur: 0.9 }),
      end: () => { m.joy = 0; g.tailFire = true; },
    },
  ], done);
}

/** Rāma's ring, on his open palm. */
export function giveRing(g) {
  const o = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: '#f0b44a', metalness: 1, roughness: 0.22, emissive: '#4a2a06' });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.0115, 0.0024, 10, 36), gold), stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.0058, 1), new THREE.MeshStandardMaterial({ color: '#c01028', roughness: 0.08, emissive: '#500008' }));
  stone.position.y = 0.0145; o.add(band, stone);
  g.ring?.removeFromParent();
  const c = g.hero.char, B = c.bones;
  g.ring = c.attach('RightHand', o, [0, 0, 0], [0, 0, 0], 1.25 * g.m.size);
  // Where the palm is, and which way it looks, by the roots of the fingers and the thumb.
  const at = (k) => B.RightHand.worldToLocal(B[k].getWorldPosition(V(0, 0, 0)));
  const i = at('RightHandIndex1'), p = at('RightHandPinky1'), m = at('RightHandMiddle1'), t = at('RightHandThumb3');
  const n = i.clone().cross(p).normalize(); if (n.dot(t) < 0) n.negate();
  const ws = B.RightHand.getWorldScale(V(0, 0, 0)).x || 1;
  o.position.copy(m).multiplyScalar(0.74).addScaledVector(n, 0.031 * g.m.size / ws);
  o.quaternion.setFromUnitVectors(V(0, 0, 1), n).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.22));
}
export const ringLens = (g) => {
  const m = g.m, r = g.ring.getWorldPosition(V(0, 0, 0)), h = headAt({ char: g.hero.char }), d = r.clone().sub(h).setY(0).normalize();
  return { pos: r.clone().addScaledVector(d, 0.13 * m.size).add(V(d.z * 0.10 * m.size, 0.31 * m.size, -d.x * 0.10 * m.size)), look: r, fov: 34, blur: 1 };
};
