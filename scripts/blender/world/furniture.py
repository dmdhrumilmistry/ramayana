"""What stands inside Rāvaṇa's palace: the crystal throne, the royal bed, the
couches of the sleeping women, food and wine, instruments, treasure, lamps.
Metres, standing on z = 0, their fronts toward -Y."""

import numpy as np

from model import MARBLE, DARK, GOLD, RED, WOOD, LEAF, PINK, GEM, Mat, circle

PI = np.pi


def bolster(m, x, y, z, L, r, mat=RED, tile='red', yaw=0.0):
    """A round cushion lying along X, gathered at its ends with gold."""
    with m.at(x, y, z + r, yaw=yaw):
        with m.at(-L / 2, 0, 0, roll=PI / 2):
            p = [(0.0, 0.0), (0.35 * r, 0.004), (0.72 * r, 0.03 * L), (0.96 * r, 0.09 * L), (r, 0.25 * L), (1.02 * r, 0.5 * L), (r, 0.75 * L), (0.96 * r, 0.91 * L), (0.72 * r, 0.97 * L), (0.35 * r, L - 0.004), (0.0, L)]
            m.lathe(p, 0, 0, 0, mat, seg=16, tile=tile)
            for q in (0.055, 0.945):
                m.lathe([(0.86 * r, q * L - 0.012), (0.93 * r, q * L), (0.86 * r, q * L + 0.012)], 0, 0, 0, GOLD, seg=16, tile='gold')


def cushion(m, x, y, z, w, d, h, mat=RED, tile='red', yaw=0.0, pitch=0.0):
    with m.at(x, y, z, yaw=yaw, pitch=pitch):
        n = 11
        u = np.linspace(-1, 1, n)
        X, Y = np.meshgrid(u, u)
        swell = ((1 - X ** 4) * (1 - Y ** 4)) ** 0.42
        pinch = 1 - 0.07 * (1 - np.abs(X) ** 2) * np.abs(Y) ** 3
        pinch2 = 1 - 0.07 * (1 - np.abs(Y) ** 2) * np.abs(X) ** 3
        G = np.stack([X * w / 2 * pinch2, Y * d / 2 * pinch, h / 2 + swell * h / 2], -1)
        m.grid(G, mat, tile=tile)
        G2 = G.copy(); G2[..., 2] = h / 2 - swell * h / 2 * 0.8
        m.grid(G2[:, ::-1], mat, tile=tile)
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.ball(sx * w / 2, sy * d / 2, h / 2, 0.035, GOLD, seg=6, rings=4, tile='gold')


def leg(m, x, y, h, r=0.09, z=0.0):
    p = [(1.3, 0), (1.3, .06), (.7, .14), (1.15, .30), (1.2, .42), (.62, .56), (.8, .66), (1.25, .80), (1.3, .93), (1.3, 1)]
    m.lathe([(a * r, b * h) for a, b in p], x, y, z, GOLD, seg=10, tile='gold')


def fringe(m, w, d, z, h, tile='marigold', mat=GOLD):
    m.box(0, 0, z, w, d, h, mat, tile=tile)


