"""What is seen when a mouth opens: two arches of teeth in their gums, and a
tongue. The base body's own are used only to say where these belong and how
they travel with the jaw.

Every piece: V, F (outward), N, UV on its own tile, and `kind` of upper, lower
or tongue. UV of a tooth runs neck to edge upward; the gums lie at the sheet's
right.
"""
import numpy as np

PI = np.pi
# Half an arch, middle to back, in millimetres: width, height of the crown, depth at the neck and at the edge.
UPPER = [(8.6, 10.2, 7.0, 1.8), (6.7, 9.0, 6.4, 1.8), (7.6, 9.9, 7.8, 3.0), (7.0, 8.0, 9.0, 7.0), (6.8, 7.4, 9.0, 7.6), (10.0, 6.8, 11.0, 9.6)]
LOWER = [(5.3, 8.6, 6.0, 1.6), (5.8, 8.8, 6.2, 1.7), (6.8, 9.8, 7.4, 2.8), (7.0, 8.2, 7.6, 6.2), (7.1, 7.6, 8.0, 7.0), (11.0, 7.0, 10.0, 9.0)]


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Arch:
    """The curve the teeth stand on: half an ellipse, open to the back."""

    def __init__(self, P):
        self.y0 = np.quantile(P[:, 1], 0.004)
        back = P[P[:, 1] > np.quantile(P[:, 1], 0.7)]
        self.w = np.abs(back[:, 0]).max() * 0.90
        self.d = (P[:, 1].max() - self.y0) * 0.86
        a = np.linspace(0, PI / 2, 200)
        c = np.stack([self.w * np.sin(a), self.y0 + self.d * (1 - np.cos(a))], 1)
        self.c, self.s = c, np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]

    def at(self, s):
        """Point, and the outward way, s metres round from the middle (either side)."""
        a = np.abs(s)
        p = np.stack([np.interp(a, self.s, self.c[:, 0]) * np.sign(s + 1e-12), np.interp(a, self.s, self.c[:, 1])], -1)
        e = 0.0006
        q = np.stack([np.interp(a + e, self.s, self.c[:, 0]), np.interp(a + e, self.s, self.c[:, 1])], -1) - np.stack([np.interp(a - e, self.s, self.c[:, 0]), np.interp(a - e, self.s, self.c[:, 1])], -1)
        t = unit(q)
        return p, np.stack([t[..., 1] * np.sign(s + 1e-12), -t[..., 0]], -1)


def tooth(w, h, neck, edge, up, molar, rng):
    """One crown about its own axis: x across, y inward, z from neck (0) to edge."""
    seg = 10
    a = np.arange(seg) / seg * 2 * PI + PI / seg
    n = 3.0 if molar else 2.5
    ring = np.stack([np.sign(np.cos(a)) * np.abs(np.cos(a)) ** (2 / n), np.sign(np.sin(a)) * np.abs(np.sin(a)) ** (2 / n)], 1) / 2
    rows = []
    for t, kw in ((-0.18, 0.74), (0.16, 0.88), (0.62, 1.0), (0.92, 0.97 if not molar else 0.95), (1.0, 0.80 if not molar else 0.74)):
        dp = neck + (edge - neck) * smooth(0.05, 1.0, np.array(t))
        # The front is all but upright; it thins from behind.
        x = ring[:, 0] * w * kw
        y = ring[:, 1] * dp * (0.92 if t >= 0.99 else 1) + dp / 2 + (0.10 * h * (1 - t) ** 2 * 0.3 if not molar else 0)
        z = np.full(seg, h * t) + (-0.06 * h * np.abs(ring[:, 0] * 2) ** 3 if t > 0.9 and not molar else 0)
        rows.append(np.stack([x, y, z], 1))
    V = np.concatenate([*rows, [[0, rows[-1][:, 1].mean(), h * (0.97 if molar else 1.0)]]])
    F = []
    for r in range(4):
        for k in range(seg):
            i, j = r * seg + k, r * seg + (k + 1) % seg
            F += [[i, j, j + seg], [i, j + seg, i + seg]]
    F += [[4 * seg + k, 4 * seg + (k + 1) % seg, 5 * seg] for k in range(seg)]
    t = np.clip(V[:, 2] / h, 0, 1)
    UV = np.stack([0.03 + 0.58 * (V[:, 0] / w + 0.5), 0.04 + 0.92 * t], 1)
    return V, np.array(F), UV


