"""The architecture sheet: every wall, frieze and roof of Lanka, carved as real
relief here in Blender and baked flat, so the city can be drawn from plain
boxes and still show windows, screens, brackets and lotus bands.

    python sheet.py out_dir [only,these,tiles]

Three images come out: colour, normal (blue = lamplight at night) and
surface (red = takes the building's colour, green = roughness, blue = metal).
"""

import json
import os
import sys
import time

import bpy
import numpy as np
from PIL import Image

from model import (Model, Mat, WALL, MARBLE, STONE, DARK, GOLD, RED, WOOD, ROOF, LIT, VOID, LEAF, PINK,
                   rect, circle, arch, lotus_outline, unit, lerp, smooth, srgb)
from core import noise, to_srgb

SIZE = 2048
PAD = 12
B = 4.6            # a bay of wall: one storey high and as wide

RUBY = Mat('#b01030', 0, 0.12)
EMERALD = Mat('#0c8a50', 0, 0.12)
SAPPHIRE = Mat('#1a48b0', 0, 0.12)


# -- carving ------------------------------------------------------------------------------

def frame(m, outline, mat, w=0.12, d=0.10, y=0.0, closed=False, steps=3):
    """A stepped moulding following an outline."""
    o = np.asarray(outline)
    if not closed:                      # an arch: up both jambs, open at the foot
        o = np.concatenate([o[1:], o[:1]])
    path = np.stack([o[:, 0], np.full(len(o), y), o[:, 1]], 1)
    prof = [(-w / 2, 0.0)]
    for i in range(steps):
        t0, t1 = i / steps, (i + 1) / steps
        h = d * (0.45 + 0.55 * np.sin((i + 0.5) / steps * np.pi))
        prof += [(-w / 2 + w * (t0 + 0.06), h), (-w / 2 + w * (t1 - 0.06), h), (-w / 2 + w * t1, h * 0.55)]
    prof += [(w / 2, 0.0)]
    m.sweep(path, prof, mat, closed=closed)


def rail(m, z, h, prof, mat, x0=-B, x1=2 * B, y=0.0):
    """A straight horizontal moulding; prof is [(out, up in 0..1)]."""
    p = np.array(prof, float)
    m.sweep([(x0, y, z), (x1, y, z)], [(-q[1] * h, q[0]) for q in p], mat, smooth=False)


TORUS = [(0, 0)] + [(0.10 * np.sin(a), 0.5 - 0.5 * np.cos(a)) for a in np.linspace(0.2, np.pi - 0.2, 9)] + [(0, 1)]


def lattice(x0, z0, x1, z1, n, r=0.86):
    """Hexagon holes for a pierced screen."""
    out = []
    dx = (x1 - x0) / n
    dz = dx * 0.866
    rows = int((z1 - z0) / dz) + 1
    for j in range(rows):
        for i in range(-1, n + 1):
            cx = x0 + (i + 0.5 + 0.5 * (j % 2)) * dx
            cz = z0 + (j + 0.5) * dz
            out.append((cx, cz, dx * 0.577 * r))
    return out


def inside(poly, p):
    """Even-odd test of points against an outline."""
    a, b = poly, np.roll(poly, -1, 0)
    y = p[:, 1:2]
    cross = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide='ignore', invalid='ignore'):
        x = a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
    return (cross & (p[:, :1] < x)).sum(1) % 2 == 1


def screen(m, outline, y, mat, n=9, thick=0.05):
    """A jālī: hexagon and star lattice filling an outline."""
    lo, hi = outline.min(0), outline.max(0)
    holes = []
    for cx, cz, r in lattice(lo[0], lo[1], hi[0], hi[1], n):
        h = circle(cx, cz, r, 6, np.pi / 6)
        if inside(outline, circle(cx, cz, r * 1.25, 12)).all():
            holes.append(h)
    m.slab(outline, y, y + thick, mat, holes=holes, bevel=0.008)


def rosette(m, x, z, r, mat, y=0.0, petals=8, gem=None, d=0.35):
    for ring, (k, rr) in enumerate(((petals, 1.0), (petals, 0.62))):
        for i in range(k):
            a = (i + 0.5 * ring) / k * 2 * np.pi
            with m.at(x, y - 0.02 * r - 0.10 * r * ring, z, roll=-a + np.pi / 2):
                m.petal(0, 0, r * 0.12, r * 0.62 * rr, r * 0.9 * rr, mat, thick=d * 0.6, curl=0.08)
    m.ball(x, y - 0.14 * r, z, r * 0.24, gem or mat, seg=20, rings=10, scale=(1, 0.8, 1))