def throne(m):
    # Three marble steps, then the seat borne up on gold lions' feet.
    for i, (w, d) in enumerate(((5.6, 5.0), (4.6, 4.0), (3.6, 3.0))):
        m.box(0, 0.3, 0.26 * i, w, d, 0.26, MARBLE, bevel=0.02, tile='marble')
        m.box(0, 0.3, 0.26 * i + 0.09, w + 0.05, d + 0.05, 0.07, GOLD, tile='gold')
    z = 0.78
    for sx in (-1, 1):
        for y in (-0.55, 1.05):
            leg(m, sx * 1.05, y, 0.5, 0.15, z)
    m.box(0, 0.25, z + 0.44, 2.5, 1.9, 0.20, GOLD, bevel=0.03, tile='goldrough')
    m.box(0, 0.25, z + 0.62, 2.36, 1.76, 0.05, GOLD, tile='gem')
    cushion(m, 0, 0.18, z + 0.64, 2.05, 1.55, 0.26)
    # The arms.
    for sx in (-1, 1):
        with m.at(sx * 1.14, 0, z + 0.62):
            m.box(0, 0.25, 0, 0.18, 1.6, 0.42, GOLD, tile='goldrough')
            bolster(m, 0, 0.25, 0.40, 1.5, 0.12, yaw=PI / 2)
            m.ball(0, -0.62, 0.52, 0.17, GOLD, seg=14, rings=8, tile='gold')
            m.ball(0, -0.72, 0.55, 0.07, GEM, seg=8, rings=5, tile='gem')
    # The back: a great leaf of gold set with stones.
    n = 40
    a = np.linspace(0, 1, n)
    half = 1.18 * (1 + 0.16 * np.sin(a * PI)) * np.clip(1 - a ** 5, 0, 1) ** 0.62
    H = 2.75
    out = np.concatenate([np.stack([half, a * H], 1), np.stack([-half, a * H], 1)[::-1]])
    with m.at(0, 1.12, z + 0.60, pitch=-0.07):
        m.slab(out, -0.08, 0.08, GOLD, tile='goldrough')
        inn = out * [0.80, 0.84] + [0, 0.16]
        m.slab(inn, -0.13, -0.06, RED, tile='red')
        for i in range(17):
            t = i / 16
            x = -1.05 + 2.1 * t
            yy = 0.45 + 2.02 * np.sin(PI * t) ** 0.7
            m.ball(x * 0.97, -0.10, yy, 0.062, GEM, seg=8, rings=5, tile='gem')
        for i in range(9):
            with m.at(0, -0.12, 1.55, roll=0):
                with m.at(0, 0, 0, roll=i / 9 * 2 * PI):
                    m.petal(0, 0, 0.10, 0.24, 0.42, GOLD, thick=0.2, n=4, rib=False, tile='gold')
        m.ball(0, -0.16, 1.55, 0.14, GEM, seg=12, rings=8, tile='gem')
    # The white umbrella of a king.
    m.lathe([(0.045, 0), (0.045, 2.6)], 0, 1.35, z + 2.9, GOLD, seg=8, tile='gold')
    m.lathe([(1.75, 5.72), (1.62, 5.98), (1.1, 6.32), (0.45, 6.52), (0.0, 6.6)], 0, 1.0, 0, MARBLE, seg=28, laps=6, tile='white')
    m.lathe([(0.0, 6.42), (1.1, 6.2), (1.70, 5.70)], 0, 1.0, 0, RED, seg=28, laps=6, tile='red')
    m.lathe([(1.70, 5.52), (1.79, 5.55), (1.79, 5.74), (1.70, 5.76)], 0, 1.0, 0, GOLD, seg=28, laps=8, tile='gold')
    m.lathe([(0.0, 6.58), (0.09, 6.6), (0.14, 6.72), (0.05, 6.86), (0.0, 7.05)], 0, 1.0, 0, GOLD, seg=10, tile='gold')


