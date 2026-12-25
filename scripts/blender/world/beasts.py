"""The sea crossing's three wonders: Surasa's head, Simhika in her whirlpool,
and the golden mountain Mainaka. Sculpted as solids, melted together with
Blender's voxel remesher, detailed, and thinned for the game.

    python beasts.py out.glb [names]

Every colour is painted on the vertices; alpha (second uv) says how metallic.
"""

import sys

import bpy
import numpy as np
from scipy import ndimage

from model import unit, lerp, smooth, srgb
from core import vertex_normals, Surface
from parts import plain_material, export

PI = np.pi


# -- sculpting --------------------------------------------------------------------------------

def ico(sub):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1)
    ob = bpy.context.object
    V = np.array([v.co[:] for v in ob.data.vertices])
    F = np.array([p.vertices[:] for p in ob.data.polygons])
    bpy.data.objects.remove(ob, do_unlink=True)
    return V, F


class Clay:
    """Closed lumps to be melted into one skin."""

    def __init__(self):
        self.V, self.F, self.n = [], [], 0

    def add(self, V, F):
        self.V.append(np.asarray(V, float)); self.F.append(np.asarray(F, int) + self.n); self.n += len(V)

    def ball(self, c, r, rot=None):
        V, F = ico(4)
        V = V * r
        if rot is not None:
            V = V @ np.asarray(rot).T
        self.add(V + np.asarray(c, float), F)

    def tube(self, P, r, seg=20):
        """A closed tube with round-ish ends."""
        P = np.asarray(P, float)
        r = np.broadcast_to(r, len(P)).astype(float)
        T = unit(np.gradient(P, axis=0))
        ref = np.array([0, 0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0, 0])
        S = [unit(np.cross(T[0], ref))]
        for i in range(1, len(P)):
            S.append(unit(S[-1] - T[i] * (S[-1] @ T[i])))
        S = np.array(S)
        U = np.cross(T, S)
        a = np.arange(seg) / seg * 2 * PI
        G = (P[:, None] + (S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]) * r[:, None, None]).reshape(-1, 3)
        F = []
        for i in range(len(P) - 1):
            for j in range(seg):
                k = (j + 1) % seg
                F += [[i * seg + j, i * seg + k, (i + 1) * seg + k], [i * seg + j, (i + 1) * seg + k, (i + 1) * seg + j]]
        V = np.concatenate([G, [P[0], P[-1]]])
        e = len(V) - 2
        o = (len(P) - 1) * seg
        F += [[e, (j + 1) % seg, j] for j in range(seg)] + [[e + 1, o + j, o + (j + 1) % seg] for j in range(seg)]
        self.add(V, F)

    def melt(self, voxel, smoothing=6):
        ob = to_blender(np.concatenate(self.V), np.concatenate(self.F))
        m = ob.modifiers.new('r', 'REMESH')
        m.mode = 'VOXEL'
        m.voxel_size = voxel
        s = ob.modifiers.new('s', 'SMOOTH')
        s.factor = 0.5
        s.iterations = smoothing
        return from_blender(ob)


