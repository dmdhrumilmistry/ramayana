// Things several chapters do: walk beside someone, break a mark, throw a
// rock, duel with an archer, hold a strength steady.

import * as THREE from 'three';
import { clamp, damp, angleDelta, smoothstep } from '../core/math.js';
import { assets } from '../world/assets.js';
import { onGround } from './deeds.js';
import { trodden } from '../render/paint.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const N = (t) => ['', t];
export const say = (who) => (t, how) => [who, t, how];
/** A choice made by whoever is being played. */
export const pick = (who, ...choose) => ({ choose: choose.map((c) => ({ who, ...c })) });

/** The player is this person for a while. bow: with it in his hands. */
export function be(g, kind, name, { bow = true } = {}) {
  g.self = name;
  if (bow) g.bow.take(kind); else { g.bow.lay(); g.hero.wear(kind); g.m.mortal = true; g.m.canFly = false; g.sizes = [1]; g.m.size = g.m.sizeTarget = 1; }
  g.combat.max = 60; g.combat.health = 60;
}

/** Aboard: he stands (or, with no step, sits) just where the boat or the car has him. Placing or throwing him ends it. */
export function stow(n, p, yaw, step = 'idle', behave = 'ride') { if (!n) return; n.borne = true; n.behave = behave; n.step = step; n.goal = null; n.pos.copy(p); n.yaw = yaw; }

/** He keeps by the player's side: back paces behind, side to his left. */
export function along(g, n, back = 2.2, side = 1.4) {
  if (!n || n.behave === 'ride' || n.behave === 'flung' || n.behave === 'down') return;
  const m = g.m, s = Math.sin(m.heading), c = Math.cos(m.heading), d = Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z);
  if (g.dialogue.active || g.film.on) return;
  if (d > 60) { n.place(onGround(g, m.pos.x - s * 6, m.pos.z - c * 6), m.heading); return; }
  if (d > back + 1.6 || (n.behave === 'walkTo' && d > back)) n.walkTo(onGround(g, m.pos.x - s * back + c * side, m.pos.z - c * back - s * side), clamp(1.2 + (d - back) * 1.3, 1.6, 8.5));
}

/** Break up into bits of this colour. */
export function shatter(g, p, hue = '#b4694a', n = 16, size = 0.12) {
  const geo = assets.nature.get('rock1'), mat = new THREE.MeshStandardMaterial({ color: hue, roughness: 0.9 }), b = (geo.computeBoundingBox(), geo.boundingBox), k = size / (b.max.x - b.min.x);
  const I = new THREE.InstancedMesh(geo, mat, n), bits = [];
  I.castShadow = true; I.frustumCulled = false;
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 1.5 + Math.random() * 4; bits.push({ p: p.clone().add(V((Math.random() - 0.5) * 0.3, Math.random() * 0.4, (Math.random() - 0.5) * 0.3)), v: V(Math.cos(a) * v, 1.5 + Math.random() * 4, Math.sin(a) * v), r: new THREE.Euler(a, a * 2, 0), s: k * (0.5 + Math.random()) }); }
  g.deeds.group.add(I);
  let t = 0; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = V(1, 1, 1);
  g.deeds.tasks.push((dt) => {
    t += dt;
    bits.forEach((o, i) => {
      const y = g.m.groundAt(o.p.x, o.p.z, o.p.y + 0.4) + size * 0.3;
      o.v.y -= 20 * dt; o.p.addScaledVector(o.v, dt);
      if (o.p.y < y) { o.p.y = y; o.v.set(o.v.x * 0.5, Math.abs(o.v.y) > 1.5 ? -o.v.y * 0.3 : 0, o.v.z * 0.5); } else { o.r.x += o.v.x * dt * 2; o.r.z += o.v.z * dt * 2; }
      I.setMatrixAt(i, M.compose(o.p, q.setFromEuler(o.r), S.setScalar(o.s * clamp((5 - t) * 2, 0.001, 1))));
    });
    I.instanceMatrix.needsUpdate = true;
    if (t > 5) { g.deeds.group.remove(I); I.dispose(); mat.dispose(); return true; }
    return false;
  });
}

