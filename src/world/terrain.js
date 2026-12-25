// The land: Laṅkā on Trikūṭa's summit, Arista on its northern shore, the open
// sea, and the mainland coast with Mount Mahendra. Plain shapes (shapeAt) are
// worn down by rain offline (scripts/land.mjs); fieldAt gives the result and
// builds the meshes; heightAt reads back the triangles that
// were actually drawn, so on a coarse phone mesh what you see is still exactly
// what you stand on.

import { FAR } from '../render/farshade.js';
import * as THREE from 'three';
import { makeNoise2, fbm, smoothstep, clamp, lerp } from '../core/math.js';
import { LANKA, ARISTA, MAHENDRA, MAINLAND_Z, TEMPLE_HILL, GROVE, POOLS, POOL_DEPTH, WORLD, RISHYAMUKA, PAMPA, KISHKINDHA, AYODHYA, SARAYU, HIMALAYA, OSHADHI, MITHILA, PANCHAVATI, CAVE, LEVELS } from './layout.js';
import { painted } from '../render/paint.js';
import LAND from './land.json' with { type: 'json' };

const n2 = makeNoise2(11);
const n3 = makeNoise2(23);

const cone = (d, r, h, sharp = 1.6) => (d >= r ? 0 : h * Math.pow(1 - d / r, sharp));

// The worn mountains: heights, open sky and gathered water, from scripts/land.mjs.
const land = [];

/** Take in the baked land (public/world/land.bin); call before building. */
export function loadLand(buffer) {
  land.length = 0;
  for (const r of Object.values(LAND)) {
    const n = r.n * r.w;
    land.push({ ...r, h: new Uint16Array(buffer, r.at, n), sky: new Uint8Array(buffer, r.at + n * 2, n), wet: new Uint8Array(buffer, r.at + n * 3, n) });
  }
}

const spot = { r: null, k: 0, a: 0, b: 0 };
function find(x, z) {
  for (const r of land) {
    const u = (x - r.x0) / r.step, v = (z - r.z0) / r.step;
    if (u < 0 || v < 0 || u >= r.w - 1 || v >= r.n - 1) continue;
    const i = Math.floor(u), j = Math.floor(v);
    spot.r = r; spot.k = j * r.w + i; spot.a = u - i; spot.b = v - j;
    return true;
  }
  return false;
}
const read = (A) => {
  const { r, k, a, b } = spot;
  return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + r.w] * (1 - a) + A[k + r.w + 1] * a) * b;
};

/** The land's height at (x, z), before meshing. */
export function fieldAt(x, z) {
  const h = find(x, z) ? spot.r.lo + (read(spot.r.h) / 65535) * (spot.r.hi - spot.r.lo) : shapeAt(x, z);
  return level(x, z, h - dug(x, z) + shelf(x, z, h));
}

/** The floors on which the hermitages and Mithilā stand. */
function level(x, z, h) {
  if (z > -3600 || x < 600) return h;
  for (const p of LEVELS) {
    const dx = x - p.x, dz = z - p.z, R = p.r + p.f;
    if (dx > R || dx < -R || dz > R || dz < -R) continue;
    const d = Math.hypot(dx, dz);
    if (d < R) return lerp(p.y, h, smoothstep(p.r, R, d));
  }
  return h;
}

/**
 * The sea bed about Laṅkā: a lagoon with heads of coral rock and sandy
 * hollows, going down in long slopes to a ragged drop into deep water.
 */
function shelf(x, z, h) {
  const r = Math.hypot(x - LANKA.x, z - LANKA.z);
  if (h > -3 || h < -36 || r < 900 || r > 1420) return 0;
  const edge = r + 70 * n2(x * 0.006 + 3, z * 0.006) + 26 * n3(x * 0.02, z * 0.02);
  const rock = Math.max(0, fbm(n3, x * 0.028, z * 0.028, 3) - 0.08);
  return smoothstep(-3, -5.5, h) * (2.2 - 15 * smoothstep(1090, 1290, edge) - 14 * smoothstep(1285, 1350, edge) + 9 * rock + 1.4 * n2(x * 0.05, z * 0.05));
}

/** How deep the grove's pools are dug at (x, z). */
function dug(x, z) {
  if (Math.abs(x - GROVE.x) > 80 || Math.abs(z - GROVE.z) > 80) return 0;
  for (const p of POOLS) {
    const d = Math.hypot(x - p.x, z - p.z) - p.r;
    if (d < 0.7) return POOL_DEPTH * Math.min(1, (0.7 - d) / 1.1) + 0.25 * smoothstep(0, -p.r, d);
  }
  return 0;
}

