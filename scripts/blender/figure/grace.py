"""A woman's features on the base body: large lifted eyes, arched brows, a fine
nose, full lips, an oval face with a small chin, a slender neck and waist; and
the make-up that goes with them (kohl, shaded lids, brow powder, glossed lips)."""

import numpy as np
from core import mix, smooth, srgb
from skin import blob


def scale(B, c, r, k):
    """Scale round head point c, falling off over radii r. The face shapes that
    live there (blinks, speech) grow with it."""
    w = blob(B.rel(B.V), c, r)
    f = 1 + (np.asarray(k, float) - 1) * w[:, None]
    p = B.h(*c)
    B.V = p + (B.V - p) * f
    for s in B.shapes:
        B.shapes[s] = B.shapes[s] * f


def move(B, c, r, v):
    B.V = B.V + blob(B.rel(B.V), c, r)[:, None] * np.asarray(v) * B.s


def graceful(a=1.0, eyes=1.0, waist=0.05):
    def fn(B):
        # An oval: the jaw drawn in below the cheekbones, tapering to the chin.
        r = B.rel(B.V)
        face = smooth(0.085, 0.03, r[:, 1]) * smooth(-0.165, -0.125, r[:, 2])
        slim = 0.072 * smooth(0.055, -0.02, r[:, 2]) + 0.030 * smooth(-0.025, -0.105, r[:, 2])
        k = 1 - a * slim * face
        B.V[:, 0] = B.O[0] + (B.V[:, 0] - B.O[0]) * k
        for s in B.shapes:
            B.shapes[s][:, 0] *= k
        B.eyes = B._eyes()
        L, chin = B.rel(B.lips), B.rel(B.chin)
        eye = {d: B.rel(B.eyes[d][0]) for d in (-1, 1)}
        scale(B, chin + [0, 0.01, 0.006], (0.030, 0.04, 0.022), (1 - 0.05 * a, 1, 1 - 0.04 * a))
        for d in (-1, 1):
            move(B, (d * 0.050, -0.005, -0.030), (0.018, 0.03, 0.014), (d * 0.0004 * a, -0.0018 * a, 0.0012 * a))   # cheekbones
            move(B, (d * 0.046, 0.0, -0.072), (0.016, 0.03, 0.018), (-d * 0.0008 * a, 0.0006 * a, 0))              # hollow under them
            # Eyes: larger, the outer corners lifted.
            scale(B, eye[d], (0.026, 0.05, 0.020), (1 + 0.09 * eyes, 1 + 0.06 * eyes, 1 + 0.08 * eyes))
            move(B, eye[d] + [d * 0.017, 0, 0], (0.010, 0.03, 0.010), (d * 0.0006, 0, 0.0018 * eyes))
            # Brows: raised, the arch two thirds of the way out.
            move(B, (d * 0.042, -0.03, 0.024), (0.016, 0.03, 0.009), (0, 0, 0.0032 * a))
            move(B, (d * 0.020, -0.03, 0.020), (0.014, 0.03, 0.009), (0, 0.0016 * a, 0.0006 * a))
        # Nose: a slim bridge, small wings, the tip a little up.
        scale(B, (0, -0.030, -0.034), (0.024, 0.04, 0.018), (1 - 0.20 * a, 1, 1))
        scale(B, (0, -0.030, -0.008), (0.014, 0.04, 0.020), (1 - 0.14 * a, 1, 1))
        move(B, (0, -0.052, -0.036), (0.010, 0.016, 0.010), (0, 0.0012 * a, 0.0020 * a))
        # Lips: full, the corners turned up.
        scale(B, L + [0, 0.004, 0], (0.024, 0.03, 0.012), (1 - 0.08 * a, 1.0, 1 + 0.16 * a))
        move(B, L + [0, 0, 0], (0.017, 0.02, 0.011), (0, -0.0016 * a, 0))
        for d in (-1, 1):
            move(B, L + [d * 0.024, 0.008, 0], (0.008, 0.02, 0.008), (0, 0, 0.0020 * a))

        # Neck and waist.
        J = B.heads
        z, x = B.V[:, 2], B.V[:, 0]
        n = np.exp(-((z - (J['Neck'][2] + 0.045)) / 0.050) ** 2) * smooth(0.12, 0.08, np.abs(x - J['Neck'][0]))
        c = np.array([J['Neck'][0], J['Neck'][1] - 0.012])
        B.V[:, :2] = c + (B.V[:, :2] - c) * (1 - 0.09 * a * n)[:, None]
        L_ = J['Neck'][2] - J['Hips'][2]
        w = np.exp(-(((z - J['Hips'][2]) / L_ - 0.30) / 0.17) ** 2) * smooth(1.05, 0.9, np.abs(x) / abs(J['LeftArm'][0]))
        B.V[:, 0] *= 1 - waist * w
        B.refresh()
    return fn


