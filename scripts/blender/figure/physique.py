"""An athlete's anatomy laid over the base body: the chest, the six segments of
the abdomen, obliques, serratus, back, shoulders, arms and calves.

`relief` gives the height of muscle over the skin at any point of the resting
body. The figure's vertices are moved by it, and the skin sheet draws its finer
edges as normals and shade."""

import numpy as np
from core import smooth, unit


def pill(d, soft=0.35):
    """1 inside an oval (d < 1), falling to 0 at its rim with a rounded top."""
    return np.clip(1 - np.clip(d, 0, None) ** 2, 0, None) ** soft


def groove(d, w):
    return np.exp(-(d / w) ** 2)


def seg_dist(X, Z, pts):
    """Distance in the (x, z) plane to a polyline."""
    best = np.full(X.shape, 1e9)
    for (x0, z0), (x1, z1) in zip(pts[:-1], pts[1:]):
        dx, dz = x1 - x0, z1 - z0
        t = np.clip(((X - x0) * dx + (Z - z0) * dz) / (dx * dx + dz * dz), 0, 1)
        best = np.minimum(best, np.hypot(X - x0 - t * dx, Z - z0 - t * dz))
    return best


class Physique:
    def __init__(self, body, k=1.0):
        J = body.heads
        self.J, self.k = J, k
        self.z0, self.L = J['Hips'][2], J['Neck'][2] - J['Hips'][2]
        self.sw = abs(J['LeftArm'][0])
        self.x0 = J['Hips'][0]

    def relief(self, P, N):
        """Metres of muscle at points P with skin normals N."""
        J, sw = self.J, self.sw
        X, Z = np.abs(P[..., 0] - self.x0) / sw, (P[..., 2] - self.z0) / self.L
        ny = N[..., 1]
        front, back = smooth(0.15, -0.35, ny), smooth(-0.05, 0.45, ny)
        side = smooth(0.25, 0.75, np.abs(N[..., 0]))
        arm = smooth(0.98, 1.16, X)               # 1 out on the arm
        trunk = (1 - arm) * smooth(-0.30, -0.14, Z) * smooth(1.10, 0.98, Z)
        h = np.zeros(X.shape)

        # Rectus abdominis: a pair of columns cut by three tendons, broader
        # above, narrowing to the belt.
        half = np.interp(Z, [-0.15, 0.10, 0.35, 0.56], [0.20, 0.30, 0.35, 0.36])
        cx = half * 0.52
        ab = np.zeros(X.shape)
        for a, b in ((0.455, 0.585), (0.325, 0.455), (0.190, 0.325)):
            zc, zr = (a + b) / 2, (b - a) / 2 * 0.97
            tilt = 0.012 * (X / np.maximum(half, 1e-3) - 0.5)
            d = (np.abs((X - cx) / (half * 0.47)) ** 3.2 + np.abs((Z + tilt - zc) / zr) ** 3.2) ** (1 / 3.2)
            ab = np.maximum(ab, pill(d, 0.5))
        d = (np.abs((X - cx) / (half * 0.46)) ** 3 + np.abs((Z - 0.02) / 0.165) ** 3) ** (1 / 3)
        ab = np.maximum(ab, 0.70 * pill(d, 0.6))
        h += 0.0085 * ab * front
        h -= 0.0030 * groove(X, 0.030) * smooth(0.02, 0.12, Z) * smooth(0.66, 0.56, Z) * front      # linea alba
        h -= 0.0035 * groove(X - half * 1.06, 0.035) * smooth(0.02, 0.14, Z) * smooth(0.60, 0.50, Z) * front   # beside it

        # The furrow from the hip bone in to the groin.
        h -= 0.0055 * groove(seg_dist(X, Z, [(0.74, 0.115), (0.55, 0.015), (0.25, -0.13)]), 0.045) * front
        # External oblique, a full band above it.
        d = np.hypot((X - 0.66) / 0.24, (Z - 0.23) / 0.13)
        h += 0.0050 * pill(d, 0.8) * (1 - back)

        # Pectorals: broad plates with a firm lower edge that sweeps up to the arm.
        low = 0.605 + 0.10 * np.clip(X - 0.42, 0, 1) ** 1.6 + 0.03 * np.clip(0.22 - X, 0, 1) / 0.22
        rise = smooth(low - 0.012, low + 0.055, Z) * smooth(0.96, 0.74, Z)
        pec = rise * smooth(0.015, 0.13, X) * smooth(1.02, 0.80, X)
        h += 0.0115 * pec * front
        h -= 0.0045 * groove(Z - low + 0.012, 0.020) * smooth(0.06, 0.16, X) * smooth(0.90, 0.72, X) * front
        h -= 0.0035 * groove(X, 0.045) * smooth(0.60, 0.68, Z) * smooth(0.95, 0.86, Z) * front
        # Collar bones.
        h += 0.0040 * groove(Z - (0.945 + 0.035 * X), 0.016) * smooth(0.10, 0.20, X) * smooth(0.90, 0.72, X) * front

        # Serratus: fingers running down and forward over the ribs.
        for i in range(4):
            zc = 0.44 + 0.062 * i
            d = np.hypot((X - 0.80 - 0.012 * i) / 0.13, (Z - zc + 0.35 * (X - 0.80)) / 0.026)
            h += 0.0045 * pill(d, 0.8) * (1 - back)

        # The back: a deep spine between erector columns, the lats' wings and
        # the lower edge of the trapezius.
        h -= 0.0070 * groove(X, 0.055) * smooth(-0.04, 0.08, Z) * smooth(0.94, 0.80, Z) * back
        h += 0.0060 * groove(X - 0.17, 0.10) * smooth(-0.05, 0.08, Z) * smooth(0.58, 0.36, Z) * back
        lat = smooth(0.18, 0.40, Z) * smooth(0.82, 0.66, Z) * smooth(0.28, 0.55, X)
        h += 0.0090 * lat * np.maximum(back, side * 0.9)
        h -= 0.0035 * groove(seg_dist(X, Z, [(0.05, 0.40), (0.45, 0.80), (0.86, 0.92)]), 0.035) * back
        d = np.hypot((X - 0.60) / 0.24, (Z - 0.74) / 0.075)
        h += 0.0050 * pill(d, 0.8) * back
        # Trapezius, sloping from the neck.
        h += 0.0060 * groove(X - 0.38, 0.22) * smooth(0.88, 1.0, Z) * smooth(1.20, 1.04, Z) * smooth(0.0, 0.5, N[..., 2] + 0.6 * back)
        h *= trunk

        # Arms and legs, each along its own bones.
        for s in ('Left', 'Right'):
            h += self.arm(P, N, J[s + 'Arm'], J[s + 'ForeArm'], J[s + 'Hand'])
            a, b = J[s + 'Leg'], J[s + 'Foot']
            t, r, d = self.along(P, a, b)
            calf = smooth(0.04, 0.22, t) * smooth(0.62, 0.40, t) * (r < 0.13) * smooth(-0.1, 0.5, d[..., 1])
            h += 0.0070 * calf * (1 - 0.45 * groove(d[..., 0], 0.18))
        return h * self.k

    def along(self, P, a, b):
        """Fraction along a bone, distance from it, unit direction out of it."""
        ab = b - a
        t = ((P - a) @ ab) / (ab @ ab)
        o = P - a - np.clip(t, 0, 1)[..., None] * ab
        r = np.linalg.norm(o, axis=-1)
        return t, r, o / np.maximum(r, 1e-6)[..., None]

    def arm(self, P, N, sh, el, wr):
        out = np.sign(sh[0] - self.x0)
        near = smooth(0.80, 1.0, (P[..., 0] - self.x0) * out / self.sw)
        t, r, d = self.along(P, sh, el)
        ax = unit(el - sh)
        fwd = np.array([0, -1.0, 0]) - ax * -ax[1]
        fwd = unit(fwd)
        up = np.cross(ax, fwd)
        up *= np.sign(up[2]) or 1
        f, u = d @ fwd, d @ up
        m = near * (r < 0.13)
        h = 0.0090 * smooth(0.30, 0.44, t) * smooth(0.94, 0.72, t) * smooth(0.15, 0.80, f) * m          # biceps
        h += 0.0085 * smooth(0.22, 0.40, t) * smooth(0.86, 0.62, t) * smooth(0.10, 0.75, -f) * m        # triceps
        h -= 0.0030 * groove(np.abs(f) - 0.05, 0.16) * smooth(0.36, 0.5, t) * smooth(0.95, 0.8, t) * m  # between them
        delt = smooth(-0.22, 0.02, t) * smooth(0.46, 0.30, t + 0.10 * np.abs(f))
        h += 0.0100 * delt * smooth(-0.35, 0.35, u + 0.35 * np.abs(f)) * m                             # deltoid
        h -= 0.0035 * groove(t - 0.40 + 0.10 * np.abs(f), 0.040) * smooth(-0.2, 0.3, u) * m
        t, r, d = self.along(P, el, wr)
        m = near * (r < 0.10)
        h += 0.0065 * smooth(-0.06, 0.12, t) * smooth(0.62, 0.32, t) * (0.7 + 0.3 * np.cos(3 * np.arctan2(d @ up, d @ fwd))) * m
        return h


def sculpt(k=1.0, waist=0.045):
    """Give a man's body this physique, and a narrower waist under the chest."""
    def fn(B):
        ph = B.physique = Physique(B, k)
        # The V of the trunk, before the muscles go on.
        X, Z = (B.V[:, 0] - ph.x0) / ph.sw, (B.V[:, 2] - ph.z0) / ph.L
        trunk = smooth(1.05, 0.90, np.abs(X))
        taper = 1 - waist * k * np.exp(-((Z - 0.20) / 0.20) ** 2)
        B.V[:, 0] = ph.x0 + (B.V[:, 0] - ph.x0) * (1 + (taper - 1) * trunk)
        B.refresh()
        B.V = B.V + B.N * ph.relief(B.V, B.N)[:, None]
    return fn
