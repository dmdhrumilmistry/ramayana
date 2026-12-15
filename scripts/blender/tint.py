"""Vertex colours: skin with its warm and cool zones, painted features, and
ambient occlusion read from the distance field."""

import numpy as np


def hex_rgb(h):
    h = h.lstrip('#')
    srgb = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(c, target, w):
    w = np.asarray(w)[:, None]
    return c * (1 - w) + np.asarray(target)[None, :] * w


def occlusion(field, P, N, strength=1.0, dists=(0.008, 0.02, 0.045)):
    """1 in the open, darker in creases: how far the field falls short of the
    distance stepped out along the normal."""
    occ = np.zeros(len(P))
    for i, d in enumerate(dists):
        s = field.sample(P + N * d)
        occ += (2.0 ** -i) * np.clip((d - s) / d, 0, 1)
    occ /= sum(2.0 ** -i for i in range(len(dists)))
    return np.clip(1 - strength * occ, 0.3, 1)


def skin(P, N, marks, look, field):
    """Skin colour for body vertices P with normals N."""
    base = hex_rgb(look['skin'])
    c = np.tile(base, (len(P), 1))
    M, s = marks['M'], marks['s']
    rel = (P - M) / s
    # Warmer where blood shows through: cheeks, nose, ears, lips, knuckles, knees.
    warm = hex_rgb(look.get('warm', '#c0503a'))
    w = np.zeros(len(P))
    for d in (-1, 1):
        w = np.maximum(w, np.exp(-np.sum(((rel - np.array([d * 0.034, -0.02, -0.036])) / np.array([0.02, 0.03, 0.016])) ** 2, 1)))
        e = marks[f'ear{d}']
        w = np.maximum(w, 0.7 * np.exp(-np.sum(((P - e) / (0.02 * s)) ** 2, 1)))
    w = np.maximum(w, 0.8 * np.exp(-np.sum(((rel - np.array([0, -0.042, -0.038])) / np.array([0.012, 0.02, 0.012])) ** 2, 1)))
    if 'face_tint' in look:
        # Hanumān's face, "red like the rising sun".
        f = smoothstep(0.01, -0.025, rel[:, 1]) * smoothstep(0.06, 0.02, rel[:, 2]) * smoothstep(0.07, 0.035, np.abs(rel[:, 0]))
        c = mix(c, hex_rgb(look['face_tint']), 0.45 * f)
    c = mix(c, warm, 0.22 * w * look.get('blush', 1.0))
    # Nostrils.
    for n in marks.get('nostrils', [M + np.array([d * 0.0068, -0.026, -0.0465]) * s for d in (-1, 1)]):
        c = mix(c, warm * 0.25, 0.85 * smoothstep(0.0042 * s, 0.002 * s, np.linalg.norm(P - n, axis=1)) * (N[:, 2] < -0.2))
    # Lips.
    L = marks['lips']
    lz_hi, lz_lo = marks['lipz']
    mw = marks['mouthw']
    # An ellipse round the mouth, a little bow-shaped on top.
    u = (P[:, 0] - L[0]) / mw
    vz = (P[:, 2] - L[2]) / s
    top = 0.0074 - 0.0026 * u * u + 0.001 * np.exp(-((np.abs(u) - 0.25) / 0.15) ** 2)
    bot = -0.0098 + 0.0055 * u * u
    lip = smoothstep(0.95, 0.75, np.abs(u)) * smoothstep(top + 0.0008, top - 0.0008, vz) * smoothstep(bot - 0.0008, bot + 0.0008, vz) \
        * smoothstep(L[1] + 0.014 * s, L[1] + 0.006 * s, P[:, 1])
    c = mix(c, hex_rgb(look.get('lips', '#a04a3c')), 0.55 * lip)
    # Eyes: a dark line along the lid rims, heaviest on the upper lid.
    re = marks['eye_r']
    hair = hex_rgb(look.get('brow', '#120c08'))
    for d in (-1, 1):
        e = marks[f'eye{d}']
        q = (P - e)
        dist = np.linalg.norm(q, axis=1)
        rim = smoothstep(re + 0.0036 * s, re + 0.0014 * s, dist) * smoothstep(-0.2, -0.6, q[:, 1] / np.maximum(dist, 1e-6))
        upper = smoothstep(-0.002 * s, 0.003 * s, q[:, 2])
        c = mix(c, np.array([0.02, 0.012, 0.008]), np.clip(rim * (0.35 + 0.6 * upper) * look.get('liner', 1.0), 0, 0.95))
        # Brows: an arched stroke above each eye, thick at the inner end.
        x = (P[:, 0] - M[0]) * d / s
        t = np.clip((x - 0.011) / 0.038, 0, 1)
        # Low at the inner end, rising to an arch two-thirds out, easing down.
        # A calm, gentle arch: the inner end no higher than the outer.
        zc = 0.0172 + 0.0038 * np.sin(np.pi * np.clip(t / 1.3, 0, 1)) - 0.0012 * t + look.get('brow_lift', 0.0)
        th = (0.0046 - 0.0022 * t) * look.get('brow_w', 1.0)
        brow = smoothstep(th, th * 0.45, np.abs(rel[:, 2] - zc)) * smoothstep(0.008, 0.014, x) * smoothstep(0.053, 0.046, x) \
            * smoothstep(0.02, 0.0, rel[:, 1]) * (N[:, 1] < -0.2)
        c = mix(c, hair, 0.95 * brow)
    # Nipples and navel get a touch of shade.
    if 'chest' in marks and look.get('bare_chest'):
        for d in (-1, 1):
            n = marks['chest'] + np.array([d * marks['shw'] * 0.2, 0, -0.005])
            c = mix(c, warm * 0.55, 0.6 * smoothstep(0.012, 0.007, np.linalg.norm((P - n) * np.array([1, 0.3, 1]), axis=1)))
    ao = occlusion(field, P, N, look.get('ao', 1.0))
    return c * ao[:, None]


