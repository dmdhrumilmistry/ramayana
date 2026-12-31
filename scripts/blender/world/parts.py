"""The solid pieces of Lanka: domes, kiosks, towers, vaults, arches, columns,
balconies, the Pushpaka, weapons. Light meshes that wear the baked sheet
(sheet.py); the game merges them into districts.

    python parts.py out.glb
"""

import os
import sys

import bpy
import numpy as np

from model import (Model, Mat, WALL, MARBLE, STONE, DARK, GOLD, RED, WOOD, ROOF, LIT, LEAF, PINK, GEM,
                   rect, circle, arch, lotus_outline, unit, lerp, smooth, srgb)
from core import Surface
from sheet import TILES, SIZE, PAD
from furniture import FURNITURE
from wayside import WAYSIDE
from bazaar import BAZAAR

PI = np.pi


# -- helpers ---------------------------------------------------------------------------------

def wall4(m, w, d, z, h, tiles, mat=WALL, y=0.0, n=1):
    """Four walls of a box, each side wearing tiles (front/back, sides)."""
    for i, (sw, sd) in enumerate(((w, d), (d, w), (w, d), (d, w))):
        with m.at(0, y, z, yaw=i * PI / 2):
            t = tiles[i % len(tiles)]
            k = n if i % 2 == 0 else max(1, round(n * d / w))
            for j in range(k):
                x0, x1 = -sw / 2 + sw * j / k, -sw / 2 + sw * (j + 1) / k
                m.add([(x0, -sd / 2, 0), (x1, -sd / 2, 0), (x1, -sd / 2, h), (x0, -sd / 2, h)], [[0, 1, 2], [0, 2, 3]], mat, UV=[(0, 0), (1, 0), (1, 1), (0, 1)], tile=t)


def ring4(m, w, d, z, h, out, tile, mat=WALL, slope=0.0, n=1, top=True, under=True, roof='roof'):
    """A band round a box standing `out` from it: a cornice or an eave. With
    slope the top falls outward like a tiled canopy."""
    for i, (sw, sd) in enumerate(((w, d), (d, w), (w, d), (d, w))):
        with m.at(0, 0, z, yaw=i * PI / 2):
            a, b = sw / 2, sw / 2 + out
            y0, y1 = -sd / 2, -sd / 2 - out
            k = n if i % 2 == 0 else max(1, round(n * d / w))
            for j in range(k):
                u0, u1 = j / k * 2 - 1, (j + 1) / k * 2 - 1
                q = [(0, 0), (1, 0), (1, 1), (0, 1)]
                m.add([(b * u0, y1, 0), (b * u1, y1, 0), (b * u1, y1, h), (b * u0, y1, h)], [[0, 1, 2], [0, 2, 3]], mat, UV=q, tile=tile)
                if top:
                    m.add([(b * u0, y1, h), (b * u1, y1, h), (a * u1, y0, h + slope), (a * u0, y0, h + slope)], [[0, 1, 2], [0, 2, 3]], mat, UV=q, tile=roof if slope else 'marble')
                if under:
                    m.add([(a * u0, y0, 0), (a * u1, y0, 0), (b * u1, y1, 0), (b * u0, y1, 0)], [[0, 1, 2], [0, 2, 3]], mat, UV=q, tile='eave' if slope else 'plaster')


ONION = [(0.36, 0.0), (0.44, 0.045), (0.485, 0.12), (0.50, 0.21), (0.488, 0.31), (0.447, 0.41), (0.378, 0.51), (0.290, 0.60), (0.198, 0.68), (0.118, 0.755), (0.062, 0.83), (0.03, 0.91), (0.012, 1.0)]


def onion(m, w, h, z=0.0, mat=GOLD, seg=36, laps=6, petals=16, tile='dome', lite=False):
    if lite:
        m.lathe([(r * w, y * h * 0.94 + 0.06 * h) for r, y in [ONION[i] for i in (0, 1, 3, 5, 7, 9, 12)]], 0, 0, z, mat, seg=12, laps=4, tile=tile)
        m.lathe([(0.45 * w, 0), (0.43 * w, 0.05 * h), (0.36 * w, 0.07 * h)], 0, 0, z, mat, seg=12, sharp=40, tile='gold')
        return
    m.lathe([(r * w, y * h * 0.94 + 0.06 * h) for r, y in ONION], 0, 0, z, mat, seg=seg, laps=laps, tile=tile)
    m.lathe([(0.40 * w, 0), (0.44 * w, 0.012 * h), (0.43 * w, 0.045 * h), (0.37 * w, 0.065 * h)], 0, 0, z, mat, seg=seg, sharp=40, tile='gold')
    for i in range(petals):
        with m.at(0, 0, z + 0.03 * h, yaw=i / petals * 2 * PI):
            m.petal(0, -0.40 * w, 0, 2.2 * PI * 0.40 * w / petals, 0.17 * h, mat, thick=0.22, pitch=0.42, n=4, rib=False, tile='gold')
    for i in range(8 if petals else 0):
        with m.at(0, 0, z + 0.80 * h, yaw=(i + 0.5) / 8 * 2 * PI):
            m.petal(0, -0.045 * w, 0, 0.07 * w, 0.12 * h, mat, thick=0.2, pitch=0.8, n=3, rib=False, tile='gold')


def kalasha(m, w, h, z=0.0, seg=10):
    p = [(0.30, 0), (0.34, 0.03), (0.18, 0.07), (0.40, 0.15), (0.50, 0.24), (0.44, 0.34), (0.18, 0.41), (0.30, 0.45), (0.14, 0.50), (0.22, 0.56), (0.24, 0.62), (0.13, 0.72), (0.05, 0.86), (0.0, 1.0)]
    m.lathe([(r * w, y * h) for r, y in p], 0, 0, z, GOLD, seg=seg, tile='gold')


