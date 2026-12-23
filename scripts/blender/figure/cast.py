"""The cast: what each of them looks like and wears."""

import numpy as np
from core import unit, lerp, smooth, srgb, mix, noise
from groom import strand_sheet
from jewel import GOLD, RUBY, EMERALD, SAPPHIRE, PEARL, matte
import regalia as rg
from physique import sculpt
from grace import graceful, makeup
import skin
from skin import blob

RED, SAFFRON, GOLDTHREAD = '#a3141c', '#e8841a', '#e6b04c'


# -- shaping the base body ----------------------------------------------------------

def push(B, c, r, v):
    """Move everything near head point c (radii r) by v, in head units."""
    w = blob(B.rel(B.V), c, r)
    B.V = B.V + w[:, None] * np.asarray(v) * B.s


def both(*fns):
    def fn(B):
        for g in fns:
            g(B)
    return fn


def heroic(k=0.8, bulk=0.004):
    return lambda B: B.tone(k, bulk)


def scale_about(B, c, r, k):
    p = B.h(*c)
    w = blob(B.rel(B.V), c, r)
    B.V = B.V + (B.V - p) * (np.asarray(k) - 1) * w[:, None]


def vanara(amount=1.0, ears=1.25):
    """A noble monkey's face on the human one: a muzzle, a broad short nose, a
    strong brow and round ears."""
    def fn(B):
        a = amount
        L = B.rel(B.lips)
        push(B, L + (0, 0.0, 0.004), (0.036, 0.045, 0.026), (0, -0.0135 * a, 0))
        push(B, L + (0, 0.01, 0.016), (0.022, 0.03, 0.010), (0, -0.0055 * a, 0.001 * a))
        push(B, (0, -0.045, -0.040), (0.017, 0.022, 0.012), (0, 0.0085 * a, 0.0035 * a))
        scale_about(B, (0, -0.030, -0.042), (0.024, 0.03, 0.014), (1 + 0.30 * a, 1, 1))
        push(B, (0, -0.03, -0.010), (0.014, 0.02, 0.018), (0, 0.004 * a, 0))
        for d in (-1, 1):
            push(B, (d * 0.027, -0.03, 0.020), (0.022, 0.025, 0.008), (0, -0.0045 * a, -0.001 * a))
            push(B, (d * 0.046, -0.01, -0.040), (0.020, 0.03, 0.020), (d * 0.003 * a, -0.004 * a, 0.002 * a))
            e = B.rel(B.ear[d])
            c = e - np.array([d * 0.010, 0.004, 0])
            w = smooth(0.0, 0.012, (B.rel(B.V)[:, 0] - c[0]) * d) * blob(B.rel(B.V), e, (0.03, 0.035, 0.05))
            B.V = B.V + (B.V - B.h(*c)) * (np.array([ears, ears, ears * 1.02]) - 1) * w[:, None]
    return fn


# -- fur and marks --------------------------------------------------------------------

def bare_vanara(body, P, N, rel, face):
    """Skin shows on the face, palms, soles, and thinly on the chest."""
    J = body.heads
    b = face * smooth(0.068, 0.050, np.abs(rel[..., 0]) + 0.35 * np.clip(rel[..., 1] - 0.0, 0, 1)) * smooth(0.052, 0.040, rel[..., 2])
    ears = sum(blob(rel, body.rel(body.ear[d]), (0.02, 0.03, 0.034)) for d in (-1, 1))
    chest = smooth(0.17, 0.10, np.abs(P[..., 0])) * smooth(J['Hips'][2] - 0.05, J['Hips'][2] + 0.1, P[..., 2]) * smooth(J['Neck'][2] + 0.02, J['Neck'][2] - 0.06, P[..., 2]) * smooth(0.1, -0.5, N[..., 1])
    palms = np.zeros(P.shape[:-1])
    for s, d in (('Left', 1), ('Right', -1)):
        h = J[s + 'Hand']
        m = J[s + 'HandMiddle1']
        r = np.linalg.norm(P - lerp(h, m, 1.1), axis=-1)
        n = unit(np.cross(m - h, J[s + 'HandIndex1'] - J[s + 'HandPinky1'])) * -d
        palms = np.maximum(palms, smooth(0.16, 0.10, r) * smooth(-0.2, 0.3, (N * n).sum(-1)))
        palms = np.maximum(palms, smooth(0.10, 0.13, ((P - h) @ unit(m - h))) * smooth(0.2, 0.16, r))
    feet = smooth(0.035, 0.015, P[..., 2])
    return np.clip(np.maximum.reduce([b, ears, chest * 0.72, palms, feet]), 0, 1)


def tilak(color='#c81a1a', paste='#f0e0b8'):
    """Rāma's mark: two upright lines meeting at the brow with a red flame between."""
    def fn(body, col, rough, rel, N, P):
        x, z = np.abs(rel[..., 0]), rel[..., 2]
        f = (N[..., 1] < -0.3) & (rel[..., 1] < 0.03)
        u = np.sqrt(x ** 2 + np.minimum(z - 0.018, 0) ** 2)
        m = smooth(0.0016, 0.0008, np.abs(u - 0.0062)) * smooth(0.012, 0.0135, z) * smooth(0.052, 0.048, z) * f
        c = smooth(0.0026, 0.0018, x * (1 + 14 * np.clip(z - 0.030, 0, 1))) * smooth(0.0165, 0.018, z) * smooth(0.050, 0.044, z) * f
        col = mix(mix(col, srgb(paste), m * 0.92), srgb(color), c * 0.95)
        return col, rough + 0.2 * np.maximum(m, c)
    return fn


def under_crown(z=0.05):
    def fn(body, rel, N):
        return smooth(z, z + 0.012, rel[..., 2] + 0.22 * np.clip(rel[..., 1], 0, 0.2)) * 1.0
    return fn


# -- hair ------------------------------------------------------------------------------

def record(f, n0, k, segs):
    f.hair_cards = (f.hair_cards or []) + [(n0, k, (segs + 1) * 2)]


def grow(f, *a, segs=5, **k):
    n0 = f.groom.n
    f.groom.grow(*a, segs=segs, **k)
    record(f, n0, len(a[0]), segs)


HAIR, FUR = (0.0, 0.25, 1.0, 0.75), (0.5, 0.0, 0.5, 0.25)


def sheets(f, root, tip, fur_root, fur_tip, density=58, grey=0.0):
    f.hair_sheet[256:, :] = strand_sheet((768, 1024), 4, root, tip, seed=2, density=density, grey=grey)
    f.hair_sheet[:256, 512:] = strand_sheet((256, 512), 4, fur_root, fur_tip, seed=4, density=34, ragged=0.6, grey=grey)
    f.hair_mean = srgb(root) * 0.5 + srgb(tip) * 0.5


