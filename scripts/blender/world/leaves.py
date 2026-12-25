"""Sprays of scanned leaves (Poly Haven, CC0; scripts/photos.mjs).

Single leaves, fronds, blades and flowers are cut from the scans and laid one
over another along a twig, each a little turned and tilted, each throwing its
shade on those beneath. What comes out is a card for the leaf sheet: colour
(linear), normal, how much light passes through, and shape, all bottom row first.
"""
import os

import numpy as np
from PIL import Image
from scipy import ndimage

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '.cache', 'world', 'photo', 'leaf')
PI = np.pi
_scan, _cut = {}, {}

lerp = lambda a, b, t: a + (b - a) * t  # noqa: E731
linear = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)  # noqa: E731


def scan(name):
    if name not in _scan:
        f = lambda k: next(os.path.join(SRC, f'{name}_{k}.{e}') for e in ('png', 'jpg') if os.path.exists(os.path.join(SRC, f'{name}_{k}.{e}')))  # noqa: E731
        a = np.asarray(Image.open(f('alpha')).convert('L').resize((2048, 2048))) / 255.0
        c = linear(np.asarray(Image.open(f('diff')).convert('RGB').resize((2048, 2048))) / 255.0)
        n = np.asarray(Image.open(f('nor')).convert('RGB').resize((2048, 2048))) / 255.0 * 2 - 1
        _scan[name] = np.dstack([c, a, n]).astype(np.float32)
    return _scan[name]


# Where each piece lies in its scan, in 320ths: x0, y0, x1, y1, and which way it
# points there (degrees clockwise from up).
PIECES = dict(
    long=('island_tree_01', [(3, 6, 47, 132, 0), (50, 6, 110, 128, 0), (163, 10, 210, 118, 0), (220, 6, 264, 134, 0), (3, 198, 60, 318, 0), (66, 184, 117, 318, 0), (134, 190, 182, 318, 0)]),
    sere=('island_tree_01', [(113, 8, 157, 116, 0), (220, 6, 264, 134, 0)]),
    oval=('periwinkle_plant', [(100, 252, 197, 312, 62), (195, 250, 282, 312, 58), (173, 204, 240, 246, 80), (62, 35, 120, 66, 95), (44, 68, 82, 130, 15)]),
    frond=('jacaranda_tree', [(50, 6, 318, 152, 82), (76, 186, 320, 318, -84), (0, 100, 138, 224, 68)]),
    fern=('fern_02', [(24, 34, 78, 300, 0), (98, 8, 146, 244, 0), (228, 34, 272, 292, 0), (170, 8, 212, 152, 0), (164, 164, 202, 306, 0)]),
    strip=('grass_medium_02', [(294, 60, 312, 312, 0), (112, 72, 132, 232, 0), (212, 70, 226, 286, 0), (46, 82, 62, 262, 0)]),
    straw=('grass_medium_02', [(252, 80, 274, 200, 0), (146, 10, 200, 242, 0)]),
    tuft=('grass_bermuda_01', [(12, 130, 60, 176, 0), (84, 126, 146, 176, 0), (170, 112, 226, 178, 0), (14, 214, 46, 318, 0), (68, 200, 118, 318, 0), (134, 216, 192, 318, 0), (218, 204, 270, 318, 0)]),
    dock=('weed_plant_02', [(44, 156, 216, 250, -105), (108, 242, 294, 316, -98), (240, 50, 314, 168, 0)]),
    heart=('shrub_01', [(136, 0, 222, 122, 0), (234, 38, 286, 122, 0), (62, 126, 154, 254, 0), (224, 124, 300, 236, 0)]),
    pink=('periwinkle_plant', [(90, 76, 168, 156, 0), (254, 188, 310, 248, 0)]),
    yellow=('celandine_01', [(20, 262, 62, 308, 0), (88, 234, 132, 280, 0), (144, 260, 182, 296, 0)]),
    clock=('dandelion_01', [(186, 4, 250, 82, 0), (260, 6, 318, 80, 0)]),
)


