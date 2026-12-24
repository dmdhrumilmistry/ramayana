"""What lives in the water and on it: the fish of the reef and of the ponds,
rays, sharks, dolphins and turtles; corals, sponges, weed and shells on the
sea bed; and the lotuses and water lilies of the moats. Measures are metres.
f runs forward (-y in Blender), z up.

Each point carries four numbers for the shader (src/world/waterlife.js):
    swimmers   what it is (0 body, 1 a fin that beats, 2 a wing of the ray),
               how far along the body (0 nose .. 1 tail), how far out the fin, gloss
    reef       0, how far it gives to the swell, 0, gloss
    lotus      1 on a petal, the way it faces (0..1 of a turn), how far it
               folds, how far along it

    python waterlife.py out.glb [names]
"""

import sys

import bpy
import numpy as np

import animals
from animals import Animal, P, loft, fz, both
from model import unit, lerp, smooth, srgb
from beasts import Clay, noise3, ico
from parts import export, plain_material

PI = np.pi
rng = np.random.default_rng(5)
FAR = 0.3


def fine(n, lo=3):
    """A count of parts, fewer on the light copy."""
    return max(lo, int(round(n * (1 if animals.detail == 1 else 0.5))))


class Thing(Animal):
    def grid(self, G, C, part=0, w1=0.0, w2=0.0, mask=0.0, closed=False):
        """A sheet of points (rows, cols, 3); weights and colours by grid too."""
        r, c = G.shape[:2]
        i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)[None]).ravel()
        F = np.concatenate([np.stack([i, i + 1, i + c + 1], 1), np.stack([i, i + c + 1, i + c], 1)])
        if closed:
            j = np.arange(r - 1) * c
            F = np.concatenate([F, np.stack([j + c - 1, j, j + c], 1), np.stack([j + c - 1, j + c, j + 2 * c - 1], 1)])
        full = lambda a: np.broadcast_to(np.asarray(a, float), (r, c)).ravel()  # noqa: E731
        C = np.broadcast_to(np.asarray(C, float), (r, c, 3)).reshape(-1, 3)
        self.add(G.reshape(-1, 3), F, C, full(part), full(w1), full(w2), full(mask))

    def tube(self, path, r, C, seg=5, cap=False, **w):
        path = np.asarray(path, float)
        T = unit(np.gradient(path, axis=0))
        ref = np.array([1.0, 0, 0]) if abs(T[0][2]) > 0.7 else np.array([0, 0, 1.0])
        S = [unit(np.cross(T[0], ref))]
        for i in range(1, len(path)):
            S.append(unit(S[-1] - T[i] * (S[-1] @ T[i])))
        S = np.array(S)
        U = np.cross(T, S)
        a = np.arange(seg) / seg * 2 * PI
        rr = np.broadcast_to(r, len(path))[:, None, None]
        G = path[:, None] + (S[:, None] * np.cos(a)[None, :, None] + U[:, None] * np.sin(a)[None, :, None]) * rr
        C = np.asarray(C, float)
        if C.ndim == 2:
            C = C[:, None]
        w = {k: (np.asarray(v)[:, None] if np.ndim(v) == 1 else v) for k, v in w.items()}
        self.grid(G, C, closed=True, **w)


# -- fish ------------------------------------------------------------------------------------

class Fish(Thing):
    """A body lofted from nose (f = +) to tail; its length runs 0..1 in s."""

    def body(self, K, paint, n=30, seg=18, square=2.0, gloss=0.35):
        K = np.asarray(K, float)
        self.nose, self.tail = K[:, 0].max(), K[:, 0].min()
        c = Clay()
        loft(c, K, fine(n, 10), fine(seg, 8), square=square)
        V, F = np.concatenate(c.V), np.concatenate(c.F)
        f, x, z = fz(V)
        order = np.argsort(K[:, 0])
        top = np.interp(f, K[order, 0], (K[:, 2] + K[:, 4])[order])
        low = np.interp(f, K[order, 0], (K[:, 2] - K[:, 4])[order])
        h = np.clip((z - low) / np.maximum(top - low, 1e-4), 0, 1)
        s = self.s(f)
        self.add(V, F, np.clip(paint(s, h, V), 0, 1), 0, s, 0, gloss)
        return self

    def s(self, f):
        return np.clip((self.nose - np.asarray(f, float)) / (self.nose - self.end), 0, 1)

    def fin(self, root, tip, col, edge=None, rows=4, part=0, ray=0.10, w2=None):
        """A fin: a sheet from root points to tip points [(f, x, z)]."""
        R, T = (np.array([P(*q) for q in L]) for L in (root, tip))
        m = fine(len(R) * 4, 4)
        t, k = np.linspace(0, 1, m), np.linspace(0, 1, len(R))
        lay = lambda A: np.stack([np.interp(t, k, A[:, i]) for i in range(3)], 1)  # noqa: E731
        R, T = lay(R), lay(T)
        v = np.linspace(0, 1, rows)[:, None, None]
        G = R[None] * (1 - v) + T[None] * v
        ribs = 1 - ray * (np.arange(m) % 2)[None, :, None]
        C = lerp(srgb(col), srgb(edge or col), v ** 1.5) * ribs
        self.grid(G, C, part=part, w1=self.s(-G[..., 1]), w2=v[..., 0] if w2 is None else w2, mask=0.1)

    def eye(self, f, x, z, r, iris='#c8a840'):
        for s in (1, -1):
            for rr, col, out in ((r, iris, 0.0), (r * 0.62, '#070605', r * 0.30)):
                V, F = ico(1 if animals.detail == 1 else 0)
                V = V * [rr * 0.5, rr, rr] + P(f, s * (x + out), z)
                self.add(V, F, srgb(col), 0, self.s(np.full(len(V), f)), 0, 0.95)

    def done(self, mat, ao=0.03):
        self.finish(mat, ao)


def countershade(back, side, belly):
    b, s, w = srgb(back), srgb(side), srgb(belly)
    return lambda h: np.where((h > .5)[:, None], lerp(s, b, smooth(.55, .92, h)[:, None]), lerp(w, s, smooth(.10, .50, h)[:, None]))