/** How much of the sky is open at (x, z), and how much water runs there, 0..1. */
function weatherAt(x, z, out) {
  if (find(x, z)) { out.sky = read(spot.r.sky) / 255; out.wet = read(spot.r.wet) / 255; } else { out.sky = 0.92; out.wet = 0.12; }
  return out;
}

/** Where rain may wear the land: not the city, its road, or places built on. */
export function wearAt(x, z) {
  const r = Math.hypot(x - LANKA.x, z - LANKA.z);
  if (r < 1500) {
    const road = z < 0 && r < 760 ? smoothstep(12, 46, Math.abs(x)) : 1;
    return smoothstep(486, 580, r) * Math.max(road, smoothstep(700, 760, r)) * smoothstep(16, 60, Math.hypot(x - ARISTA.x, z - ARISTA.z));
  }
  if (z < HIMALAYA.z0) return smoothstep(40, 110, Math.hypot(x - OSHADHI.x, z - OSHADHI.z)) * smoothstep(KISHKINDHA.r + 20, KISHKINDHA.r + 110, Math.hypot(x - KISHKINDHA.x, z - KISHKINDHA.z));
  return smoothstep(26, 70, Math.hypot(x - MAHENDRA.x, z - MAHENDRA.z));
}

/** The plain shape of the land, as if nothing had worn it. */
export function shapeAt(x, z) {
  const dx = x - LANKA.x, dz = z - LANKA.z;
  const r = Math.hypot(dx, dz);

  // Sea floor everywhere, shelving toward land.
  let h = -38 + fbm(n2, x * 0.0009, z * 0.0009, 3) * 10;

  // --- Laṅkā ---
  if (r < LANKA.islandR + 300) {
    // Rim wobble so the coast is not a circle.
    const ang = Math.atan2(dz, dx);
    const wob = n2(Math.cos(ang) * 1.3 + 3, Math.sin(ang) * 1.3) * 120;
    const edge = LANKA.islandR + wob;
    const t = 1 - smoothstep(LANKA.plateauR, edge, r); // 1 on plateau, 0 at coast
    const slopeNoise = fbm(n2, x * 0.006, z * 0.006, 4) * 14 * (1 - t) * t * 4;
    let land = lerp(-6, LANKA.plateauY, Math.pow(t, 0.75)) + slopeNoise;
    // Broad shoulders on Trikūṭa's flanks.
    land += 40 * t * (1 - t);
    if (r < LANKA.plateauR) {
      // The summit: flat for building, the palace court on a low terrace.
      land = LANKA.plateauY + 2.2 * smoothstep(158, 122, r);
      // Gentle rise at the rim between wall and edge.
      if (r > LANKA.wallR - 4) land += smoothstep(LANKA.moatR1, LANKA.plateauR, r) * 4;
    }
    // Trikūṭa's two lesser peaks.
    // They stand clear of the city: nothing leans on the wall.
    const clear = smoothstep(478, 580, r);
    land += clear * (cone(Math.hypot(x - 520, z - 430), 340, 70, 1.4) + cone(Math.hypot(x + 560, z - 380), 320, 62, 1.4));
    land += clear * cone(Math.hypot(x - 80, z - 760), 280, 40, 1.5);
    // The moat ring outside the golden wall.
    const mm = (LANKA.moatR0 + LANKA.moatR1) / 2, mw = (LANKA.moatR1 - LANKA.moatR0) / 2;
    const md = Math.abs(r - mm);
    if (md < mw + 4) land = lerp(LANKA.plateauY - 7, land, smoothstep(mw - 2, mw + 4, md));
    if (land > h) h = land;
  }

  // The guardian deity's hill inside the walls.
  const th = Math.hypot(x - TEMPLE_HILL.x, z - TEMPLE_HILL.z);
  if (th < TEMPLE_HILL.r) h = Math.max(h, LANKA.plateauY + TEMPLE_HILL.h * smoothstep(TEMPLE_HILL.r, TEMPLE_HILL.r * 0.45, th));

  // Arista on the northern shore.
  // Not a cone but a massif: three uneven spurs, and hollows between them.
  let ad = Math.hypot(x - ARISTA.x, z - ARISTA.z);
  if (ad < ARISTA.r * 1.9) {
    const th = Math.atan2(z - ARISTA.z, x - ARISTA.x), far = smoothstep(20, 170, ad);
    ad *= 1 - far * (0.20 * Math.cos(3 * th + 0.7) + 0.12 * Math.cos(5 * th - 1.1) + 0.26 * fbm(n2, x * 0.007, z * 0.007, 2));
  }
  if (ad < ARISTA.r * 1.3) {
    const a = cone(ad, ARISTA.r * 1.3, ARISTA.h + 8, 1.3);
    h = Math.max(h, a - 10 + smoothstep(ARISTA.r * 1.3, 0, ad) * 10);
  }

  // --- The mainland ---
  const coast = MAINLAND_Z + n2(x * 0.0012, 5) * 260 + n2(x * 0.004, 9) * 60;
  if (z < coast + 400) {
    const inland = smoothstep(coast + 400, coast - 300, z);
    let land = lerp(-20, 10, inland) + fbm(n2, x * 0.0016, z * 0.0016, 4) * 40 * inland + (0.6 + fbm(n3, x * 0.0021, z * 0.0021, 3)) * 48 * inland * inland;
    // Mahendra is a massif: a broad foot, long uneven spurs, and a crest of
    // three peaks standing round a terrace on its seaward side.
    const mx = x - MAHENDRA.x, mz = z - MAHENDRA.z, md0 = Math.hypot(mx, mz);
    let md2 = md0;
    if (md0 < MAHENDRA.r * 2) {
      const th = Math.atan2(mz, mx), far = smoothstep(60, 330, md0);
      md2 *= 1 - far * (0.17 * Math.cos(3 * th + 2.2) + 0.12 * Math.cos(5 * th + 0.4) + 0.07 * Math.cos(8 * th + 1.9) + 0.28 * fbm(n2, x * 0.0042, z * 0.0042, 3));
    }
    land += cone(md2, MAHENDRA.r * 1.6, MAHENDRA.h * 0.42, 1.25) + cone(md2, MAHENDRA.r, MAHENDRA.h * 0.60, 1.9);
    if (md0 < MAHENDRA.r) {
      const w = 16 * fbm(n3, x * 0.011, z * 0.011, 3), v = 16 * fbm(n3, z * 0.011 + 40, x * 0.011, 3);
      const peak = (px, pz, r, h, k) => cone(Math.hypot(mx + w - px, (mz + v - pz)), r, h, k);
      land += Math.max(peak(-52, -132, 215, 150, 1.3), peak(86, -150, 190, 112, 1.3), peak(-168, -56, 165, 84, 1.25), peak(180, -44, 145, 62, 1.25));
      // Rock stands in ribs along the crest.
      land += 26 * smoothstep(260, 90, md0) * smoothstep(30, 80, md0) * (Math.abs(fbm(n2, x * 0.016 + 9, z * 0.016, 3)) - 0.2);
    }
    // The terrace itself: level to stand on and leap from.
    land = lerp(MAHENDRA.h + 4, land, smoothstep(27, 80, md0));
    land = realms(x, z, land);
    if (land > h || river(x, z) < SARAYU.w * 2.2) h = land;
  }
  return h;
}