def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for i in range(3):
        np.add.at(N, F[:, i], n)
    return unit(N)


def arch(P, sizes, up, lips, s, fangs=0.0, seed=1):
    """Teeth and gum in place of the teeth P (their points)."""
    A, rng, out = Arch(P), np.random.default_rng(seed), []
    k = 0.001 * s * A.s[-1] / (0.001 * s * sum(t[0] for t in sizes)) * 0.94 if sizes else 0
    z = lambda p: P[np.argsort(np.linalg.norm(P[:, :2] - p, axis=1))[:40], 2]  # noqa: E731
    at, necks = 0.0, []
    k = min(k, 0.00118 * s)
    for i, (w, h, neck, edge) in enumerate(sizes):
        w, h, neck, edge = w * k, h * 0.001 * s, neck * 0.001 * s * 0.8, edge * 0.001 * s * 0.8
        for d in (-1, 1):
            sat = d * (at + w / 2)
            p, o = A.at(np.array(sat))
            tip = z(p).min() if up else z(p).max()
            long = 1.0 + (fangs if i == 2 else 0)
            V, F, UV = tooth(w * 0.985, h * long, neck, edge, up, i > 2, rng)
            tip += -h * (long - 1) * (1 if up else -1) + rng.uniform(-0.2, 0.2) * 0.001 * s
            if i == 1 and up:
                tip += 0.0005 * s
            lean = rng.uniform(-0.03, 0.03)
            x, y, zz = V[:, 0] + V[:, 2] * lean, V[:, 1], (V[:, 2] - h * long)
            side = np.array([-o[1], o[0]])
            G = np.stack([p[0] + side[0] * x - o[0] * y, p[1] + side[1] * x - o[1] * y, (tip - zz) if up else (tip + zz)], 1)
            N = normals(G, F)
            if (N * (G - G.mean(0))).sum() < 0:
                F = F[:, ::-1]; N = -N
            out.append((G, F, N, UV))
            necks.append((sat, tip + h * long if up else tip - h * long))
        at += w
    # The gum: a roll along the necks, drawn up between one tooth and the next.
    necks.sort()
    S, Z = np.array([q[0] for q in necks]), np.array([q[1] for q in necks])
    u = np.linspace(-at, at, 73)
    pt, o = A.at(u)
    base = np.interp(u, S, Z)
    gap = np.min(np.abs(u[:, None] - S[None]), 1) / (at / len(sizes) / 2)
    q = 1 if up else -1
    prof = [(0.4, -0.4 - 1.5, 0), (0.95, 0.9, 1), (1.5, 3.2, 0), (0.8, 8.0, 0), (-9.5, 9.0, 0), (-9.0, 0.8, 0), (-7.0, -0.8, 0)]
    R = []
    for off, h, scal in prof:
        dz = h - (1.7 * np.clip(gap, 0, 1.1) ** 2 if h < 1.5 else 0)
        R.append(np.concatenate([pt + o * (off * 0.001 * s), (base + q * dz * 0.001 * s)[:, None]], 1))
    G = np.stack(R, 1)
    n, m = G.shape[:2]
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
    a = (i * m + j).ravel()
    F = np.concatenate([np.stack([a, a + 1, a + m + 1], 1), np.stack([a, a + m + 1, a + m], 1)])
    V = G.reshape(-1, 3)
    N = normals(V, F)
    front = N[(n // 2) * m + 2]
    if front[1] > 0:
        F = F[:, ::-1]; N = -N
    UV = np.stack([np.full(len(V), 0.68) + 0.28 * np.tile(np.linspace(0, 1, m), n), np.repeat((np.linspace(0, 6, n)) % 1 * 0.9 + 0.05, m)], 1)
    out.append((V, F, N, UV))
    return out


def tongue(P, low, s):
    """A tongue lying behind the lower teeth. low: points of those teeth."""
    front, edge = np.quantile(low[:, 1], 0.004), None
    mid = low[(np.abs(low[:, 0]) < 0.008 * s) & (low[:, 1] < front + 0.010 * s)]
    edge = mid[:, 2].max()
    y0, y1 = front + 0.0095 * s, min(P[:, 1].max(), front + 0.068 * s)      # tip, root
    n, m = 18, 16
    t = np.linspace(0, 1, n)                                                    # 0 root, 1 tip
    y = y1 + (y0 - y1) * t
    top = edge + s * 0.001 * np.interp(t, [0, 0.3, 0.6, 0.85, 1], [2.0, 3.0, 1.0, -1.6, -3.4])
    half = s * 0.001 * np.interp(t, [0, 0.35, 0.7, 0.88, 0.96, 1], [19, 20, 17.5, 12.5, 7.5, 1.2])
    half = np.minimum(half, np.abs(low[:, 0]).max() * 0.80)
    thick = s * 0.001 * np.interp(t, [0, 0.5, 0.85, 1], [13, 11, 6.0, 1.6])
    a = np.arange(m) / m * 2 * PI
    V = np.zeros((n, m, 3))
    for i in range(n):
        c, q = np.cos(a), np.sin(a)
        x = half[i] * np.sign(c) * np.abs(c) ** 0.8
        up = q > 0
        z = np.where(up, np.abs(q) ** 0.75 * thick[i] * 0.42, -np.abs(q) * thick[i] * 0.58)
        # A furrow down the middle, and the edges a little raised.
        z = z - up * np.exp(-(x / (0.0030 * s)) ** 2) * 0.0016 * s * smooth(0.0, 0.25, t[i]) * smooth(1.0, 0.86, t[i])
        V[i] = np.stack([x, np.full(m, y[i]), top[i] - thick[i] * 0.42 + z], 1)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m), indexing='ij')
    A, B, C, D = (i * m + j).ravel(), (i * m + (j + 1) % m).ravel(), ((i + 1) * m + (j + 1) % m).ravel(), ((i + 1) * m + j).ravel()
    F = np.concatenate([np.stack([A, B, C], 1), np.stack([A, C, D], 1)])
    V = np.concatenate([V.reshape(-1, 3), [V[-1].mean(0) - [0, 0.0006 * s, 0]]])
    F = np.concatenate([F, [[(n - 1) * m + k, (n - 1) * m + (k + 1) % m, n * m] for k in range(m)]])
    N = normals(V, F)
    if (N * (V - V.mean(0))).sum() < 0:
        F = F[:, ::-1]; N = -N
    along = np.r_[np.repeat(t, m), 1]
    x = V[:, 0] / (np.abs(V[:, 0]).max() * 2.1) + 0.5
    under = N[:, 2] < -0.25
    UV = np.stack([np.where(under, 0.93 + 0.0 * x, 0.04 + 0.84 * x), 0.03 + 0.94 * along], 1)
    return V, F, N, UV, along


