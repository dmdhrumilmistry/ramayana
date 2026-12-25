"""The cast: what each of them looks like and wears."""

import numpy as np
from core import Surface, unit, lerp, smooth, srgb, mix, noise
from groom import strand_sheet, fur_sheet, whisker_sheet, MASS, BREAK, THIN, STRAY
from jewel import GOLD, RUBY, EMERALD, SAPPHIRE, PEARL, matte, petal
import regalia as rg
from physique import sculpt
from grace import graceful, makeup
import skin
import child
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


def outline(*points, passes=6):
    """Set the face seen from the side. points: (height, how far forward its
    middle line is to stand there, half width and half height of what moves)."""
    def fn(B):
        F = B.tris['Skin']
        F = F[(B.rel(B.V[F[:, 0]])[:, 2] > -0.16)]
        for _ in range(passes):
            srf = Surface(B.V, F)
            for z, y, rx, rz in points:
                h = srf.ray(B.h(0, -0.30, z), (0, 1, 0), 0.6)
                if h:
                    now = B.rel(h[0][None])[0][1]
                    push(B, (0, now, z), (rx, 0.050, rz), (0, (y - now) * 0.6, 0))
    return fn


# A straight nose that stands clear of the lip, and a chin under the lip.
MANLY = outline((-0.020, -0.043, 0.010, 0.012), (-0.032, -0.0520, 0.0090, 0.008), (-0.043, -0.0585, 0.0105, 0.010), (-0.058, -0.0415, 0.014, 0.006), (-0.098, -0.0365, 0.024, 0.009), (-0.111, -0.0435, 0.026, 0.013))
FAIR = outline((-0.032, -0.0560, 0.0085, 0.009), (-0.080, -0.0390, 0.018, 0.007), (-0.0885, -0.0315, 0.022, 0.007), (-0.100, -0.0345, 0.022, 0.012), (-0.112, -0.0230, 0.022, 0.010))


# Ravi Varma's women: a straight nose with a soft tip, a small mouth, a round chin.
VARMA = outline((-0.014, -0.0365, 0.0085, 0.010), (-0.026, -0.0455, 0.0085, 0.008), (-0.037, -0.0525, 0.0090, 0.009), (-0.048, -0.0440, 0.012, 0.005), (-0.080, -0.0385, 0.016, 0.007), (-0.0885, -0.0325, 0.020, 0.007), (-0.100, -0.0350, 0.024, 0.012), (-0.112, -0.0260, 0.026, 0.010))


def lovely(B):
    """A full, soft oval: rounded cheeks and jaw, the brows close over calm eyes."""
    L = B.rel(B.lips)
    for d in (-1, 1):
        push(B, (d * 0.050, 0.004, -0.056), (0.020, 0.036, 0.026), (d * 0.0034, -0.0016, 0))        # cheeks
        push(B, (d * 0.040, 0.004, -0.092), (0.020, 0.036, 0.020), (d * 0.0046, -0.0014, 0.0004))   # jaw
        push(B, (d * 0.018, -0.02, -0.108), (0.016, 0.030, 0.014), (d * 0.0024, -0.0008, 0.0006))   # chin
        push(B, (d * 0.036, -0.03, 0.022), (0.024, 0.030, 0.010), (0, 0, -0.0016))                  # brows
        push(B, (d * 0.013, -0.03, 0.017), (0.012, 0.030, 0.010), (0, 0, 0.0030))
        push(B, (d * 0.056, 0.01, 0.040), (0.020, 0.040, 0.026), (-d * 0.0022, 0, 0))               # temples
        push(B, L + (d * 0.024, 0.006, 0), (0.009, 0.020, 0.008), (0, 0, 0.0008))
    scale_about(B, L, (0.028, 0.030, 0.014), (0.90, 1, 1.12))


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

def maruti(B):
    """Hanumān's face as the old prints draw it: the upper lip swells into two
    round lobes with a cleft between, under a small nose."""
    L = B.rel(B.lips)
    # Thin lips: the muzzle is what swells, not the mouth.
    scale_about(B, L, (0.036, 0.040, 0.016), (1.12, 1, 0.42))
    for d in (-1, 1):
        push(B, L + (d * 0.0190, 0.0, 0.0130), (0.0230, 0.045, 0.0200), (d * 0.0030, -0.0070, 0.0006))
        push(B, L + (d * 0.0340, 0.014, 0.0020), (0.0180, 0.040, 0.0220), (d * 0.0050, -0.0070, 0))
        push(B, L + (d * 0.0240, 0.0, 0.0005), (0.0120, 0.040, 0.0060), (d * 0.0015, 0, 0.0022))
    for d in (-1, 1):
        push(B, L + (d * 0.0300, 0.006, -0.0010), (0.0140, 0.030, 0.0100), (0, 0.0010, 0.0034))
    push(B, L + (0, 0.0, 0.0125), (0.0042, 0.030, 0.0100), (0, 0.0034, 0))
    push(B, L + (0, 0.0, -0.0140), (0.0340, 0.040, 0.0130), (0, -0.0030, 0))
    # A small nose, and the brows lifted clear of the eyes.
    scale_about(B, (0, -0.035, -0.022), (0.020, 0.030, 0.022), (0.86, 0.92, 0.94))
    for d in (-1, 1):
        push(B, (d * 0.028, -0.030, 0.024), (0.022, 0.030, 0.009), (0, 0.0030, 0.0040))
        push(B, (d * 0.014, -0.030, 0.017), (0.013, 0.030, 0.010), (0, 0.0020, 0.0052))


def rosy(color='#d9736c', line='#8c2430', w=0.60):
    """The blush over the whole muzzle, from under the nose to the chin, and the
    mouth as one long line, turned a little up at the ends."""
    def fn(body, col, rough, rel, N, P):
        L = body.rel(body.lips)
        x, z = np.abs(rel[..., 0]), rel[..., 2] - L[2]
        front = smooth(0.030, 0.0, rel[..., 1])
        m = smooth(1.15, 0.45, np.hypot(x / 0.044, (z - 0.004) / 0.027)) * front
        k = np.exp(-((z - 7.0 * np.clip(x - 0.012, 0, 1) ** 2) / 0.0012) ** 2) * smooth(0.036, 0.028, x) * front
        col = mix(col, srgb(color), m * w)
        return mix(col, srgb(line), np.clip(k, 0, 1) * 0.60), rough - 0.04 * m
    return fn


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


# Where each kind of hair lies on its sheet: long locks in eight columns, tufts
# of fur in four, and patches of short single hairs in four.
HAIR, FUR, WHISK = (0.0, 0.25, 1.0, 0.75), (0.5, 0.0, 0.5, 0.25), (0.0, 0.0, 0.25, 0.25)


def sheets(f, root, tip, fur_root, fur_tip, whisk=None, down=None, grey=0.0):
    k = f.hk
    a, b = whisk or (root, tip)
    f.hair_sheet[256 * k:, :] = strand_sheet((768 * k, 1024 * k), root, tip, seed=2, k=k, grey=grey)
    f.hair_sheet[:256 * k, 512 * k:] = fur_sheet((256 * k, 512 * k), fur_root, fur_tip, seed=4, k=k, grey=grey)
    f.hair_sheet[:256 * k, :256 * k] = whisker_sheet((256 * k, 256 * k), a, b, seed=6, k=k, grey=grey, down=down)
    f.hair_mean = srgb(root) * 0.5 + srgb(tip) * 0.5


def fringe(f, region, flow, count=260, length=0.016, width=0.0070, lift=0.06):
    """Short single hairs where hair meets skin, so that the edge is hair and not a line."""
    P, N, _ = f.groom.roots(count, region)
    grow(f, P, N, flow, length, width, WHISK, segs=2, pick=(0, 1), lift=lift, gravity=0.0, gap=0.0008, layer=0.0010, jitter=0.12, tuck=0.0008, taper=0.0)


def skull(B):
    """The head with its ears pressed flat: hair lies against this, and the ear
    comes out through it, as it does through hair pushed back behind it."""
    V, r = B.V.copy(), B.rel(B.V)
    for d in (-1, 1):
        e = B.rel(B.ear[d])
        w = blob(r, e, (0.036, 0.040, 0.060)) ** 0.5
        flat = e[0] - d * 0.012
        V[:, 0] = np.where((r[:, 0] - flat) * d > 0, B.O[0] + B.s * (flat + (r[:, 0] - flat) * (1 - 0.92 * np.clip(w * 1.6, 0, 1))), V[:, 0])
    return Surface(V, B.tris['Skin'])


def mane(f, count=900, length=0.26, zmax=0.075, width=0.0135, wave=(0.006, 0.11), layer=0.016):
    """Hair from the back and sides of the head, falling to the shoulders. Laid
    as real hair is dressed: a close mass, locks that part it, thin locks over
    those, and last a few stray hairs. All follow one flow, or they would cut
    through each other."""
    B = f.body
    ear = B.rel(B.ear[1])

    def fore(r):
        # From behind the ears, and above them forward to the temples.
        # Low down only from the nape: a lock beside the throat would fall through it.
        return 0.055 - 0.050 * smooth(0.004, 0.030, r[:, 2]) + 0.045 * smooth(-0.015, -0.045, r[:, 2])

    def region(P, N):
        r = B.rel(P)
        over = np.max([blob(r, B.rel(B.ear[d]) + (0, 0.002, 0.018), (0.040, 0.026, 0.034)) for d in (-1, 1)], 0)
        return (over < 0.30) * (r[:, 2] < zmax) * (r[:, 2] > -0.075) * smooth(fore(r), fore(r) + 0.014, r[:, 1]) * (N[:, 1] > -0.75)

    def flow(p, n, t):
        # Back over the ear, and only then down.
        q = B.rel(p)
        back = smooth(ear[1] + 0.055, ear[1] - 0.010, q[:, 1]) * smooth(-0.085, -0.045, q[:, 2])
        d = np.stack([np.sign(q[:, 0]) * 0.10 + q[:, 0] * 1.0, 0.10 + 2.6 * back, np.full(len(p), -1.0)], 1)
        return d - n * (d * n).sum(1, keepdims=True) * 0.8
    full, B.surface = B.surface, skull(B)
    a = f.groom.n
    hangs = lambda P3: hang(f, P3)  # noqa: E731
    #       share  width  columns       guides       gap    layer  lift  length
    for share, wide, pick, clump, gap, lay, lift, ln in (
            (0.34, 1.45, MASS, (70, 0.35), 0.0030, 0.35, 0.08, 0.93),
            (0.38, 0.95, MASS + BREAK, (95, 0.72), 0.0050, 0.80, 0.12, 1.00),
            (0.22, 0.90, BREAK + THIN, (70, 0.60), 0.0070, 1.00, 0.14, 1.04),
            (0.06, 1.10, THIN + STRAY, None, 0.0080, 1.10, 0.18, 1.02)):
        # The mass starts a little behind the edge; only fine locks come up to it.
        back = 0.012 if pick is MASS else 0.0
        P, N, _ = f.groom.roots(int(count * share), lambda P, N, back=back: region(P - np.array([0, back * B.s, 0]), N))
        low = smooth(-0.075, 0.075, B.rel(P)[:, 2])
        grow(f, P, N, flow, length * ln * (0.72 + 0.4 * low), width * wide, HAIR, segs=8, lift=lift, gravity=0.55, gap=gap, layer=layer * lay, strips=8, pick=pick,
             clump=clump, wave=wave, jitter=0.025, taper=0.60, tuck=0.002, center=B.h(0, 0.07, -0.03), W=hangs)
    B.surface = full
    f.hangs(a, 'hair', 6, 3 if length > 0.18 else 2, B.h(0, 0, -0.045)[2], B.h(0, 0.06, 0))

    def edge(P, N):
        r = B.rel(P)
        return (r[:, 2] < 0.062) * (r[:, 2] > -0.012) * (np.abs(r[:, 1] - fore(r) - 0.002) < 0.009) * (N[:, 1] > -0.75)
    fringe(f, edge, flow, count=420)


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


def whiskers(f, count=560, length=0.045, width=0.0052):
    """Fur framing the face: down the cheeks and round the jaw."""
    B = f.body
    L = B.rel(B.lips)

    def region(P, N):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        side = smooth(0.046, 0.058, x + 0.3 * np.clip(r[:, 1], 0, 0.1)) * (r[:, 1] < 0.062) * (r[:, 2] < 0.03)
        jaw = smooth(L[2] - 0.012, L[2] - 0.022, r[:, 2]) * (r[:, 1] < 0.05)
        ear = sum(blob(r, B.rel(B.ear[d]), (0.02, 0.022, 0.03)) for d in (-1, 1))
        return np.maximum(side, jaw) * (r[:, 2] > -0.13) * (ear < 0.35)
    P, N, _ = f.groom.roots(count, region)
    low = smooth(-0.075, -0.105, B.rel(P)[:, 2])
    a = f.groom.n
    grow(f, P, N, jaw_flow(B), length * (1 + 0.8 * low), width, FUR, segs=3, lift=0.30, gravity=0.35, gap=0.002, layer=0.006, clump=(90, 0.5), jitter=0.07, center=B.h(0, 0.05, -0.05), taper=0.6)
    chin_hair(f, a)
    f.beard_range = (a, f.groom.n) if f.beard_range is None else (f.beard_range[0], f.groom.n)


