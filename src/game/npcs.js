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
    this.behave = opts.behave ?? 'idle'; // idle | sit | patrol | walkTo | chase | flung | down
    this.path = opts.path ?? null;
    this.pathI = 0;
    this.speed = opts.speed ?? 1.6;
    this.goal = null;
    this.alive = true;
    this.hp = opts.hp ?? 1;
    this.down = 0;
    this.clip = opts.clip ?? null; // a held clip name: sit, cry, look, fight, talk, bow
    this.t = Math.random() * 10;
    this.ground = (x, z, y) => this.groundY(x, z, y);
    this.watch = opts.watch ?? null; // a point or an Npc to look at, else whoever comes near
    this._eye = new THREE.Vector3();
    this.sees = 0;
    this.name = opts.name ?? null; // shown in conversation
    this.talk = opts.talk ?? null; // () => script, for "F  Talk to …"
    if (opts.at) this.place(opts.at, opts.yaw ?? 0);
    if (this.char.tail) game.scene.add(this.char.tail.mesh);
    this.rock = opts.rock ? 1 : 0; // he sits on a boulder, set under him once he is down
  }

  place(p, yaw = 0) {
    this.pos.copy(p);
    this.pos.y = this.groundY(p.x, p.z, p.y + 2);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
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

  /** Left standing, he looks about him now and then. */
  fidget(dt, ctx) {
    if (this.behave !== 'idle' || ctx.talking || !this.char.actions.look) { this.idleT = 4 + Math.random() * 8; return null; }
    this.idleT = (this.idleT ?? Math.random() * 10) - dt;
    if (this.idleT < -5) this.idleT = 7 + Math.random() * 12;
    return this.idleT < 0 ? 'look' : null;
  }

  walkTo(p, speed = this.speed) { this.behave = 'walkTo'; this.goal = p.clone(); this.speed = speed; }

  /** Knock the body flying from a blow at `from`. */
  fling(from, power = 1) {
    _v.subVectors(this.pos, from).setY(0).normalize();
    this.vel.set(_v.x * 13 * power, 3.5 + 4.5 * power, _v.z * 13 * power);
    this.behave = 'flung';
    this.hp -= 1;
    this.down = 0;
    this.lain = 0;
    this.char.fall(this.vel);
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
        const P = ctx.player;
        const d = this.pos.distanceTo(P);
        if (d > 3.2 * Math.max(1, ctx.playerSize * 0.6)) steer(P, this.speed);
        else this.yaw += angleDelta(this.yaw, Math.atan2(P.x - this.pos.x, P.z - this.pos.z)) * Math.min(1, dt * 6);
        break;
      }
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
            this.behave = 'chase';
            if (R) { this.yaw = R.yaw(); c.rise(); this.rest = 0.9; }
          } else this.behave = 'down';
        }
        break;
      }
    }
    const fallen = this.behave === 'flung' || this.behave === 'down';
    if (!fallen) this.pos.y = damp(this.pos.y, this.groundY(this.pos.x, this.pos.z, this.pos.y + 1.5), 14, dt);

    // Clip weights.
    const W = {};
    // Each step as long as the ground it covers, so that no foot skates.
    const own = c.gait, w = c.root.scale.x;
    if (c.actions.run) c.actions.run.timeScale = clamp(speed / (own.run * w), 0.7, 1.7);
    if (c.actions.walk) c.actions.walk.timeScale = clamp(speed / (own.walk * w), 0.6, 1.8);
    if (speed > 2.6) W.run = 1;
    else if (speed > 0.2) W.walk = 1;
    else if (this.clip && c.actions[this.clip]) W[this.clip] = 1;
    else W[this.fidget(dt, ctx) ?? 'idle'] = 1;
    c.act.flash = this.behave === 'chase' ? 'angry' : null;
    c.setWeights(W, dt, 6);
    c.pose.sit = damp(c.pose.sit, this.clip === 'sit' && !c.actions.sit && speed < 0.2 ? 1 : 0, 4, dt);
    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    let sink = 0;
    if (this.behave === 'down' && this.down > 4) {
      // The fallen sink away.
      sink = (this.down - 4) * 0.35;
      if (this.down > 7) this.alive = false;
    }
    const sitting = this.clip === 'sit' || this.clip === 'cry';
    _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    c.update(dt, { fwd: _w, right: _v.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)), toAnchor: null, time: this.t, sink, planted: fallen ? 0 : 1, seated: sitting, lean: fallen || sitting ? 0 : 0.8, ground: this.ground, gaze: this.gazeAt(ctx) });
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
      const far = d > 220;
      n.root.visible = !far;
      if (n.char.tail) n.char.tail.mesh.visible = !far;
      n.char.lod(d);
      if (far && n.behave !== 'patrol' && n.behave !== 'walkTo') continue;
      n.update(dt, ctx);
      if (!n.alive) this.remove(n);
    }
  }
}
