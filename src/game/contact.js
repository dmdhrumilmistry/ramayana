// Whatever has a body has weight. People, beasts, the fighters and the fallen
// jostle, stagger, are knocked over or shove one another aside, each by his
// weight and the speed at which they meet. Works on where they stand and how
// fast they go, so it need not know what any of them is about.

import * as THREE from 'three';
import { clamp } from '../core/math.js';

const _n = new THREE.Vector3(), _v = new THREE.Vector3(), _p = new THREE.Vector3();
const BEAST = { cow: 420, elephant: 2600, goat: 38, deer: 60, peacock: 5, swan: 8 }; // kilograms
const FELL = 5.2;   // a man driven faster than this goes down
const GIVE = 0.18;  // how much a body springs back

export class Contact {
  constructor(g) { this.g = g; this.seen = new WeakMap(); this.bodies = []; }

  /** Take note of a body for this frame. */
  body(ref, kind, pos, r, h, mass, o) {
    let b = this.seen.get(ref);
    if (!b) this.seen.set(ref, (b = { ref, was: pos.clone(), v: new THREE.Vector3(), quiet: 0 }));
    Object.assign(b, { kind, pos, r, h, mass, fixed: false, half: 0, sn: 0, cs: 1 }, o);
    // How fast it is going, however it is moved.
    _v.subVectors(pos, b.was).divideScalar(Math.max(this.dt, 1e-3));
    if (_v.lengthSq() < 1600) b.v.lerp(_v, 0.5); else b.v.set(0, 0, 0);
    b.quiet = Math.max(0, b.quiet - this.dt);
    this.bodies.push(b);
    return b;
  }