def column(m, h, r, mat=MARBLE, seg=10, gold=True, x=0, y=0, z=0, lite=False):
    if lite:
        p = [(1.6, 0), (1.6, 0.07), (1.0, 0.12), (0.92, 0.82), (1.65, 0.93), (1.65, 1.0)]
        m.lathe([(a * r, b * h) for a, b in p], x, y, z, mat, seg=6, sharp=50, tile='marble' if mat is MARBLE else mat.tile)
        return
    p = [(1.7, 0), (1.7, 0.05), (1.25, 0.075), (1.45, 0.105), (1.0, 0.14), (1.06, 0.45), (0.90, 0.78), (1.12, 0.80), (0.95, 0.825), (1.45, 0.90), (1.75, 0.935), (1.75, 1.0)]
    m.lathe([(a * r, b * h) for a, b in p], x, y, z, mat, seg=seg, sharp=50, tile='marble' if mat is MARBLE else mat.tile)
    if gold:
        m.lathe([(1.02 * r, 0.42 * h), (1.22 * r, 0.435 * h), (1.02 * r, 0.45 * h)], x, y, z, GOLD, seg=seg, tile='gold')


def arcade(m, w, h, t, mat=MARBLE, frame=GOLD):
    """A cusped arch cut in a slab, standing between two columns."""
    o = arch(0, -0.01, w * 0.82, h * 0.80, h * 0.34, cusps=5, depth=0.16, n=12)
    m.slab(np.concatenate([[(-w / 2, 0)], [o[0]], o[:1:-1], [o[1]], [(w / 2, 0), (w / 2, h), (-w / 2, h)]]), -t / 2, t / 2, mat, tile='marble')
    m.slab(np.concatenate([[(-w / 2, 0)], [o[0]], o[:1:-1], [o[1]], [(w / 2, 0), (w / 2, h), (-w / 2, h)]]) * [-1, 1], -t / 2, t / 2, mat, tile='marble') if False else None


# -- the parts -----------------------------------------------------------------------------------

def dome(m):
    onion(m, 1, 1, seg=24, laps=8, petals=0)


def dome_d(m):
    """The petals round a dome's foot and at its crown, seen from near by."""
    n = 18
    for i in range(n):
        with m.at(0, 0, 0.03, yaw=i / n * 2 * PI):
            m.petal(0, -0.40, 0, 2.2 * PI * 0.40 / n, 0.17, GOLD, thick=0.24, pitch=0.42, n=9, rib=True, tile='gold')
    for i in range(8):
        with m.at(0, 0, 0.80, yaw=(i + 0.5) / 8 * 2 * PI):
            m.petal(0, -0.045, 0, 0.07, 0.12, GOLD, thick=0.2, pitch=0.8, n=7, rib=True, tile='gold')


def crownpot(m):
    """The kalaśa on a great dome, turned finely enough to stand beside."""
    kalasha(m, 1, 1, seg=18)


def domelet(m):
    onion(m, 1, 1, lite=True)


def dome_white(m):
    onion(m, 1, 1, mat=MARBLE, seg=24, laps=6, petals=12, tile='marble')


def finial(m):
    p = [(0.30, 0), (0.18, 0.07), (0.50, 0.23), (0.18, 0.41), (0.28, 0.46), (0.14, 0.51), (0.24, 0.62), (0.0, 1.0)]
    m.lathe(p, 0, 0, 0, GOLD, seg=8, tile='gold')


def chhatri(m, white=False):
    """A pillared kiosk, 1 unit wide, 1.9 high with its finial."""
    chhatri_legs(m)
    chhatri_top(m, white)


def chhatri_legs(m):
    m.box(0, 0, 0, 1.0, 1.0, 0.07, MARBLE, faces='fblrt', tile='marble')
    for a in (-1, 1):
        for b in (-1, 1):
            column(m, 0.60, 0.038, x=a * 0.40, y=b * 0.40, z=0.07, lite=True)
    for i in range(4):
        with m.at(0, 0, 0.36, yaw=i * PI / 2):
            o = arch(0, 0, 0.72, 0.24, 0.22, cusps=3, depth=0.2, n=5)
            top = o[2:]
            q = np.concatenate([[(-0.40, 0.31), (-0.40, 0.0)], top[::-1], [(0.40, 0.0), (0.40, 0.31)]])
            m.slab(q, -0.41, -0.41, MARBLE, tile='marble')
            with m.at(0, 0, 0, yaw=PI):
                m.slab(q, 0.39, 0.39, MARBLE, tile='marble')


def chhatri_top(m, white=False):
    ring4(m, 0.86, 0.86, 0.66, 0.045, 0.20, 'gems', slope=0.10)
    m.box(0, 0, 0.74, 0.80, 0.80, 0.13, MARBLE, faces='fblrt', tile='lotus')
    with m.at(0, 0, 0.87):
        onion(m, 0.84, 0.66, mat=MARBLE if white else GOLD, tile='marble' if white else 'dome', lite=True)
        kalasha(m, 0.15, 0.36, z=0.62, seg=5)


def chhatri_top_white(m):
    chhatri_top(m, True)


def kuta(m, s, gold=True):
    """The little corner shrine of a tower's storey."""
    wall4(m, s * 0.8, s * 0.8, 0, s * 0.62, ['niche'])
    ring4(m, s * 0.8, s * 0.8, s * 0.62, s * 0.08, s * 0.14, 'gold', slope=s * 0.12, under=False)
    m.lathe([(0.30 * s, 0), (0.40 * s, 0.10 * s), (0.36 * s, 0.24 * s), (0.18 * s, 0.38 * s), (0.05 * s, 0.46 * s), (0, 0.62 * s)], 0, 0, s * 0.72, GOLD, seg=8, tile='gold')


def shala(m, L, s):
    """The oblong wagon-roofed shrine between them."""
    wall4(m, L, s * 0.7, 0, s * 0.62, ['window', 'niche'], n=2)
    ring4(m, L, s * 0.7, s * 0.62, s * 0.08, s * 0.14, 'gold', slope=s * 0.10, under=False)
    with m.at(0, 0, s * 0.72):
        vault(m, L * 1.02, s * 0.66, s * 0.46, n=8, tile='roof', mat=ROOF)