/** How far (x, z) is from the middle of the Sarayū. */
export function river(x, z) {
  if (x < 1400 || x > 2600) return 1e9;
  let best = 1e9;
  const W = SARAYU.way;
  for (let i = 0; i + 1 < W.length; i++) {
    const [ax, az] = W[i], dx = W[i + 1][0] - ax, dz = W[i + 1][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** The places of the mainland: hills, a lake, two cities' ground, the snows. */
function realms(x, z, land) {
  if (x < -1000 && x > -2900 && z < -3700) {
    // Ṛṣyamūka: a long hill with spurs and a level brow.
    const rx = x - RISHYAMUKA.x, rz = z - RISHYAMUKA.z, d0 = Math.hypot(rx, rz);
    if (d0 < RISHYAMUKA.r * 1.5) {
      const th = Math.atan2(rz, rx), far = smoothstep(30, 200, d0);
      const d = d0 * (1 - far * (0.18 * Math.cos(3 * th + 1) + 0.12 * Math.cos(5 * th - 0.6) + 0.3 * fbm(n2, x * 0.006, z * 0.006, 3)));
      land += cone(d, RISHYAMUKA.r, RISHYAMUKA.h, 1.35) + 14 * smoothstep(300, 80, d0) * smoothstep(24, 70, d0) * Math.abs(fbm(n2, x * 0.02, z * 0.02, 3));
      land = lerp(RISHYAMUKA.h + 48, land, smoothstep(20, 62, d0));
    }
    // Kiṣkindhā: a level floor, with crags standing round it but for its gate.
    const kx = x - KISHKINDHA.x, kz = z - KISHKINDHA.z, k = Math.hypot(kx, kz);
    if (k < 420) {
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(kx, kz) - KISHKINDHA.gate), Math.cos(Math.atan2(kx, kz) - KISHKINDHA.gate)));
      const crag = (66 + 62 * Math.sqrt(fbm(n2, x * 0.0085, z * 0.0085, 2) ** 2 + 0.004) + 16 * fbm(n2, x * 0.03, z * 0.03, 2)) * smoothstep(118, 165, k) * smoothstep(400, 210, k) * smoothstep(0.35, 0.95, off);
      land = lerp(KISHKINDHA.y, land + crag, smoothstep(KISHKINDHA.r, KISHKINDHA.r + 70 + 130 * smoothstep(0.75, 0.3, off), k));
    }
    // Pampā lies low: the sea's own level, in a wide green bowl.
    const p = Math.hypot(x - PAMPA.x, z - PAMPA.z) * (1 + 0.16 * n2(x * 0.011, z * 0.011));
    if (p < PAMPA.r * 2.6) land = p < PAMPA.r ? lerp(-4.6, 0.2, smoothstep(PAMPA.r * 0.45, PAMPA.r, p)) : lerp(0.2, land, smoothstep(PAMPA.r, PAMPA.r * 2.6, p));
  }
  if (x > 1400 && z < -2700) {
    const a = Math.hypot(x - AYODHYA.x, z - AYODHYA.z);
    if (a < AYODHYA.r + 260) land = lerp(AYODHYA.y, land, smoothstep(AYODHYA.r + 22, AYODHYA.r + 260, a));
    const w = river(x, z), W = SARAYU.w;
    if (w < W * 4) land = w < W ? lerp(-5.5, -0.4, smoothstep(W * 0.5, W, w)) : lerp(-0.4, land, smoothstep(W, W * (a < AYODHYA.r + 60 ? 1.7 : 4), w));
  }
  if (z < HIMALAYA.z0) {
    // Range behind range, to the edge of the world.
    const rise = smoothstep(HIMALAYA.z0, HIMALAYA.z1, z) * smoothstep(-6290, -6060, z) * smoothstep(4800, 4200, Math.abs(x));
    // Peaks drawn up to edges, and the edges branching down into lesser ones: each finer
    // set of ridges stands only where the one before it has raised the ground.
    const wx = x + 90 * n2(x * 0.0031, z * 0.0031 + 9), wz = z + 90 * n2(x * 0.0031 - 5, z * 0.0031);
    let up = 0, amp = 1, f = 0.00105, w = 1;
    if (rise > 0) for (let i = 0; i < 5; i++) {
      const q = n2(wx * f + 4.3 * (i + 1), wz * f * 1.12 - 2.9 * i), e = (1 - Math.sqrt(q * q + 0.0012)) ** 2 * w;
      up += e * amp; w = clamp(e * 1.9, 0, 1); f *= 2.13; amp *= 0.47;
    }
    land = land * (1 - 0.6 * rise) + rise * (70 + 205 * up);
    const ox = x - OSHADHI.x, oz = z - OSHADHI.z, o = Math.hypot(ox, oz);
    if (o < OSHADHI.r * 1.4) {
      const th = Math.atan2(oz, ox), far = smoothstep(30, 160, o);
      const d = o * (1 - far * (0.16 * Math.cos(3 * th + 0.3) + 0.10 * Math.cos(7 * th) + 0.22 * fbm(n2, x * 0.008, z * 0.008, 3)));
      land = Math.max(land * smoothstep(60, OSHADHI.r, o), 70 + (OSHADHI.y - 40) * Math.max(0, 1 - d / OSHADHI.r) ** 1.15);
      land = lerp(OSHADHI.y, land, smoothstep(26, 66, o));
    }
  }
  return land;
}

