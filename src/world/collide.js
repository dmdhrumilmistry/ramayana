// World collision: every solid piece of architecture registers one or more
// yaw-rotated boxes here. A uniform spatial hash keeps queries local, so the
// player only ever tests the handful of boxes around it.

const CELL = 24;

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
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const box = { cx, cy, cz, hx, hy, hz, c, s, yaw, tag, seen: 0, id: this.boxes.length };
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
        // To box-local space.
        const dx = p.x - b.cx, dy = p.y - b.cy, dz = p.z - b.cz;
        const lx = dx * b.c - dz * b.s;
        const lz = dx * b.s + dz * b.c;
        const qx = Math.max(-b.hx, Math.min(b.hx, lx));
        const qy = Math.max(-b.hy, Math.min(b.hy, dy));
        const qz = Math.max(-b.hz, Math.min(b.hz, lz));
        let ex = lx - qx, ey = dy - qy, ez = lz - qz;
        let d2 = ex * ex + ey * ey + ez * ez;
        if (d2 >= r * r) continue;
        let nlx, nly, nlz, depth;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nlx = ex / d; nly = ey / d; nlz = ez / d;
          depth = r - d;
        } else {
          // Centre inside the box: leave by the nearest face.
          const fx = b.hx - Math.abs(lx), fy = b.hy - Math.abs(dy), fz = b.hz - Math.abs(lz);
          if (fy <= fx && fy <= fz) { nlx = 0; nly = Math.sign(dy) || 1; nlz = 0; depth = fy + r; }
          else if (fx <= fz) { nlx = Math.sign(lx) || 1; nly = 0; nlz = 0; depth = fx + r; }
          else { nlx = 0; nly = 0; nlz = Math.sign(lz) || 1; depth = fz + r; }
        }
        // Back to world space.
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
      const px = ox - b.cx, py = oy - b.cy, pz = oz - b.cz;
      const lox = px * b.c - pz * b.s, loz = px * b.s + pz * b.c, loy = py;
      const ldx = dx * b.c - dz * b.s, ldz = dx * b.s + dz * b.c, ldy = dy;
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
      if (Math.abs(lx) > b.hx || Math.abs(lz) > b.hz) continue;
      const top = b.cy + b.hy;
      if (top <= y + 0.05 && top > best) best = top;
    }
    return best;
  }
}
