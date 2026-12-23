"""Skin and fur textures. MakeHuman's photographic skin is regraded to each
role's complexion, then painted in the figure's own space: a map of where every
texel lies on the body lets marks, blushes and fur follow the anatomy."""

import numpy as np
from scipy import ndimage
from core import unit, smooth, srgb, mix, noise, height_normals, blend_normals


def rasterize(uvs, attrs, n):
    """Per-corner attributes (T, 3, k) drawn into an n x n image by their UVs."""
    k = attrs.shape[-1]
    img = np.zeros((n, n, k), np.float32)
    hit = np.zeros((n, n), bool)
    P = uvs * n - 0.5
    lo = np.clip(np.floor(P.min(1)).astype(int), 0, n - 1)
    hi = np.clip(np.ceil(P.max(1)).astype(int) + 1, 1, n)
    for t in range(len(P)):
        a, b, c = P[t]
        x0, y0 = lo[t]
        x1, y1 = hi[t]
        den = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(den) < 1e-9:
            continue
        X = np.arange(x0, x1)[None, :] - a[0]
        Y = np.arange(y0, y1)[:, None] - a[1]
        v = (X * (c[1] - a[1]) - Y * (c[0] - a[0])) / den
        w = (Y * (b[0] - a[0]) - X * (b[1] - a[1])) / den
        u = 1 - v - w
        e = -0.08
        m = (u >= e) & (v >= e) & (w >= e)
        if not m.any():
            continue
        val = u[..., None] * attrs[t, 0] + v[..., None] * attrs[t, 1] + w[..., None] * attrs[t, 2]
        img[y0:y1, x0:x1][m] = val[m]
        hit[y0:y1, x0:x1] |= m
    # Bleed past the islands' edges.
    if (~hit).any():
        idx = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
        img = img[idx[0], idx[1]]
    return img, hit


def fur_streaks(Pm, Fm, n, seed=3, steps=9, stride=1.3):
    """White noise smeared along the lie of the fur (a flow field in space,
    carried into the texture through the position map)."""
    m = Pm.shape[0]
    du = np.gradient(Pm, axis=1)
    dv = np.gradient(Pm, axis=0)
    a, b, c = (du * du).sum(-1), (du * dv).sum(-1), (dv * dv).sum(-1)
    p, q = (Fm * du).sum(-1), (Fm * dv).sum(-1)
    det = np.maximum(a * c - b * b, 1e-14)
    D = np.stack([(c * p - b * q) / det, (a * q - b * p) / det], -1)
    D = unit(ndimage.zoom(D, (n / m, n / m, 1), order=1))
    rng = np.random.default_rng(seed)
    N = ndimage.gaussian_filter(rng.random((n, n)), 0.6)
    N = (N - N.mean()) / N.std()
    y, x = np.mgrid[0:n, 0:n].astype(np.float32)
    out = N.copy()
    for sgn in (1, -1):
        px, py = x.copy(), y.copy()
        for k in range(steps):
            iy, ix = np.clip(py, 0, n - 1).astype(int), np.clip(px, 0, n - 1).astype(int)
            px += sgn * stride * D[iy, ix, 0]
            py += sgn * stride * D[iy, ix, 1]
            out += ndimage.map_coordinates(N, [py, px], order=1, mode='nearest')
    out /= out.std()
    return out


def maps(body, n=1024):
    """Position and normal of every texel of the skin sheet, at n x n."""
    T = np.concatenate([body.tris[k] for k in ('Skin', 'Mouth') if k in body.tris])
    U = np.concatenate([body.uvs[k] for k in ('Skin', 'Mouth') if k in body.tris])
    A = np.concatenate([body.V[T], body.N[T]], -1)
    img, hit = rasterize(U, A, n)
    return img[..., :3], unit(img[..., 3:]), hit