def royalbed(m):
    """The crystal bed: 5.2 by 4.6 m, its bedding 1.0 m up, head toward +Y."""
    W, D = 5.2, 4.6
    m.box(0, 0, 0, W + 1.8, D + 1.6, 0.24, MARBLE, bevel=0.02, tile='marble')
    m.box(0, 0, 0.09, W + 1.86, D + 1.66, 0.06, GOLD, tile='gold')
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(m, sx * (W / 2 - 0.2), sy * (D / 2 - 0.2), 0.42, 0.20, 0.24)
    m.box(0, 0, 0.56, W, D, 0.24, GOLD, bevel=0.03, tile='goldrough')
    m.box(0, 0, 0.60, W + 0.06, D + 0.06, 0.10, GOLD, tile='gem')
    cushion(m, 0, 0, 0.66, W - 0.16, D - 0.14, 0.42, MARBLE, 'white')
    # A red cloth drawn across the foot of it.
    n = 25
    x = np.linspace(-1, 1, n)
    y = np.linspace(-1, 1, 9)
    X, Y = np.meshgrid(x, y)
    sag = np.clip((np.abs(X) - 0.90) / 0.10, 0, 1)
    # It lies on the bedding wherever that swells, and hangs at the sides.
    px, py = X * (W / 2 + 0.02), -1.35 + Y * 0.80
    bx, by = np.clip(px / ((W - 0.16) / 2), -1, 1), np.clip(py / ((D - 0.14) / 2), -1, 1)
    bed = 0.66 + 0.21 + 0.21 * ((1 - bx ** 4) * (1 - by ** 4)) ** 0.42
    Z = np.maximum(bed + 0.022, 1.02 - 0.30 * sag ** 1.5) + 0.006 * np.sin(X * 23 + Y * 4) + 0.005 * np.sin(Y * 17 + X * 5)
    m.grid(np.stack([px, py, Z], -1), RED, tile='red')
    # The long pillow under his head, and the heaped cushions on either side.
    cushion(m, 0, D / 2 - 0.78, 1.04, 1.45, 0.66, 0.20, MARBLE, 'white')
    for sx in (-1, 1):
        cushion(m, sx * 1.62, D / 2 - 0.42, 1.06, 1.20, 0.72, 0.30, RED, 'red', pitch=0.62)
        cushion(m, sx * 1.66, D / 2 - 0.80, 1.05, 0.80, 0.50, 0.22, PINK, 'pink', pitch=0.45, yaw=sx * 0.12)
        bolster(m, sx * (W / 2 - 0.35), -0.1, 1.0, 1.7, 0.16, yaw=PI / 2)
    # The headboard, then four posts and the frame that holds the canopy.
    a = np.linspace(-1, 1, 30)
    top = 1.35 + 0.75 * np.cos(a * PI / 2) ** 0.7 + 0.10 * np.cos(a * PI * 3.5)
    out = np.concatenate([[(-W / 2, 0)], [(W / 2, 0)], np.stack([a[::-1] * W / 2, top[::-1]], 1)])
    with m.at(0, D / 2 + 0.02, 0.6):
        m.slab(out, -0.07, 0.07, GOLD, tile='gold')
        # Red quilting let into it, buttoned with stones.
        cols = 9
        for i in range(cols):
            cw, ch = (W - 0.36) / cols, 0.44
            high = min(np.interp(((i - (cols - 1) / 2) * cw + e * cw / 2) / (W / 2), a, top) for e in (-1, 1))
            for j in range(int((high - 0.42 - 0.10) / ch)):
                with m.at((i - (cols - 1) / 2) * cw, -0.075, 0.42 + ch * (j + 0.5), pitch=PI / 2):
                    cushion(m, 0, 0, 0, cw - 0.03, ch - 0.03, 0.11, RED, 'red')
        for i in range(11):
            t = -0.86 + 1.72 * i / 10
            m.ball(t * W / 2, -0.09, np.interp(t, a, top) - 0.09, 0.045, GEM, seg=8, rings=5, tile='gem')
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = [(.12, 0), (.12, .10), (.075, .18), (.10, .5), (.07, .62), (.062, 2.6), (.10, 2.7), (.07, 2.78), (.11, 2.95), (.11, 3.05)]
            m.lathe(p, sx * (W / 2 + 0.12), sy * (D / 2 + 0.12), 0.76, GOLD, seg=10, tile='gold')
            m.lathe([(0.0, 0), (.13, .03), (.17, .14), (.10, .26), (.03, .36), (0, .5)], sx * (W / 2 + 0.12), sy * (D / 2 + 0.12), 3.95, GOLD, seg=10, tile='gold')
    for sy in (-1, 1):
        m.box(0, sy * (D / 2 + 0.12), 3.78, W + 0.4, 0.14, 0.18, GOLD, tile='goldrough')
    for sx in (-1, 1):
        m.box(sx * (W / 2 + 0.12), 0, 3.78, 0.14, D + 0.4, 0.18, GOLD, tile='goldrough')
    # The canopy, sagging between its edges, and its scalloped fall.
    u = np.linspace(-1, 1, 17)
    X, Y = np.meshgrid(u, u)
    Z = 3.94 + 0.55 * np.clip(1 - np.maximum(np.abs(X), np.abs(Y)), 0, 1) ** 0.8
    G = np.stack([X * (W / 2 + 0.1), Y * (D / 2 + 0.1), Z], -1)
    m.grid(G, RED, tile='red')
    for i in range(4):
        L, dd = ((W, D) if i % 2 == 0 else (D, W))
        with m.at(0, 0, 0, yaw=i * PI / 2):
            t = np.linspace(0, 1, 61)
            k = max(5, round(L))
            drop = 0.26 + 0.18 * np.abs(np.sin(t * PI * k))
            xs = (t - 0.5) * (L + 0.36)
            yy = -(dd / 2 + 0.21) + 0.015 * np.sin(t * 90)
            m.grid(np.stack([np.stack([xs, yy, 3.80 - drop], -1), np.stack([xs, yy, 0 * xs + 3.80], -1)]), RED, tile='red')