def piece(kind, i):
    """One cut leaf, upright, its stem at the foot: (h, w, 7)."""
    name, boxes = PIECES[kind]
    i %= len(boxes)
    if (kind, i) not in _cut:
        x0, y0, x1, y1, ang = boxes[i]
        s = 2048 / 320
        c = scan(name)[int(y0 * s):int(y1 * s), int(x0 * s):int(x1 * s)].copy()
        # Only the leaf itself: scraps that hang on by a thread are cut away.
        # What was never photographed is black there: none of it is leaf.
        c[..., 3] *= ndimage.binary_erosion(c[..., :3].max(-1) > 0.012, iterations=1)
        solid = c[..., 3] > 0.5
        thin = kind in ('frond', 'fern', 'strip', 'straw', 'tuft')
        core = ndimage.binary_opening(solid, iterations=1 if thin else 12 if kind == 'heart' else 5) if kind not in ('frond', 'tuft', 'fern') else solid
        lab, n = ndimage.label(ndimage.binary_dilation(core, iterations=3))
        if n > 1:
            big = 1 + np.argmax(ndimage.sum(core, lab, range(1, n + 1)))
            core &= lab == big
        c[..., 3] *= ndimage.gaussian_filter(ndimage.binary_dilation(core, iterations=1).astype(float), 0.7)
        if ang:
            c = turn(c, -ang)
        ys, xs = np.nonzero(c[..., 3] > 0.3)
        c = c[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        # Colour carried out past the edge, so nothing dark bleeds in.
        j = ndimage.distance_transform_edt(c[..., 3] < 0.8, return_distances=False, return_indices=True)
        c[..., :3] = c[j[0], j[1], :3]
        _cut[(kind, i)] = c
    return _cut[(kind, i)]


def turn(c, deg):
    """Turned clockwise by deg, relief and all."""
    q = ndimage.rotate(c, -deg, order=1, reshape=True)
    t = np.radians(deg)
    x, y = q[..., 4].copy(), q[..., 5].copy()
    q[..., 4], q[..., 5] = x * np.cos(t) + y * np.sin(t), -x * np.sin(t) + y * np.cos(t)
    return q


class Card:
    """A picture w by h pixels showing mw by mh metres; the middle of its foot is (0, 0)."""

    def __init__(self, w, h, mw=1.0, mh=1.0, seed=1, over=2):
        self.o, self.w, self.h = over, w, h
        self.k = w * over / mw
        self.mw = mw
        self.C = np.zeros((h * over, w * over, 3)); self.A = np.zeros((h * over, w * over)); self.N = np.zeros((h * over, w * over, 3)); self.N[..., 2] = 1
        self.G = np.zeros((h * over, w * over))
        self.r = np.random.default_rng(seed)

    def lay(self, c, x, y, ang, size, squash=1.0, tone=(1, 1, 1), lean=(0, 0), thin=0.8, shade=0.55, cx=None):
        """Lay piece c with its foot at (x, y), pointing ang (radians clockwise from up), `size` metres long."""
        s = size * self.k / c.shape[0]
        q = ndimage.zoom(ndimage.gaussian_filter(c, (max(0, 0.35 / s - 0.35),) * 2 + (0,)) if s < 0.6 else c, (s, s * squash, 1), order=1)
        if min(q.shape[:2]) < 2:
            return
        H, W = q.shape[:2]
        foot = np.array([0.0, H / 2])                           # from the middle, up
        q = turn(q, np.degrees(ang))
        px = x * self.k + self.C.shape[1] / 2 + np.sin(ang) * foot[1]
        py = self.C.shape[0] - y * self.k - np.cos(ang) * foot[1]
        y0, x0 = int(round(py - q.shape[0] / 2)), int(round(px - q.shape[1] / 2))
        a, b = max(0, y0), max(0, x0)
        e, f = min(self.C.shape[0], y0 + q.shape[0]), min(self.C.shape[1], x0 + q.shape[1])
        if e - a < 2 or f - b < 2:
            return
        q = q[a - y0:e - y0, b - x0:f - x0]
        al = np.clip(q[..., 3], 0, 1)
        # Its shade on what lies beneath, a little down and to the side.
        m = int(0.03 * self.k)
        sa, sb, se, sf = max(0, a - m), max(0, b - m), min(self.C.shape[0], e + m), min(self.C.shape[1], f + m)
        sh = np.zeros((se - sa, sf - sb)); sh[a - sa:e - sa, b - sb:f - sb] = al
        sh = ndimage.shift(ndimage.gaussian_filter(sh, 0.010 * self.k), (0.012 * self.k, 0.004 * self.k), order=1)
        self.C[sa:se, sb:sf] *= (1 - shade * sh)[..., None]
        al = al[..., None]
        n = q[..., 4:7] + [lean[0], lean[1], 0]
        self.C[a:e, b:f] = self.C[a:e, b:f] * (1 - al) + q[..., :3] * np.asarray(tone) * al
        self.N[a:e, b:f] = self.N[a:e, b:f] * (1 - al) + n * al
        self.G[a:e, b:f] = self.G[a:e, b:f] * (1 - al[..., 0]) + thin * al[..., 0]
        self.A[a:e, b:f] = 1 - (1 - self.A[a:e, b:f]) * (1 - al[..., 0])

    def stick(self, P, r0, r1, col=(0.075, 0.048, 0.028)):
        """A twig through points P (metres)."""
        P = np.asarray(P, float)
        yy, xx = np.mgrid[0:self.C.shape[0], 0:self.C.shape[1]]
        X, Y = (xx - self.C.shape[1] / 2) / self.k, (self.C.shape[0] - yy) / self.k
        for i in range(len(P) - 1):
            a, b = P[i], P[i + 1]
            d = b - a; L = d @ d + 1e-9
            t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1]) / L, 0, 1)
            r = lerp(r0, r1, (i + t) / (len(P) - 1))
            u = np.hypot(X - a[0] - d[0] * t, Y - a[1] - d[1] * t) / r
            al = np.clip((1 - u) * r * self.k + 0.5, 0, 1)
            lit = 0.55 + 0.6 * np.sqrt(np.clip(1 - u * u, 0, 1))
            grain = 0.85 + 0.3 * self.r.random(self.A.shape)
            self.C = self.C * (1 - al[..., None]) + (np.asarray(col)[None, None] * (lit * grain)[..., None]) * al[..., None]
            self.G *= 1 - al
            self.A = 1 - (1 - self.A) * (1 - al)

    def done(self):
        o = self.o
        f = lambda q: q.reshape(self.h, o, self.w, o, -1).mean((1, 3))  # noqa: E731
        A = f(self.A)[..., 0]
        C = f(self.C) / np.maximum(A, 1e-3)[..., None]
        N = f(self.N); G = f(self.G)[..., 0] / np.maximum(A, 1e-3)
        i = ndimage.distance_transform_edt(A < 0.5, return_distances=False, return_indices=True)
        C, N, G = C[i[0], i[1]], N[i[0], i[1]], G[i[0], i[1]]
        N = N * [1, 1, 1] + [0, 0, 0.15]
        N /= np.linalg.norm(N, axis=-1, keepdims=True)
        # Thin things keep their body in the small sizes of the sheet.
        return np.clip(C, 0, 1)[::-1], N[::-1], np.clip(G, 0, 1)[::-1], np.clip(A * 1.15, 0, 1)[::-1]