def vault(m, L, d, h, n=12, tile='dome', mat=GOLD, gable=True):
    """A wagon roof running along X, with horseshoe gables."""
    a = np.linspace(0, PI, n + 1)
    y = -np.cos(a) * d / 2 * (1 + 0.10 * np.sin(a * 2) ** 2)
    z = np.sin(a) ** 0.8 * h
    z[n // 2] *= 1.06
    k = max(1, int(round(L / max(h, 1e-3) / 1.6)))
    for j in range(k):
        x0, x1 = -L / 2 + L * j / k, -L / 2 + L * (j + 1) / k
        for s0, s1, flip in ((0, n // 2, False), (n // 2, n, True)):
            idx = np.arange(s0, s1 + 1)
            G = np.stack([np.stack([np.full(len(idx), x), y[idx], z[idx]], 1) for x in (x0, x1)], 1)
            u = np.linspace(0, 1, len(idx))
            UV = np.stack([np.repeat([[0, 1]], len(idx), 0), np.repeat(((1 - u) if flip else u)[:, None], 2, 1)], -1)
            m.grid(G, mat, UV=UV, tile=tile)
    if gable:
        o = np.stack([y, z], 1)
        for s in (-1, 1):
            with m.at(s * L / 2, 0, 0, yaw=s * PI / 2):
                big = np.concatenate([o * 1.12, [(d * 0.56, -0.02 * h), (-d * 0.56, -0.02 * h)]])
                hole = arch(0, h * 0.10, d * 0.46, h * 0.66, h * 0.36, n=6)
                m.slab(big, -0.05 * h, 0.0, GOLD, holes=[hole], tile='gold')
                m.add([(q[0], -0.004, q[1]) for q in hole], [[0, i, i + 1] for i in range(1, len(hole) - 1)], LIT, UV=[(0.5, 0.5)] * len(hole), tile='lit')
        for x in np.linspace(-L * 0.4, L * 0.4, max(2, k)) if n > 9 else ():
            m.lathe([(0.05 * h, 0), (0.10 * h, 0.08 * h), (0.03 * h, 0.16 * h), (0, 0.34 * h)], x, 0, h * 1.04, GOLD, seg=6, tile='gold')


def shrines(m, i, tiers, b, z, th):
    """The small shrines standing on one storey's ledge."""
    if i == tiers - 1:
        return
    nw = (1 - (i + 1) / tiers * 0.72) * 0.80
    s = (b - nw) / 2 + 0.030
    s2 = min(s * 1.25, th * 0.75)
    for a in (-1, 1):
        for c in (-1, 1):
            with m.at(a * (b / 2 - s * 0.42), c * (b / 2 - s * 0.42), z + th * 0.9):
                kuta(m, s2)
    for k in range(4):
        with m.at(0, 0, z + th * 0.9, yaw=k * PI / 2):
            with m.at(0, -(b / 2 - s * 0.42), 0):
                shala(m, b * 0.40, s2)


def vimana(tiers, detail=None):
    def fn(m):
        """A stepped temple tower, 1 wide and 1 high."""
        th = 1 / tiers
        for i in range(tiers):
            t = i / tiers
            w = 1 - t * 0.72
            z = i * th
            b = w * 0.80
            if detail:
                shrines(m, i, tiers, b, z, th)
                continue
            wall4(m, b, b, z, th * 0.80, ['window' if i % 2 == 0 else 'triple'], n=2 if i < tiers - 1 else 1)
            # A bay standing forward in the middle of each side.
            for k in range(4):
                with m.at(0, 0, z, yaw=k * PI / 2):
                    c = b * 0.36
                    m.box(0, -b / 2, 0, c, 0.06 * w, th * 0.80, WALL, faces='flr', tile='niche')
            ring4(m, b, b, z + th * 0.78, th * 0.09, 0.055 * w + 0.01, 'gold', slope=th * 0.07, n=3)
    return fn


def barrel(m):
    """A great wagon roof: 1 long, 1 deep, half a unit high. Each end is a
    carved gable: gilded bands round a painted wall, a bay of windows with a
    shrine at either hand, a ledge to stand them on and a crest of flames."""
    h, n = 0.5, 16
    vault(m, 1.0, 1.0, h, n=n, gable=False)
    a = np.linspace(0, PI, n + 1)
    y = -np.cos(a) / 2 * (1 + 0.10 * np.sin(a * 2) ** 2)
    z = np.sin(a) ** 0.8 * h
    z[n // 2] *= 1.06
    o = np.stack([y, z], 1)

    def curve(k):
        """The gable's outline drawn in toward the middle of its foot."""
        return o * k

    def band(k0, k1, y0, y1, tile):
        """A strip round the curve between two outlines, with the edge that stands out from what lies under it."""
        p, q = curve(k0), curve(k1)
        for i in range(0, n, 2):
            j = slice(i, i + 3)
            F = np.stack([np.stack([c[j, 0], np.full(3, yy), c[j, 1]], 1) for c, yy in ((q, y1), (p, y0))])
            u = np.linspace(0, 1, 3)
            m.grid(F, GOLD, UV=np.stack([np.stack([u, 0 * u], 1), np.stack([u, 0 * u + 1], 1)]), tile=tile)
        m.grid(np.stack([np.stack([q[:, 0], np.full(n + 1, yy), q[:, 1]], 1) for yy in (0.0, y1)]), GOLD, tile='gold')

    for s in (-1, 1):
        with m.at(s * 0.5, 0, 0, yaw=s * PI / 2):
            # The lip of the roof stands out over the end wall.
            big = curve(1.05)
            for c, inward in ((big, False), (curve(0.94), True)):
                G = np.stack([np.stack([c[:, 0], np.full(n + 1, yy), c[:, 1]], 1) for yy in (-0.030, 0.012)])
                m.grid(G if inward else G[:, ::-1], GOLD, tile='gold')
            band(1.05, 0.94, -0.030, -0.030, 'gems')
            band(0.94, 0.82, -0.016, -0.012, 'vine')
            w = curve(0.83)
            m.slab(w[::-1] if w[0, 0] > w[-1, 0] else w, -0.002, 0.004, WALL, tile='plaster')
            # What stands in it: windows, a shrine on either side, small ones above.
            m.box(0, -0.008, 0.045, 0.30, 0.016, 0.27, WALL, faces='f', tile='triple')
            m.box(0, -0.008, 0.045, 0.30, 0.016, 0.27, MARBLE, faces='lrt', tile='marble')
            for e in (-1, 1):
                m.box(e * 0.245, -0.005, 0.045, 0.15, 0.010, 0.20, WALL, faces='flrt', tile='niche')
                m.box(e * 0.160, -0.013, 0.045, 0.022, 0.026, 0.275, MARBLE, faces='flrt', tile='marble')
            m.box(0, -0.016, 0.318, 0.36, 0.032, 0.022, GOLD, faces='flrtu', tile='gems')
            m.slab(circle(0, 0.375, 0.030, 12), -0.014, 0.0, GOLD, tile='panel')
            m.box(0, -0.018, 0.0, 0.92, 0.036, 0.045, MARBLE, faces='flrt', tile='lotus')
            # Flames along the crest, the tallest at the top.
            for k in range(1, 8):
                i = k * 2
                t = o[min(i + 1, n)] - o[i - 1]
                top = k == 4
                with m.at(big[i, 0], -0.010, big[i, 1] - 0.004, roll=np.arctan2(-t[1], t[0])):
                    m.petal(0, 0, 0, 0.040, 0.12 if top else 0.060, GOLD, thick=0.18, n=5, tile='gold')
                    m.petal(0, 0, 0, 0.040, 0.12 if top else 0.060, GOLD, thick=-0.18, n=5, tile='gold')


def arch_torana(m):
    """A golden cusped arch, 1 wide, half high, with makaras at its feet."""
    o = arch(0, 0, 0.90, 0.40, 0.40, cusps=7, depth=0.10, n=14)
    i = o[2:]
    b = arch(0, 0, 1.06, 0.56, 0.54, n=14)[2:]
    # As a band of quads between the two curves.
    for y0, sgn in ((-0.05, 1), (0.05, -1)):
        G = np.stack([np.stack([i[:, 0], np.full(len(i), y0), i[:, 1]], 1), np.stack([b[:, 0], np.full(len(b), y0), b[:, 1]], 1)])
        if sgn > 0:
            G = G[:, ::-1]
        k = 4
        n = G.shape[1]
        for j in range(k):
            a, c = j * (n - 1) // k, (j + 1) * (n - 1) // k
            m.grid(G[:, a:c + 1], GOLD, tile='gems')
    for q, inward in ((i, True), (b, False)):
        G = np.stack([np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1) for y in (-0.05, 0.05)])
        m.grid(G if inward else G[:, ::-1], GOLD, tile='gold')
    for k in range(9):
        a = PI * (0.08 + 0.84 * k / 8)
        with m.at(np.cos(a) * 0.53, 0, max(0.04, np.sin(a) ** 0.9 * 0.53), roll=PI / 2 - a):
            m.petal(0, 0.0, 0, 0.09, 0.11 if k != 4 else 0.17, GOLD, thick=0.3, n=5, tile='gold')
            m.petal(0, 0.0, 0, 0.09, 0.11 if k != 4 else 0.17, GOLD, thick=-0.3, n=5, tile='gold')
    for s in (-1, 1):       # makara scrolls
        t = np.linspace(0, 1, 14)
        a = t * 5.2
        r = 0.085 * (1 - 0.8 * t)
        m.tube(np.stack([s * (0.49 + np.cos(a) * r * 0.9), 0 * t, 0.07 + np.sin(a) * r], 1), 0.030 * (1 - 0.6 * t), GOLD, seg=7, tile='gold')


def post(m):
    """A torana's gilded post: 1 high."""
    column(m, 1.0, 0.052, mat=GOLD, seg=14, gold=False)
    for z in (0.26, 0.56):
        m.lathe([(0.052, 0), (0.072, 0.012), (0.072, 0.03), (0.052, 0.042)], 0, 0, z, GOLD, seg=14, laps=2, tile='gems')


def pillar(m):
    column(m, 1.0, 0.055, seg=10)


def column_near(m):
    column(m, 1.0, 0.06, seg=18)
    for i in range(12):
        with m.at(0, 0, 0.83, yaw=i / 12 * 2 * PI):
            m.petal(0, -0.056, 0, 0.034, 0.075, GOLD, thick=0.2, pitch=0.35, n=4, rib=False, tile='gold')


def jharokha(m):
    """A hanging window: 3.2 m wide, 1.2 deep, 5.4 high with its dome."""
    w, d = 3.0, 1.15
    for s in (-1, 0, 1):
        t = np.linspace(0, 1, 6)
        m.sweep(np.stack([0 * t + s * 1.25, -d * t ** 1.7 + 0.05, -1.05 + 1.05 * t], 1), [(-0.14, 0), (-0.14, 0.10), (0, 0.20), (0.14, 0.10), (0.14, 0)], MARBLE, up=(0, -0.7, -0.7), tile='marble')
    m.box(0, -d / 2, 0, w + 0.25, d + 0.12, 0.22, MARBLE, faces='flru', tile='lotus')
    m.box(0, -d / 2, 0.22, w, d, 2.75, WALL, faces='f', tile='triple')
    m.box(0, -d / 2, 0.22, w, d, 2.75, WALL, faces='lr', tile='window')
    for s in (-1, 1):
        column(m, 2.75, 0.09, x=s * w / 2, y=-d, z=0.22, lite=True)
    # A canopy, and a bangla roof with finials.
    n = 9
    x = np.linspace(-1, 1, n)
    bow = 0.30 * (1 - x ** 2)
    G = np.stack([np.stack([x * (w / 2 + 0.45), np.full(n, -d - 0.45), 2.86 + bow * 0.5], 1),
                  np.stack([x * (w / 2 + 0.2), np.full(n, -d * 0.7), 3.45 + bow], 1),
                  np.stack([x * (w / 2 + 0.0), np.full(n, -d * 0.1), 3.75 + bow * 1.3], 1),
                  np.stack([x * (w / 2 + 0.0), np.full(n, 0.0), 3.75 + bow * 1.3], 1)])
    m.grid(G, GOLD, tile='dome')
    for s in (-1, 1):
        k = 0 if s < 0 else n - 1
        q = [G[0, k], G[1, k], G[2, k], G[3, k], (s * w / 2, 0, 2.86)]
        m.add(q, [[0, i, i + 1] if s > 0 else [0, i + 1, i] for i in range(1, 4)], MARBLE, UV=[(0, 0), (0.3, 1), (0.6, 1), (1, 1), (1, 0)], tile='marble')
    m.box(0, -d / 2 - 0.2, 2.80, w + 0.9, d + 0.42, 0.10, MARBLE, faces='flru', tile='gems')
    with m.at(0, -d * 0.35, 4.10):
        kalasha(m, 0.42, 0.95, seg=6)
    for s in (-1, 1):
        with m.at(s * 1.1, -d * 0.35, 3.90):
            kalasha(m, 0.30, 0.65, seg=5)


def balcony(m):
    """A railed balcony on corbels: 1 unit wide (stretched along X), metres deep."""
    d = 2.6
    m.box(0, -d / 2, 0, 1.0, d, 0.28, MARBLE, faces='flrtu', tile='marble')
    m.box(0, -d, 0.28, 1.0, 0.16, 1.05, MARBLE, faces='fbt', tile='parapet')


def corbel(m):
    t = np.linspace(0, 1, 7)
    m.sweep(np.stack([0 * t, -2.2 * t ** 1.6 + 0.05, -1.3 + 1.3 * t], 1), [(-0.18, 0), (-0.18, 0.14), (0, 0.26), (0.18, 0.14), (0.18, 0)], MARBLE, up=(0, -0.7, -0.7), tile='marble')


def merlon(m):
    """A battlement shaped like a lotus bud: 1 wide, 1.3 high, 0.5 thick."""
    o = np.array([(-0.42, 0), (0.42, 0), (0.46, 0.35), (0.40, 0.65), (0.22, 0.92), (0.06, 1.08), (0, 1.3), (-0.06, 1.08), (-0.22, 0.92), (-0.40, 0.65), (-0.46, 0.35)])
    m.slab(o, -0.25, 0.25, GOLD, bevel=0.05, tile='gold')
    m.slab(o * [-1, 1], -0.25, -0.2, GOLD, tile='gold') if False else None
    with m.at(0, 0, 0, yaw=PI):
        m.slab(o, -0.25, -0.2, GOLD, tile='gold')
    m.petal(0, -0.26, 0.18, 0.40, 0.72, GOLD, thick=0.2, n=5, tile='gold')


def tower(m):
    """A round tower of the golden wall: 4.4 m radius, 24 high."""
    p = [(4.9, 0), (4.9, 0.9), (4.5, 1.4), (4.4, 1.5)]
    m.lathe(p, 0, 0, 0, GOLD, seg=24, laps=6, sharp=40, tile='gold')
    for i in range(4):
        z = 1.5 + i * 4.9
        r = 4.4 - 0.05 * i
        m.lathe([(r, 0), (r - 0.05, 4.3)], 0, 0, z, GOLD, seg=24, laps=6, tile='fort')
        m.lathe([(r - 0.05, 4.3), (r + 0.28, 4.45), (r + 0.28, 4.75), (r - 0.05, 4.9)], 0, 0, z, GOLD, seg=24, laps=6, sharp=30, tile='gold')
    m.lathe([(4.25, 21.1), (5.3, 22.6), (5.3, 23.0)], 0, 0, 0, GOLD, seg=24, laps=6, sharp=30, tile='lotus')
    m.lathe([(5.3, 23.0), (5.3, 24.0)], 0, 0, 0, GOLD, seg=24, laps=6, tile='parapet')
    m.lathe([(5.3, 24.0), (4.9, 24.0), (4.9, 23.2), (0, 23.2)], 0, 0, 0, STONE, seg=24, sharp=30, tile='stone')


def lamppost(m):
    """A standing oil lamp, 3.3 m to its flame."""
    def bead(z, r, h, core):
        a = np.linspace(-0.42 * PI, 0.42 * PI, 5)
        return [(core + (r - core) * np.cos(t), z + h * np.sin(t)) for t in a]
    p = [(0.40, 0), (0.40, 0.10), (0.33, 0.13), (0.30, 0.20), (0.20, 0.27), (0.12, 0.36)]
    p += bead(0.45, 0.17, 0.07, 0.08) + [(0.075, 0.60), (0.065, 1.35)] + bead(1.46, 0.13, 0.07, 0.065)
    p += [(0.062, 1.62), (0.055, 2.56)] + bead(2.68, 0.14, 0.08, 0.055) + [(0.08, 2.80), (0.24, 2.88), (0.42, 3.02), (0.48, 3.14), (0.42, 3.12), (0.0, 3.04)]
    m.lathe(p, 0, 0, 0, GOLD, seg=12, sharp=50, tile='gold')
    for i in range(6):
        with m.at(0, 0, 2.86, yaw=i / 6 * 2 * PI):
            m.petal(0, -0.20, 0, 0.32, 0.34, GOLD, thick=0.2, pitch=0.9, n=3, rib=False, tile='gold')


def flame(m):
    """A lamp's flame: about 1 unit, drawn as light."""
    m.lathe([(0.0, -0.9), (0.55, -0.6), (0.85, -0.1), (0.72, 0.45), (0.36, 1.0), (0.0, 1.6)], 0, 0, 0, GEM, seg=8, tile='gem')


def gem(m):
    n = 8
    a = np.arange(n) / n * 2 * PI
    V = np.concatenate([np.stack([np.cos(a) * 0.5, 0 * a, np.sin(a) * 0.5], 1), np.stack([np.cos(a) * 0.3, 0 * a - 0.28, np.sin(a) * 0.3], 1)])
    F = []
    for i in range(n):
        j = (i + 1) % n
        F += [[i, j, n + j], [i, n + j, n + i]]
    F += [[n, n + i, n + i + 1] for i in range(1, n - 1)]
    m.add(V, F, GEM, UV=np.clip(V[:, [0, 2]] + 0.5, 0, 1), tile='gem')
    m.lathe([(0.50, 0), (0.62, 0.05), (0.62, 0.12), (0.5, 0.14)], 0, 0, 0, GOLD, seg=10, tile='gold') if False else None


def garland(m):
    """A hanging string of marigolds and leaves, 1 long."""
    rng = np.random.default_rng(3)
    for i in range(9):
        z = -0.06 - i * 0.105
        m.lathe([(0, -0.05), (0.075, -0.02), (0.075, 0.025), (0, 0.05)], 0, 0, z, GOLD if i % 3 else PINK, seg=6, tile='gold' if False else ('pink' if i % 3 == 0 else 'marigold'))
    for i in range(5):
        with m.at(0, 0, -0.10 - i * 0.2, yaw=rng.uniform(0, 6)):
            m.petal(0, -0.04, 0, 0.10, 0.16, LEAF, thick=0.1, pitch=2.2, n=3, rib=False, tile='leaf')


def pennant(m):
    """A swallow-tailed flag, 1 long and 1 high at the hoist."""
    n = 12
    x = np.linspace(0, 1, n + 1)
    y = 0.10 * np.sin(x * 7.5) * x ** 0.6
    top = 0.5 - 0.10 * x
    bot = -0.5 + 0.10 * x
    mid = np.where(x > 0.7, (x - 0.7) / 0.3, 0)
    G = np.stack([np.stack([x, y, bot], 1), np.stack([x - 0.30 * mid, y, 0 * x - 0.02], 1), np.stack([x - 0.30 * mid, y, 0 * x + 0.02], 1), np.stack([x, y, top], 1)])
    m.grid(G, WALL, tile='white')


def swan(m):
    """The swan that draws the Pushpaka: 6 m from breast to tail."""
    t = np.linspace(0, 1, 16)
    # Body: rings along its length.
    L = np.linspace(-2.6, 3.2, 14)
    r = 1.25 * np.sin(np.clip((L + 2.75) / 6.1, 0, 1) * PI) ** 0.7
    zc = 0.15 + 0.10 * L + 0.10 * np.clip(L, 0, 9) ** 2 * 0.6
    a = np.linspace(0, 2 * PI, 15)
    G = np.stack([np.stack([np.sin(a) * q, np.full(15, y), z - np.cos(a) * q * 0.92], 1) for y, q, z in zip(L, r, zc)])
    m.grid(G[:, ::-1], MARBLE, closed_u=True, tile='marble')
    # Neck: a tall S, and the head.
    P = np.stack([0 * t, -2.1 - 0.9 * np.sin(t * 2.6) - 0.15 * t, 0.5 + 3.9 * t], 1)
    m.tube(P, 0.62 * (1 - t) ** 1.4 + 0.24, MARBLE, seg=10, tile='marble')
    h = P[-1]
    m.ball(h[0], h[1] - 0.12, h[2] + 0.1, 0.40, MARBLE, seg=12, rings=8, scale=(0.85, 1.25, 0.95), tile='marble')
    b = np.linspace(0, 1, 6)
    m.tube(np.stack([0 * b, h[1] - 0.45 - 0.75 * b, h[2] + 0.10 - 0.22 * b ** 2], 1), 0.17 * (1 - b) ** 0.6 + 0.02, GOLD, seg=8, tile='gold')
    for s in (-1, 1):
        m.ball(s * 0.27, h[1] - 0.32, h[2] + 0.2, 0.06, DARK, seg=6, rings=4, tile='dark')
        # Wings: layered feathers, swept up and back.
        for k in range(3):
            for i in range(7):
                q = i / 6
                with m.at(s * (0.95 + 0.10 * k), -1.0 + 0.5 * q * (3 - k), 0.75 + 0.15 * q + 0.22 * k, yaw=s * 0.25, pitch=-1.15 + 0.35 * q - 0.10 * k, roll=s * (0.35 + 0.10 * k)):
                    m.petal(0, 0, 0, 0.62, 2.3 + 1.2 * q - 0.35 * k, MARBLE if k < 2 else GOLD, thick=0.10 * -1, n=5, tile='marble' if k < 2 else 'gold')
    for i in range(5):
        with m.at((i - 2) * 0.28, 2.6, 0.9, yaw=(i - 2) * -0.18, pitch=-0.9):
            m.petal(0, 0, 0, 0.55, 1.7, MARBLE, thick=0.15, n=5, tile='marble')
    m.lathe([(0.50, 0), (0.62, 0.07), (0.50, 0.14)], 0, -2.55, 1.5, GOLD, seg=12, tile='gems')


def pushpaka(m):
    """The flying mansion: a lotus hull, a pillared pavilion, a swan prow.
    Deck at z = 0, 30 m across."""
    m.lathe([(14.6, 0), (0, 0)], 0, 0, 0, STONE, seg=32, laps=8, smooth=False, tile='pave')
    m.lathe([(14.6, 0), (15.4, 0.12), (15.8, -0.5), (15.0, -1.2)][::-1], 0, 0, 0, GOLD, seg=48, laps=16, tile='gems')
    m.lathe([(0.2, -13.5), (1.3, -12.4), (2.0, -11.2), (1.4, -10.4), (3.6, -8.8), (6.8, -7.2), (10.8, -5.0), (13.6, -2.8), (15.0, -1.2)], 0, 0, 0, GOLD, seg=48, laps=8, tile='dome')
    for ring, (r, z, n, w, h, p) in enumerate(((13.6, -3.4, 18, 5.4, 5.2, 0.62), (11.6, -5.0, 18, 4.6, 5.0, 0.95), (7.4, -7.4, 12, 4.4, 4.6, 1.15))):
        for i in range(n):
            with m.at(0, 0, z, yaw=(i + 0.5 * (ring % 2)) / n * 2 * PI):
                m.petal(0, -r, 0, w, h, GOLD if ring != 1 else PINK, thick=0.22, curl=-0.12, pitch=p, n=7, tile='gold' if ring != 1 else 'pink')
    kal = 24
    for i in range(kal):
        if abs(i / kal * 2 - 0) < 0.12 or i in (kal - 1,):
            continue
        with m.at(0, 0, 0, yaw=i / kal * 2 * PI):
            m.box(0, -14.4, 0, 2 * PI * 14.4 / kal * 0.98, 0.18, 1.1, MARBLE, faces='fbt', tile='parapet')
    for i in range(6):
        a = i / 6 * 2 * PI
        with m.at(np.sin(a) * 10.5, -np.cos(a) * 10.5, 0, s=4.4, yaw=a):
            chhatri(m, i % 2 == 1)
    wall4(m, 9.5, 9.5, 0, 4.4, ['door', 'triple', 'window', 'triple'], n=2)
    for k in range(4):
        with m.at(0, 0, 0, yaw=k * PI / 2):
            for s in (-1.5, -0.5, 0.5, 1.5):
                column(m, 4.2, 0.24, x=s * 3.5, y=-6.0, seg=8)
    ring4(m, 12.4, 12.4, 4.2, 0.7, 0.7, 'cornice', slope=1.0, n=4)
    m.box(0, 0, 4.9, 12.4, 12.4, 0.3, MARBLE, faces='t', tile='pave')
    wall4(m, 7.0, 7.0, 5.0, 3.6, ['triple'], n=2)
    ring4(m, 7.0, 7.0, 8.5, 0.5, 0.8, 'cornice', slope=0.8, n=3)
    for a in (-1, 1):
        for b in (-1, 1):
            with m.at(a * 5.0, b * 5.0, 5.2, s=2.3):
                chhatri(m)
    with m.at(0, 0, 9.0):
        m.box(0, 0, 0, 6.0, 6.0, 0.9, MARBLE, faces='fblrt', tile='lotus')
        with m.at(0, 0, 0.9):
            onion(m, 6.6, 6.6, seg=40, laps=8, petals=18)
            kalasha(m, 1.1, 2.8, z=6.2, seg=12)
    with m.at(0, -15.6, 0.6, s=1.35):
        swan(m)
    # A banner mast at the stern.
    m.tube([(0, 13.5, 0), (0, 13.5, 9)], 0.13, GOLD, seg=7, tile='gold')


# -- weapons and lanterns ------------------------------------------------------------------------

def mace(m):
    """Hanumān's gadā: gilded, fluted, 1.3 m, its grip at the origin, head up."""
    m.lathe([(0.0, -0.34), (0.030, -0.33), (0.042, -0.30), (0.030, -0.27), (0.020, -0.25)], 0, 0, 0, GOLD, seg=14, tile='gold')
    m.lathe([(0.020, -0.25), (0.021, 0.24)], 0, 0, 0, RED, seg=12, tile='red')
    for z in np.linspace(-0.20, 0.20, 9):
        m.lathe([(0.0205, -0.006), (0.0245, 0), (0.0205, 0.006)], 0, 0, z, GOLD, seg=12, tile='gold')
    m.lathe([(0.021, 0.24), (0.040, 0.255), (0.040, 0.28), (0.024, 0.30), (0.024, 0.50), (0.034, 0.52), (0.026, 0.54), (0.050, 0.58), (0.060, 0.60)], 0, 0, 0, GOLD, seg=16, tile='gold')
    n = 10
    p = [(0.060, 0.60), (0.115, 0.635), (0.150, 0.69), (0.160, 0.75), (0.150, 0.81), (0.112, 0.865), (0.062, 0.895), (0.05, 0.905)]
    m.lathe(p, 0, 0, 0, GOLD, seg=60, squash=lambda a: 1 - 0.10 * (1 - np.abs(np.sin(a * n / 2))) ** 2.0, tile='gold')
    for i in range(n):
        with m.at(0, 0, 0.60, yaw=i / n * 2 * PI):
            m.petal(0, -0.070, 0, 0.055, 0.10, GOLD, thick=0.22, pitch=0.85, n=6, tile='gold')
        a = (i + 0.5) / n * 2 * PI
        with m.at(np.sin(a) * 0.157, -np.cos(a) * 0.157, 0.75, yaw=a, s=0.040):
            gem(m)
    m.lathe([(0.162, 0.742), (0.170, 0.75), (0.162, 0.758)], 0, 0, 0, GOLD, seg=40, tile='gold')
    kalasha(m, 0.075, 0.13, z=0.895, seg=12)


def sword(m):
    """Rāvaṇa's Candrahāsa: a broad curved blade, grip at the origin, up."""
    n = 26
    t = np.linspace(0, 1, n)
    c = 0.16 * t ** 2.2                                    # the sweep of the blade
    w = 0.034 + 0.030 * np.sin(np.clip((t - 0.35) / 0.65, 0, 1) * PI) ** 1.2
    w = w * np.where(t > 0.93, np.sqrt(np.clip((1 - t) / 0.07, 0, 1)), 1)
    z = 0.10 + 0.95 * t
    steel = Mat('#d8dce4', 0, 0.2, 1.0, tile='steel')
    for s in (1, -1):
        G = np.stack([np.stack([c - w, 0 * t, z], 1), np.stack([c - w * 0.35, 0 * t - s * 0.0055, z], 1), np.stack([c + w * 0.4, 0 * t - s * 0.0045, z], 1), np.stack([c + w, 0 * t, z], 1)], 1)
        m.grid(G if s > 0 else G[:, ::-1], steel, smooth=True, tile='steel')
    m.lathe([(0.0, -0.135), (0.020, -0.13), (0.034, -0.115), (0.034, -0.105), (0.016, -0.095), (0.014, -0.08)], 0, 0, 0, GOLD, seg=14, tile='gold')
    m.lathe([(0.015, -0.085), (0.019, -0.03), (0.016, 0.02), (0.018, 0.06)], 0, 0, 0, RED, seg=12, tile='red')
    for q in np.linspace(-0.07, 0.05, 7):
        m.lathe([(0.016, -0.004), (0.0205, 0), (0.016, 0.004)], 0, 0, q, GOLD, seg=10, tile='gold')
    m.box(0, 0, 0.062, 0.15, 0.030, 0.020, GOLD, bevel=0.006, tile='gold')
    for s in (-1, 1):
        m.ball(s * 0.080, 0, 0.074, 0.017, GOLD, seg=10, rings=6, tile='gold')
        with m.at(0, 0, 0.072, yaw=0 if s > 0 else PI):
            m.petal(0, -0.012, 0, 0.055, 0.075, GOLD, thick=0.2, n=6, tile='gold')
            with m.at(0, -0.016, 0.0, s=0.026):
                gem(m)


def spear(m):
    """A guard's spear: 2.3 m, grip at the origin."""
    m.tube([(0, 0, -0.95), (0, 0, 0.0), (0, 0, 0.98)], 0.0165, WOOD, seg=8, tile='wood')
    m.lathe([(0.0, -1.06), (0.014, -1.0), (0.021, -0.95), (0.018, -0.90)], 0, 0, 0, GOLD, seg=8, tile='goldrough')
    m.lathe([(0.018, 0.93), (0.026, 0.95), (0.022, 1.0), (0.034, 1.03), (0.016, 1.07)], 0, 0, 0, GOLD, seg=10, tile='goldrough')
    steel = Mat('#c8ccd4', 0, 0.3, 1.0, tile='steel')
    t = np.linspace(0, 1, 12)
    w = 0.050 * np.sin(np.clip(t * 0.88 + 0.12, 0, 1) * PI) ** 0.75
    z = 1.05 + 0.34 * t
    for s in (1, -1):
        G = np.stack([np.stack([-w, 0 * t, z], 1), np.stack([0 * t, -s * 0.011 * (1 - t * 0.7), z], 1), np.stack([w, 0 * t, z], 1)], 1)
        m.grid(G if s > 0 else G[:, ::-1], steel, tile='steel')
    for i in range(9):
        a = i / 9 * 2 * PI
        with m.at(np.sin(a) * 0.02, -np.cos(a) * 0.02, 0.99, yaw=a, pitch=2.6):
            m.petal(0, 0, 0, 0.022, 0.13, RED, thick=0.1, n=4, rib=False, tile='red')


def lantern(m):
    """A hand lantern hanging from the origin."""
    t = np.linspace(0, 2 * PI, 14)
    m.tube(np.stack([np.cos(t) * 0.035, 0 * t, np.sin(t) * 0.035 - 0.035], 1), 0.004, GOLD, seg=5, tile='goldrough')
    m.lathe([(0.0, -0.065), (0.03, -0.075), (0.075, -0.12), (0.085, -0.135), (0.07, -0.14)][::-1], 0, 0, 0, GOLD, seg=10, tile='goldrough')
    m.lathe([(0.055, -0.27), (0.062, -0.21), (0.055, -0.14)], 0, 0, 0, LIT, seg=10, tile='lit')
    for i in range(5):
        a = i / 5 * 2 * PI
        m.tube([(np.sin(a) * 0.068, -np.cos(a) * 0.068, -0.28), (np.sin(a) * 0.068, -np.cos(a) * 0.068, -0.135)], 0.005, GOLD, seg=4, tile='goldrough')
    m.lathe([(0.0, -0.32), (0.03, -0.31), (0.08, -0.285), (0.08, -0.27), (0.0, -0.268)], 0, 0, 0, GOLD, seg=10, tile='goldrough')


def ring(m):
    """A flight ring: a garland of gold lotus petals round a bright band."""
    n = 28
    a = np.linspace(0, 2 * PI, 49)
    path = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)
    m.tube(path, 0.035, GOLD, seg=8, tile='gem')
    for i in range(n):
        b = i / n * 2 * PI
        for s in (-1, 1):
            with m.at(np.cos(b), 0, np.sin(b), roll=PI / 2 - b, yaw=0):
                m.petal(0, 0, 0.03, 0.13, 0.17, GOLD, thick=0.25 * s, n=5, rib=False, tile='gem')


PARTS = dict(
    dome=dome, domelet=domelet, dome_white=dome_white, finial=finial, chhatri_legs=chhatri_legs, chhatri_top=chhatri_top, chhatri_top_white=chhatri_top_white, dome_d=dome_d, crownpot=crownpot,
    vimana4_d=vimana(4, True), vimana5_d=vimana(5, True), vimana8_d=vimana(8, True),
    vimana4=vimana(4), vimana5=vimana(5), vimana8=vimana(8), barrel=barrel, arch=arch_torana, post=post, pillar=pillar, column=column_near,
    jharokha=jharokha, balcony=balcony, corbel=corbel, merlon=merlon, tower=tower, lamppost=lamppost, flame=flame, gem=gem,
    garland=garland, pennant=pennant, pushpaka=pushpaka, mace=mace, sword=sword, spear=spear, lantern=lantern, ring=ring, **FURNITURE, **WAYSIDE, **BAZAAR)


# -- output ------------------------------------------------------------------------------------

def to_object(name, m, mat, ao=True, reach=None):
    V, F, N, C, P, _ = m.arrays()
    UV = []
    for p in m.parts:
        u = p['UV'] if p['UV'] is not None else np.full((len(p['V']), 2), 0.5)
        x, y, w, h = TILES[p['tile']][:4]
        u = np.clip(u, 0, 1)
        UV.append(np.stack([(x + PAD + u[:, 0] * (w - 2 * PAD)) / SIZE, 1 - (y + PAD + (1 - u[:, 1]) * (h - 2 * PAD)) / SIZE], 1))
    UV = np.concatenate(UV)
    # A piece darker than its tile says so in the shading, which is all that goes with a corner.
    S = np.concatenate([np.clip(p['C'].mean(1) / max(p['base'], 1e-4), 0.02, 1.0) for p in m.parts])
    # Welding corners that agree in everything keeps the file small.
    key = np.round(np.c_[V * 2e4, N * 200, UV * 8192, S * 100]).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    V, N, UV, S, F = V[first], N[first], UV[first], S[first], inv[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    a = np.ones(len(V))
    if ao:
        srf = Surface(V, F)
        size = np.ptp(V, axis=0).max()
        R = reach or 0.16 * size
        D = unit(np.random.default_rng(1).normal(size=(40, 3)))
        for i, (p, n) in enumerate(zip(V, N)):
            hit = tot = 0.0
            for v in D:
                c = v @ n
                if c < 0:
                    v, c = -v, -c
                tot += c
                h = srf.tree.ray_cast(p + n * size * 2e-3 + v * size * 1e-3, v, R)
                if h[0] is not None:
                    hit += c * (1 - h[3] / R)
            a[i] = 1 - 0.85 * hit / tot
    a *= S ** 1.4                                                    # the shader lets the shading take only part of the light
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', UV[F.ravel()].astype(np.float32).ravel())
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.repeat(np.c_[a, a, a, np.ones(len(a))], 1, 0).astype(np.float32).ravel())
    me.color_attributes.active_color = at
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.normals_split_custom_set_from_vertices(unit(N).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    print(f'  {name} {len(F)} triangles', flush=True)
    return ob


def plain_material(name='Sheet'):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bs.inputs['Base Color'])
    return mat


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False,
                              export_yup=True, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_extras=True)


def main(out, only=None):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    mat = plain_material()
    for name, fn in PARTS.items():
        if only and name not in only:
            continue
        m = Model()
        fn(m)
        to_object(name, m, mat)
    export(out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else None)