def lotus_row(m, z, h, n, mat, back=None, y=0.0, down=False, W=B, lift=0.05):
    """A band of lotus petals, a second row showing between them."""
    w = W / n
    for i in range(-n, 2 * n):
        x = (i + 0.5) * w
        for k, (dx, s, yy) in enumerate(((0.5, 0.92, 0.0), (0.0, 1.0, -lift * 0.6))):
            q = back if (k == 0 and back) else mat
            if down:
                with m.at(x + dx * w, y + yy, z + h, roll=np.pi):
                    m.petal(0, 0, 0, w * 0.98, h * s, q, thick=0.16)
            else:
                m.petal(x + dx * w, y + yy, z, w * 0.98, h * s, q, thick=0.16)


def pilaster(m, x, z0, z1, w=0.34, mat=MARBLE, d=0.16):
    m.box(x, -d / 2 + 0.02, z0, w * 1.5, d * 1.3, 0.22, mat, bevel=0.02)
    m.lathe([(w * 0.72, 0), (w * 0.72, 0.05), (w * 0.5, 0.12), (w * 0.6, 0.2), (w * 0.42, 0.27)], x, 0, z0 + 0.22, mat, seg=32)
    h = z1 - z0
    m.lathe([(w * 0.42, 0.45), (w * 0.44, h * 0.35), (w * 0.38, h * 0.80)], x, 0, z0, mat, seg=48, squash=lambda a: 1 + 0.07 * np.abs(np.cos(a * 8)) - 0.035)
    m.lathe([(w * 0.46, 0), (w * 0.50, 0.03), (w * 0.46, 0.06)], x, 0, z0 + h * 0.42, GOLD, seg=32)
    for k in range(9):
        a = (k / 9 - 0.5) * np.pi
        with m.at(x, 0, z0 + h * 0.80, yaw=a):
            m.petal(0, -w * 0.34, 0, w * 0.34, h * 0.09, GOLD, thick=0.3, pitch=0.25)
    m.lathe([(w * 0.44, 0), (w * 0.62, 0.05), (w * 0.44, 0.1), (w * 0.75, 0.16)], x, 0, z0 + h * 0.88, mat, seg=32)
    m.box(x, -d / 2 + 0.02, z1 - 0.12, w * 1.8, d * 1.5, 0.12, mat, bevel=0.015)


def bracket(m, x, z, h, d, mat, w=0.14):
    """An S-scroll corbel seen from the front."""
    t = np.linspace(0, 1, 14)
    path = np.stack([0 * t + x, -d * t ** 1.6 - 0.01, z + h * t], 1)
    m.sweep(path, [(-w / 2, 0), (-w / 2, 0.05), (-w * 0.25, 0.075), (0, 0.05), (w * 0.25, 0.075), (w / 2, 0.05), (w / 2, 0)], mat, up=(0, -0.7, -0.7))
    m.ball(x, -d * 0.18, z + 0.02, w * 0.55, mat, seg=14)


def window(m, x, z, w, h, wall_holes, lit=True, mat=MARBLE, bars=8):
    """An arched, cusped window with a pierced screen, sill and hood."""
    o = arch(x, z, w, h, h * 0.36, cusps=7, depth=0.13)
    wall_holes.append(o)
    m.slab(o, 0.16, 0.17, LIT if lit else VOID)
    screen(m, arch(x, z - 0.02, w * 1.04, h * 1.02, h * 0.36), 0.09, mat if not lit else WOOD.but(c='#7a4a26'), n=bars)
    frame(m, o, mat, w=0.13, d=0.07)
    frame(m, arch(x, z - 0.0, w * 1.34, h * 1.12, h * 0.42), GOLD, w=0.055, d=0.05, y=0.0, steps=1)
    # Sill on corbels, and a hood over it.
    m.box(x, -0.11, z - 0.14, w * 1.5, 0.3, 0.12, mat, bevel=0.02)
    for s in (-0.55, 0, 0.55):
        bracket(m, x + s * w, z - 0.36, 0.22, 0.20, mat, w=0.12)


def wall(m, holes=(), y=0.0, mat=WALL):
    m.slab(rect(-0.4, -0.4, B + 0.4, B + 0.4), y, y + 0.3, mat, holes=holes, bevel=0.012)


def edges(m, mat=MARBLE):
    pilaster(m, 0, 0.0, B - 0.05, mat=mat)
    pilaster(m, B, 0.0, B - 0.05, mat=mat)
    rail(m, 0.0, 0.24, [(0, 0), (0.13, 0), (0.13, 0.45), (0.09, 0.6), (0.11, 0.8), (0.05, 1), (0, 1)], mat, y=0.0)


# -- the tiles --------------------------------------------------------------------------------

def bay_window(m):
    holes = []
    window(m, B / 2, 1.25, 1.35, 2.35, holes)
    wall(m, holes)
    edges(m)
    for s in (-1, 1):
        rosette(m, B / 2 + s * 1.28, 3.55, 0.21, GOLD, gem=RUBY)
        frame(m, rect(B / 2 + s * 1.28 - 0.22, 1.2, B / 2 + s * 1.28 + 0.22, 2.9), WALL, w=0.06, d=0.035, closed=True, steps=1)
        frame(m, lotus_outline(B / 2 + s * 1.28, 2.05, 0.15, 6), GOLD, w=0.03, d=0.03, closed=True, steps=1)
    vine(m, 0.42, 0.34, WALL)
    lotus_row(m, B - 0.42, 0.26, 12, GOLD, down=True)
    rail(m, B - 0.16, 0.16, [(0, 0), (0.12, 0.15), (0.12, 0.8), (0, 1)], MARBLE)