def mane(f, count=420, length=0.26, zmax=0.075, width=0.030, front=False, curl=0.10, layer=0.022):
    """Hair from the back and sides of the head, falling to the shoulders."""
    B = f.body

    def region(P, N):
        r = B.rel(P)
        return (r[:, 2] < zmax) * (r[:, 2] > -0.075) * smooth(0.055, 0.075, r[:, 1]) * (N[:, 1] > -0.75)
    P, N, _ = f.groom.roots(count, region)
    r = B.rel(P)

    def flow(p, n, t):
        q = B.rel(p)
        d = np.stack([np.sign(q[:, 0]) * 0.25 + q[:, 0] * 2, np.full(len(p), 0.45), np.full(len(p), -1.0)], 1)
        d = d - n * (d * n).sum(1, keepdims=True) * 0.8
        return d
    low = smooth(-0.075, 0.075, r[:, 2])
    grow(f, P, N, flow, length * (0.72 + 0.4 * low), width, HAIR, segs=7, lift=0.35, gravity=0.55, gap=0.004, curl=curl, layer=layer,
         center=B.h(0, 0.07, -0.03), W=lambda P3: hang(f, P3))


def hang(f, P3):
    """Weights of falling hair: the head above, neck and chest below."""
    b = f.body.bones
    z = P3[..., 2]
    n = f.J['Neck'][2]
    W = np.zeros(z.shape + (len(b),))
    h = smooth(n - 0.06, n + 0.07, z)
    k = (1 - h) * smooth(n - 0.22, n - 0.04, z)
    W[..., b.index('Head')] = h
    W[..., b.index('Neck')] = k
    W[..., b.index('Spine2')] = 1 - h - k
    return W


def whiskers(f, count=300, length=0.045, width=0.012, chin=True, full=False):
    """Fur framing the face: down the cheeks and round the jaw."""
    B = f.body
    L = B.rel(B.lips)

    def region(P, N):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        side = smooth(0.046, 0.058, x + 0.3 * np.clip(r[:, 1], 0, 0.1)) * (r[:, 1] < 0.062) * (r[:, 2] < 0.03)
        jaw = smooth(L[2] - 0.012, L[2] - 0.022, r[:, 2]) * (r[:, 1] < 0.05) if chin else 0
        if full:
            jaw = np.maximum(jaw, smooth(-0.03, -0.045, r[:, 2]) * smooth(0.024, 0.032, np.hypot(r[:, 0], (r[:, 2] - L[2]) * 1.6)))
        ear = sum(blob(r, B.rel(B.ear[d]), (0.02, 0.022, 0.03)) for d in (-1, 1))
        return np.maximum(side, jaw) * (r[:, 2] > -0.13) * (ear < 0.35)
    P, N, _ = f.groom.roots(count, region)

    def flow(p, n, t):
        q = B.rel(p)
        d = np.stack([np.sign(q[:, 0]) * smooth(0.0, 0.04, np.abs(q[:, 0])) * 0.55, np.full(len(p), 0.35), np.full(len(p), -1.0)], 1)
        return d - n * (d * n).sum(1, keepdims=True) * 0.7
    a = f.groom.n
    grow(f, P, N, flow, length, width, FUR, segs=3, lift=0.45, gravity=0.35, gap=0.002, curl=0.10, layer=0.004, center=B.h(0, 0.05, -0.05))
    f.beard_range = (a, f.groom.n) if f.beard_range is None else (f.beard_range[0], f.groom.n)


def tufts(f, count, region, length=0.03, width=0.012, lift=0.35):
    """Short fur along the arms, shoulders and calves."""
    B = f.body
    P, N, _ = f.groom.roots(count, region)
    grow(f, P, N, lambda p, n, t: skin.flow_down(B, p, n), length, width, FUR, segs=2, lift=lift, gravity=0.15, gap=0.0015, layer=0.002)


# -- shared pieces -----------------------------------------------------------------------

def dhoti(f, cloth_, trim, sash, hem, top_up=0.085, fan=0.09, ends=True, back=True, plate=0.070, gem=RUBY, flare=0.034, belt=True, sash_look=None, px=384):
    """The men's wrap: two gathered legs, a pressed fan before and a tuck
    behind, a wound sash with hanging ends and a jewelled girdle."""
    J = f.J
    top = J['Hips'][2] + top_up
    plain = {**cloth_, 'butti': None}
    for side in ('Left', 'Right'):
        f.leg_tube('Dhoti' + side, side, top, hem, ease=0.010, flare=flare, fold=0.018, folds=7, **cloth_).px = (px, px)
    f.pleats('Pleats', 0.0, top + 0.004, hem - fan, 0.09, 0.20, n=7, depth=0.013, **plain).px = (256, 384)
    if back:
        f.pleats('Tuck', 0.0, top - 0.01, hem + 0.20, 0.07, 0.10, n=4, depth=0.010, back=True, **plain).px = (128, 256)
    look = dict(base=sash, gold=trim, bottom=[(0.004, 0.008, 'solid')], top=[(0.004, 0.008, 'solid')])
    look.update(sash_look or {})
    f.sash('Sash', top - 0.030, top + 0.034, thick=0.013, **look).px = (640, 96)
    if ends:
        for sd, ln in ((1, 0.46), (-1, 0.34)):
            f.pleats('SashEnd' + str(sd), sd * 0.085, top - 0.012, top - ln, 0.045, 0.085, n=3, depth=0.007, rows=60, cols=48, gap=0.012, sweep=sd * 0.05,
                     base=sash, gold=trim, bottom=[(0.0, 0.010, 'solid'), (0.014, 0.030, 'diamond'), (0.048, 0.005, 'solid')], sides=[(0.0, 0.004, 'solid')]).px = (96, 288)
    if belt:
        rg.belt(f, top + 0.002, gem, width=0.020, surf=f.surfaces(), plate=plate, gap=0.004)
    return top


def shawl(f, look, width=0.24, back=0.42, front=0.50, side=1, sim=False):
    """An uttarīya: over one shoulder, its ends hanging before and behind."""
    J, B = f.J, f.body
    srf = [B.surface, *f.surfaces()]
    N = J['Neck']
    x = side * abs(J['LeftArm'][0]) * 0.72
    top = N[2] + 0.02
    pts, nor = [], []
    for z in np.linspace(top - front, top - 0.05, 14):
        y = f.front(x, z, f.surfaces())
        pts.append([x, y - 0.006, z]); nor.append([0, -1, 0.15])
    s0 = B.surface.ray(np.array([x, N[1], top + 0.3]), (0, 0, -1), 0.6)[0]
    pts.append(s0 + [0, -0.03, 0.004]); nor.append([0, -0.5, 1])
    pts.append(s0 + [0, 0.0, 0.010]); nor.append([0, 0, 1])
    pts.append(s0 + [0, 0.04, 0.002]); nor.append([0, 0.5, 1])
    for z in np.linspace(top - 0.05, top - back, 12):
        y = f.rear(x, z, f.surfaces())
        pts.append([x, y + 0.006, z]); nor.append([0, 1, 0.15])
    del srf
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.array(pts), axis=0), axis=1))]
    t = d / d[-1]
    s = f.strip('Shawl', np.array(pts), width, rows=110, cols=48, pleat=0.010, npleat=5, normals=np.array(nor), pins=[(t[12], t[17])],
                widths=[1.10, 0.96, 0.66, 0.46, 0.60, 0.9, 1.1], gap=0.008, frames=35, sim=sim, **look)
    s.px = (128, 640)
    return s


