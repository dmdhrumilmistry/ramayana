"""A small modelling kit for stone, plaster, wood and gold.

Every primitive appends to one Model: positions, smooth or flat normals, and
per-vertex surface data. The same primitives carve the high-detail reliefs
that are baked into the texture sheet (sheet.py) and the light meshes the
game draws (parts.py).

Axes: X right, Z up, the front of a thing faces -Y. Metres.
"""

import os
import sys

import bpy
import numpy as np
from mathutils.geometry import tessellate_polygon
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'figure'))
from core import unit, lerp, smooth, srgb, vertex_normals  # noqa: E402


class Mat:
    """What a surface is: colour, how far the building's own colour tints it,
    roughness, metal, and lamplight at night."""

    def __init__(self, color, tint=0.0, rough=0.7, metal=0.0, glow=0.0, tile=None):
        self.c = srgb(color) if isinstance(color, str) else np.asarray(color, float)
        self.tint, self.rough, self.metal, self.glow, self.tile = tint, rough, metal, glow, tile

    def but(self, **k):
        m = Mat(self.c, self.tint, self.rough, self.metal, self.glow, self.tile)
        for a, v in k.items():
            setattr(m, a, srgb(v) if a == 'c' and isinstance(v, str) else v)
        return m


WALL = Mat('#f4f0e6', 1.0, 0.75, tile='plaster')     # takes the building's colour
MARBLE = Mat('#efe8da', 0.0, 0.45, tile='marble')
STONE = Mat('#b9a68c', 0.0, 0.85, tile='stone')
DARK = Mat('#6e6052', 0.0, 0.9, tile='dark')
GOLD = Mat('#f2b445', 0.0, 0.30, 1.0, tile='gold')
RED = Mat('#a5331d', 0.0, 0.6, tile='red')
WOOD = Mat('#5a3420', 0.0, 0.6, tile='wood')
ROOF = Mat('#f0e4da', 1.0, 0.7, tile='roof')
LIT = Mat('#ffb050', 0.0, 0.8, glow=1.0, tile='lit')
VOID = Mat('#120c0a', 0.0, 0.9, tile='dark')
LEAF = Mat('#3f7a34', 0.0, 0.6, tile='leaf')
PINK = Mat('#e88a9a', 0.0, 0.6, tile='pink')
GEM = Mat('#ffffff', 1.0, 0.08, tile='gem')


