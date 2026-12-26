// What a fight builds up to. Blows that land one after another are counted;
// each fills him with the strength of his father, the wind. Half full, he can
// let out the roar that Laṅkā remembered; full, he becomes the storm. A step
// aside at the last instant holds the world still for a moment, and the last
// enemy of a company falls slowly, where the lens can see it.

import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../core/math.js';
import { BLOWS } from './combat.js';

const _d = new THREE.Vector3(), _p = new THREE.Vector3();
const PRAISE = [[25, 'Son of the wind!'], [18, 'Unstoppable'], [12, 'Mighty'], [7, 'Fierce'], [4, 'Well struck']];
const TITLES = { turn: 'Full turn', rise: 'Rising mace', whirl: 'Whirling mace', quake: 'Earth-shaker', lunge: 'Charge', slam: 'Falling mountain', smash: '' };

export class Might {
  constructor(g) {
    this.g = g;
    this.full = 0.25;     // 0..1
    this.count = 0; this.left = 0; // blows in a row, and how long until they are forgotten
    this.best = 0;
    this.name = '';       // the move just made
    this.feat = null;     // the great move under way
    this.time = null;     // { left, k }: the world slowed to k
    this.edge = 0;        // for a moment after a perfect step his next blow is worth two
    this.film = null;
  }

  reset() { this.count = 0; this.left = 0; this.edge = 0; this.time = null; this.over(); }

  /** How fast the world runs now. real: seconds of the player's own time. */
  pace(real) {
    if (!this.time) return 1;
    this.time.left -= real;
    if (this.time.left <= 0) { this.time = null; return 1; }
    return this.time.k + (1 - this.time.k) * smoothstep(0.18, 0, this.time.left);
  }
  hold(left, k) { if (!this.time || this.time.k > k || this.time.left < left) this.time = { left, k }; }

  /** A blow has landed on n. */
  landed(n, kind, heavy, dead, juggled) {
    this.count++; this.left = 2.6;
    this.best = Math.max(this.best, this.count);
    if (!this.feat) this.gain((heavy ? 0.055 : 0.035) + (dead ? 0.06 : 0) + (juggled ? 0.05 : 0) + Math.min(0.03, this.count * 0.002));
    if (juggled) this.name = 'In the air';
  }

  gain(k) {
    const was = this.full;
    this.full = clamp(this.full + k, 0, 1);
    if (was < 1 && this.full >= 1) this.g.audio.play('bell', 0.7, 1.5);
    else if (was < 0.5 && this.full >= 0.5) this.g.audio.play('bell', 0.45, 1);
  }

  /** A move was begun: its name is shown if it has one. */
  began(kind) { this.name = TITLES[kind] ?? ''; this.nameT = 1.5; }

  get praise() { return PRAISE.find(([n]) => this.count >= n)?.[1] ?? ''; }

  /** He stepped aside. Was a blow on its way to him that instant? */
  stepped() {
    const g = this.g, m = g.m;
    for (const n of g.combat.foes()) {
      const b = n.mind?.blow;
      if (!b || b.done) continue;
      const B = BLOWS[b.kind], u = b.t / b.len, d = n.pos.distanceTo(m.pos);
      if (u < B.hit[0] - 0.24 || d > 2.6 * n.scale + 1.6 * m.size) continue;
      this.hold(0.95, 0.22);
      this.edge = 2.4;
      this.gain(0.16);
      this.name = 'Like the wind'; this.nameT = 1.5;
      g.audio.play('bell', 0.5, 2);
      _p.set(m.pos.x, m.pos.y + m.size, m.pos.z);
      g.fx.burst('spark', _p, 18, 6, 0.5, 0.08 * m.size, 1);
      return;
    }
  }

  /** May he let it out now? */
  ready() {
    const m = this.g.m;
    if (this.feat || m.locked || this.g.dialogue.active || this.g.combat.dead > 0 || m.mode !== 'ground' || m.scaling) return null;
    return this.full >= 1 ? 'storm' : this.full >= 0.5 ? 'roar' : null;
  }

  begin(kind) {
    const g = this.g, m = g.m;
    this.feat = { kind, t: 0, size: m.sizeTarget, yaw: m.heading, step: 0 };
    this.full = kind === 'storm' ? 0 : this.full - 0.5;
    m.feat = kind; m.blow = null; m.eager = 0; m.vel.x = m.vel.z = 0;
    this.name = kind === 'storm' ? 'The storm of Vāyu' : 'The roar of Hanumān'; this.nameT = 3;
    g.audio.play('roar', 1, kind === 'storm' ? 0.8 : 0.95);
    g.input.rumble(1, 300);
    this.shot(kind === 'storm' ? 'face' : 'roar');
  }

  /** The end of it, however it comes. */
  over() {
    const g = this.g, f = this.feat;
    if (f) { g.m.sizeTarget = f.size; if (g.m.blow?.kind === 'storm') g.m.blow = null; }
    this.feat = null; g.m.feat = null;
    this.cutBack();
  }