def scales(s, z, n, m, k=0.12):
    """Rows of scales, darker at their edges."""
    a, b = s * n, z * m
    a = a + 0.5 * (np.floor(b) % 2)
    return 1 - k * smooth(.25, .5, np.hypot(a % 1 - .5, b % 1 - .5))


def rohu(mat, name='rohu', shade=('#4a4a2c', '#b09a62', '#e6dcc0'), fins='#a8553a', gold=0.0):
    """The big carp of Indian rivers and tanks."""
    a = Fish(name); a.end = -.44
    tone = countershade(*shade)
    def paint(s, h, V):
        c = tone(h) * scales(s, V[:, 2], 34, 46, .22)[:, None]
        if gold:
            c = lerp(c, srgb('#f4efe2'), (smooth(.15, .35, noise3(V, 9, 4)) * gold)[:, None])
        return c * lerp(.75, 1, smooth(.16, .22, s))[:, None]
    a.body([(.36, 0, -.010, .008, .010), (.345, 0, -.008, .026, .026), (.30, 0, 0, .042, .046), (.22, 0, .008, .056, .072), (.10, 0, .014, .062, .092), (-.03, 0, .010, .054, .084), (-.16, 0, .004, .036, .058), (-.27, 0, .002, .019, .036), (-.315, 0, .002, .010, .034)], paint)
    a.fin([(-.300, 0, .034), (-.312, 0, .002), (-.300, 0, -.030)], [(-.44, 0, .105), (-.375, 0, .0), (-.44, 0, -.100)], fins, '#6a3022')
    a.fin([(.10, 0, .100), (-.06, 0, .086)], [(.045, 0, .185), (-.10, 0, .105)], fins, '#6a3022')
    a.fin([(-.15, 0, -.050), (-.215, 0, -.040)], [(-.215, 0, -.110), (-.245, 0, -.062)], fins, '#6a3022')
    both(lambda s: a.fin([(.20, s * .050, -.028), (.175, s * .050, -.036)], [(.09, s * .115, -.060), (.085, s * .075, -.072)], fins, '#8a4a34', part=1))
    both(lambda s: a.fin([(.02, s * .024, -.066), (-.01, s * .024, -.066)], [(-.055, s * .060, -.105), (-.065, s * .030, -.098)], fins, '#8a4a34', part=1))
    a.eye(.282, .038, .012, .0095)
    a.done(mat)


def koi(mat):
    rohu(mat, 'gold', ('#d8641c', '#f28a2a', '#ffd9a0'), '#f6b070', 1.0)


def sardine(mat):
    a = Fish('sardine'); a.end = -.135
    tone = countershade('#1e4a5c', '#c4d2d8', '#eef2f2')
    a.body([(.110, 0, 0, .002, .003), (.095, 0, 0, .009, .013), (.05, 0, 0, .014, .024), (0, 0, 0, .014, .026), (-.05, 0, 0, .009, .018), (-.095, 0, 0, .003, .007)], lambda s, h, V: tone(h) * scales(s, V[:, 2], 26, 160, .15)[:, None], 14, 10, gloss=.95)
    a.fin([(-.09, 0, .006), (-.09, 0, -.006)], [(-.135, 0, .028), (-.135, 0, -.028)], '#7a9098', rows=2)
    a.fin([(.01, 0, .025), (-.02, 0, .022)], [(-.012, 0, .044), (-.028, 0, .028)], '#5a7078', rows=2)
    a.eye(.086, .008, .004, .0045, '#e8ecec')
    a.done(mat, .01)


def butterfly(mat):
    a = Fish('butterfly'); a.end = -.115
    def paint(s, h, V):
        f, x, z = fz(V)
        c = lerp(srgb('#fff2c0'), srgb('#f6c418'), smooth(.15, .75, h)[:, None])
        c = c * (1 - .22 * smooth(.2, .8, np.sin((f + z * .8) * 190))[:, None])
        c = lerp(c, srgb('#0e0c0c'), (np.exp(-((f - .066 + (z - .01) * .1) / .010) ** 2))[:, None])
        c = lerp(c, srgb('#141010'), np.exp(-(((f + .052) / .013) ** 2 + ((z - .040) / .014) ** 2) ** 2)[:, None])
        return c
    a.body([(.115, 0, -.004, .003, .004), (.098, 0, -.003, .006, .010), (.075, 0, 0, .012, .034), (.035, 0, .004, .016, .068), (-.01, 0, .004, .015, .078), (-.05, 0, .003, .010, .060), (-.075, 0, .001, .005, .026), (-.090, 0, 0, .003, .016)], paint, 24, 16)
    a.fin([(.045, 0, .068), (-.01, 0, .080), (-.065, 0, .044)], [(.035, 0, .092), (-.045, 0, .108), (-.090, 0, .060)], '#f6c418', '#fff0b0')
    a.fin([(0, 0, -.074), (-.065, 0, -.040)], [(-.045, 0, -.098), (-.088, 0, -.052)], '#f6c418', '#fff0b0')
    a.fin([(-.088, 0, .015), (-.088, 0, -.015)], [(-.118, 0, .030), (-.118, 0, -.030)], '#f8e088', '#ffffff', rows=3)
    both(lambda s: a.fin([(.04, s * .015, -.004), (.034, s * .015, -.018)], [(.005, s * .042, .004), (.005, s * .036, -.018)], '#ffe9a0', part=1, rows=3))
    a.eye(.068, .0125, .012, .0065, '#2a2420')
    a.done(mat, .012)