def twigs(card, n, spread, r=0.010, seed=1):
    """A forking twig; returns where its leaves sit: (x, y, angle)."""
    R = card.r
    z = np.linspace(0, 0.86, 9)
    main = np.stack([0.035 * np.sin(z * 4 + R.random() * 6), z], 1); main[0, 0] = 0
    out, sticks = [], [(main, r, r * 0.35)]
    for i in range(3, 9):
        out.append((*main[i], R.uniform(-0.3, 0.3)))
    for k in range(n):
        t = 0.16 + 0.62 * k / max(1, n - 1)
        s = 1 if k % 2 else -1
        a = s * R.uniform(0.75, 1.05) * spread
        L = lerp(0.46, 0.26, t) * R.uniform(0.85, 1.1)
        p = np.array([np.interp(t, z, main[:, 0]), t])
        v = np.linspace(0, 1, 6)
        q = p + np.stack([np.sin(a - s * 0.35 * v) * L * v, np.cos(a - s * 0.35 * v) * L * v], 1)
        sticks.append((q, r * 0.55, r * 0.2))
        for j in (1, 2, 3, 4, 5):
            out.append((*q[j], a - s * 0.35 * v[j]))
    return out, sticks


def tinted(C, col, k=1.0):
    """The same leaf in another colour: its light and shade kept."""
    g = C[..., :3] @ np.array([0.3, 0.6, 0.1])
    q = C.copy()
    q[..., :3] = lerp(C[..., :3], (g / max(1e-3, np.median(g[C[..., 3] > 0.5])))[..., None] * np.asarray(col), k)
    return q


