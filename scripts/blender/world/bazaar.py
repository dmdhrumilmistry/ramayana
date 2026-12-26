"""The bazaar: awnings on poles, what is sold beneath them, a bullock cart, a
well, and the pots, baskets and sacks that stand about and can be knocked over.
All face -Y (the game's +Z); a keeper stands behind the counter at +Y."""

import numpy as np
from model import Mat
from wayside import wheel

PI = np.pi
TRAY = 1.25      # how far the brass trays lean
WOOD = Mat('#6b4226', 0, 0.7, 0.0, tile='wood')
CLOTH = Mat('#ffffff', 1.0, 0.8, tile='white')       # takes the stall's colour
PALE = Mat('#efe8da', 0, 0.8, tile='marble')
STRAW = Mat('#b7934f', 0, 0.95, tile='straw')
CLAY = Mat('#a5562f', 0, 0.85, tile='clay')
BRASS = Mat('#d9a441', 0, 0.3, 1.0, tile='goldrough')
STONE = Mat('#b9a68c', 0, 0.9, tile='stone')
DARK = Mat('#6e6052', 0, 0.9, tile='dark')


def of(tile):
    return Mat('#ffffff', 0, 0.8, tile=tile)


def awning(m):
    """Four crooked poles and their ties, 3.4 m by 2.5."""
    for x in (-1.6, 1.6):
        for y, h in ((-1.1, 2.24), (1.1, 2.62)):
            t = np.linspace(0, 1, 5)
            bow = 0.03 * np.sin(t * PI) * np.sign(x)
            m.tube(np.stack([x + bow, y + bow * 0.5, -0.4 + t * (h + 0.44)], 1), 0.043, WOOD, seg=7, tile='wood')
            m.tube([(x, y, h - 0.10), (x, y, h - 0.02)], 0.055, STRAW, seg=7, tile='straw')      # the lashing
        m.tube([(x, -1.24, 2.20), (x, 1.24, 2.62)], 0.030, WOOD, seg=6, tile='wood')
    for y, h in ((-1.1, 2.24), (1.1, 2.62)):
        m.tube([(-1.74, y, h), (0, y, h - 0.03), (1.74, y, h)], 0.032, WOOD, seg=6, tile='wood')


def awningtop(m):
    """Striped cloth laid over the poles, sagging between them, with a scalloped edge."""
    n, k = 8, 7
    v = np.linspace(0, 1, k)
    def sheet(x):
        u = (x + 1.78) / 3.56
        z = 2.265 + 0.40 * v - 0.17 * np.sin(PI * u) ** 0.8 * np.sin(PI * v) - 0.02 * np.sin(PI * u)
        return np.stack([np.full(k, x), -1.26 + 2.52 * v, z + 0.03], 1)
    X = np.linspace(-1.78, 1.78, n + 1)
    for i in range(n):
        xs = np.linspace(X[i], X[i + 1], 3)
        m.grid(np.stack([sheet(x) for x in xs], 1), CLOTH if i % 2 == 0 else PALE, tile='white' if i % 2 == 0 else 'marble')
        for s, y in ((-1, 0), (1, -1)):       # the hanging edge, before and behind
            top = np.stack([sheet(x)[y] for x in np.linspace(X[i], X[i + 1], 5)])
            d = 0.12 + 0.15 * np.sin(np.linspace(0, PI, 5)) ** 0.7
            low = top + np.stack([0 * d, np.full(5, s * 0.03), -d], 1)
            G = np.stack([low, top])
            m.grid(G if s < 0 else G[:, ::-1], CLOTH if i % 2 == 0 else PALE, tile='white' if i % 2 == 0 else 'marble')


def table(m, w, y0, y1, h, cloth=False):
    m.box(0, (y0 + y1) / 2, h - 0.05, w, y1 - y0, 0.05, WOOD, tile='wood', base=True)
    for x in (-w / 2 + 0.08, w / 2 - 0.08):
        for y in (y0 + 0.07, y1 - 0.07):
            m.tube([(x, y, -0.35), (x, y, h - 0.04)], 0.035, WOOD, seg=6, tile='wood')
    m.tube([(-w / 2 + 0.08, y1 - 0.07, 0.18), (w / 2 - 0.08, y1 - 0.07, 0.18)], 0.024, WOOD, seg=5, tile='wood')
    if cloth:       # a cloth over the counter, hanging down in front in folds
        x = np.linspace(-w / 2 - 0.02, w / 2 + 0.02, 25)
        f = 0.022 * np.sin(x * 21) + 0.012 * np.sin(x * 9 + 1)
        z = np.array([0.10, 0.30, h - 0.02, h + 0.006, h + 0.006])
        y = [y0 - 0.035 + f, y0 - 0.03 + f * 0.8, y0 - 0.018 + f * 0.2, np.full(25, y0 + 0.0), np.full(25, y1 - 0.12)]
        m.grid(np.stack([np.stack([x, yy, np.full(25, zz) + (0.012 * np.sin(x * 13) if i == 0 else 0)], 1) for i, (yy, zz) in enumerate(zip(y, z))]), CLOTH, tile='white')


