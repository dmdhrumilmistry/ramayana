// The last blow. A captain, or the last of a company, is not simply struck
// down: he is left swaying on his feet for a few breaths, and the player says
// how it ends. Then it is filmed: the blow, the instant it lands seen from
// three sides while the world stands still, and the fall. An arrow that ends
// a fight is followed to its mark in the same way.

import * as THREE from 'three';
import { smoothstep } from '../core/math.js';
import { BLOWS } from './combat.js';
import { bowshot } from './scenes.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (k) => smoothstep(0, 1, k);
const mix = (a, b, k) => a + (b - a) * k;
const WAIT = 3.6, STILL = 1.15;

/** Another shot, for any film: what is struck at `at()`, from three sides, all but frozen. */
export function threeSides(g, { at, dir, size = 1, hit = null, title = '' }) {
  const F = g.finisher; let t0 = 0, was = -1;
  const flat = dir.clone().setY(0); if (flat.lengthSq() < 1e-4) flat.set(0, 0, 1); flat.normalize();
  const side = V(flat.z, 0, -flat.x), eye = V();
  // From the side, close; from below and before him; from behind the blow, wider.
  const sides = [[2.3, 0.5, 0.15, 40], [-1.2, 1.9, -0.75, 46], [2.2, -2.5, 1.1, 46]];
  const age = () => F.clock - t0;
  return {
    t: 60,
    start: () => { t0 = F.clock; was = -1; hit?.(); g.combat.slow = 0; g.might.hold(STILL, 0.035); if (title) g.hud.finale({ title, small: true }); },
    until: () => age() > STILL,
    cam: () => {
      const q = age(), i = Math.min(2, Math.floor(q / (STILL / 3))), [w, f, u, fov] = sides[i], k = (q - i * STILL / 3) / (STILL / 3), c = at();
      if (i !== was) {
        was = i;
        if (g.film.now) g.film.now.lens.cut = true;
        g.audio.play(i ? 'thud' : 'strike', i ? 0.8 : 1, i ? 0.62 - 0.12 * i : 0.55);
        g.input.rumble(1, 90);
      }
      eye.copy(c).addScaledVector(side, w * size * (1 - 0.1 * k)).addScaledVector(flat, f * size * (1 - 0.1 * k)); eye.y += u * size;
      // A wall behind him: from the other side of it.
      const d = V().subVectors(eye, c), L = d.length(); d.divideScalar(L);
      const wall = g.world.collider.raycast(c.x, c.y + 0.1, c.z, d.x, d.y, d.z, L);
      if (wall) eye.copy(c).addScaledVector(d, Math.max(0.9 * size, (wall.t ?? L) - 0.35));
      return { pos: eye.clone(), look: c, fov: fov - 4 * k, blur: 0.5 };
    },
  };
}

const MOVES = {
  sky: { key: 'act', kbd: 'F', name: 'Thrown to the sky' },
  fall: { key: 'heavy', kbd: 'G', name: 'The falling mountain' },
  whirl: { key: 'jump', kbd: 'Space', name: 'The whirlwind' },
  plain: { name: 'The mace of the Wind’s son' },
};

export class Finisher {
  constructor(g) { this.g = g; this.clock = 0; this.rest = 0; this.now = null; }

  /** Is this a death worth a film? by: 'mace' or 'bow'. */
  takes(n, by) {
    const g = this.g, m = g.m, C = g.combat;
    if (this.now || g.film.on || g.dialogue.active || g.failing || C.dead > 0 || g.might.feat || g.cam.cinematic) return false;
    if (n.gentle || n.foeman || n.spare || n.peace || (n.veiled && by === 'mace') || n.char.ragdoll || n.hung || !g.cast.list.includes(n)) return false;
    const last = !C.foes().some((o) => o !== n) && !g.cast.list.some((o) => C.aloft(o));
    if (!(n.name && (n.big || n === C.boss)) && !(last && this.rest <= 0)) return false;
    if (by === 'mace') return m.mode === 'ground' && !m.locked && !m.scaling && m.wade < 0.3 && !!g.hero.char?.mace && n.pos.distanceTo(m.pos) < 3.2 * m.size + 1.6 * n.scale && Math.abs(n.pos.y - m.pos.y) < 1.2 * m.size;
    return true;
  }