def to_blender(V, F):
    me = bpy.data.meshes.new('t')
    me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist())
    ob = bpy.data.objects.new('t', me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def from_blender(ob):
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.calc_loop_triangles()
    V = np.array([v.co[:] for v in me.vertices])
    F = np.array([q.vertices[:] for q in me.loop_triangles])
    bpy.data.objects.remove(ob, do_unlink=True)
    return V, F


def thin(V, F, faces):
    ob = to_blender(V, F)
    ob.modifiers.new('d', 'DECIMATE').ratio = min(1, faces / len(F))
    return from_blender(ob)


def noise3(P, f, seed=0, octaves=3):
    """Cheap smooth noise in [-1, 1] at points: a sum of turned waves."""
    r = np.random.default_rng(seed)
    out, amp = 0.0, 1.0
    for _ in range(octaves):
        s = 0
        for _ in range(5):
            d = unit(r.normal(size=3)) * f * r.uniform(0.7, 1.4)
            s = s + np.sin(P @ d + r.uniform(0, 6.28) + 0.8 * np.sin(P @ unit(r.normal(size=3)) * f * 0.7))
        out = out + amp * s / 5
        amp *= 0.5
        f *= 2.1
    return out


def scales(P, size):
    """Overlapping plates: 0 in the seams, 1 at their hearts. Nearest of a
    jittered lattice, second nearest minus nearest."""
    from scipy.spatial import cKDTree
    r = np.random.default_rng(2)
    lo, hi = P.min(0) - size, P.max(0) + size
    g = np.stack(np.meshgrid(*[np.arange(a, b, size) for a, b in zip(lo, hi)], indexing='ij'), -1).reshape(-1, 3)
    g += r.uniform(-0.3, 0.3, g.shape) * size
    d, _ = cKDTree(g).query(P, k=2)
    return np.clip((d[:, 1] - d[:, 0]) / size * 1.6, 0, 1)


def occlusion(V, N, F, reach, n=36):
    srf = Surface(V, F)
    D = unit(np.random.default_rng(1).normal(size=(n, 3)))
    a = np.ones(len(V))
    for i, (p, q) in enumerate(zip(V, N)):
        hit = tot = 0.0
        for v in D:
            c = v @ q
            if c < 0:
                v, c = -v, -c
            tot += c
            h = srf.tree.ray_cast(p + q * reach * 0.02, v, reach)
            if h[0] is not None:
                hit += c * (1 - h[3] / reach)
        a[i] = 1 - 0.9 * hit / tot
    return a


class Beast:
    def __init__(self):
        self.V, self.F, self.N, self.C, self.M, self.n = [], [], [], [], [], 0

    def add(self, V, F, C, metal=0.0, N=None):
        N = vertex_normals(V, F) if N is None else N
        self.V.append(V); self.F.append(np.asarray(F) + self.n); self.N.append(N)
        self.C.append(np.broadcast_to(np.asarray(C, float), (len(V), 3))); self.M.append(np.broadcast_to(metal, len(V)).astype(float))
        self.n += len(V)

    def fang(self, root, tip, r, bow=(0, 0, 0), col=('#d8c49a', '#fffaf0'), seg=8):
        """A curved tooth or claw from root to tip."""
        t = np.linspace(0, 1, 7)[:, None]
        P = np.asarray(root, float) * (1 - t) + np.asarray(tip, float) * t + np.asarray(bow, float) * np.sin(t * PI)
        c = Clay()
        c.tube(P, r * (1 - t[:, 0] ** 1.5 * 0.97), seg)
        V, F = c.V[0], c.F[0]
        k = np.r_[np.repeat(t[:, 0], seg), 0, 1]
        self.add(V, F, lerp(srgb(col[0]), srgb(col[1]), smooth(0, 0.6, k)[:, None]))

    def mesh(self, name, mat, ao=0.0):
        V, F, N, C, M = (np.concatenate(a) for a in (self.V, self.F, self.N, self.C, self.M))
        if ao:
            C = C * lerp(0.22, 1.0, occlusion(V, N, F, ao)[:, None] ** 1.2)
        me = bpy.data.meshes.new(name)
        me.from_pydata(V.tolist(), [], F.tolist())
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.zeros(F.size * 2, np.float32))
        me.uv_layers.new(name='Metal').data.foreach_set('uv', np.c_[M, 0 * M + 1][F.ravel()].astype(np.float32).ravel())
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[np.clip(C, 0, 1), np.ones(len(C))].astype(np.float32).ravel())
        me.color_attributes.active_color = at
        me.materials.append(mat)
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.normals_split_custom_set_from_vertices(unit(N).tolist())
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        print(f'  {name} {len(F)} triangles', flush=True)


def shade_normals(V, F, h, depth):
    """Normals of a surface as if raised by h: fine relief without triangles."""
    N = vertex_normals(V, F)
    return vertex_normals(V + N * (h * depth)[:, None], F)


# -- Surasa -------------------------------------------------------------------------------------