def sheet_teeth(n):
    """Enamel to the left (neck at the foot), gum to the right. sRGB."""
    rng = np.random.default_rng(2)
    v = np.linspace(1, 0, n)[:, None]
    neck, body, edge = np.array([0.80, 0.71, 0.56]), np.array([0.90, 0.86, 0.77]), np.array([0.80, 0.80, 0.77])
    c = neck + (body - neck) * smooth(0.02, 0.30, v)
    c = c + (edge - c) * (0.7 * smooth(0.80, 1.0, v))
    im = np.repeat(c[:, None], n, 1).reshape(n, n, 3) * (1 + 0.025 * rng.normal(size=(1, n, 1)))
    g = int(n * 0.66)
    from scipy import ndimage
    k = ndimage.gaussian_filter(rng.normal(size=(n, n - g)), 2.0)
    im[:, g:] = np.array([0.70, 0.36, 0.36]) * (1 + 0.5 * k)[..., None]
    return np.clip(im, 0, 1)


def sheet_tongue(n):
    from scipy import ndimage
    rng = np.random.default_rng(4)
    y, x = np.mgrid[0:n, 0:n] / n
    v = 1 - y
    c = np.array([0.74, 0.40, 0.40]) + (np.array([0.80, 0.46, 0.45]) - np.array([0.74, 0.40, 0.40])) * smooth(0.6, 1, v)[..., None]
    grain = rng.random((n, n))
    grain = ndimage.gaussian_filter(grain, 0.7) - ndimage.gaussian_filter(grain, 2.2)
    c = c * (1 + 0.9 * grain)[..., None]
    coat = np.exp(-((x - 0.46) / 0.20) ** 2) * smooth(1.0, 0.45, v)
    c = c + (np.array([0.80, 0.60, 0.57]) - c) * (0.45 * coat)[..., None]
    c = c * (1 - 0.35 * np.exp(-((x - 0.46) / 0.018) ** 2))[..., None]
    c[:, int(n * 0.9):] = [0.66, 0.30, 0.32]
    return np.clip(c, 0, 1)