def tang(mat):
    a = Fish('tang'); a.end = -.15
    def paint(s, h, V):
        f, x, z = fz(V)
        c = np.repeat(srgb('#1440d8')[None], len(V), 0) * lerp(.7, 1.1, h)[:, None]
        band = smooth(.30, .20, np.abs(h - lerp(.62, .55, s))) * smooth(.24, .32, s) * smooth(.98, .88, s)
        hole = np.exp(-(((s - .42) / .10) ** 2 + ((h - .55) / .12) ** 2) ** 2)
        return lerp(c, srgb('#05070f'), (band * (1 - hole))[:, None])
    a.body([(.13, 0, -.004, .003, .005), (.112, 0, -.002, .010, .018), (.08, 0, .002, .016, .040), (.03, 0, .004, .019, .056), (-.03, 0, .003, .015, .052), (-.08, 0, .001, .008, .030), (-.108, 0, 0, .004, .013), (-.118, 0, 0, .003, .013)], paint, 24, 16)
    a.fin([(.075, 0, .042), (0, 0, .060), (-.085, 0, .026)], [(.065, 0, .056), (-.015, 0, .080), (-.105, 0, .040)], '#1440d8', '#05070f')
    a.fin([(.02, 0, -.050), (-.085, 0, -.022)], [(0, 0, -.070), (-.100, 0, -.036)], '#1440d8', '#05070f')
    a.fin([(-.115, 0, .014), (-.115, 0, -.014)], [(-.155, 0, .044), (-.135, 0, 0), (-.155, 0, -.044)][::2], '#ffd21a', '#ffe870', rows=3)
    both(lambda s: a.fin([(.055, s * .018, .0), (.05, s * .018, -.014)], [(.015, s * .050, .006), (.018, s * .044, -.020)], '#ffd21a', part=1, rows=3))
    a.eye(.094, .0135, .014, .0065, '#e0d8c0')
    a.done(mat, .015)


def parrot(mat):
    a = Fish('parrot'); a.end = -.30
    def paint(s, h, V):
        c = lerp(srgb('#1a9a9a'), srgb('#3cc8b0'), h[:, None])
        c = lerp(c, srgb('#e87a9a'), (smooth(.35, .15, h) * smooth(.15, .4, s) * .8)[:, None])
        c = c * scales(s, V[:, 2], 22, 40, .42)[:, None]
        cheek = np.exp(-(((s - .10) / .06) ** 2 + ((h - .42) / .16) ** 2))
        return lerp(lerp(c, srgb('#f09ab0'), cheek[:, None]), srgb('#e8f0e0'), smooth(.022, .010, s)[:, None])
    a.body([(.235, 0, -.004, .012, .014), (.225, 0, -.003, .020, .026), (.18, 0, .004, .034, .052), (.10, 0, .008, .042, .072), (0, 0, .006, .040, .072), (-.09, 0, .002, .027, .054), (-.165, 0, 0, .012, .034), (-.20, 0, 0, .007, .034)], paint, 28, 18)
    a.fin([(-.195, 0, .034), (-.195, 0, -.034)], [(-.30, 0, .070), (-.255, 0, 0), (-.30, 0, -.070)][::2], '#2ab8a8', '#e87a9a')
    a.fin([(.10, 0, .078), (-.12, 0, .046)], [(.08, 0, .108), (-.155, 0, .074)], '#e87a9a', '#28b0c0')
    a.fin([(-.02, 0, -.062), (-.13, 0, -.042)], [(-.05, 0, -.092), (-.16, 0, -.066)], '#e87a9a', '#28b0c0')
    both(lambda s: a.fin([(.115, s * .040, -.004), (.10, s * .041, -.024)], [(.03, s * .105, .006), (.03, s * .085, -.040)], '#40c8c0', '#e87a9a', part=1))
    a.eye(.180, .031, .026, .009, '#e8a040')
    a.done(mat, .025)


def snapper(mat):
    a = Fish('snapper'); a.end = -.235
    def paint(s, h, V):
        c = lerp(srgb('#fff0c0'), srgb('#f2b01c'), smooth(.12, .45, h)[:, None])
        for k in (.42, .55, .68, .80):
            q = np.exp(-((h - k) / .034) ** 2) * smooth(.06, .14, s) * smooth(.96, .86, s)
            c = lerp(c, srgb('#2a78d0'), q[:, None])
        return c
    a.body([(.185, 0, -.010, .006, .008), (.165, 0, -.008, .018, .024), (.12, 0, .004, .028, .046), (.05, 0, .010, .032, .060), (-.03, 0, .006, .026, .050), (-.10, 0, .002, .014, .030), (-.145, 0, 0, .006, .020), (-.16, 0, 0, .004, .020)], paint, 30, 44)
    a.fin([(-.155, 0, .020), (-.155, 0, -.020)], [(-.235, 0, .056), (-.195, 0, 0), (-.235, 0, -.056)][::2], '#f2c020', '#ffe070')
    a.fin([(.07, 0, .066), (-.10, 0, .030)], [(.045, 0, .108), (-.125, 0, .050)], '#f2c020', '#ffe070', ray=.3)
    a.fin([(-.04, 0, -.040), (-.10, 0, -.026)], [(-.075, 0, -.074), (-.12, 0, -.042)], '#f2c020', '#ffe070')
    both(lambda s: a.fin([(.085, s * .028, -.012), (.075, s * .029, -.024)], [(.02, s * .066, -.014), (.02, s * .052, -.036)], '#ffe8a0', part=1, rows=3))
    a.eye(.128, .0245, .020, .0095, '#f0e0a0')
    a.done(mat, .02)


def grouper(mat):
    a = Fish('grouper'); a.end = -.56
    tone = countershade('#4a3626', '#7a5a40', '#b8a084')
    def paint(s, h, V):
        n = noise3(V, 14, 7)
        c = tone(h) * lerp(.55, 1.15, smooth(-.35, .35, n))[:, None]
        spots = smooth(.55, .75, noise3(V, 60, 3, 1))
        return lerp(c, srgb('#e0c8a0'), spots[:, None] * .7)
    a.body([(.47, 0, -.030, .030, .020), (.45, 0, -.022, .062, .045), (.38, 0, -.006, .095, .092), (.26, 0, .012, .115, .140), (.08, 0, .018, .110, .150), (-.10, 0, .012, .082, .122), (-.27, 0, .004, .046, .078), (-.38, 0, 0, .024, .062), (-.42, 0, 0, .014, .062)], paint, 34, 24, 2.3)
    a.fin([(-.41, 0, .060), (-.41, 0, -.060)], [(-.56, 0, .085), (-.575, 0, -.085)], '#5a4230', '#2e2018')
    a.fin([(.20, 0, .160), (-.02, 0, .158), (-.30, 0, .070)], [(.15, 0, .235), (-.10, 0, .220), (-.40, 0, .125)], '#5a4230', '#2e2018', ray=.25)
    a.fin([(-.16, 0, -.090), (-.30, 0, -.060)], [(-.24, 0, -.170), (-.37, 0, -.100)], '#5a4230', '#2e2018')
    both(lambda s: a.fin([(.21, s * .105, -.05), (.18, s * .105, -.10)], [(.02, s * .23, -.06), (.03, s * .18, -.15)], '#6a4c36', '#2e2018', part=1))
    a.eye(.375, .083, .055, .019, '#b08040')
    a.done(mat, .06)


