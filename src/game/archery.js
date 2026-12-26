// Rāma's bow, and his brother's: hold to draw, let go to loose. The view goes
// in over his shoulder; an arrow leaves for whatever stands under the mark.

import * as THREE from 'three';
import { angleDelta, clamp, damp } from '../core/math.js';
import { heightAt } from '../world/terrain.js';
import { bowshot } from './scenes.js';

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const QUICK = { harm: 1, push: 3.2 }, FULL = { harm: 2.3, push: 6.5, throws: true }, FAN = { harm: 1.3, push: 5, throws: true }, HOLY = { harm: 9, push: 13, heavy: true };

export class Archery {
  constructor(g) {
    this.g = g; this.on = false;
    this.pull = 0;      // how far the string is drawn, 0..1
    this.hold = 0;      // how long he keeps the bow up after a shot
    this.cool = 0; this.fanCool = 0;
    this.marks = [];    // things to be hit that are not people: { p, r, hit(dir, at, full), gone }
    this.shots = 0; this.hits = 0;
  }

  /** The player is this archer now. */
  take(kind) {
    const g = this.g, m = g.m;
    g.hero.wear(kind);
    this.on = m.mortal = true;
    m.canFly = false; g.sizes = [1]; m.size = m.sizeTarget = 1;
    this.marks.length = 0; this.shots = this.hits = 0; this.pull = 0;
    g.hud.archer(true);
  }

  /** And Hanumān again. */
  lay() {
    const g = this.g;
    if (!this.on) return;
    this.on = g.m.mortal = false; g.m.steady = 1; g.cam.aim = 0;
    g.hero.wear(null);
    this.marks.length = 0;
    g.hud.archer(false);
  }

  /** What stands under the middle of the view: { n | mark, at }. */
  seek(wide = 1) {
    const g = this.g, C = g.camera;
    _o.copy(C.position); C.getWorldDirection(_d);
    const back = _q.subVectors(g.m.pos, _o).dot(_d) - 0.5; // nothing behind him
    let best = null, bs = 1;
    const weigh = (p, r, what) => {
      _p.subVectors(p, _o);
      const t = _p.dot(_d);
      if (t < back || t > 260) return;
      const off = Math.sqrt(Math.max(0, _p.lengthSq() - t * t)), s = off / (r + t * 0.030 * wide);
      if (s < bs) { bs = s; best = { ...what, at: p.clone(), t }; }
    };
    for (const n of g.cast.list) {
      if (n.peace || n.hp <= 0 || !['chase', 'flung'].includes(n.behave) && !n.mark) continue;
      weigh(this.chest(n), 0.55 * n.scale, { n });
    }
    for (const k of this.marks) if (!k.gone) weigh(k.p, k.r, { mark: k });
    const hit = g.world.collider.raycast(_o.x + _d.x * Math.max(0, back), _o.y + _d.y * Math.max(0, back), _o.z + _d.z * Math.max(0, back), _d.x, _d.y, _d.z, 200);
    const wall = hit ? hit.t + Math.max(0, back) : Infinity;
    if (best && best.t < wall + 1) return best;
    // The ground, or the far air.
    let t = Math.min(wall, 160);
    for (let s = Math.max(2, back); s < t; s += 1 + s * 0.02) if (_o.y + _d.y * s < heightAt(_o.x + _d.x * s, _o.z + _d.z * s)) { t = s; break; }
    return { at: _o.clone().addScaledVector(_d, t), t };
  }