def beard(f, count=420, length=0.09, width=0.014, point=0.0, moustache=0.05, curl=0.0, hair=HAIR, shape=None):
    """A full beard and moustache as cards."""
    B = f.body
    L = B.rel(B.lips)
    a = f.groom.n

    def region(P, N):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        jaw = smooth(-0.045, -0.058, r[:, 2] + 0.25 * np.clip(0.05 - x, 0, 1)) * (r[:, 1] < 0.055) * (r[:, 2] > -0.125)
        side = smooth(0.044, 0.052, x) * (r[:, 2] < -0.005) * (r[:, 1] < 0.045) * (r[:, 2] > -0.12)
        mouth = np.hypot(r[:, 0] / 0.030, (r[:, 2] - L[2]) / 0.013) > 1
        soul = (x < 0.028) * (r[:, 2] < L[2] - 0.013)
        k = np.maximum.reduce([jaw, side, soul * 0.9]) * mouth
        return k if shape is None else k * shape(r)
    if count:
        P, N, _ = f.groom.roots(count, region)

        def flow(p, n, t):
            q = B.rel(p)
            d = np.stack([-q[:, 0] * (4 * point) * np.clip(t, 0, 1) + np.sign(q[:, 0]) * 0.15, np.full(len(p), -0.12), np.full(len(p), -1.0)], 1)
            return d - n * (d * n).sum(1, keepdims=True) * 0.6
        low = smooth(-0.04, -0.10, B.rel(P)[:, 2])
        grow(f, P, N, flow, length * (0.45 + 0.75 * low), width, hair, segs=4, lift=0.35, gravity=0.35, gap=0.002, curl=0.08, layer=0.008, center=B.h(0, 0.05, -0.05), tuck=0.002)
    if moustache:
        def lip(P, N):
            r = B.rel(P)
            x = np.abs(r[:, 0])
            return (np.abs(r[:, 2] - (L[2] + 0.0135 - 0.10 * x)) < 0.0042) * (x < 0.026) * (r[:, 1] < 0.0)
        P, N, _ = f.groom.roots(130, lip)

        def flow2(p, n, t):
            q = B.rel(p)
            d = np.stack([np.sign(q[:, 0]) * np.ones(len(p)), np.full(len(p), 0.15), -0.42 + curl * 1.5 * t - 0 * t], 1)
            return d - n * (d * n).sum(1, keepdims=True) * 0.7
        grow(f, P, N, flow2, moustache, 0.0085, hair, segs=5, lift=0.25, gravity=0.0, gap=0.0022, curl=0.02, layer=0.0035, jitter=0.06, tuck=0.001)
    f.beard_range = (a, f.groom.n) if f.beard_range is None else (f.beard_range[0], f.groom.n)


def stubble(color='#0c0908', w=0.8):
    """Dark roots under a beard."""
    def fn(body, col, rough, rel, N, P):
        L = body.rel(body.lips)
        x = np.abs(rel[..., 0])
        jaw = smooth(-0.045, -0.060, rel[..., 2] + 0.25 * np.clip(0.05 - x, 0, 1)) * (rel[..., 1] < 0.06) * smooth(-0.135, -0.115, rel[..., 2])
        side = smooth(0.044, 0.053, x) * smooth(0.0, -0.012, rel[..., 2]) * (rel[..., 1] < 0.05) * smooth(-0.13, -0.11, rel[..., 2])
        mouth = smooth(0.95, 1.15, np.hypot(rel[..., 0] / 0.030, (rel[..., 2] - L[2]) / 0.013))
        lip = blob(rel, L + (0, 0, 0.0125), (0.022, 0.05, 0.005))
        m = np.maximum(np.maximum(jaw, side) * mouth, lip * mouth)
        m = m * np.clip(0.75 + 0.35 * noise(m.shape, 3, 21, 2), 0, 1)
        return mix(col, srgb(color), m * w), rough + 0.2 * m
    return fn


def hairline(r, front):
    """Height over the hairline: high at the brow with a slight peak, one curve
    down past the temples to the ears."""
    x, y = np.abs(r[..., 0]), r[..., 1]
    return r[..., 2] - (front - 0.0035 * np.exp(-(x / 0.007) ** 2) - 0.30 * np.clip(y + 0.01, 0, 1) - 13 * np.clip(y, 0, 1) ** 2 - 2.5 * np.clip(x - 0.030, 0, 1) ** 2)


def combed(f, count=520, front=0.058, width=0.022, seed=0, zlow=-0.055, gather=(0, 0.175, -0.045), length=0.17, parting=0.0, fine=0):
    """Hair lying close to the head, combed from a parting back to the nape."""
    B = f.body
    g = np.array(gather)

    line = lambda r: hairline(r, front)  # noqa: E731

    def region(P, N):
        r = B.rel(P)
        ear = sum(blob(r, B.rel(B.ear[d]), (0.02, 0.018, 0.03)) for d in (-1, 1))
        return (line(r) > 0) * (r[:, 2] > zlow) * (ear < 0.3) * (1 + 3.0 * (line(r) < 0.014))
    P, N, _ = f.groom.roots(count, region)

    def flow(p, n, t):
        q = B.rel(p)
        side = np.sign(q[:, 0] - parting)
        top = smooth(0.045, 0.085, q[:, 2]) * smooth(0.05, 0.0, np.abs(q[:, 0]))
        d = unit(g - q)
        d = d + np.stack([side * 1.1 * top, np.zeros(len(p)), -0.5 * top], 1)
        # From the brow it goes up and aside before it can go back.
        brow = smooth(0.060, 0.015, q[:, 1]) * smooth(0.0, 0.03, q[:, 2])
        d = d + np.stack([side * 1.5 * brow, 0.8 * brow, 1.5 * brow], 1)
        return d - n * (d * n).sum(1, keepdims=True)
    near = np.linalg.norm(B.rel(P) - g, axis=1)
    grow(f, P, N, flow, np.minimum(length, near * 1.05), width, HAIR, segs=7, lift=0.05, gravity=0.0, gap=0.0025, curl=0.015, layer=0.0065, jitter=0.04, taper=0.3,
         center=B.h(0, 0.08, 0.0), tuck=0.001, hug=True)
    # Fine short locks along the brow and temples, so that the edge is hair.
    if fine:
        P, N, _ = f.groom.roots(fine, lambda P, N: (np.abs(line(B.rel(P)) - 0.002) < 0.007) * (B.rel(P)[:, 1] < 0.075) * (B.rel(P)[:, 2] > zlow))
        near = np.linalg.norm(B.rel(P) - g, axis=1)
        grow(f, P, N, flow, np.minimum(0.075, near), 0.0085, HAIR, segs=4, lift=0.03, gravity=0.0, gap=0.0012, curl=0.01, layer=0.004, jitter=0.08, taper=0.5,
             center=B.h(0, 0.08, 0.0), tuck=0.0015, hug=True)