def shark(mat):
    """A blacktip of the reef."""
    a = Fish('shark'); a.end = -1.22
    def paint(s, h, V):
        c = lerp(srgb('#eceae2'), srgb('#6e6a60'), smooth(.36, .50, h + .05 * noise3(V, 6, 2))[:, None])
        g = np.exp(-(((s - .20 - .016 * np.arange(5)[:, None]) / .0028) ** 2)).sum(0) * smooth(.25, .35, h) * smooth(.75, .65, h)
        return c * (1 - .7 * np.clip(g, 0, 1))[:, None]
    a.body([(1.10, 0, .03, .010, .008), (1.05, 0, .025, .070, .036), (.93, 0, .010, .115, .080), (.72, 0, 0, .145, .125), (.45, 0, .005, .165, .165), (.15, 0, .010, .155, .165), (-.20, 0, .010, .110, .125), (-.55, 0, .012, .062, .075), (-.82, 0, .020, .032, .042), (-.94, 0, .030, .018, .030)], paint, 54, 26)
    dark, tip = '#6e6a60', '#14120f'
    a.fin([(-.86, 0, .055), (-.96, 0, .01)], [(-1.24, 0, .40), (-1.12, 0, .10)], dark, tip, rows=6)
    a.fin([(-.86, 0, .0), (-.95, 0, .012)], [(-1.05, 0, -.20), (-1.03, 0, -.04)], dark, tip, rows=5)
    a.fin([(.40, 0, .165), (.12, 0, .172)], [(.10, 0, .46), (.04, 0, .20)], dark, tip, rows=7)
    a.fin([(-.50, 0, .085), (-.60, 0, .078)], [(-.62, 0, .155), (-.66, 0, .085)], dark, tip)
    a.fin([(-.50, 0, -.060), (-.60, 0, -.052)], [(-.62, 0, -.135), (-.66, 0, -.065)], '#c8c4b8', tip)
    both(lambda s: a.fin([(.58, s * .125, -.06), (.36, s * .145, -.075)], [(.20, s * .56, -.17), (.22, s * .30, -.13)], dark, tip, part=1, rows=7))
    both(lambda s: a.fin([(-.16, s * .07, -.09), (-.29, s * .055, -.07)], [(-.30, s * .20, -.15), (-.36, s * .09, -.10)], dark, tip, part=1))
    a.eye(.93, .108, .040, .016, '#d8d4b8')
    a.done(mat, .12)


def dolphin(mat):
    a = Fish('dolphin'); a.end = -1.18
    def paint(s, h, V):
        c = lerp(srgb('#d8dade'), srgb('#7c8894'), smooth(.22, .42, h)[:, None])
        cape = smooth(.62, .74, h + .14 * np.sin(s * 5.5 - .6))
        return lerp(c, srgb('#3a4450'), cape[:, None])
    a.body([(1.16, 0, -.045, .020, .014), (1.12, 0, -.045, .030, .024), (1.02, 0, -.040, .038, .034), (.95, 0, -.018, .072, .070), (.86, 0, .014, .118, .118), (.68, 0, .010, .165, .165), (.40, 0, .008, .190, .195), (.05, 0, .010, .178, .190), (-.30, 0, .012, .120, .140), (-.65, 0, .012, .055, .085), (-.92, 0, .008, .026, .040), (-1.02, 0, .006, .020, .018)], paint, 60, 30, gloss=.7)
    col = '#3a4450'
    a.fin([(.18, 0, .195), (-.10, 0, .185)], [(-.14, 0, .43), (-.17, 0, .22)], col, rows=7)
    both(lambda s: a.fin([(-.92, s * .010, .010), (-1.05, s * .008, .008)], [(-1.17, s * .32, .004), (-1.10, s * .06, .006)], col, rows=6))
    both(lambda s: a.fin([(.60, s * .145, -.09), (.44, s * .165, -.10)], [(.30, s * .36, -.24), (.33, s * .24, -.18)], col, part=1, rows=5))
    a.eye(.845, .108, .008, .012, '#14100e')
    a.done(mat, .12)


def ray(mat):
    """A spotted eagle ray: wings that beat."""
    a = Fish('ray'); a.end = -.62
    n, m = fine(26, 9), fine(41, 13)
    u, v = np.linspace(-1, 1, m), np.linspace(0, 1, n)
    U, S = np.meshgrid(u, v)
    lead = .52 - .60 * np.abs(U) ** 1.35 - .06 * np.exp(-(U / .1) ** 2) * 0
    trail = -.36 + .24 * np.abs(U) ** .7 - .16 * smooth(.75, 1, np.abs(U))
    f = lerp(lead, trail, S)
    x = U * .80
    th = (.105 * np.exp(-(U / .20) ** 2) + .022) * np.sin(PI * np.clip(S * .94 + .05, 0, 1)) ** .7 * (1 - np.abs(U) ** 4)
    a.nose, a.tail = .52, -.40
    for sgn, col in ((1, None), (-1, '#e8e6dc')):
        G = np.stack([x, -f, sgn * th * (1 if sgn > 0 else .7)], -1)
        if sgn < 0:
            G = G[:, ::-1]
            a.grid(G, srgb(col) * lerp(.7, 1, np.abs(U))[..., None], part=2, w1=a.s(f[:, ::-1]), w2=np.abs(U), mask=.3)
        else:
            q = np.stack([x * 13 + (np.floor(f * 13) % 2) * .5, f * 13], -1)
            r = np.linalg.norm(q % 1 - .5, axis=-1)
            c = lerp(srgb('#2a3440'), srgb('#eae6d6'), (smooth(.26, .17, r) * smooth(.95, .8, np.abs(U)))[..., None])
            a.grid(G, c, part=2, w1=a.s(f), w2=np.abs(U), mask=.3)
    a.body([(.60, 0, -.01, .02, .012), (.55, 0, 0, .07, .04), (.44, 0, .01, .10, .075), (.25, 0, .015, .11, .10), (0, 0, .01, .08, .08), (-.25, 0, 0, .035, .03), (-.38, 0, 0, .014, .014)], lambda s, h, V: lerp(srgb('#e8e6dc'), srgb('#2a3440'), smooth(.35, .55, h)[:, None]), 20, 14)
    a.nose = .52
    t = np.linspace(0, 1, fine(14, 6))
    a.tube(np.stack([0 * t, .36 + t * 1.25, .0 - .06 * t ** 2], 1), lerp(.013, .002, t), srgb('#1c2228'), 5, w1=np.clip(.9 + t * .1, 0, 1))
    a.eye(.47, .092, .025, .014, '#101010')
    a.done(mat, .10)


