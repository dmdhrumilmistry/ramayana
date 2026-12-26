// The people of the story: Aṅgada and Jāmbavān on Mahendra, Sītā under the
// simshapa, Rāvaṇa and his torch
// bearers, the Rākṣasa patrols of the night search, the presiding deity of
// Lanka at the wall, and the Kiṅkarās at the garden gate.
//
// Every one is a dressed, rigged Character driven by its clips. A cast
// member whose model file is missing is left out of the scene (the HUD says
// so); nothing is faked with primitive figures.

import * as THREE from 'three';
import { Character } from '../player/character.js';
import { BLOWS } from './combat.js';
import { spar } from './deeds.js';
import { layDown } from '../player/pain.js';
import { heightAt } from '../world/terrain.js';
import { assets } from '../world/assets.js';
import { clamp, damp, angleDelta, smoothstep } from '../core/math.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Npc {
  constructor(game, kind, gltf, opts = {}) {
    this.game = game;
    this.kind = kind;
    this.char = new Character(gltf, kind, opts);
    this.root = this.char.root;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.scale = opts.scale ?? 1;
    this.root.scale.setScalar(this.scale);
    this.was = null; // where he stood when last seen to
    this.behave = opts.behave ?? 'idle'; // idle | sit | patrol | walkTo | chase | flung | down
    this.path = opts.path ?? null;
    this.pathI = 0;
    this.speed = opts.speed ?? 1.6;
    this.goal = null;
    this.alive = true;
    this.hp = opts.hp ?? 5;
    for (const k of ['skill', 'might', 'haste', 'big', 'gentle', 'peace']) if (opts[k] != null) this[k] = opts[k];
    this.push = new THREE.Vector3(); // knocked back, he slides until his feet hold
    this.down = 0;
    this.clip = opts.clip ?? null; // a held clip name: sit, cry, look, fight, talk, bow
    this.t = Math.random() * 10;
    this.ground = (x, z, y) => this.groundY(x, z, y);
    this.watch = opts.watch ?? null; // a point or an Npc to look at, else whoever comes near
    this._eye = new THREE.Vector3();
    this.sees = 0;
    this.name = opts.name ?? null; // shown in conversation
    this.talk = opts.talk ?? null; // () => script, for "F  Talk to …"
    if (opts.dye) this.char.dye(opts.dye);
    this.seat = opts.seat ?? null; // { at, floor }: a throne
    this.foe = null; // whom he spars with
    this.foeman = opts.foeman ?? false; // an enemy, whatever his kind
    this.drawn = 0;
    this.knees = 0; // 1: down on both knees
    this.bed = opts.bed ?? null;
    if (this.bed && this.char.arm) this.char.arm.visible = false; // laid aside
    if (this.bed) { this.behave = 'sleep'; this.pos.copy(this.bed.at); } else if (opts.at) this.place(opts.at, opts.yaw ?? 0);
    if (this.char.tail) game.scene.add(this.char.tail.mesh);
    this.rock = opts.rock ? 1 : 0; // he sits on a boulder, set under him once he is down
  }

  place(p, yaw = 0) {
    this.borne = false;
    this.post = null;
    this.pos.copy(p);
    this.pos.y = this.groundY(p.x, p.z, p.y + 2);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
    if (this.behave === 'walkTo') { this.behave = 'idle'; this.goal = null; } // set down, he is no longer on his way
  }

  /** A boulder of the height he sits at. */
  setRock() {
    const g = assets.nature.get('rock1'), b = (g.computeBoundingBox(), g.boundingBox);
    const hips = this.char.bones.Hips.getWorldPosition(new THREE.Vector3());
    const m = (this.rock = new THREE.Mesh(g, this.game.mats.rock));
    // It stands behind his knees and goes down into the slope at every corner.
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), wide = 0.56 * this.scale, deep = 0.46 * this.scale;
    const x = hips.x - fx * (deep - 0.14 * this.scale), z = hips.z - fz * (deep - 0.14 * this.scale), top = hips.y - 0.085 * this.scale;
    let foot = top - 0.4;
    for (const a of [-1, 1]) for (const d of [-1, 1]) foot = Math.min(foot, heightAt(x + fz * wide * a + fx * deep * d, z - fx * wide * a + fz * deep * d));
    m.scale.set(wide / b.max.x, ((top - foot) * 1.7 + 0.2) / (b.max.y - b.min.y), deep / b.max.z);
    m.position.set(x, top - b.max.y * m.scale.y, z);
    m.rotation.y = this.yaw;
    m.castShadow = m.receiveShadow = true;
    this.game.scene.add(m);
  }

  groundY(x, z, y) {
    return Math.max(heightAt(x, z), this.game.world.collider.floorAt(x, z, y));
  }

  /** Whom he looks at: someone named, the one he hunts, or Hanumān if he sees him. */
  gazeAt(ctx) {
    if (this.watch) return this.watch.isVector3 ? this.watch : this.watch.char.bones.Head.getWorldPosition(this._eye);
    if (!ctx.player || this.clip === 'cry' || this.behave === 'patrol') return null;
    const d = this.pos.distanceTo(ctx.player);
    if (this.behave !== 'chase' && d > (this.talk || ctx.talkTo === this ? 14 : 5)) return null;
    return this._eye.copy(ctx.player).setY(ctx.player.y + 1.65 * ctx.playerSize);
  }

  /** Whom the thing in his hand might touch: Hanumān, and the nearest of his own. */
  beside(ctx) {
    const c = this.char;
    if (!c.arm || c.lodLevel > 0 || c.ragdoll || !ctx.lens || this.pos.distanceToSquared(ctx.lens) > 500) return null;
    const out = (this._by ??= []), hero = this.game.hero.char;
    out.length = 0;
    if (hero && !hero.ragdoll && this.pos.distanceToSquared(ctx.player) < (2.4 * this.scale + ctx.playerSize) ** 2) out.push({ char: hero });
    for (const o of this.game.cast.list) if (o !== this && !o.char.ragdoll && out.length < 4 && o.pos.distanceToSquared(this.pos) < (2.3 * this.scale) ** 2) out.push({ char: o.char });
    return out;
  }

  /** Left standing, he looks about him now and then. */
  fidget(dt, ctx) {
    if (this.behave !== 'idle' || ctx.talking || !this.char.actions.look) { this.idleT = 4 + Math.random() * 8; return null; }
    this.idleT = (this.idleT ?? Math.random() * 10) - dt;
    if (this.idleT < -5) this.idleT = 7 + Math.random() * 12;
    return this.idleT < 0 ? 'look' : null;
  }

  /** Lie asleep. bed: { at, yaw, side, holds }. */
  sleep(dt, ctx) {
    const c = this.char, b = this.bed, far = ctx.lens ? this.pos.distanceTo(ctx.lens) : 0;
    // Laid out once; then only those near enough to see breathe.
    this.lain = (this.lain ?? 0) + dt;
    if (this.lain > 2 && far > 26) return;
    layDown(this.root, b.at, b.yaw, b.side ?? 0, this.scale);
    this.pos.copy(b.at);
    c.setWeights({ idle: 1 }, dt, 9);
    c.act.flash = 'sleep';
    const e = this.root.matrixWorld.elements, s = this.scale;
    // His own right hand is at -x of the figure.
    c.update(dt, { right: _v.set(-e[0], -e[1], -e[2]).divideScalar(s).clone(), up: new THREE.Vector3(e[4], e[5], e[6]).divideScalar(s), fwd: new THREE.Vector3(e[8], e[9], e[10]).divideScalar(s),
      time: this.t, asleep: b, floor: b.at.y - 0.02, planted: 0, lean: 0, ground: this.ground, gaze: null });
  }

  walkTo(p, speed = this.speed) { this.borne = false; this.behave = 'walkTo'; this.goal = p.clone(); this.speed = speed; }

  /** Off his feet: thrown at `vel` by a blow that landed at `at`. */
  fling(vel, at) {
    this.vel.copy(vel); this.borne = false;
    this.behave = 'flung';
    this.down = 0;
    this.lain = 0;
    this.fell = false;
    this.push.set(0, 0, 0);
    if (this.mind) this.mind.blow = null;
    // One struck down before he was ever drawn has to be standing somewhere.
    this.root.position.copy(this.pos); this.root.rotation.set(0, this.yaw, 0); this.root.updateMatrixWorld(true);
    this.char.fall(this.vel, at);
  }

  /** Throw something: then(p) is called as it leaves his hand at p. */
  throws(then, len = 1.15, held = null) { if (!this.toss) this.toss = { t: 0, len, gone: false, then, held }; }

  /** A giant's foot comes down: it is heard, and the ground feels it. */
  tread(going, w) {
    const L = this.char.bones.LeftFoot, R = this.char.bones.RightFoot, g = this.game;
    if (!L || !R) return;
    const l = L.getWorldPosition(_v).y, r = R.getWorldPosition(_v).y, down = l < r ? L : R;
    if (Math.abs(l - r) < 0.03 * w) return;
    if (going && this.sole && down !== this.sole) {
      down.getWorldPosition(_v);
      const far = _v.distanceTo(g.camera.position), near = clamp(1.15 - far / (12 * w), 0, 1);
      g.audio.play('thud', 0.25 + 0.6 * near, clamp(1.1 / Math.sqrt(w), 0.33, 0.6));
      g.cam.shake = Math.max(g.cam.shake, near * clamp(w * 0.09, 0.2, 0.75));
      for (let i = 0; i < 7 + w * 2; i++) { const a = Math.random() * 6.28, q = (0.5 + Math.random()) * w * 0.32; g.fx.spawn('dust', _v.x + Math.cos(a) * 0.12 * w, this.pos.y + 0.1, _v.z + Math.sin(a) * 0.12 * w, Math.cos(a) * q, 0.4 + Math.random() * 0.5, Math.sin(a) * q, 0.9, 0.16 * w, 1); }
    }
    this.sole = down;
  }

  update(dt, ctx) {
    this.t += dt;
    const c = this.char;
    let speed = 0;
    const steer = (target, sp) => {
      _v.subVectors(target, this.pos).setY(0);
      const d = _v.length();
      if (d < 0.6) return d;
      const want = Math.atan2(_v.x, _v.z);
      this.yaw += angleDelta(this.yaw, want) * Math.min(1, dt * 5);
      const step = Math.min(d, sp * dt);
      this.pos.x += Math.sin(this.yaw) * step;
      this.pos.z += Math.cos(this.yaw) * step;
      speed = sp;
      return d;
    };
    if (this.behave === 'sleep') { this.sleep(dt, ctx); return; }
    if (this.turnTo !== undefined) {
      const d = angleDelta(this.yaw, this.turnTo);
      this.yaw += d * Math.min(1, dt * 5);
      if (Math.abs(d) < 0.01 || this.behave !== 'idle') this.turnTo = undefined;
    }
    switch (this.behave) {
      case 'patrol': {
        if (!this.path) break;
        const p = this.path[this.pathI];
        if (steer(p, this.speed) < 0.8) this.pathI = (this.pathI + 1) % this.path.length;
        break;
      }
      case 'walkTo':
        if (this.goal && steer(this.goal, this.speed) < 0.8) { this.behave = 'idle'; this.goal = null; }
        break;
      case 'chase': {
        if ((this.rest = Math.max(0, (this.rest ?? 0) - dt)) > 0) break; // still finding his feet
        const sp = this.game.combat.think(this, dt, ctx, steer);
        speed = Math.max(sp, this.push.length() * 0.6);
        break;
      }
      case 'spar': speed = Math.max(spar(this, dt, steer, this.game), this.push.length() * 0.6); break;
      case 'flung': case 'down': {
        const R = c.ragdoll;
        if (R) {
          R.update(dt, this.ground, this.game.world.collider);
          const h = R.pt.hips.p;
          this.pos.set(h.x, this.groundY(h.x, h.z, h.y + 0.6), h.z);
          // He lies a while; then he gets up, or does not.
          if (R.touched > 0.05) this.lain += dt;
        } else this.lain = 9;
        if (this.behave === 'down') this.down += dt;
        else if (this.lain > (this.hp > 0 ? 1.4 : 0.8)) {
          if (this.hp > 0) {
            this.behave = this.meek ? 'idle' : 'chase';
            if (this.meek) this.dazed = 1.6;
            if (R) { this.yaw = R.yaw(); c.rise(); this.rest = 0.9; }
          } else this.behave = 'down';
        }
        break;
      }
    }
    const fallen = this.behave === 'flung' || this.behave === 'down';
    if (!fallen && this.push.lengthSq() > 0.001) {
      this.pos.addScaledVector(this.push, dt);
      this.push.multiplyScalar(Math.exp(-7 * dt));
    }
    if (this.borne) { /* carried by a car or a boat: wherever it puts him */ } else if (this.behave === 'chase' || this.behave === 'spar' || (!fallen && this.push.lengthSq() > 0.2)) {
      // Walls stop him, whether he runs or is driven.
      _v.copy(this.pos); _v.y += 1.1 * this.scale;
      this.game.world.collider.resolveSphere(_v, 0.32 * this.scale);
      this.pos.x = _v.x; this.pos.z = _v.z;
    }
    if (!fallen && this.behave !== 'ride' && !this.seat && !this.borne) this.pos.y = damp(this.pos.y, this.groundY(this.pos.x, this.pos.z, this.pos.y + 1.5), 14, dt);

    // Clip weights.
    const W = {};
    // Each step as long as the ground it covers, so that no foot skates.
    const own = c.gait, w = c.root.scale.x, slow = w > 2 ? 0.25 : 0.6;
    // A scene may move him itself: then too he walks there, he does not slide.
    let astern = false;
    const own_way = !fallen && !this.hung && !this.seat && !this.borne && this.behave !== 'ride' && this.behave !== 'sleep' && this.knees < 0.1;
    if (own_way && this.was && dt > 0 && speed < 0.2 && this.push.lengthSq() < 0.2) {
      const dx = this.pos.x - this.was.x, dz = this.pos.z - this.was.z, v = Math.hypot(dx, dz) / dt;
      const went = v > 0.3 * w && v < 9 * Math.max(1, w) ? v : 0; // more than that and he was set down there
      this.drift = damp(this.drift ?? 0, went, 10, dt);
      if (this.drift > 0.25 * w) { speed = this.drift; astern = went > 0 && dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw) < 0; }
    } else this.drift = 0;
    (this.was ??= new THREE.Vector3()).copy(this.pos);
    if (c.actions.run) c.actions.run.timeScale = clamp(speed / (own.run * w), 0.7, 1.7);
    // Driven back, he steps back.
    const driven = this.push.lengthSq() > 1 && this.push.x * Math.sin(this.yaw) + this.push.z * Math.cos(this.yaw) < 0;
    if (c.actions.walk) c.actions.walk.timeScale = clamp(speed / (own.walk * w), slow, 1.8) * (driven || astern ? -1 : 1);
    // What is a run for a man is a stroll for a giant.
    if (speed > 2.6 * Math.max(1, w) && !driven && !astern) W.run = 1;
    else if (speed > 0.2) W.walk = 1;
    else if ((this.behave === 'chase' || this.behave === 'spar') && c.actions.fight) W.fight = 1;
    else if (this.behave === 'ride' && this.step) W[c.actions[this.step] ? this.step : 'idle'] = 1;
    else if ((this.seat || this.behave === 'ride') && c.actions.sit) W.sit = 1;
    else if (this.clip && c.actions[this.clip]) W[this.clip] = 1;
    else W[this.fidget(dt, ctx) ?? 'idle'] = 1;
    const mind = this.behave === 'chase' || this.behave === 'spar' ? this.mind : null;
    if (this.char.ragdoll) c.act.flash = c.ragdoll.hurt?.t > 0 ? 'pain' : null;
    else c.act.flash = c.pain.mood ?? (mind ? 'angry' : null);
    c.blow = mind?.blow ? { stop: mind.blow.stop, B: BLOWS[mind.blow.kind], u: mind.blow.t / mind.blow.len, pitch: this.behave === 'spar' ? 0 : this.game.combat.pitch(this) } : null;
    // A stone thrown: back over the head with it, and it leaves the hand as the arm comes through.
    const o = this.toss;
    if (o) {
      if (fallen || mind?.state === 'stagger') { o.held?.removeFromParent(); this.toss = null; }
      else {
        o.t += dt;
        c.blow = { B: BLOWS.hammer, u: Math.min(1, o.t / o.len), pitch: 0 };
        const at = (c.bones.RightHand ?? c.root).getWorldPosition(_w);
        if (o.held && !o.gone) { o.held.position.copy(at).y += 0.12 * w; o.held.rotation.x += dt * 1.5; }
        if (!o.gone && o.t > o.len * 0.6) { o.gone = true; o.then(at.clone()); }
        if (o.t >= o.len) this.toss = null;
      }
    }
    c.pose.ward = damp(c.pose.ward, mind?.state === 'guard' ? 1 : 0, 14, dt);
    c.pose.arms = damp(c.pose.arms, mind && mind.state !== 'close' ? 1 : 0, 8, dt);
    c.setWeights(W, this.seat && !this.off ? 9 : dt, 6);
    c.pose.draw = damp(c.pose.draw, this.drawn, 7, dt);
    c.pose.knees = damp(c.pose.knees, this.knees, 3.5, dt);
    c.pose.sit = damp(c.pose.sit, this.clip === 'sit' && !c.actions.sit && speed < 0.2 ? 1 : 0, 4, dt);
    if (this.behave !== 'ride' || this.borne) { this.root.position.copy(this.pos); if (this.hung) this.root.position.y += this.hung; this.root.rotation.set(0, this.yaw, 0); if (this.seat && this.off) this.root.position.add(this.off); }
    let sink = 0;
    const lies = this.lies ?? 16;
    if (this.behave === 'down' && this.down > lies) {
      // The fallen sink away.
      sink = (this.down - lies) * 0.35;
      if (this.down > lies + 3) this.alive = false;
    }
    const sitting = this.clip === 'sit' || this.clip === 'cry' || !!this.seat || (this.behave === 'ride' && !(this.step && this.step !== 'sit'));
    _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    c.update(dt, { others: this.beside(ctx), fwd: _w, right: _v.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)), toAnchor: null, time: this.t, sink, planted: fallen || this.behave === 'ride' || this.seat ? 0 : 1, seated: sitting, lean: fallen || sitting ? 0 : 0.8, ground: this.ground, gaze: this.gazeAt(ctx) });
    if (w > 2.4 && !fallen) this.tread(speed > 0.3 * w, w);
    if (this.seat && c.actions.sit?.getEffectiveWeight() > 0.9) {
      // Bring what he sits with to the seat, wherever the clip puts it.
      const h = c.bones.Hips.getWorldPosition(new THREE.Vector3()), t = this.seat.at;
      this.off ??= new THREE.Vector3();
      this.off.x += t.x - h.x; this.off.y += t.y + 0.10 * this.scale - h.y; this.off.z += t.z - h.z;
    }
    if (this.rock === 1 && sitting && c.actions.sit?.getEffectiveWeight() > 0.98) this.setRock();
    if (c.tail) {
      const hips = c.bones.Hips;
      const root = hips ? hips.getWorldPosition(_v) : _v.copy(this.pos).setY(this.pos.y + 0.95 * this.scale);
      root.addScaledVector(_w, -0.12 * this.scale).y -= 0.05 * this.scale;
      c.tail.update(dt, root, _w.negate(), this.scale, null, 0);
    }
  }

  /**
   * How much this guard notices the player this tick (0..1 per second).
   * Sight is a cone, shortened when the player is small and long by
   * lantern light; walls block it.
   */
  notice(player, size, night) {
    const eye = _v.set(this.pos.x, this.pos.y + 2 * this.scale, this.pos.z);
    _w.subVectors(player, eye);
    const d = _w.length();
    const range = (size < 0.7 ? 9 : size > 1.5 ? 60 : 24) * (night ? 1 : 1.6);
    if (d > range) return 0;
    const fwdx = Math.sin(this.yaw), fwdz = Math.cos(this.yaw);
    const cos = (_w.x * fwdx + _w.z * fwdz) / Math.max(1e-3, Math.hypot(_w.x, _w.z));
    const close = d < 2.2 * Math.max(1, size);
    if (cos < 0.45 && !close) return 0;
    _w.divideScalar(d);
    const hit = this.game.world.collider.raycast(eye.x, eye.y, eye.z, _w.x, _w.y, _w.z, d - 0.6);
    if (hit) return 0;
    return (1 - smoothstep(range * 0.3, range, d)) * (close ? 2 : 1) * clamp((cos - 0.45) / 0.3, 0.3, 1);
  }
}