def surasa(mat):
    """The mother of serpents, rising with her jaws thrown open. Her mouth is
    the unit circle at the origin, facing -Y (the game's +Z); one unit is the
    radius the player flies through."""
    c = Clay()
    a = np.linspace(0, 2 * PI, 40, endpoint=False)
    # The mouth's rim, thick above and below, drawn out wide at the corners.
    ring = lambda r, y, w=1.0: np.stack([np.sin(a) * r * w, 0 * a + y, np.cos(a) * r], 1)  # noqa: E731
    X, F0 = ico(3)
    for k, (r, y, w, s) in enumerate(((1.10, 0.0, 1.03, 0.20), (1.20, 0.22, 1.05, 0.30), (1.24, 0.52, 1.05, 0.40), (1.16, 0.90, 1.05, 0.48), (1.0, 1.35, 1.05, 0.52), (0.85, 1.85, 1.05, 0.50))):
        for i, p in enumerate(ring(r, y, w)):
            up = max(0, np.cos(a[i])); dn = max(0, -np.cos(a[i]))
            c.add(X * s * np.array([1, 1, 1 + 0.2 * up]) + p + [0, -0.28 * up ** 4 - 0.10 * dn ** 4, 0.10 * up ** 2], F0)
    # Upper jaw: a broad snout with flared nostrils.
    c.ball((0, -0.10, 1.42), (0.62, 0.62, 0.30))
    c.ball((0, 0.55, 1.62), (0.62, 0.80, 0.36))
    for s in (-1, 1):
        c.ball((s * 0.27, -0.42, 1.50), (0.21, 0.24, 0.17))
        c.ball((s * 0.27, -0.60, 1.55), (0.13, 0.10, 0.12))
        # Brows and cheek bones.
        c.tube([(s * 0.16, 0.30, 1.86), (s * 0.45, 0.16, 2.02), (s * 0.80, 0.32, 1.96), (s * 1.06, 0.72, 1.74)], [0.12, 0.17, 0.17, 0.10])
        c.ball((s * 1.02, 0.52, 1.18), (0.36, 0.60, 0.34))
        c.ball((s * 1.32, 0.70, 0.35), (0.26, 0.62, 0.62))
        c.ball((s * 0.60, 0.62, 1.70), (0.30, 0.26, 0.24))
        # Jaw muscles down to the chin.
        c.tube([(s * 1.30, 0.8, 0.1), (s * 1.22, 0.5, -0.6), (s * 0.80, 0.15, -1.18), (s * 0.30, -0.12, -1.38)], [0.36, 0.34, 0.28, 0.22])
        # Fins behind the cheeks.
        for j in range(5):
            b = lerp(0.9, -0.75, j / 4)
            r0 = np.array([s * (1.32 + 0.06 * np.cos(b)), 1.15, 0.35 + b * 0.75])
            c.tube([r0, r0 + [s * 0.42, 0.34, 0.42 * b], r0 + [s * 0.88, 0.82, 0.95 * b]], [0.12, 0.085, 0.02], 10)
    c.ball((0, -0.16, -1.36), (0.46, 0.36, 0.25))
    c.ball((0, 0.95, 1.55), (0.95, 0.85, 0.62))
    c.ball((0, 2.0, 0.15), (1.42, 1.1, 1.45))
    # The neck, sinking to the sea behind.
    c.tube([(0, 1.6, 0.0), (0, 2.7, -0.15), (0, 3.6, -0.9), (0, 4.2, -2.2), (0, 4.4, -3.8)], [1.3, 1.28, 1.20, 1.2, 1.3], 32)
    V, F = c.melt(0.045, 10)
    # Bore out the throat: push everything inside the funnel back to its wall.
    x, y, z = V.T
    r = np.hypot(x / 1.03, z)
    wall = np.interp(y, [-0.7, -0.05, 0.3, 0.9, 1.6, 2.3, 2.5], [1.06, 0.98, 0.94, 0.84, 0.60, 0.25, 0.0])
    inside = (y < 2.45) & (y > -0.75) & (r < wall)
    bore = Clay()
    prof_y = np.linspace(-0.9, 2.42, 40)
    bore.tube(np.stack([0 * prof_y, prof_y, 0 * prof_y], 1), np.maximum(np.interp(prof_y, [-0.9, -0.05, 0.3, 0.9, 1.6, 2.3, 2.5], [1.10, 0.98, 0.94, 0.84, 0.60, 0.25, 0.02]), 0.03), 64)
    del inside
    ob, cut = to_blender(V, F), to_blender(bore.V[0], bore.F[0])
    b = ob.modifiers.new('b', 'BOOLEAN')
    b.operation, b.object, b.solver = 'DIFFERENCE', cut, 'EXACT'
    bpy.context.view_layer.update()
    m = ob.modifiers.new('r', 'REMESH')
    m.mode, m.voxel_size = 'VOXEL', 0.04
    s = ob.modifiers.new('s', 'SMOOTH')
    s.factor, s.iterations = 0.5, 4
    V, F = from_blender(ob)
    bpy.data.objects.remove(cut, do_unlink=True)
    V = V[:]
    # Wrinkles, folds in the throat, and scales.
    N = vertex_normals(V, F)
    x, y, z = V.T
    r = np.hypot(x / 1.03, z)
    gullet = smooth(0.02, 0.12, y) * smooth(1.10, 1.0, r / np.interp(y, [-0.05, 0.3, 0.9, 1.6, 2.4], [1.0, 0.96, 0.86, 0.62, 0.25])) * (y < 2.5)
    fold = np.sin(np.arctan2(z, x) * 14 + 2 * np.sin(y * 3)) * 0.018 + np.sin(y * 26) * 0.012
    V = V + N * (gullet * fold + (1 - gullet) * 0.022 * noise3(V, 5, 1))[:, None]
    V, F = thin(V, F, 26000)
    x, y, z = V.T
    N0 = vertex_normals(V, F)
    r = np.hypot(x / 1.03, z)
    gullet = smooth(0.0, 0.10, y) * smooth(1.12, 1.0, r / np.interp(y, [-0.05, 0.3, 0.9, 1.6, 2.4], [1.0, 0.96, 0.86, 0.62, 0.25])) * (y < 2.6)
    sc = scales(V * [1, 0.8, 1], 0.13)
    lip = np.exp(-((r - 1.02) / 0.085) ** 2) * np.exp(-((y + 0.05) / 0.16) ** 2)
    N = shade_normals(V, F, sc * (1 - gullet) * (1 - lip), 0.05)
    belly = smooth(-0.2, -1.2, z) * (1 - gullet)
    skin = lerp(srgb('#0f3f3a'), srgb('#2f8a6c'), sc[:, None]) * lerp(0.7, 1.25, smooth(-1, 2, z))[:, None]
    skin = lerp(skin, srgb('#c9b06a') * lerp(0.6, 1.0, sc)[:, None], (belly * 0.8)[:, None])
    stripe = smooth(0.35, 0.75, noise3(V * [1, 1, 1], 3.4, 5, 2)) * (1 - belly)
    skin = lerp(skin, srgb('#0a2430') * lerp(0.7, 1.3, sc)[:, None], (stripe * 0.7)[:, None])
    fin = smooth(1.45, 1.95, np.abs(x)) * (y > 0.9)
    skin = lerp(skin, srgb('#c0401e'), (fin * 0.85)[:, None])
    flesh = lerp(srgb('#e0525a'), srgb('#4a0a16'), smooth(0.1, 1.9, y)[:, None]) * (1 + 0.12 * noise3(V, 16, 9, 2))[:, None]
    C = lerp(lerp(skin, srgb('#7a1c2a'), (lip * 0.9)[:, None]), flesh, gullet[:, None])
    B = Beast()
    B.add(V, F, np.clip(C, 0.01, 1), 0.25 * (1 - gullet) * sc, N)
    del N0
    # Fierce teeth in rows: great fangs at the corners of the jaws.
    n = 34
    for i in range(n):
        t = i / n * 2 * PI + 0.02
        big = 1.0 + 1.1 * np.exp(-((abs(np.sin(t)) - 0.42) / 0.12) ** 2) * (1 if np.cos(t) > 0 else 0.75)
        d = np.array([np.sin(t) * 1.03, 0, np.cos(t)])
        L = 0.20 * big
        B.fang(d * 0.99 + [0, 0.03, 0], d * (0.99 - L) + [0, -0.10 * big, 0], 0.045 * big ** 0.6, d * 0.02 + [0, -0.05 * big, 0])
    for i in range(26):
        t = i / 26 * 2 * PI + 0.1
        d = np.array([np.sin(t) * 1.02, 0, np.cos(t)])
        B.fang(d * 0.93 + [0, 0.36, 0], d * 0.80 + [0, 0.24, 0], 0.034, (0, -0.02, 0))
    # Tongue, forked, lying in the lower jaw.
    c = Clay()
    c.tube([(0, 1.9, -0.36), (0, 1.3, -0.52), (0, 0.7, -0.66), (0, 0.25, -0.74)], [0.16, 0.24, 0.24, 0.18])
    for s in (-1, 1):
        c.tube([(s * 0.05, 0.35, -0.73), (s * 0.13, 0.05, -0.78), (s * 0.24, -0.25, -0.86), (s * 0.30, -0.5, -0.80)], [0.14, 0.10, 0.06, 0.015])
    V, F = thin(*c.melt(0.03, 6), 1400)
    B.add(V, F, srgb('#c0283c') * (1 + 0.15 * noise3(V, 14, 4, 2))[:, None])
    # Horns swept back, and a crest of spines.
    for s in (-1, 1):
        B.fang((s * 0.62, 0.72, 2.0), (s * 1.30, 2.2, 3.15), 0.20, (s * 0.35, -0.10, 0.30), ('#3a2a20', '#e8d6a8'), 14)
        B.fang((s * 0.95, 0.95, 1.65), (s * 1.75, 2.2, 1.95), 0.12, (s * 0.2, -0.1, 0.12), ('#3a2a20', '#e8d6a8'), 10)
    for i in range(9):
        t = i / 8
        p = np.array([0, lerp(0.55, 3.2, t), np.interp(t, [0, 0.35, 0.7, 1], [2.0, 2.12, 1.62, 0.95])])
        B.fang(p - [0, 0, 0.1], p + [0, 0.30, 0.52 * np.sin(PI * (t * 0.8 + 0.15))], 0.085, (0, -0.05, 0.05), ('#8a2a18', '#e8803a'), 8)
    # A golden brow-band with a jewel: she is a divine being in disguise.
    V, F = ico(2)
    B.add(V * [0.13, 0.08, 0.17] + [0, 0.10, 1.98], F, srgb('#ff2040'), 0.0)
    B.mesh('surasa', mat, 0.5)
    # Her eyes burn on their own.
    E = Beast()
    for s in (-1, 1):
        V, F = ico(3)
        P = V * [0.185, 0.15, 0.15] + [s * 0.60, 0.41, 1.74]
        q = np.abs(V[:, 0] - s * -0.12) / 0.22
        k = smooth(0.8, 1.2, q + 0.25 * np.abs(V[:, 2])) * 1.0
        E.add(P, F, lerp(srgb('#140400'), srgb('#ffc020'), k[:, None]))
    E.mesh('surasa_eyes', mat)


