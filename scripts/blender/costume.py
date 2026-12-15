"""Clothes, hair and jewellery, sculpted as distance fields around the body.

A garment is the body's own field pushed outward by a thickness and clipped
to the region it covers, so it fits the figure exactly. Loose cloth adds its
own shapes (pleated panels, skirts, drapes). Jewellery and crowns are built
from rings, cones and petals. Each piece becomes a Part: a field to mesh, a
colouring function, and how it is bound to the skeleton.
"""

import numpy as np
import sdf
from sdf import ellipsoid, round_cone, capsule, sphere, box, torus, halfspace, frame, custom
from anatomy import lerp, FRONT, UP
import tint
from tint import hex_rgb, smoothstep, mix


class Part:
    """One mesh of the figure.

    skin: 'auto'           bone-heat weights (the body)
          'transfer'       copied from the nearest body surface
          ('bone', name)   rigidly on one bone
          ('skirt', ztop, zhem)  hips at the top, each leg below, by side
          ('hair', zneck)  head above the neck, neck and chest below
    """

    def __init__(self, name, mat, field=None, color=None, skin='transfer', tris=2000, covers=False, level=0.0):
        self.name, self.mat, self.field, self.color = name, mat, field, color
        self.skin, self.tris, self.covers, self.level = skin, tris, covers, level
        self.mesh = None  # (verts, faces) for parts made directly


