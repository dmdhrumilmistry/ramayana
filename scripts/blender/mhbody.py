"""The body: MakeHuman's base mesh (CC0), as ara3d exports it shaped to each
role's build, with its own skinning weights.

The mesh is an artist's model of the human figure, so its face, hands and
proportions are right where a sculpt from primitives is not. From it we take
the skin surface (eyes, teeth and the cards for brows and lashes are left
out), a distance field to fit the costume to, the landmarks the painting and
jewellery hang on, and its texture, read into vertex colours.
"""

import bpy
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

KEEP = ('Skin', 'Mouth')


def _srgb_to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _pixels(mat):
    """The first texture of a material, as a linear (h, w, 4) array."""
    if mat is None or not mat.node_tree:
        return None
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and n.image.size[0] > 0:
            im = n.image
            w, h = im.size
            px = np.empty(w * h * 4, np.float32)
            im.pixels.foreach_get(px)
            px = px.reshape(h, w, 4)
            if im.colorspace_settings.name.lower().startswith('srgb'):
                px[..., :3] = _srgb_to_linear(px[..., :3])
            return px
    return None


def _shrink(px, f):
    h, w = px.shape[:2]
    return px[:h // f * f, :w // f * f].reshape(h // f, f, w // f, f, -1).mean((1, 3))


def sample(img, uv):
    """Bilinear sample of img (h, w, c) at uv (N, 2), v up."""
    h, w = img.shape[:2]
    x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
            + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


class MHBody:
    """The MakeHuman mesh of an imported rig, in world space."""

    def __init__(self, arm, non_deform):
        ob = next(o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups and o.parent == arm)
        me = ob.data
        mw = np.array(ob.matrix_world)
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        # The expression ara3d dialled in (a blink, a frown) lives in shape keys.
        if me.shape_keys:
            basis = me.shape_keys.key_blocks[0]
            for kb in me.shape_keys.key_blocks[1:]:
                if abs(kb.value) > 1e-4:
                    k = np.empty(n * 3)
                    kb.data.foreach_get('co', k)
                    b = np.empty(n * 3)
                    kb.relative_key.data.foreach_get('co', b)
                    co += kb.value * (k - b).reshape(-1, 3)
            del basis
        self.V = co @ mw[:3, :3].T + mw[:3, 3]

        mats = [m.name if m else '' for m in me.materials]
        self.mat_index = {name: i for i, name in enumerate(mats)}
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers[0].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        self.polys = {}  # material -> list of (vertex ids, loop uvs)
        for p in me.polygons:
            name = mats[p.material_index]
            ls = list(p.loop_indices)
            self.polys.setdefault(name, []).append((np.array(p.vertices), uv[ls]))

        # Weights; a bone that does not deform hands its share to its parent.
        bones = arm.data.bones
        def target(name):
            b = bones.get(name)
            while b is not None and any(t in b.name for t in non_deform):
                b = b.parent
            return b.name if b else None
        names = [target(g.name) for g in ob.vertex_groups]
        self.weights = [dict() for _ in range(n)]
        for v in me.vertices:
            for g in v.groups:
                t = names[g.group]
                if t and g.weight > 1e-4:
                    self.weights[v.index][t] = self.weights[v.index].get(t, 0.0) + g.weight

        # glTF splits vertices at UV seams and between materials: weld them, so
        # the skin is one closed surface (smooth across seams, safe to decimate).
        key = np.round(self.V / 1e-5).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        canon = first[inv.ravel()]
        self.polys = {k: [(canon[f], uv) for f, uv in v] for k, v in self.polys.items()}

        self.skin_img = _shrink(_pixels(me.materials[self.mat_index['Skin']]), 4)
        self.cards = {}
        for name in ('Eyebrows', 'Eyelashes'):
            if name in self.mat_index:
                self.cards[name] = (_pixels(me.materials[self.mat_index[name]]), self.polys[name])

    # -- surfaces --------------------------------------------------------------
    def faces(self, names=KEEP):
        out = []
        for nm in names:
            out += self.polys.get(nm, [])
        return out

    def eye_spheres(self):
        """Centre and radius of each eyeball, fitted to the eye mesh (+x first)."""
        ids = np.unique(np.concatenate([f for f, _ in self.polys['Eyes']]))
        P = self.V[ids]
        out = {}
        for d in (1, -1):
            Q = P[P[:, 0] * d > 0]
            # Least-squares sphere: |p|^2 = 2 c.p + (r^2 - |c|^2)
            A = np.c_[2 * Q, np.ones(len(Q))]
            sol, *_ = np.linalg.lstsq(A, (Q ** 2).sum(1), rcond=None)
            c = sol[:3]
            r = np.sqrt(sol[3] + c @ c)
            out[d] = (c, r)
        return out

    def mouth_line(self):
        """Vertices where the lips meet: shared by the skin and the inside of the mouth."""
        skin = set(np.concatenate([f for f, _ in self.polys['Skin']]).tolist())
        mouth = set(np.concatenate([f for f, _ in self.polys.get('Mouth', [])]).tolist())
        ids = np.array(sorted(skin & mouth))
        return self.V[ids]

    def displace(self, fn):
        self.V = self.V + fn(self.V)

    # -- painting ----------------------------------------------------------------
    def card_weight(self, name, P, reach):
        """How much of a hair card (brows, lashes) lies over each point: the
        card's texture alpha averaged over a disc of radius `reach` round it.
        The hairs are finer than the skin's vertices, so their coverage is
        what can be painted."""
        if name not in self.cards or len(P) == 0:
            return np.zeros(len(P))
        img, polys = self.cards[name]
        tris, tuv = [], []
        for f, uv in polys:
            for k in range(1, len(f) - 1):
                tris.append([f[0], f[k], f[k + 1]])
                tuv.append([uv[0], uv[k], uv[k + 1]])
        tris, tuv = np.array(tris), np.array(tuv)
        a, b, c = self.V[tris[:, 0]], self.V[tris[:, 1]], self.V[tris[:, 2]]
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * 0.5
        h = 0.0004
        count = np.maximum(1, np.ceil(area / h ** 2)).astype(int)
        idx = np.repeat(np.arange(len(tris)), count)
        rng = np.random.default_rng(2)
        u, v = rng.random(len(idx)), rng.random(len(idx))
        flip = u + v > 1
        u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
        Q = a[idx] + (b - a)[idx] * u[:, None] + (c - a)[idx] * v[:, None]
        quv = tuv[idx, 0] + (tuv[idx, 1] - tuv[idx, 0]) * u[:, None] + (tuv[idx, 2] - tuv[idx, 0]) * v[:, None]
        alpha = sample(img, quv)[:, 3]
        keep = alpha > 0.02
        Q, alpha = Q[keep], alpha[keep]
        tree = cKDTree(Q)
        full = np.pi * reach ** 2 / h ** 2  # card samples in a fully covered disc
        out = np.zeros(len(P))
        for i, nb in enumerate(tree.query_ball_point(P, reach)):
            if nb:
                out[i] = alpha[nb].sum() / full
        return np.clip(out, 0, 1)


def triangles(V, polys):
    tris = []
    for f, _ in polys:
        for k in range(1, len(f) - 1):
            tris.append([f[0], f[k], f[k + 1]])
    return np.array(tris)


def surface_points(V, tris, spacing):
    """Points spread over triangles about `spacing` apart, with face normals."""
    a, b, c = V[tris[:, 0]], V[tris[:, 1]], V[tris[:, 2]]
    cr = np.cross(b - a, c - a)
    area = np.linalg.norm(cr, axis=1) * 0.5
    nrm = cr / np.maximum(area[:, None] * 2, 1e-12)
    count = np.maximum(1, np.ceil(area / spacing ** 2)).astype(int)
    idx = np.repeat(np.arange(len(tris)), count)
    rng = np.random.default_rng(1)
    u, v = rng.random(len(idx)), rng.random(len(idx))
    flip = u + v > 1
    u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
    P = a[idx] + (b - a)[idx] * u[:, None] + (c - a)[idx] * v[:, None]
    return P, nrm[idx]


def distance_field(field, V, tris, band=0.05, log=print):
    """Fill `field` with the signed distance to a closed-ish triangle mesh.

    Inside and outside come from a flood fill from the grid's edge on a
    coarse grid (small openings such as the mouth are sealed by the
    surface's thickness there); distances near the surface are exact to
    a dense sampling of it, farther ones come from a distance transform."""
    P, N = surface_points(V, tris, 0.0015)
    step = field.step
    c = step * 2
    nc = np.ceil(field.n / 2).astype(int) + 1
    gi = np.floor((P - field.lo) / c).astype(int)
    ok = np.all((gi >= 0) & (gi < nc), 1)
    wall = np.zeros(nc, bool)
    wall[tuple(gi[ok].T)] = True
    wall = ndimage.binary_dilation(wall, iterations=1)
    lab, _ = ndimage.label(~wall)
    border = np.unique(np.concatenate([lab[0].ravel(), lab[-1].ravel(), lab[:, 0].ravel(), lab[:, -1].ravel(),
                                       lab[:, :, 0].ravel(), lab[:, :, -1].ravel()]))
    outside = np.isin(lab, border[border > 0])
    edt = ndimage.distance_transform_edt(~wall) * c
    coarse = np.where(outside, edt, -edt).astype(np.float32)
    up = lambda a: a.repeat(2, 0).repeat(2, 1).repeat(2, 2)[:field.n[0], :field.n[1], :field.n[2]]  # noqa: E731
    d = up(coarse)
    inside_f = up(~outside)
    near = up(edt <= band + c)
    idx = np.nonzero(near)
    Q = np.stack([field.axes[k][idx[k]] for k in range(3)], 1).astype(np.float64)
    log(f'distance field: {len(P)} surface samples, {len(Q)} cells near the surface')
    tree = cKDTree(P)
    dist, j = tree.query(Q, distance_upper_bound=band + 2 * c, workers=-1)
    far = ~np.isfinite(dist)
    j[far] = 0
    dist = np.where(far, band + 2 * c, dist)
    # Close to the surface, the side is read from the face normal; beyond a
    # few cells the flood fill decides.
    nrm = N[j]
    side = np.einsum('ij,ij->i', Q - P[j], nrm)
    inside = np.where(dist < 3 * c, side < 0, inside_f[idx])
    d[idx] = np.where(inside, -dist, dist).astype(np.float32)
    field.d = np.clip(d, -1.0, 1.0).astype(np.float32)
    return field


# -- landmarks and per-role shaping ---------------------------------------------

def landmarks(mh, M, s):
    """Points the painting and the jewellery hang on, measured on the mesh."""
    m = {}
    eyes = mh.eye_spheres()
    for d, (c, r) in eyes.items():
        m[f'eye{d}'] = c
    m['eye_r'] = float(np.mean([r for _, r in eyes.values()]))
    L = mh.mouth_line()
    mid = L[np.abs(L[:, 0] - M[0]) < 0.012 * s]
    zc = float(mid[:, 2].mean())
    m['lips'] = np.array([M[0], float(mid[:, 1].min()), zc])
    m['mouthw'] = float(np.abs(L[:, 0] - M[0]).max())
    m['lipz'] = (zc + 0.0105 * s, zc - 0.012 * s)
    ids = np.unique(np.concatenate([f for f, _ in mh.polys['Skin']]))
    P = mh.V[ids]
    # The point of the chin: the lowest point of the face's midline in front.
    mid = P[(np.abs(P[:, 0] - M[0]) < 0.01 * s) & (P[:, 1] < m['lips'][1] + 0.025 * s) & (P[:, 2] < zc)]
    m['chin'] = mid[np.argmin(mid[:, 2])]
    band = P[(P[:, 2] > M[2] - 0.06 * s) & (P[:, 2] < M[2] + 0.02 * s) & (P[:, 1] > M[1] + 0.04 * s)]
    for d in (1, -1):
        x = band[:, 0] * d
        m[f'ear{d}'] = band[x >= np.quantile(x, 0.97)].mean(0)
    return m


def shape_role(mh, face, M, s, lm):
    """What the base mesh does not have: Hanumān's muzzle, the Rākṣasas' pointed ears."""
    if face == 'vanara':
        L = lm['lips']

        def muzzle(P):
            r = ((P[:, 0] - L[0]) / (0.04 * s)) ** 2 + ((P[:, 2] - (L[2] - 0.004 * s)) / (0.036 * s)) ** 2
            front = np.clip((L[1] + 0.06 * s - P[:, 1]) / (0.04 * s), 0, 1)
            out = np.zeros_like(P)
            out[:, 1] = -0.012 * s * np.exp(-r) * front
            return out
        mh.displace(muzzle)
    if face == 'rakshasa':
        def ears(P):
            out = np.zeros_like(P)
            for d in (1, -1):
                e = lm[f'ear{d}']
                near = np.clip((P[:, 0] * d - (e[0] * d - 0.012 * s)) / (0.01 * s), 0, 1)
                up = np.clip((P[:, 2] - e[2]) / (0.03 * s), 0, 1) ** 2 * np.clip((e[2] + 0.055 * s - P[:, 2]) / (0.012 * s), 0, 1)
                back = np.exp(-((P[:, 1] - e[1]) / (0.03 * s)) ** 2)
                w = near * up * back
                out += w[:, None] * np.array([d * 0.006, 0.012, 0.016]) * s
            return out
        mh.displace(ears)
