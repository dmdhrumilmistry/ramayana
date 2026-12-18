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
    this.sees = 0;
    this.name = opts.name ?? null; // shown in conversation
    this.talk = opts.talk ?? null; // () => script, for "F  Talk to …"
    if (opts.at) this.place(opts.at, opts.yaw ?? 0);
    if (this.char.tail) game.scene.add(this.char.tail.mesh);
  }

  place(p, yaw = 0) {
    this.pos.copy(p);
    this.pos.y = this.groundY(p.x, p.z, p.y + 2);
    this.yaw = yaw;
    this.vel.set(0, 0, 0);
  }

  groundY(x, z, y) {
    return Math.max(heightAt(x, z), this.game.world.collider.floorAt(x, z, y));
  }

  walkTo(p, speed = this.speed) { this.behave = 'walkTo'; this.goal = p.clone(); this.speed = speed; }

  /** Knock the body flying from a blow at `from`. */
  fling(from, power = 1) {
    _v.subVectors(this.pos, from).setY(0).normalize();
    this.vel.set(_v.x * 22 * power, 9 + 8 * power, _v.z * 22 * power);
    this.behave = 'flung';
    this.hp -= 1;
    this.down = 0;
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
        const P = ctx.player;
        const d = this.pos.distanceTo(P);
        if (d > 3.2 * Math.max(1, ctx.playerSize * 0.6)) steer(P, this.speed);
        else this.yaw += angleDelta(this.yaw, Math.atan2(P.x - this.pos.x, P.z - this.pos.z)) * Math.min(1, dt * 6);
        break;
      }
      case 'flung': {
        this.vel.y -= 23 * dt;
        this.pos.addScaledVector(this.vel, dt);
        const g = this.groundY(this.pos.x, this.pos.z, this.pos.y + 1);
        if (this.pos.y <= g && this.vel.y < 0) {
          this.pos.y = g;
          this.vel.multiplyScalar(0.3);
          if (this.vel.length() < 2) this.behave = this.hp > 0 ? 'chase' : 'down';
        }
        break;
      }
      case 'down':
        this.down += dt;
        break;
    }
    if (this.behave !== 'flung') this.pos.y = damp(this.pos.y, this.groundY(this.pos.x, this.pos.z, this.pos.y + 1.5), 14, dt);

    // Clip weights.
    const W = {};
    if (this.behave === 'flung' || this.behave === 'down') W.fall = 1;
    else if (speed > 2.6) W.run = 1;
    else if (speed > 0.2) W.walk = 1;
    else if (this.clip && c.actions[this.clip]) W[this.clip] = 1;
    else W.idle = 1;
    if (!c.actions.fall && W.fall) W.idle = 1;
    c.setWeights(W, dt, 6);
    c.pose.fall = damp(c.pose.fall, this.behave === 'flung' ? 1 : 0, 8, dt);
    c.pose.sit = damp(c.pose.sit, this.clip === 'sit' && !c.actions.sit && speed < 0.2 ? 1 : 0, 4, dt);
    this.root.position.copy(this.pos);
    this.root.rotation.set(this.behave === 'down' ? -Math.min(1.5, this.down * 4) : 0, this.yaw, 0);
    if (this.behave === 'down' && this.down > 4) {
      // The fallen sink away.
      this.root.position.y -= (this.down - 4) * 0.5;
      if (this.down > 7) this.alive = false;
    }
    _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    c.update(dt, { fwd: _w, right: _v.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)), toAnchor: null, time: this.t });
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
    n.char.dispose();
  }

  clear() {
    for (const n of this.list) { this.group.remove(n.root); if (n.char.tail) this.game.scene.remove(n.char.tail.mesh); n.char.dispose(); }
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
