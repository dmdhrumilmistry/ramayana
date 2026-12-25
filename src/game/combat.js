// Fighting. A blow is a swing with a wind-up, a path and a recovery: it lands
// on whoever the head of the mace meets along that path, when it meets them,
// and drives them the way it was moving. Those who are struck reel, bleed,
// lose their guard or their footing; those who are not come round, watch for
// an opening and thrust.

import * as THREE from 'three';
import { clamp, damp, angleDelta, smoothstep } from '../core/math.js';
import { gauge, meets, reachOf } from '../player/shape.js';
import { shaft } from './acts.js';

const _neck = new THREE.Vector3(), _tip = new THREE.Vector3(), _last = new THREE.Vector3();
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _f = new THREE.Vector3();

// Where the weapon points through a blow, turned from straight ahead (to his
// left is positive) and raised from level. `hit`: the part of the blow that
// counts, `len` seconds, `harm`, and whether it throws them down.
export const BLOWS = {
  cut: { len: 0.46, hit: [0.30, 0.56], from: [-2.0, 0.35], to: [1.5, -0.25], harm: 1, push: 4.2 },
  back: { len: 0.44, hit: [0.28, 0.54], from: [1.9, 0.15], to: [-1.6, 0.05], harm: 1, push: 4.6 },
  smash: { len: 0.66, hit: [0.42, 0.60], from: [-0.15, 2.5], to: [0.05, -0.75], harm: 2.4, push: 7, heavy: true },
  // A full turn on his heel; a blow from the ground up, that throws them into
  // the air; twice round, clearing all about him; a run ended in the mace; and
  // the ground itself struck.
  turn: { len: 0.56, hit: [0.24, 0.66], from: [-1.5, 0.12], to: [-1.3, -0.08], harm: 1.4, push: 5.5, spin: 1, through: true },
  rise: { len: 0.62, hit: [0.34, 0.58], from: [-0.35, -1.25], to: [0.2, 2.0], harm: 1.7, push: 1.7, lift: 8.2, two: true },
  whirl: { len: 1.0, hit: [0.18, 0.84], from: [-1.5, 0.2], to: [-1.4, -0.12], harm: 1.7, push: 8, spin: 2, through: true, throws: true, glide: 0.6 },
  lunge: { len: 0.6, hit: [0.36, 0.60], from: [-1.7, 0.5], to: [0.9, -0.1], harm: 2, push: 9, throws: true, far: 9 },
  quake: { len: 0.95, hit: [0.46, 0.60], from: [-0.15, 2.6], to: [0.05, -0.95], harm: 3, push: 8, heavy: true, quake: 0.9 },
  storm: { len: 2.1, hit: [0.03, 0.97], from: [-1.55, 0.16], to: [-1.5, 0.0], harm: 2.6, push: 10, spin: 7, through: true, throws: true, glide: 0.7, lift: 4.5 },
  thrust: { len: 1.0, hit: [0.48, 0.62], from: [-0.25, 0.1], to: [0, -0.02], harm: 9, push: 5, stab: true },
  swipe: { len: 0.95, hit: [0.44, 0.62], from: [-1.9, 0.5], to: [1.2, -0.2], harm: 11, push: 7 },
  hammer: { len: 1.35, hit: [0.55, 0.66], from: [-0.2, 2.5], to: [0, -0.7], harm: 16, push: 9 },
};

/** Where in its path a blow is at u (0..1): slow back, fast through, then eased. */
export function sweep(B, u, lag = 0, stop = null) {
  const a = B.hit[0], b = B.hit[1];
  u = clamp(u - lag, 0, 1);
  const t = clamp((u - a) / (b - a), 0, 1), k = t * t * (3 - 2 * t);
  if (!stop) return k;
  // Brought up short by a body: it stays there a moment and springs back.
  const back = stop.back * smoothstep(0.03, 0.17, stop.age);
  return Math.min(k, stop.k) - back;
}

/** Which way the arm (lag 0) or the weapon (lag 0.07) points: [turn, rise]. */
export function course(B, u, lag, pitch = 0, stop = null) {
  const k = sweep(B, u, lag, stop), wind = smoothstep(0, B.hit[0], u);
  return [B.from[0] + (B.to[0] - B.from[0]) * k, (B.from[1] + (B.to[1] - B.from[1]) * k) * (B.stab ? 1 : wind) + pitch * smoothstep(0.2, 0.8, k)];
}
/** How far round he has turned on his heel at u of a blow. */
export const spinOf = (B, u) => B.spin ? B.spin * 2 * Math.PI * sweep(B, u) : 0;
const LAG = 0.07, ARM = 0.50; // the weapon's lag behind the arm; the arm's length

// Where a blow lands, by its path: a cut takes what is at arm's height on one
// side, a smash the head and shoulders, a thrust the trunk. [part, chance]
const PLACES = {
  smash: [['head', 5], ['arm', 2], ['chest', 1]],
  hammer: [['head', 5], ['arm', 3]],
  thrust: [['belly', 4], ['chest', 3], ['leg', 2], ['arm', 2]],
  other: [['arm', 3], ['chest', 3], ['belly', 3], ['head', 2], ['leg', 2]],
};
function place(kind) {
  const L = PLACES[kind] ?? PLACES.other;
  let r = Math.random() * L.reduce((a, p) => a + p[1], 0);
  for (const [p, w] of L) if ((r -= w) < 0) return p;
  return L[0][0];
}