def bay_triple(m):
    holes = []
    for i in (-1, 0, 1):
        window(m, B / 2 + i * 1.12, 1.15, 0.72, 2.35, holes, bars=6)
    wall(m, holes)
    edges(m)
    for i in (-0.5, 0.5):
        pilaster(m, B / 2 + i * 1.12, 1.0, 3.75, w=0.17)
    rail(m, 3.80, 0.14, [(0, 0), (0.14, 0.1), (0.14, 0.8), (0, 1)], MARBLE, x0=0.55, x1=B - 0.55)
    vine(m, 0.36, 0.36, WALL)
    lotus_row(m, B - 0.42, 0.26, 12, GOLD, down=True)
    rail(m, B - 0.16, 0.16, [(0, 0), (0.12, 0.15), (0.12, 0.8), (0, 1)], MARBLE)


def bay_niche(m):
    o = arch(B / 2, 0.75, 1.75, 3.05, 0.95, cusps=9, depth=0.10)
    wall(m, [o])
    m.slab(o, 0.12, 0.13, WALL.but(c='#e6d8c0'))
    frame(m, o, MARBLE, w=0.14, d=0.08)
    frame(m, arch(B / 2, 0.75, 2.12, 3.32, 1.05), GOLD, w=0.06, d=0.05, steps=1)
    edges(m)
    # The full pot, spilling lotuses.
    with m.at(B / 2, 0.10, 0.80):
        m.lathe([(0.20, 0), (0.24, 0.05), (0.12, 0.12), (0.34, 0.34), (0.40, 0.52), (0.30, 0.72), (0.16, 0.80), (0.24, 0.88), (0.20, 0.90)], 0, 0, 0, GOLD, seg=40, squash=lambda a: 1 + 0.03 * np.cos(a * 12))
        for i, (a, L) in enumerate(((0, 1.25), (0.32, 1.1), (-0.32, 1.1), (0.68, 0.85), (-0.68, 0.85), (1.1, 0.62), (-1.1, 0.62))):
            t = np.linspace(0, 1, 14)
            x = np.sin(a) * L * t ** 1.2
            z = 0.86 + L * t * np.cos(a * (0.5 + 0.5 * t))
            m.tube(np.stack([x, -0.04 - 0.02 * np.sin(t * 3), z], 1), 0.018, LEAF, seg=6)
            with m.at(x[-1], -0.03, z[-1] - 0.05, roll=a * 0.9):
                for q in (-2, 2, -1, 1, 0):
                    with m.at(0, -0.012 * (3 - abs(q)), 0, roll=q * 0.36):
                        m.petal(0, 0, 0, 0.13, 0.27, PINK, thick=0.2)
        for s in (-1, 1):
            for q in (0, 1):
                with m.at(s * (0.42 + 0.12 * q), 0.0, 0.95 - q * 0.36, roll=s * (1.2 + q * 0.5)):
                    m.petal(0, 0, 0, 0.30, 0.44, LEAF, thick=0.12)
    vine(m, 0.36, 0.24, WALL)
    lotus_row(m, B - 0.42, 0.26, 12, GOLD, down=True)
    rail(m, B - 0.16, 0.16, [(0, 0), (0.12, 0.15), (0.12, 0.8), (0, 1)], MARBLE)


def bay_door(m):
    o = arch(B / 2, 0.0, 2.1, 3.5, 1.0, cusps=9, depth=0.09)
    wall(m, [o])
    frame(m, o, MARBLE, w=0.2, d=0.12)
    frame(m, arch(B / 2, 0.0, 2.62, 3.88, 1.15), GOLD, w=0.10, d=0.08, steps=2)
    for s in (-1, 1):
        x0 = B / 2 + (0.02 if s > 0 else -1.12)
        m.box(x0 + 0.55, 0.20, 0, 1.10, 0.1, 3.6, WOOD)
        for i in range(2):
            for j in range(5):
                cx, cz = x0 + 0.30 + i * 0.5, 0.35 + j * 0.62
                m.box(cx, 0.14, cz - 0.24, 0.42, 0.06, 0.5, WOOD.but(c='#6e4228'), bevel=0.02)
                m.ball(cx, 0.10, cz, 0.055, GOLD, seg=16)
        for z in (0.06, 1.3, 2.55):
            m.box(x0 + 0.55, 0.115, z, 1.08, 0.05, 0.09, GOLD, bevel=0.01)
        t = np.linspace(0, 2 * np.pi, 24)
        m.tube(np.stack([B / 2 + s * 0.16 + np.cos(t) * 0.09, 0 * t + 0.08, 1.55 + np.sin(t) * 0.09], 1), 0.018, GOLD)
        rosette(m, B / 2 + s * 1.55, 3.6, 0.24, GOLD, gem=EMERALD)
    edges(m)
    lotus_row(m, B - 0.42, 0.26, 12, GOLD, down=True)
    rail(m, B - 0.16, 0.16, [(0, 0), (0.12, 0.15), (0.12, 0.8), (0, 1)], MARBLE)


