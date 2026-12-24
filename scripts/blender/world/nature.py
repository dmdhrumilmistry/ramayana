"""Trees, rocks and lotuses.

Leaf sprays are modelled leaf by leaf and photographed flat into a texture
sheet with their normals; the trees are then built from real trunks and
branches carrying hundreds of those sprays, each lit as part of a round crown.
Every tree also has a light far version.

    python nature.py out_dir [sheet|models]

Writes nature_color.png (alpha = leaf shape), nature_normal.png (blue = how
far light passes through) and nature.glb.
"""

import json
import os
import sys
import time

import bpy
import numpy as np
from PIL import Image
from scipy import ndimage

from model import Model, Mat, unit, lerp, smooth, srgb
from core import noise, to_srgb
from sheet import scene_setup, emitter
from parts import plain_material, export

PI = np.pi
SIZE = 2048
PAD = 6
rng = np.random.default_rng(5)


# -- leaves ----------------------------------------------------------------------------------

def leaf(m, p, ang, L, w, col, tilt=0.0, roll=0.0, bend=0.25, point=1.0, vein=0.86, nl=7, wavy=0.0):
    """One leaf growing from p in the card's plane at `ang` from up."""
    v = np.linspace(0, 1, nl)
    u = np.linspace(-1, 1, 5)
    W = np.sin(PI * np.clip(v, 0, 1) ** 0.8) ** 0.75 * (1 - 0.35 * point * v)
    W[0], W[-1] = 0.06, 0.02
    X = u[None] * (W * w / 2)[:, None]
    Z = np.repeat((v * L)[:, None], 5, 1)
    Y = -(np.abs(u)[None] ** 1.3) * w * 0.22 * W[:, None] + bend * L * (v ** 2)[:, None] + wavy * w * np.sin(v * 14)[:, None] * np.abs(u)[None]
    G = np.stack([X, Y, Z], -1)
    ca, sa = np.cos(roll), np.sin(roll)
    G = np.stack([G[..., 0] * ca + G[..., 1] * sa, -G[..., 0] * sa + G[..., 1] * ca, G[..., 2]], -1)
    ct, st = np.cos(tilt), np.sin(tilt)
    G = np.stack([G[..., 0], G[..., 1] * ct - G[..., 2] * st, G[..., 1] * st + G[..., 2] * ct], -1)
    c, s = np.cos(ang), np.sin(ang)
    G = np.stack([G[..., 0] * c + G[..., 2] * s, G[..., 1], -G[..., 0] * s + G[..., 2] * c], -1) + np.asarray(p, float)
    base = srgb(col) if isinstance(col, str) else col
    k = lerp(vein * 1.25, 1.0, np.minimum(1, np.abs(u) * 2.2))[None] * lerp(0.82, 1.12, v)[:, None]
    C = np.clip(base[None, None] * k[..., None], 0, 1)
    m.grid(G, LEAFM, color=C.reshape(-1, 3))


LEAFM = Mat('#ffffff', glow=1.0)          # the glow channel is reused: light passes through
TWIG = Mat('#4a3524')


def shade(col, k=0.18, hue=0.0):
    c = srgb(col) * rng.uniform(1 - k, 1 + k)
    c = c * np.array([1 + hue * rng.uniform(-1, 1), 1, 1])
    return np.clip(c, 0, 1)


def twig(m, a, b, r, bow=0.0):
    t = np.linspace(0, 1, 7)[:, None]
    P = np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
    d = unit(np.asarray(b, float) - a)
    P = P + np.array([d[2], 0, -d[0]]) * bow * np.sin(t * PI)
    m.tube(P, r * (1 - 0.6 * t[:, 0]), TWIG, seg=5)
    return P


def branchlets(m, n=5, spread=1.0, r=0.010):
    """A main twig from the foot of the card with side twigs; returns points
    along them all as (position, direction angle, order)."""
    out = []
    main = twig(m, (0, 0.02, 0.0), (rng.uniform(-0.05, 0.05), 0.02, 0.86), r, rng.uniform(-0.04, 0.04))
    for q in np.linspace(0.25, 1, 8):
        i = q * 6
        p = main[int(i)] * (1 - i % 1) + main[min(6, int(i) + 1)] * (i % 1)
        out.append((p, rng.uniform(-0.2, 0.2), 1.0))
    for k in range(n):
        q = lerp(0.10, 0.80, k / max(1, n - 1))
        s = 1 if k % 2 else -1
        a = s * rng.uniform(0.7, 1.05) * spread
        L = lerp(0.50, 0.26, k / max(1, n - 1))
        i = q * 6
        p = main[int(i)] * (1 - i % 1) + main[min(6, int(i) + 1)] * (i % 1)
        e = p + np.array([np.sin(a), 0, np.cos(a)]) * L
        P = twig(m, p, e, r * 0.6, s * 0.03)
        for j in (2, 3, 4, 5, 6):
            out.append((P[j], a, 0.9))
    return out


def spray(kind):
    def fn(m):
        pts = branchlets(m, *dict(ashoka=(5, 0.9), banyan=(4, 1.0), silver=(6, 1.0), golden=(6, 1.0), simshapa=(7, 1.0), pine=(6, 0.85)).get(kind, (5, 1.0)))
        depth = 0.0
        for p, a, o in pts:
            depth -= 0.0008
            q = p + [0, depth, 0]
            if kind == 'ashoka':
                for s in (-1, 1, 0):
                    leaf(m, q, a + s * rng.uniform(0.5, 1.2) + rng.uniform(-0.2, 0.2), rng.uniform(0.17, 0.24), 0.052, shade('#4d8a30', 0.25, 0.15), rng.uniform(-0.4, 0.2), rng.uniform(-0.5, 0.5), wavy=0.05)
            elif kind == 'banyan':
                for s in (-1, 1, 0):
                    leaf(m, q, a + s * rng.uniform(0.6, 1.3) + rng.uniform(-0.2, 0.2), rng.uniform(0.15, 0.21), 0.105, shade('#3f7a2e', 0.25, 0.12), rng.uniform(-0.5, 0.2), rng.uniform(-0.5, 0.5), point=0.6)
            elif kind in ('silver', 'golden'):
                c = '#cfd6e2' if kind == 'silver' else '#f0b03a'
                for s in (-1, 1, 0):
                    leaf(m, q, a + s * rng.uniform(0.5, 1.3) + rng.uniform(-0.25, 0.25), rng.uniform(0.12, 0.17), 0.072, shade(c, 0.22), rng.uniform(-0.5, 0.3), rng.uniform(-0.7, 0.7), point=0.7)
                if rng.random() < (0.4 if kind == 'silver' else 0.25):
                    bloom(m, q + [rng.uniform(-0.05, 0.05), -0.05, rng.uniform(-0.05, 0.05)], 0.055, '#ffb020' if kind == 'silver' else '#fff0c8', 6)
            elif kind == 'simshapa':
                for s in (-1, 1):
                    b = a + s * rng.uniform(0.5, 1.0)
                    d = np.array([np.sin(b), 0, np.cos(b)])
                    for j in range(1, 5):
                        for t in (-1, 1):
                            leaf(m, q + d * 0.036 * j, b + t * 1.0, rng.uniform(0.055, 0.075), 0.048, shade('#4b8238', 0.28, 0.12), rng.uniform(-0.4, 0.2), rng.uniform(-0.4, 0.4), point=0.3, nl=5)
            elif kind == 'pine':
                for j in range(26):
                    b = a + rng.normal(0, 0.75)
                    L = rng.uniform(0.09, 0.16)
                    e = q + np.array([np.sin(b) * L, rng.uniform(-0.05, 0.02), np.cos(b) * L])
                    m.tube(np.stack([q, (q + e) / 2 + [0, -0.004, 0], e]), np.array([0.0035, 0.0032, 0.0012]), LEAFM, seg=3, color=shade('#3a6a3c', 0.3, 0.1))
    return fn