/** The place struck on a figure facing yaw by a blow driving along dir. */
function struck(char, kind, yaw, dir, s, out) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), ahead = dir.x * fx + dir.z * fz, right = -dir.x * fz + dir.z * fx;
  const part = ahead > 0.6 && kind !== 'smash' && kind !== 'hammer' ? 'back' : place(kind);
  const side = Math.abs(right) < 0.15 ? (Math.random() < 0.5 ? 'Left' : 'Right') : right > 0 ? 'Left' : 'Right';
  char.pain.spot(part, side, _f.set(fx, 0, fz), s, out);
  return { part, side };
}

export class Combat {
  constructor(g, blood) {
    this.g = g;
    this.blood = blood;
    this.max = 100;
    this.health = 100;
    this.calm = 9; // seconds since he was last hurt or struck someone
    this.dodge = 0;
    this.slow = 0; // the world holds its breath on a heavy blow
    this.seen = null;
    this.felled = 0;
    this.boss = null;
  }

  reset() { this.g.finisher?.stop(); this.dead = 0; this.arena = null; const c = this.g.hero.char; if (c?.ragdoll) { c.ragdoll = null; c.rising = null; }
    this.health = this.max; this.calm = 9; this.boss = null; this.slow = 0; this.g.might?.reset(); this.blood.clear(); this.g.hero.char?.heal?.(); }

  /** Whoever is standing and means him harm. */
  foes() { return this.g.cast.list.filter((n) => n.behave === 'chase' && n.hp > 0); }

  /** Thrown up and not yet down: he can be struck again before he lands. */
  aloft(n) { const R = n.char.ragdoll; return n.behave === 'flung' && n.hp > 0 && !n.peace && !!R && R.touched === 0; }

  /** Choose whom the next blow is meant for, before he moves. */
  aim(move, yaw) {
    const m = this.g.m;
    let fx = Math.sin(m.heading), fz = Math.cos(m.heading);
    if (Math.hypot(move.x, move.y) > 0.3) {
      // Pushing the stick at someone picks them out.
      fx = -Math.sin(yaw) * move.y + Math.cos(yaw) * move.x; fz = -Math.cos(yaw) * move.y - Math.sin(yaw) * move.x;
      const l = Math.hypot(fx, fz); fx /= l; fz /= l;
    }
    let best = null, s = 1e9;
    for (const n of this.g.cast.list) {
      if (!this.mayHit(n) && !this.aloft(n)) continue;
      const dx = n.pos.x - m.pos.x, dz = n.pos.z - m.pos.z, d = Math.hypot(dx, dz);
      if (d > (m.speed > 9 * Math.sqrt(m.size) ? 9.5 : 5.5) * m.size + n.scale || Math.abs(n.pos.y - m.pos.y) > 3 * m.size) continue;
      const c = (dx * fx + dz * fz) / Math.max(d, 0.01);
      const q = d * (1.7 - c);
      if (q < s) { s = q; best = n; }
    }
    this.mark = best;
    m.foe = best ? { x: best.pos.x, y: best.pos.y + 1.15 * best.scale, z: best.pos.z, r: 0.35 * best.scale } : null;
    return best;
  }

  mayHit(n) { return (n.kind === 'guard' || n.kind === 'rakshasi' || n.foeman) && n.hp > 0 && !n.peace && n.behave !== 'flung' && n.behave !== 'down' && n.behave !== 'ride'; }

  update(dt) {
    const g = this.g, m = g.m;
    this.calm += dt; this.now = (this.now ?? 0) + dt;
    this.dodge = Math.max(0, this.dodge - dt);
    if (g.ev.dodge) { this.dodge = 0.34; g.might.stepped(); }
    if (g.hero.char) g.hero.char.pain.worn = smoothstep(0.55, 0.12, this.health / this.max);
    if (this.dead > 0) return this.dying(dt);
    // Wounds close once he is out of reach of them for a while.
    if (this.calm > 5 && this.health < this.max && !this.foes().some((n) => n.pos.distanceTo(m.pos) < 14 * m.size)) this.health = Math.min(this.max, this.health + 7 * dt);
    // His blow, along its path.
    const b = m.blow, T = this.mark;
    if (b && m.foe && T && this.mayHit(T)) { m.foe.x = T.pos.x; m.foe.y = T.pos.y + 1.15 * T.scale; m.foe.z = T.pos.z; } // he watches them move
    if (b) {
      const B = BLOWS[b.kind], u = b.t / b.len, was = b.was ?? 0;
      if (!b.stop && u > was) this.reach(b, B, was, u);
      if (B.quake && u > B.hit[1] && !b.shook) { b.shook = true; if (m.mode === 'ground') { this.shock(m.pos, B.quake); g.might.ring(m.pos, 40, 14); g.audio.play('thud', 1, 0.55); g.cam.shake = 0.9; g.input.rumble(1, 160); } }
      b.was = u;
    }
    // Dropping among them from a height, he lands like a boulder.
    if ((g.ev.slam || 0) > 0 || (g.ev.land || 0) > 0.75) this.shock(m.pos, Math.max(g.ev.slam || 0, g.ev.land || 0));
    this.crowd(dt);
    if (this.arena) this.gather(dt);
    this.blood.update(dt);
  }