  cutBack() { if (this.film && this.g.cam.cinematic === this.film) { this.g.cam.cinematic = null; this.g.cam.cut = true; } this.film = null; }

  /** The lens, for a moment, where it can best see him. */
  shot(kind, at = null) {
    const g = this.g, m = g.m, s = m.size;
    if (g.cam.cinematic && g.cam.cinematic !== this.film) return;
    const c = new THREE.Vector3(m.pos.x, m.pos.y + 1.35 * s, m.pos.z), eye = new THREE.Vector3();
    const ways = kind === 'face' ? [[0.45, 2.1, -0.65], [-0.45, 2.1, -0.65], [0.1, 2.3, -0.4], [0.9, 2.2, -0.5], [-0.9, 2.2, -0.5], [0.2, 2.6, 0.9], [2.4, 2.8, 0.9]] : kind === 'roar' ? [[0.5, 3.2, -0.8], [-0.5, 3.2, -0.8], [0, 3.4, -0.5], [1.1, 3.4, -0.4], [-1.1, 3.4, -0.4], [0.2, 4, 1.2]] : [[0.9, 3.4, 0.1], [-0.9, 3.4, 0.1], [1.6, 3.6, 0.5], [-1.6, 3.6, 0.5], [2.6, 3.4, 0.8]];
    let y0 = m.heading;
    if (at) { c.copy(at); y0 = Math.atan2(m.pos.x - at.x, m.pos.z - at.z) + 0.5; }
    for (const [turn, far, up] of ways) {
      eye.set(c.x + Math.sin(y0 + turn) * far * s, c.y + up * s, c.z + Math.cos(y0 + turn) * far * s);
      eye.y = Math.max(eye.y, m.groundAt(eye.x, eye.z, eye.y + 0.5) + 0.35);
      _d.subVectors(eye, c); const L = _d.length(); _d.divideScalar(L);
      if (g.world.collider.raycast(c.x + _d.x * 0.4 * s, c.y + _d.y * 0.4, c.z + _d.z * 0.4 * s, _d.x, _d.y, _d.z, L)) continue;
      // Nobody else before the lens.
      if (!g.cast.list.some((n) => {
        if (n.behave === 'down' || (at && n.pos.distanceTo(at) < 1.6 * n.scale)) return false;
        const x = n.pos.x - c.x, z = n.pos.z - c.z, t = clamp((x * _d.x + z * _d.z) / Math.max(1e-3, _d.x * _d.x + _d.z * _d.z), 0, L + 0.8 * n.scale), y = c.y + _d.y * t;
        return t > 0.5 * s && Math.hypot(x - _d.x * t, z - _d.z * t) < 0.62 * n.scale && y < n.pos.y + 2 * n.scale && y > n.pos.y - 0.2;
      })) break;
    }
    this.film = g.cam.cinematic = { pos: eye.clone(), look: c.clone(), rate: 12, fov: kind === 'face' ? 34 : 42, cut: true, push: 0.5 * s, blur: kind === 'face' ? 0.8 : 0.3 };
  }

  /** The last of them, or their captain, goes down: seen from close by, slowly. */
  finish(n) {
    const g = this.g;
    if (g.finisher.now || this.feat || g.dialogue.active || g.cam.cinematic || n.gentle) return;
    if (!(n.name || g.combat.foes().length === 0) || n.pos.distanceTo(g.m.pos) > 9 * g.m.size) return;
    this.hold(1.25, 0.2);
    this.shot('fall', new THREE.Vector3(n.pos.x, n.pos.y + 1.1 * n.scale, n.pos.z));
    this.after = { n, t: 0 };
  }

