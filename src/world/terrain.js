// The land: Laṅkā on Trikūṭa's summit, Arista on its northern shore, the open
// sea, and the mainland coast with Mount Mahendra. One analytic height
// function (fieldAt) builds the meshes; heightAt reads back the triangles that
// were actually drawn, so on a coarse phone mesh what you see is still exactly
// what you stand on.

import * as THREE from 'three';
import { makeNoise2, fbm, smoothstep, clamp, lerp } from '../core/math.js';
import { LANKA, ARISTA, MAHENDRA, MAINLAND_Z, TEMPLE_HILL, GROVE, WORLD } from './layout.js';
import { painted } from '../render/paint.js';

const n2 = makeNoise2(11);
const n3 = makeNoise2(23);

const cone = (d, r, h, sharp = 1.6) => (d >= r ? 0 : h * Math.pow(1 - d / r, sharp));

function ridged(x, z, f) {
  return 1 - Math.abs(n3(x * f, z * f));
}

/** The smooth analytic terrain height at (x, z), before meshing. */
export function fieldAt(x, z) {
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
    // Ridges running down Trikūṭa's flanks.
    land += ridged(x, z, 0.004) * 18 * t * (1 - t) * 3;
    if (r < LANKA.plateauR) {
      // The summit: flat for building, a little swell toward the palace.
      land = LANKA.plateauY + cone(r, 160, 9, 1.2);
      // Gentle rise at the rim between wall and edge.
      if (r > LANKA.wallR - 4) land += smoothstep(LANKA.moatR1, LANKA.plateauR, r) * 4;
    }
    // The moat ring outside the golden wall.
    const mm = (LANKA.moatR0 + LANKA.moatR1) / 2, mw = (LANKA.moatR1 - LANKA.moatR0) / 2;
    const md = Math.abs(r - mm);
    if (md < mw + 4) land = lerp(LANKA.plateauY - 7, land, smoothstep(mw - 2, mw + 4, md));
    // Trikūṭa's two lesser peaks.
    land += cone(Math.hypot(x - 520, z - 430), 340, 70, 1.4) + cone(Math.hypot(x + 560, z - 380), 320, 62, 1.4);
    land += cone(Math.hypot(x - 80, z - 760), 280, 40, 1.5);
    if (land > h) h = land;
  }

  // The guardian deity's hill inside the walls.
  const th = Math.hypot(x - TEMPLE_HILL.x, z - TEMPLE_HILL.z);
  if (th < TEMPLE_HILL.r) h = Math.max(h, LANKA.plateauY + TEMPLE_HILL.h * smoothstep(TEMPLE_HILL.r, TEMPLE_HILL.r * 0.45, th));

  // Arista on the northern shore.
  const ad = Math.hypot(x - ARISTA.x, z - ARISTA.z);
  if (ad < ARISTA.r * 1.3) {
    const a = cone(ad, ARISTA.r, ARISTA.h, 1.5) + ridged(x, z, 0.012) * 22 * smoothstep(ARISTA.r, 0, ad);
    h = Math.max(h, a - 10 + smoothstep(ARISTA.r * 1.3, 0, ad) * 10);
  }

  // --- The mainland ---
  const coast = MAINLAND_Z + n2(x * 0.0012, 5) * 260 + n2(x * 0.004, 9) * 60;
  if (z < coast + 400) {
    const inland = smoothstep(coast + 400, coast - 300, z);
    let land = lerp(-20, 10, inland) + fbm(n2, x * 0.0016, z * 0.0016, 4) * 40 * inland + ridged(x, z, 0.002) * 60 * inland * inland;
    const md2 = Math.hypot(x - MAHENDRA.x, z - MAHENDRA.z);
    land += cone(md2, MAHENDRA.r * 1.6, MAHENDRA.h * 0.45, 1.2) + cone(md2, MAHENDRA.r, MAHENDRA.h * 0.6, 2.2);
    land += ridged(x, z, 0.008) * 25 * smoothstep(MAHENDRA.r * 1.4, 0, md2);
    // A small flat summit to stand on and leap from.
    if (md2 < 40) land = Math.max(land, MAHENDRA.h + 4);
    if (land > h) h = land;
  }
  return h;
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

// Painted ground colours (linear).
const C = {
  sand: new THREE.Color(0.78, 0.66, 0.46),
  wetSand: new THREE.Color(0.45, 0.38, 0.3),
  grass: new THREE.Color(0.28, 0.42, 0.16),
  lush: new THREE.Color(0.14, 0.3, 0.12),
  rock: new THREE.Color(0.42, 0.34, 0.3),
  redEarth: new THREE.Color(0.55, 0.26, 0.15),
  paving: new THREE.Color(0.66, 0.62, 0.55),
  seabed: new THREE.Color(0.12, 0.25, 0.28),
  moss: new THREE.Color(0.2, 0.3, 0.13),
  ore: new THREE.Color(0.5, 0.22, 0.12),
};