def vine(m, z, h, mat, n=4, y=0.0, W=B):
    """A rolling creeper with a leaf in each turn."""
    x = np.linspace(-W / n, W + W / n, 40 * (n + 2))
    p = 2 * np.pi * n / W
    m.tube(np.stack([x, 0 * x + y, z + h / 2 + np.sin(x * p) * h * 0.30], 1), h * 0.055, mat, seg=6)
    for i in range(-1, 2 * n + 1):
        c = (i + 0.5) * W / (2 * n)
        s = 1 if i % 2 else -1
        t = np.linspace(0, 1, 18)
        a = t * 4.6
        r = h * 0.30 * (1 - t * 0.75)
        m.tube(np.stack([c + np.cos(a) * r, 0 * a + y - 0.01, z + h / 2 + s * (np.sin(a) * r - h * 0.02)], 1), h * 0.04 * (1 - 0.4 * t), mat, seg=6)
        for k in (0.5, 1.7, 2.9):
            with m.at(c + np.cos(k) * h * 0.26, y, z + h / 2 + s * np.sin(k) * h * 0.26, roll=np.pi / 2 - k * s):
                m.petal(0, 0, 0, h * 0.16, h * 0.24, mat, thick=0.3, rib=False)


def gold_panel(m):
    """Beaten gold: a lozenge net with lotus bosses and set stones."""
    m.box(B / 2, 0.15, -0.5, B * 3, 0.3, B + 1, GOLD.but(c='#dc9c38'))
    n = 3
    s = B / n
    for i in range(-1, n + 1):
        for j in range(-1, n + 1):
            for dx in (0, 0.5):
                x, z = (i + 0.5 + dx) * s, (j + 0.5 + dx) * s
                q = np.array([(x, z - s / 2), (x + s / 2, z), (x, z + s / 2), (x - s / 2, z)])
                c = np.array([x, z])
                frame(m, c + (q - c) * 0.97, GOLD, w=0.10, d=0.07, closed=True, steps=2)
                gem = (RUBY, EMERALD, SAPPHIRE)[(i + j + (1 if dx else 0)) % 3]
                rosette(m, x, z, 0.36, GOLD, gem=gem, petals=8)
                for k in range(4):
                    a = k * np.pi / 2
                    m.ball(x + np.cos(a) * s * 0.36, -0.01, z + np.sin(a) * s * 0.36, 0.035, GOLD, seg=10, rings=6)


def fort(m):
    """The city wall: gold-faced ashlar with a blind arcade."""
    holes = [arch(B / 2, 0.95, 1.6, 2.6, 0.8, cusps=7, depth=0.1)]
    m.slab(rect(-0.4, -0.4, B + 0.4, B + 0.4), 0.0, 0.3, GOLD.but(c='#d2932f', rough=0.4), holes=holes, bevel=0.01)
    m.slab(holes[0], 0.14, 0.15, GOLD.but(c='#b87a26', rough=0.45))
    frame(m, holes[0], GOLD, w=0.16, d=0.09)
    rosette(m, B / 2, 2.2, 0.44, GOLD, y=0.12, gem=RUBY)
    for s in (-1, 1):
        rosette(m, B / 2 + s * 1.1, 3.42, 0.19, GOLD, gem=SAPPHIRE)
    for x in (0, B):
        m.box(x, -0.04, 0, 0.5, 0.18, B, GOLD.but(c='#e2a43c'), bevel=0.03)
        for z in np.arange(0.5, B, 0.72):
            m.ball(x, -0.13, z, 0.08, GOLD, seg=14)
    lotus_row(m, 0.42, 0.34, 8, GOLD, y=0.0)
    rail(m, 0.0, 0.42, [(0, 0), (0.16, 0), (0.16, 0.6), (0.10, 0.75), (0.12, 0.9), (0, 1)], GOLD)
    vine(m, 3.86, 0.40, GOLD, n=4)
    rail(m, B - 0.28, 0.28, [(0, 0), (0.08, 0.1), (0.18, 0.5), (0.18, 0.9), (0, 1)], GOLD)


def ashlar(m):
    rng = np.random.default_rng(4)
    rows = 6
    h = B / rows
    m.box(B / 2, 0.16, -1, B * 3, 0.2, B + 2, DARK.but(tint=1.0))
    for j in range(-1, rows + 1):
        k = 4 if j % 2 else 3
        w = B / k
        col = rng.uniform(0.86, 1.05, k)
        dep = rng.uniform(-0.02, 0.02, k)
        for i in range(-1, k + 1):
            c = STONE.but(tint=1.0)
            c.c = np.array([0.86, 0.84, 0.80]) * col[i % k]
            m.box((i + 0.5 + 0.25 * (j % 2)) * w, 0.06 + dep[i % k], j * h + 0.012, w - 0.03, 0.2, h - 0.024, c, bevel=0.03)