// Tiles built so far, finest first, so heightAt can follow the drawn mesh.
const TILES = [];

/**
 * Height of the rendered ground at (x, z): the triangle of the finest tile
 * that covers the point, interpolated exactly as the GPU draws it. Before any
 * terrain is built, the analytic field.
 */
export function heightAt(x, z) {
  for (const t of TILES) {
    const fx = (x - t.x0) / t.step, fz = (z - t.z0) / t.step;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= t.seg || j >= t.seg) continue;
    if (t.skip && t.skip(t.x0 + (i + 0.5) * t.step, t.z0 + (j + 0.5) * t.step)) continue;
    const u = fx - i, v = fz - j, n = t.seg + 1, hs = t.hs;
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    // Quads are split along b–d: triangles (a, d, b) and (b, d, e).
    if (u + v <= 1) return hs[a] + (hs[b] - hs[a]) * u + (hs[d] - hs[a]) * v;
    return hs[e] + (hs[d] - hs[e]) * (1 - u) + (hs[b] - hs[e]) * (1 - v);
  }
  return fieldAt(x, z);
}

/** Smooth surface normal by central differences of the analytic field. */
export function normalAt(x, z, out = new THREE.Vector3()) {
  const e = 1.5;
  const hx = fieldAt(x + e, z) - fieldAt(x - e, z);
  const hz = fieldAt(x, z + e) - fieldAt(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}

/** The lowest and highest ground on a ring of radius r about (x, z). */
export function groundRing(x, z, r, out = {}) {
  out.lo = out.hi = heightAt(x, z);
  for (let i = 0; i < 8; i++) {
    const h = heightAt(x + Math.cos(i * Math.PI / 4) * r, z + Math.sin(i * Math.PI / 4) * r);
    if (h < out.lo) out.lo = h;
    if (h > out.hi) out.hi = h;
  }
  return out;
}

const W = { sky: 1, wet: 0 };
const T = { r: 1, g: 1, b: 1 };
const mixT = (r, g, b, k) => { T.r += (r - T.r) * k; T.g += (g - T.g) * k; T.b += (b - T.b) * k; };

/** Where feet have worn the grass away: about the huts, along the streets, in the cave. */
function worn(x, z, v) {
  if (z > -900) {
    // The field before the northern gate, trodden bare by drill and then by war.
    const d = -(z - LANKA.z) - LANKA.wallR, e = fbm(n2, x * 0.07 + 9, z * 0.07 - 4, 3), g = fbm(n2, x * 0.23, z * 0.23 + 8, 2);
    return clamp(smoothstep(112, 58, Math.hypot(x - LANKA.x, (d - 92) * 1.15) + e * 34) * (0.74 + 0.5 * g + 0.3 * e), 0, 0.9) * (d > 8 ? 1 : 0);
  }
  for (const p of LEVELS) {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d > p.r + 14) continue;
    const e = (fbm(n2, x * 0.11 + 3, z * 0.11, 2) * 0.5) + (v - 0.5) * 0.5;
    if (p === CAVE) return smoothstep(24, 18, Math.hypot(dx, dz * 0.72) + e * 5) * 0.95;
    if (p === MITHILA) { // the street up to the hall, and a square before it
      const street = smoothstep(9.5, 5.5, Math.abs(dx) + e * 5) * smoothstep(-18, -8, dz) * smoothstep(p.r + 12, p.r - 6, d), square = smoothstep(30, 22, Math.hypot(dx, (dz - 8) * 1.3) + e * 7);
      return Math.max(street, square) * 0.92;
    }
    // A trodden yard, and a path out of it to the south.
    const yard = smoothstep(p.r * 0.62, p.r * 0.30, d + e * 13), path = smoothstep(3.6, 1.2, Math.abs(dx - Math.sin(dz * 0.09) * 3) + e * 2) * (dz > 0 ? 1 : 0) * smoothstep(p.r + 12, p.r, d);
    return Math.max(yard, path) * 0.86;
  }
  return 0;
}

