// World collision: every solid piece of architecture registers one or more
// shapes here: yaw-rotated boxes, upright cylinders, domes, and the carved
// pieces themselves, triangle for triangle (solid.js). A uniform
// spatial hash keeps queries local, so the player only ever tests the
// handful of shapes around him.

import { cast, nearest } from './solid.js';

const CELL = 24;
const BOX = 0, CYL = 1, DOME = 2, MESH = 3;
const _hit = { nx: 0, ny: 0, nz: 0, depth: 0 };

export class Collider {
  constructor() {
    this.boxes = [];
    this.grid = new Map();
    this.stamp = 0;
  }

  key(ix, iz) {
    return ix * 73856093 ^ iz * 19349663;
  }

  /**
   * Register a box. (cx, cy, cz) is the centre, (hx, hy, hz) half-extents,
   * yaw the rotation about +Y. `tag` lets gameplay know what was hit
   * (roof tops can be set ablaze, trees can be swung from, and so on).
   */
  add(cx, cy, cz, hx, hy, hz, yaw = 0, tag = null) {
    return this.insert({ shape: BOX, cx, cy, cz, hx, hy, hz, c: Math.cos(yaw), s: Math.sin(yaw), yaw, tag });
  }

  /** An upright cylinder: columns, towers, tree trunks. */
  addCylinder(cx, cy, cz, r, hy, tag = null) {
    return this.insert({ shape: CYL, cx, cy, cz, hx: r, hy, hz: r, c: 1, s: 0, yaw: 0, tag, r });
  }

  /**
   * The upper half of an ellipsoid standing on (cx, y0, cz): domes, tree
   * crowns, boulders. `rx`, `h`, `rz` are its radii, turned by yaw.
   */
  addDome(cx, y0, cz, rx, h, tag = null, rz = rx, yaw = 0) {
    return this.insert({ shape: DOME, cx, cy: y0 + h / 2, cz, hx: rx, hy: h / 2, hz: rz, c: Math.cos(yaw), s: Math.sin(yaw), yaw, tag, h });
  }

  /**
   * A carved piece standing at (x, y, z), turned by yaw and stretched by
   * (sx, sy, sz): solid just where it is drawn.
   */
  addMesh(solid, x, y, z, sx, sy, sz, yaw = 0, tag = null) {
    const c = Math.cos(yaw), s = Math.sin(yaw), { lo, hi } = solid;
    const mx = ((lo[0] + hi[0]) / 2) * sx, mz = ((lo[2] + hi[2]) / 2) * sz;
    return this.insert({ shape: MESH, solid, x, y, z, sx, sy, sz, reach: Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2 * Math.max(sx, sz), cx: x + mx * c + mz * s, cy: y + ((lo[1] + hi[1]) / 2) * sy, cz: z - mx * s + mz * c,
      hx: ((hi[0] - lo[0]) / 2) * sx, hy: ((hi[1] - lo[1]) / 2) * sy, hz: ((hi[2] - lo[2]) / 2) * sz, c, s, yaw, tag, pieces: null });
  }