def plait(f, start, length=0.55, r=0.017, n=60, turns=9, out=0.018):
    """A three-strand braid down the back, wearing the strand texture."""
    B = f.body
    srf = [B.surface, *f.surfaces()]
    z = np.linspace(0, -length, n)
    P = []
    for i, dz in enumerate(z):
        q = np.asarray(start) + np.array([0, 0, dz])
        y = max((s.ray(np.array([q[0], 0.6, q[2]]), (0, -1, 0), 1.0) or ([0, -9, 0],))[0][1] for s in srf)
        P.append([q[0], max(y + r * 1.15, start[1] - 0.10 * (i / n)), q[2]])
    from scipy.ndimage import gaussian_filter1d
    P = np.array(P)
    P[:, 1] = gaussian_filter1d(P[:, 1], 3, mode='nearest')
    t = np.linspace(0, 1, n)
    k = 1 - 0.55 * t ** 1.5
    seg = 8
    for m in range(3):
        ph = t * turns * 2 * np.pi + m * 2 * np.pi / 3
        C = P + np.stack([np.sin(ph) * r * 0.80 * k, np.sin(2 * ph) * r * 0.42 * k, 0 * t], 1)
        T = unit(np.gradient(C, axis=0))
        X = unit(np.cross(T, (0, 1.0, 0)))
        Y = np.cross(X, T)
        a = np.linspace(0, 2 * np.pi, seg + 1)
        N = X[:, None] * np.cos(a)[None, :, None] + Y[:, None] * np.sin(a)[None, :, None]
        V = C[:, None] + N * (r * 0.72 * k)[:, None, None] * np.array([1, 1, 1])
        u = 0.25 * m + 0.045 + 0.16 * (a / (2 * np.pi))
        v = 0.70 + 0.28 * ((t * turns * 1.0) % 1 * 0 + 0.5 + 0.5 * np.cos(ph))
        UV = np.stack([np.repeat(u[None], n, 0), np.repeat(v[:, None], seg + 1, 1)], -1)
        i = (np.arange(n - 1)[:, None] * (seg + 1) + np.arange(seg)[None]).ravel()
        F = np.concatenate([np.stack([i, i + 1, i + seg + 2], 1), np.stack([i, i + seg + 2, i + seg + 1], 1)])
        W = hang(f, V.reshape(-1, 3))
        f.groom.push(V.reshape(-1, 3), UV.reshape(-1, 2), N.reshape(-1, 3), F, W)
    # The tail below the tie.
    e = P[-1]
    Q = np.repeat(e[None], 14, 0) + f.groom.rng.normal(0, 0.004, (14, 3))
    grow(f, Q, np.tile([0, 1.0, 0], (14, 1)), lambda p, nn, tt: np.tile([0, 0.1, -1.0], (len(p), 1)), 0.09, 0.020, HAIR, segs=3, lift=0.0, gravity=0.3, gap=0.004,
         W=lambda P3: hang(f, P3), jitter=0.12)
    W1 = hang(f, e[None])
    a = np.arange(14) / 14 * 2 * np.pi
    for dz in (0.0, 0.008):
        f.smith.tube(e + np.stack([np.cos(a) * r * 0.62, np.sin(a) * r * 0.55, 0 * a + dz], 1), 0.0026, 'Spine2', seg=5, closed=True, W=np.repeat(W1, 14, 0))
    return P


def jasmine(f, c, axis, r=0.028, n=20, rows=2):
    """A string of white buds wound at the nape."""
    from jewel import frame_of
    R = frame_of(axis)
    white = matte('#f6f1e2')
    for k in range(rows):
        for i in range(n):
            a = (i + 0.5 * k) / n * 2 * np.pi
            p = np.asarray(c) + np.array([np.cos(a) * r, np.sin(a) * r, (k - rows / 2) * 0.009]) @ R
            f.smith.ball(p, 0.0062, 'Head', white, scale=(1, 1, 1.25))


# -- Hanumān ----------------------------------------------------------------------------

def dress_hanuman(f):
    J = f.J
    knee = J['LeftLeg'][2]
    silk = dict(base=RED, gold=GOLDTHREAD, bottom=[(0.0, 0.012, 'solid'), (0.016, 0.034, 'temple'), (0.054, 0.006, 'solid')], butti='flower', butti_gap=0.085, butti_size=0.026)
    f.log('dhoti')
    dhoti(f, silk, GOLDTHREAD, SAFFRON, knee - 0.10)
    f.log('gold')
    rg.crown(f)
    rg.earrings(f, 'kundala')
    rg.collar_plate(f, 0.055, leaves=9)
    rg.garland(f, 0.20, r=0.0045, half=0.088, pendant=RUBY, every=6, alt=matte('#7a2410', 0.1), pend_h=0.05)
    rg.armlet(f)
    rg.cuffs(f)
    rg.anklets(f)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#3a1c0a', '#a86428', '#a4683a', '#d2a06a')
    mane(f)
    whiskers(f)


# -- Sītā -----------------------------------------------------------------------------------

def dress_sita(f):
    J, B = f.J, f.body
    top, hem = J['Hips'][2] + 0.075, 0.018
    yellow, maroon = '#d99a1c', '#8c1a22'
    silk = dict(base=yellow, gold=GOLDTHREAD, second=(maroon, 0.075), bottom=[(0.006, 0.008, 'solid'), (0.022, 0.036, 'paisley'), (0.066, 0.006, 'solid')], butti='flower', butti_gap=0.075, butti_size=0.016, dirt=0.5)
    f.log('blouse')
    N = J['Neck']
    f.shell('Blouse', f.torso_phi(lerp(J['Spine1'], J['Spine2'], 0.65)[2], neck_r=0.082, neck_drop=0.115, sleeve=0.52, back_drop=0.13), off=0.0035, px=(512, 192), relax=10,
            base=maroon, gold=GOLDTHREAD, bottom=[(0.0, 0.007, 'solid')], butti='flower', butti_gap=0.032, butti_size=0.009)
    f.log('sari')
    f.skirt('Sari', top, hem, ease=0.007, flare=0.045, fold=0.012, folds=9, **silk).px = (704, 448)
    f.pleats('SariPleats', 0.02, top + 0.004, hem + 0.004, 0.085, 0.20, n=8, depth=0.011, rows=90, cols=120, gap=0.006, **{**silk, 'butti': None}).px = (320, 448)
    # The pallu: tucked in at the right of the waist, up across the breast,
    # over the left shoulder and down the back.
    srf = f.surfaces()
    pts, nor = [], []
    sx = J['LeftArm'][0] * 0.80
    for t in np.linspace(-0.04, 0.92, 13):
        x = lerp(-0.095, sx, np.clip(t, 0, 1) ** 0.9)
        z = lerp(top - 0.012, N[2] - 0.045, t if t < 0 else t ** 1.12)
        pts.append([x, f.front(x, z, srf) - 0.006, z])
        nor.append([1.6 * x, -1, 0.12])
    s0 = B.surface.ray(np.array([sx, N[1], N[2] + 0.3]), (0, 0, -1), 0.6)[0]
    pts += [s0 + [0, -0.03, 0.004], s0 + [0, 0.0, 0.010], s0 + [0, 0.04, 0.002]]
    nor += [[0, -0.5, 1], [0, 0, 1], [0, 0.5, 1]]
    for z in np.linspace(N[2] - 0.06, N[2] - 0.80, 14):
        y = f.rear(sx, z, srf)
        pts.append([sx, y + 0.008, z])
        nor.append([0, 1, 0.1])
    pts = np.array(pts, float)
    s = f.strip('Pallu', pts, 0.34, rows=150, cols=52, pleat=0.007, npleat=6, normals=np.array(nor),
                widths=[0.22, 0.42, 0.56, 0.48, 0.30, 0.27, 0.42, 0.62, 0.76, 0.84], gap=0.006, frames=40, bend=0.12, base=yellow, gold=GOLDTHREAD, second=(maroon, 0.16),
                bottom=[(0.006, 0.010, 'solid'), (0.026, 0.050, 'paisley'), (0.086, 0.030, 'temple'), (0.13, 0.008, 'solid')], sides=[(0.0, 0.004, 'solid'), (0.007, 0.018, 'vine'), (0.028, 0.003, 'solid')], dirt=0.25)
    s.px = (192, 960)
    f.log('jewels')
    rg.tikka(f)
    rg.earrings(f, 'jhumka')
    rg.garland(f, 0.045, r=0.0026, half=0.066, pendant=None, surf=f.surfaces())
    rg.garland(f, 0.125, r=0.0022, half=0.072, pendant=RUBY, color=matte('#1a1210', 0.2), every=5, alt=GOLD, surf=f.surfaces(), pend_h=0.024)
    rg.bangles(f, 5, colors=(GOLD, matte('#b01020', 0.25), GOLD, matte('#b01020', 0.25), GOLD))
    rg.anklets(f, t=0.93, r=0.0028)
    f.log('hair')
    sheets(f, '#0b0705', '#22140d', '#0b0705', '#22140d', density=95)
    combed(f, fine=520, front=0.054)
    nape = B.h(0, 0.172, -0.052)
    plait(f, nape, length=0.56)
    jasmine(f, nape + [0, 0.006, 0.0], (0, 0.75, -0.65), r=0.024, n=16)


