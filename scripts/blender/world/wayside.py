"""What the forest chapters need: the princes' bows, a leaf hut, a hearth, and
the herbs that shine by night."""

import numpy as np
from model import Mat

PI = np.pi
GOLD = Mat('#d9a441', 0, 0.3, 1.0, tile='goldrough')
WOOD = Mat('#6b4226', 0, 0.7, 0.0, tile='wood')
RED = Mat('#b0201c', 0, 0.7, 0.0, tile='red')
STEEL = Mat('#c8ccd4', 0, 0.3, 1.0, tile='steel')
PALE = Mat('#e8dcc0', 0, 0.8, 0.0, tile='white')
THATCH = Mat('#b7934f', 0, 0.95, 0.0, tile='white')
BRICK = Mat('#a5573a', 0, 0.9, 0.0, tile='white')


def bow(m):
    """A great bow, 1.75 m from tip to tip, its grip at the origin, the string behind."""
    z = np.linspace(-1, 1, 41)
    # Two limbs that swell from the grip and turn forward again at the tips.
    y = 0.30 * z ** 2 - 0.16 * np.abs(z) ** 5
    r = 0.0195 * (1 - 0.62 * np.abs(z) ** 1.5) + 0.006 * np.exp(-(z / 0.07) ** 2)
    P = np.stack([0 * z, y, 0.88 * z], 1)
    m.tube(P, list(r), WOOD, seg=10, tile='wood')
    m.tube([(0, 0, -0.075), (0, 0, 0.075)], 0.0245, RED, seg=12, tile='red')
    for s in (-1, 1):
        for a in (0.085, 0.42, 0.66):
            i = int(round((s * a / 0.88 + 1) * 20))
            i = min(max(i, 1), 39)
            d = (P[i + 1] - P[i - 1]) / np.linalg.norm(P[i + 1] - P[i - 1])
            m.tube([P[i] - d * 0.016, P[i], P[i] + d * 0.016], [r[i] * 1.25, r[i] * 1.5, r[i] * 1.25], GOLD, seg=12, tile='gold')
        m.ball(*P[0 if s < 0 else -1], 0.016, GOLD, seg=8, rings=6, tile='gold')
    m.tube([P[1], P[-2]], 0.0022, PALE, seg=4, tile='white')


def arrow(m):
    """An arrow 1 m long, flying towards +Z of the game (away from its feathers)."""
    m.tube([(0, 0.5, 0), (0, 0, 0), (0, -0.46, 0)], 0.0065, WOOD, seg=6, tile='wood')
    t = np.linspace(0, 1, 6)
    w = 0.022 * np.sin(np.clip(t * 0.8 + 0.2, 0, 1) * PI)
    for s in (1, -1):
        G = np.stack([np.stack([-w, -0.44 - 0.12 * t, 0 * t], 1), np.stack([0 * t, -0.44 - 0.12 * t, s * 0.007 * (1 - t)], 1), np.stack([w, -0.44 - 0.12 * t, 0 * t], 1)], 1)
        m.grid(G if s > 0 else G[:, ::-1], STEEL, tile='steel')
    for i in range(3):
        a = i / 3 * 2 * PI
        for s in (1, -1):
            u = np.linspace(0, 1, 5)
            h = 0.028 * np.sin(np.clip(u * 0.75 + 0.2, 0, 1) * PI) + 0.006
            G = np.stack([np.stack([np.cos(a) * 0.006 + 0 * u, 0.30 + 0.18 * u, np.sin(a) * 0.006 + 0 * u], 1),
                          np.stack([np.cos(a) * h, 0.30 + 0.18 * u, np.sin(a) * h], 1)], 1)
            m.grid(G if s > 0 else G[:, ::-1], RED, tile='red')


def hut(m):
    """A leaf hut (parṇaśālā), 4.4 m across: posts, woven walls, a deep thatch."""
    R = 1.9
    for i in range(8):
        a = (i + 0.5) / 8 * 2 * PI
        m.tube([(np.cos(a) * R, np.sin(a) * R, -0.4), (np.cos(a) * R, np.sin(a) * R, 2.05)], 0.065, WOOD, seg=7, tile='wood')
    # Withies woven between the posts, open at the front (-Y).
    for k in range(17):
        z = 0.08 + k * 0.112
        a = np.linspace(-PI / 2 + 0.42, 1.5 * PI - 0.42, 49)
        rr = R + 0.028 * np.cos(a * 8 + k * PI)
        m.tube(np.stack([np.cos(a) * rr, np.sin(a) * rr, z + 0.012 * np.sin(a * 5 + k)], 1), 0.056, THATCH, seg=6, tile='white')
    # Thatch in five shaggy courses.
    for k in range(5):
        r0, r1 = 2.75 - k * 0.52, 2.12 - k * 0.50
        z0 = 1.62 + k * 0.42
        n = 40
        a = np.linspace(0, 2 * PI, n + 1)
        shag = 0.05 * np.sin(a * 11 + k * 2) + 0.04 * np.sin(a * 17 + k)
        rows = [np.stack([np.cos(a) * (r0 + shag), np.sin(a) * (r0 + shag), z0 - 0.09 + shag * 0.6], 1),
                np.stack([np.cos(a) * (r0 + shag), np.sin(a) * (r0 + shag), z0 + 0.05 + shag * 0.6], 1),
                np.stack([np.cos(a) * r1, np.sin(a) * r1, np.full(n + 1, z0 + 0.56)], 1),
                np.stack([np.cos(a) * max(r1 - 0.4, 0.02), np.sin(a) * max(r1 - 0.4, 0.02), np.full(n + 1, z0 + 0.86)], 1)]
        m.grid(np.stack(rows, 0), THATCH, tile='white')
        under = np.stack([rows[0], np.stack([np.cos(a) * (r1 - 0.3 if r1 > 0.35 else 0.05), np.sin(a) * (r1 - 0.3 if r1 > 0.35 else 0.05), np.full(n + 1, z0 + 0.36)], 1)], 0)
        m.grid(under[::-1], THATCH, tile='white')
    m.lathe([(0.0, 3.6), (0.16, 3.72), (0.11, 4.0), (0.05, 4.22), (0.0, 4.26)], 0, 0, 0, THATCH, seg=12, tile='white')


def hearth(m):
    """A sacred fire laid in a square of bricks, 1.5 m across."""
    for i, (w, h) in enumerate(((1.5, 0.12), (1.26, 0.24), (1.04, 0.36))):
        for x, y, a, b in ((0, w / 2 - .06, w, .12), (0, -w / 2 + .06, w, .12), (w / 2 - .06, 0, .12, w - .24), (-w / 2 + .06, 0, .12, w - .24)):
            m.box(x, y, -0.6, a, b, h + 0.6, BRICK, bevel=0.01, tile='white')
    m.box(0, 0, -0.6, 0.9, 0.9, 0.74, WOOD, tile='dark')
    for i in range(7):
        a = i * 0.9
        c, s = np.cos(a), np.sin(a)
        z = 0.17 + 0.05 * (i % 3)
        m.tube([(-c * 0.38, -s * 0.38, z), (c * 0.38, s * 0.38, z + 0.07)], 0.045, WOOD, seg=7, tile='wood')


WAYSIDE = dict(bow=bow, arrow=arrow, hut=hut, hearth=hearth)
