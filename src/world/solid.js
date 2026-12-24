// The true shape of a carved piece, for touching: its triangles in a small
// grid, once for each kind of piece however many stand in the city. Triangles
// that hang together (a slab, a pillar, a canopy) make a `piece`, whose box
// tells a climber how high the thing before him goes.

const kept = new Map();
/** The solid of a modelled piece, made once. `keep(u, v, x, y, z)`
 * picks its triangles by where they lie on the sheet and in space. */
export function solidOf(name, g, keep) {
  let S = kept.get(name);
  if (!S) {
    let idx = g.index.array;
    if (keep) {
      const uv = g.attributes.uv.array, p = g.attributes.position.array, some = [], mid = (A, n, k, a, b, c) => (A[a * n + k] + A[b * n + k] + A[c * n + k]) / 3;
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
        if (keep(mid(uv, 2, 0, a, b, c), mid(uv, 2, 1, a, b, c), mid(p, 3, 0, a, b, c), mid(p, 3, 1, a, b, c), mid(p, 3, 2, a, b, c))) some.push(a, b, c);
      }
      idx = some;
    }
    kept.set(name, (S = meshSolid(g.attributes.position.array, idx))); S.name = name;
  }
  return S;
}

/** pos: xyz of every corner; index: three to a triangle. */
export function meshSolid(pos, index) {
  const nt = index.length / 3, N = Math.max(1, Math.min(16, Math.round(Math.cbrt(nt) * 0.75))), T = new Float32Array(nt * 9), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  // Corners in one place are one corner, whatever their colour or normal.
  const ids = new Map(), at = new Int32Array(pos.length / 3), up = [];
  for (let i = 0; i < at.length; i++) {
    const k = `${Math.round(pos[i * 3] * 2e3)},${Math.round(pos[i * 3 + 1] * 2e3)},${Math.round(pos[i * 3 + 2] * 2e3)}`;
    let v = ids.get(k);
    if (v === undefined) { ids.set(k, (v = up.length)); up.push(v); }
    at[i] = v;
  }
  const root = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < nt; t++) {
    const a = root(at[index[t * 3]]);
    up[root(at[index[t * 3 + 1]])] = a; up[root(at[index[t * 3 + 2]])] = a;
    for (let j = 0; j < 3; j++) for (let c = 0; c < 3; c++) {
      const v = (T[t * 9 + j * 3 + c] = pos[index[t * 3 + j] * 3 + c]);
      if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v;
    }
  }
  const names = new Map(), piece = new Uint16Array(nt), pieces = [];
  for (let t = 0; t < nt; t++) {
    const r = root(at[index[t * 3]]);
    let p = names.get(r);
    if (p === undefined) { names.set(r, (p = pieces.length)); pieces.push([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); }
    piece[t] = p;
    const b = pieces[p];
    for (let j = 0; j < 9; j++) { const c = j % 3, v = T[t * 9 + j]; if (v < b[c]) b[c] = v; if (v > b[c + 3]) b[c + 3] = v; }
  }
  const size = [0, 1, 2].map((c) => Math.max(hi[c] - lo[c], 1e-3)), cell = size.map((s) => s / N);
  const lists = Array.from({ length: N * N * N }, () => []);
  const slot = (v, c) => Math.max(0, Math.min(N - 1, Math.floor((v - lo[c]) / cell[c])));
  for (let t = 0; t < nt; t++) {
    const r = [];
    for (let c = 0; c < 3; c++) { const a = T[t * 9 + c], b = T[t * 9 + 3 + c], d = T[t * 9 + 6 + c]; r.push(slot(Math.min(a, b, d) - 1e-4, c), slot(Math.max(a, b, d) + 1e-4, c)); }
    for (let x = r[0]; x <= r[1]; x++) for (let y = r[2]; y <= r[3]; y++) for (let z = r[4]; z <= r[5]; z++) lists[(x * N + y) * N + z].push(t);
  }
  return { N, T, lo, hi, cell, slot, lists: lists.map((l) => (l.length ? Uint16Array.from(l) : null)), piece, pieces, seen: new Uint32Array(nt), stamp: 0 };
}

const out = { x: 0, y: 0, z: 0, d2: 0, t: -1 };
/**
 * The nearest point of the piece to (x, y, z), all in its own frame at true
 * size (sx, sy, sz are how far its unit shape is stretched), within r.
 */