def turtle(mat):
    """The green turtle: a domed shell of plates, and paddles."""
    a = Fish('turtle'); a.end = -.55; a.nose = .62
    n, m = fine(46, 12), fine(80, 16)
    r, th = np.linspace(0, 1, n), np.linspace(0, 2 * PI, m)
    Rr, T = np.meshgrid(r, th, indexing='ij')
    out = 1 + .10 * np.cos(T) - .07 * np.cos(2 * T)
    f, x = Rr * np.cos(T) * .44 * out, Rr * np.sin(T) * .37 * out
    z = .155 * (1 - Rr ** 2.6) + .012 * np.cos(T * 11) * smooth(.8, 1, Rr)
    # Plates: five along the spine, four each side, and a rim.
    seeds = np.array([[.30 - .15 * i, 0] for i in range(5)] + [[.24 - .16 * i, s * .19] for i in range(4) for s in (1, -1)])
    d = np.sqrt((f[..., None] - seeds[:, 0]) ** 2 + ((x[..., None] - seeds[:, 1]) * .9) ** 2)
    e = np.sort(d, -1)
    gap = smooth(.0, .018, e[..., 1] - e[..., 0]) * smooth(.0, .02, np.abs(Rr - .83))
    k = np.argmin(d, -1)
    ang = np.arctan2(x - seeds[k][..., 1], f - seeds[k][..., 0] - .05)
    streak = .5 + .5 * np.sin(ang * 7 + k * 2.1)
    C = lerp(srgb('#3a2c18'), srgb('#9a7a3e'), (streak * .8 * smooth(.02, .10, e[..., 0]) + .1)[..., None]) * lerp(.45, 1, gap)[..., None]
    a.grid(np.stack([x, -f, z + .012 * gap], -1)[:, ::-1], C[:, ::-1], w1=0, mask=.55)
    a.grid(np.stack([x, -f, -.055 * (1 - Rr ** 2)], -1), lerp(srgb('#e6d8a4'), srgb('#c0ae78'), Rr[..., None]), w1=0, mask=.3)
    skin = lambda V: lerp(srgb('#a8a070'), srgb('#4a4630'), smooth(-.25, .10, noise3(V, 42, 6, 2))[:, None])  # noqa: E731
    c = Clay()
    loft(c, [(.40, 0, .015, .065, .055), (.48, 0, .030, .060, .055), (.55, 0, .045, .066, .062), (.61, 0, .040, .052, .048), (.645, 0, .025, .022, .022)], fine(16, 7), fine(16, 8))
    V = np.concatenate(c.V)
    a.add(V, np.concatenate(c.F), skin(V), 0, 0, 0, .3)

    def paddle(s):
        t, u = np.linspace(0, 1, fine(18, 5)), np.linspace(-1, 1, fine(11, 5))
        TT, UU = np.meshgrid(t, u, indexing='ij')
        w = lerp(.085, .02, TT ** 1.3) * (1 + .5 * np.sin(TT * PI))
        ff = .27 - .30 * TT ** 1.7 + UU * w
        xx = .27 + .46 * TT - .05 * UU * TT
        G = np.stack([s * xx, -ff, .02 - .05 * TT + .012 * (1 - UU ** 2)], -1)
        a.grid(G, skin(G.reshape(-1, 3)).reshape(*G.shape), part=1, w1=0, w2=TT, mask=.3)
        G = np.stack([s * (.20 + .20 * TT), -(-.33 - .16 * TT + UU * .055 * (1 - .4 * TT)), 0 * TT], -1)
        a.grid(G, skin(G.reshape(-1, 3)).reshape(*G.shape), part=1, w1=0, w2=TT * .6, mask=.3)
    both(paddle)
    a.eye(.59, .046, .056, .012, '#1a1410')
    a.done(mat, .10)


# -- the reef -------------------------------------------------------------------------------

def reef(name):
    def wrap(fn):
        def run(mat):
            global rng
            rng = np.random.default_rng(sum(map(ord, name)))
            a = Thing(name)
            fn(a)
            a.finish(mat, .25)
        REEF[name] = run
        return fn
    return wrap


REEF = {}


@reef('brain')
def brain(a):
    V, F = ico(4 if animals.detail == 1 else 2)
    m = np.abs(noise3(V + .3 * np.stack([noise3(V, 6, 1), noise3(V, 6, 2), noise3(V, 6, 3)], 1), 17, 9, 1))
    g = smooth(.05, .30, m)
    V2 = V * (1 + .05 * noise3(V, 3, 5))[:, None] * (1 + .045 * g)[:, None] * [.55, .52, .42]
    keep = V[F].mean(1)[:, 2] > -.35
    a.add(V2 + [0, 0, .12], F[keep], lerp(srgb('#5e4a34'), srgb('#c0a078'), g[:, None]) * lerp(.55, 1.05, smooth(-.4, .8, V[:, 2]))[:, None], 0)