def jaw_flow(B, point=0.0):
    """The lie of a beard: down the cheek, and forward under the chin."""
    def flow(p, n, t):
        q = B.rel(p)
        d = np.stack([np.sign(q[:, 0]) * smooth(0.0, 0.04, np.abs(q[:, 0])) * 0.25 - q[:, 0] * 4 * point * np.clip(t, 0, 1), np.full(len(p), -0.10), np.full(len(p), -1.0)], 1)
        return d - n * (d * n).sum(1, keepdims=True) * 0.65
    return flow


def chin_hair(f, a, m=3, k=2):
    """The beard pushed since groom vertex `a` swings from the edge of the jaw."""
    f.hangs(a, 'beard', m, k, f.body.h(0, 0, -0.098)[2], f.body.h(0, 0.02, 0), front=True)


def tufts(f, count, region, length=0.03, width=0.012, lift=0.35):
    """Short fur along the arms, shoulders and calves."""
    B = f.body
    P, N, _ = f.groom.roots(count, region)
    grow(f, P, N, lambda p, n, t: skin.flow_down(B, p, n), length, width, FUR, segs=2, lift=lift, gravity=0.15, gap=0.0015, layer=0.002)


def brow_line(body, d):
    """The curve of one eyebrow, off MakeHuman's own: z over x, and its ends."""
    q = body.rel(body.V[np.unique(body.tris['Eyebrows'])])
    q = q[q[:, 0] * d > 0]
    return np.polyfit(q[:, 0] * d, q[:, 2], 3), *np.quantile(q[:, 0] * d, [0.03, 0.97])


def brows(f, thick=0.0040, count=170, length=0.0105, lift=0.0, wild=0.0):
    """Eyebrows hair by hair: upright by the nose, lying outward, thinning to a tail."""
    B, rng = f.body, f.groom.rng
    f.brows_grown = True
    a = f.groom.n
    for d in (-1, 1):
        k, lo, hi = brow_line(B, d)
        t = rng.random(count) ** 0.85
        x = lo + (hi - lo) * t
        half = thick * (0.80 + 0.35 * np.sin(np.pi * np.clip(t * 1.3, 0, 1))) * (1 - 0.72 * t ** 1.8)
        z = np.polyval(k, x) + lift + np.clip(rng.normal(0, 0.42, count), -1, 1) * half
        P, N, T = [], [], []
        for u, v, w in zip(x, z, t):
            h = B.surface.ray(B.h(d * u, -0.25, v), (0, 1, 0), 0.6)
            if h:
                P.append(h[0]); N.append(h[1]); T.append(w)
        P, N, T = np.array(P), np.array(N), np.array(T)
        dirs = np.stack([d * lerp(0.35, 1.0, smooth(0, 0.35, T)), np.full(len(T), 0.10), lerp(0.9, -0.42, smooth(0.0, 0.75, T))], 1)
        grow(f, P, N, lambda p, n, u, dirs=dirs: dirs - n * (dirs * n).sum(1, keepdims=True), length * (1 - 0.25 * T), 0.0042, WHISK, segs=2, pick=(0, 1), lift=0.05 + wild, gravity=0.0, gap=0.0006,
             layer=0.0007, jitter=0.07 + wild, tuck=0.0004, taper=0.2)
    f.on_skin = [*f.on_skin, (a, f.groom.n)]


def brow_shade(color, half=0.0034, w=0.6):
    """The skin under the brows, darkened by them."""
    def fn(body, col, rough, rel, N, P):
        front = smooth(0.35, 0.0, N[..., 1]) * (rel[..., 1] < 0.02)
        for d in (-1, 1):
            k, lo, hi = brow_line(body, d)
            x = rel[..., 0] * d
            f = np.clip((x - lo) / (hi - lo), 0, 1)
            m = smooth(1.5, 0.3, np.abs(rel[..., 2] - np.polyval(k, x)) / (half * (1 - 0.7 * f ** 1.8))) * smooth(lo - 0.003, lo + 0.006, x) * smooth(hi + 0.001, hi - 0.006, x)
            col = mix(col, srgb(color), m * front * w)
        return col, rough
    return fn


# -- shared pieces -----------------------------------------------------------------------

def dhoti(f, cloth_, trim, sash, hem, top_up=0.085, fan=0.09, front=None, ends=True, back=True, plate=0.070, gem=RUBY, flare=0.052, belt=True, sash_look=None, px=384):
    """The men's wrap: two gathered legs, a pressed fan before and a tuck
    behind, a wound sash with hanging ends and a jewelled girdle."""
    J = f.J
    top = J['Hips'][2] + top_up
    plain = {**cloth_, 'butti': None}
    for side in ('Left', 'Right'):
        s = f.leg_tube('Dhoti' + side, side, top, hem, ease=0.018, flare=flare, fold=0.030, folds=8, **cloth_)
        s.px = (px, px)
        s.soft = dict(kind='hem', cols=5, links=2, spans=[(0.30, 1)], hold=0.28)
    s = f.pleats('Pleats', 0.0, top + 0.004, hem - fan, 0.09, 0.20, n=7, depth=0.013, **{**plain, **(front or {})})
    s.px = (256, 384)
    s.soft = dict(kind='panel', cols=2, links=3, spans=[(0.10, 1)])
    if back:
        s = f.pleats('Tuck', 0.0, top - 0.01, hem + 0.20, 0.07, 0.10, n=4, depth=0.010, back=True, **plain)
        s.px = (128, 256)
        s.soft = dict(kind='panel', cols=1, links=2, spans=[(0.15, 1)])
    look = dict(base=sash, gold=trim, bottom=[(0.004, 0.008, 'solid')], top=[(0.004, 0.008, 'solid')])
    look.update(sash_look or {})
    f.sash('Sash', top - 0.030, top + 0.034, thick=0.013, **look).px = (640, 96)
    if ends:
        for sd, ln in ((1, 0.46), (-1, 0.34)):
            s = f.pleats('SashEnd' + str(sd), sd * 0.085, top - 0.012, top - ln, 0.045, 0.085, n=3, depth=0.007, rows=60, cols=48, gap=0.012, sweep=sd * 0.05,
                     base=sash, gold=trim, bottom=[(0.0, 0.010, 'solid'), (0.014, 0.030, 'diamond'), (0.048, 0.005, 'solid')], sides=[(0.0, 0.004, 'solid')])
            s.px = (96, 288)
            s.soft = dict(kind='panel', cols=1, links=3, spans=[(0.06, 1)])
    if belt:
        rg.belt(f, top + 0.002, gem, width=0.020, surf=f.surfaces(), plate=plate, gap=0.004)
    return top


def shawl(f, look, width=0.24, back=0.42, front=0.50, side=1, sim=False, name='Shawl', out=0.72):
    """An uttarīya: over one shoulder, its ends hanging before and behind."""
    J, B = f.J, f.body
    srf = [B.surface, *f.surfaces()]
    N = J['Neck']
    x = side * abs(J['LeftArm'][0]) * out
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
    s = f.strip(name, np.array(pts), width, rows=110, cols=48, pleat=0.010, npleat=5, normals=np.array(nor), pins=[(t[12], t[17])],
                widths=[1.10, 0.96, 0.66, 0.46, 0.60, 0.9, 1.1], gap=0.008, frames=35, sim=sim, blur=1.6, **look)
    s.px = (128, 640)
    # Room for the chest to move under it: a finger's breadth more in front.
    z = s.P[..., 2]
    front = smooth(0.0, -0.05, s.P[..., 1] - f.J['Spine2'][1]) * smooth(f.J['LeftArm'][2] + 0.04, f.J['LeftArm'][2] - 0.06, z) * smooth(f.J['Spine'][2] - 0.12, f.J['Spine'][2] + 0.02, z)
    s.P = s.P + np.array([0, -1.0, 0]) * (0.017 * front)[..., None]
    s.soft = dict(kind='shawl', cols=2, links=3, spans=[(0.24, 0), (0.72, 1)])
    return s


def moustache(f, reach=0.068, curl=100, count=150, thick=0.0040, droop=-20, turn=(0.018, 0.047)):
    """Hair by hair from the whole upper lip, combed outward and twisted to a
    point: droop is the angle it leaves the lip at, curl the one it ends at."""
    B, rng = f.body, f.groom.rng
    L = B.rel(B.lips)
    a = f.groom.n
    mid = lambda x: L[2] + 0.0132 - 0.16 * x  # noqa: E731
    for d in (-1, 1):
        P, N, X = [], [], []
        for x in 0.0016 + 0.0245 * rng.random(count) ** 0.9:
            h = B.surface.ray(B.h(d * x, -0.25, mid(x) + rng.uniform(-1, 1) * thick), (0, 1, 0), 0.6)
            if h:
                P.append(h[0]); N.append(h[1]); X.append(x)
        P, N, X = np.array(P), np.array(N), np.array(X)

        def flow(p, n, t):
            x = np.abs(B.rel(p)[:, 0])
            an = np.radians(lerp(droop, curl, smooth(*turn, x)))
            v = np.stack([d * np.cos(an), 0.55 * smooth(0.0, 0.04, x), np.sin(an)], 1)
            return v - n * (v * n).sum(1, keepdims=True) * 0.8
        ln = (reach - X) * (1.10 if curl > 20 else 1.0) * B.s
        far = X > 0.004
        grow(f, P[far], N[far], flow, ln[far], 0.0062, HAIR, segs=7, lift=0.10, gravity=0.0, gap=0.0012, layer=0.0040, strips=8, pick=BREAK + THIN, clump=(3, 0.85), spread=0.18, jitter=0.03, taper=0.5, tuck=0.0006)
        grow(f, P, N, flow, 0.011, 0.0055, WHISK, segs=2, pick=(0, 1), lift=0.10, gravity=0.0, gap=0.0008, layer=0.0016, jitter=0.10, tuck=0.0006, taper=0.0)
    f.beard_range = (a, f.groom.n) if f.beard_range is None else (f.beard_range[0], f.groom.n)


def cheek_line(L, x):
    """The upper edge of a trimmed beard: from the corner of the mouth to the sideburn."""
    return L[2] + 0.002 + 0.95 * np.clip(x - 0.030, 0, 0.1)


def beard(f, count=1700, length=0.013, chin=320, long=0.042, point=0.5):
    """A full beard kept short: single hairs that thin out up the cheek and run
    into the sideburns, and longer locks under the chin."""
    B = f.body
    L = B.rel(B.lips)
    e = B.rel(B.ear[1])
    a = f.groom.n

    def region(P, N):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        up = cheek_line(L, x)
        k = 0.10 * smooth(up + 0.012, up, r[:, 2]) + 0.90 * smooth(up + 0.002, up - 0.020, r[:, 2])
        k = k * (r[:, 1] < e[1] - 0.004) * smooth(-0.128, -0.112, r[:, 2])
        k = k * smooth(0.95, 1.25, np.hypot(r[:, 0] / 0.031, (r[:, 2] - L[2]) / 0.013))
        burn = 0.8 * smooth(0.013, 0.005, np.abs(r[:, 1] - (e[1] - 0.022))) * (r[:, 2] < 0.022) * (r[:, 2] > up - 0.01) * (x > 0.05)
        return np.maximum(k, burn)
    P, N, _ = f.groom.roots(count, region)
    low = smooth(-0.045, -0.095, B.rel(P)[:, 2])
    grow(f, P, N, jaw_flow(B, 0.2), length * (0.8 + 0.6 * low), 0.0075, WHISK, segs=2, lift=0.22, gravity=0.1, gap=0.0010, layer=0.0030, jitter=0.20, tuck=0.0006, taper=0.0, center=B.h(0, 0.05, -0.05))
    P, N, _ = f.groom.roots(chin, lambda P, N: region(P, N) * smooth(-0.078, -0.092, B.rel(P)[:, 2]) * (B.rel(P)[:, 1] < 0.035))
    grow(f, P, N, jaw_flow(B, point), long, 0.0075, HAIR, segs=5, lift=0.22, gravity=0.35, gap=0.002, layer=0.007, strips=8, pick=BREAK + THIN, clump=(34, 0.7), jitter=0.05, center=B.h(0, 0.05, -0.05), tuck=0.001, taper=0.4)
    chin_hair(f, a)
    f.beard_range = (a, f.groom.n) if f.beard_range is None else (f.beard_range[0], f.groom.n)


def coat(f, face=620, body=900):
    """A vānara's light coat: soft short hair down the edge of the cheeks and
    along the jaw, the muzzle and brow left bare, and a little on the limbs."""
    B, J = f.body, f.J
    L, e = B.rel(B.lips), B.rel(B.ear[1])

    def cheeks(P, N):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        jaw = smooth(L[2] - 0.020 + 0.9 * np.clip(x - 0.024, 0, 0.1), L[2] - 0.036 + 0.9 * np.clip(x - 0.024, 0, 0.1), r[:, 2])
        return jaw * (r[:, 1] < e[1] - 0.006) * smooth(-0.128, -0.114, r[:, 2]) * (r[:, 2] < 0.02)
    a = f.groom.n
    P, N, _ = f.groom.roots(face, cheeks)
    grow(f, P, N, jaw_flow(B, 0.2), 0.015, 0.0080, WHISK, segs=2, lift=0.18, gravity=0.1, gap=0.0010, layer=0.0025, jitter=0.12, tuck=0.0006, taper=0.0, pick=(2, 3), center=B.h(0, 0.05, -0.05))
    f.beard_range = (a, f.groom.n)

    def limbs(P, N):
        fore = np.max([smooth(0.10, 0.06, np.linalg.norm(P - lerp(J[s + 'ForeArm'], J[s + 'Hand'], u), axis=1)) for s in ('Left', 'Right') for u in (0.15, 0.4)], 0)
        shin = np.max([smooth(0.12, 0.07, np.linalg.norm(P - lerp(J[s + 'Leg'], J[s + 'Foot'], u), axis=1)) for s in ('Left', 'Right') for u in (0.25, 0.5)], 0)
        return np.maximum(fore, shin)
    if not body:
        return
    P, N, _ = f.groom.roots(body, limbs)
    grow(f, P, N, lambda p, n, t: skin.flow_down(B, p, n), 0.018, 0.0090, WHISK, segs=2, lift=0.14, gravity=0.05, gap=0.0008, layer=0.0015, jitter=0.10, tuck=0.0006, taper=0.0, pick=(2, 3))