def pannier(m, x, y, z, r, h):
    """A shallow basket of straw with a corded rim."""
    m.lathe([(r * 0.72, 0), (r * 0.90, h * 0.5), (r, h), (r * 0.93, h), (r * 0.80, h * 0.5)], x, y, z, STRAW, seg=12, laps=2, tile='straw')
    a = np.linspace(0, 2 * PI, 13)
    m.tube(np.stack([x + np.cos(a) * r, y + np.sin(a) * r, z + h + 0.006 * np.sin(a * 6)], 1), 0.016, STRAW, seg=5, tile='straw')


def heap(m, x, y, z, r, tile, ball, seed):
    """Fruit piled in a basket."""
    g = np.random.default_rng(seed)
    for n, rr, up in ((7, 0.66, 0.0), (4, 0.36, 0.72), (1, 0.0, 1.35)):
        for i in range(n):
            a = i / n * 2 * PI + up
            q = rr * r
            m.ball(x + np.cos(a) * q, y + np.sin(a) * q, z + ball * (0.4 + up), ball * g.uniform(.92, 1.08), of(tile), seg=6, rings=4, tile=tile)


def fruitstand(m):
    table(m, 2.9, -1.0, -0.28, 0.66, cloth=True)
    for i, (tile, b) in enumerate((('marigold', .066), ('leaf', .060), ('red', .058), ('turmeric', .070), ('pink', .056))):
        x = -1.14 + i * 0.57
        pannier(m, x, -0.66 - 0.05 * (i % 2), 0.67, 0.25, 0.13)
        heap(m, x, -0.66 - 0.05 * (i % 2), 0.74, 0.25, tile, b, i)
    # A hand of bananas from the tie, and coconuts on the ground.
    for s in (-1, 1):
        m.tube([(s * 1.05, -1.02, 2.18), (s * 1.05, -1.02, 1.62)], 0.018, STRAW, seg=5, tile='straw')
        for i in range(16):
            a, z = i * 2.4, 1.95 - 0.022 * i
            c, q = np.cos(a), np.sin(a)
            t = np.linspace(0, 1, 5)
            r = 0.02 + 0.125 * np.sin(t * PI * 0.62)
            m.tube(np.stack([s * 1.05 + c * r, -1.02 + q * r, z - 0.03 + 0.15 * t ** 2], 1), [.008, .020, .022, .018, .006], of('turmeric'), seg=5, tile='turmeric')
    pannier(m, 1.28, -1.32, 0.0, 0.33, 0.22)
    heap(m, 1.28, -1.32, 0.14, 0.33, 'wood', .092, 9)


def spices(m):
    """Cones of ground spice in rows, the back row raised."""
    m.box(0, -0.46, 0, 2.8, 0.52, 0.42, WOOD, tile='wood', faces='fblrt')
    k = 0
    for y, z, n in ((-1.02, 0.02, 5), (-0.47, 0.42, 5)):
        for i in range(n):
            tile = ('red', 'turmeric', 'marigold', 'dark', 'leaf', 'pink', 'marble', 'turmeric', 'red', 'straw')[k]
            x = -1.12 + i * 0.56
            pannier(m, x, y, z, 0.25, 0.15)
            m.lathe([(0.235, 0.12), (0.17, 0.20), (0.09, 0.30), (0.03, 0.375), (0.0, 0.385)], x, y, z, of(tile), seg=14, tile=tile)
            k += 1
    for x, y, t in ((-1.55, -1.45, 'marble'), (1.55, -1.42, 'turmeric')):
        sack_at(m, x, y, 0, 0.8, t)


def sack_at(m, x, y, z, s, fill):
    """A sack of coarse cloth with its mouth rolled down."""
    P = [(0.0, 0.0), (0.24, 0.0), (0.30, 0.10), (0.31, 0.28), (0.27, 0.46), (0.245, 0.56), (0.29, 0.60), (0.285, 0.65), (0.225, 0.645), (0.21, 0.58)]
    m.lathe([(a * s, b * s) for a, b in P], x, y, z, STRAW, seg=14, laps=3, squash=None, tile='straw')
    m.lathe([(0.225 * s, 0.57 * s), (0.13 * s, 0.66 * s), (0.0, 0.70 * s)], x, y, z, of(fill), seg=12, tile=fill)


