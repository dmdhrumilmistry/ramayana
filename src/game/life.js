// The living creatures of the land: cattle in the squares and avenues of
// Lanka and at the hermitage on Mahendra, elephants at the gates and in the
// forest, deer and peacocks in the grove and on the slopes, goats on the
// rocks, swans on the moats, and birds over all of it.
//
// Where each herd lives is settled once, from the lie of the land. Only the
// herds near the camera exist at any moment; they come back the same.

import * as THREE from 'three';
import { Herd } from '../world/creatures.js';
import { heightAt, landAt } from '../world/terrain.js';
import { LANKA, GROVE, TEMPLE_HILL, ARISTA, MAHENDRA, MAINLAND_Z, PAMPA, RISHYAMUKA, KISHKINDHA, AYODHYA } from '../world/layout.js';
import { clamp, damp, rng, angleDelta, smoothstep } from '../core/math.js';

const AVENUES = LANKA.gates.map((g) => g.a);

// walk, run: metres a second. body: half length, half width. neck, head: how
// far they go down to feed. shy: how near a walking man may come.
const KIND = {
  cow: { walk: 0.8, run: 5, leg: 1.02, body: [0.85, 0.36], neck: 1.25, head: 0.10, shy: 0, heavy: true, call: 'moo', tints: ['#ffffff', '#f0e6d8', '#d8a878', '#b88a62', '#8a7a70', '#fff6ea'] },
  goat: { walk: 0.9, run: 6, leg: 0.58, body: [0.45, 0.17], neck: 1.5, head: -0.2, shy: 1.6, call: 'bleat', tints: ['#ffffff', '#c09a70', '#6a5a50', '#e8d8c0', '#3e3632'] },
  deer: { walk: 1.0, run: 11, leg: 0.70, body: [0.48, 0.16], neck: 1.95, head: -0.35, shy: 7, call: null, tints: ['#ffffff', '#f0e2d4', '#fff0e0'] },
  elephant: { walk: 1.1, run: 5.5, leg: 1.50, body: [1.45, 0.78], neck: 0.10, head: 0.05, shy: 0, heavy: true, call: 'trumpet', bright: 1.45, tints: ['#ffffff', '#e8e2dc', '#f4eee8'] },
  peacock: { walk: 0.5, run: 4.5, leg: 0.40, body: [0.25, 0.12], neck: 1.9, head: 0.2, shy: 3.5, call: 'peacock', tints: ['#ffffff'] },
  swan: { walk: 0.35, run: 1.6, leg: 1, body: [0.45, 0.2], neck: 0.5, head: 0.3, shy: 3, call: null, tints: ['#ffffff', '#f4f2ee'], floats: true },
};
const FAR_OF = { cow: 1, elephant: 2, deer: 1, goat: 0.8, peacock: 0.7, swan: 0.8 };
const REACH = { high: { r: 170, near: 34, max: 26 }, medium: { r: 130, near: 20, max: 18 }, low: { r: 90, near: 0, max: 12 } };

