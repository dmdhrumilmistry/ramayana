"""A small child made of a grown figure: every bone cut to a child's length and
the flesh round it to a child's girth, skeleton and clips together, and then the
baby fat. He is left as tall as he was; the game shows him at his own size."""

import bpy
import numpy as np
from core import smooth, unit
from skin import blob

# Length along each bone, and girth across it. A child of two is five heads
# tall, with short legs, a long round trunk, and hardly any neck.
LONG = dict(Hips=1.10, Spine=1.12, Spine1=1.06, Spine2=0.92, Neck=0.46, Head=1.86, Shoulder=0.84, Arm=0.72, ForeArm=0.68, Hand=0.88, UpLeg=0.62, Leg=0.60, Foot=0.90, Toe=0.90)
GIRTH = dict(Hips=1.06, Spine=1.10, Spine1=1.02, Spine2=0.88, Neck=1.02, Head=1.86, Shoulder=0.84, Arm=0.98, ForeArm=1.06, Hand=1.04, UpLeg=0.98, Leg=1.04, Foot=1.04, Toe=1.04)
KEYS = sorted(LONG, key=len, reverse=True)


def kind(bone):
    if any(k in bone for k in ('Eye', 'Jaw', 'HeadTop')):
        return 'Head'
    if 'Weapon' in bone or 'Hand' in bone:
        return 'Hand'
    return next((k for k in KEYS if k in bone), 'Hips')


def grow(B, arm):
    """Give the body and its armature a child's proportions."""
    bones = arm.data.bones
    head = {b.name: np.array(b.head_local) for b in bones}
    tail = {b.name: np.array(b.tail_local) for b in bones}
    M = {}
    along = dict(Arm='ForeArm', ForeArm='Hand', UpLeg='Leg', Leg='Foot')
    for b in bones:
        k = kind(b.name)
        g, l = GIRTH[k], LONG[k]
        side = 'Left' if 'Left' in b.name else 'Right'
        if k in along:
            ax = unit(head[side + along[k]] - head[b.name])
        elif k in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'):
            ax = np.array([0, 0, 1.0])
        else:
            ax = None
        M[b.name] = np.eye(3) * g if ax is None else np.eye(3) * g + np.outer(ax, ax) * (l - g)
    new = {}
    for b in bones:                       # parents come first
        new[b.name] = head[b.name].copy() if b.parent is None else new[b.parent.name] + M[b.parent.name] @ (head[b.name] - head[b.parent.name])
    V, W = B.V, B.W / np.maximum(B.W.sum(1, keepdims=True), 1e-6)
    out = np.zeros_like(V)
    S = np.zeros((len(V), 3, 3))
    for i, n in enumerate(B.bones):
        w = W[:, i]
        on = w > 0
        out[on] += w[on, None] * (new[n] + (V[on] - head[n]) @ M[n].T)
        S[on] += w[on, None, None] * M[n]
    lost = W.sum(1) < 0.5
    out[lost] = V[lost]
    B.shapes = {k: np.einsum('nij,nj->ni', S, d) for k, d in B.shapes.items()}
    drop = out[np.unique(B.tris['Skin'])][:, 2].min()
    B.V = out - [0, 0, drop]
    was = head['Hips'][2]
    for n in new:
        new[n] = new[n] - [0, 0, drop]
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for e in arm.data.edit_bones:
        # The same turn, or every clip would be bent by the difference.
        k = LONG[kind(e.name)]
        e.head, e.tail = new[e.name], new[e.name] + (tail[e.name] - head[e.name]) * k
    bpy.ops.object.mode_set(mode='OBJECT')
    k = new['Hips'][2] / was
    for a in bpy.data.actions:            # his hips ride as much lower
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for c in bag.fcurves:
                        if c.data_path.endswith('.location'):
                            for p in c.keyframe_points:
                                p.co[1] *= k; p.handle_left[1] *= k; p.handle_right[1] *= k
    B.heads = {n: v.copy() for n, v in new.items()}
    B.refresh()


def youth(B, arm, k=0.40):
    """The same towards a boy of eleven: k of the way back to the small child."""
    global LONG, GIRTH
    was = LONG, GIRTH
    LONG = {n: 1 + (v - 1) * k for n, v in LONG.items()}
    GIRTH = {n: 1 + (v - 1) * k for n, v in GIRTH.items()}
    GIRTH.update(Arm=0.80, ForeArm=0.84, UpLeg=0.82, Leg=0.84, Spine=0.90, Spine1=0.88, Spine2=0.84, Shoulder=0.84, Neck=0.80, Hips=0.90)
    try:
        grow(B, arm)
    finally:
        LONG, GIRTH = was


