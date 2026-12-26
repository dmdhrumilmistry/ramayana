// Things Hanumān and his friends do in the new chapters that need more than a
// walk and a talk: those he carries on his shoulders, a crag borne overhead,
// arrows in the air, fires that burn, friends who fight beside him, and
// companies of Rākṣasas that come on one behind another.

import * as THREE from 'three';
import { assets } from '../world/assets.js';
import { heightAt } from '../world/terrain.js';
import { angleDelta, clamp } from '../core/math.js';
import { BLOWS } from './combat.js';
import { handTo } from '../player/pain.js';
import { TINT } from '../fx/streak.js';

const smooth = (k) => k * k * (3 - 2 * k);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1);

export class Deeds {
  constructor(g) {
    this.g = g;
    this.riders = [];
    this.load = null;
    this.arrows = [];
    this.stuck = [];
    this.fires = [];
    this.kneel = 0; this.palms = 0; this.strain = 0; // how far he is down on one knee, holds out his palms, bends to a load
    this.props = [];
    this.beasts = [];
    this.tasks = [];
    this.group = new THREE.Group();
    g.scene.add(this.group);
  }

  clear() {
    for (const r of this.riders) r.n.behave = 'idle';
    this.kneel = this.palms = this.strain = 0;
    this.riders.length = 0;
    this.load = null;
    this.arrows.length = 0; this.g.streaks?.clear();
    this.fires.length = 0;
    this.props.length = 0;
    this.stuck.length = 0;
    this.tasks.length = 0; this.lasting = null;
    for (const b of [...this.beasts]) b.gone();
    this.group.clear();
    this.unmask();
  }

  // ------------------------------------------------------ on his shoulders
  /** side: -1 his left shoulder, 1 his right. */
  ride(n, side) { if (!n) return; n.behave = 'ride'; n.clip = 'sit'; n.goal = null; this.riders.push({ n, side, k: 1 }); n.step = null; }

  /** On his way up: from where he stands, onto the palm, to the shoulder. */
  mountUp(n, side, from) { n.behave = 'ride'; n.goal = null; n.clip = null; n.step = 'idle'; this.riders.push({ n, side, k: 0, from: from.clone() }); }
  climb(k1, k2) {
    // The step from palm to shoulder, and the sitting down there, are taken with care.
    const pace = (u) => (u < 0.2 ? u * 1.1 : u < 0.55 ? 0.22 + (u - 0.2) * 1.6 : u < 0.76 ? 0.78 + (u - 0.55) * 0.5715 : 0.90 + (u - 0.76) * 0.4167);
    for (const r of this.riders) r.k = clamp(pace(clamp(r.side > 0 ? k1 : k2, 0, 1)), 0, 1);
  }
  settle() { for (const r of this.riders) { r.k = 1; r.n.step = null; r.n.clip = 'sit'; } }
  /** And off again, on the ground. */
  set(at) { for (const r of this.riders) { const n = r.n; n.step = null; n.behave = 'idle'; n.clip = n.restClip = null; n.place(at?.[r.side < 0 ? 0 : 1] ?? r.from, this.g.m.heading + Math.PI); } this.riders.length = 0; }

  /** Where the feet of one on his way up are, k of it done (from: on the ground). */
  way({ k, side, from }) {
    const g = this.g, m = g.m, s = m.size, sn = Math.sin(m.heading), c = Math.cos(m.heading);
    const at = (f, r, u) => new THREE.Vector3(m.pos.x + (sn * f - c * r * side) * s, m.pos.y + u * s, m.pos.z + (c * f + sn * r * side) * s);
    const low = at(0.72, 0.42, 0.24), up = at(0.30, 0.44, 0.95), on = at(0.08, 0.29, 0.98);
    if (k < 0.22) { const u = k / 0.22, p = from.clone().lerp(low, smooth(u)); p.y = from.y + (low.y - from.y) * smooth(clamp(u * 1.7 - 0.7, 0, 1)) + Math.sin(Math.PI * clamp(u * 1.7 - 0.7, 0, 1)) * 0.22; return p; }
    if (k < 0.78) return low.lerp(up, smooth((k - 0.22) / 0.56));
    return up.lerp(on, smooth(clamp((k - 0.78) / 0.12, 0, 1)));
  }
  alight(at = null) {
    const m = this.g.m;
    for (const { n, side } of this.riders) {
      n.behave = 'idle'; n.clip = null; n.restClip = null;
      const x = -Math.cos(m.heading) * side, z = Math.sin(m.heading) * side;
      n.place(at?.[side < 0 ? 0 : 1] ?? _a.set(m.pos.x + x * 1.7 + Math.sin(m.heading) * 2.2, m.pos.y + 1, m.pos.z + z * 1.7 + Math.cos(m.heading) * 2.2), m.heading + Math.PI);
    }
    this.riders.length = 0;
  }