  insert(box) {
    box.seen = 0;
    box.id = this.boxes.length;
    const { cx, cz, hx, hz } = box;
    this.boxes.push(box);
    // Bounding radius in XZ for the hash.
    const r = Math.hypot(hx, hz);
    const x0 = Math.floor((cx - r) / CELL), x1 = Math.floor((cx + r) / CELL);
    const z0 = Math.floor((cz - r) / CELL), z1 = Math.floor((cz + r) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = this.key(ix, iz);
        let cell = this.grid.get(k);
        if (!cell) this.grid.set(k, (cell = []));
        cell.push(box);
      }
    }
    return box;
  }

  /** Take one away again. */
  remove(box) {
    for (const [k, cell] of this.grid) { const i = cell.indexOf(box); if (i >= 0) { cell.splice(i, 1); if (!cell.length) this.grid.delete(k); } }
    const i = this.boxes.indexOf(box);
    if (i >= 0) { this.boxes[i] = this.boxes[this.boxes.length - 1]; this.boxes[i].id = i; this.boxes.pop(); }
  }

  /** Collect boxes overlapping a horizontal disc. */
  near(x, z, r, out = []) {
    out.length = 0;
    const st = ++this.stamp;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const cell = this.grid.get(this.key(ix, iz));
        if (!cell) continue;
        for (const b of cell) {
          if (b.seen === st || b.set?.off) continue;
          b.seen = st;
          out.push(b);
        }
      }
    }
    return out;
  }

  /**
   * Push a sphere out of every box it overlaps. Mutates `p` (a Vector3-like)
   * and returns contacts: { nx, ny, nz, box, depth }.
   */
  resolveSphere(p, r, contacts = []) {
    contacts.length = 0;
    const list = this.near(p.x, p.z, r + 2, this._tmp || (this._tmp = []));
    for (let pass = 0; pass < 2; pass++) {
      for (const b of list) {
        if (this.skip && b.tree) continue; // he climbs through the boughs, his own tree's and its neighbours'
        if (Math.abs(p.y - b.cy) > b.hy + r) continue;
        if (b.shape === MESH) {
          if ((p.x - b.cx) ** 2 + (p.z - b.cz) ** 2 > (b.reach + r) ** 2) continue;
          meshOut(b, p, r, pass === 0 ? contacts : null);
          continue;
        }
        // To local space, find the way out, and back to the world.
        const dx = p.x - b.cx, dy = p.y - b.cy, dz = p.z - b.cz;
        const lx = dx * b.c - dz * b.s;
        const lz = dx * b.s + dz * b.c;
        const hit = b.shape === BOX ? boxOut(b, lx, dy, lz, r) : b.shape === CYL ? cylOut(b, lx, dy, lz, r) : domeOut(b, lx, dy + b.hy, lz, r);
        if (!hit) continue;
        // A tree's crown lets him through from the side and below, and
        // holds him when he comes down on it.
        if (b.tag === 'canopy' && (hit.ny < 0.5 || hit.depth > r + 0.5)) continue;
        const { nx: nlx, ny: nly, nz: nlz, depth } = hit;
        const nx = nlx * b.c + nlz * b.s;
        const nz = -nlx * b.s + nlz * b.c;
        p.x += nx * depth;
        p.y += nly * depth;
        p.z += nz * depth;
        if (pass === 0) contacts.push({ nx, ny: nly, nz, box: b, depth });
      }
    }
    return contacts;
  }

  /**
   * The solid thing a point is inside of, or null. A carved piece is a shell:
   * within it, whichever way one looks one sees the back of its faces.
   */
  within(x, y, z) {
    for (const b of this.near(x, z, 0.5, this._in || (this._in = []))) {
      if (b.tree || b.tag === 'canopy' || Math.abs(y - b.cy) > b.hy) continue;
      const mesh = b.shape === MESH, dx = x - (mesh ? b.x : b.cx), dz = z - (mesh ? b.z : b.cz), lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      if (mesh) {
        const ex = x - b.cx, ez = z - b.cz;
        if (Math.abs(ex * b.c - ez * b.s) > b.hx || Math.abs(ex * b.s + ez * b.c) > b.hz) continue;
        let behind = 0;
        for (let i = 0; i < 6; i++) {
          const s = i & 1 ? 1 : -1, a = i >> 1, h = cast(b.solid, lx, y - b.y, lz, a === 0 ? s : 0.01, a === 1 ? s : 0.013, a === 2 ? s : 0.017, 80, b.sx, b.sy, b.sz);
          if (h?.back) behind++;
        }
        if (behind >= 5) return b;
      } else if (b.shape === BOX) { if (Math.abs(lx) < b.hx && Math.abs(lz) < b.hz) return b; }
      else if (b.shape === CYL) { if (lx * lx + lz * lz < b.r * b.r) return b; }
      else if ((lx / b.hx) ** 2 + ((y - b.cy + b.hy) / b.h) ** 2 + (lz / b.hz) ** 2 < 1) return b;
    }
    return null;
  }

  /** Ray against all boxes near the segment. Returns { t, nx, ny, nz, box } or null. */
  raycast(ox, oy, oz, dx, dy, dz, maxT) {
    const ex = ox + dx * maxT, ez = oz + dz * maxT;
    const mx = (ox + ex) / 2, mz = (oz + ez) / 2;
    const list = this.near(mx, mz, maxT / 2 + 4, this._ray || (this._ray = []));
    let best = null, bestT = maxT;
    for (const b of list) {
      if (b.tag === 'canopy' || b.tag === 'bough') continue; // sight and the tail pass between leaves and boughs
      if (b.shape === MESH) {
        const px = ox - b.x, pz = oz - b.z;
        // Does it pass near at all?
        const qx = b.cx - ox, qy = b.cy - oy, qz = b.cz - oz, R = Math.hypot(b.hx, b.hy, b.hz), along = qx * dx + qy * dy + qz * dz;
        if (along < -R || along > bestT + R || qx * qx + qy * qy + qz * qz - along * along > R * R) continue;
        const h = cast(b.solid, px * b.c - pz * b.s, oy - b.y, px * b.s + pz * b.c, dx * b.c - dz * b.s, dy, dx * b.s + dz * b.c, bestT, b.sx, b.sy, b.sz);
        if (!h) continue;
        bestT = h.t;
        best = { t: h.t, nx: h.nx * b.c + h.nz * b.s, ny: h.ny, nz: -h.nx * b.s + h.nz * b.c, box: pieceOf(b, h.tri) };
        continue;
      }
      const px = ox - b.cx, py = oy - b.cy, pz = oz - b.cz;
      const lox = px * b.c - pz * b.s, loz = px * b.s + pz * b.c, loy = py;
      const ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c, ldy = dy;
      if (b.shape !== BOX) {
        const t = b.shape === CYL ? cylRay(b, lox, loy, loz, ldx, ldy, ldz, bestT) : domeRay(b, lox, loy + b.hy, loz, ldx, ldy, ldz, bestT);
        if (t === null || t >= bestT) continue;
        bestT = t;
        best = { t, nx: _hit.nx * b.c + _hit.nz * b.s, ny: _hit.ny, nz: -_hit.nx * b.s + _hit.nz * b.c, box: b };
        continue;
      }
      let tmin = 0, tmax = bestT, axis = -1, sgn = 0;
      const o = [lox, loy, loz], d = [ldx, ldy, ldz], h = [b.hx, b.hy, b.hz];
      let ok = true;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) {
          if (o[a] < -h[a] || o[a] > h[a]) { ok = false; break; }
        } else {
          let t1 = (-h[a] - o[a]) / d[a], t2 = (h[a] - o[a]) / d[a];
          let s = -1;
          if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
          if (t1 > tmin) { tmin = t1; axis = a; sgn = s * Math.sign(d[a]) * -1; sgn = d[a] > 0 ? -1 : 1; }
          if (t2 < tmax) tmax = t2;
          if (tmin > tmax) { ok = false; break; }
        }
      }
      if (!ok || axis < 0 || tmin >= bestT) continue;
      bestT = tmin;
      const n = [0, 0, 0];
      n[axis] = sgn;
      best = {
        t: tmin,
        nx: n[0] * b.c + n[2] * b.s,
        ny: n[1],
        nz: -n[0] * b.s + n[2] * b.c,
        box: b,
      };
    }
    return best;
  }

  /** Where sight from a to b goes into the leaves of a tree: the part of the way there, or 1. */
  leaves(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1;
    let k = 1;
    for (const b of this.near((ax + bx) / 2, (az + bz) / 2, L / 2 + 8, this._lv || (this._lv = []))) {
      if (b.tag !== 'canopy') continue;
      // The crown hangs well below the place where it bears one.
      const R = b.hx * 1.25, ox = ax - b.cx, oy = ay - (b.cy - b.hy * 0.6), oz = az - b.cz, B = (ox * dx + oy * dy + oz * dz) / L, C = ox * ox + oy * oy + oz * oz - R * R;
      if (C < 0) continue; // who stands under it sees out from under it
      const D = B * B - C;
      if (D > 0 && -B - Math.sqrt(D) > 0) k = Math.min(k, (-B - Math.sqrt(D)) / L);
    }
    return k;
  }

  /** Highest box top under (x, z) that is below `y`. */
  floorAt(x, z, y) {
    const list = this.near(x, z, 1, this._fl || (this._fl = []));
    let best = -Infinity;
    for (const b of list) {
      const dx = x - b.cx, dz = z - b.cz;
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      let top = b.cy + b.hy;
      if (b.shape === MESH) {
        if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz || b.cy - b.hy > y || b.cy + b.hy <= best) continue;
        // Down through it from just above y.
        const px = x - b.x, pz = z - b.z, from = Math.min(y + 0.05, top + 0.1);
        const h = cast(b.solid, px * b.c - pz * b.s, from - b.y, px * b.s + pz * b.c, 0, -1, 0, from - Math.max(best, b.cy - b.hy - 0.1), b.sx, b.sy, b.sz);
        if (!h) continue;
        top = from - h.t;
      } else if (b.shape === BOX) { if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz) continue; } else {
        const q = (lx / b.hx) ** 2 + (lz / b.hz) ** 2;
        if (q > 1) continue;
        if (b.shape === DOME) top = b.cy - b.hy + b.h * Math.sqrt(1 - q);
      }
      if (top <= y + 0.05 && top > best) best = top;
    }
    return best;
  }
}