  /** The nearest thing worth an arrow in the way he is facing, though not under the mark: { n | mark, at, off }. */
  near() {
    const g = this.g, C = g.camera.position;
    g.camera.getWorldDirection(_d);
    const y0 = Math.atan2(_d.x, _d.z), p0 = Math.asin(clamp(_d.y, -1, 1));
    let best = null, bs = Infinity;
    const weigh = (p, what) => {
      const x = p.x - C.x, y = p.y - C.y, z = p.z - C.z, l = Math.hypot(x, y, z);
      const a = angleDelta(y0, Math.atan2(x, z)), b = Math.asin(y / l) - p0;
      if (Math.abs(a) > 0.75 || Math.abs(b) > 0.9 || l > 130) return;
      const s = Math.abs(a) + 0.4 * Math.abs(b) + l * 0.004;
      if (s >= bs) return;
      const w = g.world.collider.raycast(C.x, C.y, C.z, x / l, y / l, z / l, l);
      if (w && w.t < l - 1.5) return;
      bs = s; best = { ...what, at: p.clone(), t: l, a, b, off: Math.hypot(a, b) };
    };
    for (const n of g.cast.list) if (!n.peace && n.hp > 0 && (n.behave === 'chase' || n.behave === 'flung' || n.mark)) weigh(this.chest(n), { n });
    for (const k of this.marks) if (!k.gone) weigh(k.p, { mark: k });
    return best;
  }

  chest(n) { const b = n.char.ragdoll?.pt.chest.p; return b ? b.clone() : n.pos.clone().setY(n.pos.y + (n.hung ?? 0) + 1.28 * n.scale); }

  /** Where the arrow leaves from. */
  from() { const m = this.g.m, s = Math.sin(m.heading), c = Math.cos(m.heading); return new THREE.Vector3(m.pos.x + s * 0.75 + c * 0.05, m.pos.y + 1.5, m.pos.z + c * 0.75 - s * 0.05); }

  loose(B, T, { glow = false, big = 1.15, speed = 54 } = {}) {
    const g = this.g, n = T.n, k = T.mark, C = g.combat;
    this.shots++;
    // The one that ends it is followed to its mark.
    if (n && n.hp <= B.harm && g.finisher.takes(n, 'bow')) {
      const m = g.m, me = this.sight();
      m.heading = Math.atan2(T.at.x - m.pos.x, T.at.z - m.pos.z);
      this.filmed = me;
      g.finisher.arrow(n, me, (dir, at) => {
        this.hits++;
        const was = n.hp;
        C.strike(n, { ...B, harm: Math.max(B.harm, n.hp + 1), push: Math.max(9, B.push ?? 0), heavy: true }, dir.clone().setY(0).normalize(), 1, 'thrust', { part: 'chest', p: at.clone() });
        this.lodge(n, at.clone(), dir); n.onArrow?.(B, was);
        g.fx.burst('spark', at, 26, 9, 0.5, 0.1, 1);
        if (B.heavy) this.burst(at.clone(), n);
      }, () => { this.filmed = null; this.hold = 0.4; }, { holy: glow });
      return;
    }
    g.deeds.shoot(this.from(), T.at, {
      speed, big, glow, stick: !n && !k,
      chase: n ? () => this.chest(n) : k ? () => k.p : null,
      then: (dir, at) => {
        const flat = dir.clone().setY(0).normalize(), p = at.clone();
        if (n && n.hp > 0 && g.cast.list.includes(n)) {
          this.hits++;
          const was = n.hp;
          C.strike(n, { ...B, heavy: B.heavy || (B.throws && n.scale < 1.5 && n.hp <= B.harm) }, flat, 1, B.heavy ? 'thrust' : 'cut', { part: 'chest', p: p.clone() });
          if (n.hp < was) this.lodge(n, p, dir);
          n.onArrow?.(B, was);
          // The hit is seen from where he stands: a wink of light, wider the farther off it is.
          const far = p.distanceTo(g.camera.position);
          g.fx.burst('spark', p, 7, 3 + far * 0.05, 0.28, clamp(far * 0.009, 0.1, 0.4), 1);
        } else if (k && !k.gone) { this.hits++; k.hit?.(dir, p, B); }
        else g.fx.burst('dust', p, 6, 2, 0.4, 0.15, 1);
        if (B.heavy) this.burst(p, n);
      },
    });
    g.audio.play('whip', 0.7, B === QUICK ? 1.5 : 1.1);
  }