def sita_marks(body, col, rough, rel, N, P):
    # A bindi, and vermilion in the parting.
    r = np.linalg.norm(rel[..., [0, 2]] - np.array([0, 0.0225]), axis=-1)
    f = (N[..., 1] < -0.4) & (rel[..., 1] < 0.03)
    m = smooth(0.0044, 0.0036, r) * f
    col = mix(col, srgb('#a00c18'), m * 0.96)
    p = smooth(0.0024, 0.0012, np.abs(rel[..., 0])) * smooth(0.058, 0.064, rel[..., 2]) * (N[..., 2] > 0.1) * (rel[..., 1] < 0.07)
    return mix(col, srgb('#9c1616'), p * 0.9), rough


def long_cap(front=0.058, parted=False):
    def fn(body, rel, N):
        x = np.abs(rel[..., 0])
        e = hairline(rel, front) + 0.0030 * noise(rel.shape[:2], rel.shape[0] / 220, 6, 2)
        part = 1 - parted * smooth(0.0016, 0.0008, x) * (rel[..., 1] < 0.075) * (rel[..., 2] > 0.04) * 0.9
        return smooth(-0.003, 0.009, e) * smooth(-0.075, -0.05, rel[..., 2]) * part
    return fn


# -- Rāvaṇa -----------------------------------------------------------------------------------

def tripundra(color='#e8e2d4', dot='#b01018'):
    """Three lines of ash across the brow: a devotee of Śiva."""
    def fn(body, col, rough, rel, N, P):
        f = (N[..., 1] < -0.2) & (rel[..., 1] < 0.035)
        x = np.abs(rel[..., 0])
        m = 0
        for z in (0.0285, 0.0360, 0.0435):
            m = np.maximum(m, smooth(0.0022, 0.0014, np.abs(rel[..., 2] - z + 0.9 * x ** 2 * 3)) * smooth(0.033, 0.029, x))
        m = m * f * (0.75 + 0.25 * noise(m.shape, 6, 3, 2))
        c = smooth(0.0042, 0.0034, np.hypot(rel[..., 0], (rel[..., 2] - 0.0335) * 0.8)) * f
        return mix(mix(col, srgb(color), m * 0.85), srgb(dot), c * 0.95), rough + 0.2 * m
    return fn


def dress_ravana(f):
    J = f.J
    ankle = J['LeftFoot'][2]
    silk = dict(base='#6d0f1e', gold='#e8b860', bottom=[(0.0, 0.014, 'solid'), (0.020, 0.050, 'paisley'), (0.076, 0.026, 'temple'), (0.106, 0.008, 'solid')], butti='paisley', butti_gap=0.095, butti_size=0.034)
    f.log('robes')
    top = dhoti(f, silk, '#e8b860', '#c98a1e', ankle + 0.10, fan=0.06, plate=0.090, gem=SAPPHIRE, flare=0.05)
    shawl(f, dict(base='#b8781a', gold='#f0c878', second=('#6d0f1e', 0.10), bottom=[(0.004, 0.010, 'solid'), (0.022, 0.050, 'diamond'), (0.082, 0.008, 'solid')], top=[(0.004, 0.010, 'solid'), (0.022, 0.050, 'diamond')], sides=[(0.0, 0.006, 'solid'), (0.010, 0.022, 'vine')]), back=0.75, front=0.72)
    f.log('regalia')
    srf = f.surfaces()
    rg.crown(f, height=1.22, gems=(SAPPHIRE, RUBY), front=SAPPHIRE, plates=7, plate_h=0.088)
    rg.earrings(f, 'kundala', SAPPHIRE, r=0.020)
    rg.collar_plate(f, 0.075, width=0.030, gems=(SAPPHIRE, RUBY), leaves=11, half=0.080, leaf_h=0.040)
    rg.garland(f, 0.19, r=0.0055, half=0.095, pendant=SAPPHIRE, color=PEARL, every=5, alt=GOLD, surf=srf, pend_h=0.05)
    rg.garland(f, 0.28, r=0.0048, half=0.102, pendant=RUBY, surf=srf, every=7, alt=RUBY, pend_h=0.060)
    rg.armlet(f, gem=SAPPHIRE, width=0.034, h=0.078)
    rg.cuffs(f, gem=SAPPHIRE, width=0.062)
    rg.anklets(f, r=0.006)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#060507', '#1c1a22', '#060507', '#1c1a22', density=80)
    mane(f, count=460, length=0.27, width=0.030, curl=0.16)
    beard(f, count=0, moustache=0.075, curl=0.85)


# -- Rākṣasas -----------------------------------------------------------------------------------

