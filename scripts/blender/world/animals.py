"""The living creatures of the land: zebu cattle, spotted deer, goats,
elephants, peacocks, swans and birds on the wing. Each is sculpted as solid
lumps over its true proportions, melted into one skin, painted on the
vertices, and marked for the small rig the game moves in the vertex shader
(src/game/animals.js):

    uv0 = part / 16, weight of the first joint
    uv1 = weight of the second joint, mask (spots, or where a horn begins)

    python animals.py out.glb [names]

Measures are metres. f runs forward (-y in Blender), z up.
"""

import sys

import bpy
import numpy as np
from scipy.spatial import cKDTree

from model import unit, lerp, smooth, srgb
from core import vertex_normals
from parts import export
from beasts import Clay, thin, noise3, occlusion

PI = np.pi
LIGHT = 0.26   # share of the triangles kept by the light copies, for distance and phones
detail = 1.0
BODY, FL, FR, BL, BR, NECK, TAIL, EARL, EARR, HORN, WINGL, WINGR, TRUNK = range(13)


def P(f, x, z):
    return np.array([x, -f, z], float)


def spline(K, n):
    """Rows of keys resampled smoothly (Catmull-Rom)."""
    K = np.asarray(K, float)
    E = np.concatenate([[2 * K[0] - K[1]], K, [2 * K[-1] - K[-2]]])
    t = np.linspace(0, len(K) - 1 - 1e-9, n)
    i = t.astype(int)
    u = (t - i)[:, None]
    a, b, c, d = E[i], E[i + 1], E[i + 2], E[i + 3]
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)


def loft(clay, K, n=40, seg=28, side=(1, 0, 0), square=2.0):
    """A closed skin through sections (f, x, z, half width, half depth)."""
    S = spline(K, n)
    C = np.c_[S[:, 1], -S[:, 0], S[:, 2]]
    T = unit(np.gradient(C, axis=0))
    A = np.asarray(side, float) - T * (T @ np.asarray(side, float))[:, None]
    A = unit(A)
    B = np.cross(T, A)
    a = np.arange(seg) / seg * 2 * PI
    ca, sa = np.cos(a), np.sin(a)
    ca, sa = np.sign(ca) * np.abs(ca) ** (2 / square), np.sign(sa) * np.abs(sa) ** (2 / square)
    r = np.maximum(S[:, 3:5], 0.002)
    G = (C[:, None] + A[:, None] * (ca[None] * r[:, :1])[..., None] + B[:, None] * (sa[None] * r[:, 1:])[..., None]).reshape(-1, 3)
    F = []
    for i in range(n - 1):
        for j in range(seg):
            k = (j + 1) % seg
            F += [[i * seg + j, i * seg + k, (i + 1) * seg + k], [i * seg + j, (i + 1) * seg + k, (i + 1) * seg + j]]
    e = len(G)
    V = np.concatenate([G, [C[0], C[-1]]])
    o = (n - 1) * seg
    F += [[e, (j + 1) % seg, j] for j in range(seg)] + [[e + 1, o + j, o + (j + 1) % seg] for j in range(seg)]
    F = np.array(F)
    # Outward whichever way the frame turned.
    q = V[F]
    if (np.cross(q[:, 0], q[:, 1]) * q[:, 2]).sum() < 0:
        F = F[:, ::-1]
    clay.add(V, F)


def both(fn):
    for s in (1, -1):
        fn(s)


class Animal:
    def __init__(self, name):
        self.name = name
        self.V, self.F, self.C, self.R, self.n = [], [], [], [], 0
        self.rig = {}

    def add(self, V, F, C, part, w1=0.0, w2=0.0, mask=0.0):
        k = len(V)
        self.V.append(np.asarray(V)); self.F.append(np.asarray(F) + self.n); self.n += k
        self.C.append(np.broadcast_to(np.asarray(C, float), (k, 3)))
        b = lambda a: np.broadcast_to(np.asarray(a, float), (k,))
        self.R.append(np.c_[b(part), b(w1), b(w2), b(mask)])

    def bit(self, make, col, part, voxel=0.0, faces=0, **w):
        """A separate piece (horn, eye, hoof): made in its own clay."""
        c = Clay()
        make(c)
        V, F = (c.melt(voxel, 3) if voxel else (np.concatenate(c.V), np.concatenate(c.F)))
        if faces and len(F) > faces:
            V, F = thin(V, F, faces)
        if self.name == 'elephant' and part in (EARL, EARR):
            q = V[F] - V.mean(0)
            if (np.cross(q[:, 0], q[:, 1]) * q[:, 2]).sum() < 0:
                F = F[:, ::-1]
        if detail < 1 and len(F) > 60:
            V, F = thin(V, F, max(40, len(F) * detail))
        w = {k: (v(V) if callable(v) else v) for k, v in w.items()}
        self.add(V, F, col(V) if callable(col) else srgb(col), part, **w)

    def finish(self, mat, ao):
        V, F, C, R = np.concatenate(self.V), np.concatenate(self.F), np.concatenate(self.C), np.concatenate(self.R)
        N = vertex_normals(V, F)
        C = C * lerp(0.34, 1.0, occlusion(V, N, F, ao, 28)[:, None])
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(V.tolist(), [], F.tolist())
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.c_[R[:, 0] / 16, 1 - R[:, 1]][F.ravel()].astype(np.float32).ravel())
        me.uv_layers.new(name='Rig').data.foreach_set('uv', np.c_[R[:, 2], 1 - R[:, 3]][F.ravel()].astype(np.float32).ravel())
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[np.clip(C, 0, 1), np.ones(len(C))].astype(np.float32).ravel())
        me.color_attributes.active_color = at
        me.materials.append(mat)
        me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
        me.normals_split_custom_set_from_vertices(unit(N).tolist())
        ob = bpy.data.objects.new(self.name + ('' if detail == 1 else '_far'), me)
        for k, v in self.rig.items():
            ob[k] = v
        bpy.context.scene.collection.objects.link(ob)
        print(f'  {self.name} {len(F)} triangles', flush=True)


def fz(V):
    return -V[:, 1], V[:, 0], V[:, 2]