@reef('branch')
def branch(a):
    def grow(p, d, r, L, depth):
        k = np.linspace(0, 1, 4)
        d2 = unit(d + np.array([0, 0, .35]) + rng.normal(0, .15, 3))
        path = p + np.outer(k, d) * L * .6 + np.outer(k ** 2, d2) * L * .4
        end = depth == 0
        c = lerp(srgb('#8a6a48'), srgb('#c89a64'), np.linspace(.2, 1, 4)[:, None]) if not end else lerp(srgb('#c89a64'), srgb('#e8e4ff'), k[:, None] ** 3)
        a.tube(path, lerp(r, r * (.35 if end else .72), k), c, fine(6, 4))
        if not end:
            for _ in range(3 if depth > 1 else 2):
                q = unit(d2 + rng.normal(0, .62, 3) + [0, 0, .1])
                grow(path[-1], q, r * .72, L * rng.uniform(.65, .9), depth - 1)
    for i in range(8):
        t, e = i * 2.39996, .04 + .16 * (i / 7) ** .5
        grow(np.array([np.cos(t) * e, np.sin(t) * e, -.06]), unit(np.array([np.cos(t) * e * 5, np.sin(t) * e * 5, 1.0])), .030, .24, 3 if animals.detail == 1 else 1)


@reef('table')
def table(a):
    k = np.linspace(0, 1, 5)
    a.tube(np.stack([0 * k, 0 * k, -.1 + k * .5], 1), np.array([.14, .09, .08, .12, .30]), srgb('#6e6648'), fine(12, 7))
    r, th = np.linspace(0, 1, fine(16, 6)), np.linspace(0, 2 * PI, fine(48, 18))
    R, T = np.meshgrid(r, th, indexing='ij')
    out = .62 + .09 * np.sin(T * 3 + 1) + .05 * np.sin(T * 7) + .03 * np.sin(T * 19)
    G = np.stack([np.cos(T) * R * out, np.sin(T) * R * out, .40 + .07 * R ** 2], -1)
    bump = .022 * np.abs(noise3(G.reshape(-1, 3), 60, 2, 1)).reshape(R.shape)
    G[..., 2] += bump
    a.grid(G, lerp(srgb('#7a6448'), srgb('#c4ac84'), smooth(0, .02, bump)[..., None]) * lerp(1, 1.35, smooth(.85, 1, R))[..., None])
    a.grid((G - [0, 0, .035])[:, ::-1], srgb('#4e4234'))


@reef('fan')
def fan(a):
    def grow(p, t, r, L, depth):
        d = np.array([np.sin(t), .10 * np.sin(t * 3), np.cos(t)])
        k = np.linspace(0, 1, 3)[:, None]
        path = p + d * L * k
        w = np.clip(path[:, 2] / .9, 0, 1) ** 1.5
        a.tube(path, np.array([r, r * .85, r * .7]), srgb('#8a2a6a') * rng.uniform(.8, 1.3), 3, w1=w)
        if depth:
            for s in (-1, 1):
                grow(path[-1], t + s * rng.uniform(.16, .42), r * .72, L * rng.uniform(.80, .95), depth - 1)
    for t in (-.55, 0, .5):
        grow(np.zeros(3) - [0, 0, .05], t, .016, .20, 5 if animals.detail == 1 else 3)


@reef('sponge')
def sponge(a):
    for i in range(6):
        t, h, r = i * 1.05, rng.uniform(.35, .8), rng.uniform(.05, .08)
        k = np.linspace(0, 1, 7)
        c = np.array([np.cos(t), np.sin(t), 0])
        path = np.outer(.05 + k * .16, c) + np.outer(k * h - .05, [0, 0, 1])
        col = srgb('#c08a34') * rng.uniform(.8, 1.1)
        a.tube(path, r * np.array([.8, .95, 1, 1.05, 1.0, 1.08, 1.12]), lerp(col * .5, col, k[:, None]), fine(12, 7))
        inner = path[-1] - np.outer(np.linspace(0, .5, 3), [0, 0, h * .5])
        a.tube(inner, r * np.array([1.1, .85, .5]), lerp(col * .5, srgb('#1a1006'), np.linspace(0, 1, 3)[:, None]), fine(12, 7))


@reef('anemone')
def anemone(a):
    for i in range(fine(90, 30)):
        t, q = i * 2.39996, np.sqrt((i + .5) / fine(90, 30))
        d = np.array([np.cos(t), np.sin(t), 0])
        k = np.linspace(0, 1, 4)
        path = d * (q * .16) + np.outer(k * (.05 + .16 * q), d) + np.outer(np.sin(k * 1.9) * .22 * (1.1 - .5 * q), [0, 0, 1])
        a.tube(path, np.array([.013, .012, .010, .003]), lerp(srgb('#8a7a50'), srgb('#c86ab0' if i % 3 else '#e8a0d0'), k[:, None] ** 2), 4, w1=k * .8)


@reef('seagrass')
def seagrass(a):
    for i in range(fine(17, 9)):
        t, L = i * 2.39996, rng.uniform(.35, .85)
        d, s = np.array([np.cos(t), np.sin(t), 0]), np.array([-np.sin(t), np.cos(t), 0])
        k = np.linspace(0, 1, 5)
        c = d * (.03 + .10 * i / 17) + np.outer(k ** 2 * rng.uniform(.05, .22), d) + np.outer(k * L - .04, [0, 0, 1])
        w = .011 * np.sin(PI * np.clip(k * .8 + .2, 0, 1))[:, None]
        a.grid(np.stack([c - s * w, c + s * w], 1), lerp(srgb('#24401c'), srgb('#7a9a3a'), k[:, None, None]) * rng.uniform(.8, 1.2), w1=(k * L)[:, None])


@reef('kelp')
def kelp(a):
    for i in range(3):
        t, H = i * 2.1, rng.uniform(2.6, 4.4)
        base = np.array([np.cos(t), np.sin(t), 0]) * .18
        k = np.linspace(0, 1, fine(12, 6))
        path = base + np.stack([.25 * np.sin(k * 3 + i), .2 * np.sin(k * 4 + i * 2), k * H - .08], 1)
        a.tube(path, lerp(.022, .008, k), srgb('#4a4a18'), 4, w1=k * H * .5)
        for j in range(fine(16, 8)):
            q = (j + 1) / fine(16, 8)
            p = np.array([np.interp(q, k, path[:, c]) for c in range(3)])
            b = j * 2.4 + i
            d, L = np.array([np.cos(b), np.sin(b), .5]), rng.uniform(.45, .85)
            v = np.linspace(0, 1, 5)
            c = p + np.outer(v, d) * L * .8 + np.outer(v ** 2, [0, 0, -.12])
            s = np.array([-np.sin(b), np.cos(b), 0]) * .10
            w = np.sin(PI * np.clip(v * .9 + .08, 0, 1))[:, None]
            a.grid(np.stack([c - s * w, c + [0, 0, .012], c + s * w], 1), lerp(srgb('#3f4212'), srgb('#6f6a24'), v[:, None, None]) * rng.uniform(.8, 1.15), w1=(q * H * .5 + v * .35)[:, None])