def clothstand(m):
    """Folded lengths in piles, bolts on end, and whole pieces hung behind."""
    table(m, 2.9, -1.0, -0.30, 0.60)
    g = np.random.default_rng(4)
    C = ['white', 'red', 'turmeric', 'pink', 'leaf', 'marble', 'marigold']
    for i in range(5):
        x, z = -1.14 + i * 0.57, 0.602
        for j in range(4 + (i * 3) % 3):
            t = C[(i * 2 + j * 3) % 7]
            w, h = g.uniform(.42, .48), g.uniform(.045, .065)
            m.box(x + g.uniform(-.015, .015), -0.66 + g.uniform(-.02, .02), z, w, 0.50, h - 0.006, CLOTH if t == 'white' else of(t), bevel=0.012, tile=t)
            z += h
    for i, t in enumerate(('red', 'white', 'turmeric', 'pink', 'leaf')):
        x0 = -1.42 + i * 0.58
        x = np.linspace(x0, x0 + 0.50, 13)
        f = 0.035 * np.sin((x - x0) * 38 + i)
        rows = [np.stack([x, 1.13 + f * q, np.full(13, z)], 1) for z, q in ((0.62, 1.0), (1.2, .9), (1.9, .6), (2.54, .25), (2.60, 0.0))]
        m.grid(np.stack(rows), CLOTH if t == 'white' else of(t), tile=t)
        m.grid(np.stack([np.stack([x, 1.128 + f, np.full(13, 0.62)], 1), np.stack([x, 1.128 + f, np.full(13, 0.70)], 1)]), BRASS, tile='gold')


GHATA = [(0.0, 0.0), (0.10, 0.0), (0.19, 0.06), (0.235, 0.15), (0.22, 0.24), (0.14, 0.31), (0.095, 0.34), (0.105, 0.37), (0.135, 0.395), (0.125, 0.40), (0.085, 0.36), (0.07, 0.31)]


def ghata(m, x, y, z, s, mat=CLAY, seg=14):
    m.lathe([(a * s, b * s) for a, b in GHATA], x, y, z, mat, seg=seg, laps=2, tile=mat.tile)


def potstand(m):
    """A potter's wares: water jars stacked on the ground, bowls and lamps on the board."""
    table(m, 2.7, -0.78, -0.28, 0.56)
    for x, z, s in ((-1.1, .56, .8), (-0.68, .56, .72), (0.62, .56, .78), (1.08, .56, .85)):
        ghata(m, x, -0.53, z, s)
    for i in range(3):                       # bowls, one in another
        for j in range(4):
            m.lathe([(0.05, 0), (0.12, 0.035), (0.15, 0.08), (0.138, 0.08), (0.10, 0.035)], -0.30 + i * 0.30, -0.54, 0.56 + j * 0.035, CLAY, seg=12, tile='clay')
    for i in range(4):
        ghata(m, -1.15 + i * 0.52, -1.22 - 0.05 * (i % 2), 0, 1.05)
    for i in range(3):
        ghata(m, -0.89 + i * 0.52, -1.22, 0.36, 0.95)
    ghata(m, 1.22, -1.24, 0, 1.35, seg=16)


def brassstand(m):
    """Pots, trays, lamps and bells of brass."""
    table(m, 2.9, -1.0, -0.30, 0.62, cloth=True)
    for x, s in ((-1.15, .85), (-0.62, .7), (1.12, .95)):
        ghata(m, x, -0.60, 0.63, s, BRASS)
    for x in (-0.12, 0.42):                  # trays leaning on one another
        for j in range(3):
            with m.at(x + j * 0.07, -0.44 - j * 0.10, 0.85, pitch=TRAY):
                m.lathe([(0.0, 0.0), (0.17, 0.0), (0.21, 0.03), (0.216, 0.026), (0.17, -0.012), (0.0, -0.012)], 0, 0, 0, BRASS, seg=18, tile='goldrough')
    for i in range(5):                       # small lamps in front
        x = -0.9 + i * 0.4
        m.lathe([(0.06, 0), (0.02, 0.02), (0.018, 0.10), (0.07, 0.13), (0.075, 0.145), (0.05, 0.135)], x, -0.88, 0.63, BRASS, seg=10, tile='goldrough')
    for i in range(6):                       # bells on a cord
        x = -1.25 + i * 0.5
        m.tube([(x, -1.08, 2.18), (x, -1.08, 1.93)], 0.006, STRAW, seg=4, tile='straw')
        m.lathe([(0.062, 0.0), (0.050, 0.03), (0.036, 0.075), (0.014, 0.10), (0.0, 0.105)], x, -1.08, 1.83, BRASS, seg=10, tile='goldrough')