def quad_rig(V, front, hind, neck, head, tail=None):
    """Which joint each point of a four-legged skin follows, and how far.
    front, hind: (f of the leg, x, top z, elbow z, knee z, thickness); neck and
    head: two points (f, z) between which the turn is taken up."""
    f, x, z = fz(V)
    R = np.zeros((len(V), 4))
    for (lf, lx, top, low, knee, thick), a, b in ((front, FL, FR), (hind, BL, BR)):
        near = 1 - smooth(thick, thick * 1.7, np.abs(f - lf))
        inside = 1 - smooth(top - (top - low) * 0.35, top, z)
        out = smooth(0.0, lx * 0.5, np.abs(x)) if low > 0 else 1
        w = near * inside * np.where(z < low, 1, out)
        w = np.where(z < low * 0.96, np.where(near > 0.02, 1, 0), w)
        m = w > 1e-3
        R[m, 0] = np.where(x[m] > 0, a, b)
        R[m, 1] = w[m]
        k = 0.10 * top
        R[m, 2] = (1 - smooth(knee - k * 0.5, knee + k * 0.5, z))[m] * w[m]
    along = lambda a, b: np.clip(((f - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2), 0, 1)
    w = smooth(0, 1, along(*neck))
    m = (w > 1e-3) & (R[:, 1] < 1e-3) & (f > neck[0][0] - 0.05)
    R[m, 0] = NECK
    R[m, 1] = w[m]
    R[m, 2] = smooth(0, 1, along(*head))[m]
    if tail:
        tf, tz = tail
        m = (f < tf) & (R[:, 1] < 1e-3) & (z < tz + 0.1)
        R[m, 0] = TAIL
        R[m, 1] = smooth(tz, tz * 0.55, z)[m]
    return R


def eyes(a, f, x, z, r, ring='#1c120c', col='#120a06'):
    def one(s):
        a.bit(lambda c: c.ball(P(f, s * x, z), (r * 0.7, r, r)), col, NECK, faces=90, w1=1, w2=1, mask=0.55)
        # Lids, a little wider and set back.
        a.bit(lambda c: c.ball(P(f, s * (x - r * 0.30), z + r * 0.12), (r * 0.72, r * 1.42, r * 1.25)), ring, NECK, faces=90, w1=1, w2=1)
    both(one)


def hoof(a, f, x, r, h, part, col='#2a211b'):
    """Two toes."""
    for s in (1, -1):
        a.bit(lambda c: loft(c, [(f - r * .1, x + s * r * .42, h, r * .44, r * .7), (f + r * .1, x + s * r * .46, h * .5, r * .50, r * .9), (f + r * .3, x + s * r * .48, 0, r * .52, r * 1.1)], 5, 10), col, part, w1=1, w2=1)


def leaf_ear(c, s, root, tip, wide, thick=0.010, droop=0.0):
    r, t = np.asarray(root, float), np.asarray(tip, float)
    m = (r + t) / 2 + np.array([0, 0, droop])
    K = [(*r, thick * 1.3, wide * .45), (*(r * .7 + m * .3), thick * 1.4, wide * .8), (*m, thick, wide), (*(m * .4 + t * .6), thick * .8, wide * .72), (*t, thick * .5, wide * .08)]
    K = [(k[0], s * k[1], *k[2:]) for k in K]
    loft(c, K, 14, 12, side=(0, 0.35, 1))


# -- cattle --------------------------------------------------------------------------------------

def cow(mat):
    a = Animal('cow')
    c = Clay()
    loft(c, [(-.83, 0, 1.13, .07, .09), (-.77, 0, 1.12, .17, .19), (-.62, 0, 1.08, .25, .28), (-.40, 0, 1.03, .275, .32), (-.10, 0, .97, .315, .355), (.18, 0, .97, .30, .36), (.42, 0, 1.00, .235, .35), (.60, 0, 1.05, .165, .30), (.74, 0, 1.12, .10, .19)], 60, 32, square=2.25)
    loft(c, [(.72, 0, 1.27, .03, .03), (.58, 0, 1.33, .070, .07), (.44, 0, 1.40, .098, .115), (.30, 0, 1.425, .098, .135), (.17, 0, 1.36, .085, .10), (.02, 0, 1.28, .06, .05), (-.10, 0, 1.26, .03, .02)], 24, 18)  # the hump
    both(lambda s: c.ball(P(-.60, s * .165, 1.245), (.05, .07, .045)))                              # hook bones
    both(lambda s: c.ball(P(-.80, s * .10, 1.17), (.04, .045, .045)))
    loft(c, [(.40, 0, 1.12, .15, .25), (.62, 0, 1.20, .115, .215), (.80, 0, 1.30, .088, .165), (.97, 0, 1.40, .078, .125), (1.06, 0, 1.44, .07, .09)], 30, 24)
    # Head: broad brow, long straight nose, square muzzle.
    loft(c, [(1.00, 0, 1.485, .075, .075), (1.06, 0, 1.45, .098, .105), (1.13, 0, 1.40, .100, .118), (1.21, 0, 1.33, .078, .100), (1.30, 0, 1.25, .060, .078), (1.38, 0, 1.18, .062, .070), (1.43, 0, 1.135, .056, .055)], 40, 26, square=2.5)
    both(lambda s: c.ball(P(1.10, s * .075, 1.425), (.035, .045, .03)))                             # brow over the eye
    both(lambda s: c.ball(P(1.08, s * .058, 1.33), (.03, .075, .065)))                              # cheek
    both(lambda s: c.ball(P(1.425, s * .036, 1.175), (.022, .022, .018)))                           # nostril wing
    loft(c, [(1.06, 0, 1.275, .035, .04), (1.22, 0, 1.17, .032, .035), (1.36, 0, 1.095, .038, .026), (1.40, 0, 1.085, .03, .02)], 16, 14)  # jaw
    # Dewlap: a hanging fold from the chin to between the legs.
    loft(c, [(1.06, 0, 1.25, .012, .05), (.96, 0, 1.12, .014, .10), (.86, 0, .97, .017, .13), (.74, 0, .82, .022, .15), (.60, 0, .70, .035, .13), (.44, 0, .63, .05, .07)], 26, 14)

    def front(s):
        loft(c, [(.44, s * .13, 1.18, .055, .15), (.47, s * .175, 1.0, .075, .15), (.46, s * .175, .82, .068, .11), (.435, s * .16, .68, .055, .075), (.44, s * .15, .54, .045, .056), (.45, s * .148, .42, .044, .050), (.445, s * .147, .36, .034, .040), (.44, s * .147, .22, .027, .032), (.44, s * .147, .125, .036, .040), (.455, s * .147, .075, .032, .036), (.47, s * .147, .04, .036, .042)], 50, 18)

    def hind(s):
        loft(c, [(-.56, s * .13, 1.16, .07, .16), (-.57, s * .165, 1.0, .095, .205), (-.55, s * .17, .85, .088, .17), (-.56, s * .16, .71, .065, .115), (-.63, s * .145, .60, .046, .066), (-.70, s * .138, .50, .040, .055), (-.705, s * .136, .44, .038, .046), (-.685, s * .135, .30, .029, .034), (-.665, s * .135, .135, .037, .040), (-.645, s * .135, .08, .033, .036), (-.63, s * .135, .04, .036, .042)], 54, 18)
    both(front); both(hind)
    c.ball(P(-.42, 0, .70), (.10, .14, .09))
    both(lambda s: [c.ball(P(f, s * .05, .615), (.014, .014, .03)) for f in (-.38, -.47)])
    V, F = c.melt(0.011, 5)
    V, F = thin(V, F, 7600 * detail)
    f, x, z = fz(V)
    # Skin folds on the neck and dewlap, ribs faint under the hide.
    N = vertex_normals(V, F)
    lap = (1 - smooth(.03, .10, np.abs(x))) * smooth(1.1, .95, z) * smooth(.45, .62, f)
    V = V + N * (lap * .008 * np.sin(f * 60 + z * 25))[:, None]
    ribs = smooth(-.35, -.2, f) * smooth(.4, .2, f) * smooth(.78, .9, z) * smooth(1.24, 1.12, z)
    V = V + N * (ribs * .0035 * np.sin(f * 62 + z * 7))[:, None]
    R = quad_rig(V, (.45, .15, 1.0, .72, .42, .17), (-.62, .14, 1.02, .70, .48, .22), ((.45, 1.05), (.92, 1.36)), ((.95, 1.42), (1.08, 1.38)))
    n = noise3(V, 5, 3)
    white, cream, grey = srgb('#e4dccd'), srgb('#cdbfa8'), srgb('#7d7468')
    C = lerp(cream, white, smooth(-.5, .5, n + (z - .9))[:, None])
    dusk = np.clip(smooth(1.30, 1.5, z) * smooth(.5, .3, np.abs(f - .3)) * .7 + smooth(.9, 1.25, f) * .20 + smooth(.60, .35, z) * .16 + smooth(.4, .6, f) * smooth(.95, .75, z) * .16, 0, 1)
    C = lerp(C, grey, dusk[:, None])
    muz = smooth(1.345, 1.40, f)
    C = lerp(C, srgb('#4a3a36'), (muz * .92)[:, None])
    ud = (np.linalg.norm((V - P(-.42, 0, .66)) / [.12, .17, .11], axis=1) < 1.05) & (z < .74)
    C = np.where(ud[:, None], srgb('#d9a896'), C)
    C = lerp(C, srgb('#3a2e28'), (smooth(.11, .06, z) * .7)[:, None])
    nos = np.min([np.linalg.norm(V - P(1.44, s * .036, 1.17), axis=1) for s in (1, -1)], 0)
    C = lerp(C, srgb('#150d0b'), smooth(.024, .012, nos)[:, None])
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2])
    both(lambda s: [hoof(a, .475, s * .147, .042, .055, FL if s > 0 else FR), hoof(a, -.625, s * .135, .042, .055, BL if s > 0 else BR)])
    eyes(a, 1.125, .092, 1.402, .020, ring='#2a1f1a')
    # Ears: long, drooping, pink within.
    both(lambda s: a.bit(lambda c: leaf_ear(c, s, (1.035, .080, 1.44), (.985, .275, 1.29), .058, .009, .02), lambda V: lerp(srgb('#e9dcc8'), srgb('#d3a590'), (smooth(-1.0, -1.03, V[:, 1]) * .5)[:, None]), EARL if s > 0 else EARR, 0.006, 260, w1=1, w2=1))
    # Lyre horns.
    both(lambda s: a.bit(lambda c: loft(c, [(1.035, s * .055, 1.50, .027, .029), (1.02, s * .115, 1.565, .025, .026), (1.00, s * .16, 1.63, .021, .021), (1.00, s * .168, 1.69, .015, .015), (1.02, s * .15, 1.745, .008, .008), (1.03, s * .14, 1.77, .002, .002)], 18, 10),
                          lambda V: lerp(srgb('#8f7f68'), srgb('#1d1613'), smooth(1.60, 1.73, V[:, 2])[:, None]), HORN, w1=1, w2=1, mask=lambda V: smooth(1.49, 1.77, V[:, 2])))
    # Tail with its dark switch.
    a.bit(lambda c: loft(c, [(-.80, 0, 1.24, .030, .030), (-.855, 0, 1.17, .024, .024), (-.875, 0, 1.0, .017, .017), (-.865, 0, .78, .013, .013), (-.855, 0, .62, .020, .020), (-.85, 0, .50, .036, .036), (-.845, 0, .38, .024, .024), (-.84, 0, .32, .003, .003)], 26, 9),
          lambda V: lerp(srgb('#3a2c24'), srgb('#e6d8c2'), smooth(.60, .68, V[:, 2])[:, None]), TAIL, w1=lambda V: smooth(1.24, .45, V[:, 2]))
    # A rope of bells, for the beasts of the city.
    a.rig = dict(front=[.45, 1.02, .42], hind=[-.60, 1.04, .47], neck=[.50, 1.12], head=[1.00, 1.42], tail=[-.80, 1.22], ear=[.080, 1.035, 1.44], horn=[.055, 1.035, 1.50])
    a.finish(mat, .45)


