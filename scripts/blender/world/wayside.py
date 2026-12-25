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
    """A great bow, 1.75 m from tip to tip, its grip at the origin, strung by the game, which draws it."""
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


def boat(m):
    """A river boat, 6.4 m long, its bow and stern turned up: strakes of plank,
    ribs, three thwarts. The waterline is at the origin."""
    n, k = 33, 13
    t = np.linspace(-1, 1, n)
    half = 0.82 * (1 - np.abs(t) ** 2.6) ** 0.75 + 0.035          # half its breadth
    keel = -0.34 + 0.62 * np.abs(t) ** 3.2
    rim = 0.36 + 0.52 * np.abs(t) ** 2.4
    a = np.linspace(-1, 1, k)
    def skin(g, up):
        rows = []
        for i in range(n):
            s = np.sign(a) * np.abs(a) ** 0.8
            z = keel[i] + up + (rim[i] - keel[i] - up) * np.abs(a) ** 2.2
            rows.append(np.stack([s * (half[i] - g), np.full(k, t[i] * 3.2 * (1 - g * 0.3)), z], 1))
        return np.stack(rows, 0)
    m.grid(skin(0, 0), WOOD, tile='wood')
    m.grid(skin(0.05, 0.05)[:, ::-1], WOOD, tile='wood')
    for s in (-1, 1):
        m.tube(np.stack([s * (half - 0.02), t * 3.2, rim + 0.01], 1), 0.042, WOOD, seg=7, tile='wood')
        for q in (0.35, 0.65):                                     # laps of the strakes
            z = keel + (rim - keel) * q ** 2.2
            m.tube(np.stack([s * (half * q ** 0.8 + 0.006), t * 3.2, z], 1), 0.014, WOOD, seg=5, tile='dark')
    for y in (-1.9, -1.15, 1.15, 1.9):
        w = 0.82 * (1 - abs(y / 3.2) ** 2.6) ** 0.75
        m.tube(np.stack([np.linspace(-1, 1, 11) * w * 0.95, np.full(11, y), -0.27 + 0.55 * np.abs(np.linspace(-1, 1, 11)) ** 2.4], 1), 0.03, WOOD, seg=6, tile='wood')
    for y in (-1.55, 0.05, 1.55):
        w = 0.82 * (1 - abs(y / 3.2) ** 2.6) ** 0.75
        m.box(0, y, 0.14, w * 1.86, 0.30, 0.05, WOOD, bevel=0.01, base=True, tile='wood')
    for s in (-1, 1):
        m.lathe([(0.0, 0.84), (0.05, 0.86), (0.07, 0.93), (0.04, 1.0), (0.0, 1.03)], 0, s * 3.18, 0, GOLD, seg=10, tile='gold')


def altar(m):
    """The fire altar of a great sacrifice: a falcon's square of five steps of
    brick, 5 m across, its rim painted with flour, a post at each corner."""
    for i in range(5):
        w, h = 5.0 - i * 0.62, 0.16 + i * 0.16
        for x, y, a, b in ((0, w / 2 - .155, w, .31), (0, -w / 2 + .155, w, .31), (w / 2 - .155, 0, .31, w - .62), (-w / 2 + .155, 0, .31, w - .62)):
            m.box(x, y, -0.6, a, b, h + 0.6, BRICK, bevel=0.012, tile='white')
            m.box(x, y, h - 0.004, a * 0.985 if a > b else a * 0.5, b * 0.985 if b > a else b * 0.5, 0.008, PALE, tile='white')
    m.box(0, 0, -0.6, 1.96, 1.96, 1.05, WOOD, tile='dark')
    for i in range(11):
        a = i * 0.75
        c, s = np.cos(a), np.sin(a)
        z = 0.50 + 0.08 * (i % 4)
        m.tube([(-c * 0.8, -s * 0.8, z), (c * 0.8, s * 0.8, z + 0.10)], 0.07, WOOD, seg=7, tile='wood')
    for x in (-1, 1):
        for y in (-1, 1):
            m.lathe([(0.10, 0), (0.09, 0.2), (0.07, 0.3), (0.065, 2.0), (0.09, 2.08), (0.07, 2.2), (0.03, 2.32), (0.0, 2.36)], x * 2.9, y * 2.9, 0, WOOD, seg=10, tile='wood')
            m.lathe([(0.072, 1.30), (0.085, 1.33), (0.085, 1.50), (0.072, 1.53)], x * 2.9, y * 2.9, 0, RED, seg=10, tile='red')
    for x in (-1, 1):                                              # strings of leaves between the posts
        t = np.linspace(-1, 1, 25)
        for P3 in (np.stack([0 * t + x * 2.9, t * 2.9, 2.0 - 0.34 * (1 - t ** 2)], 1), np.stack([t * 2.9, 0 * t + x * 2.9, 2.0 - 0.34 * (1 - t ** 2)], 1)):
            m.tube(P3, 0.012, THATCH, seg=5, tile='white')
            for q in P3[1:-1:2]:
                m.ball(*(q - [0, 0, 0.05]), 0.05, Mat('#e88a1c', 0, 0.8, 0.0, tile='white'), seg=7, rings=5, tile='white')