def soften(B, passes=26):
    """No muscle and no bone shows through: the surface smoothed below the neck."""
    from scipy import sparse
    F = B.tris['Skin']
    n = len(B.V)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    A = sparse.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)).tocsr()
    A = ((A + A.T) > 0).astype(float)
    deg = np.asarray(A.sum(1)).ravel()
    L = sparse.diags(1 / np.maximum(deg, 1)) @ A
    V = B.V.copy()
    for i in range(passes * 2):
        V = np.where(deg[:, None] > 0, V + (L @ V - V) * (0.62 if i % 2 == 0 else -0.635), V)
    J = B.heads
    fine = B.W[:, [i for i, b in enumerate(B.bones) if 'Hand' in b or 'Foot' in b or 'Toe' in b]].sum(1)
    w = smooth(J['Neck'][2] + 0.04, J['Neck'][2] - 0.04, B.V[:, 2]) * (1 - smooth(0.0, 0.5, fine))
    B.V = B.V + (V - B.V) * w[:, None]


def swell(B, c, r, by, along=None):
    """Fatten what lies near c (metres) by `by`, out from the skin."""
    w = blob(B.V, np.asarray(c), r)
    B.V = B.V + (B.N if along is None else np.asarray(along, float)[None]) * (by * w)[:, None]


def plump(B):
    """Baby fat: a round belly, soft arms and thighs, creases at the wrists."""
    J = B.heads
    soften(B)
    B.refresh()
    H, N = J['Hips'], J['Neck']
    y = H[1]
    L = N[2] - H[2]
    swell(B, (0, y - 0.08, H[2] + 0.30 * L), (0.24, 0.24, 0.22), 0.062)          # belly
    swell(B, (0, y - 0.10, H[2] + 0.80 * L), (0.20, 0.16, 0.12), 0.010)
    swell(B, (0, y + 0.10, H[2] + 0.35 * L), (0.18, 0.14, 0.16), -0.010)
    for s, d in (('Left', 1), ('Right', -1)):
        for a, b, at, r, by in (('Arm', 'ForeArm', 0.45, 0.085, 0.010), ('ForeArm', 'Hand', 0.30, 0.080, 0.013), ('UpLeg', 'Leg', 0.45, 0.15, 0.016), ('Leg', 'Foot', 0.35, 0.10, 0.014)):
            p = J[s + a] + (J[s + b] - J[s + a]) * at
            swell(B, p, (r, r * 1.2, r), by)
        for a, b, at in (('ForeArm', 'Hand', 0.93), ('Leg', 'Foot', 0.90)):       # where the fat folds
            p, ax = J[s + a] + (J[s + b] - J[s + a]) * at, unit(J[s + b] - J[s + a])
            t = (B.V - p) @ ax
            near = np.linalg.norm(B.V - p, axis=1) < 0.09
            B.V = B.V - B.N * (0.004 * np.exp(-(t / 0.010) ** 2) * near)[:, None]
    B.refresh()


def scale(B, c, inner, outer, k):
    """Everything within `inner` of head point c grown by k, fading out by `outer`."""
    p = B.h(*c)
    r = B.rel(B.V) - np.asarray(c)
    w = smooth(1, 0, (np.linalg.norm(r / np.asarray(outer), axis=1) - np.min(np.asarray(inner) / np.asarray(outer))) / (1 - np.min(np.asarray(inner) / np.asarray(outer))))
    f = 1 + (np.asarray(k, float) - 1) * w[:, None]
    B.shapes = {n: d * f for n, d in B.shapes.items()}
    B.V = p + (B.V - p) * f


def move(B, c, r, v):
    w = blob(B.rel(B.V), np.asarray(c, float), r)
    B.V = B.V + w[:, None] * np.asarray(v, float) * B.s


def smooth_face(B, passes=40, k=1.0):
    """No fold or hollow of a grown face is left; lids, lips and ears are kept."""
    from scipy import sparse
    F = B.tris['Skin']
    n = len(B.V)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    A = sparse.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), (n, n)).tocsr()
    A = ((A + A.T) > 0).astype(float)
    deg = np.asarray(A.sum(1)).ravel()
    L = sparse.diags(1 / np.maximum(deg, 1)) @ A
    r = B.rel(B.V)
    keep = np.zeros(n)
    lip = B.rel(B.lips)
    for d in (1, -1):
        keep = np.maximum(keep, 1.6 * blob(r, B.rel(B.eyes[d][0]) + (0, -0.02, 0), (0.021, 0.060, 0.012)))
        keep = np.maximum(keep, 3.0 * blob(r, B.rel(B.ear[d]), (0.020, 0.034, 0.038)))
    keep = np.maximum(keep, 1.8 * blob(r, lip, (0.020, 0.030, 0.0065)))
    edge = np.zeros(n)
    edge[np.unique(B.tris['Mouth'])] = 1
    w = k * (1 - np.clip(np.maximum(keep, edge), 0, 1)) * smooth(-0.16, -0.12, r[:, 2]) * smooth(0.075, 0.035, r[:, 2]) * (deg > 0)
    V = B.V.copy()
    for i in range(passes):
        V = V + (L @ V - V) * (0.5 * w)[:, None]
    B.V = V