def flow_down(body, P, N):
    """The lie of body fur: down the trunk and limbs, back over the head."""
    H = body.heads
    d = np.zeros_like(P)
    d[..., 2] = -1
    for s in ('Left', 'Right'):
        a, e, w = H[s + 'Arm'], H[s + 'ForeArm'], H[s + 'Hand']
        for p, q in ((a, e), (e, w + (w - e) * 0.6)):
            ab = q - p
            t = np.clip(((P - p) @ ab) / (ab @ ab), 0, 1)
            r = np.linalg.norm(P - p - t[..., None] * ab, axis=-1)
            w_ = smooth(0.10, 0.06, r)
            d = d * (1 - w_[..., None]) + unit(ab) * w_[..., None]
    rel = (P - body.O) / body.s
    head = smooth(-0.13, -0.08, rel[..., 2]) * smooth(0.13, 0.10, np.abs(rel[..., 0]))
    back = np.stack([rel[..., 0] * 3, np.full(rel.shape[:-1], 1.0), -0.3 - rel[..., 2] * 0 - 0.5 * smooth(0.05, -0.05, rel[..., 2])], -1)
    d = d * (1 - head[..., None]) + unit(back) * head[..., None]
    d = d - N * (d * N).sum(-1, keepdims=True)
    return unit(d)


def blob(rel, c, r):
    return np.exp(-(((rel - np.asarray(c)) / np.asarray(r)) ** 2).sum(-1))


