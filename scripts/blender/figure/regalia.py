"""Crowns, collars, armlets and the rest, fitted to a figure and made by its Smith."""

import numpy as np
from scipy import ndimage
from core import lerp, unit, smooth, srgb
from jewel import GOLD, RUBY, EMERALD, SAPPHIRE, PEARL, matte, petal, frame_of


def head_ring(f, z, n=48, gap=0.006, tilt=0.0):
    """Points round the skull at head height z, starting in front."""
    B = f.body
    c = B.h(0, 0.082, z)
    a = np.arange(n) / n * 2 * np.pi
    out = []
    for an in a:
        v = unit(np.array([np.sin(an), -np.cos(an), tilt * np.cos(an)]))
        h = B.surface.ray(c + v * 0.01, v, 0.3)
        out.append((h[0] if h else c + v * 0.09) + v * gap)
    P = np.array(out)
    r = np.linalg.norm(P - c, axis=1)
    med = np.median(r)
    r = ndimage.gaussian_filter1d(np.clip(r, 0.86 * med, 1.22 * med), 2.0, mode='wrap')
    return c + unit(P - c) * r[:, None], c


CROWN = [(1.0, 0.0), (1.06, 0.003), (1.02, 0.008), (1.02, 0.027), (1.06, 0.032), (1.0, 0.037),
         (0.985, 0.050), (0.93, 0.070), (0.83, 0.090), (0.70, 0.106), (0.75, 0.110), (0.70, 0.116),
         (0.64, 0.124), (0.55, 0.141), (0.43, 0.155), (0.48, 0.159), (0.42, 0.164), (0.37, 0.174), (0.27, 0.189), (0.17, 0.200),
         (0.22, 0.205), (0.19, 0.212), (0.08, 0.219), (0.045, 0.232), (0.0, 0.254)]