def flat(P, N, color, field=None, ao=1.0, border=None):
    """A plain colour with occlusion, and optionally a band along an edge."""
    c = np.tile(hex_rgb(color), (len(P), 1))
    if border is not None:
        w, col = border
        c = mix(c, hex_rgb(col), w)
    if field is not None:
        c = c * occlusion(field, P, N, ao)[:, None]
    return c


def eyeball(P, center, forward, iris='#3a2412', sclera='#ece4da'):
    d = P - center
    d = d / np.linalg.norm(d, axis=1, keepdims=True)
    cosang = d @ forward
    ang = np.arccos(np.clip(cosang, -1, 1))
    c = np.tile(hex_rgb(sclera), (len(P), 1))
    ir = hex_rgb(iris)
    # The iris spans about a quarter of the eye's width (radius 6 of 15 mm),
    # lighter toward its rim, with a dark limbal ring and the pupil.
    c = mix(c, ir * 1.7, smoothstep(0.46, 0.42, ang))
    c = mix(c, ir, smoothstep(0.36, 0.2, ang))
    c = mix(c, np.array([0.02, 0.012, 0.008]), smoothstep(0.38, 0.43, ang) * smoothstep(0.5, 0.45, ang))
    c = mix(c, np.array([0.004, 0.003, 0.003]), smoothstep(0.17, 0.14, ang))
    # The eye's shade toward the corners.
    c *= (0.72 + 0.28 * smoothstep(1.3, 0.7, ang))[:, None]
    return c


def skin_mh(P, N, tex, brows, lashes, marks, look, field):
    """Skin colour for MakeHuman's mesh: the role's skin tone carrying the
    detail of MakeHuman's own skin texture (lips, nipples, knuckles, the
    shading of the eyelids), with brows and lashes from its hair cards."""
    base = hex_rgb(look['skin'])
    ref = np.median(tex, 0)
    ratio = np.clip(tex / np.maximum(ref, 1e-4), 0.35, 1.8)
    c = base[None, :] * ratio
    M, s = marks['M'], marks['s']
    rel = (P - M) / s
    warm = hex_rgb(look.get('warm', '#c0503a'))
    w = np.zeros(len(P))
    for d in (-1, 1):
        w = np.maximum(w, np.exp(-np.sum(((rel - np.array([d * 0.036, -0.02, -0.04])) / np.array([0.022, 0.03, 0.018])) ** 2, 1)))
        w = np.maximum(w, 0.6 * np.exp(-np.sum(((P - marks[f'ear{d}']) / (0.02 * s)) ** 2, 1)))
    if 'face_tint' in look:
        # Hanumān's face, "red like the rising sun".
        f = smoothstep(0.01, -0.025, rel[:, 1]) * smoothstep(0.06, 0.02, rel[:, 2]) * smoothstep(0.07, 0.035, np.abs(rel[:, 0]))
        c = mix(c, hex_rgb(look['face_tint']), 0.45 * f)
    c = mix(c, warm, 0.18 * w * look.get('blush', 1.0))
    # The lips: where the texture is redder than the skin round it.
    L = marks['lips']
    red = ratio[:, 0] / np.maximum(ratio[:, 2], 1e-3)
    near = smoothstep(0.045 * s, 0.03 * s, np.linalg.norm((P - L) * np.array([0.7, 1, 1]), axis=1))
    lip = smoothstep(1.06, 1.3, red) * near
    c = mix(c, hex_rgb(look.get('lips', '#a04a3c')), 0.6 * lip)
    hair = hex_rgb(look.get('brow', '#120c08'))
    c = mix(c, hair, np.clip(brows ** 0.8 * 0.9 * look.get('brow_w', 1.0), 0, 0.95))
    c = mix(c, np.array([0.02, 0.012, 0.008]), np.clip(lashes * 0.7 * look.get('liner', 1.0), 0, 0.9))
    # A fine dark line where the lids meet the eye.
    re = marks['eye_r']
    for d in (-1, 1):
        q = P - marks[f'eye{d}']
        dist = np.linalg.norm(q, axis=1)
        rim = smoothstep(re + 0.003 * s, re + 0.001 * s, dist) * smoothstep(-0.2, -0.6, q[:, 1] / np.maximum(dist, 1e-6))
        upper = smoothstep(-0.002 * s, 0.003 * s, q[:, 2])
        c = mix(c, np.array([0.02, 0.012, 0.008]), np.clip(rim * (0.25 + 0.5 * upper) * look.get('liner', 1.0), 0, 0.9))
    if 'bindi' in look:
        # A bindi between the brows, on the front of the forehead.
        b = M + np.array([0, 0, look.get('bindi_z', 0.026)]) * s
        front = N[:, 1] < -0.5
        r = np.linalg.norm((P - b)[:, [0, 2]], axis=1)
        c = mix(c, hex_rgb(look['bindi']), smoothstep(0.0045 * s, 0.0033 * s, r) * front * (P[:, 1] < b[1] + 0.03 * s))
    ao = occlusion(field, P, N, look.get('ao', 1.0))
    return c * ao[:, None]