  // ------------------------------------------------------------ on his last legs
  begin(n, dir) {
    const g = this.g, m = g.m;
    this.now = { n, t: 0, dir: dir.clone().setY(0).normalize(), pilot: n.pilot, size: m.sizeTarget, sway: 0, can: this.room(n) };
    n.hp = 0.01; n.peace = true; n.pilot = () => 0; n.push.set(0, 0, 0);
    if (n.mind) { n.mind.blow = null; n.mind.state = 'close'; }
    m.locked = true; m.blow = null; m.slam = false; m.eager = 0; m.asked.length = 0; m.vel.set(0, 0, 0);
    // His men shrink back from it.
    for (const o of g.combat.foes()) if (o !== n) { const d = V().subVectors(o.pos, m.pos).setY(0); if (d.length() < 16 * m.size) g.combat.cow(o, 4.5, d.normalize(), 7); }
    g.audio.play('bell', 1, 0.5); g.audio.play('roar', 0.35, 0.7);
    const s = m.size, S = Math.max(s, n.scale), mid = m.pos.clone().lerp(n.pos, 0.5), a = V(n.pos.x - m.pos.x, 0, n.pos.z - m.pos.z).normalize();
    if (!g.world.collider.raycast(m.pos.x, m.pos.y + s, m.pos.z, -a.x, 0, -a.z, 1.4 * s)) { const x = n.pos.x - a.x * (1.9 * s + 0.5 * n.scale), z = n.pos.z - a.z * (1.9 * s + 0.5 * n.scale), y = m.groundAt(x, z, m.pos.y + s); if (Math.abs(y - m.pos.y) < 0.5 * s) m.pos.set(x, y, z); }
    m.heading = Math.atan2(a.x, a.z); n.yaw = m.heading + Math.PI;
    const w = this.clear(mid.clone().setY(mid.y + 1.1 * S), V(a.z, 0, -a.x), 4.6 * S);
    this.lens = g.cam.cinematic = { pos: mid.clone().addScaledVector(w, 4.4 * S).setY(mid.y + 0.75 * S), look: mid.clone().setY(mid.y + 1.12 * S), rate: 9999, fov: 46, cut: true, push: 0.3 * S, blur: 0.4 };
    const y = m.groundAt(this.lens.pos.x, this.lens.pos.z, this.lens.pos.y + 1) + 0.35; if (this.lens.pos.y < y) this.lens.pos.y = y;
  }

  /** The side, along d or against it, with more room for the lens. */
  clear(p, d, far) {
    const t = (k) => this.g.world.collider.raycast(p.x, p.y, p.z, d.x * k, 0, d.z * k, far)?.t ?? far;
    return t(1) >= t(-1) - 0.1 ? d.clone() : d.clone().negate();
  }

  /** Which ways of ending it there is room for. */
  room(n) {
    const g = this.g, m = g.m, C = g.world.collider, s = m.size, p = n.pos, heavy = n.scale > 1.9 * s;
    const over = (x, z) => !C.raycast(x, p.y + 2.1 * n.scale, z, 0, 1, 0, 11 * s);
    const high = over(p.x, p.z) && over(m.pos.x, m.pos.z);
    let wide = !heavy;
    for (let i = 0; i < 12 && wide; i++) { const a = i * 0.5236; if (C.raycast(m.pos.x, m.pos.y + 1.1 * s, m.pos.z, Math.sin(a), 0, Math.cos(a), 3 * s)) wide = false; }
    return { sky: high && !heavy, fall: high, whirl: wide };
  }

  update(dt, real) {
    this.clock += real; this.rest = Math.max(0, this.rest - real);
    const N = this.now, g = this.g, m = g.m;
    if (!N || N.filmed) return;
    if (g.dialogue.active || g.failing || g.film.on || !g.cast.list.includes(N.n)) { this.stop(); return; }
    N.t += real;
    g.combat.dodge = Math.max(g.combat.dodge, 0.3);
    g.might.hold(0.2, 0.6);
    // He sways; now one knee gives, now the other.
    const n = N.n, c = n.char;
    c.pain.worn = 1; n.knees = 0.22 + 0.1 * Math.sin(N.t * 2.6); c.act.flash = 'pain';
    if ((N.sway -= real) < 0) { N.sway = 0.55; c.reel.hit(V(Math.sin(N.t * 9), 0, Math.cos(N.t * 7)).normalize(), 0.3); }
    g.hud.finale({ title: 'He can barely stand', ways: this.ways(N), left: 1 - N.t / WAIT });
    if (N.t > 0.55) for (const k of ['sky', 'fall', 'whirl']) if (g.pressed[MOVES[k].key]) { for (const b of ['act', 'heavy', 'jump']) g.pressed[b] = false; this.perform(N.can[k] ? k : 'plain'); return; }
    if (N.t > WAIT) this.sink();
  }