def dress_guard(f):
    J, B = f.J, f.body
    knee = J['LeftLeg'][2]
    wool = dict(base='#3a1512', gold='#8a6a3a', bottom=[(0.0, 0.012, 'solid'), (0.018, 0.030, 'temple')], dirt=0.8, rough=0.8)
    f.log('cloth and leather')
    dhoti(f, wool, '#6a5030', '#241a14', knee - 0.02, fan=0.10, plate=0.085, gem=RUBY, ends=False, back=False, sash_look=dict(leather=True, bottom=(), top=()))
    bottom = lerp(J['Hips'], J['Spine'], 0.9)[2]
    f.shell('Cuirass', f.torso_phi(bottom, neck_r=0.088, neck_drop=0.05, sleeve=0.10, back_drop=0.03), off=0.010, px=(640, 320), relax=16,
            base='#38241a', gold='#a87c3c', leather=True, rough=0.55, bottom=[(0.0, 0.012, 'solid'), (0.02, 0.032, 'vine')], stripes=('#1e120c', 0.085, 0.006), dirt=0.3)
    iron, brass = matte('#6a665f', 0.95), matte('#b88a48', 1.0)
    rg.shoulder_plates(f, iron, trim=brass, stud=brass)
    N = J['Neck']
    rg.boss(f, np.array([0, 0, lerp(J['Spine2'], N, 0.42)[2]]), r=0.060, color=brass, gem=RUBY)
    srf = f.surfaces()
    for z in np.linspace(bottom + 0.05, lerp(J['Spine2'], N, 0.1)[2], 4):       # rows of rivets
        for x in np.linspace(-0.13, 0.13, 7):
            hit = srf[-1].ray(np.array([x, -0.6, z]), (0, 1, 0), 1.0)
            if hit:
                f.smith.ball(hit[0], 0.0055, 'Spine1', brass, W=B.weights_at(hit[0][None]))
    for a, b, t, w in (('ForeArm', 'Hand', 0.42, 0.13), ('Leg', 'Foot', 0.45, 0.20)):
        for s in ('Left', 'Right'):
            p, q = J[s + a], J[s + b]
            ax = unit(q - p)
            L = np.linalg.norm(q - p)
            rows = []
            for u in np.linspace(t - w / L / 2, t + w / L / 2, 6):
                P, _ = f.limb(s + a, s + b, u, n=20, gap=0.006)
                rows.append(P)
            G = np.array(rows)
            c = G.mean(1, keepdims=True)
            flare = 1 + 0.10 * np.abs(np.linspace(-1, 1, 6)) ** 2
            G = c + (G - c) * flare[:, None, None]
            i = (np.arange(5)[:, None] * 20 + np.arange(20)[None]).ravel()
            j = (np.arange(5)[:, None] * 20 + (np.arange(20)[None] + 1) % 20).ravel()
            F = np.concatenate([np.stack([i, i + 20, j + 20], 1), np.stack([i, j + 20, j], 1)])
            from core import vertex_normals
            if (vertex_normals(G.reshape(-1, 3), F) * (G - c).reshape(-1, 3)).sum() < 0:
                F = F[:, ::-1]
            f.smith.add(G.reshape(-1, 3), F, s + a, iron)
            for g in (G[0], G[-1]):
                f.smith.tube(g, 0.0042, s + a, seg=5, closed=True, color=brass)
            f.smith.tube(G[2] + unit(G[2] - c[2]) * 0.001, 0.003, s + a, seg=5, closed=True, color=brass)
            del ax
    rg.horns(f, length=0.15, r=0.019)
    rg.fangs(f)
    ring, c = rg.head_ring(f, 0.047, 40, 0.004 * B.s, 0.1)
    f.smith.sweep(ring, [(-0.002, -0.010), (0.004, -0.009), (0.0028, 0), (0.004, 0.009), (-0.002, 0.010)], 'Head', color=iron)
    f.smith.leaf(ring[0] + np.array([0, -0.004, -0.008]), (0, -1, 0.1), 0.034, 0.055, 'Head', gem=RUBY)
    rg.earrings(f, 'kundala', RUBY, r=0.018)
    f.log('hair')
    sheets(f, '#080605', '#2a1a12', '#080605', '#2a1a12', density=66)
    mane(f, count=300, length=0.20, width=0.030, curl=0.2)
    beard(f, count=900, length=0.070, width=0.011, point=0.6, moustache=0.050, curl=-0.1)


def dress_rakshasi(f):
    J, B = f.J, f.body
    top, hem = J['Hips'][2] + 0.075, 0.05
    N = J['Neck']
    f.log('cloth')
    f.shell('Blouse', f.torso_phi(lerp(J['Spine1'], J['Spine2'], 0.45)[2], neck_r=0.085, neck_drop=0.10, sleeve=0.32, back_drop=0.08), off=0.0045, px=(512, 192), relax=10,
            base='#1d2c4e', gold='#b88a48', bottom=[(0.0, 0.010, 'solid'), (0.014, 0.020, 'temple')], butti='flower', butti_gap=0.040, butti_size=0.012)
    rag = dict(base='#3a1230', gold='#b88a48', bottom=[(0.0, 0.010, 'solid'), (0.016, 0.040, 'diamond'), (0.062, 0.007, 'solid')], butti='flower', butti_gap=0.08, butti_size=0.02, dirt=0.5)
    f.skirt('Skirt', top, hem, ease=0.007, flare=0.06, fold=0.016, folds=9, **rag).px = (704, 384)
    f.pleats('SkirtPleats', 0.0, top + 0.004, hem + 0.01, 0.085, 0.18, n=6, depth=0.012, rows=80, cols=96, **{**rag, 'butti': None}).px = (256, 384)
    f.sash('Sash', top - 0.030, top + 0.034, thick=0.012, base='#8a5a1a', gold='#d0a050', bottom=[(0.004, 0.008, 'solid')], top=[(0.004, 0.008, 'solid')]).px = (640, 96)
    f.log('jewels')
    srf = f.surfaces()
    rg.belt(f, top, RUBY, width=0.018, surf=srf, plate=0.055)
    bone = matte('#d8ccb0')
    rg.garland(f, 0.07, r=0.0060, half=0.072, color=bone, surf=srf, every=4, alt=RUBY)
    rg.garland(f, 0.15, r=0.0045, half=0.080, pendant=RUBY, surf=srf, every=6, alt=bone)
    rg.earrings(f, 'kundala', RUBY, r=0.021)
    rg.bangles(f, 5)
    rg.armlet(f, plate=False, width=0.022)
    rg.anklets(f, r=0.004)
    rg.horns(f, length=0.085, r=0.012, spread=0.7, color='#3a2c34', tip='#120c10', rings=7)
    rg.fangs(f, length=0.006, r=0.0018)
    f.log('hair')
    sheets(f, '#0a0608', '#3a1c28', '#0a0608', '#3a1c28', density=64)
    mane(f, count=520, length=0.40, width=0.034, curl=0.16, zmax=0.09, layer=0.024)
    combed(f, count=300, front=0.056, length=0.14, gather=(0, 0.20, -0.02), fine=300)


# -- the vānaras and the bear ------------------------------------------------------------------

def dress_angada(f):
    J = f.J
    knee = J['LeftLeg'][2]
    silk = dict(base='#0f5a3a', gold=GOLDTHREAD, bottom=[(0.0, 0.012, 'solid'), (0.016, 0.034, 'diamond'), (0.054, 0.006, 'solid')], butti='flower', butti_gap=0.085, butti_size=0.024)
    f.log('dhoti')
    dhoti(f, silk, GOLDTHREAD, '#d9a02c', knee - 0.04, fan=0.09, plate=0.062, gem=EMERALD, sash_look=dict(gold='#0f5a3a'))
    f.log('gold')
    rg.crown(f, height=0.80, gems=(EMERALD, RUBY), front=EMERALD, plates=5, plate_h=0.060)
    rg.earrings(f, 'kundala', EMERALD, r=0.015)
    rg.collar_plate(f, 0.045, width=0.018, gems=(EMERALD, RUBY), leaves=7, leaf_h=0.024)
    rg.garland(f, 0.15, r=0.0045, half=0.082, pendant=EMERALD, color=PEARL, every=5, alt=GOLD, pend_h=0.036)
    rg.armlet(f, gem=EMERALD, width=0.022, h=0.05)
    rg.cuffs(f, gem=EMERALD, width=0.040)
    f.log('hair')
    sheets(f, '#5a3410', '#d09a4a', '#b98a4a', '#e4c48a')
    mane(f, count=360, length=0.17, curl=0.14)
    whiskers(f, count=260, length=0.034)