def stubble(color='#0c0908', w=0.8):
    """The shade of the roots under a beard, as soft at its edge as the beard."""
    def fn(body, col, rough, rel, N, P):
        L, e = body.rel(body.lips), body.rel(body.ear[1])
        x, z = np.abs(rel[..., 0]), rel[..., 2]
        up = cheek_line(L, x)
        m = smooth(up + 0.006, up - 0.022, z) * smooth(e[1] + 0.004, e[1] - 0.012, rel[..., 1]) * smooth(-0.132, -0.108, z)
        m = m * smooth(0.95, 1.3, np.hypot(rel[..., 0] / 0.031, (z - L[2]) / 0.013))
        m = np.maximum(m, 0.7 * blob(rel, L + (0, 0, 0.0132), (0.024, 0.05, 0.005)) * smooth(L[2] + 0.004, L[2] + 0.008, z))
        m = m * np.clip(0.75 + 0.35 * noise(m.shape, 3, 21, 2), 0, 1)
        return mix(col, srgb(color), m * w), rough + 0.2 * m
    return fn


# -- faces -----------------------------------------------------------------------------

def princely(B):
    """The face the poets give Rāma: a smooth oval with a firm chin, long eyes
    under full arched brows set well apart, a fine straight nose, full lips
    that are about to smile. Strong, and nothing hard or hollow in it."""
    L = B.rel(B.lips)
    for d in (-1, 1):
        push(B, (d * 0.052, 0.004, -0.046), (0.020, 0.034, 0.018), (d * 0.0016, -0.0010, 0.0006))   # cheekbones, set high
        push(B, (d * 0.042, -0.004, -0.066), (0.018, 0.032, 0.020), (d * 0.0016, -0.0030, 0))       # no hollow under them
        push(B, (d * 0.048, 0.006, -0.082), (0.018, 0.034, 0.018), (d * 0.0040, -0.0022, 0))        # and the jaw in one line with them
        push(B, (d * 0.026, -0.018, -0.108), (0.016, 0.030, 0.014), (d * 0.0026, -0.0014, 0))       # chin
        push(B, (d * 0.014, -0.030, 0.019), (0.012, 0.028, 0.009), (d * 0.0012, 0.0010, 0.0034))    # the frown let go
        push(B, (d * 0.034, -0.030, 0.021), (0.018, 0.028, 0.008), (0, -0.0010, 0.0016))            # the arch
        push(B, L + (d * 0.022, 0.006, 0.001), (0.008, 0.020, 0.008), (d * 0.0016, 0.0008, 0.0014)) # corners of the mouth
    e = {d: B.rel(B.eyes[d][0]) for d in (-1, 1)}
    for d in (-1, 1):
        scale_about(B, e[d], (0.024, 0.050, 0.016), (1.07, 1.02, 1.03))                             # long as a petal
        push(B, e[d] + (d * 0.018, 0, 0.002), (0.009, 0.030, 0.008), (d * 0.0012, 0, 0.0012))
    scale_about(B, (0, -0.040, -0.040), (0.018, 0.030, 0.012), (0.92, 1, 1))                        # the nose, fine at the tip
    scale_about(B, L, (0.030, 0.030, 0.015), (1.05, 1.0, 1.16))
    push(B, L + (0, 0, -0.006), (0.014, 0.018, 0.007), (0, -0.0016, -0.0004))                       # the lower lip
    push(B, (0, -0.030, -0.110), (0.018, 0.026, 0.012), (0, -0.0010, -0.0010))


# The same face from the side: brow, a straight bridge, lips full, chin under them.
PRINCELY = outline((0.004, -0.0325, 0.010, 0.010), (-0.020, -0.0435, 0.0095, 0.012), (-0.031, -0.0500, 0.0085, 0.008), (-0.0405, -0.0538, 0.0095, 0.008), (-0.050, -0.0465, 0.010, 0.006), (-0.057, -0.0405, 0.013, 0.005), (-0.096, -0.0360, 0.024, 0.008), (-0.111, -0.0420, 0.026, 0.013))


def noble(B):
    """A hero's bones: a broad jaw, a firm chin, high cheeks, a deep-set brow."""
    L = B.rel(B.lips)
    for d in (-1, 1):
        push(B, (d * 0.060, 0.030, -0.080), (0.022, 0.035, 0.022), (d * 0.0055, 0, -0.0015))
        push(B, (d * 0.050, -0.005, -0.028), (0.018, 0.028, 0.013), (d * 0.0030, -0.0040, 0.0012))
        push(B, (d * 0.045, 0.0, -0.060), (0.014, 0.028, 0.016), (-d * 0.0020, 0.0020, 0))
        push(B, (d * 0.030, -0.030, 0.019), (0.020, 0.024, 0.008), (0, -0.0040, -0.0016))
    push(B, (0, -0.030, L[2] - 0.034), (0.020, 0.028, 0.015), (0, -0.0050, -0.0025))
    push(B, (0, -0.035, -0.014), (0.010, 0.022, 0.016), (0, -0.0030, 0))


def brow_curve(x):
    """A woman's hairline falls away from the parting in an arch."""
    return 5.5 * x ** 2 + 90 * np.clip(x - 0.045, 0, 1) ** 2


def hairline(r, front, arch=False):
    """Height over the hairline: high at the brow with a slight peak, one curve
    down past the temples to the ears."""
    x, y = np.abs(r[..., 0]), r[..., 1]
    if arch:
        # Over the temple to the top of the ear, a wisp before it, then behind.
        at = front - 0.0035 * np.exp(-(x / 0.007) ** 2) - 0.30 * np.clip(y + 0.01, 0, 1) - 13 * np.clip(y, 0, 1) ** 2 - brow_curve(x)
        temple = 0.010 + 0.42 * np.clip(0.066 - y, 0, 1) - 0.026 * np.exp(-((y - 0.060) / 0.008) ** 2)
        return r[..., 2] - np.maximum(at, temple - 0.2 * smooth(0.072, 0.092, y))
    return r[..., 2] - (front - 0.0035 * np.exp(-(x / 0.007) ** 2) - 0.30 * np.clip(y + 0.01, 0, 1) - 13 * np.clip(y, 0, 1) ** 2 - 2.5 * np.clip(x - 0.030, 0, 1) ** 2)


def combed(f, count=760, front=0.058, width=0.0150, seed=0, zlow=-0.055, gather=(0, 0.175, -0.045), length=0.17, parting=0.0, fine=0, arch=False, layer=0.0065):
    """Hair lying close to the head, combed from a parting back to the nape."""
    B = f.body
    g = np.array(gather)

    line = lambda r: hairline(r, front, arch)  # noqa: E731
    e = B.rel(B.ear[1])

    def region(P, N):
        r = B.rel(P)
        ear = sum(blob(r, B.rel(B.ear[d]), (0.02, 0.018, 0.03)) for d in (-1, 1))
        before = (r[:, 1] < e[1] + 0.012) * (r[:, 2] < e[2] + (0.026 if arch else 0.034))       # none from before the ear: it would hide it
        return (line(r) > 0) * (r[:, 2] > zlow) * (ear < 0.3) * (~before) * (1 + 3.0 * (line(r) < 0.014))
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
    grow(f, P, N, flow, np.minimum(length, near * 1.05), width, HAIR, segs=7, lift=0.05, gravity=0.0, gap=0.0025, curl=0.015, layer=layer, jitter=0.04, taper=0.3,
         center=B.h(0, 0.08, 0.0), tuck=0.001, hug=True, strips=8, pick=MASS + BREAK, clump=(60, 0.4), spread=0.6)
    # Fine short locks along the brow and temples, so that the edge is hair.
    if fine:
        P, N, _ = f.groom.roots(fine, lambda P, N: (np.abs(line(B.rel(P)) - 0.002) < 0.007) * (B.rel(P)[:, 1] < 0.075) * (B.rel(P)[:, 2] > e[2] + 0.012))
        near = np.linalg.norm(B.rel(P) - g, axis=1)
        grow(f, P, N, flow, np.minimum(0.075, near), 0.0065, HAIR, strips=8, pick=BREAK + THIN, segs=4, lift=0.03, gravity=0.0, gap=0.0012, curl=0.01, layer=0.004, jitter=0.08, taper=0.5,
             center=B.h(0, 0.08, 0.0), tuck=0.0015, hug=True)
        fringe(f, lambda P, N: (np.abs(line(B.rel(P)) + 0.001) < 0.004) * (B.rel(P)[:, 1] < 0.075) * (B.rel(P)[:, 2] > e[2]), flow, count=int(fine * 0.4), length=0.012, width=0.0060, lift=0.02)


def plait(f, start, length=0.55, r=0.017, n=60, turns=9, out=0.018):
    """A three-strand braid down the back, wearing the strand texture."""
    B = f.body
    hair0, gold0 = f.groom.n, len(f.smith.pieces)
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
        u = 0.125 * m + 0.014 + 0.097 * (a / (2 * np.pi))
        v = 0.70 + 0.28 * ((t * turns * 1.0) % 1 * 0 + 0.5 + 0.5 * np.cos(ph))
        UV = np.stack([np.repeat(u[None], n, 0), np.repeat(v[:, None], seg + 1, 1)], -1)
        i = (np.arange(n - 1)[:, None] * (seg + 1) + np.arange(seg)[None]).ravel()
        F = np.concatenate([np.stack([i, i + 1, i + seg + 2], 1), np.stack([i, i + seg + 2, i + seg + 1], 1)])
        W = hang(f, V.reshape(-1, 3))
        f.groom.push(V.reshape(-1, 3), UV.reshape(-1, 2), N.reshape(-1, 3), F, W)
    # The tail below the tie.
    e = P[-1]
    Q = np.repeat(e[None], 14, 0) + f.groom.rng.normal(0, 0.004, (14, 3))
    grow(f, Q, np.tile([0, 1.0, 0], (14, 1)), lambda p, nn, tt: np.tile([0, 0.1, -1.0], (len(p), 1)), 0.09, 0.020, HAIR, strips=8, pick=MASS + BREAK, segs=3, lift=0.0, gravity=0.3, gap=0.004,
         W=lambda P3: hang(f, P3), jitter=0.12)
    W1 = hang(f, e[None])
    a = np.arange(14) / 14 * 2 * np.pi
    for dz in (0.0, 0.008):
        f.smith.tube(e + np.stack([np.cos(a) * r * 0.62, np.sin(a) * r * 0.55, 0 * a + dz], 1), 0.0026, 'Spine2', seg=5, closed=True, W=np.repeat(W1, 14, 0))
    bind = f.hangs(hair0, 'braid', 1, 5, start[2] - 0.05, start)
    f.dangles(gold0, 'braid', 0, bind=bind)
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
    """As the bazaar prints show him: orange and gold, a green apron, a shawl
    over both shoulders, pearls, and a garland of flowers."""
    J = f.J
    knee = J['LeftLeg'][2]
    silk = dict(base='#b8260f', gold='#efbd55', bottom=[(0.0, 0.012, 'solid'), (0.016, 0.040, 'temple'), (0.060, 0.006, 'solid')], butti='flower', butti_gap=0.075, butti_size=0.026)
    f.log('dhoti')
    dhoti(f, silk, '#efbd55', '#e07818', knee - 0.05, plate=0.078, fan=0.08,
          front=dict(base='#12572c', bottom=[(0.0, 0.012, 'solid'), (0.016, 0.044, 'paisley'), (0.064, 0.008, 'solid')], sides=[(0.0, 0.007, 'solid')]))
    drape = dict(base='#dd6410', gold='#f2c664', second=('#8e1c10', 0.09), bottom=[(0.004, 0.010, 'solid'), (0.020, 0.052, 'paisley'), (0.078, 0.008, 'solid')], top=[(0.004, 0.010, 'solid'), (0.020, 0.052, 'paisley'), (0.078, 0.008, 'solid')],
                 sides=[(0.0, 0.006, 'solid'), (0.009, 0.020, 'vine')], butti='flower', butti_gap=0.06, butti_size=0.018)
    for sd, nm in ((1, 'Shawl'), (-1, 'ShawlRight')):
        shawl(f, drape, width=0.19, back=0.56, front=0.44, side=sd, name=nm, out=0.86)
    f.log('gold')
    srf = f.surfaces()
    rg.wheel(f, *rg.crown(f, height=1.02))
    rg.earrings(f, 'jhumka')
    rg.collar_plate(f, 0.055, leaves=11, width=0.028)
    rg.garland(f, 0.115, r=0.0046, half=0.080, color=PEARL)
    rg.garland(f, 0.165, r=0.0042, half=0.086, pendant=RUBY, every=6, alt=EMERALD, pend_h=0.05)
    rg.flowers(f, 0.36, half=0.098, surf=srf)
    rg.armlet(f)
    rg.cuffs(f)
    rg.pearls(f, 'Arm', 'ForeArm', (0.27, 0.45))
    rg.pearls(f, 'ForeArm', 'Hand', (0.62, 0.665))
    rg.anklets(f)
    rg.pearls(f, 'Leg', 'Foot', (0.80, 0.83))
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#0c0807', '#33231c', '#8e5a30', '#d29a62', down=('#5a3218', '#a86c38'))
    mane(f, count=950, length=0.25, zmax=0.048, wave=(0.009, 0.085))
    coat(f)
    brows(f, thick=0.0036, count=170, length=0.0105)