@reef('starfish')
def starfish(a):
    n, m = 9, fine(50, 25)
    r, th = np.linspace(0, 1, n), np.linspace(0, 2 * PI, m)
    R, T = np.meshgrid(r, th, indexing='ij')
    arm = .30 + .70 * np.abs(np.cos(T * 2.5)) ** 2.6
    G = np.stack([np.cos(T) * R * arm * .16, np.sin(T) * R * arm * .16, .035 * (1 - R ** 1.6) + .004], -1)
    dots = smooth(.4, .8, noise3(G.reshape(-1, 3), 260, 3, 1)).reshape(R.shape)
    a.grid(G, lerp(srgb('#b83a18'), srgb('#f0a060'), dots[..., None]))


@reef('oyster')
def oyster(a):
    """A pearl oyster, open, with its pearl."""
    n, m = fine(9, 5), fine(22, 11)
    r, th = np.linspace(0, 1, n), np.linspace(0, 2 * PI, m)
    R, T = np.meshgrid(r, th, indexing='ij')
    x, y = np.sin(T) * R * .15, (1 - np.cos(T)) * .5 * R * .28
    rib = 1 + .06 * np.cos(T * 16)
    for tilt, sgn in ((.12, -1), (1.05, 1)):
        z = .045 * (1 - R ** 2) * rib
        for face, col in ((1, None), (-1, '#efe6e2')):
            q = z * sgn * (1 if face > 0 else .75)
            Y, Z = y * np.cos(tilt) - q * np.sin(tilt), y * np.sin(tilt) + q * np.cos(tilt)
            G = np.stack([x, -Y + .12, Z + .035], -1)
            C = srgb(col) if col else lerp(srgb('#4a4438'), srgb('#8a7e68'), (.5 + .5 * np.sin(R * 38))[..., None])
            a.grid(G if face * sgn > 0 else G[:, ::-1], C, mask=.1 if face > 0 else .9)
    V, F = ico(3 if animals.detail == 1 else 1)
    a.add(V * .030 + [0, -.02, .058], F, srgb('#fbf4ee'), 2, 0, 0, .97)


# -- lotuses --------------------------------------------------------------------------------

def petals(a, rows, tint, tipc, basec, veins=.07, k0=0):
    """rows: (count, open angle from upright, length, width, height of root, cup, how far it folds)."""
    for n, pitch, L, w, z, cup, fold in rows:
        for i in range(n):
            b = (i + .5 * (k0 % 2)) / n * 2 * PI + rng.uniform(-.06, .06)
            th = pitch * rng.uniform(.94, 1.06)
            d, s = np.array([np.sin(b), np.cos(b), 0]), np.array([np.cos(b), -np.sin(b), 0])
            nv, nu = fine(9, 5), fine(7, 3)
            v, u = np.linspace(0, 1, nv), np.linspace(-1, 1, nu)
            # A petal springs outward and curves up again towards its point.
            el = th + .42 * (.5 - v) * (1 if th < 1.0 else .8) if th > .2 else th + lerp(.42, -.62, v ** .8)
            st = L / (nv - 1)
            out = np.r_[0, np.cumsum(np.sin((el[1:] + el[:-1]) / 2) * st)]
            up = np.r_[0, np.cumsum(np.cos((el[1:] + el[:-1]) / 2) * st)]
            W = np.sin(PI * np.clip(v ** .85 * .80 + .185, 0, 1)) ** .75 * w / 2
            W[-1] = w * .012
            nn = -d * np.cos(el)[:, None] + np.outer(np.sin(el), [0, 0, 1])
            c = d * (.036 + out)[:, None] + np.outer(z + up, [0, 0, 1])
            G = c[:, None] + s * (u[None, :, None] * W[:, None, None]) + nn[:, None] * (cup * (u[None] ** 2) * W[:, None])[..., None]
            col = lerp(srgb(basec), srgb(tint), smooth(.05, .55, v)[:, None])
            col = lerp(col, srgb(tipc), (smooth(.55, 1.0, v) ** 1.4)[:, None])
            C = col[:, None] * (1 - veins * (.5 + .5 * np.cos(u * 21)))[None, :, None] * rng.uniform(.95, 1.04)
            a.grid(G, C, part=1, w1=(b / (2 * PI)) % 1, w2=np.clip(fold * th * .95 / 1.6, 0, 1), mask=v[:, None])
        k0 += 1


def heart(a, z, r=.052, h=.055, col='#d8c23a', stamens=70, green='#8a9a30'):
    """The seed cup, flat on top with its seeds, in a fringe of stamens."""
    k = np.array([.25, .5, .8, 1.0, 1.02, .9, .0])
    y = np.array([0, .2, .6, .92, 1.0, 1.04, 1.03])
    m = fine(20, 8)
    t = np.linspace(0, 2 * PI, m + 1)
    G = np.stack([np.outer(k, np.cos(t)) * r, np.outer(k, np.sin(t)) * r, np.repeat(z + y[:, None] * h, m + 1, 1)], -1)
    a.grid(G, lerp(srgb(green), srgb(col), smooth(.2, .9, y)[:, None, None]))
    if animals.detail == 1:
        for i in range(12):
            q, b = np.sqrt((i + .4) / 12) * r * .82, i * 2.39996
            V, F = ico(1)
            a.add(V * [.006, .006, .004] + [np.cos(b) * q, np.sin(b) * q, z + h * 1.05], F, srgb('#6a7a24'), 0)
    for i in range(fine(stamens, 16) if stamens else 0):
        b, e = i * 2.39996, rng.uniform(.55, 1.05)
        d = np.array([np.cos(b), np.sin(b), 0])
        p = d * r * .55 + [0, 0, z + .004]
        q = p + (d * np.sin(e) + np.array([0, 0, 1]) * np.cos(e)) * rng.uniform(.055, .075)
        s = np.array([-d[1], d[0], 0]) * .0022
        a.grid(np.array([[p - s * .5, p + s * .5], [q - s, q + s]]), np.array([[srgb('#fff2c0')] * 2, [srgb('#f2b81c')] * 2]))