/**
 * What covers the ground at a corner of the mesh. col: a tint and, last, how
 * far it is paved; lay: rock, scree, sand (the rest is grass) and open sky.
 */
function cover(x, z, h, grad, col, lay, k) {
  const r = Math.hypot(x - LANKA.x, z - LANKA.z);
  weatherAt(x, z, W);
  const v = fbm(n2, x * 0.02, z * 0.02, 2) * 0.5 + 0.5;
  const garden = Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.r;
  const hill = Math.hypot(x - TEMPLE_HILL.x, z - TEMPLE_HILL.z) < TEMPLE_HILL.r;
  const inside = r < LANKA.wallR + 2;
  const town = z < -4400 && Math.hypot(x - AYODHYA.x, z - AYODHYA.z) < AYODHYA.r - 4 ? 1 : 0;
  const paved = (inside && !garden && !hill) || town || (z < -4900 && Math.hypot(x - KISHKINDHA.x, z - KISHKINDHA.z) < 40) ? 1 : 0;
  let rock = 0, scree = 0, sand = 0;
  T.r = T.g = T.b = 1;
  if (!inside || hill) {
    const high = smoothstep(120, 300, h);
    // Bare rock where it is steep, and in knuckles along the exposed crests.
    const crest = smoothstep(0.80, 0.97, W.sky) * smoothstep(0.25, 0.10, W.wet);
    rock = smoothstep(0.72, 1.02, grad + (v - 0.5) * 0.34 + high * 0.08);
    rock = Math.max(rock, crest * smoothstep(0.56, 0.74, fbm(n2, x * 0.045 + 7.1, z * 0.045 - 3.3, 3) * 0.5 + 0.5) * (0.35 + 0.6 * high));
    // Broken stone below it, and washed down the gullies.
    scree = smoothstep(0.50, 0.74, grad + (v - 0.5) * 0.3) * 0.8;
    scree = Math.max(scree, smoothstep(0.36, 0.62, W.wet) * smoothstep(0.22, 0.5, grad) * 0.9) * (1 - rock);
    sand = smoothstep(5.2, 2.4, h + (v - 0.5) * 2.4) * (1 - rock * 0.8);
    scree *= 1 - sand; rock *= 1 - sand * 0.6;
    // Greener where the water gathers, sere on the dry backs and up high.
    mixT(0.80, 1.02, 0.86, smoothstep(0.14, 0.42, W.wet) * 0.8);
    mixT(1.08, 0.99, 0.82, smoothstep(0.30, 0.10, W.wet) * (0.2 + 0.6 * high));
    // The red and dark mineral veins the poem gives the mountain.
    const ore = smoothstep(0.62, 0.78, fbm(n2, x * 0.014 - 2, z * 0.006 + 5, 2) * 0.5 + 0.5);
    if (rock + scree > 0.05) mixT(1.22, 0.86, 0.70, ore * 0.7);
    // Snow lies on the northern peaks where it is not too steep to hold.
    if (z < HIMALAYA.z0) {
      // The higher, the steeper it holds; the rock is grey with frost, and no grass grows there.
      const cold = smoothstep(120, 210, h + (v - 0.5) * 60);
      const snow = smoothstep(150, 225, h + (v - 0.5) * 80) * (1 - 0.96 * smoothstep(1.35, 2.1, grad + (v - 0.5) * 0.3 - smoothstep(210, 400, h) * 0.5)) * smoothstep(34, 70, Math.hypot(x - OSHADHI.x, z - OSHADHI.z));
      mixT(0.60, 0.72, 0.92, cold * 0.9); scree = Math.max(scree, cold * 0.75 * (1 - rock));
      rock *= 1 - snow; scree *= 1 - snow; sand = Math.max(sand, snow);
      if (snow > 0.02) mixT(1.5, 1.5, 1.5, snow); // the ground shader knows snow by this
    }
  } else if (garden) {
    if (POOLS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 0.4)) { sand = 0.8; mixT(0.72, 0.74, 0.62, 1); } else mixT(0.80, 1.04, 0.80, 0.7 * v);
  }
  if (z < -3650) sand = Math.max(sand, worn(x, z, v) * (1 - rock));
  else if (!inside && z < LANKA.z - LANKA.wallR && z > LANKA.z - LANKA.wallR - 230 && Math.abs(x - LANKA.x) < 160) { const w = worn(x, z, v); sand = Math.max(sand, w * (1 - rock)); mixT(0.80, 0.68, 0.56, w); }
  const u = (n) => clamp(Math.round(n * 255), 0, 255);
  // Tints run to 1.5, so they are stored at two thirds.
  col[k * 4] = u(T.r / 1.5); col[k * 4 + 1] = u(T.g / 1.5); col[k * 4 + 2] = u(T.b / 1.5); col[k * 4 + 3] = paved * 255;
  lay[k * 4] = u(rock); lay[k * 4 + 1] = u(scree); lay[k * 4 + 2] = u(sand); lay[k * 4 + 3] = u(W.sky);
}