  /** The shaft stays in him. */
  lodge(n, p, dir) {
    const c = n.char, b = c.bones.Spine2 ?? c.bones.Spine1;
    if (!b || (n.shafts = (n.shafts ?? 0) + 1) > 5) return;
    const o = this.g.deeds.arrowMesh();
    o.scale.setScalar(1.1);
    o.position.copy(p).addScaledVector(dir, -0.26); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.g.scene.add(o); o.updateMatrixWorld(true); b.updateWorldMatrix(true, false); b.attach(o);
    c.ornaments.push(o);
  }

  burst(p, but) {
    const g = this.g, C = g.combat;
    g.flash = 0.3; g.cam.shake = 1; g.audio.play('strike', 0.9, 0.7); g.audio.play('thud', 1, 0.5);
    g.fx.burst('ember', p, 130, 17, 1.2, 0.09, 1); g.fx.burst('spark', p, 40, 12, 0.6, 0.16, 1);
    for (const n of [...g.cast.list]) {
      if (n === but || !C.mayHit(n)) continue;
      const d = _p.subVectors(n.pos, p).setY(0), l = d.length();
      if (l < 8) C.strike(n, { harm: 4.5 * (1.15 - l / 8), push: 11, heavy: true }, d.divideScalar(l || 1).clone(), 1);
    }
    for (const k of this.marks) if (!k.gone && k.p.distanceTo(p) < 8) k.hit?.(new THREE.Vector3(0, 0, 1), k.p.clone(), HOLY);
  }

  /** The archer, as the lens is told of him. */
  sight() {
    const m = this.g.m, me = { char: this.g.hero.char, pos: m.pos, scale: 1, get yaw() { return m.heading; }, set yaw(v) { m.heading = v; }, set turnTo(v) {}, set drawn(v) { me.k = v; }, k: 1 };
    return me;
  }

  /** The divine arrow: he says its mantra, and the world waits for it. */
  astra(T) {
    const g = this.g, n = T.n, me = this.sight();
    this.filmed = me;
    g.might.full = Math.max(0, g.might.full - 0.5);
    const at = T.at.clone(), last = n && n.hp <= HOLY.harm && g.finisher.takes(n, 'bow') ? n : null;
    bowshot(g, me, at, (dir, p) => {
      if (n && n.hp > 0) { g.combat.strike(n, HOLY, dir.clone().setY(0).normalize(), 1, 'thrust', { part: 'chest', p: p.clone() }); n.onArrow?.(HOLY); }
      T.mark?.hit?.(dir, p, HOLY);
      this.burst(p, n);
    }, () => { this.filmed = null; this.hold = 0.4; }, { holy: true, big: 1.6, tall: Math.max(1, (n?.scale ?? 1) * 0.8), chase: n ? () => this.chest(n) : null, brisk: true, last });
  }

