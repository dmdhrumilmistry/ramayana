// The people of the land, who are not of the story but live beside it: the
// townsfolk of Laṅkā in its avenues and squares, sages at their hermitage on
// Mahendra, and the vānaras of the search party resting on its slope.
//
// Each group has its place. Only those near the camera are there at any
// moment, and a figure that is no longer needed becomes the next one.

import * as THREE from 'three';
import { Npc } from './npcs.js';
import { heightAt } from '../world/terrain.js';
import { LANKA, KISHKINDHA } from '../world/layout.js';
import { rng, angleDelta, damp } from '../core/math.js';
import * as SAY from './smalltalk.js';

const AVENUES = LANKA.gates.map((g) => g.a);
const HEIGHT = { citizen: 1.84, lady: 1.68, sage: 1.78, vanara: 1.70 };
const NAME = { citizen: 'Townsman', lady: 'Townswoman', sage: 'Sage', vanara: 'Vānara' };
const DYES = {
  citizen: ['#ffffff', '#e8b04a', '#b8483a', '#5a8a6a', '#4a6a9a', '#d8875a', '#8a5a7a', '#c8b48a'],
  lady: ['#c8324a', '#2a8a7a', '#d88a2a', '#7a3a8a', '#3a5aa8', '#e86a7a', '#5a8a3a', '#f0d060'],
  sage: ['#ffffff', '#ffe0c0'],
  vanara: ['#b86a3a', '#6a7a3a', '#a83a2a', '#c89a4a', '#5a6a7a'],
};
// How far off people are there, how many, and how soon they are drawn plainly.
const CROWD = { high: { r: 78, max: 14, plain: 2.2 }, medium: { r: 62, max: 9, plain: 2.4 }, low: { r: 44, max: 5, plain: 3.6 } };

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

class Resident extends Npc {
  /** Take up a place in the world, as someone new. */
  settle(o) {
    this.o = o;
    this.behave = o.path ? 'patrol' : 'idle';
    this.path = o.path ?? null;
    this.pathI = 0;
    this.speed = 1.15 + (o.seed % 7) * 0.05;
    this.clip = o.clip ?? null;
    this.restClip = o.clip ?? null;
    this.watch = null;
    this.mate = null;
    this.goal = null;
    this.turnTo = undefined;
    this.pause = 4 + (o.seed % 11);
    this.fright = 0; this.dazed = 0; this.meek = false; this.push.set(0, 0, 0);
    if (this.char.ragdoll) this.char.ragdoll = null;
    this.owed = 0;
    this.char.act.rest();
    this.place(o.at, o.yaw);
    this.char.tail && (this.char.tail.init = false);
    this.dye(o.dye);
    this.root.scale.setScalar((this.scale = o.scale));
  }

  dye(c) { if (this.dyed !== c) this.char.dye((this.dyed = c)); }
}

export class Folk {
  constructor(game, tier) {
    this.game = game;
    this.models = {};
    this.list = [];   // those who are here
    this.spare = [];  // figures waiting to be someone
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.places = this.gather();
    this.setTier(tier);
    this.tick = 0;
  }

  setTier(t) { this.crowd = CROWD[t] ?? CROWD.medium; }