def jali(m):
    wall(m)
    o = rect(0.45, 0.4, B - 0.45, B - 0.4)
    m.parts.clear()
    wall(m, [o])
    m.slab(o, 0.2, 0.21, LIT.but(c='#7a3f1a', glow=0.30))
    screen(m, rect(0.40, 0.35, B - 0.40, B - 0.35), 0.10, MARBLE, n=12, thick=0.06)
    frame(m, o, MARBLE, w=0.2, d=0.09, closed=True)
    edges(m)


def rooftile(m):
    rows, cols = 9, 11
    w, h = B / cols, B / rows
    for j in range(-1, rows + 2):
        for i in range(-1, cols + 1):
            x = (i + 0.5 + 0.5 * (j % 2)) * w
            with m.at(x, 0.0, (j + 1.12) * h, roll=np.pi, pitch=-0.16):
                m.petal(0, 0, 0, w * 1.1, h * 1.75, ROOF, thick=0.15, rib=False)
    m.box(B / 2, 0.2, -1, B * 3, 0.1, B + 2, ROOF.but(c='#a89a90'))


def dome(m):
    """A gore of gilded dome: ribs, and scales of lotus petal between."""
    G = GOLD
    m.box(B / 2, 0.2, -1, B * 3, 0.1, B + 2, G.but(c='#c98a2c'))
    k = 2
    for i in range(k + 1):
        x = i * B / k
        m.tube([(x, 0.05, -1), (x, 0.05, B + 1)], 0.17, G, seg=20)
        for s in (-1, 1):
            m.tube([(x + s * 0.22, 0.08, -1), (x + s * 0.22, 0.08, B + 1)], 0.06, G, seg=10)
    rows, cols = 7, 3
    for g in range(k):
        for j in range(-1, rows + 2):
            for i in range(cols):
                w = (B / k - 0.56) / cols
                x = g * B / k + 0.28 + (i + 0.5) * w
                h = B / rows
                m.petal(x, 0.10 - 0.02 * (j % 2), j * h, w * 0.98, h * 1.15, G, thick=0.2)


def strip_cornice(m):
    """Brackets under an eave; 4.6 wide, 1.15 high."""
    m.box(B / 2, 0.2, -0.5, B * 3, 0.1, 2.5, WALL)
    n = 6
    for i in range(-1, n + 1):
        x = (i + 0.5) * B / n
        bracket(m, x, 0.18, 0.62, 0.42, MARBLE, w=0.20)
        rosette(m, x + B / n / 2, 0.48, 0.14, GOLD, y=0.14)
    lotus_row(m, 0.80, 0.18, 14, GOLD, down=True, y=-0.38)
    rail(m, 0.94, 0.21, [(0, 0), (0.48, 0.0), (0.52, 0.3), (0.50, 0.5), (0.44, 0.7), (0.46, 0.95), (0, 1)], MARBLE)
    rail(m, 0.0, 0.18, [(0, 0), (0.05, 0.1), (0.08, 0.5), (0.05, 0.9), (0, 1)], GOLD, y=0.14)


def strip_lotus(m):
    m.box(B / 2, 0.12, -0.5, B * 3, 0.1, 2.5, RED)
    lotus_row(m, 0.20, 0.72, 8, GOLD, back=GOLD.but(c='#c98a2c'))
    rail(m, 0.0, 0.2, TORUS, GOLD)
    rail(m, 0.94, 0.21, TORUS, GOLD)


def strip_plinth(m):
    m.box(B / 2, 0.14, -0.5, B * 3, 0.1, 2.5, STONE)
    rail(m, 0.0, 0.3, [(0, 0), (0.20, 0), (0.20, 1), (0, 1)], STONE)
    rail(m, 0.30, 0.2, TORUS, STONE.but(c='#c6b598'))
    vine(m, 0.52, 0.34, STONE.but(c='#cbb99c'), n=5, y=0.06)
    rail(m, 0.88, 0.27, [(0, 0), (0.10, 0.1), (0.18, 0.4), (0.18, 0.9), (0, 1)], STONE)


def strip_parapet(m):
    n = 6
    holes = []
    for i in range(-1, n + 1):
        x = (i + 0.5) * B / n
        holes.append(lotus_outline(x, 0.55, 0.24, 4, depth=0.35))
        m.box(x + B / n / 2, -0.03, 0.0, 0.14, 0.14, 1.15, MARBLE, bevel=0.02)
        m.ball(x + B / n / 2, -0.10, 0.55, 0.055, GOLD, seg=14)
    m.slab(rect(-1, 0, B + 1, 1.2), 0.0, 0.12, MARBLE, holes=holes, bevel=0.015)
    m.box(B / 2, 0.2, -0.5, B * 3, 0.06, 2.5, VOID.but(c='#4a4038'))
    rail(m, 0.0, 0.16, [(0, 0), (0.08, 0), (0.08, 0.8), (0, 1)], MARBLE)
    rail(m, 0.95, 0.2, [(0, 0), (0.06, 0.1), (0.10, 0.5), (0.06, 0.95), (0, 1)], MARBLE)