  // ------------------------------------------------------ borne overhead
  /** r: how far its middle stands above his hands, at his own size of 1. */
  lift(object, r, k = 1, from = null) { this.load = { object, r, k, from }; this.group.add(object); object.updateMatrixWorld(); }
  drop() { const l = this.load; this.load = null; if (l) this.group.remove(l.object); return l; }

  /** After he has been posed: whatever rides on him follows him exactly. */
  pose() {
    const g = this.g, m = g.m, B = g.hero.char?.bones;
    if (!B) return;
    if (this.riders.length) {
      g.hero.char.root.updateMatrixWorld(true);
      for (const r of this.riders) {
        const { n, side } = r;
        const s = B[side < 0 ? 'LeftArm' : 'RightArm'].getWorldPosition(_a), neck = B.Neck.getWorldPosition(_b);
        s.lerp(neck, 0.12).y += 0.11 * m.size;
        n.yaw = m.heading;
        n.pos.copy(m.pos);
        n.root.rotation.set(m.mode === 'fly' ? 0.25 : 0, m.heading, 0);
        n.root.updateMatrixWorld(true);
        const h = n.char.bones.Hips.getWorldPosition(_b);
        n.root.position.add(s.sub(h));
        if (r.k < 1) {
          const f = this.way(r), q = smooth(clamp((r.k - 0.90) / 0.1, 0, 1));
          r.foot = f;
          n.root.position.lerp(f, 1 - q);
          n.root.rotation.y = m.heading + Math.PI * (1 - smooth(clamp((r.k - 0.45) / 0.4, 0, 1))) * side;
          n.step = r.k > 0.91 ? 'sit' : r.k > 0.79 && r.k < 0.89 ? 'walk' : r.k > 0 && r.k < 0.2 ? 'walk' : 'idle';
          n.pos.copy(n.root.position);
        }
        n.root.updateMatrixWorld(true);
      }
    }
    if (this.palms > 0.01) {
      // His palms go where they step.
      const sn = Math.sin(m.heading), c = Math.cos(m.heading), D = (x, y, z) => new THREE.Vector3(-c * x + sn * z, y, sn * x + c * z).normalize();
      for (const side of [-1, 1]) {
        const r = this.riders.find((q) => q.side === side), k = r ? r.k : 0, f = this.way({ k: clamp(k, 0.22, 0.78), side, from: m.pos });
        f.y -= 0.03 * m.size;
        handTo(B, side < 0 ? 'Left' : 'Right', f, D, this.palms * (k > 0.94 ? 1 - smooth((k - 0.94) / 0.06) : 1));
      }
      g.hero.char.root.updateMatrixWorld(true);
    }
    if (this.load) {
      const o = this.load.object, l = B.LeftHand.getWorldPosition(_a), r = B.RightHand.getWorldPosition(_b);
      o.position.copy(l).add(r).multiplyScalar(0.5);
      o.position.y += this.load.r * m.size;
      o.rotation.set(0, m.heading, 0);
      if (this.load.k < 1 && this.load.from) o.position.lerpVectors(this.load.from, o.position.clone(), this.load.k);
    }
  }