def snake(B, P, wide, deep, flat, col, seg=26, tip=True):
    """A serpent's body along P: wide and deep are its half breadths, flat(t) the
    way its breadth lies. col(t, a) paints it; a is 0 on the back, 1 on the belly."""
    P = np.asarray(P, float)
    n = len(P)
    t = np.linspace(0, 1, n)
    T = unit(np.gradient(P, axis=0))
    S = unit(np.cross(T, np.broadcast_to(flat, (n, 3))))
    U = np.cross(S, T)
    a = np.arange(seg) / seg * 2 * PI
    ca, sa = np.cos(a), np.sin(a)
    G = P[:, None] + S[:, None] * (ca * wide[:, None])[..., None] + U[:, None] * (sa * deep[:, None])[..., None]
    I, J = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij')
    q = [I * seg + J, I * seg + (J + 1) % seg, (I + 1) * seg + (J + 1) % seg, (I + 1) * seg + J]
    F = np.concatenate([np.stack([q[0], q[1], q[2]], -1).reshape(-1, 3), np.stack([q[0], q[2], q[3]], -1).reshape(-1, 3)])
    V = G.reshape(-1, 3)
    if np.sum(vertex_normals(V, F) * (V - np.repeat(P, seg, 0))) < 0:
        F = F[:, ::-1]
    tt, aa = np.repeat(t, seg), np.tile((sa + 1) / 2, n)
    L = np.repeat(np.cumsum(np.r_[0, np.linalg.norm(np.diff(P, axis=0), axis=1)]), seg)
    C, h = col(tt, aa, np.tile(a, n), L)
    B.add(V, F, C, 0.0, shade_normals(V, F, h, 0.004))
    return S, U, T