def couch(m):
    """A low bed for one: 2.3 by 1.15 m, its top 0.48 m up, head toward +X."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(m, sx * 1.02, sy * 0.46, 0.26, 0.085)
    m.box(0, 0, 0.22, 2.3, 1.15, 0.12, GOLD, bevel=0.02, tile='goldrough')
    cushion(m, 0, 0, 0.28, 2.24, 1.10, 0.24, MARBLE, 'white')
    bolster(m, 1.0, 0, 0.44, 0.95, 0.12, yaw=PI / 2)


def rugbed(m):
    """Quilts and cushions laid on the floor."""
    cushion(m, 0, 0, 0.0, 2.5, 1.5, 0.16, RED, 'red')
    cushion(m, 0.95, 0.1, 0.12, 0.62, 0.5, 0.20, PINK, 'pink', yaw=0.2)
    bolster(m, -0.1, 0.72, 0.05, 1.4, 0.13, MARBLE, 'white')


def cup(m, x, y, z, s=1.0):
    m.lathe([(.0, 0), (.055, 0), (.05, .012), (.012, .03), (.012, .075), (.05, .10), (.062, .15), (.058, .15), (.045, .105), (.0, .09)], x, y, z, GOLD, seg=12, s=s, tile='gold')


def ewer(m, x, y, z, s=1.0, yaw=0.0):
    with m.at(x, y, z, yaw=yaw):
        m.lathe([(0, 0), (.09, 0), (.075, .03), (.13, .10), (.15, .18), (.12, .26), (.045, .33), (.04, .42), (.07, .47), (.055, .47), (.0, .40)], 0, 0, 0, GOLD, seg=16, s=s, tile='gold')
        m.tube(np.array([(.12, 0, .16), (.21, 0, .22), (.23, 0, .34), (.30, 0, .42)]) * s, np.array([.03, .022, .018, .014]) * s, GOLD, seg=7, tile='gold')


def feast(m):
    """A low table 2.4 by 1.1 m with what is left of a feast."""
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg(m, sx * 1.02, sy * 0.40, 0.40, 0.075)
    m.box(0, 0, 0.38, 2.4, 1.1, 0.07, WOOD, bevel=0.015, tile='wood')
    m.box(0, 0, 0.395, 2.43, 1.13, 0.03, GOLD, tile='gold')
    z = 0.45
    rng = np.random.default_rng(4)
    for x, r in ((-0.72, 0.34), (0.15, 0.38), (0.86, 0.26)):
        m.lathe([(0, 0), (r * .45, 0), (r * .5, .02), (r, .055), (r * 1.02, .075), (r * .93, .062), (r * .4, .03), (0, .03)], x, 0.05, z, GOLD, seg=22, tile='gold')
        for i in range(16):
            a, q = rng.uniform(0, 2 * PI), r * 0.62 * rng.uniform(0, 1) ** .5
            f = rng.uniform(0.05, 0.075)
            t, mt = (('red', RED), ('marigold', GOLD), ('leaf', LEAF), ('pink', PINK))[int(rng.integers(4))]
            m.ball(x + q * np.cos(a), 0.05 + q * np.sin(a), z + 0.075 + 0.10 * (1 - q / r) * (i % 3) / 2 * 1.2, f, mt, seg=9, rings=6, scale=(1, 1, .92), tile=t)
    for x, y in ((-0.25, -0.34), (0.48, -0.38), (-0.98, -0.30), (0.95, -0.35), (0.42, 0.42)):
        cup(m, x, y, z, 1.15)
    with m.at(-0.42, 0.40, z + 0.06, roll=PI / 2, yaw=0.7):
        cup(m, 0, 0, -0.08, 1.15)  # one lies where it fell
    ewer(m, -0.15, 0.36, z, 1.1, 0.6)


def jar(m):
    """A wine jar as high as a man's chest: 1.25 m."""
    m.lathe([(0, 0), (.20, 0), (.22, .03), (.30, .16), (.42, .42), (.46, .66), (.40, .88), (.24, 1.02), (.18, 1.08), (.18, 1.14), (.24, 1.19), (.245, 1.23), (.20, 1.24), (.16, 1.18), (.0, 1.12)], 0, 0, 0, DARK, seg=24, laps=2, tile='wood')
    for z, r in ((.42, .425), (.66, .467), (.88, .407)):
        m.lathe([(r, z - .025), (r + .022, z), (r, z + .025)], 0, 0, 0, GOLD, seg=24, laps=3, tile='gold')
    for i in range(10):
        with m.at(0, 0, 0.90, yaw=i / 10 * 2 * PI):
            m.petal(0, -0.40, 0, 0.22, 0.17, GOLD, thick=0.15, pitch=-0.95, n=3, rib=False, tile='gold')