def wheel(m, x, y, z, r, mat=GOLD):
    a = np.linspace(0, 2 * PI, 41)
    m.tube(np.stack([0 * a + x, y + np.cos(a) * r, z + np.sin(a) * r], 1), 0.055, WOOD, seg=8, tile='wood')
    m.tube(np.stack([0 * a + x, y + np.cos(a) * (r + 0.045), z + np.sin(a) * (r + 0.045)], 1), 0.022, mat, seg=6, tile='gold')
    for i in range(12):
        c, s = np.cos(i * PI / 6), np.sin(i * PI / 6)
        m.tube([(x, y + c * 0.1, z + s * 0.1), (x, y + c * r * 0.55, z + s * r * 0.55), (x, y + c * r, z + s * r)], [0.032, 0.021, 0.028], WOOD, seg=6, tile='wood')
    m.tube([(x - 0.12, y, z), (x + 0.12, y, z)], [0.13, 0.13], mat, seg=14, tile='gold')


def chariot(m):
    """A war chariot, facing -Y (the game's +Z): a carved car on two wheels, a
    pole, a canopy on four posts, and a staff for the banner."""
    for s in (-1, 1):
        wheel(m, s * 1.02, 0.25, 0.72, 0.68)
    m.tube([(-1.1, 0.25, 0.72), (1.1, 0.25, 0.72)], 0.06, WOOD, seg=8, tile='wood')
    m.box(0, 0.1, 0.80, 1.62, 2.1, 0.12, WOOD, bevel=0.02, tile='wood')
    m.tube([(0, -0.9, 0.86), (0, -2.0, 0.78), (0, -3.6, 1.06)], [0.07, 0.06, 0.05], WOOD, seg=8, tile='wood')
    m.tube([(-0.75, -3.5, 1.10), (0, -3.55, 1.08), (0.75, -3.5, 1.10)], 0.05, WOOD, seg=8, tile='wood')
    # The breastwork, high in front and falling to the back.
    q = np.linspace(-PI * 0.5 - 1.75, -PI * 0.5 + 1.75, 33)
    c, s = np.cos(q), np.sin(q)
    X, Y = np.sign(c) * np.abs(c) ** 0.6 * 0.80, np.sign(s) * np.abs(s) ** 0.6 * 0.98 + 0.08
    top = 1.42 + 0.42 * np.clip(-s, 0, 1) ** 1.5
    for off, flip in ((0, False), (0.05, True)):
        G = np.stack([np.stack([X * (1 - off), Y * (1 - off), np.full(33, 0.90)], 1), np.stack([X * (1.04 - off), Y * (1.04 - off), (top + 0.9) / 2], 1), np.stack([X * (1 - off), Y * (1 - off), top], 1)], 0)
        m.grid(G if flip else G[::-1], GOLD, tile='goldrough')
    m.tube(np.stack([X, Y, top + 0.01], 1), 0.045, GOLD, seg=8, tile='gold')
    m.tube(np.stack([X * 1.02, Y * 1.02, 0 * X + 0.95], 1), 0.05, GOLD, seg=8, tile='gold')
    for i in range(2, 33, 4):
        m.ball(X[i] * 1.05, Y[i] * 1.05, (top[i] + 0.95) / 2, 0.065, RED, seg=10, rings=7, tile='gem')
    for x in (-1, 1):
        for y in (-0.62, 0.92):
            m.lathe([(0.05, 0.9), (0.04, 1.2), (0.035, 2.9), (0.06, 2.97), (0.04, 3.05)], x * 0.66, y, 0, GOLD, seg=10, tile='gold')
    m.lathe([(1.16, 2.96), (1.20, 3.02), (1.02, 3.16), (0.72, 3.40), (0.36, 3.62), (0.10, 3.74), (0.07, 3.86), (0.12, 3.95), (0.0, 4.2)], 0, 0.15, 0, RED, seg=28, tile='red')
    m.lathe([(0.06, 3.70), (1.14, 2.98)][::-1], 0, 0.15, 0, GOLD, seg=28, tile='goldrough')
    a = np.linspace(0, 2 * PI, 29)
    m.tube(np.stack([np.cos(a) * 1.17, np.sin(a) * 1.17 + 0.15, 0 * a + 2.98], 1), 0.04, GOLD, seg=8, tile='gold')
    for i in range(28):
        m.ball(np.cos(a[i]) * 1.17, np.sin(a[i]) * 1.17 + 0.15, 2.87, 0.035, GOLD, seg=6, rings=5, tile='gold')
    m.tube([(0, 1.12, 0.9), (0, 1.12, 5.6)], 0.035, GOLD, seg=8, tile='gold')
    m.grid(np.stack([np.stack([0.02 + 0 * a[:9], 1.15 + np.linspace(0, 1.5, 9), 5.55 - 0.10 * np.arange(9) / 8 + 0.05 * np.sin(np.arange(9))], 1), np.stack([0.02 + 0 * a[:9], 1.15 + np.linspace(0, 1.5, 9), 4.8 + 0.30 * np.arange(9) / 8 + 0.05 * np.sin(np.arange(9))], 1)], 0), RED, tile='red')
    m.grid(np.stack([np.stack([0.018 + 0 * a[:9], 1.15 + np.linspace(0, 1.5, 9), 5.55 - 0.10 * np.arange(9) / 8 + 0.05 * np.sin(np.arange(9))], 1), np.stack([0.018 + 0 * a[:9], 1.15 + np.linspace(0, 1.5, 9), 4.8 + 0.30 * np.arange(9) / 8 + 0.05 * np.sin(np.arange(9))], 1)], 0)[::-1], RED, tile='red')