def baby_face(B):
    """Great eyes low in a round head, a button of a nose, full cheeks, and
    almost no jaw."""
    s, O = B.s, B.O.copy()
    smooth_face(B, 14)
    B.refresh()
    for d in (1, -1):
        c = B.rel(B.eyes[d][0])
        scale(B, c, (0.017, 0.030, 0.013), (0.034, 0.060, 0.034), 1.24)
        # The lids stand wider open than a man's.
        for z, dz in ((0.0085, 0.0026), (-0.0085, -0.0016)):
            move(B, c + (0, -0.020, z), (0.015, 0.024, 0.0060), (0, -0.0004, dz))
    q = (B.V - O) / s
    # Skull: high and round in front, full behind; the face below drawn up.
    up = smooth(0.018, 0.10, q[:, 2])
    B.V[:, 2] += s * 0.012 * up
    B.V[:, 1] -= s * 0.010 * smooth(0.02, 0.055, q[:, 2]) * smooth(0.06, -0.02, q[:, 1])
    B.V[:, 0] += s * np.sign(q[:, 0]) * 0.007 * smooth(0.0, 0.06, q[:, 2]) * smooth(0.02, 0.06, np.abs(q[:, 0]))
    B.refresh()
    r = B.rel(B.V)
    B.V[:, 2] += s * 0.024 * smooth(-0.030, -0.105, r[:, 2]) * smooth(-0.20, -0.135, r[:, 2]) * smooth(0.085, 0.030, r[:, 1])
    # What is inside the mouth stays inside a smaller jaw.
    inner = np.setdiff1d(np.unique(np.concatenate([B.tris[m].ravel() for m in ('Mouth', 'Teeth', 'Tongue') if m in B.tris])), np.unique(B.tris['Skin']))
    B.refresh()
    lip = B.lips.copy()
    B.V[inner] = lip + (B.V[inner] - lip) * np.array([0.72, 0.72, 0.55])
    L, chin = B.rel(B.lips), B.rel(B.chin)
    move(B, (0, chin[1], chin[2] + 0.004), (0.030, 0.034, 0.018), (0, 0.006, 0.004))
    scale(B, (0, -0.038, -0.034), (0.012, 0.016, 0.014), (0.028, 0.036, 0.032), (0.74, 0.62, 0.70))
    move(B, (0, -0.045, -0.034), (0.010, 0.024, 0.010), (0, -0.0035, 0.0030))        # the button
    scale(B, tuple(L), (0.024, 0.030, 0.008), (0.050, 0.060, 0.024), (0.62, 1, 1.0))
    B.refresh()
    for d in (1, -1):
        move(B, (d * 0.040, -0.014, L[2] + 0.014), (0.024, 0.036, 0.024), (d * 0.0110, -0.0130, -0.0010))   # cheeks
        move(B, (d * 0.038, 0.008, L[2] - 0.010), (0.024, 0.040, 0.020), (d * 0.0095, -0.0030, 0.0010))     # and jowls
        move(B, (d * 0.028, -0.030, 0.024), (0.022, 0.030, 0.012), (0, 0.0030, 0.0030))                     # no brow ridge
    B.refresh()
    smooth_face(B, 10, 0.8)
    B.refresh()


def little_vanara(B):
    """A monkey's child: a soft round muzzle and big round ears."""
    L = B.rel(B.lips)
    move(B, L + (0, 0.0, 0.004), (0.034, 0.045, 0.024), (0, -0.0095, 0))
    for d in (1, -1):
        move(B, L + (d * 0.0140, 0, 0.0100), (0.0170, 0.040, 0.0140), (d * 0.0012, -0.0035, 0.0004))
        e = B.rel(B.ear[d])
        c = e - np.array([d * 0.010, 0.004, 0])
        r = B.rel(B.V)
        w = smooth(0.0, 0.012, (r[:, 0] - c[0]) * d) * blob(r, e, (0.03, 0.035, 0.05))
        B.V = B.V + (B.V - B.h(*c)) * 0.35 * w[:, None]
    B.refresh()


def boy_face(B):
    """A boy's face: the grown bones not yet come through, the eyes still large."""
    soften(B, 12)
    smooth_face(B, 16, 0.65)