def bear(B):
    """A bear king: a long deep muzzle, small eyes under a heavy brow."""
    L = B.rel(B.lips)
    push(B, L + (0, 0.0, 0.010), (0.034, 0.050, 0.030), (0, -0.036, 0.002))
    push(B, L + (0, -0.02, 0.026), (0.022, 0.034, 0.014), (0, -0.020, 0.004))
    push(B, (0, -0.045, -0.034), (0.019, 0.026, 0.014), (0, -0.004, 0.004))
    scale_about(B, (0, -0.045, -0.040), (0.024, 0.034, 0.016), (1.45, 1, 1.0))
    push(B, (0, -0.03, -0.004), (0.018, 0.022, 0.020), (0, -0.007, 0))
    for d in (-1, 1):
        push(B, (d * 0.028, -0.03, 0.021), (0.024, 0.026, 0.009), (0, -0.007, -0.0015))
        push(B, (d * 0.058, 0.01, -0.045), (0.024, 0.04, 0.035), (d * 0.010, 0, 0))
        # The human ears go; a bear's sit high.
        e = B.rel(B.ear[d])
        w = smooth(0.0, 0.010, (B.rel(B.V)[:, 0] - (e[0] - d * 0.012)) * d) * blob(B.rel(B.V), e, (0.03, 0.035, 0.05))
        B.V[:, 0] -= w * (B.V[:, 0] - (B.O[0] + (e[0] - d * 0.012) * B.s)) * 0.8


def bare_bear(body, P, N, rel, face):
    L = body.rel(body.lips)
    nose = blob(rel, (0, -0.072, -0.036), (0.017, 0.020, 0.011))
    lips = blob(rel, L + (0, -0.03, 0), (0.030, 0.03, 0.006))
    b = np.maximum(smooth(0.35, 0.7, nose), smooth(0.4, 0.8, lips))
    for d in (-1, 1):
        b = np.maximum(b, smooth(0.016, 0.012, np.linalg.norm(P - body.eyes[d][0], axis=-1) / body.s))
    return np.maximum(b, 0.8 * bare_vanara(body, P, N, rel, face * 0) * (P[..., 2] < body.heads['Spine2'][2] + 9) * (np.abs(P[..., 0]) > 0.3))


def bear_nose(body, col, rough, rel, N, P):
    m = smooth(0.35, 0.65, blob(rel, (0, -0.074, -0.034), (0.017, 0.020, 0.011)))
    pale = blob(rel, body.rel(body.lips) + (0, -0.02, 0.014), (0.036, 0.06, 0.034)) * smooth(0.01, -0.03, rel[..., 1])
    col = mix(col, col * 0.4 + srgb('#a8886a') * 0.55, pale * 0.75)
    chest = blob(P - np.array([0, body.heads['Neck'][1] - 0.1, body.heads['Neck'][2] - 0.16]), (0, 0, 0), (0.13, 0.25, 0.035)) * (N[..., 1] < 0)
    col = mix(col, srgb('#d8c49a'), np.clip(chest * 1.3, 0, 0.8))
    return mix(col, np.array([0.012, 0.010, 0.010]), m), rough * (1 - 0.5 * m)


def dress_jambavan(f):
    J, B = f.J, f.body
    knee = J['LeftLeg'][2]
    wool = dict(base='#7a3a16', gold='#c89a4a', bottom=[(0.0, 0.012, 'solid'), (0.018, 0.030, 'diamond'), (0.052, 0.006, 'solid')], dirt=0.4, rough=0.75)
    f.log('dhoti')
    dhoti(f, wool, '#c89a4a', '#4a2210', knee - 0.06, fan=0.09, plate=0.066, gem=RUBY)
    shawl(f, dict(base='#b8701e', gold='#e0b060', bottom=[(0.004, 0.012, 'solid'), (0.022, 0.040, 'temple')], top=[(0.004, 0.012, 'solid'), (0.022, 0.040, 'temple')], sides=[(0.0, 0.006, 'solid')], dirt=0.2, rough=0.8), back=0.62, front=0.55, width=0.22)
    f.log('beads')
    seed_ = matte('#5a2410', 0.05)
    srf = f.surfaces()
    rg.garland(f, 0.10, r=0.0075, half=0.085, color=seed_, surf=srf, every=6, alt=GOLD, gap=0.012)
    rg.garland(f, 0.22, r=0.0075, half=0.098, color=seed_, pendant=RUBY, surf=srf, every=6, alt=GOLD, pend_h=0.045, gap=0.012)
    rg.cuffs(f, width=0.036, style='rolled')
    rg.armlet(f, plate=False, width=0.026)
    ring, _ = rg.head_ring(f, 0.055, 40, 0.012 * B.s, 0.10)
    f.smith.sweep(ring, [(-0.002, -0.008), (0.004, -0.007), (0.0025, 0), (0.004, 0.007), (-0.002, 0.008)], 'Head')
    f.smith.leaf(ring[0] + np.array([0, -0.004, -0.006]), (0, -1, 0.1), 0.036, 0.058, 'Head', gem=RUBY)
    # Round furred ears, high on the head.
    dark, inner = matte('#33221a'), matte('#7a5442')
    for d in (-1, 1):
        h = B.surface.ray(B.h(d * 0.02, 0.07, 0.03), unit(np.array([d * 0.78, 0.0, 0.62])), 0.3)
        c = h[0] + unit(np.array([d * 0.7, 0, 0.7])) * 0.012 * B.s
        from jewel import frame_of
        R = frame_of(unit(np.array([d * 0.25, -1.0, 0.15])))
        f.smith.ball(c, 0.030 * B.s, 'Head', dark, rings=8, segs=14, scale=(1, 1, 0.45), R=R)
        f.smith.ball(c + unit(np.array([d * 0.25, -1.0, 0.15])) * 0.008 * B.s, 0.020 * B.s, 'Head', inner, rings=6, segs=12, scale=(1, 1, 0.45), R=R)
        P = c + (np.stack([np.cos(np.linspace(0, 6.28, 46)), np.sin(np.linspace(0, 6.28, 46)), 0 * np.arange(46)], 1) @ R) * 0.026 * B.s
        grow(f, P, unit(P - c), lambda p, n, t, c=c: unit(p - c), 0.022, 0.012, FUR, segs=2, lift=0.2, gravity=0, gap=0.0, W=lambda P3: hang(f, P3), jitter=0.3)
    f.log('fur')
    sheets(f, '#241812', '#6a5644', '#33221a', '#5c4434', grey=0.05)

    def everywhere(P, N):
        r = B.rel(P)
        hidden = f.covered([s for s in f.sheets if s.covers])
        del hidden
        face = (r[:, 1] < 0.012) & (r[:, 2] > -0.105) & (np.abs(r[:, 0]) < 0.047)
        hands = np.zeros(len(P))
        for s in ('Left', 'Right'):
            hands = np.maximum(hands, np.linalg.norm(P - J[s + 'HandMiddle1'], axis=1) < 0.085)
        head = r[:, 2] > -0.11
        low = (P[:, 2] < J['Hips'][2] + 0.10) & (P[:, 2] > knee - 0.03) & (np.abs(P[:, 0]) < 0.33)
        return (~face) * (1 - hands) * (P[:, 2] > 0.10) * (~low) * (1 + 1.6 * head)
    tufts(f, 3600, everywhere, length=0.040, width=0.016, lift=0.28)
    whiskers(f, count=260, length=0.060, width=0.016)
    beard(f, count=200, length=0.10, width=0.018, moustache=0, hair=(0.0, 0.25, 1.0, 0.75), shape=lambda r: (r[:, 2] < -0.075) * 1.0)


