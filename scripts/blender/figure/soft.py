"""Parts that move on their own: cloth ends, hems, falling hair, a braid,
earrings, long necklaces. Each gets a few short chains of extra bones, which
the game drives (src/player/soft.js) round the shape the body gives them.

A chain is nodes along the part and one bone from each node to the next. Every
node keeps the body weights the part had there, so its place of rest follows
the pose; the bones then carry whatever the wind and his own speed add."""

import json
import bpy
import numpy as np
from core import unit

# How each kind of thing moves:
#   pull   how firmly it seeks its place (1/s), at the root and at the tip
#   air    how strongly the air holds it back
#   loose  how far a tip may stray, as a share of the chain's length
#   back   how far it may sink toward the body, metres (below 0: held that far off)
#   free   how much further it may stray straight out from the body
KIND = {
    'panel': dict(pull=(13, 6.0), air=1.3, loose=0.80, back=0.006),
    'shawl': dict(pull=(12, 5.6), air=1.4, loose=0.80, back=-0.004),
    'skirt': dict(pull=(16, 9.0), air=1.0, loose=0.26, back=0.010),
    'hem': dict(pull=(15, 11.0), air=1.0, loose=0.22, back=0.008),
    'hair': dict(pull=(15, 6.5), air=1.1, loose=0.62, back=0.008),
    'beard': dict(pull=(20, 11.0), air=0.9, loose=0.42, back=0.004),
    'braid': dict(pull=(11, 5.4), air=0.6, loose=0.75, back=0.006),
    'drop': dict(pull=(11, 11), air=0.35, loose=0.75, back=0.010),
    'string': dict(pull=(0, 0), air=0.35, loose=0, back=0),
    'hang': dict(pull=(0, 0), air=0.35, loose=0, back=0),
    'pad': dict(pull=(0, 0), air=0, loose=0, back=0),
}