const HARD = { harm: 12, push: 8, stab: false }, SHAFT = { harm: 7, push: 2.5, stab: false };
const warn = (() => { let geo; return () => new THREE.Mesh((geo ??= new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); })();

/** A boulder this wide. */
export function stone(g, size) {
  const geo = assets.nature.get('rock' + Math.floor(Math.random() * 3)); geo.computeBoundingBox();
  const m = new THREE.Mesh(geo, g.mats.rock);
  m.scale.setScalar(size / (geo.boundingBox.max.x - geo.boundingBox.min.x)); m.castShadow = true;
  return m;
}
/** He takes a boulder up, and throws it at where to() then says; more: others that go with it. */
export function pitchStone(g, n, to, { size = 2, harm = 13, len = 1.15, more = null } = {}) {
  if (n.toss) return;
  const rock = stone(g, size); g.deeds.group.add(rock);
  n.throws((p) => { hurl(g, p, to(), { size, harm, rock }); more?.(p); g.audio.play('whip', 0.8, 0.5); }, len, rock);
}

/** A rock (or what you will) thrown from here to where he stands; a red ring shows where it comes down. */
export function hurl(g, from, to, { size = 1.8, harm = 14, high = 1, object = null, rock = null, then = null } = {}) {
  const o = object ?? rock ?? stone(g, size);
  const T = onGround(g, to.x, to.z), d = Math.hypot(T.x - from.x, T.z - from.z), time = clamp(d / 24, 0.95, 2.4) * high, G = 20;
  const p = from.clone(), v = V((T.x - from.x) / time, (T.y - from.y) / time + G * time / 2, (T.z - from.z) / time), ring = warn(), R = size * 0.6 + 1.3;
  ring.position.copy(T).y += 0.12; ring.scale.setScalar(R);
  g.deeds.group.add(o, ring);
  let t = 0;
  g.deeds.tasks.push((dt) => {
    t += dt; v.y -= G * dt; p.addScaledVector(v, dt);
    o.position.copy(p); o.rotation.x += dt * 5; o.rotation.z += dt * 3;
    ring.material.opacity = 0.35 + 0.4 * Math.abs(Math.sin(t * 9)); ring.scale.setScalar(R * (1.5 - 0.5 * Math.min(1, t / time)));
    if (t < time) return false;
    g.deeds.group.remove(o, ring); ring.material.dispose();
    const near = clamp(1.3 - T.distanceTo(g.m.pos) / 60, 0, 1);
    g.audio.play('thud', near, 0.6); g.cam.shake = Math.max(g.cam.shake, 0.9 * near);
    if (!object) shatter(g, T, '#7d7468', 14, size * 0.22);
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, q = 3 + Math.random() * 4; g.fx.spawn('smoke', T.x, T.y + 0.3, T.z, Math.cos(a) * q, 1 + Math.random() * 2, Math.sin(a) * q, 1.4, 0.7 * size * 0.6, 2); }
    const dx = g.m.pos.x - T.x, dz = g.m.pos.z - T.z, e = Math.hypot(dx, dz) || 0.1;
    if (e < R && Math.abs(g.m.pos.y - T.y) < 3) { g.combat.hurt(harm, V(dx / e, 0, dz / e), HARD, { mind: {} }); g.m.skid = 0.3; }
    then?.(T);
    return true;
  });
}