def moves(P, D):
    """How a rigid part travels: the best affine map through its points."""
    X = np.c_[P, np.ones(len(P))]
    M, *_ = np.linalg.lstsq(X, D, rcond=None)
    return lambda V: np.c_[V, np.ones(len(V))] @ M


def parts(B, face, fangs=0.0):
    """[(tile, V, F, N, UV, W, shapes)] for the body B; face: shape -> the scan's own shapes."""
    s = B.s
    ids = np.unique(B.tris['Teeth'])
    P, J = B.V[ids], B.shapes['jawOpen'][ids]
    g = np.linalg.norm(J, axis=1)
    lo = g > g.max() * 0.5
    U, L = P[~lo], P[lo]
    tid = np.unique(B.tris['Tongue'])
    head = B.W[ids].mean(0)
    shape = lambda idx, V: {k: moves(B.V[idx], sum(w * B.shapes[q][idx] for q, w in v.items() if q in B.shapes) + np.zeros((len(idx), 3)))(V) for k, v in face.items()}  # noqa: E731
    out = []
    for up, Q, idx, sizes in ((True, U, ids[~lo], UPPER), (False, L, ids[lo], LOWER)):
        for V, F, N, UV in arch(Q, sizes, up, B.lips, s, fangs, 1 + up):
            D = shape(idx, V)
            D['tip'] = np.zeros_like(V)
            out.append(('Teeth', V, F, N, UV, np.repeat(head[None], len(V), 0), D))
    V, F, N, UV, t = tongue(B.V[tid], L, s)
    D = shape(ids[lo], V)            # it rides on the jaw
    mm = 0.001 * s
    D['aa'] = D['aa'] + np.c_[0 * t, 0 * t, -2.0 * mm * smooth(0.3, 0.8, t)]
    D['ee'] = D['ee'] + np.c_[0 * t, -1.0 * mm * t, 4.0 * mm * np.exp(-((t - 0.62) / 0.22) ** 2)]
    D['ou'] = D['ou'] + np.c_[0 * t, 5.0 * mm * t, 2.5 * mm * np.exp(-((t - 0.25) / 0.25) ** 2)]
    D['tip'] = np.c_[-0.12 * V[:, 0] * smooth(0.6, 1, t), 1.5 * mm * smooth(0.5, 1, t), 8.0 * mm * smooth(0.45, 0.95, t)]
    out.append(('Tongue', V, F, N, UV, np.repeat(head[None], len(V), 0), D))
    return out
