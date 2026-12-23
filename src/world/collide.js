// World collision: every solid piece of architecture registers one or more
// shapes here: yaw-rotated boxes, upright cylinders and domes. A uniform
// spatial hash keeps queries local, so the player only ever tests the
// handful of shapes around him.

const CELL = 24;
const BOX = 0, CYL = 1, DOME = 2;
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
          if (b.seen === st) continue;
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

  /** Ray against all boxes near the segment. Returns { t, nx, ny, nz, box } or null. */
  raycast(ox, oy, oz, dx, dy, dz, maxT) {
    const ex = ox + dx * maxT, ez = oz + dz * maxT;
    const mx = (ox + ex) / 2, mz = (oz + ez) / 2;
    const list = this.near(mx, mz, maxT / 2 + 4, this._ray || (this._ray = []));
    let best = null, bestT = maxT;
    for (const b of list) {
      if (b.tag === 'canopy') continue; // sight and swings pass through leaves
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

  /** Highest box top under (x, z) that is below `y`. */
  floorAt(x, z, y) {
    const list = this.near(x, z, 1, this._fl || (this._fl = []));
    let best = -Infinity;
    for (const b of list) {
      const dx = x - b.cx, dz = z - b.cz;
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      let top = b.cy + b.hy;
      if (b.shape === BOX) { if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz) continue; } else {
        const q = (lx / b.hx) ** 2 + (lz / b.hz) ** 2;
        if (q > 1) continue;
        if (b.shape === DOME) top = b.cy - b.hy + b.h * Math.sqrt(1 - q);
      }
      if (top <= y + 0.05 && top > best) best = top;
    }
    return best;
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