/** The box about the part of a carved piece that a triangle belongs to. */
function pieceOf(b, tri) {
  const k = b.solid.piece[tri], all = (b.pieces ??= []);
  if (all[k]) return all[k];
  const [x0, y0, z0, x1, y1, z1] = b.solid.pieces[k], mx = ((x0 + x1) / 2) * b.sx, mz = ((z0 + z1) / 2) * b.sz;
  return (all[k] = { shape: BOX, cx: b.x + mx * b.c + mz * b.s, cy: b.y + ((y0 + y1) / 2) * b.sy, cz: b.z - mx * b.s + mz * b.c,
    hx: ((x1 - x0) / 2) * b.sx, hy: ((y1 - y0) / 2) * b.sy, hz: ((z1 - z0) / 2) * b.sz, c: b.c, s: b.s, yaw: b.yaw, tag: b.tag, tree: b.tree });
}

/** Out of a carved piece: away from each surface it touches in turn. */
function meshOut(b, p, r, contacts) {
  for (let n = 0; n < 4; n++) {
    const dx = p.x - b.x, dz = p.z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, ly = p.y - b.y;
    const q = nearest(b.solid, lx, ly, lz, r, b.sx, b.sy, b.sz);
    if (!q || r - Math.sqrt(q.d2) < 1e-4) return;
    let ex = lx - q.x, ey = ly - q.y, ez = lz - q.z, d = Math.sqrt(q.d2);
    if (d < 1e-4) { ex = 0; ey = 1; ez = 0; d = 1; q.d2 = 0; }
    ex /= d; ey /= d; ez /= d;
    const depth = r - Math.sqrt(q.d2), nx = ex * b.c + ez * b.s, nz = -ex * b.s + ez * b.c;
    p.x += nx * depth; p.y += ey * depth; p.z += nz * depth;
    contacts?.push({ nx, ny: ey, nz, box: pieceOf(b, q.t), depth });
  }
}