class Model:
    def __init__(self):
        self.parts = []
        self.stack = [np.eye(4)]

    # -- placement ---------------------------------------------------------------------

    def at(self, x=0, y=0, z=0, yaw=0.0, s=1.0, pitch=0.0, roll=0.0):
        """A context manager: draw inside a moved, turned, scaled frame."""
        cz, sz, cx, sx, cy, sy = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
        R = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        M = np.eye(4)
        M[:3, :3] = R * (np.asarray(s, float) if np.ndim(s) else s)
        M[:3, 3] = x, y, z
        return _Frame(self, M)

    # -- adding ------------------------------------------------------------------------

    def add(self, V, F, m, N=None, smooth=False, UV=None, color=None, tile=None):
        """N given, or `smooth` for shared normals, or flat."""
        V, F = np.asarray(V, float), np.asarray(F, int)
        M = self.stack[-1]
        flip = np.linalg.det(M[:3, :3]) < 0
        if N is None and smooth:
            N = vertex_normals(V, F)
        if N is None:
            V = V[F].reshape(-1, 3)
            UV = None if UV is None else np.asarray(UV)[F].reshape(-1, 2)
            if color is not None and np.ndim(color) == 2:
                color = np.asarray(color)[F].reshape(-1, 3)
            F = np.arange(len(V)).reshape(-1, 3)
            n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
            N = np.repeat(unit(n), 3, 0)
        W = V @ M[:3, :3].T + M[:3, 3]
        N = unit(N @ np.linalg.inv(M[:3, :3]))
        if flip:
            F = F[:, ::-1]
        c = m.c if color is None else color
        self.parts.append(dict(V=W, F=F, N=N, UV=UV, C=np.broadcast_to(c, (len(W), 3)).copy(), tile=tile or m.tile, base=float(np.mean(m.c)),
                               P=np.tile([m.tint, m.rough, m.metal, m.glow], (len(W), 1))))
        return self

    def grid(self, G, m, closed_u=False, smooth=True, UV=None, flat_v=False, **k):
        """A (rows, cols, 3) grid of points; the front is on the side where
        columns run right and rows run up."""
        r, c = G.shape[:2]
        i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None]).ravel()
        F = np.concatenate([np.stack([i, i + 1, i + c + 1], 1), np.stack([i, i + c + 1, i + c], 1)])
        if UV is None:
            u, v = np.meshgrid(np.linspace(0, 1, c), np.linspace(0, 1, r))
            UV = np.stack([u, v], -1)
        N = None
        if smooth:
            N = vertex_normals(G.reshape(-1, 3), F).reshape(r, c, 3)
            if closed_u:
                e = unit(N[:, 0] + N[:, -1])
                N[:, 0] = N[:, -1] = e
            N = N.reshape(-1, 3)
        return self.add(G.reshape(-1, 3), F, m, N=N, UV=UV.reshape(-1, 2), **k)

    # -- primitives --------------------------------------------------------------------

    def box(self, x, y, z, w, d, h, m, bevel=0.0, base=False, faces='fblrtu', **k):
        """Centred on (x, y), standing on z. bevel softens the edges."""
        x0, x1, y0, y1, z0, z1 = x - w / 2, x + w / 2, y - d / 2, y + d / 2, z, z + h
        if bevel <= 0:
            q = {'f': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], 'b': [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)],
                 'l': [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], 'r': [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)],
                 't': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 'u': [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)]}
            V, F, U = [], [], []
            for f in faces:
                n = len(V)
                V += q[f]
                U += [(0, 0), (1, 0), (1, 1), (0, 1)]
                F += [[n, n + 1, n + 2], [n, n + 2, n + 3]]
            return self.add(V, F, m, UV=U, **k)
        b = min(bevel, w / 2.01, d / 2.01, h / 2.01)
        me = _bevel_box(w, d, h, b)
        return self.add(me[0] + [x, y, z + h / 2], me[1], m, N=me[2], UV=me[3], **k)

    def lathe(self, prof, x, y, z, m, seg=24, laps=1, smooth=True, s=1.0, squash=None, arc=(0, 2 * np.pi), sharp=None, **k):
        """Revolve [(radius, height), ...] about Z. `laps` repeats the texture
        round it; squash(a) scales the radius by angle; corners in the profile
        sharper than `sharp` degrees split."""
        prof = np.asarray(prof, float) * s
        runs = _runs(prof, sharp)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
        for i0, i1 in runs:
            p = prof[i0:i1 + 1]
            v = L[i0:i1 + 1] / L[-1]
            per = max(1, int(round(seg / laps)))
            for lap in range(laps):
                a = np.linspace(arc[0] + (arc[1] - arc[0]) * lap / laps, arc[0] + (arc[1] - arc[0]) * (lap + 1) / laps, per + 1)
                q = 1.0 if squash is None else squash(a)
                X = p[:, :1] * np.sin(a) * q
                Y = -p[:, :1] * np.cos(a) * q
                G = np.stack([X + x, Y + y, np.repeat(p[:, 1:], per + 1, 1) + z], -1)
                u, vv = np.meshgrid(np.linspace(0, 1, per + 1), v)
                # Exact normals from the profile keep laps seamless.
                t = np.gradient(p, axis=0) if len(p) > 2 else np.repeat((p[1] - p[0])[None], 2, 0)
                n = unit(np.stack([t[:, 1], -t[:, 0]], 1))
                N = np.stack([n[:, :1] * np.sin(a), -n[:, :1] * np.cos(a), np.repeat(n[:, 1:], per + 1, 1)], -1)
                if squash is not None:
                    da = 1e-3
                    dq = (squash(a + da) - squash(a - da)) / (2 * da)
                    tang = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
                    N = unit(N - (dq / q)[None, :, None] * tang[None] * n[:, :1, None])
                r, c = G.shape[:2]
                i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None]).ravel()
                F = np.concatenate([np.stack([i, i + 1, i + c + 1], 1), np.stack([i, i + c + 1, i + c], 1)])
                P3 = G.reshape(-1, 3)
                A = np.linalg.norm(np.cross(P3[F[:, 1]] - P3[F[:, 0]], P3[F[:, 2]] - P3[F[:, 0]]), axis=1)
                F = F[A > 1e-10]
                self.add(P3, F, m, N=N.reshape(-1, 3) if smooth else None, UV=np.stack([u, vv], -1).reshape(-1, 2), **k)
        return self

    def ball(self, x, y, z, r, m, seg=12, rings=8, scale=(1, 1, 1), **k):
        a = np.linspace(-np.pi / 2, np.pi / 2, rings + 1)
        with self.at(x, y, z):
            self.stack[-1] = self.stack[-1] @ np.diag([scale[0], scale[1], scale[2], 1])
            self.lathe(np.stack([np.cos(a) * r, np.sin(a) * r], 1), 0, 0, 0, m, seg=seg, **k)
        return self

    def sweep(self, path, prof, m, up=(0, -1.0, 0), closed=False, caps=False, smooth=True, laps=1, **k):
        """Run a profile [(side, up)] along a path."""
        P = np.asarray(path, float)
        n = len(P)
        T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else unit(np.gradient(P, axis=0))
        U = np.broadcast_to(np.asarray(up, float), (n, 3))
        S = unit(np.cross(T, U))
        U = np.cross(S, T)
        prof = np.asarray(prof, float)
        # Mitre: widen at corners so the band keeps its width.
        G = P[:, None] + S[:, None] * prof[None, :, :1] + U[:, None] * prof[None, :, 1:2]
        if closed:
            G = np.concatenate([G, G[:1]])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G.mean(1), axis=0), axis=1))]
        w = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
        u, v = np.meshgrid(w / w[-1], d / d[-1] * laps)
        UV = np.stack([v, u], -1)
        G2 = G[:, ::-1]
        self.grid(G2, m, UV=UV[:, ::-1], smooth=smooth, **k)
        return self

    def tube(self, path, r, m, seg=8, **k):
        """A round bar; r may vary along the path."""
        P = np.asarray(path, float)
        T = unit(np.gradient(P, axis=0))
        ref = np.array([0.0, 0, 1]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0, 0])
        S = [unit(np.cross(T[0], ref))]
        for i in range(1, len(P)):
            S.append(unit(S[-1] - T[i] * (S[-1] @ T[i])))
        S = np.array(S)
        U = np.cross(T, S)
        a = np.linspace(0, 2 * np.pi, seg + 1)
        rr = np.broadcast_to(r, len(P))
        G = P[:, None] + (S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]) * rr[:, None, None]
        N = S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]
        c = seg + 1
        i = (np.arange(len(P) - 1)[:, None] * c + np.arange(seg)[None]).ravel()
        F = np.concatenate([np.stack([i, i + 1, i + c + 1], 1), np.stack([i, i + c + 1, i + c], 1)])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        u, v = np.meshgrid(np.linspace(0, 1, c), d / d[-1])
        return self.add(G.reshape(-1, 3), F, m, N=N.reshape(-1, 3), UV=np.stack([u, v], -1).reshape(-1, 2), **k)

    def slab(self, outline, y0, y1, m, holes=(), bevel=0.0, plane='xz', smooth_edge=False, **k):
        """An outline [(x, z)] cut from a sheet: front at y0 (nearest -Y), back
        at y1, with holes and an optional chamfer round the front edge."""
        outer = _ccw(np.asarray(outline, float), True)
        inner = [_ccw(np.asarray(h, float), False) for h in holes]
        loops = [outer, *inner]

        def lift(q, y):
            return np.stack([q[:, 0], np.full(len(q), float(y)), q[:, 1]], 1)
        front = [_offset(q, bevel) if bevel else q for q in loops]
        tri = tessellate_polygon([[Vector((p[0], p[1], 0)) for p in q] for q in front])
        P = np.concatenate(front)
        F = np.array([list(t) for t in tri], int)
        a = P[F]
        area = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]) if a.shape[-1] == 3 else ((a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 1, 1] - a[:, 0, 1]) * (a[:, 2, 0] - a[:, 0, 0]))
        F[area < 0] = F[area < 0][:, ::-1]
        F = F[np.abs(area) > 1e-10]
        lo, hi = outer.min(0), outer.max(0)

        def uv(q):
            return (q - lo) / np.maximum(hi - lo, 1e-9)
        self.add(lift(P, y0), F, m, UV=uv(P), **k)
        for q, f in zip(loops, front):
            n = len(q)
            i, j = np.arange(n), (np.arange(n) + 1) % n
            rings = [(f, y0), (q, y0 + bevel)] if bevel else [(q, y0)]
            if y1 > y0 + bevel:
                rings.append((q, y1))
            for (pa, ya), (pb, yb) in zip(rings, rings[1:]):
                V = np.concatenate([lift(pa, ya), lift(pb, yb)])
                S = np.concatenate([np.stack([i, i + n, j + n], 1), np.stack([i, j + n, j], 1)])
                U = np.concatenate([uv(pa), uv(pb)])
                self.add(V, S, m, UV=U, smooth=smooth_edge, **k)
        return self

    def petal(self, x, y, z, w, h, m, thick=0.3, tip=0.35, curl=0.0, n=9, pitch=0.0, yaw=0.0, rib=True, **k):
        """A lotus petal standing on (x, y, z), its hollow face to -Y."""
        u = np.linspace(-1, 1, n)
        v = np.sin(np.linspace(0, np.pi / 2, n))
        W = np.sin(np.clip(v * 0.86 + 0.14, 0, 1) * np.pi) ** 0.62
        W = W / W.max()
        W[-1] = 0
        X = u[None] * (W * w / 2)[:, None]
        D = (1 - u[None] ** 2) * (w * thick * W[:, None])
        if rib:
            D = D + np.exp(-(u[None] / 0.16) ** 2) * w * 0.05 * W[:, None]
        D = D + curl * h * (v ** 2)[:, None]
        G = np.stack([X, -D, np.repeat((v * h)[:, None], n, 1)], -1)
        with self.at(x, y, z, yaw=yaw, pitch=pitch):
            self.grid(G, m, **k)
        return self

    # -- output -------------------------------------------------------------------------

    def arrays(self):
        V, F, N, C, P, U, o = [], [], [], [], [], [], 0
        for p in self.parts:
            V.append(p['V']); N.append(p['N']); C.append(p['C']); P.append(p['P']); F.append(p['F'] + o)
            U.append(p['UV'] if p['UV'] is not None else np.zeros((len(p['V']), 2)))
            o += len(p['V'])
        return tuple(np.concatenate(a) for a in (V, F, N, C, P, U))

    @property
    def tris(self):
        return sum(len(p['F']) for p in self.parts)


