// A sprung chase camera. Intent (yaw, pitch, zoom) belongs to the player;
// the rendered angle adds the camera's own moods on top: the boom stretches
// with speed, the lens widens in flight, the view banks into turns, comes
// round behind the travel when left alone, and never sinks into a wall.

import * as THREE from 'three';
import { clamp, damp, smoothstep, angleDelta } from '../core/math.js';
import { heightAt } from '../world/terrain.js';
import { FLY_LEVEL } from './motor.js';

// How far the lens keeps from anything solid: more than its near edge at the
// widest view, so that it never cuts a wall or a tree open.
const CLEAR = 0.42;
// Ways round when there is no room behind him: turned, raised, and what each is worth avoiding.
const WAYS = [[0, 0.4, 0.1], [0, 0.8, 0.25], [0.5, 0.2, 0.3], [-0.5, 0.2, 0.3], [0.5, 0.7, 0.4], [-0.5, 0.7, 0.4], [0, 1.0, 0.7], [1.1, 0.35, 0.6], [-1.1, 0.35, 0.6], [1.1, 0.9, 0.75], [-1.1, 0.9, 0.75], [1.9, 0.5, 1.1], [-1.9, 0.5, 1.1], [3.1, 0.5, 1.3]];
const _e = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3();

export class ChaseCam {
  constructor(camera, collider) {
    this.cam = camera;
    this.collider = collider;
    this.yaw = Math.PI;
    this.pitch = 0.18;
    this.zoom = 6;
    this.arm = 6;
    this.fov = 55;
    this.roll = 0;
    this.rest = 0;
    this.pivot = new THREE.Vector3();
    this.shake = 0;
    this.face = null; // { yaw, t } a timed turn toward a target
    this.cut = true;
    this.over = this.aside = 0;
    this.swing = { y: 0, p: 0 };
    this.gap = 6;
    this.cinematic = null; // { pos, look, t } overrides
  }

  faceTo(target, from) {
    const yaw = Math.atan2(-(target.x - from.x), -(target.z - from.z));
    this.face = { from: this.yaw, to: this.yaw + angleDelta(this.yaw, yaw), t: 0 };
  }

  /** How far the lens can stand off along `dir` with `gap` clear all round it. */
  reach(dir, far, gap) {
    const o = this.pivot, C = this.collider;
    let best = far;
    const see = (x, y, z) => {
      const h = C.raycast(o.x + x * 0.3, o.y + y * 0.3, o.z + z * 0.3, dir.x, dir.y, dir.z, best + gap);
      if (h) best = Math.min(best, h.t - gap / Math.max(0.35, Math.abs(h.nx * dir.x + h.ny * dir.y + h.nz * dir.z)));
      // The same boom's far end, spread as wide as the lens.
      _d.set(dir.x * best + x, dir.y * best + y, dir.z * best + z);
      const l = _d.length();
      if (l < 0.01) return;
      _d.divideScalar(l);
      const k = C.raycast(o.x, o.y, o.z, _d.x, _d.y, _d.z, l);
      if (k) best = Math.min(best, k.t - 0.1);
    };
    _w.set(dir.z, 0, -dir.x).normalize().multiplyScalar(gap);
    _e.crossVectors(dir, _w);
    see(0, 0, 0);
    see(_w.x, _w.y, _w.z); see(-_w.x, -_w.y, -_w.z); see(_e.x, _e.y, _e.z); see(-_e.x, -_e.y, -_e.z);
    return Math.max(best, 0.35);
  }