// Each of these takes a sphere's centre in the shape's own frame and returns
// the way out (into _hit), or null if it does not touch.

function boxOut(b, x, y, z, r) {
  const qx = Math.max(-b.hx, Math.min(b.hx, x));
  const qy = Math.max(-b.hy, Math.min(b.hy, y));
  const qz = Math.max(-b.hz, Math.min(b.hz, z));
  const ex = x - qx, ey = y - qy, ez = z - qz;
  const d2 = ex * ex + ey * ey + ez * ez;
  if (d2 >= r * r) return null;
  const o = _hit;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    o.nx = ex / d; o.ny = ey / d; o.nz = ez / d;
    o.depth = r - d;
    return o;
  }
  // Centre inside: leave by the nearest face.
  const fx = b.hx - Math.abs(x), fy = b.hy - Math.abs(y), fz = b.hz - Math.abs(z);
  o.nx = o.ny = o.nz = 0;
  if (fy <= fx && fy <= fz) { o.ny = Math.sign(y) || 1; o.depth = fy + r; }
  else if (fx <= fz) { o.nx = Math.sign(x) || 1; o.depth = fx + r; }
  else { o.nz = Math.sign(z) || 1; o.depth = fz + r; }
  return o;
}

function cylOut(b, x, y, z, r) {
  const rad = Math.hypot(x, z);
  const er = rad - b.r, ey = Math.abs(y) - b.hy;
  if (er >= r || ey >= r) return null;
  const o = _hit;
  const ux = rad > 1e-5 ? x / rad : 1, uz = rad > 1e-5 ? z / rad : 0;
  if (er > 0 && ey > 0) {
    // Over the rim.
    const d = Math.hypot(er, ey);
    if (d >= r) return null;
    o.nx = ux * er / d; o.nz = uz * er / d; o.ny = Math.sign(y) * ey / d;
    o.depth = r - d;
  } else if (er > ey) { o.nx = ux; o.ny = 0; o.nz = uz; o.depth = r - er; }
  else { o.nx = 0; o.ny = Math.sign(y) || 1; o.nz = 0; o.depth = r - ey; }
  return o;
}