def bloom(m, p, r, col, n=5):
    """A small open flower facing the viewer."""
    for i in range(n):
        a = i / n * 2 * PI + 0.3
        leaf(m, np.asarray(p) + [0, -0.01, 0], a, r, r * 0.8, shade(col, 0.12), 0.35, 0, bend=-0.2, point=0.2, nl=5)
    m.ball(p[0], p[1] - 0.02, p[2], r * 0.22, LEAFM, seg=8, rings=5, color=srgb('#ffd860'))


def blossom(m):
    """Aśoka flowers: round clusters, orange opening to scarlet."""
    for s in (-1, 1, 0):
        for k in range(3):
            leaf(m, (0, 0.05, 0.1 + 0.2 * k), s * rng.uniform(0.6, 1.3), 0.34, 0.085, shade('#3f7a2c', 0.2), -0.2, wavy=0.05)
    twig(m, (0, 0.03, 0), (0, 0.03, 0.7), 0.01)
    for cx, cz, R in ((0.0, 0.62, 0.23), (-0.24, 0.40, 0.18), (0.25, 0.36, 0.19), (0.02, 0.24, 0.14)):
        n = int(170 * (R / 0.22) ** 2)
        for i in range(n):
            q = unit(rng.normal(size=3))
            q[1] = -abs(q[1])
            p = np.array([cx, 0, cz]) + q * R * rng.uniform(0.75, 1.0)
            k = rng.random()
            c = '#ff4a18' if k < 0.5 else '#ff8a24' if k < 0.8 else '#e02414'
            for t in range(4):
                leaf(m, p, t * PI / 2 + rng.uniform(0, 1), 0.042, 0.032, shade(c, 0.15), 0.3, 0, bend=-0.2, point=0.2, nl=4)


def frond(m):
    """A palm frond lying along the card, stem to the left."""
    x = np.linspace(0, 3.94, 40)
    m.tube(np.stack([x, 0 * x - 0.02, 0.5 + 0 * x], 1), np.linspace(0.03, 0.006, 40), Mat('#8a8a3a', glow=0.3), seg=6)
    for s in (-1, 1):
        for i in range(78):
            t = (i + rng.random() * 0.4) / 78
            p = (0.18 + t * 3.68, 0.0002 * i, 0.5)
            L = 0.50 * np.sin(PI * min(1, t * 0.80 + 0.17)) ** 0.7 + 0.02
            a = PI / 2 - s * lerp(1.15, 0.50, t) + rng.uniform(-0.06, 0.06)
            leaf(m, p, a, L * 1.08, 0.046, shade('#5f9430', 0.2, 0.15), rng.uniform(-0.15, 0.1), s * 0.5, bend=0.12, nl=6)


def pad(m):
    """A lotus leaf from above, veined, notched."""
    a = np.linspace(0.12, 2 * PI - 0.12, 60)
    r = np.linspace(0, 0.485, 10)
    A, Rr = np.meshgrid(a, r)
    wob = 1 + 0.02 * np.sin(A * 9)
    G = np.stack([0.5 + np.sin(A) * Rr * wob, -0.05 * (Rr / 0.485) ** 4 + 0.004 * np.cos(A * 18) * Rr * 4, 0.5 - np.cos(A) * Rr * wob], -1)
    v = np.abs((A * 18 / (2 * PI)) % 1 - 0.5) * 2
    c = srgb('#4c8f45')[None, None] * lerp(1.45, 0.95, np.minimum(1, (1 - v) * 0 + v * 4))[..., None] * lerp(1.25, 0.9, Rr / 0.485)[..., None]
    m.grid(G[::-1], LEAFM, color=np.clip(c[::-1], 0, 1).reshape(-1, 3))


def petal(m):
    v = np.linspace(0, 1, 16)
    u = np.linspace(-1, 1, 13)
    W = np.sin(PI * (v * 0.84 + 0.16)) ** 0.6
    W[-1] = 0.0
    X = 0.5 + u[None] * W[:, None] * 0.45
    G = np.stack([X, -0.12 * (1 - u[None] ** 2) * W[:, None], np.repeat((0.02 + v * 0.96)[:, None], 13, 1)], -1)
    c = lerp(srgb('#fff2ea'), srgb('#f0628c'), (v ** 1.5)[:, None])[:, None] * (0.93 + 0.07 * np.cos(u * 22))[None, :, None]
    m.grid(G, LEAFM, color=np.clip(c, 0, 1).reshape(-1, 3))


# -- solid surfaces ---------------------------------------------------------------------------

def relief(h, col, depth):
    """A height image to colour with shadowed hollows, and normals."""
    dy, dx = np.gradient(ndimage.gaussian_filter(h, 0.8, mode='wrap'))
    n = unit(np.stack([-dx * depth, -dy * depth, np.ones_like(h)], -1))
    cav = ndimage.gaussian_filter(h, 7, mode='wrap') - h
    ao = np.clip(1 - np.maximum(cav, 0) * 3.0, 0.3, 1)
    return np.clip(col * ao[..., None], 0, 1), n


def bark(w, h, seed=1, col='#7a5a42', dark='#3a2a1e', moss=0.15):
    n = noise((h, w), (70, 16), seed, 4)
    ridge = 1 - np.abs(n) * 1.8
    f = noise((h, w), (20, 5), seed + 1, 3)
    H = np.clip(ridge, -0.4, 1) + 0.2 * f
    c = lerp(srgb(dark), srgb(col), smooth(-0.1, 0.9, H)[..., None]) * (1 + 0.16 * noise((h, w), 40, seed + 2, 3))[..., None]
    c = lerp(c, srgb('#6a7a3c'), (moss * smooth(0.1, 0.5, noise((h, w), 80, seed + 5, 3)))[..., None])
    return relief(H, c, 3.2)