# -- Sītā -----------------------------------------------------------------------------------

def dress_sita(f, yellow='#d99a1c', maroon='#8c1a22', plain=False):
    J, B = f.J, f.body
    top, hem = J['Hips'][2] + 0.075, 0.018
    silk = dict(base=yellow, gold=GOLDTHREAD, second=(maroon, 0.075), bottom=[(0.006, 0.008, 'solid'), (0.022, 0.036, 'paisley'), (0.066, 0.006, 'solid')], butti='flower', butti_gap=0.075, butti_size=0.016, dirt=0.5)
    f.log('blouse')
    N = J['Neck']
    f.shell('Blouse', f.torso_phi(lerp(J['Spine1'], J['Spine2'], 0.65)[2], neck_r=0.082, neck_drop=0.115, sleeve=0.52, back_drop=0.13), off=0.0035, px=(512, 192), relax=10,
            base=maroon, gold=GOLDTHREAD, bottom=[(0.0, 0.007, 'solid')], butti='flower', butti_gap=0.032, butti_size=0.009)
    f.log('sari')
    s = f.skirt('Sari', top, hem, ease=0.007, flare=0.045, fold=0.012, folds=9, **silk)
    s.px = (704, 448)
    s.soft = dict(kind='skirt', cols=8, links=3, spans=[(0.22, 1)])
    s = f.pleats('SariPleats', 0.02, top + 0.004, hem + 0.004, 0.085, 0.20, n=8, depth=0.011, rows=90, cols=120, gap=0.006, **{**silk, 'butti': None})
    s.px, s.follow = (320, 448), 'Sari'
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
                widths=[0.22, 0.42, 0.56, 0.48, 0.30, 0.27, 0.42, 0.62, 0.76, 0.84], gap=0.0215, frames=40, blur=1.2, bend=0.12, base=yellow, gold=GOLDTHREAD, second=(maroon, 0.16),
                bottom=[(0.006, 0.010, 'solid'), (0.026, 0.050, 'paisley'), (0.086, 0.030, 'temple'), (0.13, 0.008, 'solid')], sides=[(0.0, 0.004, 'solid'), (0.007, 0.018, 'vine'), (0.028, 0.003, 'solid')], dirt=0.25)
    s.px = (192, 960)
    s.soft = dict(kind='shawl', cols=2, links=4, spans=[(0.62, 1)])
    if plain:
        return
    f.log('jewels')
    rg.tikka(f)
    rg.nath(f)
    rg.earrings(f, 'jhumka')
    rg.garland(f, 0.028, r=0.0030, half=0.060, pendant=None, color=PEARL, surf=f.surfaces())
    rg.garland(f, 0.050, r=0.0026, half=0.066, pendant=None, surf=f.surfaces())
    rg.garland(f, 0.125, r=0.0022, half=0.072, pendant=RUBY, color=matte('#1a1210', 0.2), every=5, alt=GOLD, surf=f.surfaces(), pend_h=0.024)
    rg.bangles(f, 5, colors=(GOLD, matte('#b01020', 0.25), GOLD, matte('#b01020', 0.25), GOLD))
    rg.anklets(f, t=0.93, r=0.0028)
    f.log('hair')
    sheets(f, '#0b0705', '#22140d', '#0b0705', '#22140d')
    combed(f, count=900, fine=1300, front=0.0600, arch=True, layer=0.009)
    nape = B.h(0, 0.172, -0.052)
    plait(f, nape, length=0.60, r=0.023, turns=7)
    brows(f, thick=0.0027, count=190, length=0.0076)
    jasmine(f, nape + [0, 0.006, 0.0], (0, 0.75, -0.65), r=0.024, n=16)


def sita_marks(body, col, rough, rel, N, P):
    # A bindi, and vermilion in the parting.
    r = np.linalg.norm(rel[..., [0, 2]] - np.array([0, 0.0225]), axis=-1)
    f = (N[..., 1] < -0.4) & (rel[..., 1] < 0.03)
    m = smooth(0.0044, 0.0036, r) * f
    col = mix(col, srgb('#a00c18'), m * 0.96)
    p = smooth(0.0024, 0.0012, np.abs(rel[..., 0])) * smooth(0.054, 0.060, rel[..., 2]) * (N[..., 2] > 0.1) * (rel[..., 1] < 0.07)
    return mix(col, srgb('#9c1616'), p * 0.9), rough


def long_cap(front=0.058, parted=False, arch=False):
    def fn(body, rel, N):
        x = np.abs(rel[..., 0])
        e = hairline(rel, front, arch) + 0.0030 * noise(rel.shape[:2], rel.shape[0] / 220, 6, 2)
        part = 1 - parted * smooth(0.0016, 0.0008, x) * (rel[..., 1] < 0.075) * (rel[..., 2] > 0.04) * 0.9
        return smooth(-0.003, 0.009, e) * smooth(-0.075, -0.05, rel[..., 2]) * part
    return fn


# -- Rāvaṇa -----------------------------------------------------------------------------------

def clear_ears(cap):
    """The same, with the ears left bare."""
    def fn(body, rel, N):
        ear = sum(blob(rel, body.rel(body.ear[d]) + (d * 0.004, 0, 0), (0.018, 0.034, 0.040)) for d in (-1, 1))
        return cap(body, rel, N) * smooth(0.62, 0.30, ear)
    return fn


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
    top = dhoti(f, silk, '#e8b860', '#c98a1e', ankle + 0.10, fan=0.06, plate=0.090, gem=SAPPHIRE, flare=0.066)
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
    sheets(f, '#0a090c', '#2b2833', '#060507', '#1c1a22')
    mane(f, count=950, length=0.29, zmax=0.048, wave=(0.008, 0.10))
    moustache(f)
    brows(f, thick=0.0044, count=190, length=0.0115)


# -- Rākṣasas -----------------------------------------------------------------------------------

def dress_guard(f):
    J, B = f.J, f.body
    knee = J['LeftLeg'][2]
    wool = dict(base='#3a1512', gold='#8a6a3a', bottom=[(0.0, 0.012, 'solid'), (0.018, 0.030, 'temple')], dirt=0.8, rough=0.8)
    f.log('cloth and leather')
    dhoti(f, wool, '#6a5030', '#241a14', knee - 0.02, fan=0.10, plate=0.085, gem=RUBY, ends=False, back=False, sash_look=dict(leather=True, bottom=(), top=()))
    bottom = lerp(J['Hips'], J['Spine'], 0.9)[2]
    f.shell('Cuirass', f.torso_phi(bottom, neck_r=0.088, neck_drop=0.05, sleeve=0.10, back_drop=0.03), off=0.010, px=(640, 320), relax=16,
            base='#38241a', gold='#a87c3c', leather=True, rough=0.42, bottom=[(0.0, 0.012, 'solid'), (0.02, 0.032, 'vine')], stripes=('#1e120c', 0.085, 0.006), dirt=0.3)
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
    sheets(f, '#080605', '#2a1a12', '#080605', '#2a1a12')
    mane(f, count=800, length=0.21, wave=(0.005, 0.12))
    combed(f, count=380, front=0.060, length=0.13, gather=(0, 0.20, -0.02), fine=300)
    beard(f)
    moustache(f, reach=0.046, curl=-84, count=130, thick=0.0036, droop=-22, turn=(0.018, 0.034))
    brows(f, thick=0.0052, count=210, length=0.0125, wild=0.05)


def dress_rakshasi(f):
    J, B = f.J, f.body
    top, hem = J['Hips'][2] + 0.075, 0.05
    N = J['Neck']
    f.log('cloth')
    f.shell('Blouse', f.torso_phi(lerp(J['Spine1'], J['Spine2'], 0.45)[2], neck_r=0.085, neck_drop=0.10, sleeve=0.32, back_drop=0.08), off=0.0045, px=(512, 192), relax=10,
            base='#1d2c4e', gold='#b88a48', bottom=[(0.0, 0.010, 'solid'), (0.014, 0.020, 'temple')], butti='flower', butti_gap=0.040, butti_size=0.012)
    rag = dict(base='#3a1230', gold='#b88a48', bottom=[(0.0, 0.010, 'solid'), (0.016, 0.040, 'diamond'), (0.062, 0.007, 'solid')], butti='flower', butti_gap=0.08, butti_size=0.02, dirt=0.5)
    s = f.skirt('Skirt', top, hem, ease=0.007, flare=0.06, fold=0.016, folds=9, **rag)
    s.px = (704, 384)
    s.soft = dict(kind='skirt', cols=8, links=3, spans=[(0.22, 1)])
    s = f.pleats('SkirtPleats', 0.0, top + 0.004, hem + 0.01, 0.085, 0.18, n=6, depth=0.012, rows=80, cols=96, **{**rag, 'butti': None})
    s.px, s.follow = (256, 384), 'Skirt'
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
    sheets(f, '#0a0608', '#3a1c28', '#0a0608', '#3a1c28')
    mane(f, count=1000, length=0.42, width=0.0155, wave=(0.010, 0.13), zmax=0.09, layer=0.020)
    combed(f, count=460, front=0.056, length=0.14, gather=(0, 0.20, -0.02), fine=700)
    brows(f, thick=0.0030, count=170, length=0.0095)


# -- the vānaras and the bear ------------------------------------------------------------------

def dress_angada(f):
    J = f.J
    knee = J['LeftLeg'][2]
    silk = dict(base='#0f5a3a', gold=GOLDTHREAD, bottom=[(0.0, 0.012, 'solid'), (0.016, 0.034, 'diamond'), (0.054, 0.006, 'solid')], butti='flower', butti_gap=0.085, butti_size=0.024)
    f.log('dhoti')
    dhoti(f, silk, GOLDTHREAD, '#d9a02c', knee - 0.04, fan=0.09, plate=0.062, gem=EMERALD, sash_look=dict(gold='#0f5a3a'))
    f.log('gold')
    rg.crown(f, height=0.52, gems=(EMERALD, RUBY), front=EMERALD, plates=3, plate_h=0.066)
    rg.earrings(f, 'kundala', EMERALD, r=0.015)
    rg.collar_plate(f, 0.045, width=0.018, gems=(EMERALD, RUBY), leaves=7, leaf_h=0.024)
    rg.garland(f, 0.15, r=0.0045, half=0.082, pendant=EMERALD, color=PEARL, every=5, alt=GOLD, pend_h=0.036)
    rg.armlet(f, gem=EMERALD, width=0.022, h=0.05)
    rg.cuffs(f, gem=EMERALD, width=0.040)
    f.log('hair')
    sheets(f, '#3a210c', '#8a6030', '#9a7a48', '#dcc090', down=('#6a4a24', '#b08a50'))
    mane(f, count=800, length=0.17, zmax=0.048, wave=(0.006, 0.09))
    coat(f, face=420, body=0)
    brows(f, thick=0.0034, count=170, length=0.0095)


def bear(B):
    """A bear king: a long deep muzzle, small eyes set close under a sloping brow."""
    L = B.rel(B.lips)
    # The human nose goes back into the face before the muzzle comes out.
    push(B, (0, -0.050, -0.038), (0.020, 0.030, 0.015), (0, 0.016, 0.002))
    scale_about(B, (0, -0.030, -0.036), (0.026, 0.040, 0.018), (0.72, 1, 1))
    push(B, (0, -0.035, -0.012), (0.018, 0.030, 0.018), (0, -0.007, -0.002))
    # Out in two stages, the second narrower: a cone with a blunt end.
    push(B, (0, -0.035, -0.052), (0.040, 0.080, 0.034), (0, -0.030, 0.002))
    push(B, (0, -0.070, -0.052), (0.034, 0.070, 0.031), (0, -0.026, 0.003))
    for d in (-1, 1):                                # a broad blunt end, not a point
        push(B, (d * 0.020, -0.095, -0.050), (0.018, 0.035, 0.026), (d * 0.0085, -0.004, 0))
    push(B, (0, -0.095, -0.036), (0.026, 0.035, 0.012), (0, -0.002, 0.005))
    push(B, (0, -0.100, L[2] - 0.004), (0.030, 0.050, 0.014), (0, 0.006, 0.004))     # the lower jaw set back
    push(B, (0, -0.030, 0.050), (0.050, 0.05, 0.030), (0, 0.006, 0.004))             # the brow slopes away
    for d in (-1, 1):
        push(B, (d * 0.030, -0.03, 0.022), (0.024, 0.026, 0.010), (0, -0.0040, 0.0020))
        push(B, (d * 0.062, 0.020, -0.050), (0.028, 0.045, 0.040), (d * 0.016, 0, 0))   # heavy cheeks
        push(B, (d * 0.060, 0.050, 0.030), (0.030, 0.050, 0.040), (d * 0.010, 0, 0))
        scale_about(B, tuple(B.rel(B.eyes[d][0])), (0.020, 0.05, 0.016), (0.88, 0.94, 0.90))
        # The human ears go; a bear's sit high.
        e = B.rel(B.ear[d])
        w = smooth(0.0, 0.010, (B.rel(B.V)[:, 0] - (e[0] - d * 0.012)) * d) * blob(B.rel(B.V), e, (0.03, 0.035, 0.05))
        B.V[:, 0] -= w * (B.V[:, 0] - (B.O[0] + (e[0] - d * 0.012) * B.s)) * 0.8