def cart(m):
    """A bullock cart, 2.3 m of bed, resting on its pole; sheaves and sacks on it."""
    for s in (-1, 1):
        wheel(m, s * 0.86, 0.15, 0.66, 0.62, WOOD)
    m.tube([(-0.95, 0.15, 0.66), (0.95, 0.15, 0.66)], 0.055, WOOD, seg=8, tile='wood')
    m.box(0, 0.15, 0.74, 1.30, 2.3, 0.07, WOOD, tile='wood', base=True)
    for s in (-1, 1):
        m.tube([(s * 0.62, -1.0, 0.72), (s * 0.40, -1.9, 0.62), (s * 0.06, -3.0, 0.42)], [.05, .045, .04], WOOD, seg=7, tile='wood')
        for y in np.linspace(-0.92, 1.24, 6):
            m.tube([(s * 0.63, y, 0.76), (s * 0.70, y, 1.22)], 0.022, WOOD, seg=5, tile='wood')
        for z in (0.98, 1.20):
            m.tube([(s * (0.63 + (z - .76) * .15), -0.98, z), (s * (0.63 + (z - .76) * .15), 1.30, z)], 0.02, WOOD, seg=5, tile='wood')
    m.tube([(-0.72, -3.0, 0.42), (0, -3.02, 0.46), (0.72, -3.0, 0.42)], 0.045, WOOD, seg=7, tile='wood')
    # The load.
    n, k = 17, 9
    u, v = np.linspace(0, 2 * PI, n), np.linspace(0, 1, k)
    g = np.random.default_rng(2)
    G = []
    for q in v:
        r = np.cos(q * PI / 2) ** 0.45
        G.append(np.stack([np.cos(u) * 0.62 * r + 0.03 * np.sin(u * 7 + q * 9), 0.62 + np.sin(u) * 0.62 * r + 0.03 * np.cos(u * 6 + q * 7), 0.80 + 0.72 * np.sin(q * PI / 2) + 0.025 * np.sin(u * 9 + q * 20)], 1))
    m.grid(np.stack(G), STRAW, tile='straw')
    for i in range(46):                      # stalks standing out of it
        a, q = g.uniform(0, 2 * PI), g.uniform(.05, .8)
        r = np.cos(q * PI / 2) ** 0.45 * 0.60
        p = np.array([np.cos(a) * r, 0.62 + np.sin(a) * r, 0.80 + 0.72 * np.sin(q * PI / 2)])
        d = np.array([np.cos(a), np.sin(a), g.uniform(-.5, .7)]) * g.uniform(.08, .18)
        m.tube([p, p + d], [.008, .002], STRAW, seg=3, tile='straw')
    for x, t in ((-0.32, 'turmeric'), (0.32, 'marble')):
        sack_at(m, x, -0.55, 0.81, 0.98, t)


def well(m):
    """A stone well-head with its beam, wheel and rope."""
    m.lathe([(1.18, -0.3), (1.18, 0.10), (1.06, 0.12), (1.04, 0.66), (1.14, 0.70), (1.14, 0.80), (0.82, 0.80), (0.80, 0.70), (0.80, -0.25)], 0, 0, 0, STONE, seg=24, laps=6, sharp=40, tile='ashlar')
    m.lathe([(0.81, -0.20), (0.0, -0.20)], 0, 0, 0, DARK, seg=20, tile='dark')
    for s in (-1, 1):
        m.tube([(s * 0.98, 0, 0.6), (s * 0.92, 0, 2.25)], [.075, .06], WOOD, seg=8, tile='wood')
        m.tube([(s * 0.94, 0, 1.75), (s * 0.55, 0, 2.18)], 0.035, WOOD, seg=6, tile='wood')
    m.tube([(-1.15, 0, 2.2), (1.15, 0, 2.2)], 0.065, WOOD, seg=8, tile='wood')
    a = np.linspace(0, 2 * PI, 17)
    m.tube(np.stack([0 * a, np.cos(a) * 0.15, 1.98 + np.sin(a) * 0.15], 1), 0.03, WOOD, seg=6, tile='wood')
    m.tube([(0, -0.15, 1.98), (0, -0.16, 1.05)], 0.012, STRAW, seg=5, tile='straw')
    m.tube([(0, 0.15, 1.98), (0, 0.5, 1.2), (0, 0.95, 0.84), (0.2, 1.2, 0.2), (0.5, 1.3, 0.02)], 0.012, STRAW, seg=5, tile='straw')
    ghata(m, 0, -0.16, 0.68, 0.95, BRASS)


def claypot(m):
    ghata(m, 0, 0, 0, 1.25, seg=18)


def basketful(m):
    pannier(m, 0, 0, 0, 0.30, 0.24)
    heap(m, 0, 0, 0.16, 0.30, 'marigold', .078, 3)


def sack(m):
    sack_at(m, 0, 0, 0, 1.0, 'turmeric')


BAZAAR = dict(awning=awning, awningtop=awningtop, fruitstand=fruitstand, spices=spices, clothstand=clothstand, potstand=potstand, brassstand=brassstand,
              cart=cart, well=well, claypot=claypot, basketful=basketful, sack=sack)
