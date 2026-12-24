"""Jewellery and armour as real geometry: swept bands, chains of beads,
repoussé leaf plates, lathe-turned finials and set stones. A Smith collects
pieces; each keeps the bone it hangs from, a colour and its metalness."""

import numpy as np
from core import unit, lerp, smooth, srgb, vertex_normals

GOLD = srgb('#f0b254')
RUBY, EMERALD, SAPPHIRE, PEARL = srgb('#d4102c'), srgb('#0a9a50'), srgb('#1540d8'), srgb('#f4ece0')


METAL = {}          # how metallic a colour is, where it is not wholly


def _matte(c, m):
    METAL[tuple(np.round(c, 5))] = m
    return c


for _c, _m in ((RUBY, 0.35), (EMERALD, 0.35), (SAPPHIRE, 0.35), (PEARL, 0.0)):
    _matte(_c, _m)


def matte(h, metal=0.0):
    """A colour for something that is not gold: horn, thread, leather, iron."""
    return _matte(srgb(h), metal)


def petal(h):
    """A colour for something dull and soft among the jewels: flowers."""
    return _matte(srgb(h), 0.12)


def frame_of(n, up=(0, 0, 1)):
    """Axes (x, y, z) with z along n and y as near `up` as it can be."""
    z = unit(n)
    up = np.asarray(up, float)
    if abs(z @ unit(up)) > 0.97:
        up = np.array([0, 1.0, 0])
    x = unit(np.cross(up, z))
    return np.stack([x, np.cross(z, x), z])