def muzzle(B):
    """The tip of the muzzle: (point between lip and nose, in head units)."""
    h = B.surface.ray(B.h(0, -0.4, -0.046), (0, 1, 0), 0.8)
    return B.rel(h[0])


def bare_bear(body, P, N, rel, face):
    L = body.rel(body.lips)
    nose = blob(rel, muzzle(body) + (0, 0, 0.004), (0.017, 0.020, 0.012))
    lips = blob(rel, L + (0, 0, 0), (0.034, 0.05, 0.0045))
    b = np.maximum(smooth(0.35, 0.7, nose), smooth(0.4, 0.8, lips))
    for d in (-1, 1):
        b = np.maximum(b, smooth(0.013, 0.010, np.linalg.norm(P - body.eyes[d][0], axis=-1) / body.s))
    return np.maximum(b, 0.8 * bare_vanara(body, P, N, rel, face * 0) * (P[..., 2] < body.heads['Spine2'][2] + 9) * (np.abs(P[..., 0]) > 0.3))


def bear_nose(body, col, rough, rel, N, P):
    M = muzzle(body)
    m = smooth(0.35, 0.65, blob(rel, M + (0, 0, 0.004), (0.015, 0.018, 0.010)))
    # A line from the nose to the lip, dark lips, and a pale muzzle.
    m = np.maximum(m, smooth(0.0022, 0.0010, np.abs(rel[..., 0])) * smooth(M[1] + 0.03, M[1] + 0.01, rel[..., 1]) * (rel[..., 2] < M[2]) * (rel[..., 2] > body.rel(body.lips)[2]))
    m = np.maximum(m, 0.8 * smooth(0.45, 0.8, blob(rel, body.rel(body.lips), (0.036, 0.06, 0.0045))))
    pale = np.clip(1.5 * blob(rel, (0, -0.075, -0.052), (0.040, 0.050, 0.036)), 0, 1)
    col = mix(col, col * 0.5 + srgb('#8a6a4e') * 0.45, pale * 0.6)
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
    # Round ears, high on the head: a cup of skin, furred at the back and rim.
    def ears():
        k = f.hk * 256
        t = noise((k, k), 10, 5, 3)[..., None]
        f.hair_sheet[:k, :k // 2, :3] = srgb('#6a4a3c') * (1 + 0.2 * t[:, :k // 2])
        f.hair_sheet[:k, k // 2:k, :3] = srgb('#2a1c14') * (1 + 0.25 * t[:, k // 2:])
        f.hair_sheet[:k, :k, 3] = 1
        from jewel import frame_of
        for d in (-1, 1):
            h = B.surface.ray(B.h(d * 0.02, 0.07, 0.03), unit(np.array([d * 0.80, 0.0, 0.60])), 0.3)
            face = unit(np.array([d * 0.30, -1.0, 0.10]))
            R = frame_of(face)                       # x across, y up, z forward
            c = h[0] + unit(np.array([d * 0.7, 0, 0.7])) * 0.011 * B.s
            n, m = 9, 25
            q, a = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 2 * np.pi, m), indexing='ij')
            rad = 0.031 * B.s
            for side in (0, 1):                      # the cup, then its back
                x, y = q * np.cos(a) * rad * 0.95, q * np.sin(a) * rad
                z = (q ** 2 * 0.40 - 0.42 - 0.10 * side) * rad + (0.02 if not side else 0) * rad
                V = c + np.stack([x, y, z], -1).reshape(-1, 3) @ R
                N = np.stack([-x * 0.5, -y * 0.5, np.full_like(x, rad)], -1).reshape(-1, 3) @ R * (1 - 2 * side)
                uv = np.stack([(0.0625 + 0.05 * q * np.cos(a)) + 0.125 * side, 0.125 + 0.10 * q * np.sin(a)], -1).reshape(-1, 2)
                i = (np.arange(n - 1)[:, None] * m + np.arange(m - 1)[None]).ravel()
                F = np.concatenate([np.stack([i, i + m, i + m + 1], 1), np.stack([i, i + m + 1, i + 1], 1)])
                f.groom.push(V, uv, unit(N), F, hang(f, V))
            rng = f.groom.rng
            A = rng.uniform(0, 2 * np.pi, 260)
            Q = np.sqrt(rng.uniform(0.35, 1, 260))
            loc = np.stack([Q * np.cos(A) * 0.95, Q * np.sin(A), Q ** 2 * 0.40 - 0.54], 1) * rad
            out = np.stack([np.cos(A) * Q, np.sin(A) * Q, -1.25 + Q * 0.9], 1)
            grow(f, c + loc @ R, unit(out @ R), lambda p, nn, u, o=unit(out @ R + np.array([0, 0, 0.35])): o, 0.017, 0.0075, FUR, segs=2, lift=0.1, gravity=0, gap=0.0, W=lambda P3: hang(f, P3), jitter=0.22)
            Q = rng.uniform(0.55, 0.95, 60)          # wisps before the cup
            A = rng.uniform(0, 2 * np.pi, 60)
            loc = np.stack([Q * np.cos(A), Q * np.sin(A), Q ** 2 * 0.40 - 0.40], 1) * rad
            inn = np.stack([-np.cos(A), -np.sin(A), np.full(60, 0.7)], 1)
            grow(f, c + loc @ R, unit(inn @ R), lambda p, nn, u, o=unit(inn @ R): o, 0.015, 0.006, FUR, segs=2, lift=0.0, gravity=0, gap=0.0, W=lambda P3: hang(f, P3), jitter=0.25)
    M = muzzle(B)
    wet = matte('#0c0908')
    f.smith.ball(B.h(0, M[1] - 0.001, M[2] + 0.006), 0.0165 * B.s, 'Head', wet, rings=10, segs=18, scale=(1.18, 0.62, 0.78))
    for d in (-1, 1):
        f.smith.ball(B.h(d * 0.0095, M[1] - 0.0015, M[2] + 0.003), 0.0070 * B.s, 'Head', wet, rings=7, segs=12, scale=(0.9, 0.95, 0.85))
        f.smith.ball(B.h(d * 0.0072, M[1] - 0.0078, M[2] + 0.0025), 0.0028 * B.s, 'Head', matte('#000000'), rings=5, segs=8, scale=(1.2, 0.5, 0.8))
    f.log('fur')
    sheets(f, '#33231a', '#8c705a', '#5c4333', '#9a7a60', grey=0.10)
    f.brows_grown = True
    ears()

    def everywhere(P, N):
        r = B.rel(P)
        # No fur under cloth: it would come through.
        srf = f.surfaces()
        under = np.array([r[i, 2] < -0.11 and any(q.ray(P[i] - N[i] * 0.004, N[i], 0.06) for q in srf) for i in range(len(P))])
        face = (r[:, 1] < 0.012) & (r[:, 2] > -0.105) & (np.abs(r[:, 0]) < 0.052)
        hands = np.zeros(len(P))
        for s in ('Left', 'Right'):
            hands = np.maximum(hands, np.linalg.norm(P - J[s + 'HandMiddle1'], axis=1) < 0.085)
        head = r[:, 2] > -0.11
        low = (P[:, 2] < J['Hips'][2] + 0.10) & (P[:, 2] > knee - 0.03) & (np.abs(P[:, 0]) < 0.33)
        return (~face) * (~under) * (1 - hands) * (P[:, 2] > 0.10) * (~low) * (1 + 1.6 * head)
    tufts(f, 5200, everywhere, length=0.042, width=0.0110, lift=0.24)

    def cheeks(P, N):                    # short fur over the face, clear of eyes, nose and lips
        r = B.rel(P)
        eye = np.min([np.linalg.norm(P - B.eyes[d][0], axis=1) for d in (-1, 1)], 0) / B.s
        lip = blob(r, B.rel(B.lips), (0.034, 0.06, 0.007))
        return (r[:, 1] < 0.03) * (r[:, 2] > -0.12) * (r[:, 2] < 0.07) * (np.abs(r[:, 0]) < 0.075) * (eye > 0.0215) * (lip < 0.4) * (np.linalg.norm(r - M, axis=1) > 0.019)
    a = f.groom.n
    P, N, _ = f.groom.roots(2800, cheeks)

    def lie(p, n, t):                    # back from the nose, up over the brow
        d = p - B.h(0, M[1] - 0.02, M[2])
        return d - n * (d * n).sum(1, keepdims=True)
    grow(f, P, N, lie, lerp(0.007, 0.014, smooth(-0.09, 0.0, B.rel(P)[:, 1])), 0.0050, FUR, segs=2, lift=0.16, gravity=0.05, gap=0.001, layer=0.0015, jitter=0.1, center=B.h(0, 0.03, -0.03))
    f.on_skin = [*f.on_skin, (a, f.groom.n)]
    whiskers(f, count=1100, length=0.036, width=0.0105)


def rakshasa_ears(B):
    """Ears drawn up and back to points."""
    for d in (1, -1):
        e = B.rel(B.ear[d])
        r = B.rel(B.V)
        near = np.clip((r[:, 0] * d - (e[0] * d - 0.012)) / 0.01, 0, 1)
        up = np.clip((r[:, 2] - e[2]) / 0.03, 0, 1) ** 2 * np.clip((e[2] + 0.055 - r[:, 2]) / 0.012, 0, 1)
        w = near * up * np.exp(-((r[:, 1] - e[1]) / 0.03) ** 2)
        B.V = B.V + w[:, None] * np.array([d * 0.008, 0.014, 0.022]) * B.s


# -- the people of the land -----------------------------------------------------------------

PALE = '#e9e0cf'        # undyed: the game gives each their colour


def turban(f):
    """A length of cloth wound about the head, crosswise at the brow."""
    B = f.body
    ear = B.rel(B.ear[1])

    def phi(P):
        r = B.rel(P)
        x = np.abs(r[:, 0])
        clear = (ear[2] + 0.040) * smooth(0.050, 0.064, x) * smooth(0.044, 0.024, np.abs(r[:, 1] - ear[1] - 0.006))     # above the ears
        return (r[:, 2] - np.maximum(0.036 - 0.42 * np.clip(r[:, 1] + 0.02, 0, 1) - 1.2 * x ** 1.5, np.where(clear > 0, clear, -1))) * B.s
    s = f.shell('Turban', phi, off=0.006, px=(384, 256), relax=14, collide=False,
                base=PALE, gold=GOLDTHREAD, stripes=('#c9a04a', 0.055, 0.004), rough=0.8)
    r = B.rel(s.V)
    c = np.array([0, 0.055, 0.020])
    d = r - c
    a = np.arctan2(d[:, 0], -d[:, 1])
    e = np.arctan2(d[:, 2], np.hypot(d[:, 0], d[:, 1]))
    edge = smooth(0.0, 0.020, phi(s.V) / B.s)
    # Each turn lies over the last, and rises a little higher on one side.
    k = (e * 5.4 + 0.42 * np.sin(a) * np.sign(np.cos(a * 0.5))) % 1.0
    roll = np.sin(np.pi * k) ** 0.55
    fat = 0.013 + 0.016 * smooth(1.35, 0.35, e) * edge
    s.V = s.V + unit(d * [1, 1, 0.8]) * ((fat * (0.55 + 0.62 * roll)) * (0.35 + 0.65 * edge) * B.s)[:, None]
    return s


def dress_citizen(f):
    J = f.J
    ankle = J['LeftFoot'][2]
    f.log('cloth')
    linen = dict(base=PALE, gold='#c8953a', bottom=[(0.0, 0.010, 'solid'), (0.016, 0.026, 'temple'), (0.046, 0.005, 'solid')], rough=0.8, dirt=0.15)
    dhoti(f, linen, '#c8953a', '#a89a80', ankle + 0.13, fan=0.05, flare=0.060, belt=False)
    shawl(f, dict(base='#f0e8d8', gold='#c8953a', bottom=[(0.004, 0.010, 'solid'), (0.020, 0.030, 'diamond')], top=[(0.004, 0.010, 'solid'), (0.020, 0.030, 'diamond')], sides=[(0.0, 0.006, 'solid')], rough=0.8), back=0.60, front=0.62, width=0.24)
    turban(f)
    rg.earrings(f, 'kundala', RUBY, r=0.013)
    rg.garland(f, 0.10, r=0.0040, half=0.080, pendant=RUBY, every=7, alt=RUBY, pend_h=0.03, surf=f.surfaces())
    rg.cuffs(f, width=0.026)
    rg.armlet(f, plate=False, width=0.018)
    f.log('hair')
    sheets(f, '#0a0706', '#2a1c14', '#0a0706', '#2a1c14')
    moustache(f, reach=0.040, curl=60, count=120, thick=0.0034, droop=-20, turn=(0.018, 0.036))
    brows(f, thick=0.0036, count=170, length=0.0095)