def spray(kind, w, h, seed=3):
    c = Card(w, h, 1.2, 1.2, seed=seed)
    R = c.r
    pts, sticks = twigs(c, *dict(ashoka=(6, 0.95), banyan=(5, 1.0), silver=(6, 1.0), golden=(6, 1.0), simshapa=(7, 1.0))[kind])
    for P, a, b in sticks:
        c.stick(P, a, b, (0.16, 0.14, 0.13) if kind == 'silver' else (0.075, 0.048, 0.028))
    jobs = []
    for x, y, a in pts:
        for s in ((-1, 1) if kind == 'simshapa' else (-1, 1, 0)):
            jobs.append((x, y, a + s * R.uniform(0.5, 1.15) + R.uniform(-0.2, 0.2)))
    R.shuffle(jobs)
    # The hindmost lie in shade; the last laid catch the light.
    for i, (x, y, a) in enumerate(jobs):
        u = i / len(jobs)
        tone = lerp(0.42, 1.12, u ** 0.8) * R.uniform(0.85, 1.12) * np.array([R.uniform(0.92, 1.10), 1, R.uniform(0.85, 1.05)])
        lean = (R.uniform(-0.45, 0.45), R.uniform(-0.45, 0.30))
        sq = R.uniform(0.55, 1.0)
        if kind == 'ashoka':
            old = R.random() < 0.05
            c.lay(piece('sere' if old else 'long', R.integers(9)), x, y, a, R.uniform(0.17, 0.25), sq * 0.72, tone * (0.80, 1.0, 0.75), lean)
        elif kind == 'banyan':
            q = piece('oval', R.integers(5)) if R.random() < 0.8 else piece('long', 1)
            c.lay(q, x, y, a, R.uniform(0.14, 0.20), min(1, sq * 1.15) * 1.2, tone * 0.95, lean)
        elif kind == 'simshapa':
            c.lay(piece('frond', R.integers(3)), x, y, a, R.uniform(0.20, 0.30), sq, tone * (0.80, 1.0, 0.72), lean, shade=0.4)
        else:
            col = (0.50, 0.55, 0.64) if kind == 'silver' else (0.62, 0.36, 0.055)
            c.lay(tinted(piece('oval', R.integers(5)), col), x, y, a, R.uniform(0.12, 0.17), sq * 1.1, tone, lean, thin=0.35)
    if kind in ('silver', 'golden'):
        for x, y, a in pts[::3 if kind == 'silver' else 5]:
            f = piece('yellow', R.integers(3)) if kind == 'silver' else tinted(piece('pink', R.integers(2)), (0.80, 0.74, 0.58))
            c.lay(f, x + R.uniform(-0.05, 0.05), y - 0.05, R.uniform(0, 6), 0.10, 1, (1, 1, 1), (0, 0), shade=0.5)
    return c.done()