def photo(name, w, h, tint=(1, 1, 1), depth=1.0, bright=1.0, sat=1.0):
    """A photographed surface (Poly Haven, CC0; see scripts/photos.mjs)."""
    d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '.cache', 'world', 'photo')
    im = lambda k: np.asarray(Image.open(os.path.join(d, f'{name}_{k}.jpg')).convert('RGB').resize((w, h), Image.LANCZOS)).astype(float)[::-1] / 255  # noqa: E731
    c = srgb_array(im('diff'))
    lum = c.mean(-1)
    broad = ndimage.gaussian_filter(lum, w / 6, mode='wrap')
    c = c * (lum.mean() / np.maximum(broad, 0.02))[..., None]
    grey = c @ np.array([0.3, 0.6, 0.1])
    c = (grey[..., None] + (c - grey[..., None]) * sat) * np.array(tint) * bright
    n = im('nor_gl') * 2 - 1
    return np.clip(c, 0, 1), unit(np.stack([n[..., 0] * depth, n[..., 1] * depth, np.maximum(n[..., 2], 0.1)], -1))


def srgb_array(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# Sheet layout: pixels from the top left, and the size each card shows in metres.
T = 512
CARDS = {
    'ashoka': (0, 0, T, T, 1, 1, spray('ashoka')), 'banyan': (T, 0, T, T, 1, 1, spray('banyan')),
    'silver': (2 * T, 0, T, T, 1, 1, spray('silver')), 'golden': (3 * T, 0, T, T, 1, 1, spray('golden')),
    'simshapa': (0, T, T, T, 1, 1, spray('simshapa')), 'pine': (T, T, T, T, 1, 1, spray('pine')), 'blossom': (2 * T, T, T, T, 1, 1, blossom),
    'palm': (0, 2 * T, 2 * T, 256, 4, 1, frond),
    'pad': (0, 2 * T + 256, 256, 256, 1, 1, pad), 'petal': (256, 2 * T + 256, 256, 256, 1, 1, petal),
}
FLATS = {
    'bark': (2 * T, 2 * T, T, T, lambda w, h: photo('bark_brown_02', w, h, depth=1.2)), 'palmbark': (3 * T, 2 * T, T, T, lambda w, h: photo('palm_tree_bark', w, h, depth=1.2)),
    'rock': (0, 3 * T, T, T, lambda w, h: photo('rock_face_03', w, h, (0.92, 1.04, 1.22), 1.2, 1.45, 0.6)), 'silverbark': (T, 3 * T, T, T, lambda w, h: bark(w, h, 21, '#c9cbd2', '#7a7c86', 0.0)),
    'canopy': (2 * T, 3 * T, T, T, None), 'needles': (3 * T, 3 * T, T, T, None), 'white': (512, 2 * T + 256, 128, 128, None),
}
RECT = {k: v[:4] for k, v in {**CARDS, **FLATS}.items()}


def shoot(name, sc, cam, mats, tmp, tile):
    """Photograph a card: colour, normal, translucency and shape."""
    x, y, w, h, mw, mh, fn = tile
    m = Model()
    fn(m)
    V, F, N, C, P, _ = m.arrays()
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    for layer, val in (('Col', C), ('Glow', np.repeat(P[:, 3:], 3, 1))):
        at = me.color_attributes.new(layer, 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[val, np.ones(len(V))].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.normals_split_custom_set_from_vertices(unit(N).tolist())
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    me.materials.append(mats['normal'])
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.ortho_scale = mw
    centred = name not in ('palm', 'pad', 'petal')
    cam.location = (0 if centred else mw / 2, -10, mh / 2)
    cam.data.clip_end = 40
    o = {}
    for k, spp in (('normal', 20), ('ao', 32), ('Col', 20), ('Glow', 8)):
        me.materials[0] = mats[k]
        sc.cycles.samples = spp
        sc.render.filepath = os.path.join(tmp, f'n_{name}_{k}.exr')
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath)
        im.alpha_mode = 'CHANNEL_PACKED'
        px = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(px)
        o[k] = px.reshape(h, w, 4).astype(float)
        bpy.data.images.remove(im)
        os.remove(sc.render.filepath)
    bpy.data.objects.remove(ob, do_unlink=True)
    A = o['Col'][..., 3]
    un = lambda q: q[..., :3] / np.maximum(q[..., 3:], 1e-3)  # noqa: E731
    n = un(o['normal']) * 2 - 1
    n = np.stack([n[..., 0], n[..., 2], np.abs(n[..., 1])], -1)
    col = un(o['Col']) * lerp(0.45, 1.0, np.clip(un(o['ao'])[..., :1], 0, 1) ** 1.2)
    # Spread the colour out past the leaf edges, so small mips stay green.
    solid = A > 0.5
    i = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    return np.clip(col[i[0], i[1]], 0, 1), unit(n[i[0], i[1]] + [0, 0, 1e-3]), un(o['Glow'])[..., 0][i[0], i[1]], A


def canopy(cards, w, h, kinds, seed):
    """Foliage seen from afar: sprays scattered thickly, near over far."""
    r = np.random.default_rng(seed)
    col = np.zeros((h, w, 3)) + srgb('#0e1a0c')
    nor = np.zeros((h, w, 3)) + [0, 0, 1.0]
    n = 330
    for k in range(n):
        C, N, G, A = cards[kinds[k % len(kinds)]]
        s = r.integers(96, 150)
        a = r.uniform(0, 360)
        z = s / C.shape[0]
        c = ndimage.rotate(ndimage.zoom(np.dstack([C, N, A]), (z, z, 1), order=1), a, reshape=False, order=1)
        t = np.radians(a)
        g = c[..., 3:6].copy()
        g[..., 0], g[..., 1] = c[..., 3] * np.cos(t) + c[..., 4] * np.sin(t), -c[..., 3] * np.sin(t) + c[..., 4] * np.cos(t)
        e = np.array([r.uniform(-0.5, 0.5), r.uniform(-0.5, 0.5), 0])
        y0, x0 = r.integers(0, h), r.integers(0, w)
        yy, xx = np.meshgrid((np.arange(c.shape[0]) + y0) % h, (np.arange(c.shape[1]) + x0) % w, indexing='ij')
        m = (c[..., 6:] > 0.5)
        lum = lerp(0.40, 1.05, k / n) * r.uniform(0.85, 1.15)
        col[yy, xx] = np.where(m, c[..., :3] * lum, col[yy, xx])
        nor[yy, xx] = np.where(m, unit(g + e), nor[yy, xx])
    # Neutral in hue: each tree gives its own colour.
    g = col.mean(-1, keepdims=True)
    return np.clip(g * 1.55 * lerp(np.ones(3), col / np.maximum(g, 1e-4), 0.35), 0, 1), nor


def build_sheet(out):
    sc, cam = scene_setup()
    mats = {k: emitter('n' + k, k) for k in ('normal', 'ao', 'Col', 'Glow')}
    color = np.zeros((SIZE, SIZE, 4))
    nor = np.zeros((SIZE, SIZE, 3)) + [0.5, 0.5, 0]
    got = {}

    def put(name, C, N, G, A):
        x, y, w, h = RECT[name]
        s = (slice(y, y + h), slice(x, x + w))
        color[s] = np.dstack([to_srgb(C), A])[::-1]
        nor[s] = np.dstack([N[..., 0] * 0.5 + 0.5, N[..., 1] * 0.5 + 0.5, G])[::-1]
    for name, tile in CARDS.items():
        t = time.time()
        got[name] = shoot(name, sc, cam, mats, out, tile)
        put(name, *got[name])
        print(f'  {name} {time.time() - t:.1f}s', flush=True)
    for name, (x, y, w, h, fn) in FLATS.items():
        one, nil = np.ones((h, w)), np.zeros((h, w))
        if name == 'canopy':
            C, N = canopy(got, w, h, ['banyan', 'ashoka'], 3)
            put(name, C, N, one * 0.6, one)
        elif name == 'needles':
            C, N = canopy(got, w, h, ['pine'], 4)
            put(name, C, N, one * 0.5, one)
        elif name == 'white':
            put(name, np.ones((h, w, 3)), np.zeros((h, w, 3)) + [0, 0, 1.0], nil, one)
        else:
            C, N = fn(w, h)
            put(name, C, N, nil, one)
    Image.fromarray((np.clip(color, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(out, 'nature_color.png'))
    Image.fromarray((np.clip(nor, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, 'nature_normal.png'))


# -- the trees ---------------------------------------------------------------------------------

class Tree:
    """Collects pieces with their own uv, tint and metal."""

    def __init__(self):
        self.V, self.F, self.N, self.U, self.C, self.n = [], [], [], [], [], 0

    def add(self, V, F, N, UV, tile, C):
        x, y, w, h = RECT[tile]
        UV = np.clip(np.asarray(UV, float), 0, 1)
        self.V.append(np.asarray(V, float)); self.N.append(unit(np.asarray(N, float))); self.F.append(np.asarray(F, int) + self.n)
        self.U.append(np.stack([(x + PAD + UV[:, 0] * (w - 2 * PAD)) / SIZE, 1 - (y + PAD + (1 - UV[:, 1]) * (h - 2 * PAD)) / SIZE], 1))
        C = np.asarray(C, float)
        self.C.append(np.broadcast_to(C, (len(V), 4)) if C.ndim == 1 else C)
        self.n += len(V)

    def limb(self, P, r, tile='bark', seg=8, C=(1, 1, 1, 0), lap=2.2, flute=0.0, laps=None):
        """A tapering limb along P whose bark repeats every `lap` metres."""
        P = np.asarray(P, float)
        r = np.broadcast_to(r, len(P)).astype(float)
        Tn = unit(np.gradient(P, axis=0))
        ref = np.array([1.0, 0, 0]) if abs(Tn[0][2]) > 0.7 else np.array([0, 0, 1.0])
        S = [unit(np.cross(Tn[0], ref))]
        for i in range(1, len(P)):
            S.append(unit(S[-1] - Tn[i] * (S[-1] @ Tn[i])))
        S = np.array(S)
        U = np.cross(Tn, S)
        a = np.linspace(0, 2 * PI, seg + 1)
        q = 1 + flute * np.maximum(0, np.cos(a * 5 + 0.7))[None] * np.linspace(1, 0, len(P))[:, None] ** 2.5
        ring = S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]
        G = P[:, None] + ring * (r[:, None] * q)[..., None]
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] / lap
        for i in range(len(P) - 1):               # one strip per span, so the bark can repeat
            v0 = d[i] % 1
            v1 = min(1.0, v0 + d[i + 1] - d[i])
            if v1 - v0 < 0.12:
                v0 = max(0, v1 - 0.12)
            V = np.concatenate([G[i], G[i + 1]])
            N = np.concatenate([ring[i], ring[i + 1]])
            h = seg // 2                               # there and back, turning at a corner: no seam
            u = np.where(np.arange(seg + 1) <= h, 1 - np.arange(seg + 1) / h, (np.arange(seg + 1) - h) / (seg - h))
            UV = np.concatenate([np.stack([u, u * 0 + v0], 1), np.stack([u, u * 0 + v1], 1)])
            k = np.arange(seg)
            F = np.concatenate([np.stack([k, k + 1, k + seg + 2], 1), np.stack([k, k + seg + 2, k + seg + 1], 1)])
            self.add(V, F, N, UV, tile, np.asarray(C, float))

    def card(self, p, up, out, size, tile, N, C, droop=0.15, wide=1.0):
        """A leaf spray: rooted at p, growing along `up`, its face to `out`."""
        up = unit(up)
        side = unit(np.cross(up, out))
        out = np.cross(side, up)
        V, UV, NN = [], [], []
        for j, v in enumerate((0.0, 0.55, 1.0)):
            for u in (-0.5, 0.5):
                q = p + side * u * size * wide + up * v * size - np.array([0, 0, 1.0]) * droop * size * v ** 2 + out * size * 0.10 * (1 - (2 * v - 1) ** 2)
                V.append(q); UV.append((u + 0.5, v)); NN.append(N)
        self.add(V, [[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4]], NN, UV, tile, C)

    def hull(self, V, F, N, tile, C, S):
        """A closed lump wearing a tile, each face laid on its own patch."""
        V, F = np.asarray(V), np.asarray(F)
        P = V[F]
        n = np.abs(unit(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])))
        ax = n.argmax(1)
        o = np.array([[1, 2], [0, 2], [0, 1]])[ax]
        q = np.take_along_axis(P, o[:, None], 2)
        lo, hi = q.min(1), q.max(1)
        base = (lo / S) % 1
        ext = np.minimum((hi - lo) / S, 1)
        base = np.minimum(base, 1 - ext)
        uv = base[:, None] + (q - lo[:, None]) / S
        self.add(P.reshape(-1, 3), np.arange(len(F) * 3).reshape(-1, 3), np.asarray(N)[F].reshape(-1, 3), uv.reshape(-1, 2), tile, np.asarray(C)[F].reshape(-1, 4) if np.ndim(C) == 2 else C)

    def mesh(self, name, mat):
        V, F, N, U, C = (np.concatenate(a) for a in (self.V, self.F, self.N, self.U, self.C))
        key = np.round(np.c_[V * 5e3, N * 100, U * 8192, C * 100]).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        V, N, U, C, F = V[first], N[first], U[first], C[first], inv[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], F.tolist())
        # The second uv channel carries how metallic a leaf is.
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', U[F.ravel()].astype(np.float32).ravel())
        me.uv_layers.new(name='Metal').data.foreach_set('uv', np.c_[C[:, 3], 0 * C[:, 3] + 1][F.ravel()].astype(np.float32).ravel())
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[np.clip(C[:, :3], 0, 1), np.ones(len(C))].astype(np.float32).ravel())
        me.color_attributes.active_color = at
        me.materials.append(mat)
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.normals_split_custom_set_from_vertices(unit(N).tolist())
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        print(f'  {name} {len(F)} triangles', flush=True)