# -- deer and goats ---------------------------------------------------------------------------------

def deer(mat):
    a = Animal('deer')
    c = Clay()
    loft(c, [(-.49, 0, .80, .035, .05), (-.45, 0, .79, .085, .11), (-.35, 0, .76, .125, .155), (-.18, 0, .71, .138, .165), (.02, 0, .68, .148, .180), (.18, 0, .685, .138, .180), (.30, 0, .715, .105, .155), (.385, 0, .76, .06, .10)], 46, 26, square=2.15)
    loft(c, [(-.06, 0, .70, .05, .09), (.10, 0, .735, .10, .140), (.25, 0, .785, .088, .150), (.375, 0, .88, .064, .108), (.455, 0, 1.0, .049, .072), (.51, 0, 1.13, .043, .058), (.55, 0, 1.20, .04, .045)], 26, 20)
    loft(c, [(.505, 0, 1.245, .036, .036), (.55, 0, 1.235, .052, .054), (.60, 0, 1.21, .050, .056), (.66, 0, 1.17, .034, .042), (.73, 0, 1.125, .024, .030), (.775, 0, 1.098, .022, .024), (.79, 0, 1.09, .014, .014)], 30, 20, square=2.2)
    both(lambda s: c.ball(P(.575, s * .036, 1.232), (.016, .026, .014)))
    loft(c, [(.56, 0, 1.165, .02, .02), (.66, 0, 1.115, .017, .017), (.75, 0, 1.078, .014, .012)], 12, 10)

    def front(s):
        loft(c, [(.25, s * .06, .80, .03, .08), (.28, s * .085, .68, .038, .075), (.27, s * .085, .58, .032, .05), (.25, s * .078, .50, .024, .032), (.255, s * .073, .38, .019, .023), (.26, s * .072, .31, .020, .023), (.255, s * .072, .26, .0135, .016), (.255, s * .072, .12, .0115, .013), (.255, s * .072, .075, .016, .018), (.268, s * .072, .04, .014, .016), (.275, s * .072, .02, .015, .018)], 40, 14)

    def hind(s):
        loft(c, [(-.32, s * .06, .80, .035, .085), (-.33, s * .085, .69, .052, .11), (-.31, s * .088, .60, .047, .088), (-.32, s * .083, .51, .034, .056), (-.375, s * .075, .43, .023, .032), (-.425, s * .071, .36, .019, .025), (-.425, s * .07, .32, .017, .021), (-.405, s * .07, .20, .013, .015), (-.39, s * .07, .085, .017, .018), (-.375, s * .07, .045, .015, .016), (-.367, s * .07, .02, .015, .018)], 44, 14)
    both(front); both(hind)
    V, F = c.melt(0.0062, 4)
    V, F = thin(V, F, 5200 * detail)
    f, x, z = fz(V)
    R = quad_rig(V, (.265, .075, .68, .50, .31, .085), (-.36, .073, .70, .50, .36, .12), ((.27, .74), (.49, 1.10)), ((.50, 1.18), (.575, 1.17)))
    n = noise3(V, 11, 5)
    C = lerp(srgb('#a87c56'), srgb('#825c3c'), smooth(-.4, .6, n * .5 + (z - .70) * 3)[:, None])
    under = np.clip(smooth(.60, .53, z) * (np.abs(f) < .5) * smooth(.40, .56, z + smooth(.05, .02, np.abs(x)) * .3) + smooth(.045, .02, np.abs(x)) * smooth(.52, .56, z) * smooth(.66, .6, z) + smooth(.05, .02, np.abs(x)) * smooth(.36, .5, f) * smooth(1.12, 1.0, z) * smooth(-.05, .05, f - z * .5 + .0), 0, 1)
    C = lerp(C, srgb('#ecdcc2'), (under * .85)[:, None])
    C = lerp(C, srgb('#5a3018'), (smooth(.04, .015, np.abs(x)) * smooth(.80, .86, z + (f > .25) * -9) * .7)[:, None])
    C = lerp(C, srgb('#6b4024'), (smooth(.55, .60, f) * smooth(1.17, 1.2, z) * .4)[:, None])
    C = lerp(C, srgb('#e9dac4'), (smooth(1.12, 1.08, z) * smooth(.55, .6, f))[:, None] * .8)
    C = lerp(C, srgb('#17100c'), smooth(.768, .778, f)[:, None])
    spots = smooth(.60, .66, z) * smooth(.90, .82, z) * smooth(-.50, -.44, f) * smooth(.40, .30, f) * smooth(.03, .06, np.abs(x))
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2], np.where(R[:, 0] == NECK, spots * (R[:, 1] < .5), spots) * .5)
    both(lambda s: [hoof(a, .28, s * .072, .017, .028, FL if s > 0 else FR), hoof(a, -.362, s * .07, .017, .028, BL if s > 0 else BR)])
    eyes(a, .588, .049, 1.215, .0135, ring='#2a1a10')
    both(lambda s: a.bit(lambda c: leaf_ear(c, s, (.525, .036, 1.25), (.475, .145, 1.315), .034, .005, .012), lambda V: lerp(srgb('#9a5c30'), srgb('#e8cdb4'), (smooth(-.50, -.52, V[:, 1]) * .8)[:, None]), EARL if s > 0 else EARR, 0.0035, 200, w1=1, w2=1))

    def antler(s):
        c1 = [(.535, s * .026, 1.27, .012, .012), (.50, s * .06, 1.34, .011, .011), (.44, s * .13, 1.45, .010, .010), (.41, s * .185, 1.58, .009, .009), (.44, s * .20, 1.72, .007, .007), (.49, s * .185, 1.82, .002, .002)]
        tine = [(.505, s * .055, 1.33, .010, .010), (.57, s * .07, 1.375, .008, .008), (.615, s * .065, 1.44, .002, .002)]
        fork = [(.415, s * .188, 1.60, .008, .008), (.37, s * .20, 1.67, .006, .006), (.35, s * .185, 1.75, .002, .002)]
        a.bit(lambda c: [loft(c, c1, 18, 8), loft(c, tine, 8, 7), loft(c, fork, 8, 7)], lambda V: lerp(srgb('#5a4230'), srgb('#cbb491'), smooth(1.4, 1.8, V[:, 2])[:, None]), HORN, w1=1, w2=1, mask=lambda V: smooth(1.26, 1.82, V[:, 2]))
    both(antler)
    a.bit(lambda c: loft(c, [(-.47, 0, .84, .016, .012), (-.515, 0, .80, .026, .012), (-.53, 0, .73, .026, .011), (-.525, 0, .65, .012, .007), (-.52, 0, .62, .002, .002)], 12, 10),
          lambda V: lerp(srgb('#f2e8d8'), srgb('#7a4420'), (smooth(.50, .53, -V[:, 1] * -1) * 1.0)[:, None]), TAIL, w1=lambda V: smooth(.84, .70, V[:, 2]))
    a.rig = dict(front=[.265, .70, .31], hind=[-.34, .72, .37], neck=[.30, .79], head=[.525, 1.19], tail=[-.47, .84], ear=[.036, .525, 1.25], horn=[.026, .535, 1.27])
    a.finish(mat, .25)