def strip_gems(m):
    m.box(B / 2, 0.06, -0.5, B * 3, 0.1, 2.5, GOLD.but(c='#cf9230'))
    n = 6
    for i in range(-1, n + 1):
        x = (i + 0.5) * B / n
        gem = (RUBY, EMERALD, SAPPHIRE)[i % 3]
        rosette(m, x, 0.575, 0.29, GOLD, gem=gem, petals=10)
        for z in (0.32, 0.575, 0.83):
            m.ball(x + B / n / 2, -0.01, z, 0.055, MARBLE.but(rough=0.2), seg=12)
    for z in (0.0, 0.98):
        rail(m, z, 0.17, TORUS, GOLD)


def strip_vine(m):
    m.box(B / 2, 0.06, -0.5, B * 3, 0.1, 2.5, WALL)
    vine(m, 0.18, 0.80, WALL.but(c='#ffffff'), n=3)
    for z in (0.0, 1.0):
        rail(m, z, 0.15, TORUS, GOLD)


def strip_steps(m):
    m.box(B / 2, 0.06, -0.5, B * 3, 0.1, 2.5, STONE)
    for i in range(4):
        m.box(B / 2, 0.0, i * 0.2875 + 0.01, B * 3, 0.12, 0.27, STONE.but(c='#cdbda2'), bevel=0.025)


def strip_eave(m):
    """The underside of a roof edge: rafters and a hanging lotus fringe."""
    m.box(B / 2, 0.14, -0.5, B * 3, 0.1, 2.5, RED)
    n = 14
    for i in range(-1, n + 1):
        m.box((i + 0.5) * B / n, 0.02, 0.45, 0.13, 0.2, 0.5, WOOD, bevel=0.015)
    lotus_row(m, 0.08, 0.40, 10, GOLD, down=True)
    rail(m, 0.92, 0.24, TORUS, GOLD)


def pave(m):
    m.box(B / 2, 0.06, -1, B * 3, 0.1, B + 2, STONE.but(c='#8d7c66'))
    n = 4
    s = B / n
    rng = np.random.default_rng(8)
    tone = rng.uniform(0.88, 1.04, (n, n))
    for i in range(-1, n + 1):
        for j in range(-1, n + 1):
            c = STONE.but()
            c.c = srgb('#d8cab0') * tone[i % n, j % n]
            q = 0.16
            x, z = (i + 0.5) * s, (j + 0.5) * s
            h = s / 2 - 0.014
            o = np.array([(x - h + q, z - h), (x + h - q, z - h), (x + h, z - h + q), (x + h, z + h - q), (x + h - q, z + h), (x - h + q, z + h), (x - h, z + h - q), (x - h, z - h + q)])
            m.slab(o, 0.0, 0.05, c, bevel=0.012)
            d = np.array([(i * s, j * s - q + 0.012), (i * s + q - 0.012, j * s), (i * s, j * s + q - 0.012), (i * s - q + 0.012, j * s)])
            m.slab(d, 0.0, 0.05, RED.but(c='#8a4030'), bevel=0.01)


def plain(mat, bump=0.6, cell=22, hammered=False):
    def fn(m):
        m.box(B / 2, 0.05, -1, B * 3, 0.1, B + 2, mat)
    fn.bump, fn.cell, fn.hammered = bump, cell, hammered
    return fn


def pilaster_tile(m):
    m.box(0.575, 0.12, -0.5, 4, 0.1, B + 1, WALL)
    m.box(0.575, 0.03, -0.5, 1.02, 0.12, B + 1, MARBLE, bevel=0.03)
    frame(m, rect(0.22, 0.5, 0.93, B - 0.5), MARBLE, w=0.08, d=0.05, closed=True)
    for z in np.linspace(0.95, B - 0.95, 5):
        rosette(m, 0.575, z, 0.24, GOLD, y=-0.03)
    for z in (0.12, B - 0.42):
        m.box(0.575, 0.0, z, 1.15, 0.2, 0.3, MARBLE, bevel=0.03)


