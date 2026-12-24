"""Hair and fur as strand cards: ribbons grown from the skin along a flow,
kept off the surface, wearing a texture of painted strands."""

import numpy as np
from core import unit, smooth, noise, srgb, mix


def draw(h, w, X, R, A, tone):
    """Hairs over one another: X (hair, row) pixel centres, R half widths, A cover."""
    C, S = np.zeros((h, w)), np.full((h, w), 0.7)
    row = np.arange(h)
    for x, r, a, k in zip(X, R, A, tone):
        reach = int(np.ceil(r.max())) + 1
        lo = np.floor(x).astype(int) - reach
        for d in range(2 * reach + 1):
            xi = lo + d
            ok = (xi >= 1) & (xi < w - 1)
            u = np.abs(xi + 0.5 - x)
            c = np.where(ok, np.clip(r + 0.5 - u, 0, 1) * a, 0)
            xi = np.clip(xi, 0, w - 1)
            S[row, xi] = S[row, xi] * (1 - c) + c * k * (1.08 - 0.30 * np.clip(u / (r + 0.5), 0, 1))
            C[row, xi] = 1 - (1 - C[row, xi]) * (1 - c)
    return C, S


def lock(h, w, hairs, points, rng, width=1.25, ragged=0.35, fade=0.06, wave=0.05, gather=0.75, grey=0.0):
    """One lock: hairs side by side at the root that draw together into a few
    points at the tip, as wet or oiled hair does. Row 0 is the tip."""
    s = 1 - (np.arange(h) + 0.5) / h
    cx = np.linspace(-0.62, 0.62, points) + rng.normal(0, 0.06, points) if points > 1 else np.array([rng.normal(0, 0.1)])
    cl = 1 - ragged * 0.55 * rng.random(points)
    ph, fr = rng.uniform(0, 6.28, points), rng.uniform(2.5, 5, points)
    # Close in the middle and few at the sides: a lock has no edge to be cut along.
    q = np.linspace(-1, 1, hairs)
    x0 = np.clip(0.95 * np.sign(q) * np.abs(q) ** 1.35 + rng.normal(0, 0.05, hairs), -0.95, 0.95)
    own = np.argmin(np.abs(x0[:, None] - cx[None] * 1.3), 1)
    X, R, A, tone = [], [], [], []
    for i in rng.permutation(hairs):
        k = own[i]
        L = cl[k] * (1 - ragged * 0.6 * rng.random() ** 1.6)
        c = gather * rng.uniform(0.75, 1.0) * smooth(0.05, 1.0, s) ** 1.1
        x = x0[i] * (1 - c) + cx[k] * c + wave * s * np.sin(fr[k] * s + ph[k]) + rng.normal(0, 0.025) * np.sin(s * rng.uniform(3, 9) + rng.uniform(0, 6))
        s0 = fade * rng.random()
        X.append(w * (0.5 + 0.47 * np.clip(x, -1, 1)))
        R.append(0.5 * width * rng.uniform(0.75, 1.3) * np.clip((L - s) / 0.30, 0.25, 1) ** 0.7)
        A.append(np.clip((L - s) / 0.05, 0, 1) * smooth(s0, s0 + fade + 1e-3, s))
        # Hairs of one point share its shade; a few catch the light.
        tone.append(2.4 if rng.random() < grey else np.clip(0.86 + 0.22 * np.sin(k * 2.4 + ph[0]) * 0.6 + rng.normal(0, 0.20), 0.45, 1.6))
    return draw(h, w, X, R, A, tone)