/** An enemy's arrow at the player; one who moves is missed. */
export function shaft(g, from, { harm = 7, speed = 46, spread = 0.4, glow = false, lead = 0.35, big = 1.2 } = {}) {
  const m = g.m, at = () => V(m.pos.x, m.pos.y + 1.2 * m.size, m.pos.z), t = from.distanceTo(m.pos) / speed * lead;
  const to = at().add(V(m.vel.x * t + (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread * 0.6, m.vel.z * t + (Math.random() - 0.5) * spread));
  g.deeds.shoot(from, to, { speed, glow, big, foe: true, stick: false, then: (d, p) => {
    if (p.distanceTo(at()) < 0.95 * m.size) g.combat.hurt(harm, d.clone().setY(0).normalize(), SHAFT, { mind: {} });
    else { const e = p.clone().addScaledVector(d, 3); if (Math.random() < 0.5) g.fx.burst('dust', onGround(g, e.x, e.z), 6, 2, 0.4, 0.2, 1); }
  } });
  if (Math.random() < 0.7) g.audio.play('whip', 0.35, 1.2);
}

/**
 * One archer against another. He keeps moving round a centre, draws for a
 * moment (that is the time to shoot, or to get ready to step aside), and
 * looses. vanish: now and then he cannot be seen, and is somewhere else.
 */
export class Duel {
  constructor(g, n, { center, r = 16, r0 = 0, rate = 2.4, volley = 1, harm = 7, speed = 4.5, vanish = 0, glow = false, height = 1.45, rocks = 0, fly = 0, spread = 0.5 } = {}) {
    Object.assign(this, { g, n, center, r, r0, rate, volley, harm, speed, vanish, glow, height, rocks, fly, spread });
    this.wait = 1.8; this.hidden = 0; this.gone = vanish ? vanish * 0.8 : Infinity; this.goal = null; this.draw = 0; this.burst = 0;
    n.behave = 'chase'; n.duel = this; n.full = n.hp;
    n.char.takeBow();
    n.pilot = (dt, ctx, steer) => this.think(dt, steer);
  }

  place() {
    // Anywhere round the centre, not too near the player.
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28, q = this.r0 + (this.r - this.r0) * Math.sqrt(Math.random()), p = onGround(this.g, this.center.x + Math.cos(a) * q, this.center.z + Math.sin(a) * q);
      if (Math.hypot(p.x - this.g.m.pos.x, p.z - this.g.m.pos.z) > 9 && Math.abs(p.y - this.center.y) < 5) return p;
    }
    return this.center.clone();
  }

  think(dt, steer) {
    const g = this.g, n = this.n, m = g.m, dx = m.pos.x - n.pos.x, dz = m.pos.z - n.pos.z, want = Math.atan2(dx, dz);
    n.hung = damp(n.hung ?? 0, this.fly, 1.5, dt);
    if (g.dialogue.active || g.film.on || g.combat.dead > 0) { n.drawn = 0; return 0; }
    this.gone -= dt;
    if (this.hidden > 0) {
      this.hidden -= dt; n.veiled = true;
      if (Math.random() < dt * 14) g.fx.spawn('dust', n.pos.x, n.pos.y + 0.2, n.pos.z, (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, 0.9, 0.5, 1);
      if (this.hidden <= 0) { n.veiled = false; this.gone = this.vanish; this.puff(); this.wait = 0.7; }
    } else if (this.gone <= 0 && this.draw <= 0) { this.hidden = 2.6; this.puff(); n.place(this.place(), want); g.audio.play('roar', 0.35, 1.5); }
    this.wait -= dt;
    if (this.draw > 0) {
      n.yaw += angleDelta(n.yaw, want) * Math.min(1, dt * 9); n.drawn = 1; this.draw -= dt;
      n.char.pull = clamp(1.1 - this.draw / 0.9, 0, 1); n.char.loosed = false;
      if (this.draw <= 0) {
        for (let i = 0; i < this.volley; i++) {
          const s = Math.sin(n.yaw), c = Math.cos(n.yaw), o = V(n.pos.x + (s * 0.8 + c * (i - (this.volley - 1) / 2) * 0.3) * n.scale, n.pos.y + n.hung + this.height * n.scale, n.pos.z + (c * 0.8 - s * (i - (this.volley - 1) / 2) * 0.3) * n.scale);
          shaft(g, o, { harm: this.harm, glow: this.glow, spread: this.spread + this.volley * 0.35, lead: 0.25 + 0.5 * Math.random() });
        }
        n.char.loosed = true; this.after = 0.35; this.wait = this.rate * (0.8 + Math.random() * 0.5);
        if (this.rocks && Math.random() < this.rocks) pitchStone(g, n, () => m.pos.clone(), { size: 1.8, harm: 14, len: 0.9 });
      }
      return 0;
    }
    if (this.after > 0) { this.after -= dt; return 0; }
    n.drawn = 0;
    if (this.wait <= 0 && this.hidden <= 0) { this.draw = 0.95; this.goal = null; g.audio.play('whip', 0.25, 0.5); return 0; }
    if (!this.goal || Math.hypot(this.goal.x - n.pos.x, this.goal.z - n.pos.z) < 1) this.goal = this.place();
    return steer(this.goal, this.speed) > 0.8 ? this.speed : 0;
  }

  puff() { const p = this.n.pos; for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28; this.g.fx.spawn('smoke', p.x, p.y + (this.n.hung ?? 0) + Math.random() * 1.9 * this.n.scale, p.z, Math.cos(a) * 2, Math.random(), Math.sin(a) * 2, 1.1, 0.7 * this.n.scale, 1); } }
}

/**
 * A strength to be brought into the gold and let go there. Hold F: it rises;
 * let go inside the gold and that is one done. update() gives true when all are.
 */