class _Frame:
    def __init__(self, model, M):
        self.m, self.M = model, M

    def __enter__(self):
        self.m.stack.append(self.m.stack[-1] @ self.M)
        return self.m

    def __exit__(self, *a):
        self.m.stack.pop()


_boxes = {}


def _bevel_box(w, d, h, b):
    """A box with one chamfer round its edges."""
    key = tuple(np.round((w, d, h, b), 5))
    if key in _boxes:
        return _boxes[key]
    H = np.array([w, d, h]) / 2
    V, F, N, U = [], [], [], []

    def quad(p, nrm, uv=None):
        n = len(V)
        p = np.array(p)
        if np.cross(p[1] - p[0], p[2] - p[0]) @ nrm < 0:
            p = p[::-1]
        V.extend(p); N.extend([nrm] * len(p)); F.extend([[n, n + i, n + i + 1] for i in range(1, len(p) - 1)])
        for q in p:
            a = int(np.argmax(np.abs(nrm)))
            o = [i for i in range(3) if i != a]
            U.append([(q[o[0]] / H[o[0]] + 1) / 2, (q[o[1]] / H[o[1]] + 1) / 2])
    for a in range(3):
        o = [i for i in range(3) if i != a]
        for s in (-1, 1):
            n = np.zeros(3)
            n[a] = s
            p = []
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                q = np.zeros(3)
                q[a] = s * H[a]
                q[o[0]], q[o[1]] = i * (H[o[0]] - b), j * (H[o[1]] - b)
                p.append(q)
            quad(p, n)
        # The four edges running along this axis.
        for i in (-1, 1):
            for j in (-1, 1):
                n = np.zeros(3)
                n[o[0]], n[o[1]] = i, j
                p = []
                for s, t in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                    q = np.zeros(3)
                    q[a] = s * (H[a] - b)
                    q[o[0]] = i * (H[o[0]] - (b if t else 0))
                    q[o[1]] = j * (H[o[1]] - (0 if t else b))
                    p.append(q)
                quad(p, unit(n))
    for i in (-1, 1):
        for j in (-1, 1):
            for l in (-1, 1):
                s = np.array([i, j, l])
                p = [s * (H - b * (np.arange(3) != a)) for a in range(3)]
                quad(p, unit(s.astype(float)))
    _boxes[key] = tuple(np.array(x) for x in (V, F, N, U))
    return _boxes[key]