  /**
   * Nobody is lost in a battle: whoever is caught behind something, has fallen
   * off the edge of the field or been thrown too far comes back into it.
   */
  gather(dt) {
    const g = this.g, m = g.m;
    for (const n of this.g.cast.list) {
      if (n.hp <= 0 || n.peace || (n.behave !== 'chase' && n.behave !== 'flung')) continue;
      const d = Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z), high = Math.abs(n.pos.y - m.pos.y);
      if (d < (n.near ?? 1e9) - 0.8) { n.near = d; n.astray = 0; }
      const out = n.behave === 'flung' ? !(n.char.ragdoll?.touched > 0) : d > 9 * m.size || high > 3 * n.scale + 1;
      n.astray = out ? (n.astray ?? 0) + dt : 0;
      if (!out) n.near = d + 2;
      if (n.astray < 6 || m.mode !== 'ground' || m.scaling || m.wade > 0.2) continue;
      const cam = g.cam.yaw;
      for (let i = 0; i < 16; i++) {
        // From where he cannot be seen appearing, on ground as high as his own.
        const a = cam + (i < 8 ? (Math.random() - 0.5) * 1.9 : Math.random() * 6.28), r = (9 + Math.random() * 5) * Math.sqrt(m.size), x = m.pos.x + Math.sin(a) * r, z = m.pos.z + Math.cos(a) * r, y = m.groundAt(x, z, m.pos.y + 2);
        if (Math.abs(y - m.pos.y) > 2.5) continue;
        _p.set(x, y + 1.1 * n.scale, z);
        if (g.world.collider.resolveSphere(_p, 0.5 * n.scale).length) continue;
        n.char.ragdoll = null; n.char.rising = null; n.behave = 'chase';
        n.place(_p.set(x, y, z), Math.atan2(m.pos.x - x, m.pos.z - z));
        n.near = 1e9; n.astray = 0; this.mind(n).state = 'close';
        break;
      }
    }
  }

  /** Where the head and neck of his mace are at u of the blow: as he is posed. */
  weapon(b, B, u, pitch, neck, tip) {
    const m = this.g.m, s = m.size, h = m.heading + spinOf(B, u), L = (this.long ??= gauge(this.g.hero.char.mace, true));
    const fx = Math.sin(h), fz = Math.cos(h), go = (v, [a, e], l) => {
      // Turn is to his left, as the pose has it.
      const c = Math.cos(e) * l, x = Math.sin(a) * c, z = Math.cos(a) * c;
      v.x += fz * x + fx * z; v.z += -fx * x + fz * z; v.y += Math.sin(e) * l;
      return v;
    };
    const turn = course(B, u, 0)[0] * 0.3 * 0.7;
    // The right shoulder comes round with the chest.
    neck.set(m.pos.x, m.pos.y + 1.44 * s, m.pos.z);
    go(neck, [turn - Math.PI / 2, 0], 0.19 * s);
    go(neck, course(B, u, 0.0175, pitch), ARM * s);
    const w = course(B, u, LAG, pitch), k = s;
    go(tip.copy(neck), w, (L.tip - L.head) * k);
    go(neck, w, L.neck * 0.45 * k);
    return L.head * k;
  }

  /** Whom the mace meets between two moments of its path, and where on him. */
  reach(b, B, u0, u1) {
    const g = this.g, m = g.m;
    if (!g.hero.char?.mace) return;
    const near = g.cast.list.filter((n) => (this.mayHit(n) || this.aloft(n)) && !b.hit.has(n) && Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z) < 2.3 * m.size + 0.6 * n.scale && (n.char.ragdoll || (n.pos.y < m.pos.y + 2.4 * m.size && n.pos.y + 1.9 * n.scale > m.pos.y - 0.3)));
    const N = Math.max(2, Math.ceil((u1 - u0) * 60 * (1 + 2 * (B.spin ?? 0))));
    const pitch = m.foe && !B.spin ? clamp(Math.atan2(m.foe.y - m.pos.y - 1.4 * m.size, Math.max(0.8, Math.hypot(m.foe.x - m.pos.x, m.foe.z - m.pos.z))), -0.8, 0.6) : 0;
    for (let i = 1; i <= N && near.length; i++) {
      const u = u0 + ((u1 - u0) * i) / N, r = this.weapon(b, B, u, pitch, _neck, _tip);
      if (sweep(B, u, LAG) < 0.04) { _last.copy(_tip); continue; }
      for (const n of [...near]) {
        const at = meets(n.char, _neck, _tip, r, 0.05 * m.size);
        if (!at) continue;
        near.splice(near.indexOf(n), 1);
        const dx = n.pos.x - m.pos.x, dz = n.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 0.01;
        if (d > 1 && g.world.collider.raycast(m.pos.x, m.pos.y + 1.2 * m.size, m.pos.z, dx / d, 0, dz / d, d - 0.3)) continue;
        b.hit.add(n);
        // Driven the way the head was going, and away from him.
        this.weapon(b, B, u - 0.03, pitch, _neck, _last);
        this.weapon(b, B, u, pitch, _neck, _tip);
        _d.subVectors(_tip, _last).setY(0);
        if (_d.lengthSq() > 1e-6) _d.normalize();
        _d.multiplyScalar(B.heavy ? 0.25 : 0.8).add(_v.set(dx / d, 0, dz / d).multiplyScalar(0.75)).normalize();
        this.strike(n, B, _d, m.size, B.heavy ? 'smash' : 'cut', at);
        if (n.behave !== 'flung' && !b.stop && !B.through) {
          // He stands: the mace is stopped by him and springs back.
          b.stop = { k: sweep(B, u, LAG), back: this.turned ? 0.34 : B.heavy ? 0.12 : 0.18, age: 0 };
          b.t = Math.max(b.t, b.len * 0.60);
          return;
        }
      }
    }
    // What stands about flies, or breaks.
    if (!b.swept && g.loose && sweep(B, (u0 + u1) / 2, LAG) > 0.12 && sweep(B, u1, LAG) < 0.98) {
      this.weapon(b, B, u0, pitch, _neck, _last); const r = this.weapon(b, B, u1, pitch, _neck, _tip);
      _d.subVectors(_tip, _last); if (_d.lengthSq() > 1e-6) { _d.normalize(); if (g.loose.struck(_tip, r * 1.6, _d, B.heavy ? 15 : 11, 26 * m.size ** 2)) { b.swept = true; this.slow = Math.max(this.slow, 0.04); g.cam.shake = Math.max(g.cam.shake ?? 0, 0.2); } }
    }
    // A wall in the way rings and throws dust.
    const now = sweep(B, u1, LAG);
    if (!b.rang && now > 0.4 && now < 1 && b.kind !== 'storm') {
      const arm = (B.heavy ? 1.75 : 1.65) * m.size, h = m.heading + spinOf(B, u1) + course(B, u1, LAG)[0], dx = Math.sin(h), dz = Math.cos(h), y = m.pos.y + (B.heavy ? 0.5 : 1.15) * m.size;
      const hit = g.world.collider.raycast(m.pos.x, y, m.pos.z, dx, 0, dz, arm);
      if (hit) {
        b.rang = true;
        b.stop = { k: now, back: 0.25, age: 0 }; b.t = Math.max(b.t, b.len * 0.60); // and throws it back
        const t = hit.t ?? hit;
        _p.set(m.pos.x + dx * t, y, m.pos.z + dz * t);
        g.fx.burst('spark', _p, 9, 6, 0.28, 0.09 * m.size, 1);
        for (let i = 0; i < 6; i++) g.fx.spawn('smoke', _p.x, _p.y, _p.z, (Math.random() - 0.5) * 2 - dx, Math.random(), (Math.random() - 0.5) * 2 - dz, 0.7, 0.25 * m.size, 1.4);
        g.audio.play('clang', 0.5, 0.7 + Math.random() * 0.2);
        g.cam.shake = Math.max(g.cam.shake ?? 0, 0.25);
      }
    }
  }

  /** The blow lands on n, driving along dir. */
  strike(n, B, dir, size = 1, kind = B.heavy ? 'smash' : 'cut', met = null) {
    const g = this.g, f = this.mind(n);
    this.turned = false;
    this.calm = Math.min(this.calm, 3);
    const heavy = !!B.heavy, tough = n.scale / size;
    // A raised shaft turns a light blow, if he meets it face to face.
    const facing = Math.sin(n.yaw) * -dir.x + Math.cos(n.yaw) * -dir.z;
    const at = met ? { part: met.part === 'chest' && facing < -0.3 ? 'back' : met.part, side: met.side ?? (Math.random() < 0.5 ? 'Left' : 'Right') } : struck(n.char, kind, n.yaw, dir, n.scale, _p);
    if (met) _p.copy(met.p); else _p.addScaledVector(dir, -0.04 * n.scale);
    if (n.behave !== 'chase') { n.behave = 'chase'; f.state = 'stagger'; f.t = 0.5; }
    const W = g.might, aloft = this.aloft(n);
    if (f.state === 'guard' && facing > 0.1 && !heavy && !B.throws && !B.lift && !(W.edge > 0)) {
      this.turned = true;
      f.t = 0.35;
      n.push.addScaledVector(dir, B.push * 0.5 / tough);
      n.char.reel.hit(dir, 0.35);
      g.fx.burst('spark', _p, 16, 7, 0.3, 0.1, 1);
      g.audio.play('clang', 0.8, 0.95 + Math.random() * 0.2);
      this.slow = 0.05;
      return;
    }
    n.full ??= n.hp;
    const twice = W.edge > 0 && B.harm < 2.5 ? 2 : 1;
    if (twice === 2) W.edge = 0;
    n.hp -= B.harm * twice * (aloft ? 0.8 : 1) * (f.state === 'cowed' ? 1.3 : 1);
    // The end of a captain, or of the last of them, is not over in one blow.
    const spent = n.hp <= 0 && !g.bow.on && g.finisher.takes(n, 'mace');
    if (spent) n.hp = 0.01;
    n.struck = 5; // his life is shown for a while
    const k = heavy ? 1 : 0.45, dead = n.hp <= 0;
    n.char.reel.hit(dir, heavy ? 1.3 : 0.8);
    const left = Math.max(0, n.hp / n.full), P = n.char.pain;
    P.hit(at.part, at.side, dir, (heavy ? 1.1 : 0.8) / Math.sqrt(Math.max(1, tough * 0.8)));
    P.worn = smoothstep(0.75, 0.15, left);
    if (!n.gentle) {
      this.blood.spray(_p, dir, dead ? Math.max(k, 0.8) : k, Math.sqrt(n.scale));
      n.char.wound(_p, dir, heavy ? 0.17 : 0.11);
    } else g.fx.burst('spark', _p, 8, 5, 0.3, 0.12, 1);
    g.audio.play('hit', heavy ? 1 : 0.8, (heavy ? 0.72 : 0.95) + Math.random() * 0.16);
    if (dead || heavy || left < 0.45) g.audio.play('cry', dead ? 0.75 : 0.5, (n.kind === 'rakshasi' ? 1.55 : 0.92) / Math.sqrt(n.scale) + Math.random() * 0.22);
    else g.audio.play('grunt', dead ? 0.7 : 0.45, (n.kind === 'rakshasi' ? 1.7 : 0.95) / Math.sqrt(n.scale) + Math.random() * 0.2);
    this.slow = B.spin > 2 ? 0.015 : dead || heavy ? 0.11 : 0.055;
    g.cam.shake = Math.max(g.cam.shake ?? 0, heavy ? 0.5 : 0.22);
    g.input.rumble(heavy ? 0.9 : 0.5, heavy ? 130 : 70);
    // Thrown down by a crushing blow or the last one; else he staggers back.
    W.landed(n, kind, heavy, dead, aloft);
    if (spent) { g.finisher.begin(n, dir); return; }
    if (dead || aloft || ((heavy || B.throws || B.lift) && n.scale < 1.7 * size)) {
      const v = B.push * (dead ? 1.15 : 0.9) / Math.sqrt(tough);
      _v.copy(dir).multiplyScalar(v).setY(aloft ? 4.6 : (B.lift ? B.lift / Math.sqrt(Math.max(1, tough)) : heavy ? 2.6 : 2.0));
      if (n.char.ragdoll) { if (aloft) _v.multiplyScalar(B.heavy ? 1.6 : 0.8).setY(B.heavy ? -9 : 4.6); n.char.ragdoll.kick(_v); n.lain = 0; if (dead) n.behave = 'flung'; }
      else n.fling(_v, _p);
      n.char.ragdoll.hurt = { ...at, t: dead ? 1.6 : 9 }; // writhes until he gets up, or is still
      f.state = 'stagger'; f.t = 0.6;
      if (dead) { this.felled++; n.bled = 0; W.finish(n); }
    } else if (!heavy && f.state === 'attack' && Math.random() < (tough > 1.35 ? 0.75 : f.blow && f.blow.t / f.blow.len > 0.30 ? 0.5 : 0.1)) {
      n.push.addScaledVector(dir, 0.4 * B.push / tough); // too big, or too far into his own blow, to be stopped by that
    } else {
      n.push.addScaledVector(dir, B.push / tough);
      f.state = 'stagger';
      f.beaten = (f.beaten ?? 0) + 1;
      // Hurt, he is slow to come back: the worse, the longer.
      f.t = heavy ? 1.0 : n.scale > 1.5 * size ? 0.24 : 0.42 + 0.45 * (1 - left) + (at.part === 'belly' || at.part === 'leg' ? 0.2 : 0);
      f.blow = null;
    }
  }

  /** Frightened out of his wits: he cowers, and cannot lift a hand. */
  cow(n, t, dir, push) {
    const f = this.mind(n);
    if (n.behave === 'flung') return;
    if (n.behave !== 'chase') n.behave = 'chase';
    if (n.scale > 1.55 * this.g.m.size) t *= 0.45;
    f.state = 'cowed'; f.t = t; f.blow = null; f.wince = 0;
    n.push.addScaledVector(dir, push / n.scale);
    n.char.reel.hit(dir, 1.1);
    n.struck = 5; n.full ??= n.hp;
  }

  /** A landing or a stamp that throws back all who stand near. */
  shock(p, k) {
    const g = this.g, r = (2.6 + 2.4 * k) * g.m.size;
    let any = false;
    g.loose?.shock(p, Math.min(1, k), r);
    for (const n of g.cast.list) {
      if (!this.mayHit(n)) continue;
      _d.subVectors(n.pos, p).setY(0);
      const d = _d.length();
      if (d > r || Math.abs(n.pos.y - p.y) > 2 * g.m.size) continue;
      any = true;
      this.strike(n, { heavy: true, harm: 2.4 * (1.2 - d / r), push: 7 * (1.3 - d / r) }, _d.normalize().clone(), g.m.size);
    }
    if (any || g.ev.slam) for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28, v = 4 + 5 * Math.random();
      g.fx.spawn('smoke', p.x + Math.cos(a) * 0.6, p.y + 0.15, p.z + Math.sin(a) * 0.6, Math.cos(a) * v, 0.4, Math.sin(a) * v, 0.9, 0.5 * g.m.size, 2);
    }
  }

  /** What a fighter means to do. */
  mind(n) {
    if (!n.mind) n.mind = { state: 'close', t: 0, cool: 0.6 + Math.random() * 1.2, side: Math.random() < 0.5 ? -1 : 1, blow: null };
    return n.mind;
  }

  /** One fighter's turn. steer(target, speed) walks him there. Returns his gait. */
  think(n, dt, ctx, steer) {
    if (n.pilot && !(this.mind(n).state === 'stagger' && (this.mind(n).t -= dt) > 0)) return n.pilot(dt, ctx, steer) ?? 0;
    const g = this.g, m = g.m, f = this.mind(n), P = ctx.player;
    const dx = P.x - n.pos.x, dz = P.z - n.pos.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz);
    const reach = 1.55 * n.scale + 0.35 * m.size, ring = reach + 1.5 * Math.max(1, n.scale * 0.8);
    const face = (k) => { n.yaw += angleDelta(n.yaw, want) * Math.min(1, dt * k); };
    f.t -= dt; f.cool -= dt;
    let sp = 0;
    const go = (a, v) => { // step without turning away from him
      n.pos.x += Math.sin(a) * v * dt; n.pos.z += Math.cos(a) * v * dt; sp = v;
    };
    const lost = Math.abs(P.y - n.pos.y) > 4 * n.scale + 2;
    if (g.finisher.now) { // they give ground, and watch
      f.blow = null; if (f.state !== 'cowed') f.state = 'close'; f.cool = Math.max(f.cool, 1.2); face(5);
      if (d < 8 * m.size) go(want + Math.PI, 3.4);
      return sp;
    }
    if (ctx.talking || g.failing || this.dead > 0) { f.blow = null; f.state = 'close'; face(4); return 0; }
    switch (f.state) {
      case 'close':
        // Against an archer they do not only run into the arrows: they throw.
        if (g.bow.on && !n.big && !n.gentle && !lost && d > ring * 2 && d < 42) {
          f.spear = (f.spear ?? 1.5 + Math.random() * 4) - dt;
          if (f.spear < 0 && g.cast.list.filter((o) => o.mind?.state === 'throw').length < 2) { f.state = 'throw'; f.blow = { kind: 'thrust', t: 0, len: 1.15, done: false }; this.glint(n); break; }
        }
        // From some way off, with a clear run, one may come at him headlong.
        if (!n.big && !n.gentle && !lost && f.cool < 0 && d > ring * 1.25 && d < ring * 2.6 && this.turns() < (this.at ?? 2) && !(f.rushed > this.now - 5) && Math.random() < dt * (0.4 + (n.skill ?? 0.3))) { f.rushed = this.now; f.rush = 1.1; }
        if (f.rush > 0) {
          f.rush -= dt; face(9); go(want, n.speed * 1.55);
          if (d < reach * 1.25) { f.rush = 0; f.state = 'attack'; f.kind = n.kind === 'rakshasi' ? 'swipe' : 'thrust'; f.twice = false; f.blow = { kind: f.kind, t: 0, len: BLOWS[f.kind].len * 0.9, done: false }; this.glint(n); g.audio.play('grunt', 0.6, 1 / Math.sqrt(n.scale)); }
          break;
        }
        if (d > ring) { const s = steer(P, n.speed * (1 - 0.45 * n.char.pain.limp)); sp = s > ring ? n.speed * (1 - 0.45 * n.char.pain.limp) : 0; } else { f.state = 'circle'; f.t = 0.5; }
        break;
      case 'circle': {
        face(7);
        if (d > ring * 1.6) { f.state = 'close'; break; }
        if (f.t < 0) { f.t = 0.7 + Math.random() * 1.3; if (Math.random() < 0.4) f.side *= -1; }
        // Round him sideways, keeping the length of a spear between them.
        go(want + f.side * 1.57, 1.15);
        const off = d - ring * 0.92;
        if (Math.abs(off) > 0.15) { n.pos.x += Math.sin(want) * clamp(off, -1, 1) * 1.8 * dt; n.pos.z += Math.cos(want) * clamp(off, -1, 1) * 1.8 * dt; }
        const b = m.blow;
        if (b && !f.saw && d < ring * 1.1) {
          f.saw = b;
          const seesIt = Math.abs(angleDelta(m.heading, Math.atan2(-dx, -dz))) < 1.1;
          if (seesIt && Math.random() < (n.skill ?? 0.3)) { f.state = 'guard'; f.t = 0.75; break; }
        }
        if (!b) f.saw = null;
        // They come at his back, and while his arm is busy with somebody else.
        const behind = Math.abs(angleDelta(m.heading, Math.atan2(-dx, -dz))) > 1.3;
        if (b && b.hit.size && !b.hit.has(n)) f.cool -= dt * (behind ? 2.2 : 1.1); else if (behind) f.cool -= dt * 0.6;
        if (f.cool < 0 && !lost && this.turns() < (this.at ?? 2)) {
          f.state = 'attack';
          f.kind = n.kind === 'rakshasi' ? 'swipe' : n.big && Math.random() < 0.5 ? 'hammer' : 'thrust';
          f.blow = { kind: f.kind, t: 0, len: BLOWS[f.kind].len * (n.haste ?? 1), done: false };
          f.twice = !n.gentle && !n.big && Math.random() < 0.15 + (n.skill ?? 0.3) * 0.7;
          this.glint(n);
          if (Math.random() < 0.35 || behind) g.audio.play('grunt', behind ? 0.6 : 0.35, 1.15 / Math.sqrt(n.scale));
        }
        break;
      }
      case 'attack': {
        const b = f.blow, B = BLOWS[b.kind];
        b.t += dt;
        if (b.stop) b.stop.age += dt;
        const u = b.t / b.len;
        if (u < B.hit[0]) { face(6); if (d > reach * 0.9) go(want, Math.min(4.6, (d - reach * 0.85) * 5)); } // comes on as he draws back
        else if (u < B.hit[1]) { go(n.yaw, 3.2 * n.scale * (d > reach * 0.72 ? 1 : 0)); sp = Math.min(sp, 2); }
        if (!b.done && u > (B.hit[0] + B.hit[1]) / 2) {
          b.done = true;
          const a = Math.abs(angleDelta(n.yaw, want));
          if (d < reach * 1.12 + 0.2 && a < (B.stab ? 0.42 : 0.9) && !lost) {
            const home = this.hurt(B.harm * (n.might ?? 1), _d.set(dx / d, 0, dz / d), B, n);
            if (f.blow && !B.stab) b.stop = { k: Math.min(0.62, sweep(B, u, LAG) + 0.1), back: home ? 0.1 : 0.3, age: 0 };
          } else g.audio.play('whip', 0.25, 0.9);
        }
        // Not one thrust but two, the second at once; or a captain's blow the other way.
        if (u >= 0.8 && b.done && f.twice && d < reach * 1.5) { f.twice = false; f.blow = { kind: b.kind, t: 0, len: BLOWS[b.kind].len * (n.haste ?? 1) * 0.78, done: false }; this.glint(n); break; }
        if (u >= 1) { f.blow = null; f.state = 'circle'; f.t = 0.6; f.cool = (0.6 + Math.random() * 1.1) * (n.haste ?? 1); f.side *= Math.random() < 0.5 ? -1 : 1; }
        break;
      }
      case 'throw': {
        const b = f.blow;
        if (!b) { f.state = 'close'; break; }
        b.t += dt; face(8);
        if (!b.done && b.t > 0.62) { b.done = true; shaft(g, (n.char.bones.RightHand?.getWorldPosition(_p) ?? _p.copy(n.pos)).clone().setY(n.pos.y + 1.7 * n.scale), { harm: 6, speed: 27, spread: 0.7, lead: 0.6, big: 1.7 }); }
        if (b.t >= b.len) { f.blow = null; f.state = 'close'; f.spear = 3.5 + Math.random() * 4.5; }
        break;
      }
      case 'cowed':
        // Bent double, hands to his head, giving ground.
        f.wince -= dt;
        if (f.wince < 0) { f.wince = 0.7; n.char.pain.hit(Math.random() < 0.6 ? 'head' : 'belly', f.side > 0 ? 'Left' : 'Right', _d.set(-dx / d, 0, -dz / d), 0.55); }
        if (d < ring * 1.5) go(want + Math.PI, 0.9);
        face(2);
        if (f.t < 0) { f.state = 'circle'; f.t = 0.5; f.cool = 0.6 + Math.random(); }
        break;
      case 'guard': face(8); if (f.t < 0) { f.state = 'circle'; f.t = 0.4; f.cool = Math.min(f.cool, 0.3); } break;
      case 'stagger':
        if (f.t < 0) {
          // Struck twice running, he gets his shaft up and answers at once.
          const wary = f.beaten >= 2; f.beaten = 0;
          f.state = wary ? 'guard' : 'circle'; f.t = wary ? 0.8 : 0.5; f.cool = wary ? 0 : Math.max(f.cool, 0.3 + Math.random() * 0.5);
        }
        break;
    }
    // Not through one another, nor through what stands about.
    for (const o of g.cast.list) {
      if (o === n || o.behave === 'down') continue;
      const ex = n.pos.x - o.pos.x, ez = n.pos.z - o.pos.z, e = Math.hypot(ex, ez) || 0.01, r = 0.62 * (n.scale + o.scale);
      if (e < r) { const k = Math.min(1, dt * 6) * (r - e) / e * 0.5; n.pos.x += ex * k; n.pos.z += ez * k; }
    }
    return sp;
  }

  /** A wink of light on the point as it is drawn back: the moment to step aside is coming. */
  glint(n) {
    const h = n.char.bones.RightHand?.getWorldPosition(_p) ?? _p.copy(n.pos).setY(n.pos.y + 1.4 * n.scale);
    h.y += 0.25 * n.scale;
    for (let i = 0; i < 5; i++) this.g.fx.spawn('spark', h.x, h.y, h.z, (Math.random() - 0.5) * 1.6, Math.random() * 1.6, (Math.random() - 0.5) * 1.6, 0.28, 0.13 * n.scale, 1);
  }

  turns() { let k = 0; for (const n of this.g.cast.list) if (n.mind?.state === 'attack' && n.behave === 'chase') k++; return k; }

  /** How far up or down a fighter must aim. */
  pitch(n) {
    const P = this.g.m, d = Math.hypot(P.pos.x - n.pos.x, P.pos.z - n.pos.z);
    return clamp(Math.atan2(P.pos.y + 1.15 * P.size - n.pos.y - 1.35 * n.scale, Math.max(d, 0.6)), -0.7, 0.7);
  }

  /** Someone's blow comes home on him. */
  hurt(harm, dir, B, by) {
    const g = this.g, m = g.m, c = g.hero.char;
    if (this.dead > 0 || this.dodge > 0 || m.locked || g.dialogue.active || g.failing || g.might.feat) return false;
    // Striking into a thrust turns it aside.
    if (m.blow && m.blow.t / m.blow.len < 0.5 && m.blow.hit.size === 0 && B.stab && Math.random() < 0.75) {
      _p.copy(m.pos).addScaledVector(dir, -0.6 * m.size); _p.y += 1.2 * m.size;
      g.fx.burst('spark', _p, 14, 7, 0.3, 0.1, 1);
      g.audio.play('clang', 0.7, 1.1);
      const f = by.mind; f.state = 'stagger'; f.t = 0.5; f.blow = null;
      by.push.addScaledVector(dir, -3);
      g.might.gain(0.08); g.might.edge = 1.4; g.might.name = 'Turned aside'; g.might.nameT = 1.2;
      return false;
    }
    // (Each time he has fallen in this chapter, the next blows weigh a little less.)
    harm *= Math.max(0.45, 1 - 0.18 * (this.falls ?? 0));
    this.health -= harm;
    g.might.count = 0; g.might.gain(0.03);
    this.calm = 0;
    const at = c ? struck(c, B === BLOWS.hammer ? 'hammer' : B.stab ? 'thrust' : 'swipe', m.heading, dir, m.size, _p) : null;
    if (c) { c.pain.hit(at.part, at.side, dir, 0.45 + harm / 22); }
    if ((!by.gentle || B.stab) && !this.g.bow.blunt) { this.blood.spray(_p, dir, 0.16, Math.sqrt(m.size)); c?.wound?.(_p, dir, 0.06); }
    c?.reel.hit(dir, 0.7);
    m.vel.x += dir.x * B.push; m.vel.z += dir.z * B.push;
    m.stun = B.harm > 13 ? 0.42 : 0.24;
    if (B.harm > 9) m.blow = null;
    g.cam.shake = Math.max(g.cam.shake ?? 0, B.harm > 9 ? 0.7 : 0.4);
    g.hud.hurt(clamp(harm / 14, 0.35, 1));
    g.audio.play('hit', 0.7, 1.15);
    g.audio.play(harm > 13 ? 'cry' : 'grunt', 0.55, 1.12);
    g.input.rumble(0.8, 110);
    this.slow = 0.05;
    if (this.health <= 0) this.die(dir, B);
    return true;
  }

  /** His life is spent: he falls where he stood, and wakes at the last checkpoint. */
  die(dir, B) {
    const g = this.g, m = g.m;
    this.health = 0;
    this.falls = (this.falls ?? 0) + 1;
    this.dead = 0.001;
    m.blow = null; m.locked = true;
    this.slow = 0.35;
    g.hero.char?.fall?.(_v.copy(dir).multiplyScalar(B.push * 0.7).setY(2.2), _p.clone());
    g.audio.play('grunt', 0.9, 0.7);
    g.audio.sting('lose');
    g.hud.fallen(true);
  }

  dying(dt) {
    const g = this.g;
    this.dead += dt;
    this.crowd(dt);
    this.blood.update(dt);
    if (this.dead > 2.6 && !g.failing) {
      g.failing = true;
      g.hud.fadeTo(true);
      setTimeout(() => {
        g.m.locked = false;
        g.story.retry();
        this.reset();
        g.hud.fallen(false);
        g.failing = false;
        g.hud.fadeTo(false);
      }, 800);
    }
  }

  /** The fallen: they knock down those they are thrown against, and bleed. */
  crowd(dt) {
    const g = this.g;
    for (const n of g.cast.list) {
      n.struck = Math.max(0, (n.struck ?? 0) - dt);
      const R = n.char.ragdoll;
      if (!R) continue;
      const v = R.speed ?? 0, h = R.pt.hips.p;
      if (R.touched > 0 && !n.fell) { n.fell = true; g.audio.play('thud', clamp(v / 9, 0.25, 0.8), 1.1 / Math.sqrt(n.scale)); }
      if (n.hp <= 0 && !n.gentle && n.bled === 0 && n.behave === 'down') { n.bled = 1; const p = R.pt.chest.p; this.blood.pool(p.x, p.z, p.y + 0.3, 0.42 * n.scale); }
      // He can shove a body with his feet and his weight.
      const m = g.m;
      if (m.mode === 'ground' && Math.abs(m.pos.y - h.y) < m.size) R.shove(_f.copy(m.pos).setY(m.pos.y + 0.35 * m.size), 0.34 * m.size, m.vel);
      // And the mace drives before it whoever is in its way as he falls.
      const mace = g.hero.char?.mace;
      if (m.blow && mace && !g.hero.char.stowed && h.distanceToSquared(m.pos) < (3 * m.size) ** 2) {
        const w = reachOf(mace, gauge(mace, true));
        R.shove(w.tip, mace.gauge.head * w.k, _v.set(1, 0, 0)); R.shove(_f.copy(w.neck).lerp(w.grip, 0.5), 0.05 * m.size, _v);
      }
    }
  }
}

/** A body's give: struck, it bends the way it was driven and springs back. */
export class Reel {
  constructor() { this.x = new THREE.Vector3(); this.v = new THREE.Vector3(); }
  /** Driven along dir (in the world, level), k about 1 for a hard blow. */
  hit(dir, k) { this.v.x += dir.z * 9 * k; this.v.z -= dir.x * 9 * k; this.v.y += (Math.random() - 0.5) * 9 * k; }
  step(dt) {
    dt = Math.min(dt, 0.033);
    this.v.addScaledVector(this.x, -170 * dt).multiplyScalar(Math.exp(-11 * dt));
    this.x.addScaledVector(this.v, dt);
    const l = this.x.length();
    if (l > 0.85) this.x.multiplyScalar(0.85 / l);
    return l;
  }
}