  // ------------------------------------------------------ disguise
  /** He goes as someone else: `n` stands where he stands. */
  mask(kind) { this.g.hero.wear(kind); if (this.g.hero.worn) this.puff(); }
  unmask() { if (this.g.hero.worn !== 'sage') return; this.g.hero.wear(null); this.puff(); }
  puff() {
    const p = this.g.m.pos;
    for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28; this.g.fx.spawn('spark', p.x + Math.cos(a) * 0.4, p.y + Math.random() * 1.9, p.z + Math.sin(a) * 0.4, Math.cos(a) * 1.5, 0.6 + Math.random(), Math.sin(a) * 1.5, 0.9, 0.12); }
    this.g.audio?.play('bell', 0.5, 1.5);
  }

  // ------------------------------------------------------ arrows
  /** chase: where the mark is now; stick: it stays where it lands a while. */
  shoot(from, to, { speed = 62, then = null, big = 1.6, glow = false, chase = null, stick = false, foe = false, arc = big < 2 ? 0.02 : 0 } = {}) {
    const o = new THREE.Mesh(assets.parts.get('arrow'), assets.mats.sheet), v = to.clone().sub(from), L = v.length();
    o.scale.setScalar(big);
    o.position.copy(from);
    o.quaternion.setFromUnitVectors(_z, v.divideScalar(L));
    this.group.add(o);
    const made = { o, v: v.multiplyScalar(speed), left: L / speed, then, glow, chase, speed, stick, big, p: from.clone(), all: L / speed, rise: Math.min(L * arc, 1.4) };
    this.arrows.push(made);
    this.g.streaks?.add(made, foe ? TINT.theirs : glow ? TINT.holy : TINT.ours, glow ? 1.7 : foe ? 1.2 : 1);
    this.g.audio.play('whip', 0.7, 1.7);
    return made;
  }

  // ------------------------------------------------------ fire, and things set down
  arrowMesh() { const o = new THREE.Mesh(assets.parts.get('arrow'), assets.mats.sheet); o.castShadow = true; return o; }
  burn(p, size = 1) { const f = { p: p.clone(), size, t: 0 }; this.fires.push(f); return f; }
  quench(f) { const i = this.fires.indexOf(f); if (i >= 0) this.fires.splice(i, 1); }
  put(name, p, { yaw = 0, s = 1, from = 'parts', mat = null } = {}) {
    const o = new THREE.Mesh(assets[from].get(name), mat ?? (from === 'parts' ? assets.mats.sheet : this.g.mats.rock));
    o.position.copy(p); o.rotation.y = yaw; o.scale.setScalar(s);
    o.castShadow = o.receiveShadow = true;
    this.group.add(o); this.props.push(o);
    return o;
  }

  update(dt) {
    const g = this.g;
    for (const b of this.beasts) b.update(dt);
    this.lasting?.(dt); // what goes on for the whole chapter
    this.tasks = this.tasks.filter((f) => !f(dt)); // each until it says it is done
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i], step = Math.min(dt, a.left);
      if (a.chase) { const t = a.chase(); if (t) { const d = _a.subVectors(t, a.p), l = d.length(); if (l > 0.4) { a.left = l / a.speed; a.v.copy(d).multiplyScalar(a.speed / l); } } }
      a.p.addScaledVector(a.v, step);
      a.left -= dt;
      // It climbs a little and comes down again, its point leading.
      const u = clamp(a.left / a.all, 0, 1), r = a.rise * 4;
      a.o.position.copy(a.p).y += r * u * (1 - u);
      _a.copy(a.v).y += r * (2 * u - 1) / a.all;
      a.o.quaternion.setFromUnitVectors(_z, _a.normalize());
      // Far off it would be thinner than a hair: it is drawn as large as the eye needs.
      a.o.scale.setScalar(a.big * (a.left > 0 ? clamp(a.o.position.distanceTo(g.camera.position) / 15, 1, 2.6) : 1));
      if (a.glow) { const u = Math.random() * dt; g.fx.spawn('ember', a.o.position.x - a.v.x * u, a.o.position.y - a.v.y * u, a.o.position.z - a.v.z * u, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, 0.35, 0.05); }
      if (a.left <= 0) { if (a.stick) { this.stuck.push(a.o); a.o.position.addScaledVector(a.v, -0.28 * a.o.scale.x / a.speed); if (this.stuck.length > 24) this.group.remove(this.stuck.shift()); } else this.group.remove(a.o); this.arrows.splice(i, 1); a.then?.(a.v.clone().normalize(), a.o.position); }
    }
    for (const f of this.fires) {
      if (f.p.distanceTo(g.camera.position) > 160) continue;
      f.t += dt * 26;
      while (f.t > 1) {
        f.t--;
        const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.3 * f.size;
        g.fx.spawn('flame', f.p.x + Math.cos(a) * r, f.p.y, f.p.z + Math.sin(a) * r, 0, 1.1 * f.size + Math.random(), 0, 0.5 + Math.random() * 0.35, 0.42 * f.size, 0.1);
        if (Math.random() < 0.12) g.fx.spawn('ember', f.p.x, f.p.y + 0.5 * f.size, f.p.z, (Math.random() - 0.5), 2 + Math.random(), (Math.random() - 0.5), 1.4, 0.06);
      }
    }
  }
}