class Dresser:
    def __init__(self, body, look):
        self.B = body
        self.J = body.J
        self.F = body.field
        self.m = body.marks
        self.look = look
        self.parts = []

    # -- geometry helpers ------------------------------------------------------
    def V(self, x, y, z):
        return self.m['M'] + np.array([x, y, z]) * self.m['s']

    def shell(self, lo, hi, offset):
        """The body field over lo..hi, pushed out by offset(X, Y, Z) (a number or function)."""
        f = self.F.crop(lo, hi)
        if callable(offset):
            X, Y, Z = f.grid()
            f.d = (f.d - offset(X, Y, Z)).astype(np.float32)
        else:
            f.d -= np.float32(offset)
        return f

    def empty(self, lo, hi):
        return self.F.aligned(lo, hi)

    @staticmethod
    def add(f, shape, k=0.0):
        f.apply(*shape, k)

    @staticmethod
    def keep(f, shape, k=0.0):
        f.apply(*shape, k, op='intersect')

    @staticmethod
    def cut(f, shape, k=0.0):
        f.apply(*shape, k, op='subtract')

    @staticmethod
    def above(z):
        return halfspace((0, 0, z), (0, 0, -1))

    @staticmethod
    def below(z):
        return halfspace((0, 0, z), (0, 0, 1))

    def front_y(self, x, z):
        """The y of the body's front surface at (x, z)."""
        ys = np.linspace(-0.45, 0.3, 300)
        P = np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], 1)
        d = self.F.sample(P)
        inside = np.nonzero(d < 0)[0]
        return ys[inside[0]] if len(inside) else 0.0

    def radius_at(self, p, axis):
        """Distance from a point on a limb's axis to its surface, averaged around it."""
        R = frame(axis)
        out = []
        for a in np.linspace(0, 2 * np.pi, 8, endpoint=False):
            v = R[0] * np.cos(a) + R[1] * np.sin(a)
            r = np.linspace(0, 0.2, 200)
            d = self.F.sample(p[None, :] + r[:, None] * v[None, :])
            o = np.nonzero(d > 0)[0]
            out.append(r[o[0]] if len(o) else 0.05)
        return float(np.mean(out))

    def ring_on(self, bone_a, bone_b, t, gap=0.003, tube=0.006, k=0.0):
        a, b = self.J[bone_a], self.J[bone_b]
        p = lerp(a, b, t)
        ax = (b - a) / np.linalg.norm(b - a)
        r = self.radius_at(p, ax)
        return torus(p, r + gap + tube * 0.5, tube, ax), p, ax, r

    # -- parts ----------------------------------------------------------------
    def part(self, *a, **k):
        p = Part(*a, **k)
        self.parts.append(p)
        return p

    def occl(self, P, N, strength=0.8):
        return tint.occlusion(self.F, P, N, strength)

    def cloth_color(self, base, border=None, border_w=0.012, edges=None, folds=None):
        """Colour function for cloth: base colour, optional border bands near
        given z edges, darkened in folds and creases."""
        def fn(P, N):
            c = np.tile(hex_rgb(base), (len(P), 1))
            if border and edges:
                w = np.zeros(len(P))
                for e in edges:
                    w = np.maximum(w, e(P))
                c = mix(c, hex_rgb(border), smoothstep(0.35, 0.65, w))
            return c * self.occl(P, N, 0.9)[:, None]
        return fn

    def metal_color(self, base='#d9a441'):
        def fn(P, N):
            return np.tile(hex_rgb(base), (len(P), 1)) * self.occl(P, N, 0.6)[:, None]
        return fn

    # -- the pieces of a wardrobe ---------------------------------------------
    def dhoti(self, color, border, top, hem, flare=0.02, front_panel=True, name='Dhoti'):
        """A dhoti: wrapped round each leg to the hem, with pleats falling in front."""
        J = self.J
        hl, hr = J['LeftUpLeg'], J['RightUpLeg']
        span = top - hem

        def offset(X, Y, Z):
            t = np.clip((top - Z) / span, 0, 1)
            cx = np.where(X > 0, hl[0], hr[0])
            th = np.arctan2(Y - hl[1], X - cx)
            folds = 0.0035 * np.sin(th * 7 + Z * 9) * t
            return 0.007 + flare * t * t + folds

        lo = (-0.36, -0.3, hem - 0.03)
        hi = (0.36, 0.26, top + 0.03)
        f = self.shell(lo, hi, offset)
        self.keep(f, self.above(hem), 0.004)
        self.keep(f, self.below(top), 0.004)
        if front_panel:
            # The pleated fall in front, from the waist knot to below the knees.
            y0 = self.front_y(0.0, top - 0.02) - 0.006
            y1 = self.front_y(0.0, top - 0.14) - 0.02
            ztop, zbot = top - 0.01, hem - 0.02

            def panel(X, Y, Z):
                t = np.clip((ztop - Z) / (ztop - zbot), 0, 1)
                yc = y0 + (y1 - y0) * np.minimum(t * 3, 1)
                half_w = 0.045 + 0.035 * t
                pleat = 0.0025 * np.sin(X / half_w * np.pi * 3.5)
                dx = np.abs(X) - half_w
                dy = np.abs(Y - yc - pleat) - 0.006
                dz = np.abs(Z - (ztop + zbot) / 2) - (ztop - zbot) / 2
                out = np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2 + np.maximum(dz, 0) ** 2)
                return out + np.minimum(np.maximum(dx, np.maximum(dy, dz)), 0) - 0.003
            self.add(f, custom(panel, (-0.09, min(y0, y1) - 0.02, zbot), (0.09, max(y0, y1) + 0.02, ztop)), 0.012)

        def hem_band(P):
            return smoothstep(hem + 0.028, hem + 0.012, P[:, 2])
        self.part(name, 'Cloth', f, self.cloth_color(color, border, edges=[hem_band]), ('skirt', top, hem), tris=3200, covers=True)

    def skirt(self, color, border, top, hem, hem_r=0.3, name='Skirt'):
        """An ankle-length wrap (a sari's skirt): the hips, then a cone round both legs."""
        J = self.J
        pel = lerp(J['Hips'], (J['LeftUpLeg'] + J['RightUpLeg']) / 2, 0.5)
        hipw = self.m['hipw']
        lo = (-hem_r - 0.08, -hem_r - 0.08, hem - 0.03)
        hi = (hem_r + 0.08, hem_r + 0.06, top + 0.03)

        def offset(X, Y, Z):
            return 0.006 + 0.003 * np.sin(np.arctan2(Y, X) * 9)
        f = self.shell(lo, hi, offset)
        c_top = np.array([0, pel[1] + 0.01, pel[2] - 0.05])
        c_bot = np.array([0, pel[1] + 0.03, hem])

        def cone(X, Y, Z):
            t = np.clip((c_top[2] - Z) / (c_top[2] - c_bot[2]), 0, 1)
            # An oval cone, wider side to side, with soft vertical folds.
            rx = hipw * 0.9 + (hem_r - hipw * 0.9) * t
            ry = hipw * 0.6 + (hem_r * 0.7 - hipw * 0.6) * t
            dx, dy = X / rx, (Y - (c_top[1] + (c_bot[1] - c_top[1]) * t)) / ry
            q = np.sqrt(dx * dx + dy * dy)
            th = np.arctan2(dy, dx)
            r = np.minimum(rx, ry)
            return np.maximum((q - 1) * r - 0.006 * np.sin(th * 11) * t, Z - c_top[2])
        self.add(f, custom(cone, lo, hi), 0.05)
        self.keep(f, self.above(hem), 0.004)
        self.keep(f, self.below(top), 0.004)

        def hem_band(P):
            return smoothstep(hem + 0.05, hem + 0.03, P[:, 2])
        self.part(name, 'Cloth', f, self.cloth_color(color, border, edges=[hem_band]), ('skirt', top, hem), tris=3600, covers=True)

    def band(self, color, border, z0, z1, thick=0.014, name='Sash', flap=None):
        """A cloth band round the waist, with an optional hanging end (x, width, drop)."""
        lo = (-0.3, -0.3, (flap[3] if flap else z0) - 0.03)
        hi = (0.3, 0.26, z1 + 0.03)
        f = self.shell(lo, hi, thick)
        self.keep(f, self.above(z0), 0.006)
        self.keep(f, self.below(z1), 0.006)
        edges = [lambda P: np.maximum(smoothstep(z1 - 0.012, z1 - 0.004, P[:, 2]), smoothstep(z0 + 0.012, z0 + 0.004, P[:, 2])) * (P[:, 2] > z0 - 0.004)]
        if flap:
            x, w, ztop, zbot = flap
            y = self.front_y(x, ztop) - thick - 0.004
            self.add(f, box((x, y - 0.006, (ztop + zbot) / 2), (w / 2, 0.004, (ztop - zbot) / 2), None, 0.003), 0.012)
            # A pointed end.
            self.add(f, box((x, y - 0.006, zbot), (w / 2.8, w / 2.8, 0.004), frame(FRONT, (1, 0, 1)), 0.002), 0.004)
            edges.append(lambda P: smoothstep(w / 2 - 0.012, w / 2 - 0.004, np.abs(P[:, 0] - x)) * (P[:, 2] < z0))
        self.part(name, 'Cloth', f, self.cloth_color(color, border, edges=edges), ('skirt', z1, (flap[3] if flap else z0) - 0.3), tris=1800)

    def blouse(self, color, border, top_z, bottom_z, sleeve=0.35, neck=0.07, name='Blouse', thick=0.006):
        """A fitted top: covers the chest and back between two heights, with short sleeves."""
        J = self.J
        N = J['Neck']
        lo = (-0.6, -0.3, bottom_z - 0.03)
        hi = (0.6, 0.26, N[2] + 0.06)
        f = self.shell(lo, hi, thick)
        self.keep(f, self.above(bottom_z), 0.006)
        self.keep(f, self.below(N[2] - 0.01), 0.01)
        # Neckline: a scoop in front and a lower one behind.
        self.cut(f, ellipsoid((0, N[1] - 0.06, N[2] - 0.02), (neck, 0.1, neck * 1.3)), 0.01)
        self.cut(f, ellipsoid((0, N[1] + 0.06, N[2] - 0.0), (neck * 0.9, 0.1, neck)), 0.01)
        self.cut(f, sphere(N + np.array([0, 0, 0.03]), 0.07), 0.01)
        # Sleeves end part way down the upper arm.
        for side, s in (('Left', 1), ('Right', -1)):
            a, e = J[f'{side}Arm'], J[f'{side}ForeArm']
            ax = (e - a) / np.linalg.norm(e - a)
            p = lerp(a, e, sleeve)
            # Square to the arm, but only round the arm: with the arms angled
            # down, the whole plane would slice into the torso.
            plane, _, _ = halfspace(p, -ax)
            arm_, alo, ahi = capsule(p - ax * 0.02, J[f'{side}Hand'], 0.075)
            self.cut(f, custom(lambda X, Y, Z, plane=plane, arm_=arm_: np.maximum(plane(X, Y, Z), arm_(X, Y, Z)), alo, ahi), 0.004)
        self.part(name, 'Cloth', f, self.cloth_color(color, border, edges=[lambda P: smoothstep(bottom_z + 0.014, bottom_z + 0.006, P[:, 2])]), 'transfer', tris=2400, covers=True)

    def drape(self, color, border, path, width, thick=0.006, name='Drape', offset=0.012, hang=None):
        """A cloth strip laid over the body along a path of points (a sari's pallu,
        an uttarīya over the shoulder); `hang` lets the end fall free."""
        pts = [np.asarray(p, dtype=np.float64) for p in path]
        lo = np.min(pts, 0) - width - 0.06
        hi = np.max(pts, 0) + width + 0.06
        f = self.shell(lo, hi, offset + thick)
        # Keep only the band within width/2 of the path.
        band = self.empty(lo, hi)
        for a, b in zip(pts[:-1], pts[1:]):
            self.add(band, capsule(a, b, width / 2), 0.03)
        f.d = np.maximum(f.d, band.d)
        # Hollow: keep a skin of the given thickness.
        inner = self.F.crop(lo, hi)
        f.d = np.maximum(f.d, -(inner.d - offset)).astype(np.float32)
        if hang:
            a, b = np.asarray(hang[0]), np.asarray(hang[1])
            self.add(f, box((a + b) / 2, (width / 2, np.linalg.norm(b - a) / 2, thick / 2), frame(FRONT, b - a), 0.002), 0.02)

        def edge(P):
            # distance to the path centre line, relative to half the width
            best = np.full(len(P), 9.0)
            for a, b in zip(pts[:-1], pts[1:]):
                ab = b - a
                t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
                q = a + t[:, None] * ab
                best = np.minimum(best, np.linalg.norm(P - q, axis=1))
            return smoothstep(width / 2 - 0.016, width / 2 - 0.006, best)
        self.part(name, 'Cloth', f, self.cloth_color(color, border, edges=[edge]), 'transfer', tris=2200)

    # -- hair -------------------------------------------------------------------
    def hair(self, style, color, part_line=False):
        m, V, s = self.m, self.V, self.m['s']
        M = m['M']
        lo = V(-0.11, -0.06, -0.1)
        hi = V(0.11, 0.2, 0.15)
        thick = {'short': 0.007, 'long': 0.0085, 'bun': 0.009, 'crown': 0.006}[style] * s

        n_hl = np.array([0, -0.42, -1.0]) / np.linalg.norm([0, -0.42, -1.0])
        p_hl = V(0, -0.02, 0.034 if style == 'long' else 0.052)
        # The face's outline for long hair: high in the middle of the forehead,
        # curving down past the temples to in front of the ears.
        face_shape = ellipsoid(V(0, -0.06, -0.016), np.array([0.06, 0.11, 0.088]) * s)
        face_cut = face_shape[0]

        def taper(X, Y, Z):
            # Thin at the hairline, full a couple of centimetres in.
            e = -((X - p_hl[0]) * n_hl[0] + (Y - p_hl[1]) * n_hl[1] + (Z - p_hl[2]) * n_hl[2])
            if style == 'long':
                e = face_cut(X, Y, Z)
            return 0.3 + 0.7 * smoothstep(0.0, 0.025 * s, e)

        def grooves(X, Y, Z):
            return grooves0(X, Y, Z) * taper(X, Y, Z)

        def grooves0(X, Y, Z):
            if style == 'long':
                # Combed from a centre parting down to each side and back.
                th = np.arctan2(Y - (M[1] + 0.06 * s), np.abs(X - M[0]) + 0.01)
                g = np.sin(th * 30)
                return thick * (1 + 0.14 * g)
            # Strands combed back from the hairline, fanning out over the crown.
            th = np.arctan2(X - M[0], (Z - (M[2] - 0.03 * s)))
            g = np.sin(th * 46)
            return thick * (1 + 0.16 * g)
        f = self.shell(lo, hi, grooves)
        f.d = np.maximum(f.d, -(self.F.crop(lo, hi).d - 0.0015)).astype(np.float32)
        # Hairline: high on the forehead, down behind the ears to the nape.
        n = np.array([0, -0.42, -1.0])
        if style == 'long':
            # A rounded hairline framing the face, low at the temples, over
            # the tops of the ears and down to the nape.
            self.cut(f, face_shape, 0.012 * s)
            self.keep(f, halfspace(V(0, 0, -0.035), (0, -0.6, -1.0)), 0.01 * s)
            for d in (-1, 1):
                self.cut(f, sphere(m[f'ear{d}'] + np.array([0, -0.002, -0.004]) * s, 0.024 * s), 0.008 * s)
        else:
            self.keep(f, halfspace(p_hl, n), 0.006 * s)
            # Temples: clear a curve round the face and over the ears.
            for d in (-1, 1):
                self.cut(f, ellipsoid(V(d * 0.062, 0.03, -0.004), np.array([0.03, 0.04, 0.04]) * s), 0.012 * s)
                self.cut(f, sphere(m[f'ear{d}'] + np.array([0, -0.004, 0.0]) * s, 0.024 * s), 0.008 * s)
        if part_line:
            self.cut(f, capsule(V(0, -0.03, 0.125), V(0, 0.07, 0.13), 0.0025 * s), 0.002)
        self.part('Hair', 'Hair', f, self.hair_color(color), ('bone', 'Head'), tris=4000 if style == 'long' else 2600)
        return f

    def hair_fall(self, color, length=0.3, width=0.085):
        """Loose hair falling from the back of the head over the shoulder blades."""
        V, s, J = self.V, self.m['s'], self.J
        N = J['Neck']
        top = V(0, 0.1, 0.02)
        bottom = np.array([0, N[1] + 0.09, N[2] - length])
        lo = np.array([-width - 0.08, top[1] - 0.12, bottom[2] - 0.06])
        hi = np.array([width + 0.08, top[1] + 0.12, top[2] + 0.06])
        f = self.empty(lo, hi)
        n = 8
        for i in range(n):
            t = i / (n - 1)
            c = lerp(top, bottom, t)
            # Hug the back of the skull, then the nape and shoulder blades.
            c[1] = self.back_y(c[2]) + 0.03 if c[2] < V(0, 0, -0.07)[2] else c[1]
            w = width * s * (0.55 + 0.6 * np.sin(np.pi * min(t * 1.2, 1)))
            self.add(f, ellipsoid(c, (w, 0.035 * s, 0.07)), 0.03)
        Xs, Ys, Zs = f.grid()
        # Strands: vertical grooves, and a ragged, tapered end.
        f.d = (f.d + 0.0025 * np.sin(Xs * 260) - 0.0).astype(np.float32)
        clear = self.F.crop(lo, hi)
        f.d = np.maximum(f.d, -(clear.d - 0.006)).astype(np.float32)
        self.keep(f, self.above(bottom[2] + 0.02), 0.03)
        self.part('HairFall', 'Hair', f, self.hair_color(color), ('hair', N[2]), tris=1800)

    def back_y(self, z, x=0.0):
        """The y of the body's back surface at (x, z)."""
        ys = np.linspace(0.3, -0.3, 300)
        P = np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], 1)
        d = self.F.sample(P)
        inside = np.nonzero(d < 0)[0]
        return ys[inside[0]] if len(inside) else 0.05

    def hair_color(self, color):
        def fn(P, N):
            c = np.tile(hex_rgb(color), (len(P), 1))
            # A soft sheen band and darker roots in the creases.
            return c * self.occl(P, N, 1.0)[:, None]
        return fn

    def braid(self, color, length=0.45):
        """A long plait from the nape down the back (Sītā's veṇī)."""
        V, s = self.V, self.m['s']
        top = V(0, 0.15, -0.06)
        pts = []
        for i in range(16):
            t = i / 15
            p = top + np.array([0, 0.03 * np.sin(t * 2.2) + 0.03 * t, -length * t])
            pts.append(p)
        # Follow the back: push out to clear the body.
        lo = np.min(pts, 0) - 0.06
        hi = np.max(pts, 0) + 0.06
        f = self.empty(lo, hi)
        for i, p in enumerate(pts[:-1]):
            q = pts[i + 1]
            for j, side in enumerate((-1, 1)):
                c = lerp(p, q, 0.5 * j) + np.array([side * 0.008, 0, 0]) * (1 if i % 2 else -1)
                self.add(f, ellipsoid(c, np.array([0.016, 0.014, 0.022]) * (1 - 0.35 * i / 15) * s, frame((0.4 * side, 0, 1))), 0.004)
        clear = self.F.crop(lo, hi)
        f.d = np.maximum(f.d, -(clear.d - 0.008)).astype(np.float32)
        self.part('Braid', 'Hair', f, self.hair_color(color), ('hair', self.J['Neck'][2]), tris=1600)

    # -- jewellery ----------------------------------------------------------------
    def gold(self, name, shapes, bone, color='#d9a441', tris=1200, k=0.002):
        lo = np.min([s[1] for s in shapes], 0) - 0.02
        hi = np.max([s[2] for s in shapes], 0) + 0.02
        f = self.empty(lo, hi)
        for sh in shapes:
            self.add(f, sh, k)
        self.part(name, 'Gold', f, self.metal_color(color), ('bone', bone) if bone else 'transfer', tris=tris)

    def armlets(self, t=0.3):
        for side in ('Left', 'Right'):
            ring, p, ax, r = self.ring_on(f'{side}Arm', f'{side}ForeArm', t, tube=0.006)
            ring2 = torus(p + ax * 0.014, r + 0.006, 0.0035, ax)
            out = np.array([1.0 if side == 'Left' else -1.0, 0, 0])
            out = out - ax * (out @ ax)
            out /= np.linalg.norm(out)
            leaf = ellipsoid(p + out * (r + 0.006) - ax * 0.004, (0.011, 0.02, 0.005), frame(out, -ax))
            self.gold(f'Armlet{side}', [ring, ring2, leaf], f'{side}Arm', tris=900)

    def bangles(self, count=2):
        for side in ('Left', 'Right'):
            shapes = []
            for i in range(count):
                ring, p, ax, r = self.ring_on(f'{side}ForeArm', f'{side}Hand', 0.86 - i * 0.07, gap=0.006, tube=0.0042)
                shapes.append(ring)
            self.gold(f'Bangles{side}', shapes, f'{side}ForeArm', tris=500 * count)

    def necklace(self, drop=0.09, beads=True, pendant=True, color='#d9a441', name='Necklace'):
        J = self.J
        N = J['Neck']
        # A ring laid on the shoulders and chest, tilted down in front.
        c = N + np.array([0, -0.01, -0.05])
        axis = np.array([0, -0.55, 1.0])
        shapes = []
        rx = self.m['shw'] * 0.24
        ry = 0.11
        pts = []
        for i in range(48):
            a = i / 48 * 2 * np.pi
            p = c + np.array([np.cos(a) * rx, np.sin(a) * ry, 0])
            # Lower in front, following the chest.
            front = max(0.0, -np.sin(a))
            p[2] -= drop * front ** 1.6
            p[1] -= 0.015 * front
            pts.append(p)
        pts = np.array(pts)
        # Lift every point to sit on the body surface.
        for i, p in enumerate(pts):
            ys = np.linspace(0, -0.12, 60)
            out = p[None, :] + np.outer(ys * 0 + 1, [0, 0, 0])
            q = p.copy()
            for _ in range(30):
                d = self.F.sample(q[None, :])[0]
                if d > 0.006:
                    break
                q = q + np.array([0, -0.004 if np.sin(i / 48 * 2 * np.pi) < 0 else 0.004, 0.002])
            pts[i] = q
        for a, b in zip(pts, np.roll(pts, -1, 0)):
            shapes.append(capsule(a, b, 0.004))
        if beads:
            for i in range(0, 48, 2):
                if np.sin(i / 48 * 2 * np.pi) < -0.2:
                    shapes.append(sphere(pts[i] + np.array([0, -0.003, 0]), 0.0065))
        if pendant:
            bottom = pts[np.argmin(pts[:, 2])]
            shapes.append(ellipsoid(bottom + np.array([0, -0.006, -0.018]), (0.013, 0.006, 0.018)))
        self.gold(name, shapes, 'Spine2', color=color, tris=1800)

    def earrings(self, style='hoop'):
        s = self.m['s']
        for d in (-1, 1):
            e = self.m[f'ear{d}']
            lobe = e + np.array([d * 0.004, -0.004, -0.026]) * s
            if style == 'hoop':
                shapes = [torus(lobe + np.array([0, 0, -0.016]) * s, 0.015 * s, 0.0022 * s, (1, 0, 0))]
            else:  # drop: a stud and a pearl drop
                shapes = [sphere(lobe, 0.004 * s), capsule(lobe, lobe + np.array([0, 0, -0.016]) * s, 0.0012 * s),
                          sphere(lobe + np.array([0, 0, -0.02]) * s, 0.0055 * s)]
            self.gold(f'Earring{"L" if d > 0 else "R"}', shapes, 'Head', tris=400)

    def crown(self, height=0.11, petals=10, gem='#c0182a', scale=1.0):
        """A kirīṭa: a jewelled band, tiers rising to a finial, petals round the rim."""
        V, s = self.V, self.m['s'] * scale
        cc = V(0, 0.075, 0.035)
        rad = np.array([0.087, 0.103, 0.091]) * s
        z0, z1 = V(0, 0, 0.055)[2], V(0, 0, 0.08)[2]
        shapes = []

        def band(X, Y, Z):
            e = np.sqrt(((X - cc[0]) / rad[0]) ** 2 + ((Y - cc[1]) / rad[1]) ** 2) - 1.0
            ring = np.abs(e * rad[0]) - 0.005 * s
            tilt = Z - 0.25 * (Y - cc[1])
            slab = np.abs(tilt - (z0 + z1) / 2) - (z1 - z0) / 2
            return np.maximum(ring, slab) - 0.0015
        lo, hi = cc - rad - 0.03, cc + rad + np.array([0, 0, 0.25 * s])
        shapes.append(custom(band, lo, hi))
        # The tiers: a cone from the band to a finial, girdled with rings.
        base = np.array([cc[0], cc[1] + 0.006, z1 + 0.25 * 0.0])
        tip = base + np.array([0, 0.0, height * s])
        # The dome must clear the hair on the crown of the head.
        dome = (base + np.array([0, 0.0, -0.01 * s]), np.array([rad[0] * 0.99, rad[1] * 0.99, max(height * 0.45, 0.072) * s]))
        shapes.append(ellipsoid(*dome))
        # Hair under the crown would show through it: clear it away.
        for p in self.parts:
            if p.name == 'Hair':
                self.cut(p.field, ellipsoid(dome[0], dome[1] + 0.004), 0.004)
        shapes.append(round_cone(base, tip, 0.06 * s, 0.012 * s))
        for i, t in enumerate((0.25, 0.5, 0.72)):
            p = lerp(base, tip, t)
            r = 0.06 * s + (0.012 * s - 0.06 * s) * t
            shapes.append(torus(p, r + 0.002 * s, 0.0045 * s))
        shapes.append(sphere(tip + np.array([0, 0, 0.012 * s]), 0.012 * s))
        shapes.append(round_cone(tip + np.array([0, 0, 0.02 * s]), tip + np.array([0, 0, 0.045 * s]), 0.007 * s, 0.001))
        # Petals round the rim, tallest in front.
        for i in range(petals):
            a = -np.pi / 2 + i / petals * 2 * np.pi
            front = (1 - np.sin(a)) / 2  # 1 in front (-Y), 0 behind
            p = cc + np.array([np.cos(a) * rad[0] * 1.02, np.sin(a) * rad[1] * 1.02, 0])
            p[2] = z1 + 0.25 * (p[1] - cc[1]) + (0.016 + 0.02 * front) * s
            out = np.array([np.cos(a), np.sin(a), 0])
            h = (0.02 + 0.022 * front) * s
            shapes.append(ellipsoid(p, np.array([0.014, 0.003, 1.0]) * np.array([s, s, h]), _petal_frame(out)))
        self.gold('Crown', shapes, 'Head', tris=3200, k=0.003)
        # The gem on the front of the band.
        fp = cc + np.array([0, -rad[1] - 0.006 * s, 0])
        fp[2] = (z0 + z1) / 2 + 0.25 * (fp[1] - cc[1]) + 0.002
        g = self.empty(fp - 0.03, fp + 0.03)
        self.add(g, ellipsoid(fp, np.array([0.009, 0.006, 0.011]) * s))
        self.part('Gem', 'Gem', g, lambda P, N: np.tile(hex_rgb(gem), (len(P), 1)), ('bone', 'Head'), tris=150)

    def horns(self, length=0.11, color='#e8dcc0'):
        V, s = self.V, self.m['s']
        shapes = []
        for d in (-1, 1):
            pts = [V(d * 0.05, 0.03, 0.085), V(d * 0.075, 0.02, 0.115), V(d * 0.09, 0.03, 0.15), V(d * 0.085, 0.05, 0.18)]
            rs = [0.016, 0.012, 0.007, 0.002]
            for a, b, ra, rb in zip(pts[:-1], pts[1:], rs[:-1], rs[1:]):
                shapes.append(round_cone(a, b, ra * s, rb * s))
        lo = np.min([x[1] for x in shapes], 0) - 0.02
        hi = np.max([x[2] for x in shapes], 0) + 0.02
        f = self.empty(lo, hi)
        for sh in shapes:
            self.add(f, sh, 0.01)

        def col(P, N):
            # Banded horn, darker toward the tips.
            base = np.tile(hex_rgb(color), (len(P), 1))
            t = smoothstep(V(0, 0, 0.09)[2], V(0, 0, 0.18)[2], P[:, 2])
            base = mix(base, hex_rgb('#3a2a1a'), 0.8 * t)
            rings = 0.85 + 0.15 * np.sin(P[:, 2] * 380)
            return base * rings[:, None] * self.occl(P, N, 0.6)[:, None]
        self.part('Horns', 'Horn', f, col, ('bone', 'Head'), tris=900)

    def fangs(self, length=0.012):
        V, s = self.V, self.m['s']
        L = self.m['lips']
        lz = self.m['lipz'][0]
        shapes = []
        for d in (-1, 1):
            a = np.array([L[0] + d * 0.012 * s, L[1] + 0.006 * s, (lz + self.m['lipz'][1]) / 2])
            shapes.append(round_cone(a, a + np.array([0, -0.004, length]) * s, 0.0032 * s, 0.0006 * s))
        lo = np.min([x[1] for x in shapes], 0) - 0.01
        hi = np.max([x[2] for x in shapes], 0) + 0.01
        f = self.empty(lo, hi)
        for sh in shapes:
            self.add(f, sh, 0.0)
        self.part('Fangs', 'Teeth', f, lambda P, N: np.tile(hex_rgb('#f2ead8'), (len(P), 1)), ('bone', 'Head'), tris=200)

    def beard(self, color, moustache_only=False, goatee=False):
        V, s = self.V, self.m['s']
        lo, hi = V(-0.09, -0.07, -0.16), V(0.09, 0.09, -0.02)
        th = 0.0055 * s

        def off(X, Y, Z):
            g = np.sin(np.arctan2(X - self.m['M'][0], Y - self.m['M'][1] - 0.05) * 30) * 0.25
            return th * (1 + g) + 0.005 * s * np.clip((V(0, 0, -0.09)[2] - Z) / (0.04 * s), 0, 1)
        f = self.shell(lo, hi, off)
        f.d = np.maximum(f.d, -(self.F.crop(lo, hi).d - 0.0015)).astype(np.float32)
        L = self.m['lips']
        if moustache_only:
            f.d[:] = 1.0
            for d in (-1, 1):
                a = L + np.array([d * 0.003, -0.004, 0.012]) * s
                b = L + np.array([d * 0.024, -0.0, 0.005]) * s
                c = L + np.array([d * 0.034, 0.006, 0.014]) * s
                self.add(f, round_cone(a, b, 0.0055 * s, 0.0042 * s), 0.004)
                self.add(f, round_cone(b, c, 0.0042 * s, 0.0014 * s), 0.003)
            if goatee:
                # A tuft from under the lower lip, lying on the chin, drawn to a point below it.
                lz = self.m['lipz'][1]
                ch = self.m['chin']
                a = np.array([L[0], L[1], lz - 0.002 * s])
                tuft = self.shell(lo, hi, 0.006 * s)
                self.keep(tuft, capsule(a, ch, 0.011 * s), 0.004)
                f.d = np.minimum(f.d, tuft.d)
                tip = ch + np.array([0, 0.004, -0.004]) * s
                self.add(f, round_cone(tip, tip + np.array([0, -0.006, -0.03]) * s, 0.01 * s, 0.002 * s), 0.008)
        else:
            # Below the cheekbones and round the jaw; the lips stay clear.
            self.keep(f, halfspace(V(0, 0, -0.045), (0, 0.35, 1)), 0.01)
            self.keep(f, halfspace(V(0, 0.04, 0), (0, 1, 0.35)), 0.012)
            self.keep(f, self.above(V(0, 0, -0.14)[2]), 0.015)
            self.cut(f, ellipsoid(L + np.array([0, -0.01, -0.001]) * s, np.array([0.027, 0.03, 0.011]) * s), 0.004)
        self.part('Beard', 'Hair', f, self.hair_color(color), ('bone', 'Head'), tris=1600)


def _petal_frame(out):
    # local x across the petal, local y through it (outward), local z up
    z = np.array([0.0, 0.0, 1.0])
    y = out / np.linalg.norm(out)
    x = np.cross(y, z)
    return np.stack([x, y, z])
