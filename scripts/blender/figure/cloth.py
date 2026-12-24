"""Cloth. Every garment is a grid of points (rows down the cloth, columns
across it) laid round the body, draped by Blender's cloth solver, then kept at
two densities: a fine grid whose folds go into a normal map and a coarse one
that is drawn."""

import hashlib
import os
import bpy
import numpy as np
from scipy import ndimage
from core import unit, lerp, smooth, srgb, mix, noise, height_normals, blend_normals

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '.cache', 'cloth')
FRONT = np.array([0.0, -1.0, 0.0])


class Sheet:
    """A garment: P (rows, cols, 3); closed sheets repeat their first column."""

    def __init__(self, name, P, closed=False, covers=False, blur=2.0, stride=3, swing=None):
        self.name, self.P, self.closed, self.covers = name, np.asarray(P, float), closed, covers
        self.blur, self.stride, self.swing = blur, stride, swing
        self.soft = None     # chains it moves in, see soft.py
        self.follow = None   # the garment it lies on and moves with
        self.W = None        # explicit weights, else taken from the skin below
        self.look = {}

    def surface(self):
        from core import Surface
        r, c = self.P.shape[:2]
        return Surface(self.P.reshape(-1, 3), grid_faces(r, c))

    @property
    def size(self):
        """Width and length in metres, for textures at true scale."""
        P = self.P
        return (np.linalg.norm(np.diff(P, axis=1), axis=2).sum(1).max(), np.linalg.norm(np.diff(P, axis=0), axis=2).sum(0).mean())


class Shell:
    """A fitted garment: the body's own skin over a region, cut cleanly along
    the region's edge, lifted off by `off` and turned in at the hems.
    phi(P) > 0 inside the region; v runs up the garment, u round it."""

    def __init__(self, name, body, phi, off=0.004, covers=True, wrap=1, hem=0.0025, relax=6):
        V, F, W = clip(body.V, body.tris['Skin'], body.W, phi(body.V))
        from core import vertex_normals
        N = vertex_normals(V, F)
        # Cloth bridges the hollows it would not follow.
        S = V + N * off
        from scipy import sparse
        E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
        n = len(V)
        A = ((sparse.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)).tocsr()))
        A = ((A + A.T) > 0).astype(float)
        edges = np.sort(E, 1)
        u, cnt = np.unique(edges, axis=0, return_counts=True)
        rim = np.zeros(n, bool)
        rim[u[cnt == 1].ravel()] = True
        L = sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
        for _ in range(relax):
            T = L @ S
            up = ((T - V) * N).sum(1) > off * 0.9
            S = np.where((up & ~rim)[:, None], T, S)
        self.name, self.V, self.F, self.W, self.covers = name, S, F, W, covers
        self.N = vertex_normals(S, F)
        # The hem turns in to the skin.
        re = E[np.isin(edges[:, 0] * n + edges[:, 1], u[cnt == 1][:, 0] * n + u[cnt == 1][:, 1])]
        ids = np.unique(re)
        m = -np.ones(n, int)
        m[ids] = n + np.arange(len(ids))
        inner = V[ids] - N[ids] * hem
        a, b = re[:, 0], re[:, 1]
        self.V = np.concatenate([self.V, S[ids], inner])
        k = len(ids)
        self.F = np.concatenate([F, np.stack([b + 0 * m[a], a, m[a] + k], 1), np.stack([b, m[a] + k, m[b] + k], 1)])
        self.F[len(F):] = np.where(self.F[len(F):] < n, m[np.minimum(self.F[len(F):], n - 1)], self.F[len(F):])
        self.N = np.concatenate([self.N, self.N[ids], self.N[ids]])
        self.W = np.concatenate([W, W[ids], W[ids]])
        self.look = {}
        self.wrap = wrap
        self.uvfn = None

    def surface(self):
        from core import Surface
        return Surface(self.V, self.F)

    def finish(self, atlas, px, c):
        rect = atlas.take(*px)
        x, y, w, h = atlas.inner(rect)
        P = self.V
        lo, hi = P[:, 2].min(), P[:, 2].max()
        if self.uvfn:
            u, v, size = self.uvfn(P)
        else:
            # Front and back halves lie side by side, joined at the sides.
            a = np.arctan2(P[:, 0] - c[0], -(P[:, 1] - c[1])) / (2 * np.pi) + 0.5
            u, v = a, (P[:, 2] - lo) / (hi - lo)
            size = (1.0, hi - lo)
        tex = fabric((h, w), size, **self.look)
        atlas.paint(rect, tex['color'], tex['normal'], tex['rough'], tex['metal'])
        # Faces across the seam get their own vertices on its far side.
        F = self.F.copy()
        V, N, W = P, self.N, self.W
        cross = (u[F].max(1) - u[F].min(1)) > 0.5
        far = np.unique(F[cross][u[F[cross]] < 0.5])
        m = np.arange(len(P))
        m[far] = len(P) + np.arange(len(far))
        u2 = np.r_[u, u[far] + 1]
        T = F[cross]
        F[cross] = np.where(u[T] < 0.5, m[T], T)
        u2 = np.clip(u2, 0, 1)
        v2 = np.r_[v, v[far]]
        return dict(V=np.concatenate([V, V[far]]), N=np.concatenate([N, N[far]]), W=np.concatenate([W, W[far]]),
                    UV=atlas.uv(rect, u2, np.clip(v2, 0, 1)), F=F)


