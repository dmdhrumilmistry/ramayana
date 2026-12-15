"""Signed distance fields on a voxel grid, for sculpting figures in code.

Shapes are combined with smooth unions (smin) like clay pressed together,
smooth subtractions carve sockets and creases, and the result is meshed
with marching cubes. Each shape is evaluated only inside its bounding box
grown by its blend radius, so a figure of a hundred shapes stays fast.

Coordinates are Blender's: Z up, the figure facing -Y, metres.
"""

import numpy as np
from skimage import measure

BIG = np.float32(1.0)


def _norm(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v)
    return v / n if n > 0 else v


def frame(forward, up=(0, 0, 1)):
    """A rotation (rows = local x, y, z axes in world) with local z along `forward`."""
    z = _norm(forward)
    up = np.asarray(up, dtype=np.float64)
    if abs(np.dot(z, _norm(up))) > 0.95:
        up = np.array([0.0, -1.0, 0.0]) if abs(z[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    x = _norm(np.cross(up, z))
    y = np.cross(z, x)
    return np.stack([x, y, z])


class Field:
    """A distance field sampled on a regular grid covering `lo`..`hi`."""

    def __init__(self, lo, hi, step):
        self.lo = np.asarray(lo, dtype=np.float64)
        self.step = float(step)
        self.n = np.ceil((np.asarray(hi) - self.lo) / step).astype(int) + 1
        self.axes = [(self.lo[i] + np.arange(self.n[i]) * step).astype(np.float32) for i in range(3)]
        self.d = np.full(self.n, BIG, dtype=np.float32)
        self.labels = []  # (name, shape-fn, bbox) for painting later

    # -- grid helpers -------------------------------------------------------
    def _block(self, bmin, bmax):
        i0 = np.clip(np.floor((np.asarray(bmin) - self.lo) / self.step).astype(int), 0, self.n - 1)
        i1 = np.clip(np.ceil((np.asarray(bmax) - self.lo) / self.step).astype(int) + 1, 0, self.n)
        if np.any(i1 <= i0):
            return None
        sl = tuple(slice(i0[k], i1[k]) for k in range(3))
        X = self.axes[0][sl[0]][:, None, None]
        Y = self.axes[1][sl[1]][None, :, None]
        Z = self.axes[2][sl[2]][None, None, :]
        return sl, X, Y, Z

    def apply(self, dist_fn, bmin, bmax, k=0.0, op='union'):
        """Combine a shape (dist_fn(X, Y, Z) -> distance) into the field."""
        pad = k + 2 * self.step
        blk = self._block(np.asarray(bmin) - pad, np.asarray(bmax) + pad)
        if blk is None:
            return
        sl, X, Y, Z = blk
        d = dist_fn(X, Y, Z).astype(np.float32)
        cur = self.d[sl]
        if op == 'union':
            self.d[sl] = smin(cur, d, k)
        elif op == 'subtract':
            self.d[sl] = smax(cur, -d, k)
        elif op == 'intersect':
            self.d[sl] = smax(cur, d, k)

    def crop(self, lo, hi):
        """A copy of this field over lo..hi on the same lattice; empty where it
        reaches past this field."""
        f = self.aligned(lo, hi)
        o = np.round((f.lo - self.lo) / self.step).astype(int)
        a0 = np.maximum(o, 0)
        a1 = np.minimum(o + f.n, self.n)
        if np.all(a1 > a0):
            b0, b1 = a0 - o, a1 - o
            f.d[b0[0]:b1[0], b0[1]:b1[1], b0[2]:b1[2]] = self.d[a0[0]:a1[0], a0[1]:a1[1], a0[2]:a1[2]]
        return f

    def aligned(self, lo, hi):
        """An empty field on this grid's lattice covering lo..hi (not clipped to this one)."""
        i0 = np.floor((np.asarray(lo) - self.lo) / self.step).astype(int)
        return Field(self.lo + i0 * self.step, hi, self.step)

    def grid(self):
        return (self.axes[0][:, None, None], self.axes[1][None, :, None], self.axes[2][None, None, :])

    # -- meshing ------------------------------------------------------------
    def mesh(self, level=0.0):
        verts, faces, normals, _ = measure.marching_cubes(self.d, level=level, spacing=(self.step,) * 3, gradient_direction='descent')
        verts = verts + self.lo.astype(np.float32)
        return verts, faces, normals

    def sample(self, P):
        """Trilinear sample of the field at points P (N, 3)."""
        g = (np.asarray(P) - self.lo) / self.step
        i = np.clip(np.floor(g).astype(int), 0, self.n - 2)
        f = np.clip(g - i, 0, 1)
        outside = np.any((g < 0) | (g > self.n - 1), axis=1)
        d = self.d
        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + w * d[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
        return np.where(outside, BIG, out)


# -- combining ------------------------------------------------------------

def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


# -- shapes ---------------------------------------------------------------
# Each returns (dist_fn, bmin, bmax).

def sphere(c, r):
    c = np.asarray(c, dtype=np.float32)
    def f(X, Y, Z):
        return np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - r
    return f, c - r, c + r


def ellipsoid(c, radii, rot=None):
    """Ellipsoid with semi-axes `radii` along the rows of `rot` (local x, y, z)."""
    c = np.asarray(c, dtype=np.float32)
    r = np.asarray(radii, dtype=np.float32)
    R = np.eye(3, dtype=np.float32) if rot is None else np.asarray(rot, dtype=np.float32)
    def f(X, Y, Z):
        px, py, pz = X - c[0], Y - c[1], Z - c[2]
        lx = px * R[0, 0] + py * R[0, 1] + pz * R[0, 2]
        ly = px * R[1, 0] + py * R[1, 1] + pz * R[1, 2]
        lz = px * R[2, 0] + py * R[2, 1] + pz * R[2, 2]
        # Inigo Quilez's improved ellipsoid bound.
        k0 = np.sqrt((lx / r[0]) ** 2 + (ly / r[1]) ** 2 + (lz / r[2]) ** 2)
        k1 = np.sqrt((lx / r[0] ** 2) ** 2 + (ly / r[1] ** 2) ** 2 + (lz / r[2] ** 2) ** 2)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)
    m = float(r.max())
    return f, c - m, c + m


def round_cone(a, b, ra, rb):
    """A tapered capsule from a (radius ra) to b (radius rb)."""
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    ba = b - a
    l2 = float(np.dot(ba, ba))
    rr = ra - rb
    a2 = l2 - rr * rr
    il2 = 1.0 / max(l2, 1e-12)
    def f(X, Y, Z):
        px, py, pz = X - a[0], Y - a[1], Z - a[2]
        y = px * ba[0] + py * ba[1] + pz * ba[2]
        z = y - l2
        qx, qy, qz = px * l2 - ba[0] * y, py * l2 - ba[1] * y, pz * l2 - ba[2] * y
        x2 = qx * qx + qy * qy + qz * qz
        y2 = y * y * l2
        z2 = z * z * l2
        k = np.sign(rr) * rr * rr * x2
        d1 = np.sqrt(x2 * a2 * il2) + y * rr
        res = (d1 * il2 - ra)
        r_b = np.sqrt(x2 + z2) * il2 - rb
        r_a = np.sqrt(x2 + y2) * il2 - ra
        out = np.where(np.sign(z) * a2 * z2 > k, r_b, np.where(np.sign(y) * a2 * y2 < k, r_a, res))
        return out
    m = max(ra, rb)
    return f, np.minimum(a, b) - m, np.maximum(a, b) + m


def capsule(a, b, r):
    return round_cone(a, b, r, r)


def box(c, half, rot=None, round_r=0.0):
    c = np.asarray(c, dtype=np.float32)
    h = np.asarray(half, dtype=np.float32)
    R = np.eye(3, dtype=np.float32) if rot is None else np.asarray(rot, dtype=np.float32)
    def f(X, Y, Z):
        px, py, pz = X - c[0], Y - c[1], Z - c[2]
        lx = np.abs(px * R[0, 0] + py * R[0, 1] + pz * R[0, 2]) - h[0] + round_r
        ly = np.abs(px * R[1, 0] + py * R[1, 1] + pz * R[1, 2]) - h[1] + round_r
        lz = np.abs(px * R[2, 0] + py * R[2, 1] + pz * R[2, 2]) - h[2] + round_r
        outside = np.sqrt(np.maximum(lx, 0) ** 2 + np.maximum(ly, 0) ** 2 + np.maximum(lz, 0) ** 2)
        inside = np.minimum(np.maximum(lx, np.maximum(ly, lz)), 0)
        return outside + inside - round_r
    m = float(np.linalg.norm(h))
    return f, c - m, c + m


def halfspace(point, normal, extent=3.0):
    """Everything on the far side of a plane (normal points out of the solid)."""
    p = np.asarray(point, dtype=np.float32)
    n = _norm(normal).astype(np.float32)
    def f(X, Y, Z):
        return (X - p[0]) * n[0] + (Y - p[1]) * n[1] + (Z - p[2]) * n[2]
    return f, p - extent, p + extent


def torus(c, R, r, axis=(0, 0, 1)):
    """A ring of tube radius r around `axis` through c."""
    c = np.asarray(c, dtype=np.float32)
    F = frame(axis).astype(np.float32)
    def f(X, Y, Z):
        px, py, pz = X - c[0], Y - c[1], Z - c[2]
        lx = px * F[0, 0] + py * F[0, 1] + pz * F[0, 2]
        ly = px * F[1, 0] + py * F[1, 1] + pz * F[1, 2]
        lz = px * F[2, 0] + py * F[2, 1] + pz * F[2, 2]
        q = np.sqrt(lx * lx + ly * ly) - R
        return np.sqrt(q * q + lz * lz) - r
    m = R + r
    return f, c - m, c + m


def custom(fn, bmin, bmax):
    return fn, np.asarray(bmin, dtype=np.float32), np.asarray(bmax, dtype=np.float32)


def field_around(lo, hi, step, pad=0.02):
    return Field(np.asarray(lo) - pad, np.asarray(hi) + pad, step)