  update(dt, real) {
    const g = this.g, m = g.m, C = g.combat;
    this.left = Math.max(0, this.left - dt);
    if (this.left === 0) this.count = 0;
    this.nameT = Math.max(0, (this.nameT ?? 0) - real);
    this.edge = Math.max(0, this.edge - dt);
    if (this.after) {
      const a = this.after; a.t += real;
      C.dodge = Math.max(C.dodge, 0.2);
      const h = a.n.char.ragdoll?.pt.chest.p;
      if (h && this.film) this.film.look.lerp(h, 1 - Math.exp(-8 * real));
      if (a.t > 1.25 || g.dialogue.active) { this.after = null; this.cutBack(); }
    }
    if (g.pressed.might && !this.feat) {
      const k = this.ready();
      if (k) this.begin(k);
      else if (C.foes().length) g.hud.setStrip('Not yet: every blow that lands, and every blow you slip past, fills the bar under your life.');
    }
    const f = this.feat;
    if (!f) return;
    f.t += dt;
    if (C.dead > 0 || g.failing || g.dialogue.active) { this.over(); return; }
    const s = m.size, mid = _p.set(m.pos.x, m.pos.y + s, m.pos.z);
    if (f.kind === 'roar') {
      const c = g.hero.char; if (c) c.act.flash = 'roar';
      if (f.step === 0 && f.t > 0.32) {
        f.step = 1;
        g.cam.shake = 1;
        g.loose?.shock(m.pos, 0.6, 7 * s);
        this.ring(mid, 34, 17);
        for (const n of g.cast.list) {
          if (!C.mayHit(n) && !C.aloft(n)) continue;
          _d.subVectors(n.pos, m.pos).setY(0); const d = _d.length();
          if (d > 15 * s) continue;
          C.cow(n, 3.4 - d * 0.06, _d.normalize(), 9 * (1.2 - d / (15 * s)));
        }
        this.count += 1; this.left = 3.4;
      }
      if (f.step === 1) g.cam.shake = Math.max(g.cam.shake ?? 0, 0.5 * (1 - smoothstep(0.4, 1.1, f.t)));
      if (f.t > 1.15) this.over();
      return;
    }
    // The storm: he gathers it, he is it, he brings it down.
    const pull = (r, v) => { for (const n of C.foes()) { _d.subVectors(m.pos, n.pos).setY(0); const d = _d.length(); if (d < r && d > 1.7 * s) n.push.addScaledVector(_d.divideScalar(d), v * dt); } };
    if (f.step === 0) {
      pull(15 * s, 24);
      if (Math.random() < dt * 60) { const a = Math.random() * 6.28, r = (3 + 4 * Math.random()) * s; g.fx.spawn('dust', m.pos.x + Math.cos(a) * r, m.pos.y + 0.2 + Math.random() * s, m.pos.z + Math.sin(a) * r, -Math.cos(a) * r * 1.6 - Math.sin(a) * 6, 1, -Math.sin(a) * r * 1.6 + Math.cos(a) * 6, 0.6, 0.4 * s, 1.2); }
      if (f.t > 0.85) {
        f.step = 1; f.at = f.t;
        m.sizeTarget = f.size * 1.25;
        m.blow = { kind: 'storm', t: 0, len: BLOWS.storm.len, hit: new Set() };
        this.cutBack();
        g.audio.play('conch', 0.8, 1.1);
      }
    } else if (f.step === 1) {
      const u = clamp((f.t - f.at) / BLOWS.storm.len, 0, 1);
      pull(12 * s, 30);
      f.beat = (f.beat ?? 0) + dt * (5 + 6 * Math.sin(Math.PI * u));
      if (f.beat > 1) { f.beat = 0; g.audio.play('whip', 0.6, 0.55 + 0.3 * u); m.blow?.hit.clear(); }
      g.cam.shake = Math.max(g.cam.shake ?? 0, 0.3);
      // The wind goes round with him.
      for (let i = 0, k = Math.floor(dt * 260 + Math.random()); i < k; i++) {
        const a = Math.random() * 6.28, r = (1.4 + 2.2 * Math.random()) * s, h = Math.random() * 2.6 * s;
        g.fx.spawn('dust', m.pos.x + Math.cos(a) * r, m.pos.y + 0.1 + h, m.pos.z + Math.sin(a) * r, Math.sin(a) * 15 * s, 2.5, -Math.cos(a) * 15 * s, 0.35, (0.25 + 0.25 * Math.random()) * s, 1.2);
      }
      if (u >= 1 || !m.blow) { f.step = 2; f.at = f.t; m.blow = null; m.vel.set(0, 11 * Math.sqrt(s), 0); m.setMode('air'); }
    } else if (f.step === 2) {
      if (f.t - f.at > 0.42 && !m.slam) { m.slam = true; m.vel.y = -30; m.blow = { kind: 'smash', t: 0.12, len: 9, hit: new Set() }; }
      if (m.slam && m.mode === 'ground' || f.t - f.at > 1.6) { f.step = 3; f.at = f.t; }
      if (g.ev.slam) { f.step = 3; f.at = f.t; }
      if (f.step === 3) {
        g.cam.shake = 1.3; g.audio.play('thud', 1, 0.45);
        this.ring(m.pos, 60, 22);
        C.shock(m.pos, 1.7);
        this.hold(0.5, 0.35);
      }
    } else if (f.t - f.at > 0.4) this.over();
  }

  /** Dust driven outward along the ground, or a wave of air. */
  ring(p, n, v) {
    const g = this.g, s = g.m.size, y = g.m.pos.y + 0.2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + Math.random() * 0.2;
      g.fx.spawn('dust', p.x + Math.cos(a) * s, y + Math.random() * 0.6, p.z + Math.sin(a) * s, Math.cos(a) * v, 0.6 + Math.random(), Math.sin(a) * v, 0.8, (0.5 + 0.4 * Math.random()) * s, 2);
    }
  }
}