def _runs(prof, sharp):
    if sharp is None:
        return [(0, len(prof) - 1)]
    t = unit(np.diff(prof, axis=0))
    cuts = [i + 1 for i in range(len(t) - 1) if t[i] @ t[i + 1] < np.cos(np.radians(sharp))]
    e = [0, *cuts, len(prof) - 1]
    return list(zip(e[:-1], e[1:]))


def _ccw(p, ccw):
    if np.allclose(p[0], p[-1]):
        p = p[:-1]
    a = (p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1]).sum()
    return p if (a > 0) == ccw else p[::-1]


def _offset(p, d):
    """Move a loop inward (into the material) by d."""
    e = unit(np.roll(p, -1, 0) - p)
    n = np.stack([-e[:, 1], e[:, 0]], 1)
    m = n + np.roll(n, 1, 0)
    m = m / np.maximum((m * n).sum(1, keepdims=True), 0.35)
    return p + m * d


# -- outlines ------------------------------------------------------------------------------

def rect(x0, z0, x1, z1):
    return np.array([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], float)


def circle(x, z, r, n=32, start=0.0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False) + start
    return np.stack([x + np.cos(a) * r, z + np.sin(a) * r], 1)


def arch(x, z, w, h, rise, cusps=0, depth=0.12, n=40, point=0.35):
    """A doorway outline: straight jambs, then a pointed arch, cusped when
    `cusps` is given. Counter-clockwise from the lower left."""
    t = np.linspace(-1, 1, n * 2 + 1)
    s = np.abs(t)
    # An ogee: round at the shoulders, swept up to a point.
    y = (1 - s ** 2) ** 0.5 * (1 - point) + point * (1 - s) ** 1.0 * (1 + 0.3 * np.sin(s * np.pi))
    X = x + t * w / 2
    Z = z + h - rise + y * rise
    if cusps:
        k = np.abs(np.cos(np.linspace(0, np.pi * cusps, len(t))))
        c = np.array([x, z + h - rise * 1.0])
        P = np.stack([X, Z], 1)
        d = P - c
        P = c + d * (1 - depth * (1 - k ** 0.6))[:, None]
        X, Z = P[:, 0], P[:, 1]
    top = np.stack([X, Z], 1)[::-1]
    return np.concatenate([[(x - w / 2, z), (x + w / 2, z)], top])


def lotus_outline(x, z, r, petals=8, depth=0.22, n=96):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    q = r * (1 - depth + depth * np.abs(np.sin(a * petals / 2)) ** 0.7)
    return np.stack([x + np.cos(a) * q, z + np.sin(a) * q], 1)