def paint(body, look, size=2048, nsize=1024):
    """The role's skin: (colour, normal, roughness) images, rows from v=0."""
    from core import to_linear
    tex = to_linear(body.textures['Skin'][..., :3])
    if tex.shape[0] != size:
        f = tex.shape[0] // size
        tex = tex[:size * f, :size * f].reshape(size, f, size, f, 3).mean((1, 3))
    Pm, Nm, hit = maps(body)
    up = size // Pm.shape[0]
    big = lambda a: ndimage.zoom(a, (up, up) + (1,) * (a.ndim - 2), order=1) if up > 1 else a  # noqa: E731
    P, N = big(Pm), unit(big(Nm))
    H = big(hit.astype(np.float32)) > 0.5
    mean = np.median(tex[H], 0)
    ratio = tex / mean
    base = srgb(look['skin'])
    rel = body.rel(P)
    face = smooth(0.03, -0.01, rel[..., 1]) * smooth(-0.13, -0.10, rel[..., 2]) * smooth(0.075, 0.055, np.abs(rel[..., 0]))
    # The scan's own lights and reds, a little firmer on pale-to-dark regrades.
    lum = ratio @ np.array([0.3, 0.55, 0.15])
    hue = ratio / np.maximum(lum[..., None], 1e-3)
    col = base * np.clip(lum, 0.02, 2.0)[..., None] ** look.get('contrast', 1.0) * hue ** look.get('reds', 0.8)
    scalp = smooth(0.045, 0.075, rel[..., 2]) + smooth(0.045, 0.07, rel[..., 1]) * smooth(-0.05, -0.02, rel[..., 2])
    scalp = np.clip(scalp, 0, 1)
    if 'face' in look:
        col = mix(col, srgb(look['face']) * np.clip(lum, 0.02, 2)[..., None] * hue ** 0.8, face * look.get('face_w', 0.7))
    lips = np.asarray(look.get('lips_c', (0, 0, 0)))
    del lips
    # Lips: the scan knows where they are, as its reddest skin near the mouth.
    L = body.rel(body.lips)
    near = blob(rel, L + (0, 0.004, 0), (0.034, 0.03, 0.017))
    red = ratio[..., 0] / np.maximum(ratio[..., 2], 1e-3)
    lipm = smooth(1.12, 1.45, red) * smooth(0.25, 0.6, near)
    if 'lips' in look:
        col = mix(col, srgb(look['lips']) * np.clip(lum, 0.3, 1.6)[..., None], lipm * look.get('lips_w', 0.7))
    blush = srgb(look.get('warm', '#c0503a'))
    w = sum(blob(rel, (d * 0.036, -0.02, -0.038), (0.018, 0.03, 0.014)) for d in (-1, 1))
    col = mix(col, col * 0.4 + blush * 0.6 * lum[..., None], np.clip(w, 0, 1) * 0.35 * look.get('blush', 1.0))
    # Kohl and depth round the eyes.
    for d in (-1, 1):
        c, r = body.eyes[d]
        q = np.linalg.norm(P - c, axis=-1)
        k = smooth(r + 0.0042 * body.s, r + 0.0012 * body.s, q) * (N[..., 1] < 0.3)
        col = mix(col, np.array([0.012, 0.008, 0.006]), k * look.get('kohl', 0.55))
        sock = blob(rel, (d * 0.032, -0.02, 0.008), (0.022, 0.03, 0.009))
        col = col * (1 - 0.25 * look.get('shadow', 0.6) * sock)[..., None]
    height = ndimage.gaussian_filter(lum, 0.8) - ndimage.gaussian_filter(lum, 7)
    hgt = height * 3.0
    rough = np.full(P.shape[:2], look.get('rough', 0.52)) - 0.10 * face * smooth(0.03, 0.0, np.abs(rel[..., 0])) - 0.12 * lipm
    if look.get('fur'):
        f = look['fur']
        flow = flow_down(body, Pm, Nm)
        st = fur_streaks(Pm, flow, size)
        bare = f['bare'](body, P, N, rel, face)          # 1 where the skin shows
        bare = np.clip(bare + 0.12 * noise(P.shape[:2], size / 40, 4), 0, 1)
        tone = 1 + f.get('depth', 0.26) * np.clip(st, -2.2, 2.2)
        patch = 1 + 0.10 * noise(P.shape[:2], size / 16, 9)
        fc = mix(srgb(f['color']), srgb(f['light']), np.clip(smooth(0.1, -0.7, N[..., 1]) * 0.6 + f.get('grey', 0) * smooth(0.6, 2.0, st), 0, 1))
        fc = fc * (tone * patch)[..., None] * (0.55 + 0.45 * np.clip(lum, 0, 1.4))[..., None]
        col = mix(fc, col, bare)
        hgt = hgt * bare + st * 0.55 * (1 - bare)
        rough = mix(np.full(P.shape[:2], 0.78), rough, bare)
    if look.get('marks'):
        for fn in look['marks']:
            col, rough = fn(body, col, rough, rel, N, P)
    if look.get('cap'):          # dark roots under the hair
        capm = look['cap'][1](body, rel, N)
        col = mix(col, srgb(look['cap'][0]) * (0.8 + 0.3 * noise(P.shape[:2], 4, 12, 2))[..., None], capm)
        rough = mix(rough, np.full_like(rough, 0.7), capm)
    del scalp
    if getattr(body, 'physique', None):
        # The edges of muscle, finer than the mesh can hold: slope from the
        # relief at the sheet's own scale, shade in the hollows between.
        m = body.physique.relief(Pm, Nm)
        px = np.linalg.norm(np.gradient(Pm, axis=1), axis=-1) * 0.5 + np.linalg.norm(np.gradient(Pm, axis=0), axis=-1) * 0.5
        px = np.clip(ndimage.gaussian_filter(np.minimum(px, 0.004), 3), 2e-4, 0.004)
        soft = ndimage.gaussian_filter(m, 1.0)
        dy, dx = np.gradient(soft)
        slope = np.clip(np.stack([-dx / px, -dy / px], -1) * hit[..., None], -0.8, 0.8) * 0.75
        hollow = np.clip((ndimage.gaussian_filter(m, 9) - soft) / 0.0028, -1, 1) * hit
        hollow = big(ndimage.gaussian_filter(hollow, 1.0))
        col = col * (1 - 0.34 * np.clip(hollow, 0, 1) + 0.10 * np.clip(-hollow, 0, 1))[..., None]
        muscle = big(slope)
    else:
        muscle = None
    nrm = height_normals(hgt, 0.9)
    if muscle is not None:
        nrm = blend_normals(nrm, unit(np.concatenate([muscle, np.ones(muscle.shape[:2] + (1,))], -1)))
    if size != nsize:
        f = size // nsize
        nrm = unit(nrm.reshape(nsize, f, nsize, f, 3).mean((1, 3)))
        rough = rough.reshape(nsize, f, nsize, f).mean((1, 3))
    return np.clip(col, 0, 1), nrm, np.clip(rough, 0.2, 1)