export function nearest(S, x, y, z, r, sx, sy, sz) {
  const { N, T, lists, slot, seen } = S, st = ++S.stamp;
  const x0 = slot((x - r) / sx, 0), x1 = slot((x + r) / sx, 0), y0 = slot((y - r) / sy, 1), y1 = slot((y + r) / sy, 1), z0 = slot((z - r) / sz, 2), z1 = slot((z + r) / sz, 2);
  let best = r * r; out.t = -1;
  for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) for (let k = z0; k <= z1; k++) {
    const l = lists[(i * N + j) * N + k];
    if (!l) continue;
    for (let q = 0; q < l.length; q++) {
      const t = l[q];
      if (seen[t] === st) continue;
      seen[t] = st;
      const o = t * 9;
      const ax = T[o] * sx, ay = T[o + 1] * sy, az = T[o + 2] * sz;
      const ex = T[o + 3] * sx - ax, ey = T[o + 4] * sy - ay, ez = T[o + 5] * sz - az, fx = T[o + 6] * sx - ax, fy = T[o + 7] * sy - ay, fz = T[o + 8] * sz - az;
      // Closest point on a triangle (Ericson).
      let px = x - ax, py = y - ay, pz = z - az, u, v;
      const d1 = ex * px + ey * py + ez * pz, d2 = fx * px + fy * py + fz * pz;
      if (d1 <= 0 && d2 <= 0) { u = 0; v = 0; } else {
        const ee = ex * ex + ey * ey + ez * ez, ff = fx * fx + fy * fy + fz * fz, ef = ex * fx + ey * fy + ez * fz;
        const d3 = d1 - ee, d4 = d2 - ef, d5 = d1 - ef, d6 = d2 - ff;
        const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
        if (d3 >= 0 && d4 <= d3) { u = 1; v = 0; } else if (vc <= 0 && d1 >= 0 && d3 <= 0) { u = d1 / (d1 - d3); v = 0; }
        else if (d6 >= 0 && d5 <= d6) { u = 0; v = 1; } else if (vb <= 0 && d2 >= 0 && d6 <= 0) { u = 0; v = d2 / (d2 - d6); }
        else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { v = (d4 - d3) / (d4 - d3 + (d5 - d6)); u = 1 - v; }
        else { const n = 1 / (va + vb + vc); u = vb * n; v = vc * n; }
      }
      px = ax + ex * u + fx * v; py = ay + ey * u + fy * v; pz = az + ez * u + fz * v;
      const d = (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2;
      if (d < best) { best = d; out.x = px; out.y = py; out.z = pz; out.d2 = d; out.t = t; }
    }
  }
  return out.t < 0 ? null : out;
}

const ray = { t: 0, nx: 0, ny: 0, nz: 0, tri: 0, back: false }; // back: met from behind
/** Where a ray from o along d (unit, at true size) first meets it, before maxT. */
export function cast(S, ox, oy, oz, dx, dy, dz, maxT, sx, sy, sz) {
  const { N, T, lo, cell, lists, seen } = S, st = ++S.stamp;
  // Walk the grid cell by cell, in the unit frame.
  const o = [ox / sx, oy / sy, oz / sz], d = [dx / sx, dy / sy, dz / sz];
  let t0 = 0, t1 = maxT;
  for (let c = 0; c < 3; c++) {
    const a = lo[c] - 1e-3, b = lo[c] + cell[c] * N + 1e-3;
    if (Math.abs(d[c]) < 1e-9) { if (o[c] < a || o[c] > b) return null; continue; }
    let u = (a - o[c]) / d[c], v = (b - o[c]) / d[c];
    if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 > t1) return null;
  }
  const i = [0, 0, 0], step = [0, 0, 0], next = [1e9, 1e9, 1e9], gap = [1e9, 1e9, 1e9];
  for (let c = 0; c < 3; c++) {
    i[c] = S.slot(o[c] + d[c] * t0, c);
    if (Math.abs(d[c]) < 1e-9) continue;
    step[c] = d[c] > 0 ? 1 : -1;
    next[c] = (lo[c] + (i[c] + (d[c] > 0 ? 1 : 0)) * cell[c] - o[c]) / d[c];
    gap[c] = cell[c] / Math.abs(d[c]);
  }
  let best = maxT, hit = -1;
  for (let guard = 0; guard < N * 3 + 3; guard++) {
    const l = lists[(i[0] * N + i[1]) * N + i[2]];
    if (l) for (let q = 0; q < l.length; q++) {
      const t = l[q];
      if (seen[t] === st) continue;
      seen[t] = st;
      const k = t * 9, ax = T[k] * sx, ay = T[k + 1] * sy, az = T[k + 2] * sz;
      const ex = T[k + 3] * sx - ax, ey = T[k + 4] * sy - ay, ez = T[k + 5] * sz - az, fx = T[k + 6] * sx - ax, fy = T[k + 7] * sy - ay, fz = T[k + 8] * sz - az;
      const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz;
      if (Math.abs(det) < 1e-10) continue;
      const f = 1 / det, px = ox - ax, py = oy - ay, pz = oz - az, u = f * (px * hx + py * hy + pz * hz);
      if (u < -1e-5 || u > 1.00001) continue;
      const qx = py * ez - pz * ey, qy = pz * ex - px * ez, qz = px * ey - py * ex, v = f * (dx * qx + dy * qy + dz * qz);
      if (v < -1e-5 || u + v > 1.00001) continue;
      const w = f * (fx * qx + fy * qy + fz * qz);
      if (w > 1e-4 && w < best) { best = w; hit = t; ray.nx = ey * fz - ez * fy; ray.ny = ez * fx - ex * fz; ray.nz = ex * fy - ey * fx; }
    }
    const c = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    if (next[c] > best || next[c] > t1) break;
    i[c] += step[c]; next[c] += gap[c];
    if (i[c] < 0 || i[c] >= N) break;
  }
  if (hit < 0) return null;
  const l = Math.hypot(ray.nx, ray.ny, ray.nz) || 1, s = ray.nx * dx + ray.ny * dy + ray.nz * dz > 0 ? -1 / l : 1 / l;
  ray.t = best; ray.nx *= s; ray.ny *= s; ray.nz *= s; ray.tri = hit; ray.back = s < 0;
  return ray;
}