def blossom(w, h):
    """Aśoka in flower: round heads, orange as they open and scarlet as they age, over a few leaves."""
    c = Card(w, h, 1.06, 1.06, seed=11); R = c.r
    c.stick([(0, 0), (0.02, 0.35), (0, 0.7)], 0.011, 0.006)
    for i in range(10):
        s = 1 if i % 2 else -1
        c.lay(piece('long', i), 0, 0.08 + 0.05 * i, s * R.uniform(0.7, 1.5), R.uniform(0.28, 0.38), 0.6, np.array((0.8, 1, 0.75)) * R.uniform(0.6, 0.95), (R.uniform(-0.3, 0.3), 0))
    for cx, cy, rad in ((-0.24, 0.42, 0.17), (0.25, 0.38, 0.18), (0.02, 0.25, 0.13), (0.0, 0.66, 0.22)):
        n = int(250 * (rad / 0.2) ** 2)
        for i in range(n):
            u = i / n
            q = R.normal(size=3); q /= np.linalg.norm(q)
            d = rad * lerp(1.0, 0.72, u)
            z = abs(q[2])
            k = R.random()
            col = (0.80, 0.115, 0.018) if k < 0.45 else (0.86, 0.25, 0.022) if k < 0.85 else (0.52, 0.045, 0.02)
            up = lerp(0.35, 1.05, u) * lerp(0.7, 1.1, (q[1] + 1) / 2)
            f = tinted(piece('pink', R.integers(2)), col)
            c.lay(f, cx + q[0] * d, cy + q[1] * d - 0.02, R.uniform(0, 6.28), R.uniform(0.040, 0.056), lerp(0.5, 1, z), np.array((1, 1, 1)) * up, (q[0] * 0.8, q[1] * 0.8), shade=0.35)
    return c.done()


def palm(w, h):
    """A palm frond lying along the card, 4 m by 1, stem to the left."""
    c = Card(h, w, 1.0, 4.0, seed=5, over=2); R = c.r      # drawn standing, then laid down
    for i in range(170):
        t = i / 170
        s = 1 if i % 2 else -1
        y = 0.16 + t * 3.66
        L = 0.52 * np.sin(PI * min(1, t * 0.80 + 0.17)) ** 0.7 + 0.05
        a = s * lerp(1.15, 0.42, t) + R.uniform(-0.09, 0.09)
        g = lerp(0.62, 1.05, R.random())
        q = piece('strip', R.integers(4)) if R.random() < 0.95 else piece('straw', 0)
        c.lay(q, 0, y, a, L * R.uniform(0.95, 1.12), 0.055 * L / 0.5 / (q.shape[1] / q.shape[0] * L), np.array((0.72, 1.0, 0.55)) * g, (s * 0.35, 0.1), shade=0.35, thin=0.7)
    c.stick([(0, 0), (0, 2), (0, 3.95)], 0.028, 0.005, (0.20, 0.20, 0.055))
    C, N, G, A = (q[::-1] for q in c.done())
    # Lay it down: the foot goes to the left.
    lie = lambda q: np.rot90(q, -1)  # noqa: E731
    C, N, G, A = lie(C), lie(N), lie(G), lie(A)
    N = np.stack([N[..., 1], -N[..., 0], N[..., 2]], -1)
    return C[::-1].copy(), N[::-1].copy(), G[::-1].copy(), A[::-1].copy()


def turf(w, h):
    """A thick tuft of meadow grass from the side, a metre wide and half as high."""
    c = Card(w, h, 1.0, h / w, seed=8); R = c.r
    n = 150
    for i in range(n):
        u = i / n
        x = np.clip(R.normal(0, 0.17), -0.42, 0.42)
        a = x * 1.5 + R.normal(0, 0.22)
        k = R.random()
        g = lerp(0.35, 1.05, u) * R.uniform(0.85, 1.15)
        size = R.uniform(0.24, 0.50) * (1 - 1.1 * abs(x)) * h / w * 2
        if k < 0.66:
            q = piece('strip', R.integers(4))
            c.lay(q, x, -0.02, a, size, 0.012 / (size * q.shape[1] / q.shape[0]), np.array((0.80, 1.0, 0.52)) * g, (R.uniform(-0.4, 0.4), 0.2), shade=0.3)
        elif k < 0.94:
            c.lay(piece('tuft', 3 + R.integers(4)), x, -0.03, a * 0.6, size * 0.95, 0.9, np.array((1.0, 1.1, 0.75)) * g * 1.25, (0, 0.2), shade=0.3)
        else:
            q = piece('straw', 1)
            c.lay(q, x, -0.02, a, size * 1.05, 0.5, np.array((0.9, 0.85, 0.7)) * g, (0, 0.2), shade=0.3)
    return c.done()