class Soft:
    def __init__(self, body, reserve=190):
        self.B = body
        self.first = len(body.bones)
        body.bones += [f'soft{i:02d}' for i in range(reserve)]
        body.W = np.concatenate([body.W, np.zeros((len(body.W), reserve), body.W.dtype)], 1)
        self.n = 0
        self.chains = []

    def chain(self, P, W, kind, out=None, ring=None):
        """A chain through nodes P (k + 1, 3) whose body weights are W."""
        k = len(P) - 1
        b = self.first + self.n + np.arange(k)
        self.n += k
        if b[-1] >= len(self.B.bones):
            raise ValueError('too many soft bones')
        if out is None:
            Q, N, _, _ = self.B.surface.nearest(P, 0.6)
            out = unit(P - Q)
            out = np.where((np.einsum('ij,ij->i', out, N) < 0)[:, None], N, out)
        self.chains.append(dict(b=b, P=np.asarray(P, float), W=np.asarray(W, float), kind=kind, out=unit(out), ring=ring))
        return b

    # -- how vertices take the chains' bones ---------------------------------------

    @staticmethod
    def along(x, k):
        """Shares of the body and of k links at link coordinate x."""
        x = np.clip(np.asarray(x, float), 0, k)
        body = np.clip(1 - 2 * x, 0, 1)
        S = np.stack([np.clip(1 - np.abs(x - (j + 0.5)), 0, 1) for j in range(k)], -1)
        S[..., 0] = np.where(x < 0.5, 1, S[..., 0])
        S[..., -1] = np.where(x > k - 0.5, 1, S[..., -1])
        return body, S / np.maximum(S.sum(-1, keepdims=True), 1e-9) * (1 - body)[..., None]

    @staticmethod
    def across(u, at, wrap=False):
        """Shares of chains standing at `at` for positions u."""
        at = np.asarray(at, float)
        m = len(at)
        if m == 1:
            return np.ones(np.shape(u) + (1,))
        u = np.asarray(u, float)
        S = np.zeros(u.shape + (m,))
        if wrap:
            gap = 1.0 / m
            d = np.abs((u[..., None] - at + 0.5) % 1 - 0.5)
            S = np.clip(1 - d / gap, 0, 1)
        else:
            c = np.clip(u, at[0], at[-1])
            for j in range(m):
                lo = at[j - 1] if j else at[0] - 1
                hi = at[j + 1] if j < m - 1 else at[-1] + 1
                S[..., j] = np.clip(np.minimum((c - lo) / (at[j] - lo), (hi - c) / (hi - at[j])), 0, 1)
        return S / np.maximum(S.sum(-1, keepdims=True), 1e-9)

    def give(self, W, bones, body, links, chains):
        """W (n, bones) with the chains' shares laid over the body's."""
        W = W * body[:, None]
        for c, bs in enumerate(bones):
            for j, b in enumerate(bs):
                W[:, b] += links[:, j] * chains[:, c]
        return W

    def panel(self, V, N, W, shape, closed, spec):
        """Chains down a cloth grid. spec: kind, cols, links, span (from, to)
        as fractions of its length."""
        rr, cc = shape
        P, Wg = V.reshape(rr, cc, 3), W.reshape(rr, cc, -1).copy()
        m, k = spec['cols'], spec['links']
        at = (np.arange(m) + 0.5) / m if (closed or m > 1) else np.array([0.5])
        if not closed and m > 1:
            at = np.linspace(0.16, 0.84, m)
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P.mean(1), axis=0), axis=1))]
        L /= L[-1]
        u = np.linspace(0, 1, cc)
        out = Wg.copy()
        base = Wg.copy()
        for a, b in spec['spans']:
            t = (L - a) / (b - a)
            rows = [int(np.argmin(np.abs(t - j / k))) for j in range(k + 1)]
            cols = [int(round(x * (cc - 1))) for x in at]
            ring = (id(spec) % 100000 + int(a * 100)) if m > 1 else None
            bones = [self.chain(P[rows, c], base[rows, c], spec['kind'], ring=(ring, closed) if ring else None) for c in cols]
            on = t > 0
            body, links = self.along(np.clip(t, 0, 1) * k, k)
            chains = self.across(u, at, closed)
            hold = spec.get('hold', 0.0)          # what the body keeps to the end
            for i in np.nonzero(on)[0]:
                bd = body[i] * (1 - hold) + hold
                ln = links[i] * (1 - hold)
                out[i] = self.give(base[i], bones, np.full(cc, bd), np.tile(ln, (cc, 1)), chains)
        return out.reshape(rr * cc, -1)

    def fall(self, V, W, kind, m, k, top, centre, low=None, spread=None, front=False):
        """Chains down a loose mass (hair, a braid) that hangs from
        height `top`. Returns a function giving any vertices their weights."""
        z0, z1 = top, V[:, 2].min() if low is None else low
        way = -1 if front else 1     # 0 is behind him, or before him for a beard
        ang = lambda P: (np.arctan2(P[:, 0] - centre[0], way * (P[:, 1] - centre[1])))  # noqa: E731
        hang = V[:, 2] < z0
        A = ang(V)
        if m == 1:
            at = np.array([0.0])
        else:
            lo, hi = np.quantile(A[hang], [0.06, 0.94]) if spread is None else spread
            at = np.linspace(lo, hi, m)
        bones = []
        for c in range(m):
            sect = np.ones(len(V), bool) if m == 1 else np.abs(A - at[c]) < (at[1] - at[0]) * 0.6
            P, prev = [], None
            for j in range(k + 1):
                z = z0 + (z1 - z0) * j / k
                near = sect & (np.abs(V[:, 2] - z) < max(0.02, (z0 - z1) / k * 0.35))
                p = np.array([*(V[near][:, :2].mean(0) if near.sum() > 3 else prev[:2]), z]) if (near.sum() > 3 or prev is not None) else np.array([centre[0], centre[1], z])
                P.append(p)
                prev = p
            P = np.array(P)
            i = [int(np.argmin(np.linalg.norm(V - p, axis=1))) for p in P]
            bones.append(self.chain(P, W[i], kind, ring=((len(self.chains) - c, False) if m > 1 else None)))

        def bind(P, W):
            x = np.clip((z0 - P[:, 2]) / (z0 - z1), 0, 1) * k
            body, links = self.along(x, k)
            return self.give(W, bones, body, links, self.across(ang(P), at))
        return bind

    def string(self, P, W, N, r, hang=None, wh=None):
        """A thread of beads round the neck: P (n, 3) from the nape round the
        front and back to it, evenly spaced, which hangs of its own weight
        from the shoulders and lies on the chest `r` off it. hang: the tip of
        a pendant at its lowest point, with weights wh. Returns bones of the
        links and of the pendant."""
        z = P[:, 2]
        pin = (z > z.min() + 0.90 * (z.max() - z.min())) | (P[:, 1] > self.B.heads['Neck'][1] + 0.01)
        # Held from each end as far as the first bead that is free.
        free = np.nonzero(~pin)[0]
        pin[free[0]:free[-1] + 1] = False
        pin[:free[0]] = pin[free[-1] + 1:] = True
        sid = len(self.chains)
        b = self.chain(P, W, 'string', out=N)
        self.chains[-1]['more'] = dict(id=sid, r=round(float(r), 4), pin=[int(x) for x in pin])
        h = None
        if hang is not None:
            m = int(np.argmin(z))
            h = self.chain(np.stack([P[m], hang]), np.stack([W[m], wh]), 'hang', out=np.stack([N[m], N[m]]))[0]
            self.chains[-1]['more'] = dict(on=[sid, m], r=round(float(r), 4))
        return b, h

    def pad(self, P, W, N):
        """Points of the chest, with their outward ways, for strings to lie on."""
        self.chains.append(dict(b=np.zeros(0, int), P=P, W=W, kind='pad', out=N, ring=None))

    # -- into the file ---------------------------------------------------------------

    def rig(self, arm):
        """The chains as bones, and what the game must know of them."""
        names = self.B.bones
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        eb = arm.data.edit_bones
        inv = np.linalg.inv(np.array(arm.matrix_world))
        put = lambda p: inv[:3, :3] @ p + inv[:3, 3]  # noqa: E731
        for c in self.chains:
            for j, b in enumerate(c['b']):
                e = eb.new(names[b])
                e.head, e.tail = put(c['P'][j]), put(c['P'][j + 1])
                e.parent = eb['Hips'] if 'Hips' in eb else next(x for x in eb if x.name.endswith('Hips'))
                e.use_connect = False
        bpy.ops.object.mode_set(mode='OBJECT')
        up = lambda P: [[round(float(x), 5), round(float(z), 5), round(float(-y), 5)] for x, y, z in P]  # noqa: E731
        rings, out = {}, []
        for c in self.chains:
            w = []
            for row in c['W']:
                i = np.argsort(-row)[:4]
                i = i[row[i] > 0.02]
                s = row[i].sum()
                w.append([[names[a], round(float(row[a] / s), 3)] for a in i])
            d = dict(b=[names[b] for b in c['b']], p=up(c['P']), n=up(c['out']), w=w, kind=c['kind'], **KIND[c['kind']], **c.get('more', {}))
            if c['ring']:
                key, closed = c['ring']
                d['ring'], d['closed'] = rings.setdefault(key, len(rings)), bool(closed)
            out.append(d)
        arm['soft'] = json.dumps(out, separators=(',', ':'))