def dress_lady(f):
    dress_sita(f, yellow='#eadfce', maroon='#a8483a', plain=True)
    B = f.body
    f.log('jewels')
    rg.earrings(f, 'jhumka')
    rg.nath(f)
    rg.garland(f, 0.040, r=0.0030, half=0.064, pendant=RUBY, surf=f.surfaces(), pend_h=0.016)
    rg.garland(f, 0.100, r=0.0030, half=0.070, pendant=EMERALD, color=PEARL, every=5, alt=GOLD, surf=f.surfaces(), pend_h=0.024)
    rg.bangles(f, 4, colors=(GOLD, matte('#1a7a4a', 0.25), GOLD, matte('#1a7a4a', 0.25)))
    rg.anklets(f, t=0.93, r=0.0026)
    f.log('hair')
    sheets(f, '#0b0705', '#2a1a12', '#0b0705', '#2a1a12')
    combed(f, count=800, fine=900, front=0.0600, arch=True, layer=0.009)
    nape = B.h(0, 0.172, -0.052)
    f.smith.ball(nape + [0, 0.012, 0.010], 0.040 * B.s, 'Head', matte('#100a08'), rings=12, segs=20, scale=(1.05, 0.85, 1.0))
    brows(f, thick=0.0028, count=180, length=0.0078)
    jasmine(f, nape + [0, 0.012, 0.012], (0, 0.75, -0.35), r=0.044, n=24)


def dress_sage(f):
    J, B = f.J, f.body
    ankle = J['LeftFoot'][2]
    f.log('cloth')
    bark = dict(base='#d8731c', gold='#a8481a', bottom=[(0.0, 0.008, 'solid')], rough=0.85, dirt=0.4)
    dhoti(f, bark, '#a8481a', '#b85a18', ankle + 0.10, fan=0.03, flare=0.05, belt=False, ends=False)
    shawl(f, dict(base='#e08a2c', gold='#a8481a', bottom=[(0.004, 0.008, 'solid')], top=[(0.004, 0.008, 'solid')], rough=0.85, dirt=0.3), back=0.70, front=0.66, width=0.26)
    seed_ = matte('#5a2410', 0.05)
    srf = f.surfaces()
    rg.garland(f, 0.12, r=0.0062, half=0.082, color=seed_, surf=srf, gap=0.012)
    rg.garland(f, 0.24, r=0.0070, half=0.094, color=seed_, surf=srf, gap=0.012)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#b8b0a2', '#f2ede2', '#b8b0a2', '#f2ede2')
    top = B.h(0, 0.075, 0.118)
    combed(f, count=700, fine=600, front=0.0560, gather=(0, 0.075, 0.125), length=0.16)
    from jewel import frame_of
    for k, (rr, h) in enumerate(((0.034, 0.0), (0.030, 0.020), (0.022, 0.038))):     # the wound knot of an ascetic
        a = np.linspace(0, 2 * np.pi, 30, endpoint=False)
        ring = top + np.stack([np.cos(a) * rr, np.sin(a) * rr, h + 0.004 * np.sin(a + k * 2)], 1) * B.s
        f.smith.tube(ring, 0.0125 * B.s, 'Head', seg=9, closed=True, color=matte('#c4bcae'))
    f.smith.ball(top + np.array([0, 0, 0.044]) * B.s, 0.020 * B.s, 'Head', matte('#cfc8ba'), rings=8, segs=14)
    beard(f, count=1700, length=0.020, chin=620, long=0.150, point=0.6)
    moustache(f, reach=0.046, curl=-70, count=150, thick=0.0040, droop=-40, turn=(0.018, 0.036))
    brows(f, thick=0.0046, count=200, length=0.0125, wild=0.06)


def dress_vanara(f):
    J = f.J
    knee = J['LeftLeg'][2]
    f.log('dhoti')
    dhoti(f, dict(base=PALE, gold='#a87a3a', bottom=[(0.0, 0.010, 'solid'), (0.014, 0.022, 'diamond')], dirt=0.35, rough=0.8), '#a87a3a', '#b8a888', knee - 0.02, fan=0.07, belt=False)
    seed_ = matte('#6a3010', 0.05)
    srf = f.surfaces()
    rg.garland(f, 0.10, r=0.0060, half=0.080, color=seed_, surf=srf, every=6, alt=GOLD, gap=0.010)
    rg.earrings(f, 'kundala', RUBY, r=0.011)
    rg.armlet(f, plate=False, width=0.020)
    rg.cuffs(f, width=0.028, style='rolled')
    f.log('hair')
    sheets(f, '#2e1a0c', '#7a5228', '#7a5a34', '#c8a878', down=('#6a4a24', '#b08a50'))
    mane(f, count=800, length=0.15, wave=(0.007, 0.08))
    combed(f, count=520, fine=520, front=0.060, length=0.14, gather=(0, 0.20, 0.0))
    coat(f, face=520, body=700)
    brows(f, thick=0.0038, count=170, length=0.0100)


# -- the princes of Ayodhyā, the vānara king, the good brother, the queen --------------------------

def topknot(f, dark, tip, flowers=False, wide=1.0):
    """The matted locks of the forest: drawn up and wound on the crown of the head."""
    from jewel import frame_of  # noqa: F401
    B = f.body
    top = B.h(0, 0.070, 0.112)
    combed(f, count=820, fine=1100, front=0.0580, gather=(0, 0.070, 0.118), length=0.17 * wide, arch=True, width=0.0150 * wide)
    # One thick lock, wound twice round and tucked in at the top: fine strands
    # laid side by side, a little unruly, over a dark core.
    rng = np.random.default_rng(5)
    a = np.linspace(0, 2 * np.pi * 2.35, 76)
    u = a / a[-1]
    rr, h, t = 0.027 - 0.017 * u ** 2.2, 0.002 + 0.040 * u ** 0.9, 0.0140 - 0.0035 * u
    core_ = np.stack([np.cos(a) * rr, np.sin(a) * rr, h], 1)
    f.smith.tube(top + core_ * B.s, t * 0.90 * B.s, 'Head', seg=8, color=matte(dark, 0.0))
    d0, d1 = srgb(dark), srgb(tip)
    for j in range(26):
        q = j * 2 * np.pi / 26 + rng.normal(0, 0.06) + a * 0.42 + 0.10 * np.sin(a * rng.uniform(1.2, 2.4) + rng.uniform(0, 6))
        o = t * (0.93 + rng.uniform(-0.04, 0.07))
        out = np.stack([np.cos(a) * np.cos(q), np.sin(a) * np.cos(q), np.sin(q)], 1) * o[:, None]
        k = rng.uniform(0, 0.8) ** 1.5
        f.smith.tube(top + (core_ + out) * B.s, 0.0021 * B.s, 'Head', seg=4, color=petal('#%02x%02x%02x' % tuple(int(255 * (c0 * (1 - k) + c1 * k) ** (1 / 2.2)) for c0, c1 in zip(d0, d1))))
    if flowers:
        jasmine(f, top + np.array([0, 0, 0.006]) * B.s, (0, 0, 1), r=0.040, n=22)


def groom_prince(f, flowers=True):
    """Long dark hair, its upper half wound on the crown, and strong brows."""
    sheets(f, '#0b0807', '#33221a', '#0b0807', '#33221a')
    mane(f, count=1100, length=0.23, zmax=0.030, width=0.0140, wave=(0.007, 0.095), layer=0.016)
    topknot(f, '#120c0a', '#2a1c15', flowers)
    brows(f, thick=0.0040, count=230, length=0.0098)


def dress_prince(f, silk='#dba01c', edge='#a3341a', cloak='#c8761c', stone=EMERALD, flowers=True):
    """Rāma and Lakṣmaṇa in the forest: a plain wrap of yellow or blue, a deer
    skin's place taken by a shawl, beads for gold, and their hair wound up."""
    J = f.J
    ankle, knee = J['LeftFoot'][2], J['LeftLeg'][2]
    f.log('dhoti')
    dhoti(f, dict(base=silk, gold=edge, bottom=[(0.0, 0.012, 'solid'), (0.018, 0.034, 'temple'), (0.058, 0.006, 'solid')], butti='flower', butti_gap=0.085, butti_size=0.020), edge, cloak,
          lerp(knee, ankle, 0.42), fan=0.07, plate=0.056, gem=stone, flare=0.056)
    shawl(f, dict(base=cloak, gold='#f0c260', bottom=[(0.004, 0.010, 'solid'), (0.020, 0.040, 'paisley'), (0.068, 0.006, 'solid')], top=[(0.004, 0.010, 'solid'), (0.020, 0.040, 'paisley')], sides=[(0.0, 0.006, 'solid')]), width=0.18, back=0.60, front=0.54, out=0.84)
    f.log('ornament')
    srf = f.surfaces()
    seed_ = matte('#5a2410', 0.05)
    rg.garland(f, 0.055, r=0.0050, half=0.070, color=seed_, surf=srf, gap=0.010)
    rg.garland(f, 0.150, r=0.0058, half=0.082, color=seed_, surf=srf, pendant=stone, every=9, alt=GOLD, pend_h=0.030)
    rg.earrings(f, 'kundala', stone, r=0.015)
    rg.armlet(f, plate=True, gem=stone, width=0.020, h=0.044)
    rg.cuffs(f, gem=stone, width=0.044)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    groom_prince(f, flowers)


def dress_sugriva(f):
    J = f.J
    knee = J['LeftLeg'][2]
    silk = dict(base='#6a1a4a', gold='#eab752', bottom=[(0.0, 0.012, 'solid'), (0.016, 0.036, 'diamond'), (0.056, 0.006, 'solid')], butti='flower', butti_gap=0.080, butti_size=0.024)
    f.log('dhoti')
    dhoti(f, silk, '#eab752', '#c8861e', knee - 0.05, fan=0.09, plate=0.070, gem=RUBY)
    f.log('gold')
    rg.crown(f, height=0.74, gems=(RUBY, SAPPHIRE), front=RUBY, plates=5, plate_h=0.070)
    rg.earrings(f, 'kundala', RUBY, r=0.017)
    rg.collar_plate(f, 0.055, width=0.024, gems=(RUBY, SAPPHIRE), leaves=9, leaf_h=0.030)
    rg.garland(f, 0.17, r=0.0050, half=0.086, pendant=RUBY, color=PEARL, every=5, alt=GOLD, pend_h=0.044)
    rg.armlet(f, gem=RUBY, width=0.028, h=0.062)
    rg.cuffs(f, gem=RUBY, width=0.050)
    rg.anklets(f)
    f.log('hair')
    sheets(f, '#4a2108', '#a8662a', '#a86a34', '#e4b478', down=('#7a4418', '#c08244'))
    mane(f, count=900, length=0.24, zmax=0.048, wave=(0.008, 0.09))
    whiskers(f, count=420, length=0.036)
    coat(f, face=460, body=900)
    brows(f, thick=0.0042, count=180, length=0.0110)


def dress_vibhishana(f):
    J = f.J
    ankle = J['LeftFoot'][2]
    silk = dict(base='#e9e2d2', gold='#d8a648', bottom=[(0.0, 0.014, 'solid'), (0.020, 0.042, 'paisley'), (0.070, 0.008, 'solid')], butti='flower', butti_gap=0.090, butti_size=0.024)
    f.log('robes')
    dhoti(f, silk, '#d8a648', '#3b6a78', ankle + 0.10, fan=0.06, plate=0.070, gem=SAPPHIRE, flare=0.062)
    shawl(f, dict(base='#2f6474', gold='#e4b860', bottom=[(0.004, 0.010, 'solid'), (0.022, 0.044, 'diamond'), (0.074, 0.008, 'solid')], top=[(0.004, 0.010, 'solid'), (0.022, 0.044, 'diamond')], sides=[(0.0, 0.006, 'solid')]), back=0.70, front=0.66)
    f.log('regalia')
    srf = f.surfaces()
    rg.crown(f, height=0.80, gems=(SAPPHIRE, PEARL), front=SAPPHIRE, plates=5, plate_h=0.070)
    rg.earrings(f, 'kundala', SAPPHIRE, r=0.016)
    rg.collar_plate(f, 0.060, width=0.022, gems=(SAPPHIRE, PEARL), leaves=9, leaf_h=0.028)
    rg.garland(f, 0.18, r=0.0050, half=0.090, pendant=SAPPHIRE, color=PEARL, every=6, alt=GOLD, surf=srf, pend_h=0.040)
    rg.armlet(f, gem=SAPPHIRE, width=0.024, h=0.054)
    rg.cuffs(f, gem=SAPPHIRE, width=0.046)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#121013', '#3a343c', '#121013', '#3a343c')
    mane(f, count=850, length=0.22, zmax=0.048, wave=(0.007, 0.10))
    beard(f, count=1500, length=0.012, chin=300, long=0.040)
    moustache(f, reach=0.044, curl=40, count=140, thick=0.0036)
    brows(f, thick=0.0038, count=180, length=0.0100)