const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Life {
  constructor(game, tier) {
    this.game = game;
    this.herds = {};
    for (const k of Object.keys(KIND)) this.herds[k] = { near: new Herd(k, 26), far: new Herd(k, 26, { far: true }) };
    this.birds = new Herd('bird', 60, { far: false });
    this.group = new THREE.Group();
    for (const h of Object.values(this.herds)) this.group.add(h.near.mesh, h.far.mesh);
    this.group.add(this.birds.mesh);
    this.birds.mesh.castShadow = false;
    game.scene.add(this.group);
    this.sites = this.settle();
    this.live = new Map(); // site -> its animals
    this.flocks = [this.flock(1), this.flock(2)];
    this.setTier(tier);
    this.tick = 0;
    this.quiet = 6;
  }

  setTier(t) { this.reach = REACH[t] ?? REACH.medium; }

  /** Every herd's home: { x, z, kind, n, r (how far they stray), seed, at }. */
  settle() {
    const out = [], R = rng(77), P = this.game.P;
    const add = (kind, x, z, n, r, o = {}) => out.push({ kind, x, z, n, r, seed: Math.floor(R() * 1e9), ...o });
    // In the city.
    P.squares.forEach((q, i) => add(i % 4 === 3 ? 'peacock' : 'cow', q.x, q.z, i % 4 === 3 ? 2 : 3, 7, { place: 'city', rest: 0.55 }));
    for (const a of AVENUES) {
      const at = (r, s) => [Math.cos(a) * r - Math.sin(a) * s, Math.sin(a) * r + Math.cos(a) * s];
      for (let r = 176, i = 0; r < 400; r += 44, i++) {
        const [x, z] = at(r, i % 2 ? 6.5 : -6.5);
        add(i % 3 === 1 ? 'goat' : 'cow', x, z, i % 3 === 1 ? 4 : 2, 5, { place: 'city', rest: 0.35 });
      }
      // The king's elephants stand before each gate.
      for (const s of [-1, 1]) { const [x, z] = at(LANKA.moatR1 + 26, s * 15); add('elephant', x, z, 1, 0, { place: 'gate', face: Math.atan2(Math.cos(a), Math.sin(a)) }); }
    }
    // The grove, "full of deer and birds".
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + 0.2, r = 34 + (i % 3) * 22, x = GROVE.x + Math.cos(a) * r, z = GROVE.z + Math.sin(a) * r;
      if (Math.hypot(x - GROVE.temple.x, z - GROVE.temple.z) < 28 || Math.hypot(x - P.sita.x, z - P.sita.z) < 16) continue;
      if (P.pools.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 7)) continue;
      add(i % 3 === 1 ? 'peacock' : 'deer', x, z, i % 3 === 1 ? 2 : 4, 8, { place: 'grove' });
    }
    for (const p of P.pools) if (!p.indoors) add('swan', p.x, p.z, 2, p.r - 3, { place: 'grove', y: p.y });
    for (const mo of P.moats) for (let i = 0, n = mo.open ? 16 : 6; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2, r = (mo.r0 + mo.r1) / 2;
      add('swan', Math.cos(a) * r, Math.sin(a) * r, 2, (mo.r1 - mo.r0) / 2 - (mo.open ? 5 : 2.2), { place: 'moat', y: mo.y });
    }
    // The hermitage where the leap begins: cattle on the terrace.
    const M = P.mahendra;
    add('cow', M.x - 52, M.z + 92, 4, 12, { place: 'wild', rest: 0.4 });
    add('cow', M.x + 34, M.z + 60, 3, 10, { place: 'wild', rest: 0.3 });
    add('peacock', M.x - 12, M.z + 44, 2, 8, { place: 'wild' });
    add('deer', M.x - 88, M.z + 40, 5, 12, { place: 'wild' });
    // And wherever the land would feed them.
    const wild = (cx, cz, r0, r1, tries, keep = null) => {
      for (let i = 0; i < tries; i++) {
        const a = R() * Math.PI * 2, r = r0 + Math.sqrt(R()) * (r1 - r0), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, h = heightAt(x, z);
        const t = R(), pick = R(), n = R();
        if (h < 6 || (keep && !keep(x, z))) continue;
        if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 62)) continue;
        const L = landAt(x, z), e = 9, slope = Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
        if (slope > 0.62) continue;
        if (slope > 0.38 || L.rock > 0.6) { if (t < 0.6) add('goat', x, z, 3 + Math.floor(n * 4), 10, { place: 'wild' }); continue; }
        if (pick < 0.34) add('deer', x, z, 4 + Math.floor(n * 5), 15, { place: 'wild' });
        else if (pick < 0.60) add('cow', x, z, 3 + Math.floor(n * 4), 14, { place: 'wild', rest: 0.25 });
        else if (pick < 0.80) add('elephant', x, z, 2 + Math.floor(n * 3), 16, { place: 'wild' });
        else add('peacock', x, z, 2 + Math.floor(n * 2), 9, { place: 'wild' });
      }
    };
    wild(0, 0, LANKA.moatR1 + 40, LANKA.islandR - 60, 700);
    wild(ARISTA.x, ARISTA.z, 30, ARISTA.r, 120);
    wild(TEMPLE_HILL.x, TEMPLE_HILL.z, 26, TEMPLE_HILL.r, 12);
    wild(M.x, M.z, 60, MAHENDRA.r * 1.7, 700, (x, z) => z < MAINLAND_Z + 100 || Math.hypot(x - M.x, z - M.z) < MAHENDRA.r);
    // The mainland beyond: deer and elephants come down to Pampā, swans live on it.
    for (let i = 0; i < 6; i++) add('swan', PAMPA.x + Math.cos(i * 1.05) * 62, PAMPA.z + Math.sin(i * 1.05) * 62, 3, 13, { place: 'wild', y: 0.04 });
    wild(PAMPA.x, PAMPA.z, PAMPA.r + 14, PAMPA.r + 190, 260);
    wild(RISHYAMUKA.x, RISHYAMUKA.z, 40, RISHYAMUKA.r, 200, (x, z) => Math.hypot(x - KISHKINDHA.x, z - KISHKINDHA.z) > 130);
    wild(AYODHYA.x, AYODHYA.z, AYODHYA.r + 30, 480, 300);
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; add(i % 2 ? 'peacock' : 'cow', AYODHYA.x + Math.cos(a) * 48, AYODHYA.z + Math.sin(a) * 48, 3, 6, { place: 'town' }); }
    return out;
  }

  ground(x, z, y) { return Math.max(heightAt(x, z), this.game.world.collider.floorAt(x, z, y)); }

  /** Open water, with no bridge, paving or step over it for a swan's neck to come up through. */
  open(x, z, y) {
    const C = this.game.world.collider;
    for (const [a, b] of [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) if (heightAt(x + a, z + b) > y - 0.15 || C.floorAt(x + a, z + b, y + 4) > y - 0.15) return false;
    return true;
  }

  /** Can one of this kind stand here? */
  free(K, x, z, y) {
    if (heightAt(x, z) < 1.2) return false;
    const e = 1.2 + K.body[0], steep = Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    if (steep > (K === KIND.goat ? 0.85 : 0.5)) return false;
    const r = K.body[1] + 0.15;
    _p.set(x, y + K.leg * 0.8 + r, z);
    return !this.game.world.collider.resolveSphere(_p, r, this._hits ?? (this._hits = [])).some((h) => h.box.tag !== 'canopy');
  }

  wake(s) {
    const K = KIND[s.kind], R = rng(s.seed), list = [], night = this.game.hour > 0.7;
    for (let i = 0; i < s.n; i++) {
      for (let tries = 0; tries < 8; tries++) {
        const a = R() * 6.28, r = s.r * Math.sqrt(R()), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
        const y = K.floats ? s.y : this.ground(x, z, heightAt(x, z) + 1.4);
        if (K.floats ? !this.open(x, z, y) : !this.free(K, x, z, y)) continue;
        if (list.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < K.body[0] * 1.7)) continue;
        const young = i > 1 && R() < 0.35 && (s.kind === 'cow' || s.kind === 'elephant' || s.kind === 'deer') ? 1 : 0;
        const bald = s.kind === 'deer' && i > 0 ? 1 : s.kind === 'elephant' && i === 1 ? 0.85 : young; // hinds bear no antlers
        const lying = (s.rest ?? 0) * (night ? 1.6 : 1) > R() && !K.floats && s.kind === 'cow';
        list.push({
          s, K, kind: s.kind, pos: new THREE.Vector3(x, y, z), yaw: s.face ?? R() * 6.28, scale: (young ? 0.56 : 1) * R.range(0.92, 1.08), young, bald,
          tint: _c.set(R.pick(K.tints)).clone().multiplyScalar(R.range(0.88, 1.02) * (K.bright ?? 1)), t: R() * 100, wait: R() * 9, state: lying ? 'lie' : 'stand', lie: lying ? 1 : 0,
          speed: 0, goal: null, phase: R(), amp: 0, neck: 0, head: 0, look: 0, run: 0, curl: 0, pitch: 0, roll: 0, fear: 0, joy: 0, moved: true,
        });
        break;
      }
    }
    return list;
  }

  /** Whether a herd is about at this point of the story. */
  about(s) {
    const i = this.game.story?.id;
    if (i === 'fire' || this.game.fire?.count > 0) return s.place !== 'city' && s.place !== 'grove' && s.place !== 'gate';
    if (i === 'havoc' || i === 'gate' || i === 'fall') return s.place !== 'grove' && s.place !== 'gate';
    return true;
  }

  think(a, dt, ctx) {
    const { K, s } = a, P = ctx.player, dx = a.pos.x - P.x, dz = a.pos.z - P.z, d = Math.hypot(dx, dz), level = Math.abs(P.y - a.pos.y) < 9;
    a.d = d;
    // Alarm: someone running at them, or landing near.
    const scare = level && d < 26 ? (ctx.speed > 7 ? K.shy * 1.6 + 5 : ctx.speed > 1 ? K.shy : K.shy * 0.35) * Math.max(1, ctx.playerSize) + (ctx.landed > 0.5 ? 14 : 0) : 0;
    if (scare && d < scare && !s.face && (!K.heavy || ctx.landed > 0.5 || ctx.speed > 14)) {
      a.fear = Math.max(a.fear, K.heavy ? 1.6 : 2.6);
      a.away = Math.atan2(dx, dz) + (a.t % 1 - 0.5) * 0.9;
      a.state = 'flee';
    }
    a.fear = Math.max(0, a.fear - dt);
    a.joy = Math.max(0, a.joy - dt);
    a.wait -= dt;
    if (a.state === 'flee' && a.fear <= 0) { a.state = 'stand'; a.wait = 2 + Math.random() * 3; a.goal = null; }
    if (a.wait < 0 && a.state !== 'flee') {
      const r = Math.random();
      if (s.face !== undefined) { a.state = r < 0.4 ? 'feed' : 'stand'; a.wait = 4 + r * 9; }
      else if (a.state === 'lie') { a.wait = 20 + r * 40; if (r < 0.12) a.state = 'stand'; }
      else if (r < (K.floats ? 0.6 : 0.26)) {
        const q = Math.random() * 6.28, w = s.r * Math.sqrt(Math.random());
        a.goal = { x: s.x + Math.cos(q) * w, z: s.z + Math.sin(q) * w }; a.state = 'walk'; a.wait = 14;
      } else if (r < 0.8) { a.state = 'feed'; a.wait = 6 + Math.random() * 12; } else { a.state = 'stand'; a.wait = 3 + Math.random() * 6; }
    }
    let want = 0, dir = a.yaw;
    if (a.state === 'flee') { want = K.run; dir = a.away; } else if (a.state === 'walk' && a.goal) {
      const gx = a.goal.x - a.pos.x, gz = a.goal.z - a.pos.z;
      if (Math.hypot(gx, gz) < 0.8) { a.state = 'feed'; a.wait = 5 + Math.random() * 10; a.goal = null; } else { want = K.walk; dir = Math.atan2(gx, gz); }
    }
    if (a.joy > 0) want = 0;
    a.speed = damp(a.speed, want * (a.lie > 0.05 ? 0 : 1), want > a.speed ? 2.5 : 4, dt);
    a.lie = damp(a.lie, a.state === 'lie' && a.joy <= 0 ? 1 : 0, 1.3, dt);
    if (a.speed > 0.03) {
      a.yaw += angleDelta(a.yaw, dir) * Math.min(1, dt * (a.state === 'flee' ? 5 : 1.6));
      const nx = a.pos.x + Math.sin(a.yaw) * a.speed * dt, nz = a.pos.z + Math.cos(a.yaw) * a.speed * dt;
      const probe = K.body[0] * a.scale * 0.9, fx = nx + Math.sin(a.yaw) * probe, fz = nz + Math.cos(a.yaw) * probe;
      const y = K.floats ? s.y : this.ground(fx, fz, a.pos.y + 0.6);
      const ok = K.floats ? this.afloat(s, fx, fz) : Math.abs(y - a.pos.y) < 0.35 + probe * 0.75 && this.free(K, fx, fz, y);
      if (ok) { a.pos.x = nx; a.pos.z = nz; a.moved = true; } else {
        // Something in the way: turn along it.
        a.speed *= 0.5; a.away = a.yaw + 1.3; a.yaw += dt * 2.4;
        if (a.state === 'walk' && Math.random() < dt * 0.6) { a.state = 'stand'; a.wait = 2; a.goal = null; }
      }
    }
    // Shoved by something with more weight in it.
    if (a.push && a.push.lengthSq() > 0.01) {
      const nx = a.pos.x + a.push.x * dt, nz = a.pos.z + a.push.z * dt, y = K.floats ? s.y : this.ground(nx, nz, a.pos.y + 0.6);
      if (K.floats ? this.afloat(s, nx, nz) : Math.abs(y - a.pos.y) < 0.8 && this.free(K, nx, nz, y)) { a.pos.x = nx; a.pos.z = nz; a.moved = true; } else a.push.set(0, 0, 0);
      a.push.multiplyScalar(Math.exp(-(K.floats ? 1.5 : 4.5) * dt));
    }
    // Stride: as long as the ground it covers.
    a.run = damp(a.run, a.speed > K.run * 0.45 ? 1 : 0, 5, dt);
    const amp = a.speed < 0.04 ? 0 : 0.24 + 0.34 * a.run;
    a.amp = damp(a.amp, K.floats ? 0 : amp, 7, dt);
    a.phase = (a.phase + (a.speed * dt) / (4 * K.leg * a.scale * Math.sin(Math.max(a.amp, 0.2)) * (1 + a.run * 0.7))) % 1;
    // The neck: down to feed, up and round when he comes near.
    const noticed = level && d < (K.heavy ? 6 : 14) + 3 * ctx.playerSize && a.state !== 'flee';
    const feeding = a.state === 'feed' && !(noticed && K.shy) && a.joy <= 0 && a.amp < 0.12;
    const nib = feeding ? 0.06 * Math.sin(a.t * 2.3) * Math.sin(a.t * 0.41) : 0;
    a.neck = damp(a.neck, feeding ? K.neck : a.run * 0.12 - (noticed ? 0.06 : 0) + 0.05 * Math.sin(a.t * 0.5), feeding ? 1.6 : 2.6, dt);
    a.head = damp(a.head, (feeding ? K.head : 0.04 * Math.sin(a.t * 0.8)) + nib, 3, dt);
    const side = noticed && !feeding ? clamp(angleDelta(a.yaw, Math.atan2(-dx, -dz)), -1.1, 1.1) : 0.35 * Math.sin(a.t * 0.23) * (feeding ? 0.5 : 1);
    a.look = damp(a.look, side, 2, dt);
    if (a.kind === 'elephant') a.curl = damp(a.curl, a.joy > 0 ? 2.5 : feeding ? 0.55 + 0.6 * Math.sin(a.t * 0.6) : -0.1, 1.8, dt);
    a.t += dt;
    if (K.floats) { a.pos.y = s.y + 0.02 * Math.sin(a.t * 1.3); return; }
    if (!a.moved) return;
    a.moved = false;
    // Four feet on the ground, whatever its lie.
    const sn = Math.sin(a.yaw), cs = Math.cos(a.yaw), l = K.body[0] * 0.6 * a.scale, w = K.body[1] * 0.5 * a.scale, y = a.pos.y + 0.8;
    const h = (f, r) => this.ground(a.pos.x + sn * f + cs * r, a.pos.z + cs * f - sn * r, y);
    const A = h(l, w), B = h(l, -w), C = h(-l, w), D = h(-l, -w);
    const k = a.fresh ? 1 - Math.exp(-9 * dt) : 1;
    a.fresh = true;
    a.pos.y += ((A + B + C + D) / 4 - 0.012 - a.pos.y) * k;
    a.pitch += (Math.atan2(A + B - C - D, 4 * l) - a.pitch) * k;
    a.roll += (Math.atan2(A + C - B - D, 4 * w) * 0.8 - a.roll) * k;
    if (Math.abs((A + B + C + D) / 4 - a.pos.y) > 0.02) a.moved = true;
  }

  afloat(s, x, z) {
    if (!this.open(x, z, s.y)) return false;
    if (s.place !== 'moat') return Math.hypot(x - s.x, z - s.z) < s.r + 0.6;
    const r = Math.hypot(x, z), r0 = Math.hypot(s.x, s.z);
    return Math.abs(r - r0) < s.r + 0.4;
  }

  /** The gentle beast he stands beside, if any. */
  beside(m) {
    let best = null, bd = 1.1 + 0.6 * m.size;
    for (const list of this.live.values()) for (const a of list) {
      if (a.kind !== 'cow' && a.kind !== 'elephant' && a.kind !== 'goat') continue;
      if (a.joy > 0 || a.state === 'flee' || Math.abs(a.pos.y - m.pos.y) > 1.5) continue;
      const d = Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z) - a.K.body[0] * a.scale;
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  greet(a) {
    const g = this.game;
    a.joy = 4; a.state = a.state === 'lie' ? 'lie' : 'stand'; a.wait = 6;
    g.audio.play(a.K.call, 0.55, (a.young ? 1.5 : 1) * (0.95 + Math.random() * 0.1));
    g.fx.burst('petal', _p.copy(a.pos).setY(a.pos.y + a.K.leg * a.scale * 1.5), 16, 2.2, 1.8, 0.16, 1);
  }

  flock(seed) { return { at: new THREE.Vector3(1e9, 0, 0), seed, n: 0, birds: [] }; }

  updateFlocks(dt, cam) {
    const B = this.birds;
    B.begin();
    for (const f of this.flocks) {
      if (Math.hypot(f.at.x - cam.x, f.at.z - cam.z) > 330) {
        const a = Math.random() * 6.28, r = 90 + Math.random() * 120;
        f.at.set(cam.x + Math.cos(a) * r, 0, cam.z + Math.sin(a) * r);
        const h = heightAt(f.at.x, f.at.z), green = h > 20 && Math.random() < 0.5;
        f.y = Math.max(h, 0) + 26 + Math.random() * 26;
        f.drift = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(3);
        f.speed = green ? 9 : 7;
        f.birds = Array.from({ length: 9 + Math.floor(Math.random() * 12) }, () => ({ a: Math.random() * 0.9, r: 26 + Math.random() * 18, h: Math.random() * 9, t: Math.random() * 60, s: green ? 0.8 : 1.5 + Math.random() * 0.3, c: new THREE.Color(green ? '#4a8a3a' : '#ffffff') }));
      }
      f.at.addScaledVector(f.drift, dt);
      const low = Math.max(heightAt(f.at.x, f.at.z), 0) + 24;
      f.y = damp(f.y, Math.max(f.y, low), 0.6, dt);
      for (const b of f.birds) {
        b.t += dt; b.a += (f.speed / b.r) * dt;
        const x = f.at.x + Math.cos(b.a) * b.r, z = f.at.z + Math.sin(b.a) * b.r * 0.8, y = f.y + b.h + Math.sin(b.t * 0.5) * 2;
        _z.set(-Math.sin(b.a), Math.cos(b.t * 0.5) * 0.1, Math.cos(b.a) * 0.8).normalize();
        _y.set(-Math.cos(b.a) * 0.38, 1, -Math.sin(b.a) * 0.38);
        _x.crossVectors(_y, _z).normalize(); _y.crossVectors(_z, _x);
        _m.makeBasis(_x.multiplyScalar(b.s), _y.multiplyScalar(b.s), _z.multiplyScalar(b.s)).setPosition(x, y, z);
        const flap = smoothstep(-0.3, 0.5, Math.sin(b.t * 0.9));
        B.put(_m, b.c, [0, 0, 0, 0], [0, 0, 0, 0], [b.t * (2.1 - b.s * 0.5), 0, flap, 0]);
      }
    }
    B.end();
  }

  update(dt, ctx) {
    const cam = this.game.camera.position, { r, near, max } = this.reach;
    if ((this.tick -= dt) <= 0) {
      this.tick = 0.4;
      for (const s of this.sites) {
        const d = Math.hypot(s.x - cam.x, s.z - cam.z), high = Math.abs(cam.y - (s.y ?? heightAt(s.x, s.z)));
        const on = this.live.has(s), want = d < r * (on ? 1.15 : 1) && high < r && this.about(s);
        if (want && !on) this.live.set(s, this.wake(s));
        else if (!want && on) this.live.delete(s);
      }
    }
    for (const h of Object.values(this.herds)) { h.near.begin(); h.far.begin(); }
    let voice = null, vd = 45;
    for (const list of this.live.values()) for (const a of list) {
      const dc = a.pos.distanceTo(cam);
      this.think(a, dt, ctx);
      if (a.K.call && dc < vd && Math.random() < 0.3) { voice = a; vd = dc; }
      const H = this.herds[a.kind], h = dc < near * FAR_OF[a.kind] ? H.near : H.far;
      if (h.mesh.count >= max) continue;
      _s.setScalar(a.scale);
      const sn = Math.sin(a.yaw), cs = Math.cos(a.yaw), tp = Math.tan(a.pitch), tr = Math.tan(a.roll);
      // The back follows the slope; the legs stay upright under it.
      _z.set(sn, tp, cs); _x.set(cs, tr, -sn); _y.set(0, 1, 0);
      _m.makeBasis(_x, _y, _z).scale(_s).setPosition(a.pos.x, a.pos.y, a.pos.z);
      h.put(_m, a.tint, [a.phase, a.amp, a.neck, a.head], [a.look, a.run, a.bald, a.lie], [a.t, a.curl, 0, 0]);
    }
    for (const h of Object.values(this.herds)) { h.near.end(); h.far.end(); }
    this.updateFlocks(dt, cam);
    // Now and then one of them speaks.
    if ((this.quiet -= dt) < 0) {
      this.quiet = 7 + Math.random() * 12;
      if (voice && !ctx.talking) this.game.audio.play(voice.K.call, 0.28 * (1 - vd / 50), (voice.young ? 1.45 : 1) * (0.92 + Math.random() * 0.16));
    }
  }
}