  /** Before the physics of each frame. I: the controls. */
  update(dt, I) {
    const g = this.g, m = g.m, c = g.hero.char;
    if (!this.on || !c) return;
    const act = I.pressed.act, busy = g.dialogue.active || g.film.on || (m.locked && !this.aboard) || g.combat.dead > 0 || g.failing;
    this.tapped = act; // for whatever in the story waits for a press
    I.pressed.heavy && (this.fanned = true);
    I.held.swing = false; I.pressed.swing = false;
    this.cool = Math.max(0, this.cool - dt); this.fanCool = Math.max(0, this.fanCool - dt); this.hold = Math.max(0, this.hold - dt);
    const hurt = m.stun > 0 || m.skid > 0 || !['ground', 'air'].includes(m.mode);
    const wide = I.device === 'touch' ? 3.2 : 1;
    if (busy || hurt || this.off) { this.pull = 0; this.fanned = false; g.cam.aim = 0; m.steady = 1; }
    else {
      const holding = I.held.act && this.cool <= 0;
      if (holding) { this.pull = Math.min(1, this.pull + dt / 0.62); this.hold = 0.55; if (this.pull < 0.1 && !this.creak) { this.creak = true; g.audio.play('whip', 0.25, 0.45); } }
      const T = (this.T = holding || this.fanned || I.pressed.might || this.hold > 0 ? this.seek(wide) : null);
      // As the string comes back his eye finds the mark, unless the player turns the view himself.
      const by = T && !T.n && !T.mark && !this.aboard ? this.near() : null;
      if (holding && by && (g.cam.still ?? 1) > 0.3) {
        const k = 1 - Math.exp(-dt * 7);
        g.cam.yaw += by.a * k; g.cam.pitch = clamp(g.cam.pitch - by.b * k, -0.6, 1);
      }
      if (!I.held.act && this.pull > 0) {
        this.loose(this.pull > 0.92 ? FULL : QUICK, by && by.off < 0.3 ? by : T ?? this.seek(wide), { big: this.pull > 0.92 ? 1.3 : 1.1, speed: 40 + 20 * this.pull });
        this.pull = 0; this.cool = 0.16; this.hold = 0.55; this.creak = false; g.cam.shake = Math.max(g.cam.shake, 0.12);
      }
      if (this.fanned) {
        this.fanned = false;
        if (this.fanCool <= 0) {
          // Three at once, for the three nearest the mark.
          this.fanCool = 1.5; this.hold = 0.7; this.pull = 0;
          const o = this.chosen(3, T);
          for (let i = 0; i < 3; i++) { const t = o[i] ?? { at: T.at.clone().addScaledVector(_q.set(Math.cos(m.heading), 0, -Math.sin(m.heading)), (i - 1) * T.t * 0.10) }; this.loose(FAN, t, { speed: 52 }); }
          g.might.name = 'Three as one'; g.might.nameT = 1.4;
        }
      }
      if (I.pressed.might) {
        if (g.might.full >= 0.5) { m.heading = Math.atan2(T.at.x - m.pos.x, T.at.z - m.pos.z); this.astra(T); }
        else if (g.combat.foes().length) g.hud.setStrip('Not yet: every arrow that strikes fills the bar under your life.');
      }
      if (this.hold > 0 && T && !g.film.on) {
        const want = Math.atan2(T.at.x - m.pos.x, T.at.z - m.pos.z);
        this.face = want;
        const f = this.from(); c.aimUp = damp(c.aimUp ?? 0, clamp(Math.atan2(T.at.y - f.y, Math.hypot(T.at.x - f.x, T.at.z - f.z)), -0.7, 0.9), 14, dt);
      } else this.face = null;
      g.cam.aim = I.held.act ? 1 : this.hold > 0 ? 0.6 : 0;
      m.steady = this.hold > 0 ? 0.5 : 1;
    }
    I.pressed.act = I.pressed.heavy = I.pressed.might = false;
    // His hands.
    const film = this.filmed, up = film ? film.k : this.hold > 0 ? 1 : 0;
    this.k = damp(this.k ?? 0, up, 16, dt);
    c.pose.draw = this.k;
    c.pull = film ? damp(c.pull ?? 0, film.k, 4, dt) : this.pull;
    c.loosed = film ? film.k < 0.5 : this.pull <= 0.02;
    g.hud.reticle(!busy && !film, this.pull, this.T && (this.T.n || this.T.mark) ? 1 : 0, this.fanCool);
  }

  /** After it: he looks along the arrow, whichever way he steps. */
  turn() { if (this.on && this.face != null && !this.g.film.on) this.g.m.heading = this.face; }

  chosen(k, T) {
    const g = this.g, all = [];
    g.camera.getWorldDirection(_d);
    for (const n of g.combat.foes()) { _p.subVectors(this.chest(n), g.camera.position).normalize(); const a = _p.dot(_d); if (a > 0.72) all.push({ n, at: this.chest(n), t: 1, a: a + (n === T?.n ? 1 : 0) }); }
    for (const q of this.marks) if (!q.gone) { _p.subVectors(q.p, g.camera.position).normalize(); const a = _p.dot(_d); if (a > 0.8) all.push({ mark: q, at: q.p.clone(), t: 1, a }); }
    return all.sort((x, y) => y.a - x.a).slice(0, k);
  }
}
