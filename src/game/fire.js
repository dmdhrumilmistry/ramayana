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
    this.wind = new THREE.Vector3(0.4, 0, -1).normalize(); // toward the northern gate
  }

  reset() {
    for (const r of this.roofs) r.burning = 0;
    this.burning.length = 0;
    for (const l of this.lights) l.intensity = 0;
    U.uFire.value = 0;
  }

  /** Turn the fire lights on for the chapters that need them. */
  setLit(on) {
    for (const l of this.lights) l.visible = on;
  }

  get count() { return this.burning.length; }

  ignite(r) {
    if (r.burning > 0) return false;
    r.burning = 0.01;
    this.burning.push(r);
    if (!this.lights[0].visible) this.setLit(true);
    this.game.audio.play('ignite', 0.5, 0.9 + Math.random() * 0.3);
    return true;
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
    // Particles, denser near the camera.
    for (const r of this.burning) {
      const d = Math.hypot(r.x - cam.x, r.z - cam.z);
      const rate = clamp(1 - d / 900, 0.05, 1) * r.burning;
      const n = Math.random() < rate * 2.2 ? (d < 200 ? 3 : 1) : 0;
      for (let i = 0; i < n; i++) {
        const u = (Math.random() - 0.5) * r.w * 0.8, v = (Math.random() - 0.5) * r.d * 0.8;
        const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
        const x = r.x + u * c + v * s, z = r.z - u * s + v * c;
        const y = r.y + Math.random() * 2;
        const sz = Math.min(r.w, r.d) * (0.25 + Math.random() * 0.25) * (0.5 + r.burning);
        fx.spawn('flame', x, y, z, this.wind.x * 2, 5 + Math.random() * 5, this.wind.z * 2, 1.1 + Math.random() * 0.6, sz, 0.4);
        if (Math.random() < 0.4) fx.spawn('ember', x, y + 2, z, (Math.random() - 0.5) * 6 + this.wind.x * 5, 8 + Math.random() * 8, (Math.random() - 0.5) * 6 + this.wind.z * 5, 3, 0.5);
        if (Math.random() < 0.35) fx.spawn('smoke', x, y + 6, z, this.wind.x * 6, 6 + Math.random() * 3, this.wind.z * 6, 9 + Math.random() * 4, sz * 1.6, 2.2);
      }
    }
    // Lights on the nearest fires.
    if (this.burning.length) {
      const near = this.burning.slice().sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z));
      this.lights.forEach((l, i) => {
        const r = near[i];
        if (!r) { l.intensity = 0; return; }
        l.position.set(r.x, r.y + 9, r.z);
        l.intensity = (260 + 90 * Math.sin(performance.now() * 0.013 + i * 2)) * r.burning;
      });
    }
    U.uFire.value = clamp(this.burning.length / 40, 0, 1);
  }
}