def clip(V, F, W, phi):
    """Triangles of (V, F) where phi > 0, cut along phi = 0."""
    s = phi > 0
    k = s[F].sum(1)
    out = [F[k == 3]]
    nv, nw, cache = [], [], {}
    base = len(V)

    def cut(a, b):
        key = (min(a, b), max(a, b))
        if key not in cache:
            t = phi[a] / (phi[a] - phi[b])
            nv.append(V[a] + (V[b] - V[a]) * t)
            nw.append(W[a] + (W[b] - W[a]) * t)
            cache[key] = base + len(nv) - 1
        return cache[key]
    extra = []
    for f in F[(k == 1) | (k == 2)]:
        q = [int(i) for i in f]
        if s[q].sum() == 1:
            i = [j for j in range(3) if s[q[j]]][0]
            a, b, c = q[i], q[(i + 1) % 3], q[(i + 2) % 3]
            extra.append([a, cut(a, b), cut(a, c)])
        else:
            i = [j for j in range(3) if not s[q[j]]][0]
            a, b, c = q[i], q[(i + 1) % 3], q[(i + 2) % 3]
            p, r = cut(b, a), cut(c, a)
            extra += [[p, b, c], [p, c, r]]
    V2 = np.concatenate([V, np.array(nv).reshape(-1, 3)])
    W2 = np.concatenate([W, np.array(nw).reshape(-1, W.shape[1])])
    F2 = np.concatenate(out + [np.array(extra, int).reshape(-1, 3)])
    ids = np.unique(F2)
    re = np.zeros(len(V2), int)
    re[ids] = np.arange(len(ids))
    return V2[ids], re[F2], W2[ids]


def grid_faces(r, c):
    i = np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None, :]
    i = i.ravel()
    return np.stack([i, i + c, i + c + 1, i + 1], 1)