def goat(mat):
    a = Animal('goat')
    c = Clay()
    loft(c, [(-.44, 0, .63, .03, .05), (-.40, 0, .62, .085, .10), (-.30, 0, .59, .13, .145), (-.12, 0, .55, .155, .165), (.06, 0, .54, .155, .170), (.20, 0, .56, .125, .165), (.31, 0, .60, .08, .125), (.37, 0, .63, .04, .07)], 42, 24, square=2.2)
    loft(c, [(-.04, 0, .56, .05, .08), (.10, 0, .60, .10, .125), (.23, 0, .665, .086, .118), (.33, 0, .75, .064, .090), (.42, 0, .85, .048, .066), (.47, 0, .92, .042, .05)], 22, 18)
    loft(c, [(.43, 0, .955, .034, .036), (.475, 0, .945, .050, .052), (.52, 0, .92, .046, .054), (.58, 0, .875, .034, .042), (.635, 0, .835, .029, .033), (.665, 0, .812, .024, .022)], 26, 18, square=2.3)
    loft(c, [(.49, 0, .875, .018, .02), (.57, 0, .825, .017, .017), (.64, 0, .79, .016, .012)], 10, 10)

    def front(s):
        loft(c, [(.22, s * .07, .66, .035, .07), (.24, s * .09, .55, .040, .065), (.23, s * .09, .45, .033, .045), (.22, s * .085, .36, .024, .029), (.225, s * .083, .265, .023, .025), (.222, s * .083, .22, .016, .018), (.222, s * .083, .10, .014, .016), (.225, s * .083, .065, .018, .020), (.235, s * .083, .02, .017, .02)], 36, 14)

    def hind(s):
        loft(c, [(-.28, s * .07, .66, .04, .08), (-.29, s * .09, .56, .055, .10), (-.27, s * .09, .48, .047, .078), (-.29, s * .085, .40, .033, .047), (-.345, s * .08, .33, .022, .029), (-.365, s * .078, .275, .020, .024), (-.35, s * .078, .16, .015, .017), (-.34, s * .078, .07, .019, .020), (-.328, s * .078, .02, .017, .02)], 40, 14)
    both(front); both(hind)
    V, F = c.melt(0.0062, 3)
    V, F = thin(V, F, 4200 * detail)
    f, x, z = fz(V)
    N = vertex_normals(V, F)
    hair = smooth(.35, .45, z) * smooth(.55, .4, f)
    V = V + N * (hair * .006 * noise3(V * [1, 1, .35], 45, 4))[:, None]
    R = quad_rig(V, (.23, .085, .56, .40, .265, .075), (-.31, .08, .58, .40, .28, .10), ((.24, .63), (.43, .84)), ((.43, .91), (.49, .90)))
    n = noise3(V, 7, 9)
    C = lerp(srgb('#d8c8ae'), srgb('#f0e6d4'), smooth(-.4, .4, n)[:, None])
    C = lerp(C, srgb('#5a4232'), (np.clip(smooth(.03, .0, np.abs(x)) * smooth(.6, .7, z), 0, 1) * .6)[:, None])
    C = lerp(C, srgb('#4a3426'), (smooth(.30, .16, z) * .6)[:, None])
    C = lerp(C, srgb('#6a5648'), smooth(.65, .665, f)[:, None])
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2])
    both(lambda s: [hoof(a, .235, s * .083, .020, .03, FL if s > 0 else FR), hoof(a, -.325, s * .078, .020, .03, BL if s > 0 else BR)])
    eyes(a, .508, .046, .932, .0125, ring='#3a2a20', col='#4a2e12')
    both(lambda s: a.bit(lambda c: leaf_ear(c, s, (.445, .034, .955), (.47, .115, .80), .030, .005, .015), '#a08468', EARL if s > 0 else EARR, 0.0035, 180, w1=1, w2=1))
    both(lambda s: a.bit(lambda c: loft(c, [(.455, s * .020, .985, .014, .017), (.42, s * .03, 1.06, .013, .016), (.35, s * .045, 1.11, .010, .012), (.28, s * .065, 1.10, .006, .007), (.245, s * .08, 1.06, .002, .002)], 14, 8), lambda V: lerp(srgb('#7a6a58'), srgb('#2c2420'), smooth(-.42, -.28, V[:, 1])[:, None]), HORN, w1=1, w2=1, mask=lambda V: smooth(-.455, -.245, V[:, 1])))
    a.bit(lambda c: loft(c, [(.60, 0, .80, .010, .016), (.595, 0, .75, .013, .018), (.585, 0, .69, .002, .002)], 8, 8), '#b8a488', NECK, w1=1, w2=1)
    a.bit(lambda c: loft(c, [(-.42, 0, .68, .018, .014), (-.46, 0, .72, .022, .013), (-.49, 0, .74, .003, .003)], 8, 8), '#7a604a', TAIL, w1=.5)
    a.rig = dict(front=[.23, .58, .265], hind=[-.29, .60, .28], neck=[.27, .68], head=[.45, .91], tail=[-.42, .68], ear=[.034, .445, .955], horn=[.020, .455, .985])
    a.finish(mat, .22)