def dress_mandodari(f):
    """The queen: crimson and gold, and all her jewels, as he found her asleep."""
    dress_sita(f, yellow='#8e1430', maroon='#c98a1e', plain=True)
    B = f.body
    f.log('jewels')
    srf = f.surfaces()
    rg.crown(f, height=0.46, gems=(RUBY, EMERALD), front=RUBY, plates=5, plate_h=0.052)
    rg.nath(f)
    rg.earrings(f, 'jhumka')
    rg.collar_plate(f, 0.040, width=0.018, gems=(RUBY, EMERALD), leaves=9, leaf_h=0.022, half=0.064)
    rg.garland(f, 0.110, r=0.0034, half=0.070, pendant=EMERALD, color=PEARL, every=5, alt=GOLD, surf=srf, pend_h=0.028)
    rg.bangles(f, 6)
    rg.armlet(f, plate=False, width=0.016)
    rg.anklets(f, t=0.93, r=0.0030)
    f.log('hair')
    sheets(f, '#0b0705', '#22140d', '#0b0705', '#22140d')
    combed(f, count=900, fine=1200, front=0.0600, arch=True, layer=0.009)
    nape = B.h(0, 0.172, -0.052)
    plait(f, nape, length=0.62, r=0.024, turns=7)
    brows(f, thick=0.0028, count=190, length=0.0078)
    jasmine(f, nape + [0, 0.006, 0.0], (0, 0.75, -0.65), r=0.026, n=18)



def dress_surasa(f):
    """The mother of the nāgas: sea-green silk, and a crown of emeralds."""
    dress_sita(f, yellow='#0c5a50', maroon='#c98a1e', plain=True)
    B = f.body
    f.log('jewels')
    srf = f.surfaces()
    rg.crown(f, height=0.46, gems=(EMERALD, EMERALD), front=EMERALD, plates=5, plate_h=0.052)
    rg.nath(f)
    rg.earrings(f, 'jhumka')
    rg.collar_plate(f, 0.040, width=0.018, gems=(EMERALD, RUBY), leaves=9, leaf_h=0.022, half=0.064)
    rg.garland(f, 0.110, r=0.0034, half=0.070, pendant=EMERALD, color=PEARL, every=5, alt=GOLD, surf=srf, pend_h=0.028)
    rg.bangles(f, 6)
    rg.armlet(f, plate=False, width=0.016)
    rg.anklets(f, t=0.93, r=0.0030)
    f.log('hair')
    sheets(f, '#0b0705', '#22140d', '#0b0705', '#22140d')
    combed(f, count=900, fine=1200, front=0.0600, arch=True, layer=0.009)
    nape = B.h(0, 0.172, -0.052)
    plait(f, nape, length=0.62, r=0.024, turns=7)
    brows(f, thick=0.0028, count=190, length=0.0078)
    jasmine(f, nape + [0, 0.006, 0.0], (0, 0.75, -0.65), r=0.026, n=18)

def dress_child(f):
    """The child his mother dressed that morning: a short red wrap, beads with a
    charm, bells at his ankles, and his curls tied up out of his eyes."""
    J, B = f.J, f.body
    knee, hip = J['LeftLeg'][2], J['Hips'][2]
    f.log('dhoti')
    dhoti(f, dict(base='#c23a14', gold='#efbd55', bottom=[(0.0, 0.012, 'solid'), (0.018, 0.034, 'temple'), (0.058, 0.006, 'solid')], butti='flower', butti_gap=0.075, butti_size=0.024),
          '#efbd55', '#e6a11e', knee - 0.09, top_up=0.13, fan=0.05, ends=False, belt=False, flare=0.045)
    f.log('gold')
    srf = f.surfaces()
    rg.garland(f, 0.085, r=0.0085, half=0.105, color=matte('#7a2c12', 0.05), surf=srf, every=4, alt=GOLD, pendant=RUBY, pend_h=0.040, gap=0.006)
    rg.earrings(f, 'kundala', RUBY, r=0.011)
    rg.cuffs(f, t=0.80, width=0.018, style='rolled')
    rg.anklets(f, t=0.80, r=0.0055)
    f.log('hair')
    sheets(f, '#1c100a', '#5a3620', '#8a5a32', '#dcae78', down=('#7a4c26', '#d0a066'))
    topknot(f, '#1c100a', '#4a2c1a', wide=1.75)
    brows(f, thick=0.0030, count=120, length=0.0085, lift=0.004)


def dress_boy(f):
    """Lava and Kuśa: sons of a king, brought up in a hermitage. A wrap of
    ochre to the shin, a deerskin-brown shawl across the chest, seeds for
    jewels, and their hair wound up like the hermits'."""
    J = f.J
    ankle, knee = J['LeftFoot'][2], J['LeftLeg'][2]
    f.log('dhoti')
    dhoti(f, dict(base='#d9912a', gold='#8a3a18', bottom=[(0.0, 0.010, 'solid'), (0.016, 0.018, 'diamond')], rough=0.85, dirt=0.25), '#8a3a18', '#a4481c', lerp(knee, ankle, 0.45), fan=0.05, flare=0.05, belt=False)
    shawl(f, dict(base='#8a5a34', gold='#d8a860', bottom=[(0.004, 0.010, 'solid')], top=[(0.004, 0.010, 'solid')], rough=0.88, dirt=0.2), width=0.24, back=0.62, front=0.58)
    srf = f.surfaces()
    rg.garland(f, 0.085, r=0.0066, half=0.080, color=matte('#5a2410', 0.05), surf=srf, gap=0.010)
    P, W, c, r = rg.thread(f)
    f.smith.tube(P, r, 'Spine2', seg=5, closed=True, color=c, W=W)
    f.log('hair')
    sheets(f, '#0b0807', '#33221a', '#0b0807', '#33221a')
    mane(f, count=800, length=0.15, zmax=0.030, width=0.0140, wave=(0.007, 0.095), layer=0.016)
    topknot(f, '#120c0a', '#2a1c15', wide=1.15)
    brows(f, thick=0.0030, count=170, length=0.0085)


def dress_king(f):
    """An old king: Daśaratha of Ayodhyā, Janaka of Mithilā."""
    J, B = f.J, f.body
    ankle = J['LeftFoot'][2]
    f.log('robes')
    dhoti(f, dict(base='#f0e6cf', gold='#d8a23a', bottom=[(0.0, 0.016, 'solid'), (0.022, 0.044, 'paisley'), (0.072, 0.008, 'solid')], butti='flower', butti_gap=0.085, butti_size=0.024), '#d8a23a', '#a02430', ankle + 0.08, fan=0.06, plate=0.066, gem=RUBY, flare=0.060)
    shawl(f, dict(base='#8e1c2c', gold='#ecbc58', bottom=[(0.004, 0.010, 'solid'), (0.022, 0.044, 'paisley'), (0.074, 0.008, 'solid')], top=[(0.004, 0.010, 'solid'), (0.022, 0.044, 'paisley')], sides=[(0.0, 0.007, 'solid')]), width=0.27, back=0.72, front=0.70)
    f.log('regalia')
    srf = f.surfaces()
    rg.crown(f, height=0.78, gems=(RUBY, EMERALD), front=RUBY, plates=5, plate_h=0.070)
    rg.earrings(f, 'kundala', RUBY, r=0.016)
    rg.collar_plate(f, 0.058, width=0.024, gems=(RUBY, EMERALD), leaves=9, leaf_h=0.028)
    rg.garland(f, 0.19, r=0.0052, half=0.090, pendant=RUBY, color=PEARL, every=6, alt=GOLD, surf=srf, pend_h=0.040)
    rg.armlet(f, gem=RUBY, width=0.024, h=0.052)
    rg.cuffs(f, gem=EMERALD, width=0.046)
    f.log('hair')
    sheets(f, '#b4aca0', '#f0ebe0', '#b4aca0', '#f0ebe0')
    mane(f, count=700, length=0.20, zmax=0.046, wave=(0.007, 0.10))
    beard(f, count=1700, length=0.016, chin=420, long=0.085, point=0.4)
    moustache(f, reach=0.048, curl=10, count=160, thick=0.0040)
    brows(f, thick=0.0044, count=190, length=0.0115, wild=0.03)


