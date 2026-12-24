"""Hair and fur as strand cards: ribbons grown from the skin along a flow,
kept off the surface, wearing a texture of painted strands."""

import numpy as np
from core import unit, smooth, noise, srgb, mix


def strand_sheet(size, strips=4, root='#1a100a', tip='#3a2414', seed=0, density=70, ragged=0.45, fade=0.0, grey=0.0):
    """An RGBA sheet of `strips` columns of strands, roots at v=1 (top row last)."""
    h, w = size
    rng = np.random.default_rng(seed)
    A = np.zeros((h, w))
    S = np.zeros((h, w))
    sw = w / strips
    t = (np.arange(h) + 0.5) / h            # 0 at the tip, 1 at the root
    s = 1 - t                               # along the strand from its root
    for k in range(strips):
        cx = (k + 0.5) * sw
        spread = 0.42 * (1 - 0.10 * k)
        for j in range(-density // 4, density):
            # First a few broad dark locks behind, so the hair reads as a mass.
            under = j < 0
            # Thick in the middle, single hairs at the sides: a card must not end in an edge.
            x0 = rng.uniform(-0.62, 0.62) if under else np.clip(rng.normal(0, 0.46), -1, 1)
            L = 1 - ragged * (0.10 + 0.90 * rng.random() ** 1.2) * (0.55 + 0.45 * abs(x0)) - (0.22 if under else 0)
            conv = 1 - (0.35 + 0.3 * rng.random()) * s ** 1.5
            wob = rng.normal(0, 0.05) * np.sin(s * rng.uniform(2, 6) + rng.uniform(0, 6))
            x = cx + sw * (spread * x0 * conv + wob * s)
            # Single hairs, about a pixel and a half wide, over the mass of the lock.
            fine = np.maximum(0.62, 1.05 * (1 - 0.55 * s / L)) * rng.uniform(0.75, 1.35)
            r = np.maximum(0.8, sw * 0.040 * (1 - 0.8 * s / L)) if under else fine * (0.45 + 0.55 * smooth(0, 0.3, s))
            # Locks come to a point at the root too, or their ends show as blocks.
            s0 = rng.uniform(0.02, 0.20) if under else 0.20 * rng.random() ** 1.3
            if under:
                r = np.maximum(0.6, r * smooth(-0.02, 0.22, s - s0))
            a = np.clip((L - s) / 0.22, 0, 1) * np.clip((s - s0) / 0.02, 0, 1)
            tone = rng.uniform(0.38, 0.55) if under else rng.uniform(0.45, 1.45) ** 1.1
            if not under and rng.random() < grey:
                tone = 2.6
            reach = int(np.ceil(r.max() * 1.5)) + 1
            lo = np.clip(np.floor(x - reach).astype(int), int(k * sw) + 1, int((k + 1) * sw) - 2 * reach - 2)
            for d in range(2 * reach + 1):
                xi = lo + d
                c = np.clip(1.4 - np.abs(xi + 0.5 - x) / r, 0, 1) * a
                row = np.arange(h)
                new = c > 0.35
                S[row, xi] = np.where(new, tone * (0.75 + 0.25 * np.clip(1 - np.abs(xi + 0.5 - x) / r, 0, 1)), S[row, xi])
                A[row, xi] = np.maximum(A[row, xi], c)
    g = mix(srgb(root), srgb(tip), np.repeat(smooth(0.1, 0.95, s)[:, None], w, 1))
    S = np.where(S > 0, S, 0.7)
    rgb = np.clip(g * S[..., None], 0, 1)
    if fade:
        A = A * np.repeat(smooth(0, fade, s)[:, None], w, 1)
    return np.dstack([rgb, A])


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
             layer=0.0, center=None, taper=0.6, W=None, jitter=0.12, clear=None, tuck=0.004, hug=False):
        """Ribbons from roots P (normals N). flow(p, n, t) gives the direction."""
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
        T3 = unit(np.gradient(P3, axis=1))
        S3 = unit(np.cross(T3, N3))
        tt = np.linspace(0, 1, segs + 1)
        w = Wd[:, None] * (0.65 + 0.35 * smooth(0, 0.25, tt)) * (1 - taper * smooth(0.5, 1, tt))
        A, Bp = P3 - S3 * w[..., None] / 2, P3 + S3 * w[..., None] / 2
        x0, y0, rw, rh = rect
        strip = rng.integers(0, strips, k)
        u0 = x0 + rw * (strip + 0.03) / strips
        u1 = x0 + rw * (strip + 0.97) / strips
        flip = rng.random(k) < 0.5
        u0, u1 = np.where(flip, u1, u0), np.where(flip, u0, u1)
        v = y0 + rh * (1 - tt * 0.995)
        V = np.stack([A, Bp], 2).reshape(k, -1, 3)
        UV = np.stack([np.stack([np.repeat(u0[:, None], segs + 1, 1), np.repeat(v[None], k, 0)], -1),
                       np.stack([np.repeat(u1[:, None], segs + 1, 1), np.repeat(v[None], k, 0)], -1)], 2).reshape(k, -1, 2)
        # Light hair as a mass, not as separate ribbons.
        NN = N3 if center is None else unit(N3 * 0.35 + unit(P3 - center) * 0.65)
        NN = np.repeat(unit(NN + S3 * 0.0), 2, axis=1).reshape(k, -1, 3)
        side = np.tile([-0.35, 0.35], segs + 1)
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