def rakshasa_ears(B):
    """Ears drawn up and back to points."""
    for d in (1, -1):
        e = B.rel(B.ear[d])
        r = B.rel(B.V)
        near = np.clip((r[:, 0] * d - (e[0] * d - 0.012)) / 0.01, 0, 1)
        up = np.clip((r[:, 2] - e[2]) / 0.03, 0, 1) ** 2 * np.clip((e[2] + 0.055 - r[:, 2]) / 0.012, 0, 1)
        w = near * up * np.exp(-((r[:, 1] - e[1]) / 0.03) ** 2)
        B.V = B.V + w[:, None] * np.array([d * 0.008, 0.014, 0.022]) * B.s


ROLES = {
    # "His body was like a mountain... his face was red like the rising sun."
    'hanuman': dict(
        expression={'browDownLeft': 0.15, 'browDownRight': 0.15, 'mouthSmile': 0.18},
        shape=both(heroic(), sculpt(1.0), vanara(1.45)), dress=dress_hanuman, skin_size=2048,
        look=dict(skin='#c98a60', face='#cc7252', face_w=0.75, lips='#a8443a', lips_w=0.5, warm='#c23a28', blush=0.9, kohl=0.6, iris='#8a4a12', brow='#3a1c0a', lash='#140a06',
                  fur=dict(color='#a4683a', light='#d2a06a', bare=bare_vanara, depth=0.24), marks=[tilak()],
                  cap=('#3a1e0c', under_crown(0.052)), rough=0.5),
    ),
    # "She was clad in a single yellow cloth... beautiful, like a diamond covered in dust."
    'sita': dict(
        expression={'browInnerUp': 0.22, 'mouthSmile': 0.22, 'eyeBlinkLeft': 0.06, 'eyeBlinkRight': 0.06},
        shape=graceful(1.0, 1.0), dress=dress_sita, skin_size=2048,
        look=dict(skin='#cf966c', contrast=0.62, reds=0.7, lips='#b03840', lips_w=0.45, warm='#cc5344', blush=1.0, kohl=0.85, shadow=0.35, iris='#c47e3c', brow='#120a06', lash='#080504',
                  marks=[makeup(), sita_marks], cap=('#0c0806', long_cap(0.054, parted=True)), rough=0.48),
    ),
    # "His complexion was like a dark cloud... robes of gold and crimson."
    'ravana': dict(
        expression={'browDownLeft': 0.55, 'browDownRight': 0.55, 'noseSneerLeft': 0.15, 'noseSneerRight': 0.15, 'mouthSmile': 0.10},
        shape=both(heroic(0.9, 0.006), sculpt(1.0)), dress=dress_ravana, skin_size=2048,
        look=dict(skin='#565b74', reds=0.55, lips='#5a3440', lips_w=0.6, warm='#6a3a4a', blush=0.5, kohl=0.9, iris='#a8501a', brow='#050405', lash='#050405', brow_w=1.7,
                  marks=[tripundra()], cap=('#0a090c', under_crown(0.050)), rough=0.46),
    ),
    # The Rākṣasa guards and Kiṅkaras: "fierce, with terrible forms".
    'guard': dict(
        expression={'browDownLeft': 0.9, 'browDownRight': 0.9, 'noseSneerLeft': 0.6, 'noseSneerRight': 0.6, 'mouthFrown': 0.4},
        shape=both(heroic(0.9, 0.006), sculpt(1.0), lambda B: rakshasa_ears(B)), dress=dress_guard, skin_size=1024,
        look=dict(skin='#69705a', reds=0.6, contrast=1.15, lips='#4a3230', lips_w=0.6, warm='#7a3a2a', blush=0.7, kohl=0.9, shadow=1.0, iris='#d8781a', brow='#080605', lash='#080605', brow_w=1.8,
                  marks=[stubble()], cap=('#0c0908', long_cap(0.062)), rough=0.52),
    ),
    # The Rākṣasīs who guard Sītā in the grove.
    'rakshasi': dict(
        expression={'browDownLeft': 0.35, 'browDownRight': 0.35, 'mouthSmile': 0.30, 'noseSneerLeft': 0.08, 'noseSneerRight': 0.08},
        shape=both(graceful(1.1, 1.0), lambda B: rakshasa_ears(B)), dress=dress_rakshasi, skin_size=1024,
        look=dict(skin='#86667f', contrast=0.65, reds=0.55, marks=[makeup(lid='#2c1030', lip='#6a1230', wing=1.0)], lips='#5a1a2e', lips_w=0.6, warm='#a04468', blush=0.8, kohl=1.0, shadow=0.5, iris='#e0a020', brow='#0a0608', lash='#0a0608', brow_w=1.6,
                  cap=('#0c080a', long_cap(0.060)), rough=0.5),
    ),
    # Aṅgada, Vālī's son, the young crown prince who led the search party south.
    'angada': dict(
        expression={'browInnerUp': 0.2, 'mouthSmile': 0.25},
        shape=both(heroic(0.7, 0.002), sculpt(0.9), vanara(1.25, 1.2)), dress=dress_angada, skin_size=1024,
        look=dict(skin='#d09a6a', face='#cf8058', face_w=0.7, lips='#a84c3c', lips_w=0.5, warm='#c24a30', blush=0.8, kohl=0.5, iris='#7a5014', brow='#5a3410', lash='#1a0e06',
                  fur=dict(color='#b98a4a', light='#e4c48a', bare=bare_vanara, depth=0.22), marks=[tilak('#c81a1a')],
                  cap=('#5a3812', under_crown(0.052)), rough=0.5),
    ),
    # Jāmbavān, king of the bears, oldest of the party, who woke Hanumān to his powers.
    'jambavan': dict(
        expression={'browInnerUp': 0.3},
        shape=both(sculpt(0.6, 0.0), bear), dress=dress_jambavan, skin_size=1024,
        look=dict(skin='#4a3428', reds=0.5, lips='#241814', lips_w=0.7, warm='#5a3020', blush=0.2, kohl=0.8, iris='#6a3a10', brow='#8a7a68', lash='#0a0806', brow_w=0.4,
                  fur=dict(color='#3c281d', light='#6a4c36', bare=bare_bear, depth=0.34, grey=0.55), marks=[bear_nose], rough=0.6),
    ),
}