def bier(m):
    """The iron car of Śiva's bow, on eight wheels: a long low chest with a bed
    of red silk, and two gold forks to hold the bow. Its length runs along X."""
    IRON = Mat('#4a4644', 0, 0.45, 0.7, tile='goldrough')
    for s in (-1, 1):
        for x in (-1.35, -0.45, 0.45, 1.35):
            a = np.linspace(0, 2 * PI, 29)
            y = s * 0.60
            m.tube(np.stack([x + np.cos(a) * 0.24, 0 * a + y, 0.27 + np.sin(a) * 0.24], 1), 0.045, WOOD, seg=8, tile='wood')
            m.tube(np.stack([x + np.cos(a) * 0.275, 0 * a + y, 0.27 + np.sin(a) * 0.275], 1), 0.016, GOLD, seg=6, tile='gold')
            for i in range(8):
                c, q = np.cos(i * PI / 4), np.sin(i * PI / 4)
                m.tube([(x, y, 0.27), (x + c * 0.24, y, 0.27 + q * 0.24)], 0.018, WOOD, seg=6, tile='wood')
            m.tube([(x, y - 0.07, 0.27), (x, y + 0.07, 0.27)], 0.06, GOLD, seg=12, tile='gold')
    m.box(0, 0, 0.36, 3.5, 1.04, 0.10, WOOD, bevel=0.015, tile='wood')
    m.box(0, 0, 0.46, 3.34, 0.92, 0.38, IRON, bevel=0.03, tile='goldrough')
    for z in (0.50, 0.80):
        m.box(0, 0, z, 3.42, 1.00, 0.035, GOLD, bevel=0.01, tile='gold')
    for s in (-1, 1):
        for x in np.linspace(-1.45, 1.45, 9):
            m.ball(x, s * 0.47, 0.66, 0.055, RED if int(round(x * 10)) % 2 else GOLD, seg=10, rings=7, tile='gem')
    n = 25
    t = np.linspace(-1, 1, n)                                      # the silk, sunk where it has lain
    rows = [np.stack([t * 1.62, np.full(n, y), 0.86 + 0.05 * (1 - (y / 0.44) ** 2) - 0.03 * np.sin(t * 9 + y * 5) * 0.4 - 0.03 * np.exp(-(y / 0.12) ** 2)], 1) for y in np.linspace(-0.44, 0.44, 9)]
    m.grid(np.stack(rows, 0), RED, tile='red')
    for x in (-0.95, 0.95):
        m.tube([(x, 0, 0.84), (x, 0, 1.02)], 0.035, GOLD, seg=10, tile='gold')
        a = np.linspace(PI, 2 * PI, 13)
        m.tube(np.stack([0 * a + x, np.cos(a) * 0.10, 1.13 + np.sin(a) * 0.10], 1), 0.024, GOLD, seg=8, tile='gold')
    for s in (-1, 1):                                              # marigolds along both sides
        q = np.linspace(-1.6, 1.6, 65)
        for x in q:
            m.ball(x, s * 0.53, 0.78 - 0.13 * abs(np.sin(x * PI / 0.8)), 0.045, RED if int(x * 10 + 40) % 3 else GOLD, seg=6, rings=4, tile='red' if int(x * 10 + 40) % 3 else 'goldrough')


