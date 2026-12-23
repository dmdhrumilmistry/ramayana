"""Shared tools for building figures: vectors, colour, the MakeHuman body read
from a rig, ray queries against surfaces, and texture atlases.

Blender's coordinates: Z up, the figure facing -Y, metres.
"""

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy import ndimage

# Bones that carry no skin of their own: leaf ends, eyes and jaw.
NON_DEFORM = ('_End', 'Eye', 'Jaw', 'Weapon')


# -- small maths ---------------------------------------------------------------

def unit(v, axis=-1):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-9)


def lerp(a, b, t):
    return np.asarray(a) + (np.asarray(b) - np.asarray(a)) * t


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(h):
    """'#rrggbb' to linear RGB."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return to_linear(c)


def to_linear(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0) + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def mix(a, b, w):
    w = np.asarray(w, float)
    if w.ndim and np.ndim(a) and w.ndim < np.ndim(a) or (np.ndim(a) == 1 and w.ndim):
        w = w[..., None]
    return np.asarray(a) * (1 - w) + np.asarray(b) * w


def noise(shape, cell, seed=0, octaves=3, wrap=True):
    """Smooth value noise in [-1, 1] over an image, `cell` pixels to a feature."""
    rng = np.random.default_rng(seed)
    out = np.zeros(shape)
    amp, tot = 1.0, 0.0
    cy, cx = (cell, cell) if np.isscalar(cell) else cell
    for _ in range(octaves):
        n = (max(2, int(round(shape[0] / cy))), max(2, int(round(shape[1] / cx))))
        g = rng.uniform(-1, 1, n)
        out += amp * ndimage.zoom(np.pad(g, 2, mode='wrap' if wrap else 'edge'),
                                  (shape[0] / n[0], shape[1] / n[1]), order=2)[
            int(2 * shape[0] / n[0]):int(2 * shape[0] / n[0]) + shape[0],
            int(2 * shape[1] / n[1]):int(2 * shape[1] / n[1]) + shape[1]]
        tot += amp
        amp *= 0.5
        cy, cx = max(1, cy / 2), max(1, cx / 2)
    return out / tot


def height_normals(h, strength, wrap=False):
    """A height image (rows from v=0 upward) to tangent-space normals (n, 3)."""
    if wrap:
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    else:
        dy, dx = np.gradient(h)
    return unit(np.stack([-dx * strength, -dy * strength, np.ones_like(h)], -1))


def blend_normals(a, b):
    """Reoriented sum of two tangent-space normal images."""
    return unit(np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], -1))


def sample(img, uv):
    """Bilinear sample of img (h, w, c), rows from v=0, at uv (N, 2)."""
    h, w = img.shape[:2]
    x = np.clip(uv[..., 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[..., 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
            + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


def pixels(image):
    """An image as (h, w, 4) floats as stored (sRGB values stay encoded), v up."""
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def make_image(name, px, srgb_encoded=True):
    """A Blender image from (h, w, 3|4) floats in [0, 1], rows from v=0."""
    h, w = px.shape[:2]
    if px.shape[2] == 3:
        px = np.concatenate([px, np.ones((h, w, 1))], 2)
    im = bpy.data.images.new(name, w, h, alpha=True)
    im.colorspace_settings.name = 'sRGB' if srgb_encoded else 'Non-Color'
    im.pixels.foreach_set(np.clip(px, 0, 1).astype(np.float32).ravel())
    im.update()
    im.pack()
    return im


# -- surfaces ------------------------------------------------------------------

class Surface:
    """Ray and nearest-point queries against a triangle mesh."""

    def __init__(self, V, F):
        self.V, self.F = np.asarray(V, float), [tuple(int(i) for i in f) for f in F]
        self.tree = BVHTree.FromPolygons([tuple(v) for v in self.V.tolist()], self.F)

    def ray(self, o, d, dist=10.0):
        """First hit from o along d: (point, normal, distance), or None."""
        p, n, i, t = self.tree.ray_cast(Vector(o), Vector(d), dist)
        return None if p is None else (np.array(p), np.array(n), t)

    def nearest(self, P, reach=1.0):
        """Nearest surface point, outward normal and signed distance of each point."""
        P = np.asarray(P, float).reshape(-1, 3)
        Q, N, D = np.empty_like(P), np.empty_like(P), np.full(len(P), reach)
        I = np.zeros(len(P), int)
        for k, p in enumerate(P):
            q, n, i, t = self.tree.find_nearest(p, reach)
            if q is None:
                Q[k], N[k] = p, (0, 0, 1)
                continue
            Q[k], N[k], I[k] = q, n, i
            D[k] = t if np.dot(p - np.array(q), np.array(n)) >= 0 else -t
        return Q, N, D, I

    def push_out(self, P, gap):
        """Move points that are inside, or nearer than gap, out to gap."""
        P = np.array(P, float)
        flat = P.reshape(-1, 3)
        Q, N, D, _ = self.nearest(flat, 0.15)
        g = np.broadcast_to(gap, P.shape[:-1]).ravel()
        bad = D < g
        flat[bad] = Q[bad] + N[bad] * g[bad, None]
        return flat.reshape(P.shape)

    def around(self, c, axis, n=48, start=0.0, reach=0.6, zero=None):
        """Surface points round an axis through c, cast outward from it."""
        axis = unit(axis)
        x = unit(np.cross(axis, (0, 1, 0) if zero is None else zero))
        y = np.cross(axis, x)
        out = []
        for a in np.arange(n) / n * 2 * np.pi:
            d = x * np.cos(a) + y * np.sin(a)
            h = self.ray(np.asarray(c) + d * start, d, reach)
            out.append(h[0] if h else np.asarray(c) + d * 0.05)
        return np.array(out)


# -- the MakeHuman body ----------------------------------------------------------

class Body:
    """The mesh of an imported rig: vertices with the role's expression set,
    faces by material with their UVs, weights, face shapes and textures."""

    def __init__(self, arm, expression=None):
        ob = next(o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups and o.parent == arm)
        me = ob.data
        mw = np.array(ob.matrix_world)
        n = len(me.vertices)

        def coords(block):
            a = np.empty(n * 3)
            block.foreach_get('co', a)
            return a.reshape(-1, 3)

        base = coords(me.vertices)
        self.shapes = {}
        if me.shape_keys:
            kb = me.shape_keys.key_blocks
            base = coords(kb[0].data)
            for k in list(kb)[1:]:
                self.shapes[k.name] = (coords(k.data) - base) @ mw[:3, :3].T
        V = base @ mw[:3, :3].T + mw[:3, 3]
        for name, w in (expression or {}).items():
            if name in self.shapes:
                V = V + w * self.shapes[name]

        uv = np.empty(len(me.loops) * 2)
        me.uv_layers[0].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        loops = np.empty(len(me.loops), int)
        me.loops.foreach_get('vertex_index', loops)
        mats = [m.name if m else '' for m in me.materials]
        start = np.empty(len(me.polygons), int)
        me.polygons.foreach_get('loop_start', start)
        mi = np.empty(len(me.polygons), int)
        me.polygons.foreach_get('material_index', mi)
        tri = loops[start[:, None] + np.arange(3)]
        tuv = uv[start[:, None] + np.arange(3)]

        bones = arm.data.bones

        def target(name):
            b = bones.get(name)
            while b is not None and any(t in b.name for t in NON_DEFORM):
                b = b.parent
            return b.name if b else None
        self.bones = [b.name for b in bones if not any(t in b.name for t in NON_DEFORM)]
        bi = {b: i for i, b in enumerate(self.bones)}
        W = np.zeros((n, len(self.bones)), np.float32)
        tgt = [bi.get(target(g.name)) for g in ob.vertex_groups]
        for v in me.vertices:
            for g in v.groups:
                if tgt[g.group] is not None:
                    W[v.index, tgt[g.group]] += g.weight
        W /= np.maximum(W.sum(1, keepdims=True), 1e-6)

        # glTF splits vertices at seams: weld them so the skin is one surface.
        key = np.round(V / 1e-5).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        canon = first[inv.ravel()]
        self.V, self.W = V, W
        self.tris = {m: canon[tri[mi == i]] for i, m in enumerate(mats) if (mi == i).any()}
        self.uvs = {m: tuv[mi == i] for i, m in enumerate(mats) if (mi == i).any()}
        self.textures = {}
        for m in me.materials:
            ims = [nd.image for nd in m.node_tree.nodes if nd.type == 'TEX_IMAGE' and nd.image and nd.image.size[0]]
            if ims:
                self.textures[m.name] = pixels(ims[0]).copy()
        self.heads = {b.name: np.array(arm.matrix_world @ b.head_local) for b in bones}
        self.refresh()

    def refresh(self):
        """Recompute what follows from the vertex positions."""
        F = self.tris['Skin']
        self.N = vertex_normals(self.V, np.concatenate([self.tris[k] for k in ('Skin', 'Mouth') if k in self.tris]))
        self.surface = Surface(self.V, F)
        self.eyes = self._eyes()
        self.O = (self.eyes[1][0] + self.eyes[-1][0]) / 2          # between the eyes
        self.s = np.linalg.norm(self.eyes[1][0] - self.eyes[-1][0]) / 0.0635  # head scale
        O, s = self.O, self.s
        skin = set(np.unique(self.tris['Skin']).tolist())
        mouth = np.array(sorted(skin & set(np.unique(self.tris['Mouth']).tolist())))
        L = self.V[mouth]
        mid = L[np.abs(L[:, 0] - O[0]) < 0.012 * s]
        self.lips = np.array([O[0], mid[:, 1].min(), mid[:, 2].mean()])
        P = self.V[np.unique(F)]
        c = P[(np.abs(P[:, 0] - O[0]) < 0.01 * s) & (P[:, 1] < self.lips[1] + 0.025 * s) & (P[:, 2] < self.lips[2])]
        self.chin = c[np.argmin(c[:, 2])]
        self.crown = P[np.argmax(P[:, 2])]
        band = P[(np.abs(P[:, 2] - O[2] + 0.015 * s) < 0.04 * s)]
        self.ear = {d: band[band[:, 0] * d >= np.quantile(band[:, 0] * d, 0.985)].mean(0) for d in (1, -1)}

    def _eyes(self):
        P = self.V[np.unique(self.tris['Eyes'])]
        out = {}
        for d in (1, -1):
            Q = P[P[:, 0] * d > 0]
            A = np.c_[2 * Q, np.ones(len(Q))]
            sol, *_ = np.linalg.lstsq(A, (Q ** 2).sum(1), rcond=None)
            c = sol[:3]
            out[d] = (c, float(np.sqrt(sol[3] + c @ c)))
        return out

    def tone(self, k, bulk=0.0):
        """Deepen the modelling of muscle from the neck to the ankles: what the
        surface has over a smoothed copy of itself, exaggerated."""
        from scipy import sparse
        F = self.tris['Skin']
        n = len(self.V)
        E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
        A = sparse.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)).tocsr()
        A = ((A + A.T) > 0).astype(float)
        deg = np.asarray(A.sum(1)).ravel()
        S = self.V.copy()
        L = sparse.diags(1 / np.maximum(deg, 1)) @ A
        # Taubin's filter: smooths without shrinking the limbs.
        for i in range(60):
            m = 0.55 if i % 2 == 0 else -0.57
            S = np.where(deg[:, None] > 0, S + (L @ S - S) * m, S)
        z = self.V[:, 2]
        J = self.heads
        hands = self.W[:, [i for i, b in enumerate(self.bones) if 'Hand' in b]].sum(1)
        w = smooth(J['Neck'][2] + 0.03, J['Neck'][2] - 0.05, z) * smooth(J['LeftFoot'][2] + 0.02, J['LeftFoot'][2] + 0.10, z) * (1 - smooth(0.0, 0.3, hands))
        D = (self.V - S) * k
        D *= np.minimum(1, 0.007 / np.maximum(np.linalg.norm(D, axis=1), 1e-9))[:, None]
        self.V = self.V + D * w[:, None] + self.N * (bulk * w)[:, None]

    def h(self, x, y, z):
        """A point given in head units from between the eyes."""
        return self.O + np.array([x, y, z]) * self.s

    def rel(self, P):
        return (np.asarray(P) - self.O) / self.s

    def weights_at(self, P, k=1.0):
        """Skinning weights of the nearest skin to each point."""
        F = self.tris['Skin']
        P = np.asarray(P, float).reshape(-1, 3)
        Q, _, _, I = self.surface.nearest(P, 2.0)
        T = F[I]
        a, b, c = self.V[T[:, 0]], self.V[T[:, 1]], self.V[T[:, 2]]
        v0, v1, v2 = b - a, c - a, Q - a
        d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
        d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
        den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
        v = np.clip((d11 * d20 - d01 * d21) / den, 0, 1)
        w = np.clip((d00 * d21 - d01 * d20) / den, 0, 1)
        u = np.clip(1 - v - w, 0, 1)
        return self.W[T[:, 0]] * u[:, None] + self.W[T[:, 1]] * v[:, None] + self.W[T[:, 2]] * w[:, None]


def vertex_normals(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    return unit(N)


# -- texture atlas ------------------------------------------------------------------

class Atlas:
    """Colour, normal, roughness and metalness sheets that parts share. Parts
    take rectangles from top-left shelves; each paints its own."""

    def __init__(self, size, pad=4):
        self.n, self.pad = size, pad
        self.color = np.full((size, size, 3), 0.2)
        self.normal = np.zeros((size, size, 3))
        self.normal[..., 2] = 1
        self.rough = np.full((size, size), 0.8)
        self.metal = np.zeros((size, size))
        self.x = self.y = self.row = 0

    def take(self, w, h):
        """A free rectangle (x, y, w, h) in pixels."""
        w, h = int(w), int(h)
        if self.x + w > self.n:
            self.x, self.y, self.row = 0, self.y + self.row, 0
        if self.y + h > self.n:
            raise ValueError(f'atlas full: {w}x{h} at row {self.y}')
        r = (self.x, self.y, w, h)
        self.x += w
        self.row = max(self.row, h)
        return r

    def fits(self, sizes):
        keep = self.x, self.y, self.row
        try:
            for w, h in sizes:
                self.take(w, h)
            return True
        except ValueError:
            return False
        finally:
            self.x, self.y, self.row = keep

    def inner(self, r):
        p = self.pad
        return r[0] + p, r[1] + p, r[2] - 2 * p, r[3] - 2 * p

    def uv(self, r, u, v):
        """Atlas UVs of (u, v) in [0, 1] inside a rectangle."""
        x, y, w, h = self.inner(r)
        return np.stack([(x + np.asarray(u) * w) / self.n, (y + np.asarray(v) * h) / self.n], -1)

    def paint(self, r, color=None, normal=None, rough=None, metal=None):
        """Images sized to the rectangle's inside; the padding repeats their edge."""
        x, y, w, h = r
        p = self.pad
        for sheet, im in ((self.color, color), (self.normal, normal), (self.rough, rough), (self.metal, metal)):
            if im is None:
                continue
            im = np.asarray(im, float)
            if im.ndim == 0 or (im.ndim == 1 and sheet.ndim == 3):
                sheet[y:y + h, x:x + w] = im
            else:
                sheet[y:y + h, x:x + w] = np.pad(im, ((p, p), (p, p)) + ((0, 0),) * (im.ndim - 2), mode='edge')

    def images(self, name):
        n = np.dstack([self.normal * 0.5 + 0.5])
        orm = np.dstack([np.ones_like(self.rough), self.rough, self.metal])
        return (make_image(name + '_color', to_srgb(self.color)), make_image(name + '_normal', n, False),
                make_image(name + '_orm', orm, False))