def chest(m):
    """A treasure chest, its lid thrown back: 1.3 by 0.8 m."""
    m.box(0, 0, 0.05, 1.3, 0.8, 0.52, WOOD, bevel=0.02, faces='fblru', tile='wood')
    for x in (-0.55, 0.0, 0.55):
        m.box(x, 0, 0.05, 0.10, 0.84, 0.54, GOLD, faces='fblr', tile='goldrough')
    m.box(0, 0, 0.0, 1.38, 0.88, 0.07, GOLD, tile='gold')
    m.box(0, -0.41, 0.50, 1.36, 0.05, 0.07, GOLD, tile='gold')
    with m.at(0, 0.42, 0.57, pitch=-1.95):
        a = np.linspace(0, PI, 13)
        P = np.stack([-np.cos(a) * 0.40 - 0.40, np.sin(a) * 0.24], 1)
        for s in (1, -1):
            g = np.stack([np.stack([np.full(13, x), P[:, 0], P[:, 1] * (1 if s > 0 else .86)], -1) for x in (-0.65 * s, 0.65 * s)], 1)
            m.grid(g, WOOD, tile='wood')
        for x in (-0.6, 0, 0.6):
            m.tube(np.stack([np.full(13, x), P[:, 0], P[:, 1] + .01], -1), 0.03, GOLD, seg=6, tile='gold')
    rng = np.random.default_rng(9)
    # Gold and stones heaped over the brim.
    n = 11
    u = np.linspace(-1, 1, n)
    X, Y = np.meshgrid(u, u)
    m.grid(np.stack([X * .62, Y * .37, .50 + .20 * (1 - X ** 2) * (1 - Y ** 2) + .02 * rng.random((n, n))], -1), GOLD, tile='goldrough')
    for i in range(46):
        x, y = rng.uniform(-.55, .55), rng.uniform(-.32, .32)
        z = .52 + .20 * (1 - (x / .62) ** 2) * (1 - (y / .37) ** 2)
        if i % 3:
            with m.at(x, y, z, pitch=rng.uniform(-.7, .7), roll=rng.uniform(-.7, .7)):
                m.lathe([(0, 0), (.05, 0), (.05, .012), (0, .012)], 0, 0, 0, GOLD, seg=10, tile='gold')
        else:
            m.ball(x, y, z + .02, rng.uniform(.03, .05), GEM, seg=6, rings=4, tile='gem', smooth=False)
    m.tube([(.30, -.30, .62), (.38, -.42, .55), (.40, -.47, .35), (.32, -.47, .22), (.22, -.46, .34), (.18, -.40, .58)], .014, MARBLE, seg=6, tile='white')