  ways(N) { const L = ['sky', 'fall', 'whirl'].filter((k) => N.can[k]); return L.length ? L.map((k) => [MOVES[k].kbd, MOVES[k].name]) : [['F', MOVES.plain.name]]; }

  /** Nobody raised a hand: his knees give, and he goes down by himself. */
  sink() {
    const N = this.now, n = N.n, g = this.g;
    this.kill(n, N.dir, 0.4); n.fling(N.dir.clone().multiplyScalar(0.8).setY(0.2), null);
    g.might.hold(0.9, 0.35); g.audio.play('cry', 0.5, 0.8 / Math.sqrt(n.scale));
    this.stop();
  }

  /** All that his death means to the fight. */
  kill(n, dir, blood = 1) {
    const g = this.g, C = g.combat, at = this.chest(n);
    if (n.hp <= 0) return;
    n.hp = 0; n.peace = false; n.pilot = this.now?.pilot; n.knees = 0; n.bled = 0; n.struck = 5; C.felled++;
    C.blood.spray(at, dir, blood, Math.sqrt(n.scale)); n.char.wound(at, dir, 0.17);
    g.might.landed(n, 'smash', true, true, false);
  }

  chest(n) { return n.char.ragdoll ? n.char.ragdoll.pt.chest.p.clone() : n.char.bones.Spine2.getWorldPosition(V()); }

  /** Let go of everything, wherever it had got to. */
  stop() {
    const N = this.now, g = this.g, m = g.m;
    this.now = null; this.rest = 45;
    g.hud.finale(null);
    if (!N) return;
    if (N.n.hp > 0) { N.n.peace = false; N.n.pilot = N.pilot; N.n.knees = 0; }
    m.sizeTarget = N.size; m.blow = null; m.asked.length = 0; m.eager = 0;
    if (g.cam.cinematic === this.lens) { g.cam.cinematic = null; g.cam.cut = true; }
    if (!g.film.on) m.locked = false;
    this.lens = null;
  }