# -- the elephant -------------------------------------------------------------------------------------

def elephant(mat):
    a = Animal('elephant')
    c = Clay()
    loft(c, [(-1.42, 0, 1.75, .18, .30), (-1.32, 0, 1.74, .42, .54), (-1.00, 0, 1.79, .60, .73), (-.50, 0, 1.83, .72, .84), (.05, 0, 1.83, .76, .88), (.50, 0, 1.80, .67, .79), (.85, 0, 1.86, .50, .62), (1.10, 0, 1.94, .36, .44)], 60, 36, square=2.3)
    # Head: twin domes, deep cheeks.
    c.ball(P(1.42, 0, 2.20), (.42, .46, .50))
    both(lambda s: c.ball(P(1.40, s * .19, 2.56), (.24, .29, .22)))
    both(lambda s: c.ball(P(1.52, s * .24, 1.98), (.20, .30, .28)))
    both(lambda s: c.ball(P(1.68, s * .245, 2.22), (.10, .12, .11)))
    loft(c, [(1.45, 0, 1.74, .16, .14), (1.62, 0, 1.62, .11, .10), (1.76, 0, 1.55, .045, .05)], 14, 14)
    loft(c, [(1.55, 0, 2.18, .30, .30), (1.80, 0, 1.98, .235, .225), (1.95, 0, 1.70, .185, .175), (2.01, 0, 1.38, .15, .14), (2.02, 0, 1.05, .125, .115), (2.00, 0, .72, .10, .092), (2.03, 0, .44, .078, .072), (2.13, 0, .27, .064, .058), (2.22, 0, .22, .052, .042)], 60, 22)

    def leg(s, f0, top, wide):
        loft(c, [(f0 - .02, s * .36, top, .20, wide), (f0, s * .42, 1.30, .225, wide * .86), (f0 + .02, s * .42, 1.0, .195, wide * .66), (f0 + .02, s * .42, .72, .175, .21), (f0, s * .42, .45, .165, .185), (f0, s * .42, .20, .175, .195), (f0 + .015, s * .42, .05, .195, .22), (f0 + .015, s * .42, .0, .19, .215)], 44, 22)
    both(lambda s: leg(s, .62, 1.75, .36)); both(lambda s: leg(s, -.92, 1.75, .44))
    V, F = c.melt(0.026, 5)
    V, F = thin(V, F, 9000 * detail)
    f, x, z = fz(V)
    N = vertex_normals(V, F)
    rings = smooth(1.75, 1.95, f) * smooth(2.0, 1.6, z)
    V = V + N * (rings * .006 * np.sin(z * 58))[:, None]
    V = V + N * (.007 * noise3(V, 14, 8, 3))[:, None]
    R = quad_rig(V, (.63, .42, 1.45, 1.10, .62, .34), (-.91, .42, 1.45, 1.10, .60, .38), ((.85, 1.85), (1.22, 2.05)), ((1.0, 2.0), (1.3, 2.1)))
    tr = smooth(1.98, .30, z) * smooth(1.66, 1.80, f + smooth(1.7, 1.3, z) * .3)
    m = tr > 1e-3
    R[m, 0] = TRUNK; R[m, 1] = 1; R[m, 2] = tr[m]
    n = noise3(V, 4, 3)
    C = lerp(srgb('#6d6660'), srgb('#8b837a'), smooth(-.5, .5, n)[:, None])
    fine = noise3(V, 26, 6, 2)
    C = C * lerp(.80, 1.08, smooth(-.5, .4, fine)[:, None])
    pink = np.clip(smooth(1.6, 2.0, f) * smooth(-.1, .5, noise3(V, 9, 12)) * .6, 0, 1)
    C = lerp(C, srgb('#b48c7c'), pink[:, None])
    C = lerp(C, srgb('#8a6a4a'), (smooth(.9, .1, z) * .35)[:, None])
    toes = (z < .10) & (z > .01)
    for f0, k in ((.62, .23), (-.92, .23)):
        for s in (1, -1):
            for t in (-.8, -.27, .27, .8):
                q = P(f0 + .015 + np.cos(t) * .215, s * .42 + np.sin(t) * .19, .05)
                C = lerp(C, srgb('#c8b8a0'), smooth(.062, .045, np.linalg.norm(V - q, axis=1))[:, None])
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2])

    def ear(s):
        def make(c):
            # A fan, hung from its front edge, folded over at the top.
            rim = spline([(1.40, 2.38), (1.22, 2.60), (.92, 2.62), (.62, 2.44), (.52, 2.12), (.66, 1.78), (.88, 1.50), (1.04, 1.40), (1.14, 1.58), (1.30, 1.86), (1.38, 2.10)], 40)
            n = len(rim)
            out = lambda f_, z_: .40 + np.clip(1.36 - f_, 0, 1) * .42 + .05 * np.sin((1.4 - f_) * 9 + z_ * 3)
            V, F = [], []
            for k, q in enumerate((0, .25, .5, .75, 1)):
                r = np.array([1.24, 2.14]) * (1 - q) + rim * q
                th = .020 * (1 - q * .75)
                fold = .07 * smooth(2.45, 2.62, r[:, 1])
                x = out(r[:, 0], r[:, 1]) - fold
                for sg in (1, -1):
                    V.append(np.c_[s * (x + sg * th), -r[:, 0], r[:, 1]])
            V = np.concatenate(V)
            idx = lambda k, sg, i: (k * 2 + sg) * n + i % n
            for k in range(4):
                for i in range(n):
                    for sg in (0, 1):
                        A, B, C, D = idx(k, sg, i), idx(k, sg, i + 1), idx(k + 1, sg, i + 1), idx(k + 1, sg, i)
                        F += [[A, B, C], [A, C, D]] if (sg == 0) == (s < 0) else [[A, C, B], [A, D, C]]
            for i in range(n):
                A, B, C, D = idx(4, 0, i), idx(4, 0, i + 1), idx(4, 1, i + 1), idx(4, 1, i)
                F += [[A, B, C], [A, C, D]] if s < 0 else [[A, C, B], [A, D, C]]
            c.add(V, F)
        a.bit(make, lambda V: lerp(lerp(srgb('#6a625c'), srgb('#7f766e'), smooth(-.4, .4, noise3(V, 6, 4))[:, None]), srgb('#b89484'), (smooth(-1.0, -.72, V[:, 1]) * smooth(-.3, .5, noise3(V, 12, 2)) * .8)[:, None]), EARL if s > 0 else EARR, w1=lambda V: smooth(0, .30, 1.33 + V[:, 1]), w2=1)
    both(ear)
    eyes(a, 1.70, .315, 2.20, .030, ring='#3a322d', col='#2a1608')
    both(lambda s: a.bit(lambda c: loft(c, [(1.70, s * .20, 1.82, .055, .055), (1.92, s * .25, 1.62, .052, .052), (2.16, s * .28, 1.52, .043, .043), (2.38, s * .26, 1.56, .028, .028), (2.50, s * .23, 1.64, .004, .004)], 22, 12), lambda V: lerp(srgb('#d9c7a2'), srgb('#f6ecd6'), smooth(-1.8, -2.3, V[:, 1])[:, None]), HORN, w1=1, w2=1, mask=lambda V: smooth(-1.70, -2.5, V[:, 1])))
    a.bit(lambda c: loft(c, [(-1.40, 0, 2.05, .055, .055), (-1.50, 0, 1.85, .042, .042), (-1.53, 0, 1.45, .028, .028), (-1.53, 0, 1.08, .020, .020), (-1.53, 0, .95, .035, .035), (-1.52, 0, .78, .004, .004)], 22, 9), lambda V: lerp(srgb('#241c18'), srgb('#6d6660'), smooth(1.0, 1.1, V[:, 2])[:, None]), TAIL, w1=lambda V: smooth(2.0, 1.0, V[:, 2]))
    # A festival cloth over the back and brow, for the king's own.
    a.rig = dict(front=[.62, 1.50, .62], hind=[-.91, 1.50, .58], neck=[1.0, 1.95], head=[1.10, 2.05], tail=[-1.40, 2.0], ear=[.40, 1.33, 2.26], horn=[.20, 1.70, 1.82], trunk=[1.78, 1.95])
    a.finish(mat, .8)