def vina(m):
    """A vīṇā lying on its two gourds: 1.5 m along X."""
    for x, r in ((-0.50, .19), (0.45, .155)):
        m.lathe([(0, 0), (r * .7, .05 * r), (r, .7 * r), (r * .86, 1.35 * r), (r * .3, 1.7 * r), (0, 1.72 * r)], x, 0, 0, WOOD, seg=18, tile='wood')
        m.lathe([(r * .99, .62 * r), (r * 1.04, .70 * r), (r * .99, .78 * r)], x, 0, 0, GOLD, seg=18, tile='gold')
    m.tube([(-.78, 0, .34), (0, 0, .325), (.74, 0, .30)], [.042, .038, .034], WOOD, seg=10, tile='red')
    m.box(-.62, 0, .37, .10, .12, .03, MARBLE, tile='white')
    for i in range(16):
        m.box(-.42 + .068 * i, 0, .355 - i * .0015, .009, .09, .022, GOLD, tile='gold')
    for y in (-.024, -.008, .008, .024):
        m.tube([(-.74, y, .392), (.60, y, .352)], .0022, GOLD, seg=3, tile='gold')
    for i in range(4):
        m.lathe([(.008, 0), (.008, .07), (.02, .08), (.018, .11), (0, .115)], .56 + .045 * i, (.02 if i % 2 else -.02), .32, GOLD, seg=6, tile='gold')
    m.ball(.80, 0, .30, .065, GOLD, seg=10, rings=6, tile='gold')


def drum(m):
    """A mṛdaṅga: 0.62 m along X."""
    with m.at(-.31, 0, .155, roll=PI / 2):
        m.lathe([(0, 0), (.115, 0), (.12, .012), (.155, .24), (.15, .33), (.095, .61), (.09, .62), (0, .62)], 0, 0, 0, WOOD, seg=20, sharp=50, tile='wood')
        m.lathe([(0, -.004), (.05, -.004)], 0, 0, 0, DARK, seg=14, tile='dark')
        for i in range(14):
            a, b = i / 14 * 2 * PI, (i + .5) / 14 * 2 * PI
            P = [(.121 * np.cos(a), .121 * np.sin(a), .015), (.160 * np.cos((a + b) / 2), .160 * np.sin((a + b) / 2), .26), (.099 * np.cos(b), .099 * np.sin(b), .605)]
            m.tube(P, .004, MARBLE, seg=4, tile='white')


def chandelier(m):
    """Hung from its ring at z = 0: a wheel of lamps 2.6 m across, 2.6 m down."""
    m.tube([(0, 0, 0), (0, 0, -1.4)], .022, GOLD, seg=6, tile='gold')
    m.lathe([(0, -2.75), (.10, -2.68), (.20, -2.5), (.34, -2.38), (.20, -2.22), (.09, -2.1), (.07, -1.6), (.12, -1.5), (.05, -1.38), (0, -1.36)], 0, 0, 0, GOLD, seg=16, tile='gold')
    a = np.linspace(0, 2 * PI, 33)
    m.tube(np.stack([1.2 * np.cos(a), 1.2 * np.sin(a), 0 * a - 2.3], 1), .035, GOLD, seg=8, tile='goldrough')
    for i in range(8):
        with m.at(0, 0, 0, yaw=i / 8 * 2 * PI):
            m.tube([(.10, 0, -2.35), (.5, 0, -2.52), (.9, 0, -2.46), (1.2, 0, -2.3)], .022, GOLD, seg=6, tile='gold')
            if i % 2 == 0:
                m.tube([(.05, 0, -1.45), (1.2, 0, -2.28)], .011, GOLD, seg=5, tile='gold')
            m.lathe([(0, 0), (.05, .01), (.12, .05), (.15, .10), (.13, .095), (0, .06)], 1.2, 0, -2.29, GOLD, seg=12, tile='gold')
            m.lathe([(0, .05), (.03, .09), (.038, .15), (.018, .23), (0, .30)], 1.2, 0, -2.27, GEM, seg=8, tile='lit')
    for i in range(24):
        b = i / 24 * 2 * PI
        m.ball(1.2 * np.cos(b), 1.2 * np.sin(b), -2.40, .028, GEM, seg=6, rings=4, tile='gem')


FURNITURE = dict(throne=throne, royalbed=royalbed, couch=couch, rugbed=rugbed, feast=feast, jar=jar, chest=chest, vina=vina, mridanga=drum, chandelier=chandelier)