def nagas(mat):
    """Surasā's own serpents, in metres about a woman who stands at the origin:
    seven hoods behind her head, and the coils she rises from at the waist."""
    B, E = Beast(), Beast()
    dark, green, gold, pale, rust = (srgb(c) for c in ('#0a201c', '#1f6a56', '#d8a83c', '#e8dcae', '#7a2c1c'))

    def skin(t, a, ang, L, hood=True):
        scale = np.cos(L * 230 + 3 * np.sin(ang * 9)) * 0.5 + 0.5 * np.cos(ang * 18)
        back = lerp(dark, green, (0.45 + 0.35 * scale)[:, None])
        band = smooth(0.55, 0.9, np.cos(L * 34) * 0.5 + 0.5)
        back = lerp(back, gold * 0.8, (0.55 * band * smooth(-0.1, 0.8, scale))[:, None])
        belly = lerp(pale, rust, (0.6 * smooth(0.35, 0.95, np.cos(L * 95) * 0.5 + 0.5))[:, None])
        k = smooth(0.60, 0.82, a)[:, None]
        return lerp(back, belly, k), scale * (1 - k[:, 0]) + np.cos(L * 95) * 0.6 * k[:, 0]

    from scipy.interpolate import CubicSpline
    for i in range(-3, 4):
        th, j = i * 0.36, abs(i)
        up = np.array([np.sin(th), 0, np.cos(th)])
        c = np.array([0, 0.20 + 0.035 * (j % 2), 1.42])
        R = 0.98 - 0.075 * j
        K = np.array([[0.05 * i, 0.12, 0.55], [0.09 * i, 0.27, 1.05], c + up * R * 0.45 + [0, 0.10, 0], c + up * R * 0.86 + [0, 0.05, 0], c + up * R - np.array([0, 0.10, 0]), c + up * (R - 0.035) - np.array([0, 0.30, 0])])
        P = CubicSpline([0, 0.24, 0.52, 0.78, 0.90, 1.0], K)(np.linspace(0, 1, 74))
        t = np.linspace(0, 1, 74)
        w = np.interp(t, [0, .35, .5, .62, .74, .82, .87, .91, .95, .985, 1], [.062, .058, .085, .165, .185, .120, .060, .058, .054, .034, .004])
        w = ndimage.gaussian_filter1d(w, 1.2)
        d = ndimage.gaussian_filter1d(np.interp(t, [0, .35, .5, .62, .80, .88, .92, .96, 1], [.060, .054, .046, .036, .036, .040, .044, .032, .004]), 1.2)
        # The hood faces out to where she looks.
        S, U, T = snake(B, P, w, d, (0, -1, 0), skin)
        # The mark on the hood's back and face, the eyes, the tongue, the fangs.
        e = 67
        for s in (-1, 1):
            V, F = ico(2)
            q = P[e] + S[e] * s * w[e] * 0.78 - U[e] * d[e] * 0.42 * np.sign(U[e] @ T[e] + 1e-9 if False else (U[e] @ np.array([0, 0, 1.0])) * -1)
            E.add(V * 0.0125 + q, F, lerp(srgb('#120400'), srgb('#ffc020'), smooth(0.20, 0.45, np.abs(V[:, [0]]))))
        tip = P[-1]
        for s in (-1, 1):
            B.fang(tip - T[-1] * 0.01, tip + T[-1] * 0.11 + S[-1] * s * 0.030 + [0, 0, -0.02], 0.004, (0, 0, 0.012), ('#8a1420', '#d82a3a'), 5)
    # The coils: two turns and a half, breaking the water.
    t = np.linspace(0, 1, 260)
    a = t * 2 * PI * 2.6 + 0.6
    r = lerp(0.42, 0.98, t ** 1.2)
    P = np.stack([np.sin(a) * r, np.cos(a) * r * 0.92, 0.86 - 0.05 * t + 0.075 * np.sin(a * 1.5 + 1.0) - 0.42 * smooth(0.90, 1.0, t) - 0.35 * smooth(0.10, 0.0, t)], 1)
    w = np.interp(t, [0, .08, .7, .95, 1], [.09, .125, .120, .07, .02])
    snake(B, P, w, w * 0.92, (0, 0, -1), lambda *q: skin(*q), 22)
    B.mesh('nagas', mat, 0.25)
    E.mesh('nagas_eyes', mat)