# -- birds ----------------------------------------------------------------------------------------------

def bird_legs(a, f, x, hip, shank, r, col):
    def one(s):
        def make(c):
            loft(c, [(f, s * x, hip, r * 2.6, r * 3), (f - .01, s * x, hip * .72, r * 1.6, r * 1.8), (f - .03, s * x, shank, r, r), (f - .01, s * x, shank * .5, r * .8, r * .8), (f, s * x, .012, r * .9, r * .9)], 14, 7)
            for q in (-.6, 0, .6):
                loft(c, [(f, s * x, .012, r * .8, r * .8), (f + hip * .22 * np.cos(q), s * x + hip * .22 * np.sin(q), .006, r * .4, r * .4)], 3, 6)
            loft(c, [(f, s * x, .012, r * .8, r * .8), (f - hip * .12, s * x, .006, r * .4, r * .4)], 3, 6)
        a.bit(make, col, FL if s > 0 else FR, w1=1, w2=lambda V: smooth(shank + .02, shank - .02, V[:, 2]))
    both(one)


def peacock(mat):
    a = Animal('peacock')
    c = Clay()
    loft(c, [(-.24, 0, .47, .03, .03), (-.16, 0, .46, .075, .07), (-.02, 0, .44, .105, .105), (.10, 0, .45, .095, .11), (.18, 0, .50, .065, .08), (.215, 0, .57, .040, .045), (.215, 0, .66, .027, .030), (.20, 0, .76, .0205, .023), (.205, 0, .83, .020, .022), (.225, 0, .872, .026, .027), (.25, 0, .875, .022, .022), (.27, 0, .868, .011, .012)], 60, 22)
    V, F = c.melt(0.0055, 3)
    V, F = thin(V, F, 2600 * detail)
    f, x, z = fz(V)
    n = noise3(V, 30, 3, 2)
    blue, teal, green = srgb('#0c3cb8'), srgb('#0a7a9a'), srgb('#1a6a3a')
    C = lerp(blue, teal, (smooth(.55, .42, z) * .6)[:, None])
    C = lerp(C, green, smooth(.06, -.04, f + n * .02)[:, None])
    C = C * lerp(.75, 1.25, smooth(-.5, .5, n)[:, None])
    face = smooth(.223, .235, f) * smooth(.85, .86, z)
    C = lerp(C, srgb('#f0ece0'), (face * (np.abs(z - .872) > .006))[:, None])
    R = np.zeros((len(V), 4))
    w = smooth(.50, .80, z) * (f > .12)
    R[:, 0] = np.where(w > 1e-3, NECK, BODY); R[:, 1] = w; R[:, 2] = smooth(.78, .84, z) * (f > .12)
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2])
    a.bit(lambda c: loft(c, [(.262, 0, .868, .008, .009), (.285, 0, .864, .005, .006), (.298, 0, .855, .001, .001)], 6, 8), '#8a8070', NECK, w1=1, w2=1)
    eyes(a, .243, .021, .877, .0055, ring='#0c1c50')

    def crest(c):
        for q in np.linspace(-.7, .7, 9):
            t = P(.205 - .055 * np.cos(q) + .02, .035 * np.sin(q), .90 + .075 * np.cos(q * .6))
            b = P(.222, 0, .895)
            c.tube([b, (b + t) / 2, t], [.0014, .0012, .001], 5)
            c.ball(t, .0075)
    a.bit(crest, lambda V: lerp(srgb('#3a4a3a'), srgb('#1450c0'), smooth(.93, .945, V[:, 2])[:, None]), NECK, faces=700, w1=1, w2=1)

    # Folded wings, barred buff and brown.
    def wing(s):
        a.bit(lambda c: loft(c, [(.12, s * .085, .48, .016, .05), (.02, s * .110, .47, .018, .075), (-.12, s * .095, .47, .016, .065), (-.26, s * .055, .48, .010, .035), (-.33, s * .035, .485, .002, .008)], 22, 14),
              lambda V: lerp(srgb('#c9ab80'), srgb('#4a3322'), (np.sin(V[:, 1] * 130 + noise3(V, 40, 2) * 1.2) > 0)[:, None] * .8), BODY, faces=360)
    both(wing)

    # The train: long feathers laid over each other, each ending in its eye.
    rng = np.random.default_rng(4)
    Vs, Fs, Cs, k = [], [], [], 0
    for i in range(96 if detail == 1 else 30):
        lay = (i % 6) / 5
        u = rng.uniform(-1, 1)
        L = lerp(.35, 1.22, lay ** .8) * rng.uniform(.93, 1.05)
        ang = u * (.10 + .10 * lay)
        n = 7
        t = np.linspace(0, 1, n)
        fc = -.13 - L * t * np.cos(ang)
        xc = u * .075 * (1 + t * .5) + np.sin(ang) * L * t * .8
        zc = .545 - .05 * u * u - .012 * i / 96 - t ** 1.25 * (.40 * L) + .05 * np.sin(t * PI) + (1 - lay) * .035 * (1 - t * .3)
        zc = np.maximum(zc, .02 + (1 - lay) * .05)
        w = (.012 + .020 * smooth(.55, .9, t)) * (1 if detail == 1 else 2.2)
        w = w * np.where(t > .97, .15, 1)
        row = np.stack([np.c_[xc - w, -fc, zc - .004], np.c_[xc, -fc, zc + .004], np.c_[xc + w, -fc, zc - .004]], 1).reshape(-1, 3)
        base = lerp(srgb('#1c6a34'), srgb('#7a6a20'), smooth(0, .8, t)[:, None]) * rng.uniform(.8, 1.2)
        Vs.append(row); Cs.append(np.repeat(base, 3, 0))
        for q in range(n - 1):
            for e in (0, 1):
                A = k + q * 3 + e
                Fs += [[A, A + 1, A + 4], [A, A + 4, A + 3]]
        k += len(row)
        # The eye: bronze, turquoise, deep blue.
        p, d = np.array([xc[-2], -fc[-2], zc[-2] + .007]), unit(np.array([xc[-1] - xc[-2], fc[-2] - fc[-1], zc[-1] - zc[-2]]))
        sx = np.array([1.0, 0, 0])
        for r, col, up in ((.040, '#b07a30', 0), (.027, '#12a89a', .0016), (.015, '#101c78', .0032)):
            aa = np.arange(9) / 9 * 2 * PI
            ring = p + [0, 0, up] + (sx * np.cos(aa)[:, None] + d * np.sin(aa)[:, None] * 1.25) * r
            Vs.append(np.concatenate([[p + [0, 0, up]], ring])); Cs.append(np.tile(srgb(col), (10, 1)))
            Fs += [[k, k + 1 + (j + 1) % 9, k + 1 + j] for j in range(9)]
            k += 10
    V, F, C = np.concatenate(Vs), np.array(Fs), np.concatenate(Cs)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    F = np.where((fn[:, 2] < 0)[:, None], F[:, ::-1], F)
    a.add(V, F, C, TAIL, smooth(-.1, 1.2, V[:, 1]))
    bird_legs(a, -.01, .045, .40, .20, .0085, '#6a6050')
    a.rig = dict(front=[-.01, .40, .20], hind=[-.01, .40, .20], neck=[.17, .50], head=[.205, .82], tail=[-.13, .54], ear=[0, 0, 0], horn=[0, 0, 0], legs=2)
    a.finish(mat, .10)