def stem(a, z0, z1, r=.008, col='#5c7a34', bend=.05):
    k = np.linspace(0, 1, 6)
    a.tube(np.stack([bend * np.sin(k * 2.6) * (1 - k), bend * .5 * np.sin(k * 4) * (1 - k), lerp(z0, z1, k)], 1), lerp(r * 1.3, r, k), lerp(srgb('#4a5428'), srgb(col), k[:, None]), fine(6, 4))


def round_leaf(a, R, z, cup, notch=0.0, col='#4f8a5c', back='#7a9a6a', beads=True, wave=.02, vein='#a8c890', C0=None):
    n, m = fine(9, 5), 48 if animals.detail == 1 else 16
    r, t = np.linspace(0, 1, n), np.linspace(notch / 2, 2 * PI - notch / 2, m + 1)
    Rr, T = np.meshgrid(r, t, indexing='ij')
    rim = 1 + .025 * np.sin(T * 5 + 1) + .018 * np.sin(T * 11)
    if notch:
        rim = rim * lerp(1, .92, np.exp(-np.minimum(T - t[0], t[-1] - T) * 7))
    Z = z + cup * R * Rr ** 1.6 + wave * R * np.sin(T * 7 + 2) * Rr ** 3 + wave * .7 * R * np.sin(T * 3) * Rr ** 2
    G = np.stack([np.sin(T) * Rr * R * rim, np.cos(T) * Rr * R * rim, Z], -1)
    v = np.broadcast_to(np.arange(m + 1)[None] % 2, Rr.shape)      # a vein to every other point of the net
    c = lerp(srgb(vein), srgb(col), lerp(.45, 1, np.maximum(v, smooth(.75, 1, Rr)))[..., None])
    c = c * lerp(1.12, .88, Rr)[..., None] * (1 + .10 * noise3(G.reshape(-1, 3), 14, 3).reshape(Rr.shape))[..., None]
    c = lerp(c, srgb('#c8d8a8'), smooth(.10, .02, Rr)[..., None] * .8)
    c = lerp(c, srgb('#8a5a2c'), (smooth(.90, 1.0, Rr) * smooth(.1, .6, np.sin(T * 2 + 1)) * .55)[..., None])
    a.grid(G[:, ::-1], c[:, ::-1], mask=.45)
    if beads and animals.detail == 1:
        for i in range(5):              # drops of water, standing on the leaf like glass
            q, b, s = rng.uniform(.10, .75) * R, rng.uniform(.6, 5.6), rng.uniform(.006, .016)
            V, F = ico(2)
            zz = z + cup * R * (q / R) ** 1.6 + s * .5
            a.add(V * [s, s, s * .62] + [np.sin(b) * q, np.cos(b) * q, zz], F, lerp(srgb(col), srgb('#ffffff'), .55), 2, 0, 0, .99)


def lotus(tint, tipc, basec):
    def fn(a):
        petals(a, [(8, 1.30, .180, .085, .030, .55, 1.0), (8, .98, .185, .090, .038, .60, .95), (8, .66, .170, .082, .044, .65, .85), (6, .40, .140, .070, .048, .70, .75)], tint, tipc, basec)
        heart(a, .040)
        stem(a, -2.2, .040, .0085)
    return fn


def bud(a):
    petals(a, [(5, .15, .150, .100, 0, .80, 0), (5, .10, .158, .092, .002, .80, 0), (4, .05, .160, .080, .004, .80, 0)], '#e87aa0', '#c8386a', '#cfe0a0', .12)
    stem(a, -2.2, .008, .0085)


def pod(a):
    """When the petals have fallen: the seed head, drying brown."""
    heart(a, 0, .058, .070, '#8a7a3a', 0, '#6a5a28')
    stem(a, -2.2, .004, .0085, '#7a7038')


def leaf_flat(a):
    round_leaf(a, .36, 0, .02)
    stem(a, -2.2, -.004, .007)


def leaf_up(a):
    round_leaf(a, .34, 0, .30, wave=.05)
    stem(a, -2.6, .0, .009, bend=.10)


def lily(a):
    petals(a, [(7, 1.22, .115, .034, .012, .35, 1.0), (7, .92, .115, .033, .016, .35, .95), (7, .60, .100, .029, .018, .35, .9)], '#8a9af0', '#4a5ae0', '#f4f4ff', .05)
    heart(a, .014, .016, .012, '#f0c030', 40, '#e0b030')
    stem(a, -2.2, .012, .005, '#6a5a3a')


def lily_pad(a):
    round_leaf(a, .17, 0, .01, notch=.30, col='#4a7a34', beads=False, vein='#7a9a4a')


PLANTS = dict(lotus=lotus('#f6b8cc', '#e0407c', '#fdf2e0'), whitelotus=lotus('#fbf6f0', '#f6c8d8', '#f4f6d8'), bud=bud, pod=pod, leaf=leaf_flat, leafup=leaf_up, lily=lily, lilypad=lily_pad)


def plant(name, fn):
    def run(mat):
        global rng
        rng = np.random.default_rng(sum(map(ord, name)))
        a = Thing(name)
        fn(a)
        a.finish(mat, .06)
    return run


KINDS = dict(rohu=rohu, gold=koi, sardine=sardine, butterfly=butterfly, tang=tang, parrot=parrot, snapper=snapper, grouper=grouper, shark=shark, dolphin=dolphin, ray=ray, turtle=turtle)
KINDS.update({k: v for k, v in REEF.items()})
KINDS.update({k: plant(k, v) for k, v in PLANTS.items()})


def main(out, *only):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mat = plain_material('Hide')
    for k, fn in KINDS.items():
        if not only or k in only:
            for d in (1.0, FAR):
                animals.detail = d
                fn(mat)
    export(out)


if __name__ == '__main__':
    main(*sys.argv[1:])