# -- Simhika -----------------------------------------------------------------------------------

def simhika(mat):
    """The shadow-catcher: a demoness's maw at the heart of a whirlpool. In
    metres: the pool is 70 across its radius and she waits 34 below."""
    W = Beast()
    n, m = 160, 34
    t = np.linspace(0, 1, m)
    a = np.linspace(0, 2 * PI, n + 1)
    A, Tt = np.meshgrid(a, t)
    R = lerp(11.0, 78.0, Tt ** 1.5)
    Z = -34 * (1 - Tt ** 0.55) + 0.3
    tw = A * 5 + np.log(np.maximum(R, 1)) * 9
    crest = np.maximum(0, np.sin(tw)) ** 3
    Z = Z + crest * lerp(2.0, 1.3, Tt) * smooth(1.0, 0.80, Tt) + 0.5 * np.sin(A * 11 + R * 0.4) * smooth(1.0, 0.7, Tt)
    V = np.stack([np.cos(A) * R, np.sin(A) * R, Z], -1).reshape(-1, 3)
    i = (np.arange(m - 1)[:, None] * (n + 1) + np.arange(n)[None]).ravel()
    F = np.concatenate([np.stack([i, i + 1, i + n + 2], 1), np.stack([i, i + n + 2, i + n + 1], 1)])[:, ::-1]
    foam = smooth(0.45, 0.95, crest + 0.25 * noise3(V, 0.35, 3, 3).reshape(crest.shape))
    base = lerp(srgb('#04141c'), srgb('#125a6a'), Tt[..., None] ** 1.2)
    C = lerp(base, srgb('#d8f0f0'), (foam * lerp(0.55, 0.95, Tt))[..., None])
    N = vertex_normals(V, F)
    if N[:, 2].mean() < 0:
        F = F[:, ::-1]
        N = -N
    W.add(V, F, C.reshape(-1, 3), 0.1, N)
    W.mesh('whirl', mat)
    # The head, jaws gaping at the sky.
    c = Clay()
    b = np.linspace(0, 2 * PI, 36, endpoint=False)
    for r, z, s in ((11.5, -34.5, 2.2), (13.0, -37, 3.6), (13.0, -41, 4.6), (11.5, -46, 5.4)):
        for q in b:
            up = max(0, np.sin(q))
            c.ball((np.cos(q) * r, np.sin(q) * r * 0.95, z + 1.6 * up ** 3), (s, s, s))
    c.ball((0, 13.5, -35.2), (7, 4.6, 4.0))                  # muzzle
    for s in (-1, 1):
        c.ball((s * 3.0, 15.8, -33.6), (2.1, 2.2, 1.8))
        c.tube([(s * 2, 19.5, -35), (s * 6.5, 20, -33.2), (s * 11.5, 17, -34.5)], [1.7, 2.3, 1.5])
        c.ball((s * 13.5, 6, -36), (4.6, 6, 3.6))
        # Arms reaching up the walls of the pool, clawed.
        el = np.array([s * 31, -5, -23.5])
        w = np.array([s * 27, -17, -15.5])
        c.tube([(s * 15, -4, -43), (s * 24, -3, -33), el, (el + w) / 2 + [s * 1.5, 0, 1.0], w], [5, 4.6, 3.6, 3.2, 2.3])
        c.ball(w + [-s * 0.5, -1.5, 0.6], (3.2, 3.2, 1.8))
        for j in range(5):
            f = lerp(-1.0, 1.0, j / 4)
            k = w + [f * 3.0 - s * 0.4, -3.2 - 0.5 * (1 - f * f), 0.6]
            e = k + [f * 2.2, -3.6, 1.6]
            c.tube([w + [f * 1.6, -0.8, 0.4], k, e], [1.2, 1.0, 0.75], 12)
    V, F = c.melt(0.62, 8)
    x, y, z = V.T
    rr = np.hypot(x, y / 0.95)
    ob = to_blender(V, F)
    bore = Clay()
    pz = np.linspace(-29, -49, 24)
    bore.tube(np.stack([0 * pz, 0 * pz, pz], 1), np.interp(pz, [-49, -46, -40, -34, -29], [1, 5, 8.6, 10.6, 11.6]), 56)
    cut = to_blender(bore.V[0], bore.F[0])
    q = ob.modifiers.new('b', 'BOOLEAN')
    q.operation, q.object, q.solver = 'DIFFERENCE', cut, 'EXACT'
    bpy.context.view_layer.update()
    k = ob.modifiers.new('r', 'REMESH')
    k.mode, k.voxel_size = 'VOXEL', 0.6
    k = ob.modifiers.new('s', 'SMOOTH')
    k.factor, k.iterations = 0.5, 3
    V, F = from_blender(ob)
    bpy.data.objects.remove(cut, do_unlink=True)
    V = V + vertex_normals(V, F) * (0.5 * noise3(V, 0.35, 6))[:, None]
    V, F = thin(V, F, 15000)
    x, y, z = V.T
    rr = np.hypot(x, y / 0.95)
    maw = smooth(1.10, 0.98, rr / np.interp(z, [-49, -46, -40, -34, -30], [1.5, 5.4, 9, 11, 12])) * (z > -50) * (z < -32.5)
    sc = scales(V, 2.0)
    skin = lerp(srgb('#161a30'), srgb('#4a5a86'), sc[:, None])
    skin = lerp(skin, srgb('#7a3a6a'), (0.5 * smooth(0.2, 0.8, noise3(V, 0.18, 8, 2)))[:, None])
    flesh = lerp(srgb('#5a0a18'), srgb('#e8505a'), smooth(-47, -34, z)[:, None])
    B = Beast()
    B.add(V, F, np.clip(lerp(skin, flesh, maw[:, None]), 0.01, 1), 0.2 * sc * (1 - maw), shade_normals(V, F, sc * (1 - maw), 0.7))
    for row, (r, z0, nn, L, w) in enumerate(((11.0, -34.0, 26, 4.2, 0.85), (9.8, -37.2, 20, 3.0, 0.65), (8.6, -40.4, 16, 2.2, 0.5))):
        for j in range(nn):
            t = j / nn * 2 * PI + row * 0.13
            d = np.array([np.cos(t), np.sin(t) * 0.95, 0])
            g = 1.7 if row == 0 and j % 13 in (4, 9) else 1.0
            B.fang(d * r + [0, 0, z0 - 0.6], d * (r - L * 0.62) + [0, 0, z0 + L * 0.75 * g], w * g ** 0.5, d * 0.5)
    for s in (-1, 1):
        w = np.array([s * 27, -17, -15.5])
        for j in range(5):
            f = lerp(-1.0, 1.0, j / 4)
            k = w + [f * 3.0 - s * 0.4 + f * 2.0, -6.4 - 0.5 * (1 - f * f), 2.0]
            B.fang(k, k + [f * 0.8, -3.2, 0.2], 0.72, (0, -0.3, 0.9), ('#2a2026', '#d8c8b0'))
        B.fang((s * 9, 19, -34), (s * 21, 25, -21), 1.8, (s * 3, 3, -1), ('#241c24', '#c8b48a'), 12)
    B.mesh('simhika', mat, 6.0)
    E = Beast()
    for s in (-1, 1):
        V, F = ico(3)
        P = V * [2.0, 1.5, 1.3] + [s * 6.6, 17.6, -34.2]
        E.add(P, F, lerp(srgb('#200000'), srgb('#ff5a18'), smooth(0.10, 0.26, np.abs(V[:, 0]))[:, None]))
    V, F = ico(3)
    E.add(V * [5.5, 5.5, 1.0] + [0, 0, -47], F, srgb('#ff3010'))
    E.mesh('simhika_eyes', mat)