def mesh_object(name, V, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def collider(name, V, F, thick=0.004):
    ob = mesh_object(name, V, F)
    m = ob.modifiers.new('col', 'COLLISION')
    ob.collision.thickness_outer = thick
    ob.collision.thickness_inner = 0.02
    ob.collision.cloth_friction = 12
    ob.collision.use_culling = False
    del m
    return dict(ob=ob, V=np.asarray(V, float))


def drape(sheet, pin, colliders, frames=50, mass=0.2, bend=0.08, stiff=18.0, gap=0.004, quality=7, self_collide=False, gravity=1.0, shrink=0.0):
    """Let a sheet fall. `pin` (rows, cols) in [0, 1] holds points in place."""
    P = sheet.P
    # The same cloth over the same body falls the same way: keep the result.
    h = hashlib.sha1(repr((P.shape, sheet.closed, frames, mass, bend, stiff, gap, quality, self_collide, gravity, shrink)).encode())
    for a in (P, np.asarray(pin, float), *[co['V'] for co in colliders]):
        h.update(np.round(a, 5).tobytes())
    keep = os.path.join(CACHE, h.hexdigest()[:20] + '.npy')
    if os.path.exists(keep):
        sheet.P = np.load(keep)
        return sheet
    sheet.P = _drape(sheet, P, pin, [co['ob'] for co in colliders], frames, mass, bend, stiff, gap, quality, self_collide, gravity, shrink)
    os.makedirs(CACHE, exist_ok=True)
    np.save(keep, sheet.P)
    return sheet


def _drape(sheet, P, pin, colliders, frames, mass, bend, stiff, gap, quality, self_collide, gravity, shrink):
    r, c = P.shape[:2]
    n = c - 1 if sheet.closed else c
    V = P[:, :n].reshape(-1, 3)
    if sheet.closed:
        i = np.arange(r - 1)[:, None] * n + np.arange(n)[None, :]
        j = np.arange(r - 1)[:, None] * n + (np.arange(n)[None, :] + 1) % n
        F = np.stack([i, i + n, j + n, j], -1).reshape(-1, 4)
    else:
        F = grid_faces(r, c)
    ob = mesh_object('sim', V, F)
    vg = ob.vertex_groups.new(name='pin')
    w = np.asarray(pin)[:, :n].ravel()
    for lv in np.unique(np.round(w, 2)):
        if lv > 0:
            vg.add(np.nonzero(np.round(w, 2) == lv)[0].tolist(), float(lv), 'REPLACE')
    m = ob.modifiers.new('cloth', 'CLOTH')
    s = m.settings
    s.quality = quality
    s.mass = mass
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness = stiff * 0.4
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 8
    s.air_damping = 2.0
    s.shrink_min = shrink
    s.vertex_group_mass = 'pin'
    s.pin_stiffness = 5
    s.effector_weights.gravity = gravity
    cs = m.collision_settings
    cs.collision_quality = 4
    cs.distance_min = gap
    cs.use_self_collision = self_collide
    if self_collide:
        cs.self_distance_min = gap * 0.6
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    hide = [o for o in bpy.data.objects if o.modifiers.get('col') and o not in colliders]
    for o in hide:
        o.collision.use = False
    for f in range(1, frames + 1):
        sc.frame_set(f)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    out = np.empty(len(V) * 3)
    ev.data.vertices.foreach_get('co', out)
    for o in hide:
        o.collision.use = True
    bpy.data.objects.remove(ob, do_unlink=True)
    sc.frame_set(1)
    out = out.reshape(r, n, 3)
    if not np.isfinite(out).all():
        raise RuntimeError(f'{sheet.name}: the cloth blew up')
    return np.concatenate([out, out[:, :1]], 1) if sheet.closed else out


def relax(P, closed, amount=0.8):
    """Smooth a grid a little: the solver leaves cell-sized noise."""
    mode = 'wrap' if closed else 'nearest'
    core = P[:, :-1] if closed else P
    out = np.stack([ndimage.gaussian_filter(core[..., k], amount, mode=('nearest', mode)) for k in range(3)], -1)
    return np.concatenate([out, out[:, :1]], 1) if closed else out


def grid_normals(P, closed):
    du = np.gradient(P, axis=1)
    if closed:
        du[:, 0] = du[:, -1] = (P[:, 1] - P[:, -2]) / 2
    dv = np.gradient(P, axis=0)
    return du, dv, unit(np.cross(dv, du))   # outward: the grids run rightward and down


def resize(A, shape, order=1):
    """Resample a (r, c, k) grid to an image size, ends on ends."""
    r, c = A.shape[:2]
    y, x = np.meshgrid(np.linspace(0, r - 1, shape[0]), np.linspace(0, c - 1, shape[1]), indexing='ij')
    A = A.reshape(r, c, -1)
    return np.stack([ndimage.map_coordinates(A[..., k], [y, x], order=order, mode='nearest') for k in range(A.shape[2])], -1)


def finish(sheet, atlas, px, flip=False):
    """Split a sheet into the drawn grid and its textures. px: (w, h) pixels.
    Returns (V, UV, N, F, W-grid indices) with v = 0 at the last row."""
    P = sheet.P
    if flip:
        P = P[:, ::-1]
    r, c = P.shape[:2]
    k = sheet.stride
    ri = np.unique(np.r_[np.arange(0, r, k), r - 1])
    ci = np.unique(np.r_[np.arange(0, c, k), c - 1])
    L = relax(P, sheet.closed, k * 0.32)[np.ix_(ri, ci)]
    rect = atlas.take(*px)
    x, y, w, h = atlas.inner(rect)
    # Tangent-space normals of the fine folds over the coarse surface. Rows run
    # down the cloth, v runs up, so image rows are flipped.
    _, _, NH = grid_normals(P, sheet.closed)
    dul, dvl, NL = grid_normals(L, sheet.closed)
    nh = unit(resize(NH, (h, w)))
    nl, tl, bl = unit(resize(NL, (h, w))), unit(resize(dul, (h, w))), unit(resize(-dvl, (h, w)))
    tn = np.stack([(nh * tl).sum(-1), (nh * bl).sum(-1), (nh * nl).sum(-1)], -1)
    tn[..., 2] = np.maximum(tn[..., 2], 0.15)
    tn = unit(tn)[::-1]
    look = sheet.look
    size = sheet.size
    tex = fabric((h, w), size, **look)
    atlas.paint(rect, tex['color'], blend_normals(tn, tex['normal']), tex['rough'], tex['metal'])
    u = np.linspace(0, 1, c)[ci]
    v = 1 - np.linspace(0, 1, r)[ri]
    U, Vv = np.meshgrid(u, v)
    uv = atlas.uv(rect, U, Vv)
    F = grid_faces(len(ri), len(ci))
    return dict(V=L.reshape(-1, 3), UV=uv.reshape(-1, 2), N=NL.reshape(-1, 3), F=F, rect=rect, shape=L.shape[:2])


# -- woven patterns -------------------------------------------------------------------

def motif_paisley(X, Y):
    """A mango (ambi) motif: distance-like mask, unit sized, centred."""
    r = np.hypot(X, Y + 0.12)
    body = r - 0.30 * (1 - 0.35 * np.clip(Y, -1, 1))
    tipx = X - 0.22 * smooth(0.05, 0.5, Y)
    tip = np.hypot(tipx * 1.7, (Y - 0.22) * 0.9) - 0.2 * (1 - smooth(0.1, 0.5, Y) * 0.8)
    return np.minimum(body, tip)


def motif_flower(X, Y, petals=8):
    r, a = np.hypot(X, Y), np.arctan2(Y, X)
    return r - 0.34 * (0.72 + 0.28 * np.abs(np.cos(a * petals / 2)))


def band_pattern(kind, X, Y):
    """Gold-thread patterns over a band; X along it and Y across in [0, 1], in
    units of the band's width. Returns gold coverage in [0, 1]."""
    e = 0.03
    if kind == 'temple':      # rows of temple spires
        t = np.abs((X % 1) - 0.5) * 2
        return smooth(e, -e, Y - (0.95 - 0.75 * t))
    if kind == 'diamond':
        x, y = (X % 1) - 0.5, Y - 0.5
        d = np.abs(x) + np.abs(y)
        return np.maximum(smooth(0.05, 0.02, np.abs(d - 0.40) - 0.03), smooth(0.02, -0.02, d - 0.17))
    if kind == 'vine':
        y = Y - 0.5 - 0.22 * np.sin(X * np.pi * 2)
        stem = smooth(0.06, 0.03, np.abs(y))
        x = (X % 0.5) - 0.25
        s = np.where((X % 1) < 0.5, -1, 1)
        leaf = np.hypot(x * 1.3, (Y - 0.5 - s * 0.2) * 1.0) - 0.16
        return np.maximum(stem, smooth(0.03, -0.03, leaf))
    if kind == 'paisley':
        return smooth(e, -e, np.abs(motif_paisley((X % 1) - 0.5, Y - 0.5) + 0.05) - 0.07) + smooth(e, -e, motif_paisley((X % 1) - 0.5, Y - 0.5) + 0.2)
    return np.ones_like(X)


def fabric(shape, size, base='#c8501e', gold='#d9a441', bottom=(), top=(), sides=(), butti=None, butti_gap=0.09,
           butti_size=0.035, stripes=None, second=None, weave=0.0009, rough=0.62, sheen=0.0, leather=False, dirt=0.0, seed=1, fade=None):
    """Textures of a woven cloth `size` = (width, length) metres.
    bottom / top / sides: borders [(from edge, width, kind)], metres."""
    h, w = shape
    X, Y = np.meshgrid((np.arange(w) + 0.5) / w * size[0], (np.arange(h) + 0.5) / h * size[1])
    base = srgb(base)
    gold_c = srgb(gold)
    n1 = noise(shape, max(8, h / 6), seed)
    n2 = noise(shape, max(3, h / 60), seed + 1)
    col = np.tile(base, (h, w, 1)) * (1 + 0.10 * n1 + 0.05 * n2)[..., None]
    if fade:
        col = mix(col, srgb(fade[0]), smooth(fade[1], fade[2], Y))
    if second:   # a contrasting ground near the bottom edge
        col = mix(col, srgb(second[0]) * (1 + 0.08 * n2)[..., None], smooth(second[1] + 0.002, second[1] - 0.002, Y))
    g = np.zeros(shape)
    if stripes:
        color, gap, wide = stripes
        t = np.abs(((X / gap) % 1) - 0.5) * gap
        col = mix(col, srgb(color), smooth(wide * 0.6, wide * 0.4, t))
    if butti:
        ox = butti_gap
        row = np.floor(Y / ox)
        x = ((X / ox + 0.5 * (row % 2)) % 1 - 0.5) * ox / butti_size
        y = ((Y / ox) % 1 - 0.5) * ox / butti_size
        d = motif_paisley(x, y) if butti == 'paisley' else motif_flower(x, y)
        inner = d + 0.14
        g = np.maximum(g, smooth(0.03, -0.03, np.abs(d) - 0.045))
        g = np.maximum(g, smooth(0.03, -0.03, inner + 0.05))
    def bands(D, along, specs):
        nonlocal g
        for a, wd, kind in specs:
            y = (D - a) / wd
            m = (y > 0) & (y < 1)
            g = np.where(m, np.maximum(g, band_pattern(kind, along / wd, y)), g)
    bands(Y, X, bottom)
    bands(size[1] - Y, X, top)
    bands(X, Y, sides)
    bands(size[0] - X, Y, sides)
    g = np.clip(g, 0, 1)
    thread = 0.86 + 0.14 * np.sin(X / 0.0016 * np.pi) * np.sin(Y / 0.0016 * np.pi)
    col = mix(col, gold_c * (0.85 + 0.3 * (n2 * 0.5 + 0.5))[..., None], g * 0.95)
    if dirt:
        d = smooth(0.0, 0.6, noise(shape, h / 9, seed + 7) + 0.35 - Y / max(size[1], 0.1)) * dirt
        col = mix(col, srgb('#5a4632'), d * 0.6)
    # Height: gold thread stands proud; the weave itself, where it can be seen.
    px = size[1] / h
    hgt = ndimage.gaussian_filter(g, 0.8) * 0.0009 / px
    if leather:
        hgt = hgt + (noise(shape, 5, seed + 3, 2) * 0.35)
    else:
        hgt = hgt + noise(shape, (2, 7), seed + 3, 2) * 0.10
    nrm = height_normals(hgt, 1.1)
    del thread
    r = np.where(g > 0.4, 0.38, rough) + 0.06 * n2
    return dict(color=np.clip(col, 0, 1), normal=nrm, rough=np.clip(r, 0.2, 1), metal=g * 0.85 + sheen * (1 - g))