def herb(w, h):
    """Broad weeds of the wayside."""
    c = Card(w, h, 1.0, 1.0, seed=9); R = c.r
    for i in range(30):
        u = i / 30
        a = (1 if i % 2 else -1) * lerp(1.35, 0.1, u) + R.uniform(-0.2, 0.2)
        g = lerp(0.45, 1.05, u)
        q = piece('dock', R.integers(3)) if R.random() < 0.55 else piece('heart', R.integers(4))
        c.lay(q, R.uniform(-0.05, 0.05), lerp(0.0, 0.28, u) + R.uniform(0, 0.05), a, R.uniform(0.38, 0.55), R.uniform(0.5, 0.9), np.array((0.85, 1.0, 0.72)) * g, (a * 0.4, 0.2))
    return c.done()


def flowers(w, h):
    """Flowers of the field on their stalks, over a little grass."""
    c = Card(w, h, 1.0, 1.0, seed=12); R = c.r
    for i in range(46):
        x = R.normal(0, 0.16)
        c.lay(piece('tuft', 3 + R.integers(4)), x, -0.03, x * 1.4 + R.normal(0, 0.2), R.uniform(0.35, 0.65), 0.8, np.array((1.0, 1.1, 0.75)) * R.uniform(0.7, 1.3), (0, 0.2), shade=0.3)
    for i in range(13):
        x = R.uniform(-0.36, 0.36); y = R.uniform(0.45, 0.92)
        c.stick([(x * 0.35, 0), (x * 0.75, y * 0.5), (x, y)], 0.006, 0.004, (0.10, 0.14, 0.04))
        white = tinted(piece('pink', R.integers(2)), (0.72, 0.72, 0.66))
        q = white if i % 5 in (0, 2) else piece('yellow', R.integers(3)) if i % 5 in (1, 3) else tinted(piece('pink', R.integers(2)), (0.30, 0.13, 0.50))
        s = R.uniform(0.10, 0.15)
        c.lay(q, x, y - s / 2, R.uniform(-0.4, 0.4), s, R.uniform(0.7, 1), (1, 1, 1), (0, 0.5), shade=0.4)
    return c.done()


def fern(w, h):
    """One fern frond lying along the card, foot to the left."""
    q = np.dstack([piece('fern', 1)])
    c = Card(h, w, 1.0, w / h, seed=2)
    c.lay(q, 0, 0, 0, w / h * 0.98, 1.35 * (h / w) / (q.shape[1] / q.shape[0]) * 0.72, (0.95, 1.05, 0.85), (0, 0))
    C, N, G, A = (k[::-1] for k in c.done())
    lie = lambda k: np.rot90(k, -1)[::-1].copy()  # noqa: E731
    N = np.stack([N[..., 1], -N[..., 0], N[..., 2]], -1)
    return lie(C), lie(N), lie(G), lie(A)


CARDS = dict(
    ashoka=lambda: spray('ashoka', 512, 512), banyan=lambda: spray('banyan', 512, 512, 4), simshapa=lambda: spray('simshapa', 512, 512, 5),
    silver=lambda: spray('silver', 512, 512, 6), golden=lambda: spray('golden', 512, 512, 7), blossom=lambda: blossom(512, 512), palm=lambda: palm(1024, 256),
    turf=lambda: turf(512, 256), herb=lambda: herb(256, 256), flowers=lambda: flowers(256, 256), fern=lambda: fern(384, 128),
)


def make(name):
    return CARDS[name]()


if __name__ == '__main__':     # python leaves.py out_dir name: one card, for the sheet and to look at
    import sys
    C, N, G, A = make(sys.argv[2])
    np.savez(os.path.join(sys.argv[1], f'leaf_{sys.argv[2]}.npz'), C=C, N=N, G=G, A=A)
    s = np.where(C <= 0.0031308, C * 12.92, 1.055 * np.maximum(C, 1e-9) ** (1 / 2.4) - 0.055)
    Image.fromarray((np.dstack([s, A])[::-1].clip(0, 1) * 255).astype(np.uint8), 'RGBA').save(os.path.join(sys.argv[1], f'leaf_{sys.argv[2]}.png'))