  update(dt, look, zoom, m) {
    const flying = m.mode === 'fly';
    if (Math.abs(look.x) + Math.abs(look.y) > 1e-5) this.rest = 0; else this.rest += dt;
    this.still = Math.abs(look.x) + Math.abs(look.y) > 1e-5 ? 0 : (this.still ?? 0) + dt; // since the player last turned the view
    this.yaw -= look.x;
    this.pitch = clamp(this.pitch + look.y, -1.0, 1.25);
    this.zoom = clamp(this.zoom + zoom * 0.6, 2.5, 14);

    if (this.face) {
      this.face.t += dt / 0.3;
      const k = smoothstep(0, 1, this.face.t);
      this.yaw = this.face.from + (this.face.to - this.face.from) * k;
      if (this.face.t >= 1) this.face = null;
      this.rest = 0;
    }

    const v = m.vel;
    const hs = Math.hypot(v.x, v.z);
    const speed = v.length();
    const flight = smoothstep(4, 21, speed) * (m.mode === 'ground' ? 0.3 : 1);
    const rush = smoothstep(35, 100, speed);

    // Come round behind the travel when the player leaves the view alone.
    if (!flying && this.rest > 0.9 && hs > 6 && m.mode !== 'climb') {
      const behind = Math.atan2(-v.x, -v.z);
      const d = angleDelta(this.yaw, behind);
      // Not when he runs back toward the lens: since movement is relative to
      // the view, swinging round would bend a straight run into a circle.
      const toward = m.mode === 'ground' ? 1 - smoothstep(1.7, 2.5, Math.abs(d)) : 1;
      this.yaw += clamp(d * 1.85, -1.42, 1.42) * smoothstep(0.9, 1.9, this.rest) * smoothstep(6, 18, hs) * toward * dt;
    }
    // In the air, tip the view with the fall.
    if (!flying && this.rest > 0.8 && m.mode !== 'ground') {
      const want = 0.22 + 0.3 * clamp(-v.y / 29, -0.78, 1);
      this.pitch = damp(this.pitch, want, 1.6 * flight, dt);
    }

    // In flight the view is the rudder: left alone a while, it settles back
    // to the level-flight tilt so a glance down doesn't become a long dive.
    if (flying && this.rest > 2) this.pitch = damp(this.pitch, FLY_LEVEL, 0.7, dt);

    // Pivot: the chest, lagging a little so steps and catches don't jolt.
    const s = m.size;
    const target = this.fallen ? this.fallen.clone().setY(this.fallen.y + 0.5 * s) : new THREE.Vector3(m.pos.x, m.pos.y + 1.55 * s, m.pos.z);
    const cut = this.cut;
    if (cut) { this.pivot.copy(target); this.cut = false; this.look_ = 0; }
    const lag = 1 - Math.exp(-dt * (16 + 14 * flight));
    this.pivot.lerp(target, lag);

    // Boom length: longer with speed and with size.
    // Drawing a bow: in close over the shoulder, the lens narrowed on the mark.
    const aim = (this.aimK = damp(this.aimK ?? 0, this.aim ?? 0, 9, dt));
    if (this.aim) this.rest = 0;
    const want = (this.zoom + (2.3 - this.zoom) * aim + 2.2 * flight + 3 * rush + (flying ? 1 + 4 * (m.lift ?? 1) : 0) + (this.wide = damp(this.wide ?? 0, m.feat ? 3.2 : m.blow || this.battle ? 1 : 0, 2.5, dt))) * Math.max(0.55, Math.pow(s, 0.85));
    // Collision: pull in to just short of whatever is between.
    const dir = new THREE.Vector3(), side = _u.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)), room = this.fallen ? 2 : 2.4 * s;
    const boom = (aside, up) => {
      const y = this.yaw + aside, p = Math.min(this.pitch + up, Math.max(this.pitch, 1.05)), cp = Math.cos(p), sp = Math.sin(p);
      dir.set(Math.sin(y) * cp, sp, Math.cos(y) * cp);
      // Over the shoulder, a little: the boom itself leans that way.
      dir.multiplyScalar(want).addScaledVector(side, (0.45 + 0.27 * aim) * Math.min(1, s)).divideScalar(want);
      const long = dir.length();
      dir.divideScalar(long);
      const gap = Math.min(CLEAR, 0.3 * s + 0.12), l = Math.min(want, this.reach(dir, want * long, gap));
      // In a tight place the lens makes do with less air about it.
      return l < room ? Math.max(l, Math.min(room, this.reach(dir, room, 0.18))) : l;
    };
    // With his back to a wall there is no room behind him: rise over it, or
    // go round to whichever side has some.
    const swing = this.swing;
    if (this.cinematic) swing.y = swing.p = 0;
    else if ((this.look_ = (this.look_ ?? 0) - 1) <= 0) {
      this.look_ = 5;
      const l0 = boom(0, 0);
      let best = Math.min(l0, room) + (swing.y || swing.p ? 0 : 0.25 * s), y = 0, p = 0;
      if (l0 < room) for (const [a, u, cost] of WAYS) {
        const held = a === swing.y && u === swing.p ? 0.5 * s : 0; // no flitting between two as good
        if (room - cost * s + held <= best) continue;
        const l = Math.min(boom(a, u), room) - cost * s + held;
        if (l > best) { best = l; y = a; p = u; }
      }
      swing.y = y; swing.p = p;
    }
    const ease = swing.y || swing.p ? 8 : 2.5;
    this.over = cut ? swing.p : damp(this.over, swing.p, ease, dt);
    this.aside = cut ? swing.y : damp(this.aside, swing.y, ease, dt);
    const limit = boom(this.aside, this.over);
    if (limit < this.arm) this.arm = limit;
    else this.arm = damp(this.arm, limit, 3.5, dt);

    const eye = this.pivot.clone().addScaledVector(dir, this.arm);
    // Whatever is still too close pushes it off.
    this.collider.resolveSphere(eye, Math.min(CLEAR, this.arm * 0.6), (this.hits ??= []));
    const gy = heightAt(eye.x, eye.z) + 0.6;
    if (eye.y < gy) eye.y = gy;
    // With his head out of the water the lens stays out of it too; when he
    // dives it follows him under.
    const wy = m.waterAt(eye.x, eye.z);
    if (wy > heightAt(eye.x, eye.z)) {
      const lift = 0.35 + 0.15 * s;
      if (m.under < 0.35 * s) eye.y = Math.max(eye.y, wy + lift);
      else if (eye.y > wy - 0.3 && eye.y < wy + lift) eye.y = m.under > 1.2 * s ? wy - 0.3 : wy + lift;
    }

    // Lens and bank.
    const lateral = m.mode === 'swing' || flying ? clamp(-angleDelta(Math.atan2(v.x, v.z), this.yaw + Math.PI) * hs / 20, -1, 1) : 0;
    // In flight the horizon tips with him.
    this.roll = damp(this.roll, flying ? clamp((m.bank ?? 0) * 0.30, -0.3, 0.3) : clamp(-0.09 * flight * lateral, -0.14, 0.14), 6, dt);
    const fov = 52 + 8 * flight + 12 * rush + 4 * (m.tension || 0) + (flying ? 6 : 0) - 13 * aim;
    this.fov = damp(this.fov, fov, 6, dt);

    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake;
    const t = performance.now() / 1000;

    const cam = this.cam;
    if (this.cinematic) {
      const c = this.cinematic;
      c.t = (c.t || 0) + dt;
      // A slow move in, and the life of a hand on the camera.
      if (c.push) { _d.subVectors(c.look, c.pos); const l = _d.length(); if (l > 0.9) c.pos.addScaledVector(_d, (c.push * dt) / l); }
      if (c.cut) { cam.position.copy(c.pos); cam.fov = c.fov || 50; c.cut = false; }
      else cam.position.lerp(c.pos, 1 - Math.exp(-dt * (c.rate || 2)));
      cam.lookAt(c.look);
      if (c.push) { cam.rotateY(Math.sin(c.t * 0.9) * 0.0022); cam.rotateX(Math.sin(c.t * 1.3 + 1) * 0.0016); }
      this.focus = cam.position.distanceTo(c.look);
      cam.fov = damp(cam.fov, c.fov || 50, 3, dt);
      cam.updateProjectionMatrix();
      return;
    }
    cam.position.copy(eye);
    cam.position.x += Math.sin(t * 37) * sh * 0.4;
    cam.position.y += Math.sin(t * 41 + 1) * sh * 0.4;
    // When the ground has pushed the eye up, tip the view down so he stays
    // in frame rather than slipping out under the bottom edge.
    const lookDown = Math.atan2(eye.y - this.pivot.y, Math.hypot(eye.x - this.pivot.x, eye.z - this.pivot.z));
    this.gap = eye.distanceTo(this.pivot);
    cam.rotation.set(-Math.max(Math.min(this.pitch + this.over, Math.max(this.pitch, 1.05)), lookDown) + 0.06, this.yaw + this.aside, this.roll, 'YXZ');
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }
}