def ico(sub):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1)
    ob = bpy.context.object
    V = np.array([v.co[:] for v in ob.data.vertices])
    F = np.array([p.vertices[:] for p in ob.data.polygons])
    bpy.data.objects.remove(ob, do_unlink=True)
    return V, F


def lump(V, seed, amp=0.22):
    r = np.random.default_rng(seed)
    out = np.ones(len(V))
    for _ in range(9):
        d = unit(r.normal(size=3))
        out += amp / 3 * np.sin(V @ d * r.uniform(2, 5) + r.uniform(0, 6))
    return V * out[:, None]


def curve(a, b, sag=0.0, n=6, wob=0.0):
    t = np.linspace(0, 1, n)[:, None]
    P = np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t
    P[:, 2] += sag * np.sin(t[:, 0] * PI)
    if wob:
        P[1:-1] += rng.normal(0, wob, (n - 2, 3))
    return P


def crown(t, clusters, tile, size, C, density=1.5, blossoms=0, centre=None, core=(0.50, 0.78, 0.42), droop=0.2):
    """Leaf sprays round each cluster; a leafy lump inside hides the gaps."""
    cs = np.array([c[:3] for c in clusters], float)
    mid = cs.mean(0) - [0, 0, 1.0] if centre is None else np.asarray(centre)
    top, low = max(c[2] + c[3] for c in clusters), min(c[2] - c[3] for c in clusters)
    I = ico(2)
    C = np.asarray(C, float)
    for ci, (x, y, z, r) in enumerate(clusters):
        c = np.array([x, y, z], float)
        sq = np.array([1, 1, 0.78])
        V = lump(I[0], ci) * r * 0.56 * sq + c
        t.hull(V, I[1], I[0], 'canopy', np.r_[np.array(core), 0], 4.0)
        n = int(4 * PI * r * r / size ** 2 * density)
        k = np.arange(n) + 0.5
        ph, th = np.arccos(1 - 2 * k / n), PI * (1 + 5 ** 0.5) * k
        D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)
        D = unit(D + rng.normal(0, 0.12, D.shape))
        for i, d in enumerate(D):
            p = c + d * r * sq * rng.uniform(0.62, 0.86)
            # Skip sprays buried inside a neighbour.
            if any(np.linalg.norm((p + d * size * 0.4 - q[:3]) / sq) < q[3] * 0.72 for j, q in enumerate(clusters) if j != ci):
                continue
            tang = unit(np.cross(d, unit(rng.normal(size=3))))
            up = unit(d * rng.uniform(0.35, 0.9) + tang * 0.9)
            face = unit(d + rng.normal(0, 0.25, 3))
            N = unit(unit(p - mid) * 0.65 + d * 0.6 + [0, 0, 0.25])
            hgt = (p[2] - low) / (top - low)
            sh = lerp(0.62, 1.08, np.clip(hgt * 0.7 + 0.3 * (d[2] * 0.5 + 0.5), 0, 1)) * rng.uniform(0.86, 1.12)
            bl = blossoms and rng.random() < blossoms and d[2] > -0.5
            t.card(p, up, face, size * rng.uniform(0.85, 1.2) * (0.8 if bl else 1), 'blossom' if bl else tile, N, np.r_[(np.ones(3) if bl else C[:3]) * sh, 0 if bl else C[3]], droop)