export class Heft {
  constructor(g, stages) { this.g = g; this.stages = stages; this.at = 0; this.k = 0; this.t = 0; this.wait = 0.4; }
  get part() { return this.stages[Math.min(this.at, this.stages.length - 1)]; }
  update(dt) {
    const g = this.g, S = this.part, I = g.input;
    if (this.at >= this.stages.length) { g.hud.gauge(null); return true; }
    this.t += dt; this.wait -= dt;
    const held = I.held.act && this.wait <= 0;
    // It trembles, and the more the further it is brought.
    this.k = clamp(this.k + dt * (held ? S.rise * (0.6 + 0.5 * Math.sin(this.t * 2.3)) : -0.9), 0, 1.02);
    g.hud.gauge({ k: this.k, lo: S.lo, hi: S.hi, text: S.text });
    S.each?.(this.k, dt);
    if (this.was && !held) {
      if (this.k >= S.lo && this.k <= S.hi) { this.at++; this.k = 0; this.wait = 0.7; g.audio.chime(2 + this.at); S.done?.(); } else if (this.k > 0.12) { g.audio.play('thud', 0.4, 0.8); g.hud.setStrip(S.miss ?? 'Not quite. Let it go inside the gold.'); this.wait = 0.5; }
    } else if (this.k > 1) { this.k = 0; this.wait = 0.7; g.audio.play('thud', 0.6, 0.7); g.hud.setStrip(S.miss ?? 'Too far.'); }
    this.was = held;
    return false;
  }
}

/** A garland of flowers, a loop as wide as a neck: hung from its top at the origin, in the plane of z = 0. */
export function wreath(g, n = 46, { hues = ['#f08a1c', '#f6b52a', '#c8242a', '#fbf4e6'], bead = 1, rough = 0.75 } = {}) {
  const geo = new THREE.IcosahedronGeometry(0.030, 1).scale(1, 1, 0.8), I = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: rough, ...(bead < 1 ? { emissive: '#8c7c64', envMapIntensity: 0.25 } : {}) }), n * 2);
  const c = hues.map((x) => new THREE.Color(x)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
  for (let i = 0; i < n * 2; i++) {
    const a = ((i >> 1) / n) * Math.PI * 2, o = (i % 2 ? 1 : -1) * 0.013, x = Math.sin(a) * (0.125 + 0.03 * Math.cos(a)), y = -0.27 + Math.cos(a) * 0.27;
    I.setMatrixAt(i, M.compose(V(x * (1 + o * 3), y, o + 0.05 * Math.cos(a) * -1), q, s.setScalar(bead * (0.85 + 0.3 * Math.random()))));
    I.setColorAt(i, c[(i >> 1) % 9 === 0 ? 3 : (i >> 1) % 3]);
  }
  I.castShadow = true; I.frustumCulled = false;
  g.deeds.group.add(I);
  // Let go, it lies round the neck and down the chest: k from a ring in the hands (0) to that (1).
  const ring = [], worn = [], p = V(0, 0, 0), R = V(1, 1, 1);
  for (let i = 0; i < n * 2; i++) {
    I.getMatrixAt(i, M); M.decompose(p, q, R); ring.push([p.clone(), R.x]);
    const a = ((i >> 1) / n) * Math.PI * 2, t = Math.min(a, Math.PI * 2 - a) / Math.PI, o = (i % 2 ? 1 : -1) * 0.013, e = a > Math.PI ? -1 : 1;
    const w = t < 0.42 ? 0.112 * Math.sin((t / 0.42) * Math.PI / 2) : 0.112 * Math.cos(((t - 0.42) / 0.58) * Math.PI / 2) ** 0.7, y = t < 0.16 ? 0.015 * (t / 0.16) : 0.015 - 0.50 * ((t - 0.16) / 0.84);
    worn.push(V(e * (w + o * (t < 0.9 ? 1 : 0)), y + (t >= 0.9 ? o : 0), -0.088 + 0.245 * smoothstep(0.04, 0.36, t) - 0.02 * smoothstep(0.6, 1, t)));
  }
  q.identity();
  I.drape = (k) => { for (let i = 0; i < n * 2; i++) I.setMatrixAt(i, M.compose(p.lerpVectors(ring[i][0], worn[i], k), q, R.setScalar(ring[i][1]))); I.instanceMatrix.needsUpdate = true; };
  return I;
}