def swan(mat):
    a = Animal('swan')
    c = Clay()
    loft(c, [(-.52, 0, .20, .01, .012), (-.44, 0, .17, .07, .04), (-.28, 0, .11, .16, .11), (-.05, 0, .07, .20, .16), (.18, 0, .07, .17, .155), (.33, 0, .11, .10, .11), (.40, 0, .19, .058, .065), (.40, 0, .32, .038, .042), (.345, 0, .46, .031, .033), (.33, 0, .60, .028, .030), (.37, 0, .70, .029, .031), (.42, 0, .725, .036, .037), (.47, 0, .71, .029, .029), (.50, 0, .70, .018, .017)], 70, 24)
    both(lambda s: loft(c, [(.20, s * .13, .16, .03, .08), (.05, s * .175, .19, .04, .12), (-.18, s * .165, .215, .04, .12), (-.38, s * .10, .235, .03, .075), (-.56, s * .035, .25, .006, .012)], 26, 16))
    V, F = c.melt(0.0085, 3)
    V, F = thin(V, F, 3400 * detail)
    f, x, z = fz(V)
    N = vertex_normals(V, F)
    q = smooth(.2, .0, f) * smooth(.12, .17, z)
    V = V + N * (q * .004 * np.sin(z * 95 + f * 30))[:, None]
    C = lerp(srgb('#c8c4b8'), srgb('#fbf8f0'), smooth(-.3, .5, noise3(V, 9, 3))[:, None])
    C = lerp(C, srgb('#181210'), (smooth(.455, .465, f) * smooth(.68, .69, z))[:, None])
    R = np.zeros((len(V), 4))
    w = smooth(.16, .62, z) * (f > .24)
    R[:, 0] = np.where(w > 1e-3, NECK, BODY); R[:, 1] = w; R[:, 2] = smooth(.62, .69, z) * (f > .24)
    a.add(V, F, C, R[:, 0], R[:, 1], R[:, 2])
    a.bit(lambda c: loft(c, [(.48, 0, .705, .020, .018), (.53, 0, .69, .019, .013), (.575, 0, .675, .017, .007), (.59, 0, .67, .008, .003)], 10, 10), '#d8691e', NECK, w1=1, w2=1)
    eyes(a, .445, .032, .735, .0065, ring='#181210')
    a.rig = dict(front=[0, 0, 0], hind=[0, 0, 0], neck=[.36, .20], head=[.36, .67], tail=[-.44, .2], ear=[0, 0, 0], horn=[0, 0, 0], legs=0)
    a.finish(mat, .16)