def far_crown(t, clusters, C, faces, S=6.0, tile='canopy', spots=None):
    """One closed low hull round all the clusters."""
    I = ico(3)
    bpy.ops.object.select_all(action='DESELECT')
    V, F, n = [], [], 0
    for i, (x, y, z, r) in enumerate(clusters):
        V.append(lump(I[0], i, 0.3) * r * [1, 1, 0.8] + [x, y, z]); F.append(I[1] + n); n += len(I[0])
    me = bpy.data.meshes.new('hull')
    me.from_pydata(np.concatenate(V).tolist(), [], np.concatenate(F).tolist())
    ob = bpy.data.objects.new('hull', me)
    bpy.context.scene.collection.objects.link(ob)
    a = ob.modifiers.new('r', 'REMESH')
    a.mode = 'VOXEL'
    a.voxel_size = max(c[3] for c in clusters) / 9
    b = ob.modifiers.new('d', 'DECIMATE')
    dg = bpy.context.evaluated_depsgraph_get()
    cnt = len(ob.evaluated_get(dg).data.polygons) * 2
    b.ratio = 1.0
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me2.calc_loop_triangles()
    b.ratio = faces / max(1, len(me2.loop_triangles))
    dg.update()
    me3 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me3.calc_loop_triangles()
    V = np.array([v.co[:] for v in me3.vertices])
    F = np.array([q.vertices[:] for q in me3.loop_triangles])
    bpy.data.objects.remove(ob, do_unlink=True)
    del cnt
    from core import vertex_normals
    N = vertex_normals(V, F)
    lo, hi = V[:, 2].min(), V[:, 2].max()
    sh = lerp(0.55, 1.05, ((V[:, 2] - lo) / (hi - lo)) * 0.7 + 0.3 * (N[:, 2] * 0.5 + 0.5))
    col = np.asarray(C, float)[None, :3] * sh[:, None]
    if spots is not None:
        w = np.random.default_rng(3).random(len(V)) < 0.35
        col[w] = np.asarray(spots)[None] * sh[w, None]
    t.hull(V, F, N, tile, np.c_[col, np.full(len(V), C[3])], S)