/** Clay marks to shoot at: { gone }. */
export function target(g, p, { r = 0.45, s = 0.5, part = 'jar', hue = '#c07a4a', then = null } = {}) {
  const o = g.deeds.put(part, p, { s }), k = { p: p.clone().add(V(0, 0.45 * s, 0)), r, o, gone: false, hit: () => { k.gone = true; g.deeds.group.remove(o); shatter(g, k.p, hue, 14, 0.12); g.audio.play('clang', 0.4, 1.6); g.audio.chime(1 + g.bow.marks.filter((q) => q.gone).length); then?.(k); } };
  g.bow.marks.push(k);
  return k;
}

/** Someone upon whom an arrow must fall again and again: a mark that goes with a bone. */
export function weak(g, n, bone, { r = 0.3, hits = 2, name = '', then = null } = {}) {
  const k = { p: V(0, 0, 0), r: r * n.scale, gone: false, left: hits, name, bone, hit: (dir, at, B) => { k.left -= B.heavy ? 3 : 1; n.char.pain.hit('arm', bone.startsWith('Left') ? 'Left' : 'Right', dir, 0.8); g.fx.burst('ember', at, 30, 7, 0.8, 0.14, 1); g.audio.play('grunt', 0.9, 0.5); if (k.left <= 0 && !k.gone) { k.gone = true; g.audio.play('cry', 1, 0.45); g.cam.shake = 0.8; then?.(k); } } };
  g.bow.marks.push(k);
  g.deeds.tasks.push((dt) => {
    if (k.gone) return true;
    const b = n.char.bones[bone]; if (b) b.getWorldPosition(k.p);
    if (Math.random() < dt * 40) g.fx.spawn('spark', k.p.x + (Math.random() - 0.5) * k.r, k.p.y + (Math.random() - 0.5) * k.r, k.p.z + (Math.random() - 0.5) * k.r, 0, 0.5, 0, 0.5, 0.1 * n.scale * 0.4);
    return false;
  });
  return k;
}

/** Many of one thing lying about: at(i) gives { p, r, s, c }: place, turn, size, colour. */
export function strew(g, part, n, at, from = 'parts') {
  const I = new THREE.InstancedMesh(assets[from].get(part), from === 'parts' ? assets.mats.sheet : g.mats.rock, n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = V(1, 1, 1);
  for (let i = 0; i < n; i++) { const o = at(i); I.setMatrixAt(i, M.compose(o.p, q.setFromEuler(o.r), S.setScalar(o.s))); if (o.c) I.setColorAt(i, new THREE.Color(o.c)); }
  I.castShadow = I.receiveShadow = true; I.computeBoundingSphere(); g.deeds.group.add(I);
  return I;
}

/**
 * The field before the gate after days of war: fires and their smoke, shafts
 * and spears standing in the ground, thrown rocks, wrecks, and the army
 * behind. F(g, d, side): the ground d metres out from the gate.
 */
export function siege(g, F, { army = true } = {}) {
  { const c = F(g, 48, 0); trodden.value.set(c.x, c.z, 92, 1); } // no grass is left where so many have fought
  let k = 7; const R = () => { const x = Math.sin(k++ * 127.1) * 43758.5453; return x - Math.floor(x); };
  const spot = (d0 = 12, d1 = 104, w = 62) => F(g, d0 + R() * (d1 - d0), (R() - 0.5) * 2 * w), E = (x, y, z) => new THREE.Euler(x, y, z, 'YXZ');
  strew(g, 'arrow', 90, () => { const p = spot(); p.y += 0.22; return { p, r: E(1.05 + R() * 0.45, R() * 6.28, 0), s: 1 }; });
  strew(g, 'spear', 16, (i) => { const p = spot(); p.y += i % 3 ? 0.45 : 0.06; return { p, r: i % 3 ? E(0.15 + R() * 0.4, R() * 6.28, 0) : E(Math.PI / 2, R() * 6.28, 0), s: 1.1 }; });
const hues = ['#8f1f1a', '#c98a1e', '#7a2432', '#b8541c', '#d8c9a4'], dye = () => hues[Math.floor(R() * hues.length)];
  strew(g, 'standard', 6, () => { const p = spot(20, 104, 66); return { p, r: E((R() - 0.5) * 0.5, R() * 6.28, (R() - 0.5) * 0.5), s: 0.95 + R() * 0.25, c: dye() }; });
  strew(g, 'fallen', 7, () => { const p = spot(16, 104, 60), y = R() * 6.28, d = 1.2, f = (x, z) => g.m.groundAt(p.x + x, p.z + z, p.y + 2); return { p, r: E(Math.atan2(f(-Math.sin(y) * d, -Math.cos(y) * d) - f(Math.sin(y) * d, Math.cos(y) * d), 2 * d), y, Math.atan2(f(Math.cos(y) * d, -Math.sin(y) * d) - f(-Math.cos(y) * d, Math.sin(y) * d), 2 * d)), s: 1, c: dye() }; });
  for (let i = 0; i < 3; i++) strew(g, 'rock' + i, 9, () => { const p = spot(); return { p, r: E(R(), R() * 6.28, R()), s: 0.25 + R() * 0.55 }; }, 'nature');
  for (const [d, e, y, r] of [[30, -34, 0.6, 1.15], [58, 40, 2.2, -0.9]]) { const o = g.deeds.put('chariot', F(g, d, e), { s: 1.3, yaw: y }); o.rotation.set(0.15, y, r); o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o, true), c = b.getCenter(V(0, 0, 0)); o.position.y += Math.min(onGround(g, c.x, c.z).y, onGround(g, b.min.x, c.z).y, onGround(g, b.max.x, c.z).y) - 0.22 - b.min.y; }
  const smoke = [[24, -48], [44, 54], [92, -58], [16, 22]].map(([d, e]) => { const p = F(g, d, e); g.deeds.burn(p.clone().add(V(0, 0.15, 0)), 1.5); return p; });
  let t = 0;
  g.deeds.lasting = (dt) => { t += dt; if (t < 0.16) return; t = 0; const p = smoke[Math.floor(Math.random() * smoke.length)]; g.fx.spawn('smoke', p.x + (Math.random() - 0.5) * 1.6, p.y + 1.6, p.z + (Math.random() - 0.5) * 1.6, 1.1 + Math.random() * 0.5, 2.3 + Math.random(), 0.5, 9, 2.6 + Math.random() * 1.6, -0.02); };
  if (!army) return;
  const n = { low: 6, medium: 9, high: 13 }[g.tier ?? 'medium'] ?? 9;
  g.ranks = [];
  for (let i = 0; i < n; i++) { const e = (i % 2 ? 1 : -1) * (7 + (i >> 1) * 4.6 + R() * 2); g.ranks.push(g.cast.add('vanara', { at: F(g, 84 + R() * 12, e), yaw: (R() - 0.5) * 0.7, clip: i % 3 ? null : 'look', peace: true, scale: 1.05 + R() * 0.2, dye: ['#caa06a', '#8a5a3a', '#e0c080', '#5a4030', '#b0603a'][i % 5] })); }
}