/** The cast: loads models once, makes NPCs, updates and clears them. */
export class Cast {
  constructor(game, models) {
    this.game = game;
    this.models = models; // { kind: gltf | null }
    this.list = [];
    this.group = new THREE.Group();
    game.scene.add(this.group);
  }

  has(kind) { return !!this.models[kind]; }

  add(kind, opts) {
    const gltf = this.models[kind];
    if (!gltf) return null;
    const n = new Npc(this.game, kind, gltf, opts);
    this.list.push(n);
    this.group.add(n.root);
    return n;
  }

  remove(n) {
    const i = this.list.indexOf(n);
    if (i >= 0) this.list.splice(i, 1);
    this.group.remove(n.root);
    if (n.char.tail) this.game.scene.remove(n.char.tail.mesh);
    if (n.rock?.isMesh) this.game.scene.remove(n.rock);
    n.char.dispose();
  }

  clear() {
    for (const n of this.list) { this.group.remove(n.root); if (n.char.tail) this.game.scene.remove(n.char.tail.mesh); if (n.rock?.isMesh) this.game.scene.remove(n.rock); n.char.dispose(); }
    this.list.length = 0;
  }

  update(dt, ctx) {
    const cam = this.game.camera.position;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i];
      // Far figures skip animation work, and drop detail as they recede.
      const d = n.pos.distanceTo(cam);
      const far = d > 220 * Math.max(1, n.scale / 3);
      n.root.visible = !far && !n.veiled;
      if (n.char.tail) n.char.tail.mesh.visible = !far;
      n.char.lod(n.scale > 4 ? d / (n.scale * 0.6) : d);
      if (far && !['patrol', 'walkTo', 'chase', 'flung'].includes(n.behave)) continue;
      if (n.behave === 'ride') n.root.visible = true;
      n.update(dt, ctx);
      if (!n.alive) this.remove(n);
    }
  }
}