/**
 * Build a terrain tile as a mesh with vertex colours and a skirt along its
 * edges so neighbouring tiles of different density never show a crack.
 * `skip(x, z)` lets a coarse tile leave a hole where a fine one sits.
 */
const one = new Uint8Array(4), two = new Uint8Array(4), L = {};
/** What covers the ground at (x, z), for whatever is to grow there. */
export function landAt(x, z) {
  const e = 2, gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  cover(x, z, heightAt(x, z), Math.hypot(gx, gz), one, two, 0);
  L.r = T.r; L.g = T.g; L.b = T.b; L.paved = one[3];
  L.rock = two[0] / 255; L.scree = two[1] / 255; L.sand = two[2] / 255;
  L.sky = W.sky; L.damp = smoothstep(0.14, 0.42, W.wet);
  L.drift = n2(x * 0.09, z * 0.09) * 0.5 + 0.5;
  L.garden = Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.r;
  return L;
}

function buildTile(cx, cz, size, seg, mat, skip, outer = 0) {
  const step = size / seg, w = seg + 1, nv = w * w;
  const x0 = cx - size / 2, z0 = cz - size / 2;
  const hs = new Float32Array(nv);
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) hs[j * w + i] = fieldAt(x0 + i * step, z0 + j * step);
  // Set into a coarser tile, its edge runs as straight as that one's does: the
  // two meet with no gap between them.
  if (outer) for (let e = 0; e <= seg; e++) {
    const f = Math.min(Math.floor((e * step) / outer + 1e-6), Math.round(size / outer) - 1), t = (e * step) / outer - f;
    const on = (at) => at(f * outer) * (1 - t) + at((f + 1) * outer) * t;
    hs[e] = on((d) => fieldAt(x0 + d, z0)); hs[seg * w + e] = on((d) => fieldAt(x0 + d, z0 + size));
    hs[e * w] = on((d) => fieldAt(x0, z0 + d)); hs[e * w + seg] = on((d) => fieldAt(x0 + size, z0 + d));
  }
  // The edge, once more, hung below: a skirt over any crack.
  const ring = [];
  for (let i = 0; i <= seg; i++) ring.push(i);
  for (let j = 1; j <= seg; j++) ring.push(j * w + seg);
  for (let i = seg - 1; i >= 0; i--) ring.push(seg * w + i);
  for (let j = seg - 1; j >= 0; j--) ring.push(j * w);
  const all = nv + ring.length;
  const pos = new Float32Array(all * 3), nor = new Int8Array(all * 4), col = new Uint8Array(all * 4), lay = new Uint8Array(all * 4);
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const k = j * w + i, x = x0 + i * step, z = z0 + j * step;
    pos[k * 3] = x; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = z;
    const i0 = Math.max(0, i - 1), i1 = Math.min(seg, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(seg, j + 1);
    const gx = (hs[j * w + i1] - hs[j * w + i0]) / ((i1 - i0) * step), gz = (hs[j1 * w + i] - hs[j0 * w + i]) / ((j1 - j0) * step);
    const l = 127 / Math.hypot(gx, 1, gz);
    nor[k * 4] = -gx * l; nor[k * 4 + 1] = l; nor[k * 4 + 2] = -gz * l;
    cover(x, z, hs[k], Math.hypot(gx, gz), col, lay, k);
  }
  ring.forEach((k, s) => {
    const t = nv + s;
    pos[t * 3] = pos[k * 3]; pos[t * 3 + 1] = pos[k * 3 + 1] - 25; pos[t * 3 + 2] = pos[k * 3 + 2];
    for (let c = 0; c < 4; c++) { nor[t * 4 + c] = nor[k * 4 + c]; col[t * 4 + c] = col[k * 4 + c]; lay[t * 4 + c] = lay[k * 4 + c]; }
  });
  const A = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 4, true),
    color: new THREE.BufferAttribute(col, 4, true), land: new THREE.BufferAttribute(lay, 4, true),
  };
  // Drawn in squares, so that what is out of view costs nothing.
  const group = new THREE.Group();
  const add = (idx, lo, hi, X0, Z0, X1, Z1) => {
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(A)) g.setAttribute(n, a);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    const c = new THREE.Vector3((X0 + X1) / 2, (lo + hi) / 2, (Z0 + Z1) / 2);
    g.boundingSphere = new THREE.Sphere(c, Math.hypot(X1 - X0, hi - lo, Z1 - Z0) / 2 + 1);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = m.castShadow = true;
    m.layers.enable(FAR);
    m.matrixAutoUpdate = false;
    group.add(m);
  };
  const cells = Math.max(1, Math.round(size / 240)), n = Math.ceil(seg / cells);
  for (let J = 0; J < seg; J += n) for (let I = 0; I < seg; I += n) {
    const idx = [], i1 = Math.min(seg, I + n), j1 = Math.min(seg, J + n);
    let lo = Infinity, hi = -Infinity;
    for (let j = J; j < j1; j++) for (let i = I; i < i1; i++) {
      const a = j * w + i, b = a + 1, d = a + w, e = d + 1;
      if (skip && skip(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)) continue;
      // Leave out what lies in deep water: the sea hides it anyway.
      if (hs[a] < -30 && hs[b] < -30 && hs[d] < -30 && hs[e] < -30) continue;
      idx.push(a, d, b, b, d, e);
      lo = Math.min(lo, hs[a], hs[b], hs[d], hs[e]); hi = Math.max(hi, hs[a], hs[b], hs[d], hs[e]);
    }
    add(idx, lo, hi, x0 + I * step, z0 + J * step, x0 + i1 * step, z0 + j1 * step);
  }
  const skirt = [];
  for (let s = 0; s < ring.length - 1; s++) {
    const a = ring[s], b = ring[s + 1], a2 = nv + s, b2 = a2 + 1;
    if (hs[a] < -30 && hs[b] < -30) continue;
    skirt.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2);
  }
  add(skirt, -60, 60, x0, z0, x0 + size, z0 + size);
  TILES.push({ x0, z0, step, seg, hs, skip });
  TILES.sort((p, q) => p.step - q.step);
  return group;
}