/**
 * Water poured in a thin stream from `a` down to `b`: a rope of it that sways
 * and thins as it falls, and beads that break from it. flow 0..1.
 */
export function stream(g, a, b, r = 0.022) {
  const N = 26, M = 7, geo = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * (M + 1) * 3), idx = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = i * (M + 1) + j; idx.push(p, p + M + 1, p + 1, p + 1, p + M + 1, p + M + 2); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ color: '#f3f1ea', emissive: '#6a6458', emissiveIntensity: 0.55, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; g.deeds.group.add(mesh);
  let t = 0;
  return {
    update(dt, flow, from = a, to = b) {
      t += dt; mesh.visible = flow > 0.02;
      if (!mesh.visible) return;
      const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
      for (let i = 0; i <= N; i++) {
        const u = i / N, w = Math.sqrt(u), s = u * u * 0.012; // it leaves level, and falls faster and faster
        const x = from.x + dx * w + s * Math.sin(t * 9 - u * 7), y = from.y + dy * u, z = from.z + dz * w + s * Math.cos(t * 7.3 - u * 9);
        const q = r * Math.sqrt(flow) * (1.15 - 0.55 * w) * (1 + 0.22 * Math.sin(u * 34 - t * 46) + 0.16 * Math.sin(u * 61 - t * 71));
        for (let j = 0; j <= M; j++) { const c = (j / M) * 6.2832, k = (i * (M + 1) + j) * 3; pos[k] = x + Math.cos(c) * q; pos[k + 1] = y; pos[k + 2] = z + Math.sin(c) * q; }
      }
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
      // Where it strikes it jumps, in beads.
      if (Math.random() < dt * 55 * flow) { const c = Math.random() * 6.28, v = 0.35 + Math.random() * 0.7; g.fx.spawn('splash', to.x, to.y + 0.015, to.z, Math.cos(c) * v, 0.5 + Math.random() * 0.7, Math.sin(c) * v, 0.34, 0.010 + Math.random() * 0.010, 0); }
    },
    gone() { g.deeds.group.remove(mesh); geo.dispose(); mat.dispose(); },
  };
}