# name: (x, y, w, h in pixels from the top left, metres wide, metres high, carver)
S = 512
TILES = {
    'window': (0, 0, S, S, B, B, bay_window),
    'triple': (S, 0, S, S, B, B, bay_triple),
    'niche': (2 * S, 0, S, S, B, B, bay_niche),
    'door': (3 * S, 0, S, S, B, B, bay_door),
    'panel': (0, S, S, S, B, B, gold_panel),
    'fort': (S, S, S, S, B, B, fort),
    'ashlar': (2 * S, S, S, S, B, B, ashlar),
    'dome': (3 * S, S, S, S, B, B, dome),
    'roof': (0, 2 * S, S, S, B, B, rooftile),
    'jali': (S, 2 * S, S, S, B, B, jali),
    'cornice': (2 * S, 2 * S, S, 128, B, B / 4, strip_cornice),
    'lotus': (2 * S, 2 * S + 128, S, 128, B, B / 4, strip_lotus),
    'plinth': (2 * S, 2 * S + 256, S, 128, B, B / 4, strip_plinth),
    'parapet': (2 * S, 2 * S + 384, S, 128, B, B / 4, strip_parapet),
    'gems': (3 * S, 2 * S, S, 128, B, B / 4, strip_gems),
    'vine': (3 * S, 2 * S + 128, S, 128, B, B / 4, strip_vine),
    'steps': (3 * S, 2 * S + 256, S, 128, B, B / 4, strip_steps),
    'eave': (3 * S, 2 * S + 384, S, 128, B, B / 4, strip_eave),
    'pave': (0, 3 * S, S, S, B, B, pave),
    'pilaster': (S, 3 * S, 128, S, B / 4, B, pilaster_tile),
}
FLAT = {
    'plaster': plain(WALL, 0.5, 26), 'marble': plain(MARBLE, 0.25, 40), 'stone': plain(STONE.but(tint=1.0, c='#e8e0d2'), 1.4, 12),
    'gold': plain(GOLD, 0.8, 16, True), 'wood': plain(WOOD, 0.9, (120, 7)), 'dark': plain(DARK, 1.2, 12), 'red': plain(RED, 0.5, 20), 'leaf': plain(LEAF, 1.0, 9),
    'pink': plain(PINK, 0.4, 20), 'gem': plain(Mat('#ffffff', 1.0, 0.08), 0.15, 60), 'lit': plain(LIT, 0.2, 20), 'white': plain(Mat('#ffffff', 1.0, 0.6), 0.2, 30),
    'steel': plain(Mat('#cfd4dc', 0.0, 0.22, 1.0), 0.25, (90, 5)), 'marigold': plain(Mat('#f08a18', 0.0, 0.6), 1.6, 6), 'goldrough': plain(GOLD.but(c='#c98f34', rough=0.5), 1.4, 10, True),
}
for i, (k, fn) in enumerate(FLAT.items()):
    TILES[k] = (S + 128 + (i % 8) * 172, 3 * S + (i // 8) * 256, 172, 256, B * 0.336, B / 2, fn)
# The last place is shared by three small ones, for the bazaar.
SMALL = {
    'clay': plain(Mat('#9c4f2c', 0.0, 0.85), 0.7, (30, 6)), 'straw': plain(Mat('#a98343', 0.0, 0.95), 2.2, (60, 9)), 'turmeric': plain(Mat('#e0a51c', 0.0, 0.7), 0.9, 14),
}
for i, (k, fn) in enumerate(SMALL.items()):
    TILES[k] = (S + 128 + 7 * 172, 3 * S + 256 + i * 85, 172, 85, B * 0.336, B * 0.166, fn)


# -- baking ---------------------------------------------------------------------------------------

def scene_setup():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.pixel_filter_type = 'BOX'
    sc.cycles.filter_width = 1.0
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '16'
    sc.world = bpy.data.worlds.new('w')
    sc.world.color = (0, 0, 0)
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    ob = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(ob)
    sc.camera = ob
    ob.rotation_euler = (np.pi / 2, 0, 0)
    return sc, ob


def emitter(name, kind):
    """A material that shows one property of a surface as light."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    if kind == 'normal':
        g = nt.nodes.new('ShaderNodeNewGeometry')
        a = nt.nodes.new('ShaderNodeVectorMath')
        a.operation = 'MULTIPLY_ADD'
        a.inputs[1].default_value = (0.5, 0.5, 0.5)
        a.inputs[2].default_value = (0.5, 0.5, 0.5)
        nt.links.new(g.outputs['Normal'], a.inputs[0])
        nt.links.new(a.outputs[0], em.inputs[0])
    elif kind == 'ao':
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 4
        ao.inputs['Distance'].default_value = 0.7
        nt.links.new(ao.outputs['AO'], em.inputs[0])
    else:
        v = nt.nodes.new('ShaderNodeVertexColor')
        v.layer_name = kind
        nt.links.new(v.outputs['Color'], em.inputs[0])
    return mat


def bake(name, sc, cam, mats, tmp):
    x, y, w, h, mw, mh, fn = TILES[name]
    m = Model()
    fn(m)
    V, F, N, C, P, _ = m.arrays()
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], F.tolist())
    for layer, val in (('Col', C), ('Prm', P[:, :3]), ('Glow', np.repeat(P[:, 3:], 3, 1))):
        at = me.color_attributes.new(layer, 'FLOAT_COLOR', 'POINT')
        at.data.foreach_set('color', np.c_[val, np.ones(len(V))].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.normals_split_custom_set_from_vertices(unit(N).tolist())
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    me.materials.append(mats['normal'])
    iw, ih = w - 2 * PAD, h - 2 * PAD
    sx = mw / iw
    sy = mh / ih
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1.0, sy / sx
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.ortho_scale = w * sx
    cam.location = (mw / 2, -10, mh / 2)
    cam.data.clip_end = 40
    out = {}
    for k, spp in (('normal', 24), ('ao', 40), ('Col', 16), ('Prm', 16), ('Glow', 12)):
        me.materials[0] = mats[k]
        sc.cycles.samples = spp
        sc.render.filepath = os.path.join(tmp, f'{name}_{k}.exr')
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(sc.render.filepath)
        px = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(px)
        out[k] = px.reshape(h, w, 4)[..., :3].astype(float)      # rows from the bottom
        bpy.data.images.remove(im)
        os.remove(sc.render.filepath)
    bpy.data.objects.remove(ob, do_unlink=True)
    # World normals to the wall's own: right, up, out (-Y).
    n = out['normal'] * 2 - 1
    n = unit(np.stack([n[..., 0], n[..., 2], -n[..., 1]], -1))
    n[..., 2] = np.maximum(n[..., 2], 0.12)
    ao = out['ao'][..., 0]
    col, prm, glow = out['Col'], out['Prm'], out['Glow'][..., 0]
    seed = sum(map(ord, name))
    flat = getattr(fn, 'bump', None)
    # The surface's own grain, and weather: dirt in the hollows, faint stains.
    cell = getattr(fn, 'cell', 14)
    g = noise((h, w), cell, seed, 4)
    if getattr(fn, 'hammered', False):
        g = np.abs(noise((h, w), cell, seed + 1, 2)) * 1.6
    amp = (flat if flat is not None else 0.55) * 1.4
    dy, dx = np.gradient(g)
    n = unit(n + np.stack([-dx * amp, -dy * amp, 0 * dx], -1))
    metal = prm[..., 2]
    dirt = np.clip(1 - ao, 0, 1) ** 1.2
    shade = lerp(0.30, 1.0, np.clip(ao, 0, 1) ** 1.15)
    stain = 1 + 0.10 * noise((h, w), 90, seed + 3, 3) + 0.05 * g
    c = col * shade[..., None] * stain[..., None]
    warm = np.array([1.0, 0.86, 0.70])
    c = c * lerp(np.ones(3), warm, (dirt * 0.6)[..., None])
    rough = np.clip(prm[..., 1] + dirt * 0.25 + 0.10 * g * (1 + metal), 0.05, 1)
    return dict(color=np.clip(c, 0, 1), normal=n, glow=glow, tint=prm[..., 0], rough=rough, metal=metal)


def main(out, only=None):
    os.makedirs(out, exist_ok=True)
    keep = os.path.join(out, 'tiles')
    os.makedirs(keep, exist_ok=True)
    sc, cam = scene_setup()
    mats = {k: emitter(k, k) for k in ('normal', 'ao', 'Col', 'Prm', 'Glow')}
    for name in (only or TILES):
        t = time.time()
        d = bake(name, sc, cam, mats, keep)
        np.savez_compressed(os.path.join(keep, name + '.npz'), **{k: v.astype(np.float32) for k, v in d.items()})
        print(f'  {name} {time.time() - t:.1f}s', flush=True)
    if all(os.path.exists(os.path.join(keep, n + '.npz')) for n in TILES):
        assemble(out, keep)


def assemble(out, keep):
    color = np.full((SIZE, SIZE, 3), 0.4)
    nor = np.full((SIZE, SIZE, 3), 0.5)
    nor[..., 2] = 0
    srf = np.full((SIZE, SIZE, 3), 0.5)
    for name, (x, y, w, h, *_r) in TILES.items():
        d = np.load(os.path.join(keep, name + '.npz'))
        s = (slice(y, y + h), slice(x, x + w))
        f = lambda a: a[::-1]  # noqa: E731  images run downward
        color[s] = f(to_srgb(d['color']))
        nor[s] = f(np.dstack([d['normal'][..., 0] * 0.5 + 0.5, d['normal'][..., 1] * 0.5 + 0.5, d['glow']]))
        srf[s] = f(np.dstack([d['tint'], d['rough'], d['metal']]))
    for k, a in (('color', color), ('normal', nor), ('surface', srf)):
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, f'sheet_{k}.png'))
    table = {n: [t[0] + PAD, t[1] + PAD, t[2] - 2 * PAD, t[3] - 2 * PAD, round(t[4], 3), round(t[5], 3)] for n, t in TILES.items()}
    json.dump(dict(size=SIZE, tiles=table), open(os.path.join(out, 'tiles.json'), 'w'))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2].split(',') if len(sys.argv) > 2 else None)