class Smith:
    def __init__(self):
        self.pieces = []

    def add(self, V, F, bone, color=GOLD, flat=False, W=None):
        V, F = np.asarray(V, float), np.asarray(F, int)
        c = np.tile(color, (len(V), 1)) if np.ndim(color) == 1 else np.asarray(color)
        if c.shape[1] == 3:
            m = METAL.get(tuple(np.round(c[0], 5)), 1.0)
            c = np.c_[c, np.full(len(c), m)]
        if flat:       # facets keep their own corners
            V, c, F = V[F].reshape(-1, 3), c[F].reshape(-1, 4), np.arange(F.size).reshape(-1, 3)
        self.pieces.append(dict(V=V, F=F, C=c, bone=bone, N=vertex_normals(V, F), W=W))

    # -- primitives ----------------------------------------------------------------
    def sweep(self, path, profile, bone, normals=None, closed=True, color=GOLD, W=None):
        """Sweep a closed profile [(out, along)] round a path; `out` follows
        the given normals, `along` the binormal."""
        P = np.asarray(path, float)
        n = len(P)
        T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
        if not closed:
            T[0], T[-1] = P[1] - P[0], P[-1] - P[-2]
        T = unit(T)
        N = np.asarray(normals, float) if normals is not None else P - P.mean(0)
        N = unit(N - (N * T).sum(1, keepdims=True) * T)
        B = np.cross(T, N)
        pr = np.asarray(profile, float)
        m = len(pr)
        V = P[:, None] + N[:, None] * pr[None, :, :1] + B[:, None] * pr[None, :, 1:2]
        F = []
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(m):
                q = (k + 1) % m
                F += [[i * m + k, j * m + k, j * m + q], [i * m + k, j * m + q, i * m + q]]
        c = color
        if W is not None:
            W = np.repeat(W, m, 0)
        V, F = V.reshape(-1, 3), np.array(F)
        if signed_volume(V, F) < 0:
            F = F[:, ::-1]
        self.add(V, F, bone, c, W=W)

    def tube(self, path, r, bone, seg=6, closed=False, color=GOLD, W=None):
        a = np.arange(seg) / seg * 2 * np.pi
        P = np.asarray(path, float)
        T = unit(np.gradient(P, axis=0)) if not closed else unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
        ref = np.array([0.0, 0.0, 1.0]) if abs(T[0, 2]) < 0.9 else np.array([1.0, 0, 0])
        N = [unit(np.cross(T[0], ref))]
        for t in T[1:]:
            v = N[-1] - t * (N[-1] @ t)
            N.append(unit(v))
        rr = np.broadcast_to(r, len(P))
        n, m = len(P), seg
        N = np.array(N)
        B = np.cross(T, N)
        V = P[:, None] + (N[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None]) * rr[:, None, None]
        F = []
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(m):
                q = (k + 1) % m
                F += [[i * m + k, j * m + q, j * m + k], [i * m + k, i * m + q, j * m + q]]
        V, F = V.reshape(-1, 3), np.array(F)
        if signed_volume(V, F) < 0:
            F = F[:, ::-1]
        self.add(V, F, bone, color, W=None if W is None else np.repeat(W, m, 0))

    def ball(self, c, r, bone, color=GOLD, rings=3, segs=6, scale=(1, 1, 1), R=None, W=None):
        th = np.linspace(0, np.pi, rings + 1)
        ph = np.arange(segs) / segs * 2 * np.pi
        V = [[0, 0, 1]] + [[np.sin(t) * np.cos(p), np.sin(t) * np.sin(p), np.cos(t)] for t in th[1:-1] for p in ph] + [[0, 0, -1]]
        F = [[0, 1 + k, 1 + (k + 1) % segs] for k in range(segs)]
        for i in range(rings - 2):
            for k in range(segs):
                a, b = 1 + i * segs + k, 1 + i * segs + (k + 1) % segs
                F += [[a, a + segs, b], [b, a + segs, b + segs]]
        base = 1 + (rings - 2) * segs
        F += [[base + k, len(V) - 1, base + (k + 1) % segs] for k in range(segs)]
        V = np.array(V) * np.asarray(scale) * r
        if R is not None:
            V = V @ R
        self.add(V + c, F, bone, color, W=None if W is None else np.repeat(np.atleast_2d(W), len(V), 0))

    def lathe(self, profile, c, bone, axis=(0, 0, 1), seg=20, color=GOLD, scale=(1, 1), up=(0, -1, 0), ribs=0, rib=0.0):
        """Turn [(radius, height)] about an axis through c; `scale` squashes the
        section, `ribs` flutes it."""
        R = frame_of(axis, up)
        a = np.arange(seg) / seg * 2 * np.pi
        V, F = [], []
        k = 1 + rib * np.abs(np.cos(a * ribs / 2)) if ribs else np.ones(seg)
        for r, z in profile:
            V.append(np.stack([np.cos(a) * r * k * scale[0], np.sin(a) * r * k * scale[1], np.full(seg, z)], 1))
        V = np.concatenate(V) @ R + np.asarray(c)
        for i in range(len(profile) - 1):
            for j in range(seg):
                q = (j + 1) % seg
                A, B = i * seg, (i + 1) * seg
                F += [[A + j, A + q, B + q], [A + j, B + q, B + j]]
        self.add(V, F, bone, color)

    def gem(self, c, n, w, h, bone, color=RUBY, up=(0, 0, 1), bezel=True, d=0.45, W=None):
        """A cabochon in a gold bezel, on a surface facing n."""
        R = frame_of(n, up)
        k = 8
        a = np.arange(k) / k * 2 * np.pi
        V, F = [], []
        for r, z in ((1.0, 0.0), (0.72, 0.8)):
            V.append(np.stack([np.cos(a) * r * w, np.sin(a) * r * h, np.full(k, z * w * d * 2)], 1))
        V = np.concatenate(V + [np.array([[0, 0, w * d * 2]])])
        for j in range(k):
            q = (j + 1) % k
            F += [[j, q, k + q], [j, k + q, k + j], [k + j, k + q, 2 * k]]
        self.add(V @ R + c, F, bone, color, W=None if W is None else np.repeat(np.atleast_2d(W), len(V), 0))
        if bezel:
            t = np.arange(10) / 10 * 2 * np.pi
            P = np.stack([np.cos(t) * w * 1.14, np.sin(t) * h * (1 + 0.14 * w / h), np.full(10, w * 0.12)], 1) @ R + c
            self.tube(P, w * 0.2, bone, seg=4, closed=True, W=None if W is None else np.repeat(np.atleast_2d(W), 10, 0))

    def leaf(self, c, n, w, h, bone, up=(0, 0, 1), gem=None, curl=0.25, thick=None, kind='leaf', beads=True, W=None):
        """A pointed plate in relief: raised rim, sunk field, central rib and
        stone. `c` is the middle of its foot; it stands along `up`."""
        R = frame_of(n, up)
        thick = thick or w * 0.10
        m = 11
        t = np.linspace(0, 1, m)
        if kind == 'leaf':
            half = np.sin(np.pi * np.clip(t * 0.86 + 0.14, 0, 1)) ** 0.72 * (1 - 0.25 * smooth(0.55, 1, t))
        elif kind == 'flame':
            half = np.sin(np.pi * (t * 0.8 + 0.2)) ** 0.8 * (1 - 0.55 * t) * 1.25
        else:           # a round-headed plate
            half = np.minimum(1, 0.85 + 0.25 * np.sin(np.pi * t)) * np.sqrt(np.clip(1 - np.clip((t - 0.62) / 0.38, 0, 1) ** 2, 0, 1))
        half[-1] = 0.0
        rows = []
        # Across: edge, rim top, rim inner, field, rib, and back again.
        xs = np.array([-1.0, -0.92, -0.74, -0.3, 0, 0.3, 0.74, 0.92, 1.0])
        zs = np.array([0, 1.0, 0.35, 0.28, 0.65, 0.28, 0.35, 1.0, 0])
        q = len(xs)
        for i, u in enumerate(t):
            e = smooth(1.0, 0.86, u) * 0.6 + 0.4
            rows.append(np.stack([xs * half[i] * w / 2, np.full(q, u * h), zs * thick * e - curl * h * u * u * 0.5 + 0 * xs], 1))
        V = np.concatenate(rows)
        F = []
        for i in range(m - 1):
            for k in range(q - 1):
                a = i * q + k
                F += [[a, a + 1, a + q + 1], [a, a + q + 1, a + q]]
        self.add(V @ R + c, F, bone, W=None if W is None else np.repeat(np.atleast_2d(W), len(V), 0))
        at = lambda x, y, z: np.array([x, y, z]) @ R + c  # noqa: E731
        if gem is not None:
            y = h * 0.42
            self.gem(at(0, y, thick * 0.35 - curl * h * 0.42 ** 2 * 0.5), n, w * 0.15, w * 0.2, bone, gem, up=up, W=W)
        if beads:
            for i in range(1, m - 1):
                for d in (-1, 1):
                    self.ball(at(d * half[i] * w / 2 * 1.02, t[i] * h, thick * 0.4 - curl * h * t[i] ** 2 * 0.5), w * 0.036, bone, rings=3, segs=5, W=W)

    # -- worn pieces -----------------------------------------------------------------
    def bangle(self, ring, axis, bone, width, thick, style='plain', gem=RUBY, front=None):
        """A band round a limb. `ring`: surface points round it."""
        P = np.asarray(ring, float)
        c = P.mean(0)
        N = unit(P - c)
        w, t = width / 2, thick
        if style == 'plain':
            pr = [(0, -w), (t * 0.8, -w * 0.7), (t, 0), (t * 0.8, w * 0.7), (0, w)]
        else:        # rolled edges and a domed middle
            pr = [(0, -w), (t * 1.15, -w * 0.9), (t * 0.55, -w * 0.68), (t * 0.9, 0), (t * 0.55, w * 0.68), (t * 1.15, w * 0.9), (0, w)]
        self.sweep(P, pr, bone, N)
        if style == 'jewelled':
            ax = unit(axis)
            L = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1).sum()
            k = max(6, int(L / (width * 0.62)))
            idx = (np.arange(k) / k * len(P)).astype(int)
            for j, i in enumerate(idx):
                if j % 2 == 0:
                    self.gem(P[i] + N[i] * t * 0.75, N[i], width * 0.13, width * 0.17, bone, gem, up=ax)
                else:
                    self.ball(P[i] + N[i] * t * 0.9, width * 0.07, bone, rings=3, segs=6)

    def beads(self, path, r, bone, gap=2.1, color=GOLD, W=None, every=None, alt=None):
        """Beads spaced along a path; every nth takes another colour and size."""
        P = np.asarray(path, float)
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        n = max(2, int(d[-1] / (r * gap)))
        s = (np.arange(n) + 0.5) / n * d[-1]
        for i, x in enumerate(s):
            p = np.array([np.interp(x, d, P[:, k]) for k in range(3)])
            w = None if W is None else np.array([np.interp(x, d, W[:, k]) for k in range(W.shape[1])])
            big = every and i % every == every // 2
            self.ball(p, r * (1.45 if big else 1), bone, alt if big and alt is not None else color, rings=4 if big else 3, segs=6, W=w)

    def mesh(self, bone_names):
        """Everything as one mesh with its weights."""
        V, F, C, N, W, o = [], [], [], [], [], 0
        bi = {b: i for i, b in enumerate(bone_names)}
        for p in self.pieces:
            V.append(p['V']); F.append(p['F'] + o); C.append(p['C']); N.append(p['N'])
            if p['W'] is not None:
                W.append(np.asarray(p['W']))
            else:
                w = np.zeros((len(p['V']), len(bone_names)))
                w[:, bi[p['bone']]] = 1
                W.append(w)
            o += len(p['V'])
        return dict(V=np.concatenate(V), F=np.concatenate(F), C=np.concatenate(C), N=np.concatenate(N), W=np.concatenate(W))


def signed_volume(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    return float((a * np.cross(b, c)).sum())