  update(dt) {
    if (dt <= 0) return;
    const g = this.g, m = g.m, talk = g.dialogue.active, L = this.bodies;
    this.dt = dt; L.length = 0;
    const cam = g.camera.position, about = (p) => p.distanceToSquared(cam) < 3600;
    const talking = talk ? Object.values(g.dialogue.npcs ?? {}) : [];
    if (!g.hero.char?.ragdoll && m.mode !== 'climb' && m.mode !== 'swing') {
      // He is a good deal stronger than his size.
      this.hero = this.body(m, 'hero', m.pos, 0.27 * m.size, 1.8 * m.size, 95 * m.size ** 2.6 + 25, { fixed: talk || m.locked });
      this.hero.v.copy(m.vel);
    } else this.hero = null;
    for (const list of [g.cast.list, g.folk.list]) for (const n of list) {
      if (!about(n.pos) || !n.root.visible || n.behave === 'ride') continue;
      const s = n.scale, R = n.char.ragdoll;
      if (R) { this.body(n, 'fallen', R.pt.hips.p, 0.2 * s, 0.4 * s, 75 * s ** 3, { R }); continue; }
      const still = n.behave === 'sleep' || n.seat || n.clip === 'sit' || n.clip === 'cry' || n.clip === 'kneel' || talking.includes(n);
      // One with a part to play stands his ground: he gives a step, and takes it back.
      const steady = n.talk && !n.o || !n.o && n.hp === undefined;
      if (steady && n.behave === 'idle') { n.post ??= n.pos.clone(); const off = n.pos.distanceTo(n.post); if (off > 0.05 && (!m.pos || m.pos.distanceTo(n.post) > 0.6 * (m.size + s))) n.pos.lerp(n.post, Math.min(1, dt * 1.6)); } else n.post = null;
      this.body(n, 'man', n.pos, 0.27 * s, 1.75 * s, 75 * s ** 3 * (steady ? 14 : 1), { fixed: !!still, n });
    }
    for (const list of g.life.live.values()) for (const a of list) if (about(a.pos)) {
      const s = a.scale, K = a.K;
      this.body(a, 'beast', a.pos, K.body[1] * s, K.leg * 1.5 * s, (BEAST[a.kind] ?? 50) * s ** 3, { half: Math.max(0, K.body[0] - K.body[1]) * s, sn: Math.sin(a.yaw), cs: Math.cos(a.yaw) });
      a.push ??= new THREE.Vector3();
    }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) this.pair(L[i], L[j]);
    for (const b of L) b.was.copy(b.pos);
  }

  pair(a, b) {
    const reach = a.r + b.r + a.half + b.half, dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach || a.pos.y > b.pos.y + b.h || b.pos.y > a.pos.y + a.h) return;
    if (a.kind === 'fallen' || b.kind === 'fallen') return this.fallen(a, b);
    // The nearest points of the two along their backs.
    const fb = b.half ? clamp(dx * b.sn + dz * b.cs, -b.half, b.half) : 0, fa = a.half ? clamp(-(dx - b.sn * fb) * a.sn - (dz - b.cs * fb) * a.cs, -a.half, a.half) : 0;
    _n.set(dx + a.sn * fa - b.sn * fb, 0, dz + a.cs * fa - b.cs * fb);
    const d = _n.length(), want = a.r + b.r;
    if (d >= want) return;
    if (d < 1e-4) _n.set(Math.sin(a.mass), 0, Math.cos(a.mass)); else _n.divideScalar(d);
    const ia = a.fixed ? 0 : 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass, sum = ia + ib;
    if (!sum) return;
    // Apart: the lighter gives way the more.
    const k = Math.min(1, this.dt * 24) * (want - d) / sum;
    this.shift(a, _n, k * ia); this.shift(b, _n, -k * ib);
    // Then each takes his share of the shock.
    const close = -(_v.subVectors(a.v, b.v).dot(_n));
    if (close < 0.35) return;
    const J = close * (1 + GIVE) / sum;
    this.drive(a, _n, J * ia, close, b); this.drive(b, _p.copy(_n).negate(), J * ib, close, a);
  }

  shift(b, n, k) {
    if (!k) return;
    b.pos.x += n.x * k; b.pos.z += n.z * k;
    if (b.kind === 'beast') b.ref.moved = true;
  }

  /** b is given dv metres a second along n by a meeting at that speed. */
  drive(b, n, dv, close, by) {
    if (!dv) return;
    const g = this.g;
    if (b.kind === 'hero') {
      const m = b.ref;
      m.vel.x += n.x * dv; m.vel.z += n.z * dv;
      if (dv > 3.5 && m.stun <= 0) { m.stun = 0.16; g.hero.char?.reel.hit(n, clamp(dv / 9, 0.3, 1)); }
    } else if (b.kind === 'man') {
      const c = b.n;
      // Those who have a part to play keep their feet.
      const steady = c.talk && !c.o || !c.o && c.hp === undefined;
      if (dv > FELL && !steady && c.scale < 1.7 && c.behave !== 'flung') {
        c.meek = !(c.behave === 'chase'); c.hp ??= 3;
        c.fling(_v.copy(n).multiplyScalar(Math.min(dv, 13)).setY(1.2 + dv * 0.16), null);
      } else {
        c.push.addScaledVector(n, Math.min(dv, 6) * 0.8);
        if (b.quiet <= 0 && dv > 0.9) c.char.reel.hit(n, clamp(dv / 6, 0.12, 0.8));
        if (by.kind === 'hero' && c.o && dv > 0.9) { c.behave === 'patrol' && (c.behave = 'idle', c.pause = -1); c.turnTo = Math.atan2(-n.x, -n.z); c.char.act.flash = null; c.char.act.mood = 'wonder'; }
      }
      if (c.mind && dv > 3) { c.mind.state = 'stagger'; c.mind.t = 0.4; c.mind.blow = null; }
    } else {
      const a = b.ref;
      a.push.addScaledVector(n, Math.min(dv, 9));
      if (dv > 1.2 && a.K.shy + 1 && a.state !== 'flee') { a.state = 'flee'; a.fear = 1.8; a.away = Math.atan2(n.x, n.z); if (a.K.call && b.quiet <= 0) g.audio.play(a.K.call, 0.4, a.young ? 1.5 : 1); }
    }
    if (b.quiet <= 0 && close > 2.2) {
      b.quiet = by.quiet = 0.5;
      g.audio.play('thud', clamp(close / 16, 0.12, 0.8), b.mass > 200 || by.mass > 200 ? 0.8 : 1.35);
      if (close > 7) {
        if (b.kind === 'hero' || by.kind === 'hero') { g.cam.shake = Math.max(g.cam.shake ?? 0, 0.3); g.input.rumble(0.5, 80); }
        if (b.kind === 'man' && !b.n.char.ragdoll || by.kind === 'man') g.audio.play('grunt', 0.35, 1.05 + Math.random() * 0.2);
      }
    }
  }

  /** One lies on the ground, or is flying through the air. */
  fallen(a, b) {
    if (a.kind !== 'fallen') [a, b] = [b, a];
    const R = a.R;
    if (b.kind === 'fallen') {
      // Two heaped together do not lie in one another.
      for (const i of ['hips', 'chest', 'head']) for (const j of ['hips', 'chest', 'head']) {
        const p = R.pt[i], q = b.R.pt[j], d = _n.subVectors(p.p, q.p).length(), w = (p.r + q.r) * 1.15;
        if (d >= w || d < 1e-4) continue;
        _n.multiplyScalar((w - d) / d * 0.5 * Math.min(1, this.dt * 20));
        p.p.add(_n); q.p.sub(_n);
        if (w - d > 0.03) { R.still = Math.min(R.still, 0.4); b.R.still = Math.min(b.R.still, 0.4); }
      }
      return;
    }
    // Legs and trunks shoulder him aside; a great beast rolls him before it.
    const n = b.half ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? (i - 1) * b.half : 0;
      _p.set(b.pos.x + b.sn * f, b.pos.y + Math.min(b.r, 0.3 * b.h), b.pos.z + b.cs * f);
      if (R.shove(_p, b.r, b.v) && b.kind === 'man' && !b.fixed && b.quiet <= 0 && (R.speed ?? 0) > 4 && b.n !== a.ref) {
        // Thrown against somebody, he takes him off his balance.
        b.quiet = 0.6;
        _v.subVectors(b.pos, R.pt.hips.p).setY(0).normalize();
        this.drive(b, _v, (R.speed * a.mass) / (a.mass + b.mass) * 0.9, R.speed, a);
      }
    }
  }
}