def tree(name, h, r0, r1, bend, clusters, tile, size, C, barkt='bark', density=1.5, blossoms=0, far=70, barkc=(1, 1, 1, 0), farc=None, spots=None, flute=0.35, extra=None, core=(0.50, 0.78, 0.42), seg=9):
    def fn(mat):
        t = Tree()
        k = np.linspace(0, 1, 8)
        P = np.stack([np.sin(k * 2.2) * bend, 0.12 * h * 0.12 * np.sin(k * 5), k * h], 1)
        rad = lerp(r0, r1, k ** 0.7) * (1 + 0.5 * np.exp(-k * 14))
        t.limb(P, rad, barkt, seg, barkc, flute=flute)
        # Branches leave the trunk below each cluster and run into its heart.
        for i, (x, y, z, r) in enumerate(clusters):
            s = np.clip((z - r * 0.9) / h, 0.45, 0.97)
            a = np.array([np.interp(s, k, P[:, j]) for j in range(3)])
            e = np.array([x, y, z + r * 0.1])
            rr = np.interp(s, k, rad)
            b = curve(a, e, sag=-0.08 * np.linalg.norm(e - a), n=5, wob=0.04 * r)
            t.limb(b, np.linspace(rr * 0.62, rr * 0.16, 5), barkt, 6, barkc)
            for _ in range(3):
                d = unit(rng.normal(size=3) + [0, 0, 0.3])
                m = b[rng.integers(2, 4)]
                t.limb(curve(m, e + d * r * 0.7, 0.05 * r, 4), np.linspace(rr * 0.26, 0.02, 4), barkt, 4, barkc)
        if extra:
            extra(t, clusters)
        crown(t, clusters, tile, size, C, density, blossoms, core=core)
        t.mesh(name, mat)
        f = Tree()
        f.limb(P[[0, 3, 7]], rad[[0, 3, 7]], barkt, 4, barkc)
        far_crown(f, clusters, farc or C, far, spots=spots)
        f.mesh(name + '_far', mat)
    return fn


def aerial(t, clusters):
    """A banyan's hanging roots."""
    for x, y, z, r in clusters[1:]:
        for _ in range(3):
            a = np.array([x * rng.uniform(0.5, 0.9), y * rng.uniform(0.5, 0.9), z - r * 0.4]) + rng.normal(0, 0.4, 3)
            e = np.array([a[0] + rng.normal(0, 0.2), a[1] + rng.normal(0, 0.2), 0 if rng.random() < 0.5 else a[2] * 0.4])
            t.limb(curve(a, e, 0, 5, 0.05), np.array([0.05, 0.05, 0.06, 0.07, 0.10]), 'bark', 5, (0.9, 0.9, 0.9, 0))


def palm(mat):
    for far in (False, True):
        t = Tree()
        k = np.linspace(0, 1, 5 if far else 11)
        P = np.stack([np.sin(k * 2.2) * 1.4, 0 * k, k * 14], 1)
        t.limb(P, 0.27 + 0.15 * np.exp(-k * 7) + 0.03 * k ** 6, 'palmbark', 4 if far else 9, (1, 1, 1, 0), lap=2.6)
        top = P[-1]
        n = 9 if far else 19
        for i in range(n):
            a = i * 2.39996
            q = i / (n - 1)
            el = lerp(1.25, -0.45, q ** 0.9)          # young fronds stand, old ones hang
            L = lerp(4.0, 5.2, np.sin(q * PI) ** 0.5)
            m = 4 if far else 7
            s = np.linspace(0, 1, m)
            ang = el - lerp(0.8, 1.35, q) * s ** 1.3
            step = L / (m - 1)
            out = np.r_[0, np.cumsum(np.cos((ang[1:] + ang[:-1]) / 2) * step)]
            up = np.r_[0, np.cumsum(np.sin((ang[1:] + ang[:-1]) / 2) * step)]
            d, sd = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
            C = top + d * out[:, None] + np.array([0, 0, 1.0]) * up[:, None]
            nn = -d * np.sin(ang)[:, None] + np.array([0, 0, 1.0]) * np.cos(ang)[:, None]
            half = 0.72
            rows = []
            for e in ((-1, 0, 1) if not far else (-1, 1)):
                rows.append(C + sd * e * half - nn * abs(e) * half * (0.45 if not far else 0.1))
            V = np.concatenate(rows)
            UV = np.concatenate([np.stack([s, np.full(m, (e + 1) / 2)], 1) for e in ((-1, 0, 1) if not far else (-1, 1))])
            N = np.concatenate([unit(nn + sd * e * 0.5 + [0, 0, 0.5]) for e in ((-1, 0, 1) if not far else (-1, 1))])
            F = []
            for r in range(len(rows) - 1):
                j = np.arange(m - 1) + r * m
                F += np.stack([j, j + 1, j + m + 1], 1).tolist() + np.stack([j, j + m + 1, j + m], 1).tolist()
            sh = lerp(1.1, 0.68, q) * rng.uniform(0.92, 1.08)
            dry = q > 0.88
            t.add(V, F, N, UV, 'palm', (sh * (1.3 if dry else 1), sh, sh * (0.6 if dry else 0.9), 0))
        if not far:
            I = ico(1)
            for i in range(7):
                a = i / 7 * 2 * PI
                t.hull(I[0] * [0.17, 0.17, 0.21] + top + [np.cos(a) * 0.32, np.sin(a) * 0.32, -0.28 - 0.1 * (i % 2)], I[1], I[0], 'white', (0.22, 0.30, 0.08, 0), 1)
        t.mesh('palm_far' if far else 'palm', mat)


def pine(mat):
    for far in (False, True):
        t = Tree()
        k = np.linspace(0, 1, 3 if far else 8)
        P = np.stack([0.12 * np.sin(k * 3), 0 * k, k * 14.6], 1)
        t.limb(P, lerp(0.46, 0.05, k), 'bark', 4 if far else 8, (0.95, 0.85, 0.8, 0), flute=0.2)
        if far:
            for z, r, h in ((3.6, 3.2, 4.4), (6.6, 2.5, 4.2), (9.4, 1.8, 3.8), (12, 1.05, 3.4)):
                a = np.linspace(0, 2 * PI, 8)
                V = np.concatenate([np.stack([np.cos(a) * r, np.sin(a) * r, 0 * a + z - 0.5], 1), [[0, 0, z + h]]])
                N = np.concatenate([np.stack([np.cos(a), np.sin(a), 0 * a + 0.6], 1), [[0, 0, 1]]])
                F = [[i, i + 1, 8] for i in range(7)]
                sh = np.r_[np.full(8, 0.95), 0.6]
                t.hull(V, F, N, 'needles', np.c_[np.outer(sh, (0.55, 0.85, 0.55)), np.zeros(9)], 5.0)
        else:
            tiers = 13
            for i in range(tiers):
                q = i / (tiers - 1)
                z = lerp(3.0, 14.0, q ** 0.95)
                R = lerp(3.3, 0.55, q ** 0.9)
                n = int(lerp(9, 5, q))
                for j in range(n):
                    a = j / n * 2 * PI + i * 1.1 + rng.uniform(-0.2, 0.2)
                    d = np.array([np.cos(a), np.sin(a), 0])
                    el = lerp(-0.12, 0.7, q)
                    L = R * rng.uniform(0.85, 1.1)
                    p = np.array([0.12 * np.sin(q * 3), 0, z])
                    e = p + d * L * np.cos(el) + [0, 0, L * np.sin(el)]
                    if q < 0.8:
                        t.limb(curve(p, e, 0.1, 3), np.array([0.07, 0.05, 0.015]), 'bark', 3, (0.8, 0.7, 0.65, 0))
                    m = max(1, int(round(L / 1.0)))
                    for s in range(m):
                        o = lerp(p, e, (s + 0.15) / m)
                        N = unit(d * 0.8 + [0, 0, 0.8])
                        sh = lerp(0.6, 1.1, (s + 1) / m) * rng.uniform(0.85, 1.1)
                        size = L / m * 1.5
                        for tw in (-0.5, 0.5):
                            t.card(o, unit(e - p) + [0, 0, 0.05], unit(np.array([0, 0, 1.0]) + np.cross(d, [0, 0, 1]) * tw), size, 'pine', N, (sh, sh, sh, 0), 0.12, 1.15)
        t.mesh('pine_far' if far else 'pine', mat)