def sandals(m):
    """A pair of wooden sandals on a cushion: a kingdom's king for fourteen years."""
    m.ball(0, 0, 0.09, 0.30, RED, seg=22, rings=12, scale=(1, 0.86, 0.32), tile='red')
    for s in (-1, 1):
        t = np.linspace(0, 2 * PI, 25)
        o = np.stack([np.cos(t) * (0.045 + 0.010 * np.sin(t)) + s * 0.075, -np.sin(t) * 0.125], 1)
        rows = [np.c_[o, np.full(25, z)] for z in (0.205, 0.225)]
        m.grid(np.stack(rows, 0), WOOD, tile='wood')
        m.grid(np.stack([rows[1], np.tile([s * 0.075, 0, 0.227], (25, 1))], 0), WOOD, tile='wood')
        for y in (0.07, -0.05):
            m.box(s * 0.075, y, 0.17, 0.07, 0.03, 0.04, WOOD, tile='wood')
        m.lathe([(0.007, 0.22), (0.006, 0.255), (0.015, 0.262), (0.012, 0.275), (0, 0.28)], s * 0.075, -0.075, 0, GOLD, seg=10, tile='gold')


def cave(m):
    """A cave under a hill, 46 m long: a dark passage from the south (-Y) that
    opens into a great vault. The rock is one skin inside and one outside."""
    from beasts import noise3
    L, na, nt = 46.0, 57, 60
    t = np.linspace(0, 1, nt)
    a = np.linspace(-0.12, PI + 0.12, na)
    k = 1 / (1 + np.exp(-(t - 0.46) * 26))
    R = (3.4 + 13.6 * k) * np.sqrt(np.clip(1 - np.clip((t - 0.72) / 0.28, 0, 1) ** 2.4, 0.0009, 1))
    H = (3.9 + 9.6 * k) * np.sqrt(np.clip(1 - np.clip((t - 0.72) / 0.28, 0, 1) ** 2.4, 0.0009, 1))
    bend = 3.0 * np.sin(np.clip(t / 0.46, 0, 1) * PI)
    ROCK = Mat('#8a7a68', 0, 0.95, 0.0, tile='white')
    def shell(g, seed, rough):
        X = np.cos(a)[None] * (R + g)[:, None] + bend[:, None]
        Z = np.sin(a)[None] * (H + g)[:, None] - 0.3
        Y = np.repeat((-L / 2 + t * L)[:, None], na, 1)
        V = np.stack([X, Y, Z], 2)
        n = noise3(V.reshape(-1, 3), 0.28, 4, seed).reshape(nt, na) * 1.0 + noise3(V.reshape(-1, 3), 0.9, 3, seed + 1).reshape(nt, na) * 0.35
        d = np.stack([np.cos(a), 0 * a, np.sin(a)], 1)[None]
        return V + d * (n * rough * np.clip(R / 6, 0.4, 1)[:, None])[..., None]
    inner = shell(0.0, 5, 1.0)
    m.grid(inner, ROCK, tile='white')
    outer = shell(2.6, 9, 2.4)
    m.grid(outer[:, ::-1], ROCK, tile='white')
    # The lip of the mouth joins the two.
    m.grid(np.stack([outer[0], inner[0]], 0), ROCK, tile='white')
    r = np.random.default_rng(12)
    for i in range(34):                                           # stone icicles, and what has dripped from them
        q = r.uniform(0.50, 0.92); j = int(q * (nt - 1)); u = int(r.uniform(12, na - 12))
        p = inner[j, u]; l = r.uniform(0.8, 3.0); w = l * 0.13
        m.lathe([(0.0, -l), (w * 0.25, -l * 0.7), (w * 0.6, -l * 0.3), (w * 1.3, 0.3)], p[0], p[1], p[2], ROCK, seg=8, tile='white')


WAYSIDE = dict(bow=bow, arrow=arrow, hut=hut, hearth=hearth, boat=boat, altar=altar, chariot=chariot, sandals=sandals, bier=bier, cave=cave)
