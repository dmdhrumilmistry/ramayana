"""Wear the mountains down.

Takes the plain shapes of Mahendra, of Lanka's island and of the snow mountains (cones and swells,
from src/world/terrain.js), lets rain cut them for a few million years, and
writes the heights, how much sky each place sees, and where water gathers.

Rivers cut in proportion to the water they carry and how steeply they fall
(the stream-power law), slopes creep and slump, and the land rises to meet
the wear, so ridges, spurs, gullies and fans all come out where they would.
"""
import json
import sys

import numpy as np
from scipy import ndimage
from scipy.sparse import csr_matrix
from scipy.sparse.linalg import spsolve_triangular

DI = np.array([-1, -1, -1, 0, 0, 1, 1, 1])
DJ = np.array([-1, 0, 1, -1, 1, -1, 0, 1])
DL = np.hypot(DI, DJ)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def value_noise(shape, cells, rng):
    (n, w), m = shape, int(np.ceil(cells * shape[1] / shape[0]))
    g = rng.random((cells + 3, m + 3))
    t, u = np.linspace(0, cells, n) + 1, np.linspace(0, cells * (w - 1) / (n - 1), w) + 1
    return ndimage.map_coordinates(g, np.meshgrid(t, u, indexing='ij'), order=3)


def fractal(shape, cells, seed, octaves=6, gain=0.5):
    rng = np.random.default_rng(seed)
    out, a = np.zeros(shape), 1.0
    for _ in range(octaves):
        out += a * (value_noise(shape, min(cells, shape[0]), rng) - 0.5)
        cells, a = cells * 2, a * gain
    return out


def receivers(h, step):
    """Each cell's steepest downhill neighbour (itself in a pit)."""
    n, w = h.shape
    P = np.pad(h, 1, constant_values=np.inf)
    S = np.stack([(h - P[1 + di:n + 1 + di, 1 + dj:w + 1 + dj]) / (step * d) for di, dj, d in zip(DI, DJ, DL)])
    k = S.argmax(0)
    s = np.take_along_axis(S, k[None], 0)[0]
    i, j = np.mgrid[0:n, 0:w]
    rec = np.where(s > 0, (i + DI[k]) * w + j + DJ[k], i * w + j).ravel()
    return rec, np.where(s > 0, step * DL[k], step).ravel()


def flow(h, step):
    rec, dist = receivers(h, step)
    n = h.size
    order = np.argsort(h.ravel(), kind='stable')
    rank = np.empty(n, int)
    rank[order] = np.arange(n)
    r = rank[rec[order]]                          # receivers, in height order
    own = np.arange(n)
    has = r != own
    # A = 1 + the water of every cell above: solved from the top down.
    U = csr_matrix((np.r_[np.ones(n), -np.ones(has.sum())], (np.r_[own, r[has]], np.r_[own, own[has]])), shape=(n, n))
    A = spsolve_triangular(U, np.ones(n), lower=False, unit_diagonal=True)
    return order, r, has, A * step * step, dist[order]


def slump(h, step, talus, times):
    """Ground steeper than it can stand slides to its neighbours."""
    for _ in range(times):
        P = np.pad(h, 1, mode='edge')
        n, w = h.shape
        d = np.zeros_like(P)
        for di, dj, dl in zip(DI, DJ, DL):
            f = np.clip(h - P[1 + di:n + 1 + di, 1 + dj:w + 1 + dj] - talus * step * dl, 0, None) * 0.11
            d[1:-1, 1:-1] -= f
            d[1 + di:n + 1 + di, 1 + dj:w + 1 + dj] += f
        h = h + d[1:-1, 1:-1]
    return h