def rocks(mat):
    from core import vertex_normals
    for i in range(3):
        r = np.random.default_rng(40 + i)
        V, F = ico(5)
        d = np.full(len(V), 1.25)
        for _ in range(22):                    # cleave it with planes
            n = unit(r.normal(size=3))
            d = np.minimum(d, r.uniform(0.78, 1.06) / np.maximum(V @ n, 1e-3))
        V = V * d[:, None]
        V = V + unit(V) * (lump(unit(V), i, 0.10) * unit(V)).sum(1, keepdims=True) * 0.12 - unit(V) * 0.12
        me = bpy.data.meshes.new('r')
        me.from_pydata(V.tolist(), [], F.tolist())
        ob = bpy.data.objects.new('r', me)
        bpy.context.scene.collection.objects.link(ob)
        ob.modifiers.new('d', 'DECIMATE').ratio = 240 / len(F)
        me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me2.calc_loop_triangles()
        V = np.array([v.co[:] for v in me2.vertices])
        F = np.array([q.vertices[:] for q in me2.loop_triangles])
        bpy.data.objects.remove(ob, do_unlink=True)
        fn = unit(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]))
        N = vertex_normals(V, F)
        sh = lerp(0.6, 1.05, smooth(-0.6, 0.5, V[:, 2]))
        t = Tree()
        t.hull(V, F, N, 'rock', np.c_[np.repeat(sh[:, None], 3, 1), np.zeros(len(V))], 1.3)
        # Between flat and smooth: broken faces with worn edges.
        t.N[0] = unit(t.N[0] + np.repeat(fn, 3, 0) * 1.4)
        t.mesh(f'rock{i}', mat)


def blades(t, n, h, w, spread, col, dry=0.2):
    """A tuft of grass: tapering blades leaning out from one root."""
    for i in range(n):
        a = i * 2.39996 + rng.uniform(-0.3, 0.3)
        q = (i + 0.5) / n
        d, sd = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
        L, lean = h * rng.uniform(0.65, 1.1), lerp(0.15, 0.95, q) * rng.uniform(0.7, 1.2)
        s = np.array([0, 0.5, 1.0])
        C = d * (spread * q * 0.35 + L * lean * s[:, None] ** 1.8 * 0.8) + np.array([0, 0, 1.0]) * (L * s * (1 - 0.35 * lean * s))[:, None] - [0, 0, 0.05]
        ww = w * np.array([1, 0.72])
        V = np.array([C[0] - sd * ww[0], C[0] + sd * ww[0], C[1] - sd * ww[1], C[1] + sd * ww[1], C[2]])
        c = np.array(col) * rng.uniform(0.8, 1.2)
        if rng.random() < dry:
            c = np.array([0.52, 0.42, 0.17]) * rng.uniform(0.8, 1.1)
        k = np.array([0.42, 0.42, 0.85, 0.85, 1.25])
        N = unit(np.array([0, 0, 1.0]) + d * 0.35)
        t.add(V, [[0, 1, 3], [0, 3, 2], [2, 3, 4]], np.repeat(N[None], 5, 0), np.full((5, 2), 0.5), 'white', np.c_[c * k[:, None], np.zeros(5)])


def undergrowth(mat):
    t = Tree()
    blades(t, 13, 0.46, 0.017, 0.5, (0.115, 0.165, 0.035))
    t.mesh('tuft', mat)
    t = Tree()
    blades(t, 15, 0.95, 0.020, 0.5, (0.20, 0.20, 0.055), 0.45)
    t.mesh('sedge', mat)
    t = Tree()                                  # a fern: fronds arching from the root
    for i in range(9):
        a = i * 2.39996
        L, el = rng.uniform(0.75, 1.05), lerp(1.15, 0.45, i / 8)
        s = np.linspace(0, 1, 4)
        ang = el - 1.25 * s ** 1.2
        st = L / 3
        out = np.r_[0, np.cumsum(np.cos((ang[1:] + ang[:-1]) / 2) * st)]
        up = np.r_[0, np.cumsum(np.sin((ang[1:] + ang[:-1]) / 2) * st)]
        d, sd = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
        C = d * out[:, None] + np.array([0, 0, 1.0]) * up[:, None] - [0, 0, 0.03]
        nn = -d * np.sin(ang)[:, None] + np.array([0, 0, 1.0]) * np.cos(ang)[:, None]
        V = np.concatenate([C + sd * e * 0.17 - nn * abs(e) * 0.05 for e in (-1, 1)])
        UV = np.concatenate([np.stack([s, np.full(4, (e + 1) / 2)], 1) for e in (-1, 1)])
        j = np.arange(3)
        F = np.stack([j, j + 1, j + 5], 1).tolist() + np.stack([j, j + 5, j + 4], 1).tolist()
        sh = rng.uniform(0.6, 0.95)
        t.add(V, F, np.concatenate([unit(nn + [0, 0, 0.8])] * 2), UV, 'palm', (sh * 0.72, sh * 0.92, sh * 0.62, 0))
    t.mesh('fern', mat)
    t = Tree()                                  # a low bush
    cl = [(0, 0, 0.58, 0.60), (0.48, 0.2, 0.42, 0.45), (-0.42, 0.28, 0.45, 0.48), (0.05, -0.48, 0.40, 0.45)]
    for c in cl:
        for k in range(3):                      # stems from one root, each its own way into the leaves
            e = np.array(c[:3]) + unit(rng.normal(size=3) + [0, 0, 0.6]) * c[3] * 0.55
            t.limb(curve((c[0] * 0.15, c[1] * 0.15, -0.1), tuple(e), 0.05, 4), np.linspace(0.024, 0.006, 4), 'bark', 4, (0.8, 0.75, 0.7, 0))
    for i, (x, y, z, r) in enumerate(cl):
        # Leaves in the shade within, and lit ones over them.
        for n, rad, size, lo, hi in ((9, 0.30, 0.34, 0.30, 0.42), (24, 0.68, 0.32, 0.62, 1.08)):
            for k in range(n):
                q = (k + 0.5) / n
                a, w = k * 2.39996 + i, 1.15 - 1.75 * q
                w = np.clip(w, -0.6, 1)
                d = unit(np.array([np.cos(a) * np.sqrt(1 - w * w), np.sin(a) * np.sqrt(1 - w * w), w]) + rng.normal(size=3) * 0.22)
                p = np.array([x, y, z]) + d * r * rad * rng.uniform(0.75, 1.1)
                if p[2] < 0.05:
                    continue
                lean = unit(np.cross(d, rng.normal(size=3)))
                t.card(p, unit(d * 0.7 + lean * 0.6 + [0, 0, 0.25]), unit(d + [0, 0, 0.6]), size * rng.uniform(0.8, 1.2), 'banyan', unit(d + [0, 0, 0.5]), np.r_[np.ones(3) * lerp(lo, hi, np.clip(p[2], 0, 1)), 0], 0.14)
    t.mesh('bush', mat)