# -- Mainaka ------------------------------------------------------------------------------------

def mainaka(mat):
    """The winged mountain, golden-peaked. A square grid the game reads its
    ground heights from, so its vertices stay on whole cells (Y up there)."""
    R, n = 170.0, 112
    s = 4                                       # carved four times finer, then sampled
    g = np.linspace(-R, R, n * s + 1)
    X, Y = np.meshgrid(g, g)
    r = np.hypot(X, Y)
    t = np.clip(1 - r / R, 0, 1)
    P = np.stack([X, Y, 0 * X], -1).reshape(-1, 3)
    wx = 9 * noise3(P, 0.03, 1, 3).reshape(X.shape)
    wy = 9 * noise3(P, 0.03, 2, 3).reshape(X.shape)
    H = 205 * t ** 1.45
    # Peaks (x, y, height, radius); the first is where he sets his feet.
    for px, py, ph, pr in ((18, 10, 62, 44), (-40, -30, 58, 46), (36, -46, 44, 40), (-58, 34, 40, 38), (6, 72, 34, 36)):
        d = np.hypot(X + wx - px, Y + wy - py)
        H = H + ph * np.maximum(0, 1 - d / pr) ** 1.4
    # Ridges and gullies running down from the top.
    th = np.arctan2(Y + wy, X + wx)
    gully = np.abs(np.sin(th * 6.5 + 2.2 * noise3(P, 0.018, 7, 3).reshape(X.shape)))
    H = H - (1 - gully) ** 1.6 * 24 * smooth(0.02, 0.25, t) * smooth(0.98, 0.55, t)
    crag = 1 - np.abs(noise3(P, 0.075, 4, 4).reshape(X.shape))
    H = H + (crag - 0.6) * 15 * smooth(0, 0.3, t)
    # Ledges: rock breaks in steps.
    st = 9.0
    k = H / st
    H = lerp(H, (np.floor(k) + smooth(0.25, 0.95, k % 1)) * st, 0.55 * smooth(0.05, 0.4, t))
    # A level shoulder on the first peak to stand upon.
    d = np.hypot(X - 18, Y - 10)
    top = H[d < 7].mean()
    H = lerp(H, top, smooth(15, 7, d))
    H = H - 40 * (1 - t) ** 3 - 40 * (r > R)
    dy, dx = np.gradient(H, g[1] - g[0])
    steep = np.hypot(dx, dy)
    cav = ndimage.gaussian_filter(H, 10) - H
    f = H / H.max()
    nz = noise3(P, 0.06, 11, 3).reshape(X.shape)
    # The mesh and its paint.
    q = slice(None, None, s)
    lowp = ndimage.gaussian_filter
    V = np.stack([X, Y, H], -1)[q, q]
    gold = smooth(0.58, 0.70, f + 0.05 * nz)
    green = smooth(0.02, 0.10, f) * smooth(1.5, 0.8, steep) * (1 - gold)
    c = lerp(srgb('#5c5148'), srgb('#9a8c7c'), np.clip(0.5 + 0.4 * nz - cav * 0.08, 0, 1)[..., None])
    c = lerp(c, lerp(srgb('#2f5a26'), srgb('#6a8a3a'), np.clip(0.5 + 0.5 * nz, 0, 1)[..., None]), (green * 0.95)[..., None])
    c = lerp(c, lerp(srgb('#b87a20'), srgb('#ffd060'), np.clip(0.55 - cav * 0.10 + 0.3 * nz, 0, 1)[..., None]), gold[..., None])
    c = lerp(c, srgb('#1e1c1c'), (smooth(0.05, 0.0, f))[..., None])
    c = c * np.clip(1 - np.maximum(cav, 0) * 0.055, 0.35, 1)[..., None]
    c = np.stack([lowp(c[..., j], 1.2) for j in range(3)], -1)[q, q]
    m = lowp(gold, 1.2)[q, q] * 0.9
    w = n + 1
    i = (np.arange(n)[:, None] * w + np.arange(n)[None]).ravel()
    # Same diagonal as the game's height reader.
    F = np.concatenate([np.stack([i, i + 1, i + w], 1), np.stack([i + 1, i + w + 1, i + w], 1)])
    nn = unit(np.stack([-lowp(dx, 1.0), -lowp(dy, 1.0), np.ones_like(dx)], -1))[q, q]
    B = Beast()
    B.add(V.reshape(-1, 3), F, np.clip(c, 0.01, 1).reshape(-1, 3), m.ravel(), nn.reshape(-1, 3))
    B.mesh('mainaka', mat)


BEASTS = dict(surasa=surasa, nagas=nagas, simhika=simhika, mainaka=mainaka)


if __name__ == '__main__':
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mt = plain_material('Beast')
    for k in (sys.argv[2].split(',') if len(sys.argv) > 2 else BEASTS):
        BEASTS[k](mt)
    export(sys.argv[1])