def wear(E, step, base, steps, K, creep, talus, seed, relief):
    """E: the shape to end up near. base: cells that do not move."""
    n, w = E.shape
    rough = fractal(E.shape, 9, seed, 6, 0.55)
    top = np.clip(E - 2, 0, None)
    h = E + rough * relief * np.clip(top / 60, 0, 1)
    m = 0.45
    # Harder and softer bands of rock, tilted, so some slopes break in steps.
    i, j = np.mgrid[0:n, 0:w]
    for t in range(steps):
        band = np.sin((h * 0.10 + (i * 0.8 + j * 0.35) * step * 0.012) + rough * 5)
        k = K * (1 + 0.55 * band)
        order, r, has, A, dist = flow(h, step)
        F = (k.ravel()[order] * A ** m / dist) * has
        F[base.ravel()[order]] = 0
        own = np.arange(h.size)
        L = csr_matrix((np.r_[1 + F, -F[has]], (np.r_[own, own[has]], np.r_[own, r[has]])), shape=(h.size, h.size))
        x = spsolve_triangular(L, h.ravel()[order], lower=True)
        g = np.empty(h.size)
        g[order] = x
        g = g.reshape(n, w)
        g = slump(g, step, talus * (1.12 + 0.30 * band), 3)
        g = g + creep * ndimage.laplace(g)
        # The land rises back to where it should stand, broadly.
        lack = ndimage.gaussian_filter(E - g, 90 / step)
        h = np.where(base, h, g + lack * 0.65)
    return h


def sky(h, step, dirs=16, reach=26):
    """The share of the sky each place sees."""
    n, w = h.shape
    tot = np.zeros_like(h)
    i, j = np.mgrid[0:n, 0:w].astype(float)
    for a in np.arange(dirs) / dirs * 2 * np.pi:
        up = np.zeros_like(h)
        d = 1.0
        while d < reach:
            q = ndimage.map_coordinates(h, [i + np.sin(a) * d, j + np.cos(a) * d], order=1, mode='nearest')
            up = np.maximum(up, (q - h) / (d * step))
            d *= 1.45
        tot += 1 - up / np.hypot(1, up)
    return tot / dirs


def lerp(a, b, t):
    return a + (b - a) * t


def main(src, out, meta):
    M = json.load(open(src + '.json'))
    raw = np.fromfile(src, np.float32)
    blob, info = [], {}
    at = 0
    size = 0
    for name, r in M.items():
        n, c, step = r['n'], r['w'], r['step']           # rows, columns
        E = raw[at:at + n * c].reshape(n, c).astype(float)       # rows are z
        mask = raw[at + n * c:at + 2 * n * c].reshape(n, c).astype(float)  # 1 where it may be worn
        at += 2 * n * c
        h = wear(E, step, (mask <= 0) | (E < 1.0), r['steps'], r['K'], r['creep'], r['talus'], r['seed'], r['relief'])
        h = E + (h - E) * mask
        if 'summit' in r:                         # toward the sea nothing stands above the terrace; the crest is behind
            x, z, top = r['summit']
            j, i = np.mgrid[0:n, 0:c]
            d = np.hypot(r['x0'] + i * step - x, r['z0'] + j * step - z)
            cap = top - 0.24 * np.clip(d - 26, 0, None)
            low = np.where(h > cap, cap + (h - cap) * (0.16 * smooth(26, 60, d) + 0.84 * smooth(110, 420, d)), h)
            sea = smooth(-0.35, 0.25, (r['z0'] + j * step - z) / np.maximum(d, 1))
            h = lerp(h, low, sea)
        ao = sky(h, step)
        A = flow(ndimage.gaussian_filter(h, 0.6), step)
        w = np.empty(h.size)
        w[A[0]] = A[3]
        wet = ndimage.gaussian_filter(np.clip(np.log(w.reshape(n, c) / (step * step)) / 6.5, 0, 1), 0.7)
        g = np.hypot(*np.gradient(h, step))
        print(f'{name}: {h.min():.0f}..{h.max():.0f} m, slopes 50% {np.degrees(np.arctan(np.median(g[E > 20]))):.0f} deg, 95% {np.degrees(np.arctan(np.quantile(g[E > 20], .95))):.0f} deg', flush=True)
        lo, hi = float(h.min()), float(h.max())
        q = np.round((h - lo) / (hi - lo) * 65535).astype('<u2')
        parts = [q.tobytes(), np.round(ao * 255).astype(np.uint8).tobytes(), np.round(wet * 255).astype(np.uint8).tobytes()]
        pad = b'\0' * ((-sum(map(len, parts))) % 4)
        info[name] = dict(x0=r['x0'], z0=r['z0'], step=step, n=n, w=c, lo=round(lo, 4), hi=round(hi, 4), at=size)
        blob += parts + [pad]
        size = sum(map(len, blob))
        np.save(f'{src}.{name}.npy', np.stack([h, ao, wet]))
    open(out, 'wb').write(b''.join(blob))
    json.dump(info, open(meta, 'w'))
    print(f'{size // 1024} KB')


if __name__ == '__main__':
    main(*sys.argv[1:4])