def makeup(lid='#6a2a1c', liner='#070403', brow='#140b07', lip='#a8383e', wing=1.0, glow=0.10):
    """Painted over the finished skin."""
    def fn(body, col, rough, rel, N, P):
        front = smooth(0.35, 0.0, N[..., 1])
        T = np.unique(body.tris['Eyebrows'])
        bv = body.rel(body.V[T])
        for d in (-1, 1):
            c, r = body.eyes[d]
            e = body.rel(c)
            u, v = (rel[..., 0] - e[0]) * d, rel[..., 2] - e[2]          # outward, upward
            near = smooth(0.034, 0.028, np.abs(u)) * front * (rel[..., 1] < 0.02)
            # Shaded lid, strongest at the outer corner.
            s = np.exp(-((v - 0.0085) / 0.0062) ** 2) * smooth(-0.022, 0.010, u) * smooth(0.030, 0.018, u) * near
            col = mix(col, col * 0.35 + srgb(lid) * 0.65, s * 0.55)
            # The kohl line drawn out past the corner.
            t = np.clip((u - 0.0145) / 0.0125, 0, 1)
            w = np.exp(-((v - (0.0005 + 0.0052 * t)) / (0.0015 * (1 - 0.72 * t))) ** 2) * (u > 0.0145) * smooth(0.0275, 0.0245, u) * near
            col = mix(col, srgb(liner), np.clip(w * wing, 0, 1) * 0.92)
            # Brow powder along the line of the brow cards.
            q = bv[bv[:, 0] * d > 0]
            k = np.polyfit(q[:, 0] * d, q[:, 2], 3)
            x = rel[..., 0] * d
            lo, hi = np.quantile(q[:, 0] * d, [0.06, 0.96])
            f = np.clip((x - lo) / (hi - lo), 0, 1)
            half = 0.0029 * (1 - 0.72 * f ** 1.6)
            b = smooth(1.35, 0.55, np.abs(rel[..., 2] - np.polyval(k, x)) / half) * smooth(lo - 0.002, lo + 0.004, x) * smooth(hi + 0.001, hi - 0.004, x) * (rel[..., 1] < 0.02)
            col = mix(col, srgb(brow), b * 0.35)
            # Light on the cheekbone.
            h = blob(rel, (d * 0.047, -0.015, -0.020), (0.013, 0.03, 0.007)) * front
            col = col * (1 + glow * h)[..., None]
            rough = rough - 0.08 * h
        L = body.rel(body.lips)
        m = lips(rel, L) * front
        col = mix(col, srgb(lip) * (0.75 + 0.35 * np.clip(col @ np.array([0.3, 0.55, 0.15]) / 0.3, 0, 1.6))[..., None], m * 0.48)
        rough = rough - 0.14 * m
        n = blob(rel, (0, -0.05, -0.018), (0.0045, 0.03, 0.022)) * front
        return col * (1 + glow * n)[..., None], np.clip(rough, 0.22, 1)
    return fn


def lips(rel, L):
    """The drawn outline of the mouth: a cupid's bow over a full lower lip."""
    x, z = np.abs(rel[..., 0]), rel[..., 2] - L[2]
    f = np.clip(x / 0.0215, 0, 1)
    top = 0.0066 * (1 - f ** 1.9) - 0.0016 * np.exp(-(x / 0.0030) ** 2) + 0.0012 * f
    bot = -0.0082 * (1 - f ** 2.4) + 0.0010 * f
    return smooth(top + 0.0010, top - 0.0008, z) * smooth(bot - 0.0012, bot + 0.0008, z) * (x < 0.0215) * (rel[..., 1] < L[1] + 0.03)