def bird(mat):
    """White with a dark-tipped wing, spread for flight: egret or gull or,
    tinted, a parrot."""
    a = Animal('bird')
    c = Clay()
    loft(c, [(-.17, 0, 0, .012, .010), (-.10, 0, 0, .035, .032), (0, 0, 0, .048, .048), (.09, 0, .005, .036, .038), (.14, 0, .02, .026, .028), (.175, 0, .025, .026, .026), (.20, 0, .022, .014, .014)], 22, 14)
    V, F = thin(np.concatenate(c.V), np.concatenate(c.F), 420)
    a.add(V, F, srgb('#f4f0e6'), BODY)
    a.bit(lambda c: loft(c, [(.195, 0, .022, .011, .010), (.235, 0, .015, .006, .005), (.255, 0, .006, .001, .001)], 5, 7), '#e0a030', BODY)
    both(lambda s: a.bit(lambda c: c.ball(P(.183, s * .022, .032), .0045), '#0c0806', BODY, faces=40))

    def wing(s):
        def make(c):
            loft(c, [(.045, s * .03, .012, .055, .010), (.055, s * .16, .02, .060, .008), (.045, s * .30, .02, .052, .006), (.0, s * .44, .015, .036, .004), (-.055, s * .56, .01, .004, .002)], 20, 10, side=(0, 1, 0))
        a.bit(make, lambda V: lerp(srgb('#f4f0e6'), srgb('#7c7468'), smooth(.42, .52, np.abs(V[:, 0]))[:, None]), WINGL if s > 0 else WINGR, w1=lambda V: smooth(.02, .06, np.abs(V[:, 0])), w2=lambda V: smooth(.24, .34, np.abs(V[:, 0])))
    both(wing)
    a.bit(lambda c: loft(c, [(-.12, 0, 0, .022, .006), (-.20, 0, 0, .042, .005), (-.27, 0, 0, .046, .003)], 6, 12), '#e6e0d2', BODY)
    a.rig = dict(front=[0, 0, 0], hind=[0, 0, 0], neck=[0, 0], head=[0, 0], tail=[0, 0], ear=[0, 0, 0], horn=[0, 0, 0], wing=[.03, .012, .29, .02], legs=0)
    a.finish(mat, .08)


KINDS = dict(cow=cow, deer=deer, goat=goat, elephant=elephant, peacock=peacock, swan=swan, bird=bird)


def main(out, *only):
    from parts import plain_material
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mat = plain_material('Hide')
    for k, fn in KINDS.items():
        if not only or k in only:
            for d in (1.0, LIGHT):
                globals()['detail'] = d
                fn(mat)
    export(out)


if __name__ == '__main__':
    main(*sys.argv[1:])
