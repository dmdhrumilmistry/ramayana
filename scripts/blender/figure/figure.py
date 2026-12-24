"""Build one of the cast in Blender.

    python figure.py <name> <rig.glb> <out.glb>

The rig brings MakeHuman's body (CC0), its skeleton and its motion-captured
clips. Everything worn is made here: cloth draped by Blender's solver over the
body (cloth.py), jewellery and armour modelled piece by piece (jewel.py), hair
grown as strand cards (groom.py), and the skin repainted (skin.py)."""

import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from scipy import ndimage  # noqa: E402
import core  # noqa: E402
import cloth  # noqa: E402
import skin  # noqa: E402
from core import Atlas, Body, Surface, make_image, to_srgb, unit, vertex_normals  # noqa: E402
from soft import Soft  # noqa: E402
from groom import Groom  # noqa: E402
import mouth  # noqa: E402
from jewel import Smith  # noqa: E402

T0 = time.time()

def inside(ring, p):
    """Is p within the closed outline ring (n, 2)?"""
    a, b = ring, np.roll(ring, -1, 0)
    cross = (a[:, 1] > p[1]) != (b[:, 1] > p[1])
    with np.errstate(divide='ignore', invalid='ignore'):
        x = a[:, 0] + (p[1] - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return bool((cross & (p[0] < x)).sum() % 2)


# Face shapes the game plays: blinking, speech and a few expressions.
FACE = {
    'blink': {'eyeBlinkLeft': 1, 'eyeBlinkRight': 1},
    'aa': {'viseme_aa': 1},
    'ou': {'viseme_O': 0.6, 'viseme_U': 0.5},
    'ee': {'viseme_E': 0.6, 'viseme_I': 0.5},
    'smile': {'mouthSmile': 1, 'eyeSquintLeft': 0.3, 'eyeSquintRight': 0.3},
    'brow': {'browInnerUp': 1, 'browOuterUpLeft': 0.6, 'browOuterUpRight': 0.6},
    'angry': {'browDownLeft': 1, 'browDownRight': 1, 'noseSneerLeft': 0.55, 'noseSneerRight': 0.55, 'eyeSquintLeft': 0.35, 'eyeSquintRight': 0.35, 'mouthPress': 0.3},
    'sad': {'browInnerUp': 0.9, 'mouthFrown': 0.9, 'eyeBlinkLeft': 0.18, 'eyeBlinkRight': 0.18},
    'wide': {'eyeWideLeft': 1, 'eyeWideRight': 1, 'browInnerUp': 0.55, 'browOuterUpLeft': 0.8, 'browOuterUpRight': 0.8},
}


class Figure:
    def __init__(self, name, rig, role):
        self.name, self.role = name, role
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=rig)
        self.arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
        self.body = Body(self.arm, role.get('expression'))
        if role.get('grow'):
            role['grow'](self.body, self.arm)
        for o in list(bpy.data.objects):
            if o.type != 'ARMATURE':
                bpy.data.objects.remove(o, do_unlink=True)
        for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
            for x in list(coll):
                coll.remove(x)
        if role.get('shape'):
            role['shape'](self.body)
            self.body.refresh()
        self.J = self.body.heads
        self.soft = Soft(self.body)
        self.sheets = []
        self.smith = Smith()
        self.groom = Groom(self.body)
        self.hk = role.get('hair_size', 1024) // 1024
        self.hair_sheet = np.zeros((1024 * self.hk, 1024 * self.hk, 4))
        self.atlas = Atlas(role.get('atlas', 1024))
        T = np.concatenate([self.body.tris['Skin']])
        self.colliders = [cloth.collider('body', self.body.V, T)]
        self.objs = {}

    def log(self, m):
        print(f'[{self.name} {time.time() - T0:5.1f}s] {m}', flush=True)

    # -- cloth helpers -------------------------------------------------------------
    def leg_tube(self, name, side, top, hem, ease=0.012, flare=0.03, fold=0.012, folds=9, rows=80, cols=97, bend=0.05, frames=45, seed=0, **look):
        """One leg of a wrapped dhoti: gathered at the waist, falling to the hem."""
        B, d = self.body, (1 if side == 'Left' else -1)
        hip, knee, foot = self.J[side + 'UpLeg'], self.J[side + 'Leg'], self.J[side + 'Foot']
        z = np.linspace(top, hem, rows)
        a = np.linspace(0, 2 * np.pi, cols)[:-1]
        P = np.zeros((rows, cols - 1, 3))
        for i, zz in enumerate(z):
            if zz > knee[2]:
                t = np.clip((hip[2] - zz) / (hip[2] - knee[2]), 0, 1)
                c = core.lerp(hip, knee, t)
            else:
                c = core.lerp(knee, foot, (knee[2] - zz) / (knee[2] - foot[2]))
            c = np.array([c[0], c[1], zz])
            for j, an in enumerate(a):
                v = np.array([np.sin(an) * d, -np.cos(an), 0])
                hit = B.surface.ray(c, v, 0.4)
                r = hit[2] if hit else 0.12
                if v[0] * d < -1e-3:      # do not cross to the other leg
                    r = min(r, (c[0] * d + 0.004) / max(-v[0] * d, 1e-3))
                P[i, j] = [an, r, 0]
        R = P[..., 1]
        R = np.maximum(R, ndimage.gaussian_filter(ndimage.maximum_filter(R, (3, 5), mode=('nearest', 'wrap')), (2.5, 2), mode=('nearest', 'wrap')))
        rng = np.random.default_rng(seed + (d > 0))
        t = np.linspace(0, 1, rows)[:, None]
        wob = sum(rng.uniform(0.4, 1) * np.sin(a * f + rng.uniform(0, 6.3)) for f in (folds, folds + 3, folds * 2 - 1)) / 1.6
        # Held flat where the sash is wound over it, full below.
        full = smooth_(0.03, 0.18, t)
        R = R + 0.008 + (ease - 0.008) * full + flare * t ** 1.3 + fold * (0.06 + 0.09 * full + t) * wob[None, :]
        out = np.zeros((rows, cols - 1, 3))
        for i, zz in enumerate(z):
            t_ = np.clip((hip[2] - zz) / (hip[2] - knee[2]), 0, 1)
            c = core.lerp(hip, knee, t_) if zz > knee[2] else core.lerp(knee, foot, (knee[2] - zz) / (knee[2] - foot[2]))
            out[i] = np.stack([c[0] + np.sin(a) * d * R[i], c[1] - np.cos(a) * R[i], np.full(cols - 1, zz)], 1)
        if d < 0:
            out = out[:, ::-1]
            out = np.roll(out, 1, 1)
        s = cloth.Sheet(name, np.concatenate([out, out[:, :1]], 1), closed=True, covers=True)
        pin = np.zeros(s.P.shape[:2])
        pin[:3] = 1
        cloth.drape(s, pin, self.colliders, frames=frames, bend=bend)
        s.P = cloth.relax(s.P, True, 0.7)
        s.look = look
        self.sheets.append(s)
        self.as_collider(s)
        return s

    def skirt(self, name, top, hem, ease=0.010, flare=0.05, fold=0.014, folds=10, rows=100, cols=161, frames=45, bend=0.06, seed=3, front_y=0.0, **look):
        """A wrap round both legs, from the waist to the hem."""
        from scipy.spatial import ConvexHull
        B, J = self.body, self.J
        z = np.linspace(top, hem, rows)
        a = np.arange(cols - 1) / (cols - 1) * 2 * np.pi
        v = np.stack([np.sin(a), -np.cos(a)], 1)
        P0 = B.V[np.unique(B.tris['Skin'])]
        arm = B.W[np.unique(B.tris['Skin'])][:, [i for i, b in enumerate(B.bones) if 'Arm' in b or 'Hand' in b]].sum(1)
        P0 = P0[arm < 0.3]
        c = np.array([0, J['Hips'][1] + 0.005])
        R = np.zeros((rows, cols - 1))
        for i, zz in enumerate(z):
            for win in (0.018, 0.03, 0.05, 0.1):
                Q = P0[np.abs(P0[:, 2] - zz) < win][:, :2]
                if len(Q) > 24:
                    break
            H = Q[ConvexHull(Q).vertices]
            A, C = H, np.roll(H, -1, 0)
            e = C - A
            n = np.stack([e[:, 1], -e[:, 0]], 1)
            n /= np.linalg.norm(n, axis=1, keepdims=True)
            off = ((A - c) * n).sum(1)
            dn = v @ n.T
            with np.errstate(divide='ignore'):
                t = np.where(dn > 1e-6, off[None] / np.where(dn > 1e-6, dn, 1), 9)
            R[i] = t.min(1)
        # Cloth falls from the widest point above it.
        for i in range(1, rows):
            R[i] = np.maximum(R[i], R[i - 1] * 0.992)
        R = ndimage.gaussian_filter(R, (2, 2), mode=('nearest', 'wrap'))
        rng = np.random.default_rng(seed)
        t = np.linspace(0, 1, rows)[:, None]
        wob = sum(rng.uniform(0.4, 1) * np.sin(a * f + rng.uniform(0, 6.3)) for f in (folds, folds + 3, folds * 2 - 1)) / 1.6
        R = R + ease + flare * t ** 1.4 + fold * (0.1 + t) * wob[None]
        P = np.concatenate([c + v[None] * R[..., None], np.repeat(z[:, None, None], cols - 1, 1)], -1)
        s = cloth.Sheet(name, np.concatenate([P, P[:, :1]], 1), closed=True, covers=True, blur=4)
        pin = np.zeros(s.P.shape[:2])
        pin[:3] = 1
        cloth.drape(s, pin, self.colliders, frames=frames, bend=bend)
        s.P = cloth.relax(s.P, True, 0.7)
        s.look = look
        self.sheets.append(s)
        self.as_collider(s)
        return s

    def shell(self, name, phi, off=0.004, px=(512, 256), uvfn=None, relax=6, collide=True, **look):
        s = cloth.Shell(name, self.body, phi, off, relax=relax)
        s.look, s.px, s.uvfn = look, px, uvfn
        self.sheets.append(s)
        if collide:
            self.colliders.append(cloth.collider(name + '_c', s.V, s.F, 0.003))
        return s

    def torso_phi(self, bottom, neck_r=0.075, neck_drop=0.09, sleeve=0.35, back_drop=0.05, neck_y=0.0):
        """Region of a fitted top: above `bottom`, below a scooped neck, down
        the upper arm to `sleeve`."""
        J = self.J
        N = J['Neck']

        def phi(P):
            d = P[:, 2] - bottom
            f = P[:, 1] < N[1] + 0.01 + neck_y
            drop = np.where(f, neck_drop, back_drop)
            e = np.sqrt((P[:, 0] / neck_r) ** 2 + (np.minimum(P[:, 2] - (N[2] + 0.0), 0) / drop) ** 2) - 1
            d = np.minimum(d, np.where(P[:, 2] > N[2] - drop - 0.05, e * neck_r, 1))
            d = np.where(P[:, 2] > N[2] + 0.05, -1, d)
            for side, sd in (('Left', 1), ('Right', -1)):
                a, b = J[side + 'Arm'], J[side + 'ForeArm']
                ax = b - a
                L = np.linalg.norm(ax)
                t = ((P - a) @ ax) / L
                r = np.linalg.norm(P - a - (t / L)[:, None] * ax, axis=1)
                on = ((r < 0.10) & (t > 0.02)) | (np.abs(P[:, 0]) > np.abs(a[0]) + 0.09)
                on &= P[:, 0] * sd > np.abs(a[0]) * 0.8
                d = np.where(on, np.where(t > -0.01, sleeve * L - t, d), d)
            return d
        return phi

    def as_collider(self, s, thick=0.003):
        r, c = s.P.shape[:2]
        self.colliders.append(cloth.collider(s.name + '_c', s.P.reshape(-1, 3), cloth.grid_faces(r, c), thick))

    def arms(self, W, bones=('Arm', 'Hand')):
        return W[:, [i for i, b in enumerate(self.body.bones) if any(k in b for k in bones)]].sum(1)

    @property
    def torso(self):
        """The body without its arms, for things worn round it."""
        if self._torso is None:
            F = self.body.tris['Skin']
            self._torso = Surface(self.body.V, F[self.arms(self.body.W)[F].max(1) < 0.75])
        return self._torso

    _torso = None

    def front(self, x, z, extra=()):
        """The foremost y at (x, z) over the body and the sheets so far."""
        o = np.array([x, -1.0, z])
        best = 9.0
        for srf in [self.torso, *extra]:
            h = srf.ray(o, (0, 1, 0), 2)
            if h:
                best = min(best, h[0][1])
        if best > 8:                       # out over the shoulder joint
            h = self.body.surface.ray(o, (0, 1, 0), 2)
            best = h[0][1] if h else self.J['Neck'][1]
        return best

    def surfaces(self):
        for s in self.sheets:
            if getattr(s, '_srf', None) is None:
                s._srf = s.surface()
        return [s._srf for s in self.sheets]

    def pleats(self, name, x, ztop, zbot, w0, w1, n=7, depth=0.012, rows=70, cols=112, gap=0.008, frames=35, back=False, sweep=0.0, **look):
        """A fan of pressed pleats hanging from the waist, front or back."""
        srf = self.surfaces()
        z = np.linspace(ztop, zbot, rows)
        u = np.linspace(-0.5, 0.5, cols)
        P = np.zeros((rows, cols, 3))
        sgn = -1 if back else 1
        ys = []
        for zz in z:
            o = [self.front(x + dx, zz, srf) if not back else self.rear(x + dx, zz, srf) for dx in (-w0 / 3, 0, w0 / 3)]
            o = [v for v in o if abs(v) < 5]
            ys.append(min(o) if (o and not back) else (max(o) if o else np.nan))
        ys = np.array(ys)
        ok = np.isfinite(ys)
        ys = np.interp(z[::-1], z[ok][::-1], ys[ok][::-1])[::-1]
        ys = np.minimum.accumulate(ys) if not back else np.maximum.accumulate(ys)
        tri = 2 * np.abs(((u + 0.5) * n) % 1 - 0.5)
        for i in range(rows):
            t = i / (rows - 1)
            w = w0 + (w1 - w0) * t ** 0.9
            P[i, :, 0] = x + sweep * t * t + u * w
            P[i, :, 1] = ys[i] - sgn * (gap + depth * (0.35 + 0.65 * t) * (0.3 + tri))
            P[i, :, 2] = z[i] - 0.02 * t * np.abs(u) * 2
        if back:
            P = P[:, ::-1]
        s = cloth.Sheet(name, P, covers=False, blur=5)
        pin = np.zeros((rows, cols))
        pin[:4] = 1
        cloth.drape(s, pin, self.colliders, frames=frames, bend=0.6, stiff=25, gap=0.003)
        s.P = cloth.relax(s.P, False, 0.6)
        s.look = look
        self.sheets.append(s)
        self.as_collider(s)
        return s

    def rear(self, x, z, extra=()):
        o = np.array([x, 1.0, z])
        best = -9.0
        for srf in [self.torso, *extra]:
            h = srf.ray(o, (0, -1, 0), 2)
            if h:
                best = max(best, h[0][1])
        if best < -8:
            h = self.body.surface.ray(o, (0, -1, 0), 2)
            best = h[0][1] if h else self.J['Neck'][1]
        return best

    def waist_ring(self, z, n=64, gap=0.0, tilt=0.0, extra=()):
        """Points round the waist at height z over the body and given surfaces."""
        c = np.array([0, self.J['Hips'][1], z])
        a = np.arange(n) / n * 2 * np.pi
        out = []
        for an in a:
            v = np.array([np.sin(an), -np.cos(an), 0])
            o = c + v * 0.6
            o[2] = z - tilt * np.cos(an)
            best = None
            for srf in [self.torso, *extra]:
                h = srf.ray(o, -v, 0.7)
                if h and (best is None or h[2] < best):
                    best = h[2]
            r = 0.6 - (best if best is not None else 0.45)
            out.append(c * [1, 1, 0] + [0, 0, o[2]] + v * min(r, 0.34))
        P = np.array(out)
        rr = np.linalg.norm((P - c)[:, :2], axis=1)
        rs = ndimage.gaussian_filter1d(np.maximum(rr, ndimage.gaussian_filter1d(rr, 2, mode='wrap')), 1.2, mode='wrap') + gap
        P[:, :2] = c[:2] + (P - c)[:, :2] / rr[:, None] * rs[:, None]
        return P

    def sash(self, name, z0, z1, thick=0.012, rows=36, cols=145, extra=(), ridges=5, seed=2, **look):
        """A twisted cloth belt wound round the waist."""
        srf = self.surfaces() + list(extra)
        lo, hi = self.waist_ring(z0, cols - 1, extra=srf), self.waist_ring(z1, cols - 1, extra=srf)
        rng = np.random.default_rng(seed)
        t = np.linspace(0, 1, rows)[:, None]
        a = np.arange(cols - 1) / (cols - 1) * 2 * np.pi
        P = hi[None] * (1 - t[..., None]) + lo[None] * t[..., None]
        c = np.array([0, self.J['Hips'][1]])
        out = unit(P[..., :2] - c)
        bulge = np.sin(np.pi * np.clip(t, 0.0, 1)) ** 0.5
        ph = (t * ridges + 0.35 * np.sin(a * 2 + 1) + 0.2 * np.sin(a * 5 + rng.uniform(0, 6)) + a / (2 * np.pi)) * 2 * np.pi
        prof = thick * (bulge * 0.9 + 0.22 * np.sin(ph) * bulge)
        P[..., :2] += out * (prof + 0.002)[..., None]
        s = cloth.Sheet(name, np.concatenate([P, P[:, :1]], 1), closed=True, blur=4)
        s.look = look
        self.sheets.append(s)
        return s

    def strip(self, name, path, width, rows=90, cols=40, pleat=0.004, npleat=5, gap=0.008, pins=(), frames=40, normals=None, widths=None, sim=False, bend=0.3, blur=4, **look):
        """A long cloth laid along a path over the body, gathered in pleats.
        pins: [(t0, t1)] spans of the path held in place."""
        P = np.asarray(path, float)
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        x = np.linspace(0, d[-1], rows)
        C = np.stack([ndimage.gaussian_filter1d(np.interp(x, d, P[:, k]), rows / 40, mode='nearest') for k in range(3)], 1)
        T = unit(np.gradient(C, axis=0))
        srfs = [self.torso, *self.surfaces()]
        if normals is None:
            _, n, _, _ = self.body.surface.nearest(C, 0.5)
            n = np.stack([ndimage.gaussian_filter1d(n[:, k], rows / 14, mode='nearest') for k in range(3)], 1)
        else:
            nn = np.asarray(normals, float)
            n = np.stack([np.interp(x, d, nn[:, k]) for k in range(3)], 1)
        n = unit(n - T * (n * T).sum(1, keepdims=True))
        S = np.cross(n, T)
        u = np.linspace(-0.5, 0.5, cols)
        w = np.full(rows, width) if widths is None else width * np.interp(np.linspace(0, 1, rows), np.linspace(0, 1, len(widths)), widths)
        G = C[:, None] + S[:, None] * u[None, :, None] * w[:, None, None]
        # Wrap across the body: drop every point onto whatever lies below it.
        off = pleat * (0.5 + 0.5 * np.cos(u * npleat * 2 * np.pi))[None, :]
        for i in range(rows):
            for j in range(cols):
                o = G[i, j] + n[i] * 0.16
                best = None
                for srf in srfs:
                    h = srf.ray(o, -n[i], 0.30)
                    if h and (best is None or h[2] < best[2]):
                        best = h
                best = best or self.body.surface.ray(o, -n[i], 0.30)
                if best:
                    G[i, j] = best[0] + n[i] * max(gap, 0.018)
        dep = ((G - C[:, None]) * n[:, None]).sum(-1)
        # Over the shoulder the cloth lies on the slope of the neck, not on the jaw above it.
        level = np.median(dep[:, cols // 4:-(cols // 4)], 1, keepdims=True)
        dep = np.where(n[:, 2:3] > 0.35, np.clip(dep, level - 0.03, level + 0.022), dep)
        dep2 = np.maximum(dep, ndimage.gaussian_filter(ndimage.maximum_filter(dep, (3, 3)), (2.0, 2.0), mode='nearest'))
        G = C[:, None] + S[:, None] * u[None, :, None] * w[:, None, None] + n[:, None] * (dep2 + off)[..., None]
        s = cloth.Sheet(name, G, blur=blur, covers=True)
        if sim:
            pin = np.zeros((rows, cols))
            for a, b in pins:
                i = np.arange(rows) / (rows - 1)
                pin[(i >= a) & (i <= b)] = 1
            cloth.drape(s, pin, self.colliders, frames=frames, bend=bend, gap=0.004)
        s.P = cloth.relax(s.P, False, 0.7)
        s.look = look
        self.sheets.append(s)
        self.as_collider(s)
        return s

    def limb(self, a, b, t, n=28, gap=0.0):
        """Surface points round a limb between two joints, with its axis."""
        p, q = self.J[a], self.J[b]
        ax = unit(q - p)
        P = self.body.surface.around(core.lerp(p, q, t), ax, n, reach=0.2)
        c = P.mean(0)
        r = np.linalg.norm(P - c, axis=1)
        r = ndimage.gaussian_filter1d(np.minimum(r, np.median(r) * 1.3), 1.5, mode='wrap')
        return c + unit(P - c) * (r + gap)[:, None], ax

    def collar(self, front_drop, back_drop=0.02, half=0.075, n=64, gap=0.005, power=1.5, rise=0.0, surf=None):
        """A loop round the neck lying on the chest, lowest in front."""
        N = self.J['Neck']
        srfs = [self.body.surface, *(surf or [])]
        a = np.arange(n) / n * 2 * np.pi
        out = []
        for an in a:
            f = max(0.0, np.cos(an))
            bk = max(0.0, -np.cos(an))
            z = N[2] - 0.012 + rise - front_drop * f ** power - back_drop * bk ** power
            x = np.sin(an) * half * (1 + 0.25 * f)
            y = N[1] + 0.012 - np.cos(an) * half * 0.9
            c = np.array([x, y, z])
            v = unit(np.array([np.sin(an) * 0.6, -np.cos(an), 0.35]))
            best = None
            for srf in srfs:
                h = srf.ray(c + v * 0.25, -v, 0.4)
                if h and (best is None or h[2] < best[2]):
                    best = h
            if best is None:
                q, nn, _, _ = self.body.surface.nearest(c[None], 0.5)
                best = (q[0], nn[0], 0)
            out.append(best[0] + v * gap)
        P = np.array(out)
        P = np.stack([ndimage.gaussian_filter1d(P[:, k], 1.2, mode='wrap') for k in range(3)], 1)
        return P                     # starts at the front and runs to his left

    # -- assembly ---------------------------------------------------------------------
    def build(self):
        """Skin, cloth, gold and hair as Blender meshes bound to the skeleton."""
        B = self.body
        nb = B.bones
        body_srf = [s for s in self.sheets if s.covers]
        covered = self.covered(body_srf)
        self.draw_in(body_srf)
        self.log('skin texture')
        size = self.role.get('skin_size', 2048)
        col, nrm, rough = skin.paint(B, self.role['look'], size, min(size, 1024))
        F = np.concatenate([B.tris['Skin'], B.tris['Mouth']])
        U = np.concatenate([B.uvs['Skin'], B.uvs['Mouth']])
        keep = ~covered[F].all(1)
        F, U = F[keep], U[keep]
        mats = dict(
            skin=self.material('Skin', make_image('skin_color', to_srgb(col)), make_image('skin_normal', nrm * 0.5 + 0.5, False),
                       make_image('skin_orm', np.dstack([np.ones_like(rough), rough, np.zeros_like(rough)]), False)))
        zcut = self.J['Neck'][2] + 0.035
        # The head takes with it whatever the face moves: under the chin, and a little of the throat.
        moves = np.max([np.linalg.norm(sum(w * B.shapes[t] for t, w in v.items() if t in B.shapes), axis=1) for v in FACE.values()], axis=0) > 1e-5
        headF = (B.V[F][:, :, 2].min(1) > zcut) | moves[F].any(1)
        meshes = []
        for nm, m in (('Head', headF), ('Body', ~headF)):
            d = self.split(F[m], U[m])
            d.update(V=B.V[d['src']], N=B.N[d['src']], W=B.W[d['src']], mat='skin', name=nm)
            if nm == 'Head':
                d['shapes'] = {k: sum(w * B.shapes[s][d['src']] for s, w in v.items() if s in B.shapes) for k, v in FACE.items()}
            meshes.append(d)
        meshes.append(self.face_bits(mats))
        if self.sheets:
            meshes.append(self.cloth_mesh())
            mats['cloth'] = self.material('Cloth', *self.atlas.images('cloth'))
        if self.smith.pieces:
            g = self.smith.mesh(nb)
            g.update(mat='gold', name='Gold')
            mats['gold'] = self.material('Gold', vcol=True, rough=0.26, metal=1.0)
            meshes.append(g)
        self.lash_cards()
        h = self.groom.mesh()
        for a, b, bind in self.loose_hair:
            h['W'][a:b] = bind(h['V'][a:b], h['W'][a:b])
        im = make_image('hair_color', np.dstack([to_srgb(self.hair_sheet[..., :3]), self.hair_sheet[..., 3]]))
        mats['hair'] = self.material('Hair', im, alpha=True, rough=0.55)
        h.update(mat='hair', name='Hair')
        if self.hair_shapes is not None:
            h['shapes'] = self.hair_shapes(h)
        meshes.append(h)
        self.log('occlusion')
        self.occlude(meshes)
        self.meshes, self.mats = meshes, mats
        if any(c['kind'] == 'string' for c in self.soft.chains):
            self.chest()
        self.soft.rig(self.arm)
        for d in meshes:
            self.objs[d['name']] = self.to_blender(d, mats[d['mat']])
        self.log('  '.join(f"{d['name']} {len(d['F'])}" for d in meshes))
        self.far(col)

    def chest(self):
        """Points over the chest and the clothes on it, for bead strings to lie on."""
        N, H, s = self.J['Neck'], self.J['Hips'], self.body.s
        srfs = [self.torso, *[q.surface() for q in self.sheets if q.covers and (getattr(q, 'soft', None) or {}).get('kind') != 'shawl']]
        P, O = [], []
        for z in np.linspace(N[2] + 0.02 * s, H[2] + 0.10 * s, 14):
            for x in np.linspace(-0.13, 0.13, 9) * s:
                h = [q.ray(np.array([x, N[1] - 0.6, z]), (0, 1, 0), 0.7 + 0.05) for q in srfs]
                h = [k for k in h if k]
                if h:
                    k = min(h, key=lambda k: k[0][1])
                    n = unit(np.asarray(k[1], float))
                    if n[1] > 0:
                        n = -n
                    P.append(k[0]); O.append(n)
        self.soft.pad(np.array(P), self.body.weights_at(P), np.array(O))

    hair_shapes = None
    loose_hair = ()

    def hangs(self, a, kind, m, k, top, centre, **o):
        """The hair pushed since groom vertex `a` falls in chains."""
        g = self.groom
        V, W = np.concatenate(g.V)[a:], np.concatenate(g.W)[a:]
        bind = self.soft.fall(V, W, kind, m, k, top, centre, **o)
        self.loose_hair = [*self.loose_hair, (a, g.n, bind)]
        return bind

    def dangles(self, since, kind, top, k=1, bind=None):
        """The jewels made since piece `since` swing from height `top`."""
        P = self.smith.pieces[since:]
        nb = len(self.body.bones)
        W = []
        for p in P:
            if p['W'] is None:
                w = np.zeros((len(p['V']), nb))
                w[:, self.body.bones.index(p['bone'])] = 1
                p['W'] = w
            W.append(np.asarray(p['W']))
        V, W = np.concatenate([p['V'] for p in P]), np.concatenate(W)
        if bind is None:
            c = V[V[:, 2] < top].mean(0)
            bind = self.soft.fall(V, W, kind, 1, k, top, c)
        for p in P:
            p['W'] = bind(p['V'], np.array(p['W'], float))

    def draw_in(self, sheets):
        """The skin that stays under a hem, a finger's breadth thinner the higher
        it goes, so that a bending calf does not come through the cloth."""
        B = self.body
        ids = np.unique(B.tris['Skin'])
        ids = ids[self.arms(B.W)[ids] < 0.3]
        k = np.zeros(len(B.V))
        for s in sheets:
            if not getattr(s, 'closed', False) or s.P.shape[0] <= 20:
                continue
            z = s.P[..., 2].mean(1)
            lo, hi = min(z[0], z[-1]), max(z[0], z[-1])
            for i in ids:
                if lo < B.V[i, 2] < hi and inside(s.P[np.argmin(np.abs(z - B.V[i, 2])), :, :2], B.V[i, :2]):
                    k[i] = max(k[i], smooth_(lo + 0.015, lo + 0.10, B.V[i, 2]) * smooth_(hi, hi - 0.05, B.V[i, 2]))
        B.V = B.V - B.N * (0.015 * k)[:, None]

    def covered(self, sheets):
        """Skin vertices hidden well under a garment."""
        B = self.body
        c = np.zeros(len(B.V), bool)
        ids = np.unique(B.tris['Skin'])
        arm_of = self.arms(B.W)
        for s in sheets:
            srf = s.surface()
            for i in ids:
                if not c[i] and srf.ray(B.V[i] - B.N[i] * 0.002, B.N[i], 0.10):
                    c[i] = True
            # Everything within a skirt or a trouser leg, however loose it hangs.
            if getattr(s, 'closed', False) and s.P.shape[0] > 20:
                arm = self.arms(B.W)
                z = s.P[..., 2].mean(1)
                for i in ids:
                    if not c[i] and arm[i] < 0.3 and min(z[0], z[-1]) < B.V[i, 2] < max(z[0], z[-1]):
                        c[i] = inside(s.P[np.argmin(np.abs(z - B.V[i, 2])), :, :2], B.V[i, :2])
        # The feet and ankles step out from under any hem.
        c[(B.V[:, 2] < self.J['LeftFoot'][2] + 0.14) & (arm_of < 0.3)] = False
        # Leave a margin inside every hem.
        F = B.tris['Skin']
        for _ in range(3):
            bad = ~c[F].all(1)
            c[np.unique(F[bad])] = False
        return c

    @staticmethod
    def split(F, U):
        """Give every (vertex, uv) pair its own vertex."""
        key = np.c_[F.ravel(), np.round(U.reshape(-1, 2) * 16384).astype(int)]
        q, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        return dict(src=q[:, 0], UV=U.reshape(-1, 2)[first], F=inv.reshape(-1, 3))

    def face_bits(self, mats):
        """Eyes, teeth and tongue on one small sheet."""
        B = self.body
        n = 512
        sheet = np.zeros((n, n, 3))
        out = dict(V=[], UV=[], F=[], W=[], N=[])
        moved = {k: [] for k in [*FACE, 'tip']}
        o = 0

        def lay(V, F, N, UV, W, D):
            nonlocal o
            for k, v in (('V', V), ('UV', UV), ('F', np.asarray(F) + o), ('W', W), ('N', N)):
                out[k].append(v)
            for k in moved:
                moved[k].append(D[k])
            o += len(V)
        x, y, w = 0, 0, 320
        tex = B.textures['Eyes'][..., :3]
        f = tex.shape[0] / w
        zz = ndimage.zoom(ndimage.gaussian_filter(tex, (f * 0.4, f * 0.4, 0)), (1 / f, 1 / f, 1), order=1)[:w, :w]
        sheet[:w, :w] = core.to_linear(np.clip(self.iris(np.clip(zz, 0, 1)), 0, 1))
        F = B.tris['Eyes']
        d = self.split(F, np.clip(B.uvs['Eyes'] % 1.0001, 0.002, 0.998) * w / n)
        i = d['src']
        lay(B.V[i], d['F'], vertex_normals(B.V, F)[i], d['UV'], B.W[i], {k: sum(q * B.shapes[t][i] for t, q in FACE.get(k, {}).items() if t in B.shapes) + np.zeros((len(i), 3)) for k in moved})
        tiles = dict(Teeth=(320, 0, 192), Tongue=(320, 192, 128))
        for m, (x, y, w) in tiles.items():
            im = mouth.sheet_teeth(w) if m == 'Teeth' else mouth.sheet_tongue(w)
            sheet[y:y + w, x:x + w] = core.to_linear(im)[::-1]           # the sheet's first row is its foot
        for m, V, F, N, UV, W, D in mouth.parts(B, FACE, self.role.get('fangs', 0.0)):
            x, y, w = tiles[m]
            lay(V, F, N, np.clip(UV, 0.01, 0.99) * w / n + np.array([x, y]) / n, W, D)
        d = {k: np.concatenate(v) for k, v in out.items()}
        d['shapes'] = {k: np.concatenate(v) for k, v in moved.items()}
        d.update(mat='eyes', name='Eyes')
        mats['eyes'] = self.material('Eyes', make_image('eyes_color', to_srgb(sheet)), None, None, rough=0.12)
        return d

    def iris(self, im):
        """Tint the iris to the role (sRGB in, sRGB out)."""
        c = self.role['look'].get('iris')
        if c is None:
            return im
        h, w = im.shape[:2]
        sat = im.max(-1) - im.min(-1)
        lum = im.mean(-1)
        dark = smooth_(0.62, 0.40, lum)
        ringed = dark * (lum > 0.045)
        t = to_srgb(core.srgb(c))
        tint = t[None, None] * (lum / 0.22)[..., None]
        del sat, h, w
        # The white of the eye is not white: warm, a little grey, never bright.
        white = smooth_(0.45, 0.75, lum)[..., None]
        im = im * (1 - white) + im * np.array([0.90, 0.83, 0.78]) * self.role['look'].get('sclera', 1.0) * white
        return im * (1 - ringed[..., None] * 0.85) + np.clip(tint, 0, 1) * ringed[..., None] * 0.85

    def cloth_mesh(self):
        out = dict(V=[], UV=[], F=[], N=[], W=[])
        o, nb = 0, len(self.body.bones)
        later, done = [], {}
        # Tallest first packs the sheet best; shrink everything until it fits.
        self.sheets.sort(key=lambda s: -s.px[1])
        k = 1.0
        while not self.atlas.fits([(int(s.px[0] * k), int(s.px[1] * k)) for s in self.sheets]):
            k *= 0.96
        for s in self.sheets:
            s.px = (int(s.px[0] * k), int(s.px[1] * k))
        for s in self.sheets:
            if isinstance(s, cloth.Shell):
                d = s.finish(self.atlas, s.px, self.J['Spine2'])
                d['F'] = self.under(d)
                for k in ('V', 'UV', 'N', 'W'):
                    out[k].append(d[k])
                out['F'].append(d['F'] + o)
                o += len(d['V'])
                continue
            d = cloth.finish(s, self.atlas, s.px)
            rr, cc = d['shape']
            if s.follow:                       # lies on another garment and goes with it
                W = np.zeros((len(d['V']), nb), np.float32)
                later.append((o, d['V'], s.follow))
            elif s.W is not None:
                W = s.W(d['V'])
            else:
                W = self.body.weights_at(d['V'])
                if s.name == 'Shawl':        # below the shoulder it is the chest's, not the arm's
                    k = [i for i, b in enumerate(self.body.bones) if b.startswith(('LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'))]
                    lose = W[:, k] * smooth_(self.J['LeftArm'][2] + 0.05, self.J['LeftArm'][2] - 0.03, d['V'][:, 2])[:, None]
                    W[:, k] -= lose
                    W[:, self.body.bones.index('Spine2')] += lose.sum(1)
                W = W.reshape(rr, cc, -1)
                m = ('nearest', 'wrap') if s.closed else ('nearest', 'nearest')
                k = s.blur
                W = np.stack([ndimage.gaussian_filter(W[..., b], k, mode=m) if W[..., b].any() else W[..., b] for b in range(W.shape[2])], -1).reshape(rr * cc, -1)
                if s.soft:
                    W = self.soft.panel(d['V'], d['N'], W, (rr, cc), s.closed, s.soft)
                done[s.name] = (d['V'], W)
            f = d['F']
            f = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
            out['V'].append(d['V']); out['UV'].append(d['UV']); out['N'].append(d['N']); out['F'].append(f + o); out['W'].append(W)
            o += len(d['V'])
        d = {k: np.concatenate(v) for k, v in out.items()}
        from scipy.spatial import cKDTree
        for a, P, name in later:
            V, W = done[name]
            dist, i = cKDTree(V).query(P, k=4)
            w = 1 / np.maximum(dist, 1e-4)
            d['W'][a:a + len(P)] = (W[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1)
        d.update(mat='cloth', name='Cloth')
        return d

    def under(self, d):
        """The faces of a fitted garment, without those well under a draped one:
        moving, they would work their way out through it."""
        F = d['F']
        hid = np.zeros(len(d['V']), bool)
        for s in self.sheets:
            if isinstance(s, cloth.Shell) or not s.covers or s.closed:
                continue
            srf = s.surface()
            for i in np.nonzero(~hid)[0]:
                n = d['N'][i]
                hid[i] = any(srf.ray(d['V'][i] - n * 0.002, unit(n + v), 0.10) is not None for v in ([0, 0, 0], [0, -1.0, 0] if n[1] < 0.2 else [0, 1.0, 0]))
        for _ in range(1):
            hid[np.unique(F[~hid[F].all(1)])] = False
        return F[~hid[F].all(1)]

    def lash_cards(self):
        """Brows and lashes, off MakeHuman's cards, onto the hair sheet."""
        B = self.body
        S = self.hair_sheet
        for m, (x, y, w), scale in (('Eyebrows', (0, 0, 256), 'brow'), ('Eyelashes', (256, 0, 256), 'lash')):
            if m not in B.tris or (m == 'Eyebrows' and self.brows_grown):
                continue
            x, y, w = x * self.hk, y * self.hk, w * self.hk
            tex = B.textures[m]
            f = tex.shape[0] / w
            t = ndimage.zoom(ndimage.gaussian_filter(tex, (f * 0.35, f * 0.35, 0)), (1 / f, 1 / f, 1), order=1)[:w, :w]
            c = core.srgb(self.role['look'].get(scale, '#140c08'))
            S[y:y + w, x:x + w, :3] = c
            S[y:y + w, x:x + w, 3] = np.clip(t[..., 3] * self.role['look'].get(scale + '_w', 1.25), 0, 1)
            F, U = B.tris[m], np.clip(B.uvs[m], 0.004, 0.996) * w / S.shape[0] + np.array([x, y]) / S.shape[0]
            d = self.split(F, U)
            V = B.V[d['src']] + np.array([0, -0.0006, 0])
            N = np.tile([0, -1.0, 0.3], (len(V), 1)) + (V - B.O) * 4
            self.groom.push(V, d['UV'], unit(N), d['F'], B.W[d['src']])
            self.lash_src = getattr(self, 'lash_src', []) + [(self.groom.n - len(V), d['src'])]
        shapes_src = self.lash_src

        def shapes(h):
            out = {}
            for k, v in FACE.items():
                D = np.zeros_like(h['V'])
                for start, src in shapes_src:
                    D[start:start + len(src)] = sum(w * B.shapes[s][src] for s, w in v.items() if s in B.shapes)
                out[k] = D
            # Hair on the jaw and cheeks moves with the skin under it.
            T = B.tris['Skin']
            for a, b in self.on_skin + ([self.beard_range] if self.beard_range else []):
                _, _, _, I = B.surface.nearest(h['V'][a:b], 0.5)
                for k, v in FACE.items():
                    sk = sum(w * B.shapes[s] for s, w in v.items() if s in B.shapes)
                    out[k][a:b] = sk[T[I]].mean(1)
            return out
        self.hair_shapes = shapes

    beard_range = None
    brows_grown = False
    on_skin = []          # spans of hair that move with the face under them

    def occlude(self, meshes, rays=28):
        """Ambient occlusion per vertex, cast against the whole figure."""
        V, F, o = [], [], 0
        for d in meshes:
            if d['name'] in ('Hair', 'Eyes'):
                continue
            # The hands hang by the hips only in the rest pose: they cast nothing.
            low = self.arms(d['W'], ('ForeArm', 'Hand'))[d['F']].max(1) < 0.4
            V.append(d['V']); F.append(d['F'][low] + o); o += len(d['V'])
        hair = next((d for d in meshes if d['name'] == 'Hair'), None)
        srf = Surface(np.concatenate(V), np.concatenate(F))
        hs = Surface(hair['V'], hair['F'][::2]) if hair is not None and len(hair['F']) > 1500 else None
        rng = np.random.default_rng(1)
        D = unit(rng.normal(size=(rays, 3)))
        for d in meshes:
            ao = np.ones(len(d['V']))
            for i, (p, n) in enumerate(zip(d['V'], d['N'])):
                hits = tot = 0.0
                for v in D:
                    c = v @ n
                    if c < 0:
                        v, c = -v, -c
                    tot += c
                    q = p + n * 0.003 + v * 0.002
                    h = srf.tree.ray_cast(q, v, 0.05 if d['name'] == 'Eyes' else 0.22)
                    if h[0] is not None:
                        hits += c * (1 - h[3] / 0.22) ** 0.7
                    elif hs is not None and d['name'] != 'Hair':
                        h = hs.tree.ray_cast(q, v, 0.12)
                        if h[0] is not None:
                            hits += 0.55 * c * (1 - h[3] / 0.12)
                ao[i] = 1 - hits / max(tot, 1e-6)
            d['ao'] = np.clip(np.nan_to_num(ao, nan=1.0), {'Hair': 0.62, 'Cloth': 0.55, 'Eyes': 0.42}.get(d['name'], 0), 1)

    # -- Blender -----------------------------------------------------------------------
    def material(self, name, color=None, normal=None, orm=None, vcol=False, rough=0.6, metal=0.0, alpha=False):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nt = mat.node_tree
        bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        bs.inputs['Roughness'].default_value = rough
        bs.inputs['Metallic'].default_value = metal
        mat.use_backface_culling = name in ('Skin', 'Eyes')

        def tex(im):
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = im
            return t
        # Every vertex carries its occlusion (and gold its colour) in COLOR_0.
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        if color is not None:
            t = tex(color)
            mx = nt.nodes.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            mx.blend_type = 'MULTIPLY'
            mx.inputs['Factor'].default_value = 1.0
            nt.links.new(t.outputs['Color'], mx.inputs[6])
            nt.links.new(vc.outputs['Color'], mx.inputs[7])
            nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
            if alpha:
                nt.links.new(t.outputs['Alpha'], bs.inputs['Alpha'])
        else:
            nt.links.new(vc.outputs['Color'], bs.inputs['Base Color'])
        if normal is not None:
            nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(tex(normal).outputs['Color'], nm.inputs['Color'])
            nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
        if orm is not None:
            sp = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(tex(orm).outputs['Color'], sp.inputs['Color'])
            nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
            nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])
        return mat

    def to_blender(self, d, mat):
        V, F = d['V'], d['F']
        me = bpy.data.meshes.new(d['name'])
        me.from_pydata(V.tolist(), [], F.tolist())
        ob = bpy.data.objects.new(d['name'], me)
        bpy.context.scene.collection.objects.link(ob)
        loops = F.ravel()
        if 'UV' in d:
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', d['UV'][loops].astype(np.float32).ravel())
        c = d.get('C', np.ones((len(V), 3)))
        c = np.c_[c, np.ones(len(V))] if c.shape[1] == 3 else c.copy()
        if 'ao' in d:
            c[:, :3] *= (0.18 + 0.82 * d['ao'] ** 1.3)[:, None]
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', c.astype(np.float32).ravel())
        me.color_attributes.active_color = at
        me.materials.append(mat)
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.normals_split_custom_set_from_vertices(unit(d['N']).tolist())
        # Four strongest weights each.
        W = np.asarray(d['W'], float)
        order = np.argsort(-W, axis=1)[:, :4]
        top = np.take_along_axis(W, order, 1)
        top[top < 0.01] = 0
        top /= np.maximum(top.sum(1, keepdims=True), 1e-9)
        for b, name in enumerate(self.body.bones):
            m = (order == b) & (top > 0)
            if m.any():
                vg = ob.vertex_groups.new(name=name)
                for i in np.nonzero(m.any(1))[0]:
                    vg.add([int(i)], float(top[i][m[i]][0]), 'REPLACE')
        if d.get('shapes'):
            ob.shape_key_add(name='Basis')
            for k, D in d['shapes'].items():
                kb = ob.shape_key_add(name=k)
                kb.data.foreach_set('co', (V + D).ravel())
                kb.value = 0
        ob.parent = self.arm
        ob.modifiers.new('Armature', 'ARMATURE').object = self.arm
        return ob

    def far(self, skin_col, tris=6500):
        """One plain mesh with its colours on the vertices, for the distance."""
        V, F, C, W, N, o = [], [], [], [], [], 0
        quota = dict(Head=1200, Body=1300, Cloth=1500, Gold=1300)
        parts = []
        for d in self.meshes:
            if d['mat'] == 'gold':
                c = d['C'][:, :3]
            elif d['mat'] == 'skin':
                c = core.sample(skin_col, d['UV'])
            elif d['mat'] == 'cloth':
                c = core.sample(self.atlas.color, d['UV'])
            elif d['mat'] == 'eyes':
                continue
            else:
                c = np.tile(self.hair_mean, (len(d['V']), 1))
            c = c * (0.18 + 0.82 * d['ao'] ** 1.3)[:, None]
            fd = d['F']
            v = d['V']
            if d['name'] == 'Hair':
                fd, v = self.far_hair(d)
            parts.append(self.reduce(dict(V=v, F=fd, C=c, W=d['W']), quota.get(d['name'], 800) if d['name'] != 'Hair' else None))
        for p in parts:
            if p is None:
                continue
            V.append(p['V']); F.append(p['F'] + o); C.append(p['C']); W.append(p['W']); N.append(vertex_normals(p['V'], p['F']))
            o += len(p['V'])
        d = dict(V=np.concatenate(V), F=np.concatenate(F), C=np.concatenate(C), W=np.concatenate(W), N=np.concatenate(N), name='Far')
        m = self.material('Far', vcol=True, rough=0.62)
        m.use_backface_culling = False
        self.objs['Far'] = self.to_blender(d, m)
        self.log(f"far {len(d['F'])}")

    hair_cards = None       # (first vertex, cards, verts per card) spans

    def far_hair(self, d):
        """Every sixth ribbon, much wider."""
        keep = []
        V = d['V'].copy()
        for start, k, m in (self.hair_cards or []):
            for c in range(0, k, 6):
                a = start + c * m
                i = np.arange(a, a + m, 2)
                mid, h = (V[i] + V[i + 1]) / 2, (V[i + 1] - V[i]) / 2
                V[i], V[i + 1] = mid - h * 2.6, mid + h * 2.6
                keep.append((a, a + m))
        if not keep:
            return d['F'][:0], V
        lo = np.array([a for a, _ in keep])
        idx = np.searchsorted(lo, d['F'][:, 0], side='right') - 1
        ok = idx >= 0
        hi = np.array([b for _, b in keep])
        ok[ok] = d['F'][ok, 0] < hi[idx[ok]]
        return d['F'][ok], V

    def reduce(self, d, tris):
        V, F, C, W = d['V'], d['F'], d['C'], d['W']
        if len(F) == 0 or tris == 0:
            return None
        ids = np.unique(F)
        re = np.zeros(len(V), int)
        re[ids] = np.arange(len(ids))
        V, C, W, F = V[ids], C[ids], W[ids], re[F]
        if tris is None or len(F) <= tris:
            return dict(V=V, F=F, C=C, W=W)
        # Weld seams, collapse, then read colours and weights back.
        key = np.round(V / 1e-5).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        me = bpy.data.meshes.new('r')
        F2 = inv.ravel()[F]
        F2 = F2[(F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])]
        me.from_pydata(V[first].tolist(), [], F2.tolist())
        me.validate()
        ob = bpy.data.objects.new('r', me)
        bpy.context.scene.collection.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE')
        m.ratio = tris / len(F2)
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        V2 = np.array([v.co for v in ev.vertices])
        F3 = np.array([list(p.vertices)[:3] for p in ev.polygons])
        bpy.data.objects.remove(ob, do_unlink=True)
        from scipy.spatial import cKDTree
        dist, i = cKDTree(V).query(V2, k=4)
        w = 1 / np.maximum(dist, 1e-5)
        w /= w.sum(1, keepdims=True)
        return dict(V=V2, F=F3, C=(C[i] * w[..., None]).sum(1), W=(W[i] * w[..., None]).sum(1))

    def export(self, path):
        self.log(f'{len(self.soft.chains)} soft chains, {self.soft.n} bones')
        for o in list(bpy.data.objects):
            if o is not self.arm and o not in self.objs.values():
                bpy.data.objects.remove(o, do_unlink=True)
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=path, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=False,
            export_animations=True, export_animation_mode='ACTIONS', export_skins=True, export_morph=True, export_morph_normal=False,
            export_apply=False, export_yup=True, export_extras=True, export_texcoords=True, export_normals=True, export_tangents=False,
            export_materials='EXPORT', export_image_format='AUTO')
        self.log(f'wrote {path} ({os.path.getsize(path) // 1024} KB)')


def smooth_(a, b, x):
    return core.smooth(a, b, x)


def main(name, rig, out):
    import cast
    role = cast.ROLES[name]
    f = Figure(name, rig, role)
    f.log('dressing')
    role['dress'](f)
    f.build()
    f.export(out)


if __name__ == '__main__':
    main(*sys.argv[1:4])