/** Two who fight one another, blow about, and are both still standing after. */
export function spar(n, dt, steer, g) {
  const o = n.foe;
  if (!o || o.behave === 'flung' || o.behave === 'down') { n.mind && (n.mind.blow = null); return 0; }
  const f = (n.mind ??= { state: 'circle', t: 0, cool: Math.random() * 1.2, blow: null });
  const dx = o.pos.x - n.pos.x, dz = o.pos.z - n.pos.z, d = Math.hypot(dx, dz) || 0.01, want = Math.atan2(dx, dz), reach = 0.82 * (n.scale + o.scale);
  if (d > reach * 1.9 && !f.blow) return steer(o.pos, 4.4) > reach * 1.5 ? 4.4 : 0;
  n.yaw += angleDelta(n.yaw, want) * Math.min(1, dt * 7);
  const off = clamp(d - reach, -1, 1) * 1.6 * dt;
  n.pos.x += Math.sin(want) * off + Math.cos(want) * 0.5 * dt; n.pos.z += Math.cos(want) * off - Math.sin(want) * 0.5 * dt;
  f.cool -= dt;
  if (!f.blow && f.cool < 0 && !o.mind?.blow) f.blow = { kind: n.kind === 'guard' ? 'thrust' : Math.random() < 0.3 ? 'hammer' : 'swipe', t: 0, done: false };
  const b = f.blow;
  if (!b) return 0.5;
  const B = BLOWS[b.kind];
  b.len = B.len; b.t += dt;
  if (!b.done && b.t / b.len > (B.hit[0] + B.hit[1]) / 2) {
    b.done = true;
    const dir = new THREE.Vector3(dx / d, 0, dz / d);
    o.char.pain.hit(b.kind === 'hammer' ? 'head' : Math.random() < 0.5 ? 'chest' : 'arm', Math.random() < 0.5 ? 'Left' : 'Right', dir, 0.8);
    o.char.reel.hit(dir, 1);
    o.push.addScaledVector(dir, 3.2);
    const near = clamp(1.2 - o.pos.distanceTo(g.m.pos) / 60, 0, 1);
    if (near > 0) { g.audio.play('hit', 0.6 * near, 0.8 + Math.random() * 0.3); if (Math.random() < 0.5) g.audio.play('grunt', 0.4 * near, 0.9 + Math.random() * 0.2); }
  }
  if (b.t >= b.len) { f.blow = null; f.cool = 0.7 + Math.random() * 1.2; }
  return 0.5;
}

/**
 * Companies of Rākṣasas, each with a captain behind it. `place()` says where
 * the next one enters. update() gives 'next' as a company falls, 'done' at the
 * last, else null.
 */
export class Waves {
  constructor(g, list, place, from = 0) {
    Object.assign(this, { g, list, place, wave: from, sent: 0, base: g.combat.felled, captain: null, wait: 1.5, done: false });
  }

  /** Those of this company still on their feet. */
  get up() { return this.g.combat.foes().length + this.g.cast.list.filter((n) => n.behave === 'flung' && n.hp > 0 && !n.peace).length; }

  enter(o) {
    const g = this.g, p = this.place();
    const n = g.cast.add('guard', { at: p, behave: 'chase', yaw: Math.atan2(g.m.pos.x - p.x, g.m.pos.z - p.z), ...o });
    if (n) n.full = n.hp;
    return n;
  }

  update(dt) {
    if (this.done) return 'done';
    const g = this.g, W = this.list[this.wave];
    this.wait -= dt;
    if (this.sent < W.men && this.wait <= 0 && g.combat.foes().length < W.most) {
      this.wait = 0.7 + Math.random() * 0.8;
      this.sent++;
      this.enter({ speed: 4 + Math.random() * 1.6, hp: W.hp, skill: W.skill, scale: 1.12 + Math.random() * 0.22 });
    }
    g.combat.arena = this;
    // If one of them is gone and nobody struck him down, he is not waited for.
    const all = W.men + (W.name ? 1 : 0), sentAll = this.captain ? all : this.sent;
    this.empty = this.sent >= W.men && this.up === 0 ? (this.empty ?? 0) + dt : 0;
    if (this.empty > 2.5 && g.combat.felled - this.base < sentAll) this.base = g.combat.felled - sentAll;
    const fallen = g.combat.felled - this.base;
    if (!this.captain && this.sent >= W.men && fallen >= W.men - 1 && W.name) {
      this.captain = this.enter({ speed: 4.6, hp: W.captain, skill: 0.45, scale: W.scale, might: 1.35, big: true, name: W.name, haste: W.haste });
      if (this.captain) { g.combat.boss = this.captain; if (W.line) g.say(W.line, '', 5); g.audio.play('roar', 1, 0.8); }
    }
    g.combat.at = W.at;
    const left = all - Math.min(fallen, all);
    g.objectiveSub(`${W.title} · ${left === 1 && W.name && this.captain ? `only ${W.name} is left` : left === 1 ? 'one left: follow the red mark' : `${left} left`}`);
    if (fallen < all) return null;
    g.combat.boss = null;
    this.wave++;
    if (this.wave >= this.list.length) { this.done = true; g.combat.arena = null; return 'done'; }
    this.base = g.combat.felled; this.sent = 0; this.captain = null; this.wait = 2.4;
    return 'next';
  }
}

export const onGround = (g, x, z) => { const y = heightAt(x, z); return new THREE.Vector3(x, Math.max(y, g.world.collider.floorAt(x, z, y + 3)) + 0.1, z); };