def whisker_patch(h, w, hairs, rng, width=1.3, length=0.42, grey=0.0):
    """A patch of skin's worth of short single hairs, each with its own root."""
    s = 1 - (np.arange(h) + 0.5) / h
    X, R, A, tone = [], [], [], []
    for i in range(hairs):
        s0 = 0.02 + (0.93 - length) * (i + rng.random()) / hairs
        L = length * rng.uniform(0.65, 1.15)
        u = np.clip((s - s0) / L, 0, 1)
        x0, lean, bend = rng.uniform(-0.75, 0.75), rng.normal(0, 0.22), rng.normal(0, 0.22)
        X.append(w * (0.5 + 0.47 * np.clip(x0 + lean * u + bend * u ** 2, -1, 1)))
        R.append(0.5 * width * rng.uniform(0.8, 1.25) * (1 - 0.65 * u ** 1.5))
        A.append(((s > s0) & (s < s0 + L)) * np.clip((s - s0) / 0.02, 0, 1) * np.clip((s0 + L - s) / 0.05, 0, 1))
        tone.append(2.6 if rng.random() < grey else np.clip(rng.normal(0.95, 0.28), 0.45, 1.7))
    order = rng.permutation(hairs)
    return draw(h, w, [X[i] for i in order], [R[i] for i in order], [A[i] for i in order], [tone[i] for i in order])


# The columns of the long sheet, from the mass of the hair to single stray hairs.
MASS, BREAK, THIN, STRAY = (0, 1, 2), (3, 4), (5, 6), (7,)


def tint(C, S, root, tip, power=(0.1, 0.95)):
    h, w = C.shape
    s = 1 - (np.arange(h) + 0.5) / h
    g = mix(srgb(root), srgb(tip), np.repeat(smooth(*power, s)[:, None], w, 1))
    return np.dstack([np.clip(g * S[..., None], 0, 1), C])


def strand_sheet(size, root, tip, seed=0, k=1, grey=0.0):
    """Eight columns of locks, roots in the last row: three thick, two broken
    up, two thin, one of stray hairs."""
    h, w = size
    rng = np.random.default_rng(seed)
    f = k ** 0.7
    kinds = [(95, 4), (85, 3), (90, 5), (42, 3), (34, 2), (17, 2), (12, 1), (5, 1)]
    out = []
    for i, (n, pts) in enumerate(kinds):
        dense = i in MASS
        out.append(lock(h, w // 8, int(n * f), pts, rng, width=1.35 if dense else 1.2, ragged=0.62 if dense else 0.55, fade=0.08 if dense else 0.14, wave=0.03 if dense else 0.10 if i < 7 else 0.30,
                        gather=0.55 if dense else 0.80 if i < 7 else 0.15, grey=grey))
    return tint(np.concatenate([c for c, _ in out], 1), np.concatenate([q for _, q in out], 1), root, tip)