  // ------------------------------------------------------------ the end of it
  perform(kind) {
    const N = this.now, g = this.g, m = g.m, n = N.n, s = m.size, y0 = m.pos.y;
    N.filmed = true;
    const dir = V(n.pos.x - m.pos.x, 0, n.pos.z - m.pos.z).normalize(), side = this.clear(n.pos.clone().setY(n.pos.y + 1.2 * s), V(dir.z, 0, -dir.x), 6 * s), S = Math.max(s, 0.85 * n.scale);
    const gy = (p) => m.groundAt(p.x, p.z, p.y + 1), chest = () => this.chest(n), title = MOVES[kind].name;
    const swing = (k, t = 0, len = BLOWS[k].len) => { m.blow = { kind: k, t, len, was: 9, hit: new Set(g.cast.list) }; };
    const run = (dt) => { if (m.blow && m.blow.kind) m.blow.t = Math.min(m.blow.len * 0.999, m.blow.t + dt); };
    const stand = (p) => { m.pos.set(p.x, gy(p), p.z); m.vel.set(0, 0, 0); m.setMode('ground'); };
    const crash = (p, k = 1) => {
      g.cam.shake = 1.2 * k; g.audio.play('thud', 1, 0.42); g.audio.play('strike', 0.6, 0.4); g.input.rumble(1, 220); g.loose?.shock(p, k, 7 * s);
      for (let i = 0; i < 70 * k; i++) { const a = Math.random() * 6.28, v = (3 + 10 * Math.random()) * s; g.fx.spawn(i % 3 ? 'dust' : 'smoke', p.x + Math.cos(a) * 0.5 * s, p.y + 0.15, p.z + Math.sin(a) * 0.5 * s, Math.cos(a) * v, (0.5 + 2.5 * Math.random()) * s, Math.sin(a) * v, 1.2, (0.4 + 0.4 * Math.random()) * s, 1.8); }
      for (let i = 0; i < 26 * k; i++) { const a = Math.random() * 6.28, v = 2 + 5 * Math.random(); g.fx.spawn('spark', p.x, p.y + 0.2, p.z, Math.cos(a) * v, 3 + 5 * Math.random(), Math.sin(a) * v, 0.7, 0.05 * s); }
    };
    // Last of all: him, and what lies before him.
    const after = (t = 1.7) => ({
      t, start: () => { g.might.time = null; m.blow = null; m.sizeTarget = N.size; const h = chest(); if (Math.hypot(h.x - m.pos.x, h.z - m.pos.z) > 1) m.heading = Math.atan2(h.x - m.pos.x, h.z - m.pos.z); g.audio.play('conch', 0.55, 1); g.hud.finale({ title }); },
      cam: (k) => { const h = n.pos, a = V(m.pos.x - h.x, 0, m.pos.z - h.z); const L = Math.max(0.1, a.length()); a.divideScalar(L); const w = V(a.z, 0, -a.x).multiplyScalar(side.dot(V(a.z, 0, -a.x)) < 0 ? -1 : 1);
        return { pos: m.pos.clone().addScaledVector(a, -2.5 * s).addScaledVector(w, (1.7 - 0.5 * k) * s).setY(m.pos.y + (0.7 + 0.25 * k) * s), look: m.pos.clone().setY(m.pos.y + 1.25 * s), fov: 44 - 3 * k, blur: 0.4 }; },
    });
    const home = (o) => threeSides(g, { at: chest, dir, size: S, ...o });
    const shots = {
      // Struck up off the ground, followed, and struck down out of the sky.
      sky: () => {
        const p0 = n.pos.clone(), hs = V();
        return [
          { t: 1, start: () => { stand(p0.clone().addScaledVector(dir, -(1.25 * s + 0.3 * n.scale))); m.heading = Math.atan2(dir.x, dir.z); swing('rise'); g.audio.play('whip', 0.8, 0.5); }, each: (_, k, dt) => run(dt), until: () => m.blow && m.blow.t / m.blow.len > 0.47,
            cam: (k) => ({ pos: p0.clone().addScaledVector(side, 2.9 * S).addScaledVector(dir, 0.9 * S).setY(p0.y + 0.45 * S), look: p0.clone().addScaledVector(dir, -0.6 * s).setY(p0.y + 1.25 * S), fov: 50 }) },
          { t: 0.72, start: () => { g.combat.blood.spray(chest(), dir, 0.6, Math.sqrt(n.scale)); n.fling(dir.clone().multiplyScalar(1.1).setY(12.5 * Math.sqrt(s) * Math.pow(n.scale, 0.25)), null); g.audio.play('hit', 1, 0.6); g.audio.play('cry', 0.7, 0.9 / Math.sqrt(n.scale)); g.cam.shake = 0.8; g.might.hold(0.3, 0.15); },
            each: (_, k, dt) => { run(dt); if (k > 0.25) { const c = chest(), q = ease((k - 0.25) / 0.75); m.setMode('air'); m.vel.set(0, 9, 0); m.pos.set(mix(m.pos.x, c.x - dir.x * 1.15 * s, q), mix(y0, c.y - 0.75 * s, q), mix(m.pos.z, c.z - dir.z * 1.15 * s, q)); if (k < 0.32) g.might.ring(p0, 14, 9); } },
            cam: () => ({ pos: p0.clone().addScaledVector(side, 1.6 * S).addScaledVector(dir, 1.4 * S).setY(p0.y + 9.2 * s), look: chest(), fov: 54 }) },
          { t: 0.6, start: () => { swing('smash'); g.audio.play('whip', 1, 0.42); hs.copy(chest()); }, until: () => m.blow && m.blow.t / m.blow.len > 0.5,
            each: (_, k, dt) => { run(dt); const c = chest(); m.setMode('air'); m.vel.set(0, 1, 0); m.pos.set(c.x - dir.x * 1.15 * s, c.y - 0.55 * s, c.z - dir.z * 1.15 * s); },
            cam: (k) => { const c = chest(); return { pos: c.clone().addScaledVector(side, 4.4 * S).addScaledVector(dir, 0.8 * S).setY(c.y - 0.9 * S), look: c.clone().addScaledVector(dir, -0.5 * s).setY(c.y + 0.35 * s), fov: 48 }; } },
          home({ title, hit: () => { this.kill(n, dir); n.char.ragdoll?.kick(dir.clone().multiplyScalar(4).setY(-23 * Math.sqrt(s))); g.audio.play('hit', 1, 0.5); g.cam.shake = 1; } }),
          { t: 1.3, until: () => N.down, each: () => { m.vel.y = Math.min(m.vel.y, -4); if (!N.down && n.char.ragdoll?.touched > 0) { N.down = true; crash(n.pos); } },
            cam: () => { const c = chest(), q = p0.clone().addScaledVector(dir, 1.4); return { pos: q.clone().addScaledVector(side, 5.6 * S).setY(gy(q) + 0.6 * S), look: V(c.x, mix(c.y, gy(q) + 0.8, 0.4), c.z), fov: 56 }; }, end: () => { if (!N.down) { N.down = true; crash(n.pos); } } },
          { t: 0.9, start: () => g.might.hold(0.7, 0.3), each: () => { if (m.mode === 'air') m.vel.y = Math.min(m.vel.y, -16); },
            cam: (k) => { const q = n.pos; return { pos: q.clone().addScaledVector(side, (4.6 - k) * S).addScaledVector(dir, 1.6 * S).setY(q.y + 0.5 * S), look: q.clone().setY(q.y + 0.7 * S), fov: 48 }; }, end: () => { if (m.mode === 'air') stand(m.pos); } },
          after(),
        ];
      },
      // Straight up out of sight, and down on him with the weight of a hill.
      fall: () => {
        const p0 = n.pos.clone(), h0 = m.pos.clone(), top = 9.5 * s, stop = () => p0.clone().addScaledVector(dir, -(1.0 * s + 0.35 * n.scale));
        return [
          { t: 0.75, start: () => { m.heading = Math.atan2(dir.x, dir.z); g.audio.play('roar', 0.8, 0.9); },
            each: (_, k) => { m.charge = k < 0.35 ? k / 0.35 : 0; if (k > 0.4) { if (!N.up) { N.up = true; g.might.ring(h0, 26, 12); g.audio.play('thud', 0.9, 0.7); g.cam.shake = 0.6; } m.setMode('air'); m.vel.set(0, 24, 0); m.pos.set(h0.x, h0.y + top * Math.pow((k - 0.4) / 0.6, 1.3), h0.z); } },
            cam: () => ({ pos: p0.clone().addScaledVector(dir, 2.6 * S).addScaledVector(side, 1.3 * S).setY(p0.y + 0.6 * S), look: V(h0.x, Math.min(m.pos.y, h0.y + 3 * s) + 1.3 * s, h0.z), fov: 54 }) },
          { t: 0.6, start: () => { m.charge = 0; m.sizeTarget = N.size * 1.35; swing('smash', 0.12, 9); g.audio.play('whip', 0.8, 0.35); }, each: (_, k) => { const q = stop(); m.setMode('air'); m.vel.set(0, 0, 0); m.pos.set(mix(h0.x, q.x, ease(k)), h0.y + top - 0.8 * k * k * s, mix(h0.z, q.z, ease(k))); g.might.hold(0.15, 0.6); },
            cam: (k) => ({ pos: m.pos.clone().addScaledVector(dir, -2.9 * s).addScaledVector(side, 1.1 * s).setY(m.pos.y + (5.0 - 0.4 * k) * s), look: p0.clone().lerp(m.pos, 0.55), fov: 58, solid: false }) },
          { t: 0.34, start: () => { const q = stop(); m.pos.x = q.x; m.pos.z = q.z; }, each: (_, k) => { const y1 = gy(stop()); m.setMode('air'); m.vel.set(0, -30, 0); m.pos.y = mix(h0.y + top * 0.92, y1 + 0.1 * s, k * k); m.blow && (m.blow.t = mix(0.12, 0.3, k)); for (let i = 0; i < 3; i++) g.fx.spawn('ember', m.pos.x + (Math.random() - 0.5) * s, m.pos.y + (1 + Math.random()) * s, m.pos.z + (Math.random() - 0.5) * s, 0, 3, 0, 0.4, 0.06 * s); },
            cam: () => ({ pos: p0.clone().addScaledVector(side, 3.6 * S).addScaledVector(dir, 1.7 * S).setY(p0.y + 0.4 * S), look: V(mix(p0.x, m.pos.x, 0.5), mix(p0.y + 1.2 * S, m.pos.y + s, 0.62), mix(p0.z, m.pos.z, 0.5)), fov: 58 }) },
          home({ at: () => chest().addScaledVector(dir, -0.45 * s).add(V(0, 0.35 * s, 0)), size: 1.6 * S, title, hit: () => { stand(stop()); m.size = m.sizeTarget; m.heading = Math.atan2(dir.x, dir.z); swing('smash', 0.36); this.kill(n, dir); n.fling(dir.clone().multiplyScalar(2.2).setY(-9), chest()); g.flash = 0.35; crash(n.pos, 1.3); g.audio.play('hit', 1, 0.45); } }),
          { t: 1.1, start: () => { g.might.hold(1.1, 0.3); crash(n.pos, 0.6); }, each: (_, k, dt) => run(dt),
            cam: (k) => { const q = n.pos, a = 0.5 * k, w = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(dir, Math.sin(a) + 0.3); return { pos: q.clone().addScaledVector(w, 5.2 * S).setY(q.y + 1.5 * S), look: q.clone().setY(q.y + 0.9 * S), fov: 50 }; } },
          after(),
        ];
      },
      // Caught on the mace, carried round and round, and let go.
      whirl: () => {
        const tip = V(), neck = V(), h0 = m.pos.clone(), len = 2.5;
        // (A frame ahead: he is drawn where he was put the frame before.)
        const hook = (dt = 0) => { const R = n.char.ragdoll, b = m.blow; if (!R || !b) return; g.combat.weapon(b, BLOWS.storm, Math.min(1, (b.t + dt) / b.len), 0, neck, tip); const d = V().subVectors(tip, m.pos).setY(0).normalize(); const p = R.pt.hips, to = m.pos.clone().addScaledVector(d, 1.75 * s).setY(m.pos.y + 1.25 * s), by = V().subVectors(to, p.p); for (const [k, q] of Object.entries(R.pt)) { const w = /Ha|Fo|El|Kn|head/.test(k) ? 0.82 : 1; q.p.addScaledVector(by, w); q.o.copy(q.p); } R.touched = 0; R.still = 0; n.lain = 0; };
        return [
          { t: len * 0.86, start: () => { m.heading = Math.atan2(dir.x, dir.z); swing('storm', len * 0.03, len); n.fling(dir.clone().setY(3), null); hook(); g.audio.play('hit', 1, 0.6); g.audio.play('roar', 0.7, 1.05); },
            each: (_, k, dt) => { run(dt); hook(dt); if ((N.beat = (N.beat ?? 0) + dt * (4 + 6 * k)) > 1) { N.beat = 0; g.audio.play('whip', 0.7, 0.5 + 0.35 * k); }
              for (let i = 0, c = Math.floor(dt * 220 + Math.random()); i < c; i++) { const a = Math.random() * 6.28, r = (1.3 + 2 * Math.random()) * s; g.fx.spawn('dust', h0.x + Math.cos(a) * r, h0.y + 0.1 + Math.random() * 1.6 * s, h0.z + Math.sin(a) * r, Math.sin(a) * 13 * s, 2, -Math.cos(a) * 13 * s, 0.35, (0.2 + 0.25 * Math.random()) * s, 1.2); } },
            cam: (k) => ({ pos: h0.clone().addScaledVector(side, (5.4 - 1.1 * k) * s).addScaledVector(dir, 1.5 * s).setY(h0.y + (0.9 + 1.3 * k) * s), look: h0.clone().setY(h0.y + 1.2 * s), fov: 52 }) },
          home({ title, hit: () => { this.kill(n, dir); const c = chest(), to = h0.clone().addScaledVector(dir, 1.9 * s).setY(c.y); const by = to.sub(c), R = n.char.ragdoll; if (R) { for (const q of Object.values(R.pt)) { q.p.add(by); } R.kick(dir.clone().multiplyScalar(17 * Math.sqrt(s)).setY(6.5)); } m.blow = null; m.heading = Math.atan2(dir.x, dir.z); swing('lunge', BLOWS.lunge.len * 0.52); g.audio.play('cry', 1, 0.95 / Math.sqrt(n.scale)); g.cam.shake = 1; } }),
          { t: 1.9, until: () => N.down, each: (_, k, dt) => { run(dt); if (!N.down && n.char.ragdoll?.touched > 0) { N.down = true; crash(n.pos, 0.8); } },
            cam: (k) => { const c = chest(); return { pos: h0.clone().addScaledVector(dir, -2.6 * s).addScaledVector(side, 1.3 * s).setY(h0.y + 1.9 * s), look: h0.clone().addScaledVector(dir, 4).lerp(c, 0.8), fov: 52 - 14 * k }; } },
          { t: 0.8, start: () => g.might.hold(0.5, 0.4), cam: (k) => { const q = n.pos; return { pos: q.clone().addScaledVector(side, (4.2 - k) * S).addScaledVector(dir, 1.5 * S).setY(q.y + 0.7 * S), look: q.clone().setY(q.y + 0.4 * S), fov: 48 }; } },
          after(),
        ];
      },
      // No room for any of that: one blow, with all of him behind it.
      plain: () => {
        const p0 = n.pos.clone();
        return [
          { t: 1, start: () => { stand(p0.clone().addScaledVector(dir, -(1.2 * s + 0.35 * n.scale))); m.heading = Math.atan2(dir.x, dir.z); swing('lunge', 0, 0.8); g.audio.play('whip', 0.9, 0.42); g.audio.play('grunt', 0.8, 0.8); }, each: (_, k, dt) => run(dt), until: () => m.blow && m.blow.t / m.blow.len > 0.49,
            cam: (k) => ({ pos: m.pos.clone().addScaledVector(dir, 1.9 * s).addScaledVector(side, 2.2 * S).setY(m.pos.y + 0.9 * S), look: m.pos.clone().addScaledVector(dir, 0.6 * s).setY(m.pos.y + 1.35 * s), fov: 46 }) },
          home({ title, hit: () => { this.kill(n, dir); n.fling(dir.clone().multiplyScalar(13 / Math.sqrt(Math.max(1, n.scale / s))).setY(3.4), chest()); g.audio.play('hit', 1, 0.5); g.audio.play('cry', 0.9, 0.9 / Math.sqrt(n.scale)); g.cam.shake = 1; } }),
          { t: 1.1, start: () => g.might.hold(0.8, 0.35), each: (_, k, dt) => { run(dt); if (!N.down && n.char.ragdoll?.touched > 0) { N.down = true; crash(n.pos, 0.6); } },
            cam: () => { const c = chest(); return { pos: p0.clone().addScaledVector(side, 3.4 * S).addScaledVector(dir, -0.4 * S).setY(p0.y + 1.0 * S), look: c, fov: 52 }; } },
          after(1.5),
        ];
      },
    };
    g.cam.cinematic = null; this.lens = null;
    g.hud.finale(null);
    g.film.play(shots[kind](), () => {
      this.kill(n, dir); if (!n.char.ragdoll) n.fling(dir.clone().multiplyScalar(3).setY(1), null);
      n.char.ragdoll.hurt = null;
      if (m.mode === 'air') stand(m.pos);
      m.charge = 0; g.might.time = null; this.stop(); m.size = m.sizeTarget;
    }, { who: [n], firm: true });
  }

  // ------------------------------------------------------------ the last arrow
  /** B: the arrow's blow. strike(dir, at) is what it does when it is home. */
  arrow(n, archer, strike, done, { holy = false } = {}) {
    const g = this.g;
    this.now = { n, filmed: true, size: g.m.sizeTarget, pilot: n.pilot };
    n.veiled = false; // whoever hid is seen now
    n.pilot = () => 0; if (n.mind) { n.mind.blow = null; n.mind.state = 'close'; } n.push.set(0, 0, 0);
    for (const o of g.combat.foes()) if (o !== n && o.pos.distanceTo(n.pos) < 12) g.combat.cow(o, 4, V().subVectors(o.pos, n.pos).setY(0).normalize(), 5);
    bowshot(g, archer, g.bow.chest(n), (dir, p) => { n.pilot = this.now?.pilot; strike(dir, p); g.combat.slow = 0; }, () => { g.might.time = null; this.stop(); done?.(); },
      { holy, big: 1.5, tall: Math.max(1, 0.85 * n.scale), chase: () => g.bow.chest(n), brisk: true, last: n });
  }
}