function groundColor(x, z, h, slope, out) {
  const r = Math.hypot(x - LANKA.x, z - LANKA.z);
  const v = fbm(n2, x * 0.02, z * 0.02, 2) * 0.5 + 0.5;
  if (h < -1.5) return out.copy(C.seabed).lerp(C.wetSand, smoothstep(-12, -1.5, h));
  if (h < 2.2) return out.copy(C.wetSand).lerp(C.sand, smoothstep(-1, 2.2, h));
  if (r < LANKA.wallR - 2) {
    // Inside the walls the summit is paved with white tiles; gardens are lawn.
    const g = Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.r ? 1 : 0;
    return g ? out.copy(C.lush).lerp(C.grass, v * 0.6) : out.copy(C.paving).multiplyScalar(0.85 + v * 0.2);
  }
  out.copy(C.grass).lerp(C.lush, v);
  if (h < 5) out.lerp(C.sand, smoothstep(5, 2.2, h));
  out.lerp(C.redEarth, smoothstep(0.35, 0.6, slope) * 0.7);
  out.lerp(C.rock, smoothstep(0.55, 0.85, slope));
  if (h > 180) {
    // Mahendra's heights: a mossy meadow broken by outcrops and the red
    // mineral streaks the poem gives the mountain, not a bare grey cap.
    const hi = smoothstep(180, 300, h);
    const p = fbm(n2, x * 0.045 + 7.1, z * 0.045 - 3.3, 3) * 0.5 + 0.5;
    out.lerp(C.moss, hi * 0.55);
    out.lerp(C.rock, hi * smoothstep(0.58, 0.72, p) * 0.75);
    out.lerp(C.ore, hi * smoothstep(0.66, 0.8, fbm(n2, x * 0.09 - 2, z * 0.02 + 5, 2) * 0.5 + 0.5) * 0.5);
  }
  return out;
}

/**
 * Build a terrain tile as a mesh with vertex colours and a skirt along its
 * edges so neighbouring tiles of different density never show a crack.
 * `skip(x, z)` lets a coarse tile leave a hole where a fine one sits.
 */
function buildTile(cx, cz, size, seg, mat, skip) {
  const step = size / seg;
  const nv = (seg + 1) * (seg + 1);
  const pos = new Float32Array(nv * 3);
  const col = new Float32Array(nv * 3);
  const c = new THREE.Color();
  const hs = new Float32Array(nv);
  const x0 = cx - size / 2, z0 = cz - size / 2;
  for (let j = 0; j <= seg; j++) {
    for (let i = 0; i <= seg; i++) {
      const k = j * (seg + 1) + i;
      const x = x0 + i * step, z = z0 + j * step;
      hs[k] = fieldAt(x, z);
      pos[k * 3] = x; pos[k * 3 + 1] = hs[k]; pos[k * 3 + 2] = z;
    }
  }
  for (let j = 0; j <= seg; j++) {
    for (let i = 0; i <= seg; i++) {
      const k = j * (seg + 1) + i;
      const hl = hs[j * (seg + 1) + Math.max(0, i - 1)], hr = hs[j * (seg + 1) + Math.min(seg, i + 1)];
      const hd = hs[Math.max(0, j - 1) * (seg + 1) + i], hu = hs[Math.min(seg, j + 1) * (seg + 1) + i];
      const slope = clamp(Math.hypot(hr - hl, hu - hd) / (2 * step), 0, 2) / 1.2;
      groundColor(pos[k * 3], pos[k * 3 + 2], hs[k], slope, c);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
  }
  const idx = [];
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + 1, d = a + seg + 1, e = d + 1;
      if (skip) {
        const mx = x0 + (i + 0.5) * step, mz = z0 + (j + 0.5) * step;
        if (skip(mx, mz)) continue;
      }
      // Skip quads fully below deep water: the ocean hides them anyway.
      if (hs[a] < -30 && hs[b] < -30 && hs[d] < -30 && hs[e] < -30) continue;
      idx.push(a, d, b, b, d, e);
    }
  }
  // Skirt.
  const skirtPos = [], skirtCol = [];
  const base = nv;
  const ring = [];
  for (let i = 0; i <= seg; i++) ring.push(i);
  for (let j = 1; j <= seg; j++) ring.push(j * (seg + 1) + seg);
  for (let i = seg - 1; i >= 0; i--) ring.push(seg * (seg + 1) + i);
  for (let j = seg - 1; j >= 1; j--) ring.push(j * (seg + 1));
  ring.push(0);
  for (const k of ring) {
    skirtPos.push(pos[k * 3], pos[k * 3 + 1] - 25, pos[k * 3 + 2]);
    skirtCol.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]);
  }
  for (let s = 0; s < ring.length - 1; s++) {
    const a = ring[s], b = ring[s + 1], a2 = base + s, b2 = base + s + 1;
    idx.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2);
  }
  const P = new Float32Array(pos.length + skirtPos.length);
  P.set(pos); P.set(skirtPos, pos.length);
  const CC = new Float32Array(col.length + skirtCol.length);
  CC.set(col); CC.set(skirtCol, col.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.BufferAttribute(CC, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The skirt is drawn from both sides, so its own normals cancel to nothing
  // (and light divided by nothing sparkles): it takes those of the edge.
  const N = g.attributes.normal.array;
  ring.forEach((k, s) => { for (let c = 0; c < 3; c++) N[(base + s) * 3 + c] = N[k * 3 + c]; });
  TILES.push({ x0, z0, step, seg, hs, skip });
  TILES.sort((p, q) => p.step - q.step);
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

export function buildTerrain(quality = 1) {
  TILES.length = 0;
  const mat = painted({ vertexColors: true, roughness: 0.95 }, { pattern: 'earth' });
  const group = new THREE.Group();
  const fine = { cx: LANKA.x, cz: LANKA.z, size: 2800 };
  const mah = { cx: MAHENDRA.x, cz: MAHENDRA.z + 100, size: 1800 };
  const inside = (t, x, z) => Math.abs(x - t.cx) < t.size / 2 - 2 && Math.abs(z - t.cz) < t.size / 2 - 2;
  const q = quality;
  group.add(buildTile(WORLD.cx, WORLD.cz, WORLD.size, Math.round(420 * q), mat, (x, z) => inside(fine, x, z) || inside(mah, x, z)));
  group.add(buildTile(fine.cx, fine.cz, fine.size, Math.round(560 * q), mat));
  group.add(buildTile(mah.cx, mah.cz, mah.size, Math.round(300 * q), mat));
  return group;
}