ROLES = {
    'boy': dict(
        grow=child.youth, shape=both(child.boy_face, graceful(0.25, 0.8, 0.0)), dress=dress_boy, skin_size=1024,
        expression={'browInnerUp': 0.20, 'eyeWideLeft': 0.22, 'eyeWideRight': 0.22, 'mouthSmile': 0.35},
        look=dict(skin='#a88a72', reds=0.75, contrast=0.4, lips='#a05a50', lips_w=0.4, warm='#c86a50', blush=0.7, kohl=0.4, iris='#6a3e1c', brow='#0a0706', lash='#070505', lash_w=0.6,
                  marks=[brow_shade('#0a0706', 0.0026, 0.6), tilak()], cap=('#0c0908', long_cap(0.058, arch=True)), rough=0.5),
    ),
    'king': dict(
        expression={'browInnerUp': 0.32, 'mouthSmile': 0.15},
        shape=both(sculpt(0.3, 0.0), noble), dress=dress_king, skin_size=1024,
        look=dict(skin='#b98560', reds=0.7, lips='#8a5448', lips_w=0.4, warm='#b0604a', blush=0.4, kohl=0.3, iris='#5a3818', brow='#cfc8ba', lash='#3a2a20', brow_w=0.7,
                  marks=[tilak('#c81a1a')], cap=('#c4bcae', under_crown(0.050)), rough=0.55),
    ),
    # Hanumān as a child, who took the sun for a fruit.
    'child': dict(
        grow=child.grow, shape=both(child.plump, child.baby_face, child.little_vanara), dress=dress_child, skin_size=2048,
        expression={'browInnerUp': 0.25, 'eyeWideLeft': 0.6, 'eyeWideRight': 0.6, 'mouthSmile': 0.6},
        look=dict(skin='#d9a070', face='#e0a07a', face_w=0.6, contrast=0.35, reds=0.8, lips='#c46a5c', lips_w=0.4, warm='#dc6a4e', blush=1.0, kohl=0.45, iris='#7a4a20', brow='#2a180e', lash='#120a06', lash_w=0.9,
                  fur=dict(color='#b98350', light='#e6bd8a', bare=bare_vanara, depth=0.06), marks=[brow_shade('#2c180c', 0.0022, 0.5), tilak()],
                  cap=('#26160d', clear_ears(long_cap(0.058, arch=True))), rough=0.5),
    ),
    'citizen': dict(
        expression={'browInnerUp': 0.1, 'mouthSmile': 0.25},
        shape=both(sculpt(0.55, 0.0), noble, MANLY, lambda B: rakshasa_ears(B)), dress=dress_citizen, skin_size=1024,
        look=dict(skin='#94694c', reds=0.7, lips='#6e4038', lips_w=0.5, warm='#a0503a', blush=0.5, kohl=0.5, iris='#6a3c16', brow='#0c0806', lash='#0c0806', brow_w=1.2,
                  marks=[brow_shade('#0c0806', 0.0032, 0.7), stubble(w=0.30), tilak('#c81a1a')], cap=('#0c0908', long_cap(0.060)), rough=0.5),
    ),
    'lady': dict(
        expression={'browInnerUp': 0.15, 'mouthSmile': 0.32},
        shape=both(graceful(0.7, 0.9), FAIR), dress=dress_lady, skin_size=1024,
        look=dict(skin='#a8745a', contrast=0.6, reds=0.7, lips='#983642', lips_w=0.55, warm='#b85048', blush=0.8, kohl=0.7, shadow=0.3, iris='#6a3c18', brow='#0c0705', lash='#080504', lash_w=0.8,
                  marks=[makeup(lid='#6a3040', lip='#94303c', wing=0.5), brow_shade('#0c0705', 0.0026, 0.65), sita_marks], cap=('#0c0806', long_cap(0.0600, parted=True, arch=True)), rough=0.5),
    ),
    'sage': dict(
        expression={'browInnerUp': 0.3, 'mouthSmile': 0.2},
        shape=both(sculpt(0.3, 0.0)), dress=dress_sage, skin_size=1024,
        look=dict(skin='#b07a56', reds=0.7, lips='#8a5448', lips_w=0.4, warm='#b0604a', blush=0.4, kohl=0.2, iris='#5a3818', brow='#cfc8ba', lash='#3a2a20', brow_w=0.7,
                  marks=[tripundra()], cap=('#c4bcae', long_cap(0.056)), rough=0.55),
    ),
    'vanara': dict(
        expression={'browInnerUp': 0.2, 'mouthSmile': 0.3},
        shape=both(sculpt(0.7, 0.0), vanara(1.0, 1.35), outline((-0.020, -0.0400, 0.010, 0.012), (-0.044, -0.0520, 0.011, 0.009), (-0.057, -0.0425, 0.014, 0.006), (-0.069, -0.0470, 0.020, 0.007), (-0.082, -0.0430, 0.022, 0.006), (-0.091, -0.0355, 0.024, 0.008), (-0.106, -0.0400, 0.024, 0.014))), dress=dress_vanara, skin_size=1024,
        look=dict(skin='#b98a62', face='#b87a5c', face_w=0.8, lips='#94564a', lips_w=0.5, warm='#b05840', blush=0.5, kohl=0.4, iris='#a8762a', brow='#4a2c12', lash='#1a0e06',
                  fur=dict(color='#8a6236', light='#a87c4e', bare=bare_vanara, depth=0.10), marks=[brow_shade('#3a200c', 0.0030)], cap=('#4a2c12', long_cap(0.058)), rough=0.52),
    ),
    # "His body was like a mountain... his face was red like the rising sun."
    'hanuman': dict(
        expression={'browInnerUp': 0.32, 'browOuterUpLeft': 0.30, 'browOuterUpRight': 0.30, 'eyeWideLeft': 0.35, 'eyeWideRight': 0.35, 'mouthSmile': 0.45},
        shape=both(heroic(), sculpt(1.0), noble, vanara(0.55), maruti, outline((-0.020, -0.0400, 0.011, 0.012), (-0.044, -0.0520, 0.012, 0.009), (-0.055, -0.0490, 0.020, 0.006), (-0.064, -0.0525, 0.030, 0.010), (-0.0745, -0.0510, 0.030, 0.006), (-0.083, -0.0490, 0.030, 0.007), (-0.092, -0.0435, 0.030, 0.008), (-0.106, -0.0435, 0.026, 0.014))), dress=dress_hanuman, skin_size=2048, hair_size=2048,
        look=dict(skin='#d2935c', face='#d98a5c', face_w=0.6, lips='#cc7060', lips_w=0.12, warm='#d0543a', blush=0.6, kohl=0.8, iris='#77836c', brow='#0a0706', lash='#0a0606',
                  fur=dict(color='#a86f40', light='#d9a770', bare=bare_vanara, depth=0.15), marks=[rosy(), brow_shade('#120a08', 0.0026, 0.7), tilak()],
                  cap=('#0c0807', under_crown(0.052)), rough=0.48),
    ),
    # "She was clad in a single yellow cloth... beautiful, like a diamond covered in dust."
    'sita': dict(
        expression={'browInnerUp': 0.24, 'mouthSmile': 0.24, 'eyeBlinkLeft': 0.07, 'eyeBlinkRight': 0.07},
        shape=both(graceful(0.62, 0.85), lovely, VARMA), dress=dress_sita, skin_size=2048, hair_size=2048,
        look=dict(skin='#c98e66', contrast=0.55, reds=0.7, lips='#a83a42', lips_w=0.50, warm='#c8564a', blush=0.9, kohl=0.38, shadow=0.20, iris='#8a5228', brow='#0c0705', lash='#080504', lash_w=0.72,
                  marks=[makeup(lid='#8a4c38', lip='#a2343e', wing=0.35), brow_shade('#0c0705', 0.0024, 0.62), sita_marks], cap=('#0c0806', long_cap(0.0600, parted=True, arch=True)), rough=0.48),
    ),
    # "His complexion was like a dark cloud... robes of gold and crimson."
    'ravana': dict(
        expression={'browDownLeft': 0.55, 'browDownRight': 0.55, 'noseSneerLeft': 0.15, 'noseSneerRight': 0.15, 'mouthSmile': 0.10},
        shape=both(heroic(0.9, 0.006), sculpt(1.0), noble, MANLY), dress=dress_ravana, skin_size=2048, hair_size=2048,
        look=dict(skin='#565b74', reds=0.55, lips='#5a3440', lips_w=0.6, warm='#6a3a4a', blush=0.5, kohl=0.9, iris='#a8501a', brow='#050405', lash='#050405', brow_w=1.7,
                  marks=[brow_shade('#050405', 0.0042, 0.8), tripundra()], cap=('#0a090c', under_crown(0.050)), rough=0.46),
    ),
    # The Rākṣasa guards and Kiṅkaras: "fierce, with terrible forms".
    'guard': dict(
        expression={'browDownLeft': 0.9, 'browDownRight': 0.9, 'noseSneerLeft': 0.6, 'noseSneerRight': 0.6, 'mouthFrown': 0.4},
        shape=both(heroic(0.9, 0.006), sculpt(1.0), noble, MANLY, lambda B: rakshasa_ears(B)), dress=dress_guard, skin_size=1024,
        look=dict(skin='#69705a', reds=0.6, contrast=1.15, lips='#4a3230', lips_w=0.6, warm='#7a3a2a', blush=0.7, kohl=0.9, shadow=1.0, iris='#d8781a', brow='#080605', lash='#080605', brow_w=1.8,
                  marks=[brow_shade('#080605', 0.0046, 0.8), stubble(w=0.62)], cap=('#0c0908', long_cap(0.062)), rough=0.52),
    ),
    # The Rākṣasīs who guard Sītā in the grove.
    'rakshasi': dict(
        expression={'browDownLeft': 0.35, 'browDownRight': 0.35, 'mouthSmile': 0.30, 'noseSneerLeft': 0.08, 'noseSneerRight': 0.08},
        shape=both(graceful(1.1, 1.0), FAIR, lambda B: rakshasa_ears(B)), dress=dress_rakshasi, skin_size=1024,
        look=dict(skin='#86667f', contrast=0.65, reds=0.55, marks=[makeup(lid='#2c1030', lip='#6a1230', wing=1.0)], lips='#5a1a2e', lips_w=0.6, warm='#a04468', blush=0.8, kohl=1.0, shadow=0.5, iris='#e0a020', brow='#0a0608', lash='#0a0608', brow_w=1.6,
                  cap=('#0c080a', long_cap(0.060)), rough=0.5),
    ),
    # Aṅgada, Vālī's son, the young crown prince who led the search party south.
    'angada': dict(
        expression={'browInnerUp': 0.2, 'mouthSmile': 0.25},
        shape=both(heroic(0.7, 0.002), sculpt(0.9), graceful(0.55, 0.9, 0.0), vanara(0.80, 1.35), outline((-0.020, -0.0400, 0.010, 0.012), (-0.044, -0.0520, 0.011, 0.009), (-0.057, -0.0425, 0.014, 0.006), (-0.069, -0.0470, 0.020, 0.007), (-0.082, -0.0430, 0.022, 0.006), (-0.091, -0.0355, 0.024, 0.008), (-0.106, -0.0400, 0.024, 0.014))), dress=dress_angada, skin_size=2048,
        look=dict(skin='#c89468', face='#c08a68', face_w=0.8, lips='#a05a4c', lips_w=0.5, warm='#b85a40', blush=0.5, kohl=0.5, iris='#a8762a', brow='#5a3410', lash='#1a0e06',
                  fur=dict(color='#a8804c', light='#d4b684', bare=bare_vanara, depth=0.16), marks=[brow_shade('#3a200c', 0.0028), tilak('#c81a1a')],
                  cap=('#5a3812', under_crown(0.052)), rough=0.5),
    ),
    # Jāmbavān, king of the bears, oldest of the party, who woke Hanumān to his powers.
    'jambavan': dict(
        expression={'browInnerUp': 0.3},
        shape=both(sculpt(0.6, 0.0), bear, outline((-0.020, -0.0540, 0.020, 0.012), (-0.040, -0.0900, 0.024, 0.013), (-0.056, -0.0880, 0.026, 0.010), (-0.070, -0.0780, 0.028, 0.009), (-0.084, -0.0600, 0.028, 0.010), (-0.100, -0.0360, 0.030, 0.012))), dress=dress_jambavan, skin_size=1024,
        look=dict(skin='#6a4c39', reds=0.5, lips='#241814', lips_w=0.7, warm='#5a3020', blush=0.2, kohl=0.8, iris='#8a4a14', sclera=0.35, brow='#8a7a68', lash='#0a0806', brow_w=0.4,
                  fur=dict(color='#523a29', light='#8c6a4e', bare=bare_bear, depth=0.34, grey=0.62), marks=[bear_nose], rough=0.6),
    ),
    # Rāma, "dark as a blue lotus, his eyes long as its petals", in the dress of the forest.
    'rama': dict(
        expression={'browInnerUp': 0.20, 'mouthSmile': 0.40, 'eyeSquintLeft': 0.25, 'eyeSquintRight': 0.25, 'eyeBlinkLeft': 0.10, 'eyeBlinkRight': 0.10},
        shape=both(heroic(0.75, 0.002), sculpt(0.9), graceful(0.30, 1.0, 0.0), princely, PRINCELY), dress=dress_prince, skin_size=2048, hair_size=2048,
        look=dict(skin='#6b8095', reds=0.95, contrast=0.85, lips='#8a5664', lips_w=0.5, warm='#a06c74', blush=0.6, kohl=0.8, shadow=0.35, iris='#6e4220', brow='#070608', lash='#050405', lash_w=0.6,
                  marks=[brow_shade('#070608', 0.0036, 0.8), tilak()], cap=('#080605', long_cap(0.058, arch=True)), rough=0.57),
    ),
    # Lakṣmaṇa, golden as his brother is dark, and quicker to anger.
    'lakshmana': dict(
        expression={'browDownLeft': 0.18, 'browDownRight': 0.18, 'mouthSmile': 0.14},
        shape=both(heroic(0.8, 0.003), sculpt(1.0), graceful(0.25, 0.85, 0.0), noble, MANLY), dress=lambda f: dress_prince(f, silk='#24508e', edge='#e0a83c', cloak='#b8431a', stone=RUBY, flowers=False), skin_size=2048, hair_size=2048,
        look=dict(skin='#c98d5c', reds=0.75, lips='#9a4c44', lips_w=0.45, warm='#c0603c', blush=0.5, kohl=0.6, iris='#5a3418', brow='#0a0706', lash='#070505', lash_w=0.4,
                  marks=[brow_shade('#0a0706', 0.0032, 0.7), tilak()], cap=('#0c0908', long_cap(0.058, arch=True)), rough=0.47),
    ),
    # Sugrīva, king of the vānaras; and Vālī, so like him that Rāma could not tell them apart.
    'sugriva': dict(
        expression={'browInnerUp': 0.15, 'mouthSmile': 0.15},
        shape=both(heroic(0.95, 0.005), sculpt(1.0), vanara(0.95, 1.35), outline((-0.020, -0.0400, 0.010, 0.012), (-0.044, -0.0520, 0.011, 0.009), (-0.057, -0.0425, 0.014, 0.006), (-0.069, -0.0470, 0.020, 0.007), (-0.082, -0.0430, 0.022, 0.006), (-0.091, -0.0355, 0.024, 0.008), (-0.106, -0.0400, 0.024, 0.014))), dress=dress_sugriva, skin_size=2048,
        look=dict(skin='#cf8f58', face='#c67c56', face_w=0.8, lips='#a05440', lips_w=0.5, warm='#c05434', blush=0.6, kohl=0.6, iris='#b8781e', brow='#5a2c0c', lash='#1a0e06',
                  fur=dict(color='#b0703a', light='#e0ac6a', bare=bare_vanara, depth=0.18), marks=[brow_shade('#4a2208', 0.0034), tilak('#c81a1a')], cap=('#6a3410', under_crown(0.052)), rough=0.5),
    ),
    # Vibhīṣaṇa, Rāvaṇa's brother, who would not call wrong right.
    'vibhishana': dict(
        expression={'browInnerUp': 0.35, 'mouthSmile': 0.18},
        shape=both(heroic(0.6, 0.0), sculpt(0.6), noble, MANLY), dress=dress_vibhishana, skin_size=1024,
        look=dict(skin='#7a7888', reds=0.55, lips='#6a4048', lips_w=0.5, warm='#7a4a50', blush=0.4, kohl=0.6, iris='#5a3a1a', brow='#0c0a0c', lash='#080608', brow_w=1.3,
                  marks=[brow_shade('#0c0a0c', 0.0034, 0.7), stubble(w=0.4), tilak()], cap=('#121013', under_crown(0.050)), rough=0.48),
    ),
    # Mandodarī, "shining with gold and jewels", whom Hanumān took for Sītā.
    'mandodari': dict(
        expression={'browInnerUp': 0.2, 'mouthSmile': 0.18},
        shape=both(graceful(0.7, 0.9), lovely, VARMA), dress=dress_mandodari, skin_size=1024, hair_size=2048,
        look=dict(skin='#b9826a', contrast=0.55, reds=0.7, lips='#a02c3c', lips_w=0.55, warm='#bc5048', blush=0.9, kohl=0.7, shadow=0.3, iris='#6a3c1a', brow='#0c0705', lash='#080504', lash_w=0.8,
                  marks=[makeup(lid='#6a2c38', lip='#98303c', wing=0.6), brow_shade('#0c0705', 0.0026, 0.65), sita_marks], cap=('#0c0806', long_cap(0.0600, parted=True, arch=True)), rough=0.48),
    ),
    # Surasā, mother of the nāgas: green as deep water, with a serpent's golden eyes.
    'surasa': dict(
        expression={'browDownLeft': 0.12, 'browDownRight': 0.12, 'mouthSmile': 0.24},
        shape=both(graceful(0.9, 0.95), lovely, VARMA), dress=dress_surasa, skin_size=1024, hair_size=2048,
        look=dict(skin='#5f8f80', contrast=0.6, reds=0.25, lips='#4a2a4e', lips_w=0.6, warm='#5a7f8a', blush=0.5, kohl=1.0, shadow=0.45, iris='#f0b820', brow='#06100e', lash='#040808', lash_w=1.0,
                  marks=[makeup(lid='#0c3a40', lip='#4a2048', wing=1.0), brow_shade('#06100e', 0.0026, 0.65)], cap=('#060c0c', long_cap(0.0600, parted=True, arch=True)), rough=0.42),
    ),
}