/** y runs up from the dome's foot here. */
function domeOut(b, x, y, z, r) {
  if (y < -r) return null;
  const Y = Math.max(y, 0);
  const a = b.hx, h = b.h, c = b.hz;
  const k0 = Math.hypot(x / a, Y / h, z / c);
  if (k0 < 1e-4) { _hit.nx = 0; _hit.ny = 1; _hit.nz = 0; _hit.depth = h - y + r; return _hit; }
  const gx = x / (a * a), gy = Y / (h * h), gz = z / (c * c);
  const k1 = Math.hypot(gx, gy, gz);
  // First-order distance to an ellipsoid: exact on its surface.
  const d = k0 * (k0 - 1) / k1;
  if (d >= r) return null;
  const o = _hit;
  o.nx = gx / k1; o.ny = gy / k1; o.nz = gz / k1;
  o.depth = Math.min(r - d, r + Math.min(a, h, c));
  return o;
}

function cylRay(b, ox, oy, oz, dx, dy, dz, maxT) {
  let best = null;
  const A = dx * dx + dz * dz, C = ox * ox + oz * oz - b.r * b.r;
  if (A > 1e-9) {
    const B = ox * dx + oz * dz, q = B * B - A * C;
    if (q < 0) return null;
    const t = (-B - Math.sqrt(q)) / A;
    if (t > 0 && t < maxT && Math.abs(oy + dy * t) <= b.hy) {
      best = t;
      _hit.nx = (ox + dx * t) / b.r; _hit.ny = 0; _hit.nz = (oz + dz * t) / b.r;
    }
  } else if (C > 0) return null;
  if (best === null && Math.abs(dy) > 1e-9) {
    const s = dy > 0 ? -1 : 1, t = (s * b.hy - oy) / dy;
    if (t > 0 && t < maxT && (ox + dx * t) ** 2 + (oz + dz * t) ** 2 <= b.r * b.r) { best = t; _hit.nx = 0; _hit.ny = s; _hit.nz = 0; }
  }
  return best;
}

function domeRay(b, ox, oy, oz, dx, dy, dz, maxT) {
  const a = b.hx, h = b.h, c = b.hz;
  const X = ox / a, Y = oy / h, Z = oz / c, U = dx / a, V = dy / h, W = dz / c;
  const A = U * U + V * V + W * W, B = X * U + Y * V + Z * W, C = X * X + Y * Y + Z * Z - 1;
  const q = B * B - A * C;
  if (q < 0 || C < 0) return null;
  const t = (-B - Math.sqrt(q)) / A;
  if (t <= 0 || t >= maxT || oy + dy * t < 0) return null;
  let nx = (X + U * t) / a, ny = (Y + V * t) / h, nz = (Z + W * t) / c;
  const l = Math.hypot(nx, ny, nz);
  _hit.nx = nx / l; _hit.ny = ny / l; _hit.nz = nz / l;
  return t;
}