export function buildTerrain(quality = 1) {
  TILES.length = 0;
  const mat = painted({ vertexColors: true, roughness: 0.95 }, { surface: 'ground' });
  const group = new THREE.Group();
  const fine = { cx: LANKA.x, cz: LANKA.z, size: 2800 };
  const mah = { cx: MAHENDRA.x, cz: MAHENDRA.z + 100, size: 1800 };
  // The other lands are laid finer than the wide plain, but no finer than need be.
  const lands = [
    { cx: -1880, cz: -4660, size: 1440, step: 6 },
    { cx: 1960, cz: -4640, size: 900, step: 6 },
    { cx: OSHADHI.x, cz: OSHADHI.z + 10, size: 780, step: 6 },
    { cx: 975, cz: -4590, size: 820, step: 5 },
    { cx: PANCHAVATI.x, cz: PANCHAVATI.z, size: 260, step: 4 },
    { cx: CAVE.x, cz: CAVE.z, size: 170, step: 4 },
  ];
  const snows = [];
  const inside = (t, x, z) => Math.abs(x - t.cx) < t.size / 2 - 2 && Math.abs(z - t.cz) < t.size / 2 - 2;
  const q = quality;
  // Each finer tile ends on the lines of the one it is set into.
  const wide = Math.round(420 * q), G = WORLD.size / wide;
  const snap = (t, X0, Z0, step) => {
    const a = Math.floor((t.cx - t.size / 2 - X0) / step), b = Math.floor((t.cz - t.size / 2 - Z0) / step);
    const n = Math.max(Math.ceil((t.cx + t.size / 2 - X0) / step) - a, Math.ceil((t.cz + t.size / 2 - Z0) / step) - b);
    t.size = n * step; t.cx = X0 + a * step + t.size / 2; t.cz = Z0 + b * step + t.size / 2;
  };
  for (const t of [fine, mah, ...lands]) snap(t, WORLD.cx - WORLD.size / 2, WORLD.cz - WORLD.size / 2, G);
  // The snow mountains, in squares side by side on either hand of the hill of herbs.
  {
    const [kish, , osh] = lands, size = Math.round(890 / G) * G, cz = kish.cz - kish.size / 2 - size / 2;
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) snows.push({ cx: osh.cx + s * (osh.size / 2 + size * (i + 0.5)), cz, size });
  }
  group.add(buildTile(WORLD.cx, WORLD.cz, WORLD.size, wide, mat, (x, z) => inside(fine, x, z) || inside(mah, x, z) || lands.some((t) => inside(t, x, z)) || snows.some((t) => inside(t, x, z))));
  for (const t of snows) group.add(buildTile(t.cx, t.cz, t.size, Math.round((t.size / G) * (q > 0.6 && q < 0.9 ? 1.5 : 2)), mat, null, G));
  for (const t of lands) group.add(buildTile(t.cx, t.cz, t.size, Math.round((t.size / t.step) * Math.max(q, 0.7)), mat, null, G));
  // Each pool has a small tile of its own, fine enough for its dug sides.
  const fs = Math.round(560 * q), F = fine.size / fs;
  const pools = POOLS.map((p) => ({ cx: p.x, cz: p.z, size: 2 * (p.r + 9) }));
  for (const t of pools) snap(t, fine.cx - fine.size / 2, fine.cz - fine.size / 2, F);
  group.add(buildTile(fine.cx, fine.cz, fine.size, fs, mat, (x, z) => pools.some((t) => inside(t, x, z)), G));
  for (const t of pools) group.add(buildTile(t.cx, t.cz, t.size, Math.round(t.size / 0.8), mat, null, F));
  group.add(buildTile(mah.cx, mah.cz, mah.size, Math.round(420 * q), mat, null, G));
  return group;
}
