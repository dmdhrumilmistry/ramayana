// Lanka ablaze. Roofs catch from the flaming tail and from each other on the
// wind (Vāyu helps); each burning roof throws flame, embers and smoke, and a
// few pooled point lights follow the fires nearest the camera.
// Rāvaṇa's own palace does not burn, nor the Aśoka grove.

import * as THREE from 'three';
import { U } from '../render/look.js';
import { clamp } from '../core/math.js';

export class Fire {
  constructor(game) {
    this.game = game;
    this.roofs = game.world.roofs.filter((r) => r.district !== 'palace' && r.name !== 'grove');
    this.burning = [];
    this.lights = [];
    // Point lights cost every lit pixel in the scene, so they only exist
    // (visible) from the burning of Lanka on; see setLit.
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xff7a2a, 0, 140, 2);
      l.castShadow = false;
      l.visible = false;
      game.scene.add(l);
      this.lights.push(l);
    }
    this.spreadT = 0;
    this.active = false;
    this.share = 1; // how much of the flame and smoke this machine draws
    this.wind = new THREE.Vector3(0.4, 0, -1).normalize(); // toward the northern gate
  }

  reset() {
    for (const r of this.roofs) r.burning = 0;
    this.burning.length = 0;
    for (const l of this.lights) l.intensity = 0;
    U.uFire.value = 0;
    for (const b of U.uBurn.value) b.w = 0;
  }

  /** Turn the fire lights on for the chapters that need them. */
  setLit(on) {
    for (const l of this.lights) l.visible = on;
  }

  get count() { return this.burning.length; }

  ignite(r) {
    if (r.burning > 0) return false;
    r.burning = 0.01;
    r.seats ??= this.seat(r);
    if (!r.seats.length) r.seats.push({ x: r.x, y: r.y, z: r.z });
    this.burning.push(r);
    if (!this.lights[0].visible) this.setLit(true);
    this.game.audio.play('ignite', 0.5, 0.9 + Math.random() * 0.3);
    return true;
  }

  /** Where flame can sit on a house: along its eaves, on its roof and domes, and at its windows. */
  seat(r) {
    const C = this.game.world.collider, c = Math.cos(r.yaw), s = Math.sin(r.yaw), R = Math.random, top = (r.peak ?? r.y + 10) + 3, seats = [];
    const at = (u, v) => [r.x + u * c + v * s, r.z - u * s + v * c];
    for (let i = 0; i < 46; i++) {
      const rim = i < 26, across = R() < r.w / (r.w + r.d), e = R() < 0.5 ? -0.49 : 0.49;
      const [x, z] = rim ? (across ? at((R() - 0.5) * r.w, e * r.d) : at(e * r.w, (R() - 0.5) * r.d)) : at((R() - 0.5) * r.w * 0.8, (R() - 0.5) * r.d * 0.8);
      const y = C.floorAt(x, z, top);
      if (y > r.y - 3) seats.push({ x, y, z });
    }
    for (let i = 0; i < 26; i++) {
      const across = R() < r.w / (r.w + r.d), e = R() < 0.5 ? -1 : 1, down = 1.5 + R() * 12;
      const [ox, oz] = across ? at((R() - 0.5) * r.w * 0.9, e * (r.d / 2 + 9)) : at(e * (r.w / 2 + 9), (R() - 0.5) * r.d * 0.9);
      const dx = across ? -e * s : -e * c, dz = across ? -e * c : e * s, h = C.raycast(ox, r.y - down, oz, dx, 0, dz, 11);
      if (h) seats.push({ x: ox + dx * (h.t - 0.35), y: r.y - down, z: oz + dz * (h.t - 0.35), wall: true, down });
    }
    return seats;
  }

  /** Light any roof near a point (the tail tip). Returns how many caught. */
  touch(p, radius) {
    let n = 0;
    for (const r of this.roofs) {
      if (r.burning > 0) continue;
      const dx = p.x - r.x, dz = p.z - r.z;
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < r.w / 2 + radius && Math.abs(lz) < r.d / 2 + radius && p.y > r.y - 6 - radius && p.y < r.y + 8 + radius) {
        if (this.ignite(r)) n++;
      }
    }
    return n;
  }

  update(dt) {
    const fx = this.game.fx;
    const cam = this.game.camera.position;
    // Grow and spread.
    this.spreadT += dt;
    const spread = this.spreadT > 0.5;
    if (spread) this.spreadT = 0;
    for (const r of this.burning) {
      r.burning = Math.min(1, r.burning + dt * 0.12);
      if (spread && r.burning > 0.6 && Math.random() < 0.05) {
        // Downwind neighbour catches.
        let best = null, bd = 1e9;
        for (const o of this.roofs) {
          if (o.burning > 0) continue;
          const dx = o.x - r.x, dz = o.z - r.z;
          const d = Math.hypot(dx, dz);
          if (d > 55) continue;
          const score = d - 25 * (dx * this.wind.x + dz * this.wind.z) / Math.max(1, d);
          if (score < bd) { bd = score; best = o; }
        }
        if (best) this.ignite(best);
      }
    }
    // Flames along the eaves, over the roof and out of the walls below it;
    // smoke above; and what the wind carries off. So many a second, however
    // fast the frames come; fewer and larger far away.
    const crowd = Math.min(1, 26 / this.burning.length), few = this.share;
    const some = (rate) => { const n = rate * dt; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); };
    const W = this.wind, R = Math.random;
    for (const r of this.burning) {
      const d = Math.hypot(r.x - cam.x, r.z - cam.z), k = r.burning, near = clamp(1 - (d - 60) / 260, 0, 1);
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      const at = (u, v) => [r.x + u * c + v * s, r.z - u * s + v * c];
      const big = 1 + 0.8 * (1 - near);
      for (let i = some((16 + 110 * near) * k * few); i > 0; i--) {
        const f = r.seats[Math.floor(R() * r.seats.length)];
        if (f.wall && f.down > 14 * k) continue;
        const sz = (1.7 + R() * R() * 4.0) * (0.45 + 0.65 * k) * big * (f.wall ? 0.7 : 1);
        fx.spawn('flame', f.x + (R() - 0.5) * 1.6, f.y + sz * 0.34, f.z + (R() - 0.5) * 1.6, W.x * 1.4, 0.7 + R() * 1.5 * big, W.z * 1.4, 0.55 + R() * 0.5, sz, 0.35);
      }
      for (let i = some((0.6 + 5 * near) * k * few); i > 0; i--) {
        const [x, z] = at((R() - 0.5) * r.w, (R() - 0.5) * r.d);
        fx.spawn('ember', x, r.y + R() * 4, z, W.x * 4 + (R() - 0.5) * 5, 5 + R() * 8, W.z * 4 + (R() - 0.5) * 5, 2.5 + R() * 2.5, 0.10 + R() * 0.16);
      }
      for (let i = some((0.8 + 0.8 * near) * k * crowd * (few < 1 ? 0.6 : 1)); i > 0; i--) {
        const f = r.seats[Math.floor(R() * r.seats.length)];
        fx.spawn('plume', f.x, f.y + 2.5, f.z, (R() - 0.5) * 1.5, 11 + R() * 5, (R() - 0.5) * 1.5, 10 + R() * 5, Math.min(r.w, r.d) * (0.36 + R() * 0.2) * (0.5 + 0.5 * k), 3.2);
      }
    }
    // Sparks and ash drift down the streets about him.
    if (this.burning.length > 3) for (let i = some(9 * few); i > 0; i--) fx.spawn('ember', cam.x + (R() - 0.5) * 50, cam.y + R() * 14, cam.z + (R() - 0.5) * 50, W.x * 5, -1.5 - R(), W.z * 5, 3, 0.05 + R() * 0.06);
    // The nearest fires light the streets and one another's walls.
    this.near ??= [];
    this.near.length = 0;
    for (const r of this.burning) { r.near = Math.hypot(r.x - cam.x, r.z - cam.z); this.near.push(r); }
    this.near.sort((a, b) => a.near - b.near);
    const t = U.uTime.value;
    this.lights.forEach((l, i) => {
      const r = this.near[i];
      if (!r) { l.intensity = 0; return; }
      // On the side he sees, a little out from the wall.
      const dx = cam.x - r.x, dz = cam.z - r.z, q = (Math.min(r.w, r.d) * 0.5 + 3) / Math.max(r.near, 1);
      l.position.set(r.x + dx * Math.min(q, 1), r.y + 2.5, r.z + dz * Math.min(q, 1));
      const h = l.position.distanceTo(this.game.m.pos);
      l.intensity = 170 * clamp((h - 1) / 16, 0.12, 1) * r.burning * (0.82 + 0.10 * Math.sin(t * 11 + i * 2) + 0.08 * Math.sin(t * 23.7 + i * 5));
    });
    // Soot, and seams still glowing, on the houses about him.
    U.uBurn.value.forEach((b, i) => { const r = this.near[i]; if (r) { b.set(r.x, r.z, Math.hypot(r.w, r.d) * 0.56, r.burning); U.uBurnTop.value[i] = r.y; } else b.w = 0; });
    U.uFire.value = clamp(this.burning.length / 40, 0, 1);
  }
}