  /** Everyone there is: { kind, at, yaw, path?, clip?, with? }. */
  gather() {
    const out = [], R = rng(515), P = this.game.P;
    const add = (kind, x, z, o = {}) => {
      const e = { kind, x, z, at: new THREE.Vector3(x, heightAt(x, z), z), yaw: R() * 6.28, seed: Math.floor(R() * 1e6), dye: R.pick(DYES[kind]), scale: R.range(0.95, 1.05), ...o };
      out.push(e);
      return e;
    };
    const either = () => (R() < 0.5 ? 'citizen' : 'lady');
    // Two in conversation, turned to each other.
    const pair = (x, z, a, b, o = {}) => {
      const t = R() * 6.28, d = 0.62;
      const p = add(a, x - Math.sin(t) * d, z - Math.cos(t) * d, { yaw: t, ...o }), q = add(b, x + Math.sin(t) * d, z + Math.cos(t) * d, { yaw: t + Math.PI, ...o });
      p.mate = q; q.mate = p;
    };
    for (const a of AVENUES) {
      const at = (r, s) => [Math.cos(a) * r - Math.sin(a) * s, Math.sin(a) * r + Math.cos(a) * s];
      const V = (r, s) => { const [x, z] = at(r, s); return new THREE.Vector3(x, heightAt(x, z), z); };
      // Up one side of the avenue and down the other.
      for (let r = 170; r < 400; r += 26) {
        const s = R.range(1.2, 4.6), b = Math.min(404, r + R.range(40, 70)), up = R() < 0.5;
        const path = up ? [V(b, s), V(b, -s), V(r, -s), V(r, s)] : [V(r, -s), V(r, s), V(b, s), V(b, -s)];
        const from = V((r + b) / 2, up ? s : -s);
        add(either(), from.x, from.z, { path, place: 'city' });
      }
      for (let r = 186; r < 400; r += 34) { const [x, z] = at(r, R.sign() * R.range(5.4, 6.6)); pair(x, z, either(), either(), { place: 'city' }); }
      // Those who keep the gate company, outside.
      const [x, z] = at(LANKA.moatR1 + 22, R.sign() * 7);
      pair(x, z, 'citizen', either(), { place: 'gate' });
    }
    for (const q of P.squares) {
      pair(q.x + R.range(-5, 5), q.z + R.range(-5, 5), either(), either(), { place: 'city' });
      const w = 4.4, y = 0, c = [[-w, -w], [w, -w], [w, w], [-w, w]].map(([u, v]) => new THREE.Vector3(q.x + u, y, q.z + v));
      add(either(), c[0].x, c[0].z, { path: R() < 0.5 ? c : c.slice().reverse(), place: 'city' });
    }
    // Who keeps the stalls, and those who stop at them.
    for (const s of P.stalls ?? []) {
      const kind = s.place === 'kishkindha' ? 'vanara' : either(), buys = s.place === 'kishkindha' ? 'vanara' : either();
      const k = add(kind, s.keeper.x, s.keeper.z, { yaw: s.yaw, place: s.place, stall: s.goods, fitted: true }); k.at.y = s.y;
      if (R() < 0.6) {
        const b = add(buys, s.buyer.x, s.buyer.z, { yaw: s.yaw + Math.PI, place: s.place }); b.at.y = s.y;
        k.mate = b; b.mate = k; b.fitted = true;
      }
    }
    // On Mahendra, about the place where the search party has sat down.
    const M = P.mahendra, sx = M.x - 30, sz = M.z + 70;
    const by = (dx, dz, k, o) => add(k, sx + dx, sz + dz, { place: 'hill', ...o });
    pair(sx + 9, sz + 3, 'vanara', 'vanara', { place: 'hill' });
    pair(sx - 9, sz + 8, 'vanara', 'vanara', { place: 'hill' });
    by(6, -9, 'vanara', { yaw: 0.2 });
    by(-7, -6, 'vanara', { yaw: 0.9 });
    by(14, 9, 'vanara', { yaw: -1.4 });
    const g = (dx, dz) => new THREE.Vector3(sx + dx, 0, sz + dz);
    by(16, -2, 'vanara', { path: [g(16, -2), g(20, 10), g(10, 16), g(6, 8)] });
    // The hermitage, beside its cattle.
    pair(sx - 18, sz + 15, 'sage', 'sage', { place: 'hill' });
    by(-24, 12, 'sage', { path: [g(-24, 12), g(-15, 20), g(-10, 14), g(-18, 9)] });
    // Kiṣkindhā: vānaras about the court and the way to the gate.
    const K = P.kishkindha, kg = KISHKINDHA.gate, K2 = (r, s) => [K.x + Math.sin(kg) * r + Math.cos(kg) * s, K.z + Math.cos(kg) * r - Math.sin(kg) * s], KV = (r, s) => { const [x, z] = K2(r, s); return new THREE.Vector3(x, heightAt(x, z), z); };
    for (const [r, s] of [[30, 16], [30, -16], [6, 24], [6, -24], [66, 8], [92, -4]]) { const [x, z] = K2(r, s); pair(x, z, 'vanara', 'vanara', { place: 'kishkindha' }); }
    for (const s of [4, -5]) { const q = KV(20, s); add('vanara', q.x, q.z, { path: [KV(20, s), KV(86, s), KV(86, s * 0.4), KV(20, s * 0.4)], place: 'kishkindha' }); }
    // The hermits of Pampā.
    const H = P.hermitage;
    pair(H.x + 5, H.z + 3, 'sage', 'sage', { place: 'pampa' });
    add('sage', H.x - 4, H.z + 9, { place: 'pampa', path: [new THREE.Vector3(H.x - 4, 0, H.z + 9), new THREE.Vector3(H.x + 9, 0, H.z + 8)] });
    // Mithilā: the road to Janaka's hall and the houses about it.
    const J = P.mithila;
    if (J) {
      for (const [x, z] of [[5, 46], [-6, 60], [4, 74], [-5, -46], [6, -62], [30, 34], [-32, 30], [34, -28], [-30, -34]]) pair(J.x + x, J.z + z, either(), either(), { place: 'mithila' });
      const W = (x, z) => new THREE.Vector3(J.x + x, heightAt(J.x + x, J.z + z), J.z + z);
      for (const s of [3, -3]) { const q = W(s, 52); add(either(), q.x, q.z, { path: [W(s, 36), W(s, 80), W(s * 0.4, 80), W(s * 0.4, 36)], place: 'mithila' }); }
    }
    // Ayodhyā: its avenues and the square about the hall.
    const A = P.ayodhya;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, at = (r, s) => [A.x + Math.cos(a) * r - Math.sin(a) * s, A.z + Math.sin(a) * r + Math.cos(a) * s], W = (r, s) => { const [x, z] = at(r, s); return new THREE.Vector3(x, A.y, z); };
      for (const r of [44, 82, 128]) { const [x, z] = at(r, R.sign() * 5.6); pair(x, z, either(), either(), { place: 'ayodhya' }); }
      for (const [r, b] of [[50, 100], [92, 160]]) { const s = R.range(1.5, 4), q = W((r + b) / 2, s); add(either(), q.x, q.z, { path: [W(b, s), W(b, -s), W(r, -s), W(r, s)], place: 'ayodhya' }); }
      const [x, z] = at(30, 14); pair(x, z, either(), i % 2 ? 'sage' : either(), { place: 'ayodhya' });
    }
    return out;
  }

  about(o) {
    // Nobody wanders through the middle of a scene.
    const c = this.game.story?.now?.clearing?.(this.game);
    return !(c && Math.hypot(o.x - c.x, o.z - c.z) < c.r) && this.present(o);
  }
  present(o) {
    const g = this.game, i = g.story?.id;
    if (o.place === 'kishkindha') return true;
    if (o.place === 'hill' && o.kind === 'vanara') return i === 'mahendra' || i === 'leap' || i === 'home';
    // At night most of the city is indoors.
    if (o.place === 'city' && g.hour > 0.75 && o.seed % 5 < 2) return false;
    // Few stay out in the rain.
    if ((o.place === 'city' || o.place === 'ayodhya') && g.weather.rain > 0.35 && !o.stall && o.seed % 5 < 3) return false;
    return true;
  }

  /** The city is burning, or the garden is being fought over. */
  get panic() { const g = this.game; return g.fire?.count > 0 || g.story?.id === 'fire' || g.story?.id === 'gate' || g.story?.id === 'fall'; }

  model(kind) {
    this.game.fetch([kind]);
    this.models[kind] = this.game.cast.models[kind] ?? null;
    return this.models[kind];
  }

  /** Is there room to stand here, or to walk from here to there? */
  free(x, z, to = null) {
    const C = this.game.world.collider, y = Math.max(heightAt(x, z), 0) + 0.9;
    if (to) {
      const dx = to.x - x, dz = to.z - z, d = Math.hypot(dx, dz) || 1;
      return [-0.35, 0.35].every((s) => !C.raycast(x - (dz / d) * s, y, z + (dx / d) * s, dx / d, 0, dz / d, d));
    }
    for (let k = 0; k < 8; k++) if (C.raycast(x, y, z, Math.cos(k * 0.785), 0, Math.sin(k * 0.785), 0.75)) return false;
    return !C.raycast(x, y + 3, z, 0, -1, 0, 3.4);
  }

  /** Move a place aside, with whoever shares it, until there is room. */
  fit(o) {
    if (o.fitted) return;
    const all = o.mate ? [o, o.mate] : [o];
    for (const q of all) q.fitted = true;
    if (o.path) {
      // A walk that something stands in the way of is cut short of it.
      const p = o.path;
      if (p.some((a, i) => !this.free(a.x, a.z, p[(i + 1) % p.length]))) {
        const i = p.findIndex((a, k) => this.free(a.x, a.z) && this.free(a.x, a.z, p[(k + 1) % p.length]));
        if (i >= 0) { o.path = [p[i], p[(i + 1) % p.length]]; o.at.copy(p[i]).y = heightAt(p[i].x, p[i].z); } else o.path = null;
      }
      if (o.path) return;
    }
    for (let n = 0; n < 24; n++) {
      const r = n * 0.35, a = n * 2.4, dx = Math.cos(a) * r, dz = Math.sin(a) * r;
      if (!all.every((q) => this.free(q.at.x + dx, q.at.z + dz))) continue;
      for (const q of all) { q.at.x += dx; q.at.z += dz; q.at.y = heightAt(q.at.x, q.at.z); q.x = q.at.x; q.z = q.at.z; }
      return;
    }
  }

  enter(o) {
    const g = this.game, model = this.model(o.kind);
    if (!model) return false;
    this.fit(o);
    const i = this.spare.findIndex((n) => n.kind === o.kind);
    const n = i >= 0 ? this.spare.splice(i, 1)[0] : new Resident(g, o.kind, model, { height: HEIGHT[o.kind], name: NAME[o.kind] });
    this.group.add(n.root);
    if (n.char.tail) g.scene.add(n.char.tail.mesh);
    n.settle(o);
    n.talk = () => this.words(n);
    this.list.push(n);
    return true;
  }

  leave(n) {
    this.list.splice(this.list.indexOf(n), 1);
    this.group.remove(n.root);
    if (n.char.tail) this.game.scene.remove(n.char.tail.mesh);
    if (this.spare.length < 8) this.spare.push(n);
    else n.char.dispose();
  }

  /** Something to say, one thing after another. */
  words(n) {
    const g = this.game, i = g.story.id, p = n.o?.place;
    const me = g.self ?? 'Hanumān', prince = me !== 'Hanumān', goods = n.o?.stall;
    const set = goods ? SAY.stall[goods] : p === 'mithila' ? (i === 'bow' ? SAY.mithilaBow : SAY.mithila) : prince ? SAY.toPrince : p === 'ayodhya' ? SAY.ayodhya : p === 'kishkindha' ? SAY.kishkindha : p === 'pampa' ? SAY.pampa : n.kind === 'vanara' ? (i === 'home' ? SAY.vanaraHome : SAY.vanara) : n.kind === 'sage' ? SAY.sage : g.hour > 0.7 ? SAY.night : n.kind === 'lady' ? SAY.lady : SAY.citizen;
    this.said ??= new Map();
    const k = this.said.get(set) ?? 0;
    this.said.set(set, k + 1);
    // Fruit puts heart into him.
    if (goods === 'fruitstand' && g.combat.health < g.combat.max) { g.combat.health = Math.min(g.combat.max, g.combat.health + g.combat.max * 0.4); g.hud.setStrip('The fruit does you good.'); }
    return set[k % set.length](n.name, me);
  }

  /** Is he in the picture? Nobody goes home by vanishing. */
  seen(n) {
    const c = this.game.camera, d = _v.subVectors(n.pos, c.position), L = d.length();
    return L < 60 && d.dot(c.getWorldDirection(_w)) > L * 0.55;
  }

  /** Who he may speak to: no one while he hides, or while they run. */
  get talkers() { return this.game.stealth || this.panic ? [] : this.list; }

  live(n, dt, ctx) {
    const P = ctx.player, d = Math.hypot(P.x - n.pos.x, P.z - n.pos.z), level = Math.abs(P.y - n.pos.y) < 8, o = n.o;
    const talked = Object.values(this.game.dialogue.npcs ?? {}).includes(n) && this.game.dialogue.active;
    if (n.behave === 'flung' || n.behave === 'down') return;
    if (n.dazed > 0) { n.dazed -= dt; if (n.dazed <= 0) { n.meek = false; n.char.act.rest(); n.home = !o.path; if (o.path) n.behave = 'patrol'; } return; }
    // Alarm: a fire, a giant, or someone coming down out of the sky.
    const scare = this.panic ? 1.5 : level && ((ctx.landed > 0.55 && d < 13) || (ctx.playerSize > 2 && d < 12 * ctx.playerSize) || (ctx.speed > 17 && d < 7)) && o.kind !== 'vanara' ? 3.5 : 0;
    if (scare && !talked) {
      if (n.fright <= 0) n.wayOut = Math.atan2(n.pos.x - P.x, n.pos.z - P.z) + (o.seed % 9 - 4) * 0.12;
      n.fright = Math.max(n.fright, scare);
    }
    if (n.fright > 0) {
      n.fright -= dt;
      n.char.act.mood = 'fear';
      // Away, along whatever way is open.
      _v.set(n.pos.x + Math.sin(n.wayOut) * 3, 0, n.pos.z + Math.cos(n.wayOut) * 3);
      _v.y = n.groundY(_v.x, _v.z, n.pos.y + 1.2);
      const hit = this.game.world.collider.raycast(n.pos.x, n.pos.y + 0.9, n.pos.z, Math.sin(n.wayOut), 0, Math.cos(n.wayOut), 2.6);
      if (hit || Math.abs(_v.y - n.pos.y) > 1.8 || _v.y < 1.5) { n.wayOut += 1.1 + (o.seed % 3) * 0.3; n.behave = 'idle'; } else n.walkTo(_v, 4.4 + (o.seed % 5) * 0.2);
      n.clip = null; n.watch = null;
      if (n.fright <= 0) { n.behave = o.path ? 'patrol' : 'idle'; n.char.act.rest(); n.home = !o.path; }
      return;
    }
    if (n.home && n.behave === 'idle') { n.home = false; n.walkTo(o.at, 1.4); return; }
    if (n.behave === 'walkTo') return;
    if (talked) { if (n.behave === 'patrol') n.behave = 'idle'; return; }
    // Someone unusual stands before them.
    const met = level && d < 4.2 * Math.max(1, ctx.playerSize) && ctx.speed < 6;
    if (o.path) {
      n.speed = (1.15 + (o.seed % 7) * 0.05) * (1 + 0.75 * this.game.weather.rain); // nobody strolls in a downpour
      n.pause -= dt;
      if (met) { n.behave = 'idle'; n.pause = Math.max(n.pause, -4); n.turnTo = Math.atan2(P.x - n.pos.x, P.z - n.pos.z); } else if (n.behave === 'idle' && n.pause < -3 - (o.seed % 4)) { n.behave = 'patrol'; n.pause = 9 + Math.random() * 16; } else if (n.behave === 'patrol' && n.pause < 0) n.behave = 'idle';
      return;
    }
    const mate = o.mate && this.list.find((m) => m.o === o.mate);
    if (met) { n.turnTo = Math.atan2(P.x - n.pos.x, P.z - n.pos.z); n.clip = null; n.watch = null; n.char.act.text = null; return; }
    if (mate && mate.behave === 'idle' && mate.fright <= 0) {
      // They take turns.
      if (Math.abs(angleDelta(n.yaw, o.yaw)) > 0.05 && n.turnTo === undefined) n.turnTo = o.yaw;
      n.watch = mate;
      const beat = 5 + (Math.min(o.seed, o.mate.seed) % 4), mine = Math.floor(ctx.time / beat) % 2 === (o.seed > o.mate.seed ? 1 : 0);
      if (mine !== n.mine) {
        n.mine = mine;
        if (mine) { n.clip = 'talk'; n.char.act.speak(SAY.murmur[Math.floor(Math.random() * SAY.murmur.length)], ['warm open', 'think open', 'joy sweep', 'warm heart'][Math.floor(Math.random() * 4)]); } else { n.clip = null; n.char.act.listen('warm'); }
      }
    } else { n.watch = null; n.clip = n.restClip; }
  }

  update(dt, ctx) {
    const cam = this.game.camera.position, { r, max, plain } = this.crowd;
    if ((this.tick -= dt) <= 0) {
      this.tick = 0.25;
      const talking = this.game.dialogue.active ? Object.values(this.game.dialogue.npcs ?? {}) : [];
      for (const n of [...this.list]) if ((Math.hypot(n.pos.x - cam.x, n.pos.z - cam.z) > r * 1.25 || Math.abs(n.pos.y - cam.y) > r * 1.2 || (!this.about(n.o) && !this.seen(n))) && !talking.includes(n)) this.leave(n);
      if (this.list.length < max) {
        // The nearest of those missing, one at a time: making a figure takes a moment.
        let best = null, bd = r;
        for (const o of this.places) {
          const d = Math.hypot(o.x - cam.x, o.z - cam.z);
          if (d < bd && Math.abs(o.at.y - cam.y) < r && this.about(o) && !this.list.some((n) => n.o === o)) { bd = d; best = o; }
        }
        if (best) this.enter(best);
      }
    }
    this.beat = (this.beat ?? 0) + 1;
    for (const n of this.list) {
      this.live(n, dt, ctx);
      const d = n.pos.distanceTo(cam);
      n.char.lod(d * (this.game.talkingTo === n ? 1 : plain));
      // Those farther off move at half or a third of the frames, by turns.
      n.owed = (n.owed ?? 0) + dt;
      const every = d < 24 ? 1 : d < 45 ? 2 : 3;
      if (every > 1 && (this.beat + n.o.seed) % every) continue;
      n.update(n.owed, ctx);
      n.owed = 0;
    }
  }
}