def fur_sheet(size, root, tip, seed=0, k=1, grey=0.0):
    """Four columns of short pointed tufts."""
    h, w = size
    rng = np.random.default_rng(seed)
    out = [lock(h, w // 4, int(n * k ** 0.7), pts, rng, width=1.25, ragged=0.55, fade=0.16, wave=0.08, gather=0.62, grey=grey) for n, pts in ((52, 4), (44, 3), (48, 4), (34, 3))]
    return tint(np.concatenate([c for c, _ in out], 1), np.concatenate([q for _, q in out], 1), root, tip)


def whisker_sheet(size, root, tip, seed=0, k=1, grey=0.0, down=None):
    """Four columns of short single hairs: beards, brows, the edge of the hair.
    down: another colour for the last two, for the coat of the body."""
    h, w = size
    rng = np.random.default_rng(seed)
    out = [whisker_patch(h, w // 4, n, rng, width=1.25 + 0.35 * (k - 1), grey=grey) for n in (11, 9, 12, 8)]
    C, S = np.concatenate([c for c, _ in out], 1), np.concatenate([q for _, q in out], 1)
    out = tint(C, S, root, tip, (0.0, 1.6))
    if down:
        out[:, w // 2:] = tint(C, S, *down, (0.0, 1.6))[:, w // 2:]
    return out


class Groom:
    def __init__(self, body, seed=5):
        self.B = body
        self.rng = np.random.default_rng(seed)
        self.V, self.UV, self.N, self.F, self.W, self.n = [], [], [], [], [], 0

    def roots(self, count, region, tris=None):
        """Points scattered on the skin with probability region(P, N)."""
        B = self.B
        T = B.tris['Skin'] if tris is None else tris
        c = B.V[T].mean(1)
        n = unit(np.cross(B.V[T[:, 1]] - B.V[T[:, 0]], B.V[T[:, 2]] - B.V[T[:, 0]]))
        area = np.linalg.norm(np.cross(B.V[T[:, 1]] - B.V[T[:, 0]], B.V[T[:, 2]] - B.V[T[:, 0]]), axis=1)
        p = area * np.clip(region(c, n), 0, None)
        i = self.rng.choice(len(T), count, p=p / p.sum())
        r = self.rng.random((count, 2))
        f = r.sum(1) > 1
        r[f] = 1 - r[f]
        a, b, d = B.V[T[i, 0]], B.V[T[i, 1]], B.V[T[i, 2]]
        P = a + (b - a) * r[:, :1] + (d - a) * r[:, 1:]
        return P, unit(B.N[T[i]].mean(1)), T[i]

    def grow(self, P, N, flow, length, width, rect, segs=5, lift=0.3, gravity=0.2, gap=0.002, strips=4, curl=0.0,
             layer=0.0, center=None, taper=0.6, W=None, jitter=0.12, clear=None, tuck=0.004, hug=False, pick=None, clump=None, wave=None, spread=0.35):
        """Ribbons from roots P (normals N). flow(p, n, t) gives the direction.
        pick: the columns of the sheet to wear. clump=(count, strength): draw them
        together along that many guides. wave=(size, length): a swing they share
        with their neighbours."""
        rng = self.rng
        k = len(P)
        L = np.broadcast_to(length, k) * rng.uniform(0.82, 1.15, k)
        Wd = np.broadcast_to(width, k) * rng.uniform(0.8, 1.25, k)
        D = unit(flow(P, N, np.zeros(k)))
        D = unit(D + N * lift + rng.normal(0, jitter, (k, 3)))
        pts = [P - N * tuck]
        nor = [N]
        p = P + N * gap * 0.5
        ph = rng.uniform(0, 6.28, k)
        lay = rng.random(k) * layer
        for j in range(1, segs + 1):
            t = j / segs
            q, n, d, _ = self.B.surface.nearest(p, 0.2)
            far = d > 0.05
            F = unit(flow(p, np.where(far[:, None], D, n), np.full(k, t)))
            D = unit(D * 0.55 + F * 0.45 + np.array([0, 0, -1.0]) * gravity * t)
            if curl:
                side = np.cross(D, n)
                D = unit(D + side * (curl * np.sin(ph + t * 6.3))[:, None])
            p = p + D * (L / segs)[:, None]
            q, n, d, _ = self.B.surface.nearest(p, 0.2)
            g = gap + lay
            bad = (d < g) | (hug & (d < 0.08))
            p[bad] = q[bad] + n[bad] * g[bad, None]
            if clear is not None:
                p = clear(p)
            pts.append(p.copy())
            nor.append(np.where((d > 0.06)[:, None], nor[-1], n))
        P3 = np.stack(pts, 1)                        # (k, segs+1, 3)
        N3 = unit(np.stack(nor, 1))
        tt = np.linspace(0, 1, segs + 1)
        axis = None
        if wave is not None:
            # The phase drifts slowly over the scalp, so whole locks swing as one.
            size, period = wave
            q = P / self.B.s
            a0 = 9 * np.sin(q[:, 0] * 23 + 1.3) + 7 * np.sin(q[:, 1] * 19 + q[:, 2] * 11) + rng.normal(0, 0.35, k)
            run = tt[None] * L[:, None] / period * 6.283
            T0 = unit(np.gradient(P3, axis=1))
            S0 = unit(np.cross(T0, N3))
            grow_ = smooth(0.08, 0.7, tt)[None]
            P3 = P3 + S0 * (size * grow_ * np.sin(run + a0[:, None]))[..., None] + N3 * (size * 0.6 * grow_ * (1 + np.sin(run * 0.9 + a0[:, None] * 1.7)))[..., None]
        if clump is not None:
            m, pull = clump
            gi = rng.choice(k, min(m, k), replace=False)
            near = np.argmin(np.linalg.norm(P[:, None] - P[None, gi], axis=2), 1)
            G = P3[gi][near]
            w = pull * smooth(0.05, 0.85, tt)[None, :, None]
            off = (P3[:, :1] - G[:, :1]) * spread
            P3 = P3 * (1 - w) + (G + off) * w
            axis = G
        if clump is not None or wave is not None:
            # What it slid over (an ear) must not leave a kink in it.
            for _ in range(3):
                P3[:, 1:-1] = 0.5 * P3[:, 1:-1] + 0.25 * (P3[:, :-2] + P3[:, 2:])
            for j in range(1, segs + 1):
                q, n, d, _ = self.B.surface.nearest(P3[:, j], 0.2)
                g = gap + lay
                bad = d < g
                P3[bad, j] = q[bad] + n[bad] * g[bad, None]
        T3 = unit(np.gradient(P3, axis=1))
        S3 = unit(np.cross(T3, N3))
        w = Wd[:, None] * (0.65 + 0.35 * smooth(0, 0.25, tt)) * (1 - taper * smooth(0.5, 1, tt))
        A, Bp = P3 - S3 * w[..., None] / 2, P3 + S3 * w[..., None] / 2
        x0, y0, rw, rh = rect
        strip = rng.integers(0, strips, k) if pick is None else np.asarray(pick)[rng.integers(0, len(pick), k)]
        u0 = x0 + rw * (strip + 0.03) / strips
        u1 = x0 + rw * (strip + 0.97) / strips
        flip = rng.random(k) < 0.5
        u0, u1 = np.where(flip, u1, u0), np.where(flip, u0, u1)
        v = y0 + rh * (1 - tt * 0.995)
        V = np.stack([A, Bp], 2).reshape(k, -1, 3)
        UV = np.stack([np.stack([np.repeat(u0[:, None], segs + 1, 1), np.repeat(v[None], k, 0)], -1),
                       np.stack([np.repeat(u1[:, None], segs + 1, 1), np.repeat(v[None], k, 0)], -1)], 2).reshape(k, -1, 2)
        # Light hair as a mass, not as separate ribbons.
        NN = N3 if center is None else unit(N3 * 0.25 + unit(P3 - center) * 0.75)
        if axis is not None:                         # and each lock round in itself
            NN = unit(NN + 0.45 * smooth(0.1, 0.5, tt)[None, :, None] * (P3 - axis) / (0.006 + np.linalg.norm(P3 - axis, axis=2, keepdims=True)))
        NN = np.repeat(unit(NN + S3 * 0.0), 2, axis=1).reshape(k, -1, 3)
        side = np.tile([-0.22, 0.22], segs + 1)
        NN = unit(NN + np.repeat(S3, 2, axis=1) * side[None, :, None])
        F = []
        for j in range(segs):
            a = j * 2
            F += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
        F = np.array(F)[None] + (np.arange(k) * (segs + 1) * 2)[:, None, None]
        Wt = self.B.weights_at(P) if W is None else W(P3)
        if Wt.ndim == 2:
            Wt = np.repeat(Wt[:, None], (segs + 1) * 2, 1)
        else:
            Wt = np.repeat(Wt, 2, axis=1)
        self.push(V.reshape(-1, 3), UV.reshape(-1, 2), NN.reshape(-1, 3), F.reshape(-1, 3), Wt.reshape(-1, Wt.shape[-1]))

    def push(self, V, UV, N, F, W):
        self.V.append(V); self.UV.append(UV); self.N.append(N); self.F.append(F + self.n); self.W.append(W)
        self.n += len(V)

    def mesh(self):
        return dict(V=np.concatenate(self.V), UV=np.concatenate(self.UV), N=np.concatenate(self.N), F=np.concatenate(self.F), W=np.concatenate(self.W))