def crown(f, z=0.046, height=1.0, gems=(RUBY, EMERALD), front=RUBY, plates=5, wings=False, gap=0.008, profile=CROWN, plate_h=0.074, tilt=0.10, flare=0.0):
    """A tall mukuṭa: a jewelled band, fluted tiers to a finial, a crest of
    leaf plates in front and a wing behind each ear."""
    B, S, s = f.body, f.smith, f.body.s
    n = 48
    ring, c = head_ring(f, z, n, gap * s, tilt)
    up = unit(np.array([0, 0.10, 1.0]))
    d = ring - c
    a = np.arange(n) / n * 2 * np.pi
    V = []
    for i, (k, h) in enumerate(profile):
        flute = 1 - 0.055 * (1 - np.abs(np.cos(a * 6))) ** 2 * smooth(0.037, 0.05, h) * smooth(0.21, 0.19, h)
        V.append(c + d * (k * flute * (1 + flare * smooth(0.03, 0.1, h)))[:, None] + up * h * s * height)
    V = np.concatenate(V)
    F = []
    for i in range(len(profile) - 1):
        for j in range(n):
            q = (j + 1) % n
            A, C = i * n, (i + 1) * n
            F += [[A + j, A + q, C + q], [A + j, C + q, C + j]]
    S.add(V, F, 'Head')
    # Stones and beads round the band.
    for i in range(0, n, 2):
        o = unit(d[i])
        p = c + d[i] * 1.02 + up * 0.0175 * s * height
        if i % 4 == 0:
            S.gem(p, o, 0.0052 * s, 0.0065 * s, 'Head', gems[(i // 4) % len(gems)])
        else:
            for k in (-1, 1):
                S.ball(p + up * k * 0.004 * s, 0.0024 * s, 'Head', PEARL, rings=3, segs=6)
    # Raised leaves up the first two tiers.
    for tier, (lv, k, hh, m) in enumerate(((0.040, 1.0, 0.052, 6), (0.119, 0.67, 0.032, 8))):
        for i in range(0, n, m):
            j = (i + (m // 2 if tier else 0)) % n
            o = unit(d[j])
            lean = 0.42 if tier == 0 else 0.62
            S.leaf(c + d[j] * k + up * lv * s * height + o * 0.0015, unit(o + up * lean), hh * s * 0.62, hh * s * height, 'Head', up=unit(up - o * lean), curl=0.0, beads=False)
    for lv, k, m in ((0.112, 0.77, 2), (0.160, 0.49, 3), (0.0035, 1.075, 2), (0.032, 1.075, 2)):
        for i in range(0, n, m):
            S.ball(c + d[i] * k + up * lv * s * height, 0.0026 * s * (1 if m == 1 else 1.2), 'Head', rings=3, segs=5)
    # The crest.
    spread = 0.30
    for i in range(plates):
        k = i - (plates - 1) / 2
        an = k * spread
        j = int(round(an / (2 * np.pi) * n)) % n
        o = unit(np.array([np.sin(an), -np.cos(an), 0.0]))
        hh = plate_h * s * (1.0 if k == 0 else 0.80 - 0.10 * (abs(k) - 1))
        foot = c + d[j] * 1.055 + up * 0.030 * s * height
        S.leaf(foot, unit(o + up * 0.02), hh * 0.62, hh, 'Head', up=unit(up + o * 0.10), gem=front if k == 0 else gems[abs(int(k)) % len(gems)], curl=0.12, beads=k == 0)
    if wings:
        for sd in (-1, 1):
            j = int(round(sd * 0.245 * n)) % n
            o = unit(d[j])
            foot = c + d[j] * 1.05 + up * 0.012 * s
            S.leaf(foot, unit(o * 0.55 + np.array([0, -1.0, 0])), 0.040 * s, 0.085 * s, 'Head', up=unit(up * 1.0 + o * 0.75 + np.array([0, 0.25, 0])), gem=gems[0], kind='flame', curl=-0.1)
    return c, d, up


def wheel(f, c, d, up, r=0.074, petals=16):
    """The śiraścakra: a wheel of gold standing behind the crown, with a round
    of red petals inside its beaded rim."""
    S, s = f.smith, f.body.s
    # It leans with the crown, which narrows upward, and sits on a boss.
    back = d[len(d) // 2]
    hs, ks = np.array([h for _, h in CROWN]), np.array([k for k, _ in CROWN])
    at_h = lambda h: c + back * np.interp(h, hs, ks) + up * h * s  # noqa: E731
    lie = unit(at_h(0.140) - at_h(0.020))
    n = unit(np.cross(np.array([1.0, 0, 0]), lie))
    n = n if n[1] > 0 else -n
    m = at_h(0.082) + n * 0.013 * s
    X = frame_of(n, up)
    at = lambda a, q, h=0.0: m + (np.array([np.sin(a) * q, np.cos(a) * q, h]) * s) @ X  # noqa: E731
    a = np.arange(40) / 40 * 2 * np.pi
    S.lathe([(0.0, -0.004 * s), (r * 0.97 * s, -0.004 * s), (r * s, 0.0), (r * 0.97 * s, 0.004 * s), (r * 0.80 * s, 0.0045 * s), (r * 0.76 * s, 0.001 * s), (0.0, 0.001 * s)], m, 'Head', axis=n, up=up, seg=40)
    S.tube(np.array([at(x, r) for x in a]), 0.0030 * s, 'Head', seg=6, closed=True)
    S.tube(np.array([at(x, r * 0.78, 0.003) for x in a]), 0.0018 * s, 'Head', seg=5, closed=True)
    S.tube(np.array([m - n * 0.030 * s, m]), 0.020 * s, 'Head', seg=14)
    red = matte('#b0141c')
    for i in range(petals):
        b = i / petals * 2 * np.pi
        for h, fl in ((0.003, 1), (-0.006, -1)):
            S.ball(at(b, r * 0.54, h), 0.0078 * s, 'Head', red, rings=5, segs=8, scale=(0.80, 1.75, 0.34), R=np.stack([np.array([np.cos(b), -np.sin(b), 0]), np.array([np.sin(b), np.cos(b), 0]), np.array([0, 0, 1.0])]) @ X)
        S.ball(at(b, r * 0.89, 0.004), 0.0034 * s, 'Head', PEARL if i % 2 else RUBY, rings=3, segs=6)
        # Flames of gold round the outside.
        S.leaf(at(b, r * 0.98), n, 0.020 * s, 0.024 * s, 'Head', up=unit(at(b, 1.0) - at(b, 0.0)), curl=0.0, beads=False)
    S.gem(at(0, 0, 0.004), n, 0.013 * s, 0.013 * s, 'Head', EMERALD)
    S.lathe([(0.0, 0.0), (r * 0.30 * s, 0.0), (r * 0.27 * s, 0.006 * s), (0.0, 0.007 * s)], m, 'Head', axis=n, up=up, seg=20)


def earrings(f, style='kundala', gem=RUBY, r=0.017):
    B, S, s = f.body, f.smith, f.body.s
    for sd in (-1, 1):
        e = B.ear[sd]
        lobe = e + np.array([sd * 0.002, -0.010, -0.024]) * s
        S.ball(lobe, 0.0045 * s, 'Head', rings=4, segs=8)
        since = len(S.pieces)
        if style == 'kundala':       # heavy rings with a stone
            a = np.linspace(0, 2 * np.pi, 21)[:-1]
            c = lobe + np.array([sd * 0.002, 0, -r - 0.003]) * [1, 1, s]
            P = c + np.stack([np.zeros(20), np.sin(a) * r * s, np.cos(a) * r * s], 1)
            S.tube(P, r * s * (0.16 + 0.12 * (0.5 - 0.5 * np.cos(a))), 'Head', seg=7, closed=True)
            S.gem(c + np.array([sd * 0.003 * s, -r * s * 0.0, -r * s]), (sd, -0.4, 0), 0.0052 * s, 0.0065 * s, 'Head', gem)
            S.ball(c + np.array([0, 0, -r * 1.45 * s]), 0.0036 * s, 'Head', PEARL)
        else:                        # jhumka: a bell under a flower stud
            S.gem(lobe + np.array([sd * 0.003, -0.002, 0]) * s, (sd, -0.8, 0), 0.0052 * s, 0.0052 * s, 'Head', gem)
            top = lobe + np.array([sd * 0.002, -0.001, -0.007]) * s
            S.lathe([(0.0006, 0.0), (0.004, -0.002), (0.0075, -0.007), (0.0095, -0.013), (0.0100, -0.015), (0.0086, -0.0152), (0.0, -0.012)][::-1] if False else
                    [(0.0, -0.012 * s), (0.0086 * s, -0.0152 * s), (0.0102 * s, -0.015 * s), (0.0095 * s, -0.013 * s), (0.0075 * s, -0.007 * s), (0.004 * s, -0.002 * s), (0.0006, 0)],
                    top, 'Head', seg=14)
            for k in range(9):
                an = k / 9 * 2 * np.pi
                S.ball(top + np.array([np.cos(an) * 0.0095, np.sin(an) * 0.0095, -0.0175]) * s, 0.0019 * s, 'Head', PEARL, rings=3, segs=5)
        f.dangles(since, 'drop', lobe[2] - 0.002 * s)


def collar_plate(f, drop, width=0.022, gems=(RUBY, EMERALD), leaves=9, half=0.07, leaf_h=0.03, surf=None, rise=0.0, gap=0.004):
    """A broad collar with leaf drops along its front."""
    S = f.smith
    P = f.collar(drop, half=half, surf=surf, rise=rise, gap=gap)
    n = len(P)
    W = f.body.weights_at(P)
    _, N, _, _ = f.body.surface.nearest(P, 0.5)
    N = np.stack([ndimage.gaussian_filter1d(N[:, k], 2, mode='wrap') for k in range(3)], 1)
    w = width
    pr = [(-0.001, -w * 0.5), (0.0045, -w * 0.45), (0.0022, -w * 0.3), (0.0034, 0), (0.0022, w * 0.3), (0.0045, w * 0.45), (-0.001, w * 0.5)]
    S.sweep(P, pr, 'Spine2', N, W=W)
    T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    down = unit(np.cross(T, N))
    down = np.where((down[:, 2:] > 0), -down, down)
    m = leaves // 2
    step = max(2, int(n * 0.40 / leaves))
    for k in range(-m, m + 1):
        i = (k * step) % n
        S.gem(P[i] + N[i] * 0.0032, N[i], w * 0.17, w * 0.22, 'Spine2', gems[abs(k) % len(gems)], up=down[i], W=W[i])
        h = leaf_h * (1 - 0.35 * abs(k) / max(m, 1))
        S.leaf(P[i] + down[i] * w * 0.46 + N[i] * 0.002, N[i], h * 0.62, h, 'Spine2', up=down[i], gem=None if k else gems[0], curl=-0.05, beads=k == 0, W=W[i])
        q = P[i] + down[i] * (w * 0.46 + h * 1.08) + N[i] * 0.004
        S.ball(q, 0.0032, 'Spine2', PEARL, W=W[i])
    return P


def bare(f, surf):
    """The garments strings lie on: all but a loose shawl, which goes over them."""
    return [s.surface() for s in f.sheets if (getattr(s, 'soft', None) or {}).get('kind') != 'shawl'] if surf is not None else None


def tucked(f, C, N):
    """Which of the points C along a string are well under a shawl."""
    srf = [s.surface() for s in f.sheets if (getattr(s, 'soft', None) or {}).get('kind') == 'shawl']
    hid = np.array([any(q.ray(c, n, 0.10) is not None for q in srf) for c, n in zip(C, N)], bool) if srf else np.zeros(len(C), bool)
    return ndimage.binary_erosion(np.r_[hid[-4:], hid, hid[:4]], iterations=3)[4:-4]


def strung(f, P, r, since, tip=None):
    """Hang the pieces made since `since` on a string along the closed loop P.
    Each piece says where it is on it (`at`, 0..1 from the front), or is the pendant."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    m = int(np.clip(round(d[-1] / 0.040), 8, 24))
    u = (np.linspace(0, 1, m + 1) + 0.5) % 1                         # from the nape, round the front
    Q = np.stack([np.interp(u * d[-1], d, P[:, k]) for k in range(3)], 1)
    W = f.body.weights_at(Q)
    _, N, _, _ = f.body.surface.nearest(Q, 0.5)
    bones, hang = f.soft.string(Q, W, N, r, tip, None if tip is None else W[m // 2])
    nb = len(f.body.bones)
    for p in f.smith.pieces[since:]:
        w = np.zeros(nb)
        at = p.get('at')
        if at is None:
            w[hang] = 1
        else:
            x = ((at + 0.5) % 1) * m
            s = np.clip(1 - np.abs(x - (np.arange(m) + 0.5)), 0, 1)
            s[0], s[-1] = max(s[0], x < 0.5), max(s[-1], x > m - 0.5)
            w[bones] = s / s.sum()
        p['W'] = np.tile(w, (len(p['V']), 1))


def garland(f, drop, r=0.0042, half=0.08, pendant=None, color=GOLD, every=None, alt=None, surf=None, gap=0.002, power=1.3, pend_h=0.045):
    """A long string of beads, with a pendant."""
    S = f.smith
    since = len(S.pieces)
    P = f.collar(drop, half=half, power=power, surf=bare(f, surf), gap=min(gap, 0.004) + r)
    P = np.concatenate([P, P[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = max(2, int(d[-1] / (r * 2.1)))
    x = (np.arange(n) + 0.5) / n
    C = np.stack([np.interp(x * d[-1], d, P[:, k]) for k in range(3)], 1)
    _, N, _, _ = f.body.surface.nearest(C, 0.5)
    for i, hid in enumerate(tucked(f, C, N)):
        if hid:
            continue
        big = every and i % every == every // 2
        S.ball(C[i], r * (1.45 if big else 1), 'Spine2', alt if big and alt is not None else color, rings=4 if big else 3, segs=6)
        S.pieces[-1]['at'] = x[i]
    tip = None
    if pendant is not None:
        # Square to the chest, not to the crease at the breastbone.
        _, N, _, _ = f.body.surface.nearest(P[:1], 0.5)
        n = unit(N[0] * [0, 1, 0.5])
        dn = unit(np.array([0, 0, -1.0]) - n * -n[2])
        S.leaf(P[0] + dn * r + n * 0.001, n, pend_h * 0.8, pend_h, 'Spine2', up=dn, gem=pendant, curl=-0.04)
        tip = P[0] + dn * (pend_h * 1.08) + n * 0.003
        S.ball(tip, 0.0042, 'Spine2', PEARL)
    strung(f, P, r, since, tip)


def bloom(f, p, ax, r, color, turn=0.0, petals=5):
    """One flower threaded on a garland: a round of petals, ruffled at the rim."""
    m = petals * 2
    a = np.arange(m) / m * 2 * np.pi + turn
    ruff = np.where(np.arange(m) % 2 == 0, 1.12, 0.80)
    R = frame_of(ax)
    V = [[0, 0, 0.42]]
    for k, h, w in ((0.62, 0.40, 0.3), (1.0, 0.06, 1.0), (0.62, -0.34, 0.3)):
        q = k * (1 + (ruff - 1) * w)
        V += [[np.cos(x) * u, np.sin(x) * u, h] for x, u in zip(a, q)]
    V += [[0, 0, -0.42]]
    F = [[0, 1 + i, 1 + (i + 1) % m] for i in range(m)]
    for j in range(2):
        for i in range(m):
            s, t = 1 + j * m + i, 1 + j * m + (i + 1) % m
            F += [[s, s + m, t + m], [s, t + m, t]]
    F += [[1 + 2 * m + i, len(V) - 1, 1 + 2 * m + (i + 1) % m] for i in range(m)]
    V = np.array(V) * r @ R + p
    f.smith.add(V, F, 'Spine2', color)


def flowers(f, drop, half=0.095, r=0.0125, surf=None):
    """A long garland: white jasmine, broken by bands of leaf, marigold and rose."""
    since = len(f.smith.pieces)
    P = f.collar(drop, half=half, power=1.25, surf=bare(f, surf), gap=0.002 + r * 0.8, n=96)
    P = np.concatenate([P, P[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = int(d[-1] / (r * 0.92))
    white, leaf, gold, rose = (petal(c) for c in ('#f4f0e6', '#2f7d2e', '#e9a21c', '#d0447a'))
    band = [white] * 7 + [leaf, gold, leaf] + [white] * 7 + [leaf, rose, rose, leaf]
    T = np.gradient(P, axis=0)
    C = np.stack([np.interp((np.arange(n) + 0.5) / n * d[-1], d, P[:, k]) for k in range(3)], 1)
    hid = tucked(f, C, f.body.surface.nearest(C, 0.5)[1])
    for i in range(n):
        x = (i + 0.5) / n * d[-1]
        at = lambda A: np.array([np.interp(x, d, A[:, k]) for k in range(A.shape[1])])  # noqa: E731,B023
        c = band[i % len(band)]
        if hid[i]:
            continue
        bloom(f, at(P), unit(at(T)), r * (1.0 if c is white else 0.90), c, turn=i * 0.9)
        f.smith.pieces[-1]['at'] = x / d[-1]
    e = P[0]
    for k, (c, q) in enumerate(((leaf, 0.9), (rose, 1.35), (rose, 1.15), (white, 0.9))):
        bloom(f, e + np.array([0, -0.004, -r * (1.0 + 0.95 * k)]), np.array([0, -0.25, -1.0]), r * q, c, turn=k)
    strung(f, P, r * 0.8, since, e + np.array([0, -0.004, -r * 4.2]))


def pearls(f, a, b, ts, r=0.0044):
    """Strings of pearls round a limb."""
    for side in ('Left', 'Right'):
        for t in ts:
            P, _ = f.limb(side + a, side + b, t, n=28, gap=0.002 + r * 0.6)
            f.smith.beads(np.concatenate([P, P[:1]]), r, side + a, color=PEARL)


def armlet(f, t=0.36, width=0.028, gem=RUBY, plate=True, h=0.062):
    for side, sd in (('Left', 1), ('Right', -1)):
        P, ax = f.limb(side + 'Arm', side + 'ForeArm', t, gap=0.001)
        b = side + 'Arm'
        f.smith.bangle(P, ax, b, width, 0.005, 'rolled')
        if plate:
            c = P.mean(0)
            out = unit(np.array([sd * 0.9, -0.55, 0.1]))
            out = unit(out - ax * (out @ ax))
            i = int(np.argmax(((P - c) * out).sum(1)))
            f.smith.leaf(P[i] + out * 0.004 + ax * width * 0.45, out, h * 0.66, h, b, up=-ax, gem=gem, curl=0.08)
            for k in (-1, 1):
                j = (i + k * 6) % len(P)
                o = unit(P[j] - c)
                f.smith.gem(P[j] + o * 0.004, o, 0.0055, 0.0065, b, gem, up=ax)


def cuffs(f, a='ForeArm', b='Hand', t=0.80, width=0.05, gem=RUBY, style='jewelled', thick=0.0045):
    for side in ('Left', 'Right'):
        P, ax = f.limb(side + a, side + b, t, gap=0.0015)
        f.smith.bangle(P, ax, side + a, width, thick, style, gem)


def bangles(f, count=4, t=0.86, gap=0.0085, r=0.0024, colors=(GOLD,)):
    for side in ('Left', 'Right'):
        for i in range(count):
            P, ax = f.limb(side + 'ForeArm', side + 'Hand', t - i * 0.036, n=24, gap=0.003)
            f.smith.tube(P, r * (1.5 if i in (0, count - 1) else 1), side + 'ForeArm', seg=6, closed=True, color=colors[i % len(colors)])


def anklets(f, t=0.86, bells=True, r=0.004):
    for side in ('Left', 'Right'):
        P, ax = f.limb(side + 'Leg', side + 'Foot', t, n=28, gap=0.003)
        f.smith.tube(P, r, side + 'Leg', seg=6, closed=True)
        if bells:
            for i in range(0, len(P), 2):
                f.smith.ball(P[i] - np.array([0, 0, r * 1.7]), r * 0.85, side + 'Leg', rings=3, segs=6)


def belt(f, z, gem=RUBY, width=0.03, surf=(), plate=0.055, tassels=0, tilt=0.0, gap=0.004):
    """A metal girdle with a medallion at the front."""
    P = f.waist_ring(z, 60, gap, tilt, extra=list(surf))
    c = P.mean(0)
    N = unit((P - c) * [1, 1, 0])
    W = np.zeros((len(P), len(f.body.bones)))
    W[:, f.body.bones.index('Hips')] = 1
    w = width
    pr = [(-0.002, -w * 0.5), (0.0065, -w * 0.44), (0.004, -w * 0.28), (0.0055, 0), (0.004, w * 0.28), (0.0065, w * 0.44), (-0.002, w * 0.5)]
    f.smith.sweep(P, pr, 'Hips', N, W=W)
    for i in range(3, len(P) - 2, 4):
        f.smith.gem(P[i] + N[i] * 0.005, N[i], w * 0.16, w * 0.2, 'Hips', gem if i % 2 else EMERALD)
    p = P[0] + N[0] * 0.007
    for k, r in ((14, plate * 0.62), ):
        for i in range(k):
            a = i / k * 2 * np.pi
            v = np.array([np.sin(a), 0, np.cos(a)])
            v = unit(v - N[0] * (v @ N[0]))
            f.smith.leaf(p + v * r * 0.42, N[0], r * 0.42, r * 0.62, 'Hips', up=v, curl=0.3, beads=False)
    f.smith.gem(p + N[0] * 0.002, N[0], plate * 0.24, plate * 0.24, 'Hips', gem)
    a = np.arange(16) / 16 * 2 * np.pi
    for an in a:
        v = np.array([np.sin(an), 0, np.cos(an)])
        f.smith.ball(p + v * plate * 0.33 + N[0] * 0.004, 0.0032, 'Hips', PEARL, rings=3, segs=5)
    return P


def thread(f, r=0.0022, color='#f0e6cc'):
    """The sacred thread, from the left shoulder to the right hip."""
    J = f.J
    sh = J['LeftArm'] * [0.45, 1, 1] + np.array([0, 0, 0.05])
    hip = J['RightUpLeg'] + np.array([-0.03, 0, 0.10])
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    c = (sh + hip) / 2
    u = unit(sh - hip)
    v = unit(np.cross(u, np.cross((0, -1.0, 0), u)))
    R = np.linalg.norm(sh - hip) / 2
    out = []
    for an in a:
        d = u * np.cos(an) * R * 1.02 + v * np.sin(an) * 0.2
        o = c + d * 1.6
        h = f.body.surface.ray(o, unit(c + u * np.cos(an) * R * 0.9 - o), 1.0)
        out.append(h[0] + h[1] * (r + 0.002) if h else c + d)
    P = np.array(out)
    # A taut thread spans the hollows: it is smoothed, lifted out of the flesh
    # wherever that sank it, and smoothed again, on twice as many points.
    P = np.stack([np.interp(np.arange(120) / 2, np.arange(61), np.append(P[:, k], P[0, k])) for k in range(3)], 1)
    for _ in range(6):
        P = np.stack([ndimage.gaussian_filter1d(P[:, k], 1.6, mode='wrap') for k in range(3)], 1)
        Q, N, _, _ = f.body.surface.nearest(P, 0.5)
        gap = ((P - Q) * N).sum(1)
        P = P + N * np.maximum(0, r + 0.0022 - gap)[:, None]
    W = f.body.weights_at(P)
    return P, W, matte(color), r


def horns(f, length=0.13, r=0.017, spread=1.0, color='#4a3c30', tip='#1a1410', back=0.0, rings=9):
    """A pair of ridged horns curving up from the brow."""
    B, s = f.body, f.body.s
    lo, hi = matte(color), matte(tip)
    for d in (-1, 1):
        base = B.surface.ray(B.h(d * 0.047, 0.05, 0.05), unit(np.array([d * 0.55, -0.35, 0.8])), 0.2)
        p0 = base[0] - unit(np.array([d * 0.5, -0.3, 0.8])) * 0.008 * s
        t = np.linspace(0, 1, 16)
        ang = t * 1.5
        x = d * spread * (0.055 * np.sin(ang) + 0.012 * t)
        z = length * (t - 0.10 * t ** 2)
        y = -0.030 * np.sin(t * np.pi) + back * t + 0.035 * t ** 2
        P = p0 + np.stack([x, y, z], 1) * s
        rr = r * s * (1 - t) ** 0.75 * (1 + 0.07 * np.cos(t * rings * 2 * np.pi)) + 0.0006
        n0 = len(f.smith.pieces)
        f.smith.tube(P, rr, 'Head', seg=9, color=lo)
        pc = f.smith.pieces[n0]
        k = np.repeat(smooth(0.35, 1.0, t), 9)[:, None]
        ridge = np.repeat(0.8 + 0.2 * np.cos(t * rings * 2 * np.pi), 9)[:, None]
        pc['C'][:, :3] = (lo * (1 - k) + hi * k) * ridge


def fangs(f, length=0.013, up=True, r=0.0030):
    B, s = f.body, f.body.s
    ivory = matte('#efe4cc')
    for d in (-1, 1):
        a = B.lips + np.array([d * 0.0165, 0.004, 0.0]) * s
        h = B.surface.ray(a + np.array([0, -0.05, 0]), (0, 1, 0), 0.2)
        p = h[0] + np.array([0, 0.0012, -0.001]) * s if h else a
        t = np.linspace(0, 1, 6)
        z = length * t * (1 if up else -1)
        P = p + np.stack([d * 0.0012 * t, -0.0045 * np.sin(t * 2.2), z], 1) * s
        f.smith.tube(P, r * s * (1 - t) ** 0.8 + 0.0002, 'Head', seg=6, color=ivory)


def shoulder_plates(f, color, trim=GOLD, layers=3, size=0.075, stud=GOLD):
    """Overlapping lames over each shoulder."""
    J, B, S = f.J, f.body, f.smith
    for side, d in (('Left', 1), ('Right', -1)):
        a, e = J[side + 'Arm'], J[side + 'ForeArm']
        ax = unit(e - a)
        out = unit(np.array([d * 0.75, -0.12, 0.75]))
        out = unit(out - ax * (out @ ax) * 0.8)
        side_v = unit(np.cross(ax, out))
        for k in range(layers):
            c = a + ax * (0.012 + 0.036 * k)
            rows, cols = 5, 15
            th = np.linspace(-1.25, 1.25, cols)
            G = []
            for i in range(rows):
                u = i / (rows - 1)
                q = c + ax * (0.052 * u)
                line = []
                for w in th:
                    v = out * np.cos(w) + side_v * np.sin(w)
                    h = B.surface.ray(q + v * 0.25, -v, 0.35)
                    r = 0.25 - h[2] if h else 0.06
                    r = np.clip(r, 0.045, 0.085)
                    line.append(q + v * (r + 0.016 - 0.0035 * k + 0.008 * np.sin(u * np.pi) + 0.006 * u))
                G.append(line)
            G = np.array(G)
            G[..., :] = ndimage.gaussian_filter(G, (0, 1.2, 0), mode='nearest')
            i = np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]
            i = i.ravel()
            F = np.concatenate([np.stack([i, i + cols, i + cols + 1], 1), np.stack([i, i + cols + 1, i + 1], 1)])
            V = G.reshape(-1, 3)
            from core import vertex_normals
            if (vertex_normals(V, F) * (V - c)).sum() < 0:
                F = F[:, ::-1]
            W = B.weights_at(np.repeat(c[None], len(V), 0) + out * 0.03)
            S.add(V, F, side + 'Arm', color, W=W * 0.35 + _one(B, side + 'Arm', len(V)) * 0.65)
            S.tube(G[-1], 0.0032, side + 'Arm', seg=5, color=trim, W=W[:cols] * 0.35 + _one(B, side + 'Arm', cols) * 0.65)
            for j in (2, 7, 12):
                S.ball(G[-2, j] + unit(G[-2, j] - c) * 0.002, 0.0045, side + 'Arm', stud, W=(W[:1] * 0.35 + _one(B, side + 'Arm', 1) * 0.65))


def _one(B, bone, n):
    W = np.zeros((n, len(B.bones)))
    W[:, B.bones.index(bone)] = 1
    return W


def boss(f, at, r=0.05, color=GOLD, gem=RUBY, bone=None):
    """A round embossed plate on the chest, facing out of the garment."""
    hit = None
    for srf in f.surfaces():
        h = srf.ray(at + np.array([0, -0.3, 0]), (0, 1, 0), 0.6)
        if h and (hit is None or h[2] < hit[2]):
            hit = h
    p, n = hit[0], np.array([0, -1.0, 0.12])
    W = f.body.weights_at(p[None])
    a0 = len(f.smith.pieces)
    f.smith.lathe([(r, -0.004), (r, 0.004), (r * 0.9, 0.008), (r * 0.8, 0.005), (r * 0.5, 0.009), (r * 0.3, 0.014), (0.0005, 0.016)][::-1], p, 'Spine2', axis=n, seg=22, color=color)
    f.smith.gem(p + unit(n) * 0.013, n, r * 0.26, r * 0.26, 'Spine2', gem)
    for i in range(10):
        a = i / 10 * 2 * np.pi
        f.smith.ball(p + np.array([np.cos(a), 0, np.sin(a)]) * r * 0.86 + unit(n) * 0.007, r * 0.07, 'Spine2', color)
    for q in f.smith.pieces[a0:]:
        q['W'] = np.repeat(W, len(q['V']), 0)


def tikka(f, gem=RUBY, z=0.060):
    """The jewel of the parting, on its chain (Sītā's cūḍāmaṇi)."""
    B, S, s = f.body, f.smith, f.body.s
    P = []
    for t in np.linspace(0, 1, 14):
        o = B.h(0, 0.08, 0.02)
        v = unit(np.array([0, -np.cos(0.55 + t * 0.95), np.sin(0.55 + t * 0.95)]))
        h = B.surface.ray(o + v * 0.3, -v, 0.4)
        # Resting on the hair, its far end tucked in under it.
        P.append(h[0] + v * s * (0.002 + 0.0055 * smooth(0.05, 0.3, t) - 0.006 * smooth(0.75, 1.0, t)))
    P = np.array(P)
    S.beads(P, 0.0016 * s, 'Head', gap=2.0)
    n = unit(P[0] - B.h(0, 0.08, 0.02))
    S.gem(P[0] + n * 0.001, n, 0.0065 * s, 0.0078 * s, 'Head', gem)
    dn = unit(np.cross(n, np.cross((0, 0, -1.0), n)))
    for k in (-1, 0, 1):
        S.ball(P[0] + dn * 0.0115 * s + np.array([k * 0.0055 * s, 0, 0.002 * abs(k) * s]) + n * 0.001, 0.0022 * s, 'Head', PEARL)
    for k in range(8):
        a = k / 8 * 2 * np.pi
        x = np.array([1.0, 0, 0])
        S.ball(P[0] + (x * np.cos(a) + dn * np.sin(a)) * 0.0098 * s + n * 0.001, 0.0018 * s, 'Head', PEARL)


def nath(f, r=0.0052):
    """A small ring in her left nostril, with a pearl and a ruby."""
    B, S, s = f.body, f.smith, f.body.s
    tip = min((B.surface.ray(B.h(0.0115, -0.3, z), (0, 1, 0), 0.6) for z in np.linspace(-0.050, -0.038, 9)), key=lambda h: h[0][1])[0]
    a = np.linspace(0, 2 * np.pi, 15)[:-1]
    c = tip + np.array([0.0006, 0.0006, -r * 0.92]) * s
    S.tube(c + np.stack([np.sin(a) * r * 0.55, -np.sin(a) * r * 0.70, np.cos(a) * r], 1) * s, 0.00042 * s, 'Head', seg=4, closed=True)
    S.ball(c + np.array([0, 0, -r]) * s, 0.0013 * s, 'Head', PEARL, rings=4, segs=6)
    S.ball(c + np.array([0.0022, -0.0028, -r * 0.7]) * s, 0.0010 * s, 'Head', RUBY, rings=4, segs=6)