def lotus(mat):
    t = Tree()
    a = np.linspace(0.12, 2 * PI - 0.12, 15)
    rings = [(0.0, 0.0), (0.55, 0.0), (0.88, 0.02), (0.95, 0.10)]
    V, UV, N = [], [], []
    for r, z in rings:
        for q in a:
            V.append((np.sin(q) * r, np.cos(q) * r, z + 0.03 + 0.02 * np.sin(q * 5) * (r > 0.5)))
            UV.append((0.5 + np.sin(q) * r / 0.95 * 0.485, 0.5 - np.cos(q) * r / 0.95 * 0.485))
            N.append((np.sin(q) * -0.3 * (r > 0.8), np.cos(q) * -0.3 * (r > 0.8), 1))
    F = []
    for i in range(3):
        j = np.arange(14) + i * 15
        F += np.stack([j, j + 15, j + 16], 1).tolist() + ([] if i == 0 else np.stack([j, j + 16, j + 1], 1).tolist())
    t.add(V, np.array(F)[:, ::-1], N, UV, 'pad', (1, 1, 1, 0))
    t.mesh('lotus_pad', mat)
    t = Tree()
    for n, pitch, L, w, z in ((8, 1.15, 0.62, 0.34, 0.10), (8, 0.72, 0.58, 0.32, 0.13), (6, 0.32, 0.48, 0.28, 0.15)):
        for i in range(n):
            b = i / n * 2 * PI + pitch * 3
            d, s = np.array([np.cos(b), np.sin(b), 0]), np.array([-np.sin(b), np.cos(b), 0])
            v = np.array([0, 0.35, 0.7, 1.0])
            el = pitch + (0.5 - v) * 0.7
            C = np.stack([np.cumsum(np.r_[0, np.sin(el[1:]) * L / 3]), np.cumsum(np.r_[0, np.cos(el[1:]) * L / 3])], 1)
            V, UV, N = [], [], []
            for j in range(4):
                c = d * (0.05 + C[j, 0]) + [0, 0, z + C[j, 1]]
                nn = -d * np.cos(el[j]) + np.array([0, 0, 1]) * np.sin(el[j])
                for u in (-1, 0, 1):
                    V.append(c + s * u * w / 2 + nn * abs(u) * w * 0.18); UV.append(((u + 1) / 2, v[j])); N.append(nn - s * u * 0.5)
            F = []
            for j in range(3):
                for u in (0, 1):
                    q = j * 3 + u
                    F += [[q, q + 1, q + 4], [q, q + 4, q + 3]]
            t.add(V, F, N, UV, 'petal', (1, 1, 1, 0))
    I = ico(1)
    t.hull(I[0] * [0.10, 0.10, 0.09] + [0, 0, 0.24], I[1], I[0], 'white', (0.95, 0.62, 0.10, 0), 1)
    t.mesh('lotus', mat)


yz = lambda L: [(x, -z, y, r) for x, y, z, r in L]  # noqa: E731  lists are kept as the game wrote them: y up
TREES = dict(
    ashoka=tree('ashoka', 7.6, 0.50, 0.26, 0.4, yz([(0, 9, 0, 3.4), (2.2, 8, 1, 2.6), (-2, 8.4, -0.6, 2.8), (0.4, 10.6, -1.6, 2.4), (-0.8, 7.4, 2, 2.4)]), 'ashoka', 1.9, (1, 1, 1, 0), blossoms=0.22,
                farc=(0.59, 0.98, 0.39, 0.00), spots=(1.0, 0.26, 0.10)),
    banyan=tree('banyan', 9.6, 1.0, 0.55, 0.6, yz([(0, 12, 0, 5), (4, 10.5, 1, 3.8), (-3.6, 11, -1.4, 4), (1, 14, -2, 3.4), (-1, 10, 3.6, 3.6), (2.4, 11, -3.4, 3.2)]), 'banyan', 2.7, (1, 1, 1, 0),
                farc=(0.50, 0.87, 0.34, 0.00), flute=0.7, extra=aerial, seg=11),
    palm=palm,
    silver=tree('silver', 6.6, 0.36, 0.18, 0.5, yz([(0, 7.6, 0, 2.7), (1.8, 6.8, 0.6, 2), (-1.6, 7, -0.4, 2.2), (0.3, 9, -1, 1.8)]), 'silver', 1.55, (1, 1, 1, 0.75), 'silverbark',
                farc=(1.00, 1.00, 1.00, 0.50), spots=(1.0, 0.72, 0.2), core=(1.0, 0.92, 1.0), density=2.3),
    golden=tree('golden', 5.4, 0.32, 0.16, 0.3, yz([(0, 6, 0, 2.4), (1.4, 5.4, 0.6, 1.8), (-1.3, 5.6, -0.4, 1.8)]), 'golden', 1.45, (1, 1, 1, 0.8), 'bark', barkc=(1.0, 0.78, 0.42, 0.4),
                farc=(1.00, 0.98, 0.31, 0.60), core=(1.0, 0.60, 0.22), density=2.3),
    simshapa=tree('simshapa', 17.5, 1.9, 0.9, 1.2, yz([(0, 22, 0, 9), (7, 19, 2, 6.5), (-6.5, 20, -2, 7), (2, 26, -3, 6), (-2, 18, 7, 6), (4, 20, -7, 6), (-5, 24, 4, 5)]), 'simshapa', 3.4, (1, 1, 1, 0),
                  density=1.7, far=130, farc=(0.50, 0.92, 0.45, 0.00), flute=0.8, seg=14),
    pine=pine, rocks=rocks, lotus=lotus, undergrowth=undergrowth,
)


def build_models(out):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mat = plain_material('Nature')
    for fn in TREES.values():
        fn(mat)
    export(os.path.join(out, 'nature.glb'))


if __name__ == '__main__':
    what = sys.argv[2] if len(sys.argv) > 2 else 'all'
    os.makedirs(sys.argv[1], exist_ok=True)
    if what in ('all', 'sheet'):
        build_sheet(sys.argv[1])
    if what in ('all', 'models'):
        build_models(sys.argv[1])
