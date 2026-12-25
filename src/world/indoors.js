// Light inside the palace: which lamps are near enough to matter, how they
// gutter, and how far the eye has opened to the dimness.

import * as THREE from 'three';
import { U } from '../render/look.js';
import { damp, smoothstep, clamp } from '../core/math.js';
import { HALF, WALL, FLOOR, CEIL } from './palace.js';

const _p = new THREE.Vector3();

export class Indoors {
  constructor(places, glows) {
    this.house = this.glows = [...glows]; // the lamps themselves: some can be knocked over
    // Open halls, lit by night.
    this.halls = (places.halls ?? []).map((h) => ({ ...h, glows: h.glows.map((g) => ({ ...g, d: 0 })) }));
    const y = places.inside.floorY, H = HALF - WALL / 2;
    this.y0 = y - 0.6; this.y1 = y + CEIL - FLOOR + 0.4;
    this.box = [new THREE.Vector3(0, (this.y0 + this.y1) / 2, 0), new THREE.Vector3(H, (this.y1 - this.y0) / 2, H)];
    U.uHouse.value[0].copy(this.box[0]);
    U.uHouse.value[1].copy(this.box[1]);
    this.half = HALF - WALL;
    this.eye = 0; // 0 outside .. 1 used to the lamplight
    this.rooms = places.inside.rooms;
  }

  has(p) { return Math.abs(p.x) < this.half && Math.abs(p.z) < this.half && p.y > this.y0 && p.y < this.y1; }

  room(p) { return this.has(p) ? this.rooms.find((r) => p.x > r.x0 - 0.5 && p.x < r.x1 + 0.5 && p.z > r.z0 - 0.5 && p.z < r.z1 + 0.5) ?? null : null; }

  within(h, p) { return Math.abs(p.x - h.at.x) < h.half.x && Math.abs(p.z - h.at.z) < h.half.z && Math.abs(p.y - h.at.y) < h.half.y; }

  /** lens: the camera; look: the way it faces. */
  update(dt, lens, look) {
    const about = _p.copy(lens).addScaledVector(look, 7);
    const near = Math.max(Math.abs(lens.x), Math.abs(lens.z)) < 130;
    const night = U.uNight.value, hall = near ? null : this.halls.find((h) => (h.dark ? this.within(h, lens) : night > 0.02) && Math.hypot(h.at.x - lens.x, h.at.z - lens.z) < 140);
    U.uIndoors.value = near || hall?.dark ? 1 : hall ? 2 + night : 0;
    if (hall) { U.uHouse.value[0].copy(hall.at); U.uHouse.value[1].copy(hall.half); this.glows = hall.glows; } else { U.uHouse.value[0].copy(this.box[0]); U.uHouse.value[1].copy(this.box[1]); this.glows = this.house; }
    this.eye = damp(this.eye, this.has(lens) || hall?.dark ? 1 : 0, 2.6, dt);
    if (!near && !hall) return;
    for (const g of this.glows) g.d = g.dim === 0 ? 1e3 : Math.hypot(g.x - about.x, (g.y - about.y) * 0.5, g.z - about.z) - g.power * 0.12;
    this.glows.sort((a, b) => a.d - b.d);
    const L = U.uLamps.value, edge = Math.max(4, this.glows[L.length]?.d ?? 1e3), t = U.uTime.value;
    for (let i = 0; i < L.length; i++) {
      const g = this.glows[i];
      if (!g) { L[i].w = 0; continue; }
      // The furthest fade out before another takes their place.
      const k = 1 - smoothstep(edge * 0.72, edge, g.d);
      const gutter = 0.93 + 0.05 * Math.sin(t * 9 + g.ph) * Math.sin(t * 5.3 + g.ph * 2) + 0.03 * Math.sin(t * 23 + g.ph);
      L[i].set(g.x, g.y, g.z, clamp(g.power * k * gutter * (g.dim ?? 1), 0, 80));
    }
  }
}
