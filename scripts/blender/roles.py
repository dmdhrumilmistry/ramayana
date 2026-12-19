"""The cast: build, colouring and wardrobe of each role, and the assembly of
the sculpted parts into a skinned Blender figure."""

import numpy as np
import anatomy
import mhbody
import costume
import tint

GOLD = '#d9a441'

ROLES = {
    # "His body was like a mountain... his face was red like the rising sun."
    'hanuman': dict(
        build=dict(bulk=0.9, fat=0.1, female=0.0, face='vanara'),
        look=dict(skin='#c27a48', face_tint='#c8583a', warm='#b0442e', lips='#8a3a2c', brow='#2a170c', bare_chest=True,
                  iris='#4a2a10', blush=0.8, liner=0.9),
        hair=('short', '#2a170c'), body_tris=20000,
    ),
    # "She was clad in a single yellow cloth... beautiful, like a diamond covered in dust."
    'sita': dict(
        build=dict(bulk=0.15, fat=0.3, female=1.0, face='human', head_scale=1.04),
        look=dict(skin='#d9a27a', warm='#c8604a', lips='#b8343c', brow='#140c08', iris='#3a1e0c', blush=1.3, liner=1.6,
                  brow_w=0.9, bindi='#b0101a'),
        hair=('long', '#140c08'), body_tris=20000,
    ),
    # "His complexion was like a dark cloud... robes of gold and crimson."
    'ravana': dict(
        build=dict(bulk=0.8, fat=0.15, female=0.0, face='human', head_scale=1.05),
        look=dict(skin='#5e6690', warm='#7a4a6a', lips='#4a2a3a', brow='#0a0608', iris='#5a1a08', blush=0.6, liner=1.1, brow_w=1.3),
        hair=('crown', '#0a0608'), body_tris=18000,
    ),
    # The Rākṣasa guards and Kiṅkaras: "fierce, with terrible forms".
    'guard': dict(
        build=dict(bulk=0.95, fat=0.15, female=0.0, face='rakshasa', head_scale=1.04),
        look=dict(skin='#6f8a5e', warm='#8a4a3a', lips='#3a2a22', brow='#0c0806', iris='#c86a10', blush=0.5, liner=1.0, brow_w=1.5),
        hair=None, body_tris=12000,
    ),
    # The Rākṣasīs who guard Sītā in the grove.
    'rakshasi': dict(
        build=dict(bulk=0.5, fat=0.45, female=1.0, face='rakshasa'),
        look=dict(skin='#94688e', warm='#9a3a5a', lips='#4a1a3a', brow='#120a0e', iris='#d8a020', blush=0.7, liner=1.4),
        hair=('long', '#120a0e'), body_tris=12000,
    ),
    # Aṅgada, Vālī's son and crown prince of the vānaras, who led the search
    # party south: young, golden-skinned, in green and gold.
    'angada': dict(
        build=dict(bulk=0.75, fat=0.1, female=0.0, face='vanara'),
        look=dict(skin='#c08a4e', face_tint='#c8703a', warm='#b0562e', lips='#8a4a2c', brow='#2a1a0c', bare_chest=True,
                  iris='#5a3410', blush=0.7, liner=0.9),
        hair=('short', '#3a220e'), body_tris=14000,
    ),
    # Jāmbavān, king of the bears, oldest of the party, who reminded Hanumān
    # of the powers he had been made to forget: dark, grizzled, white-bearded.
    'jambavan': dict(
        build=dict(bulk=1.0, fat=0.35, female=0.0, face='vanara', head_scale=1.04),
        look=dict(skin='#80604a', face_tint='#7a5a44', warm='#8a5038', lips='#3a2420', brow='#e8e0d0', bare_chest=True,
                  iris='#3a2410', blush=0.3, liner=0.8, brow_w=1.4),
        hair=('short', '#d8d0c2'), body_tris=14000,
    ),
}


def dress(name, D):
    """Each role's wardrobe."""
    J, m = D.J, D.m
    T = m['T']
    knee = J['LeftLeg'][2]
    ankle = J['LeftFoot'][2]
    if name == 'hanuman':
        D.hair('short', '#2a170c')
        D.dhoti('#e8781e', '#d9a441', top=T(0.2)[2], hem=knee + 0.03, flare=0.018)
        D.band('#b8241a', GOLD, T(0.16)[2], T(0.24)[2], thick=0.02, name='Sash', flap=(0.07, 0.07, T(0.17)[2], T(-0.28)[2]))
        D.armlets()
        D.bangles(2)
        D.necklace(drop=0.1)
        D.earrings('hoop')
        D.crown(height=0.1)
    elif name == 'angada':
        D.hair('short', '#3a220e')
        D.dhoti('#2e7a4a', GOLD, top=T(0.2)[2], hem=knee + 0.03, flare=0.018)
        D.band('#e0b04a', '#2e7a4a', T(0.16)[2], T(0.24)[2], thick=0.02, name='Sash', flap=(0.07, 0.07, T(0.17)[2], T(-0.28)[2]))
        D.armlets()
        D.bangles(2)
        D.necklace(drop=0.08)
        D.earrings('hoop')
        D.crown(height=0.08, petals=8, gem='#1a8a4a', scale=0.98)
    elif name == 'jambavan':
        D.hair('short', '#d8d0c2')
        D.hair_fall('#d8d0c2', length=0.22, width=0.09)
        D.beard('#e8e0d0')
        D.dhoti('#8a4a1e', '#d9a441', top=T(0.2)[2], hem=knee + 0.08, flare=0.02)
        D.band('#5a2a14', '#d9a441', T(0.15)[2], T(0.25)[2], thick=0.022, name='Sash')
        sl = J['LeftArm']
        D.drape('#c8782e', '#5a2a14', [T(0.2, -0.17) + np.array([-0.12, 0, 0]), T(0.6, -0.15) + np.array([0.02, 0, 0]),
                                       sl + np.array([-0.05, -0.04, 0.07]), sl + np.array([-0.06, 0.1, 0.05]),
                                       T(0.4, 0.16) + np.array([-0.06, 0, 0])], width=0.13, name='Drape')
        D.necklace(drop=0.11, color='#6a3a1a', pendant=False, name='Beads')
        D.armlets(0.5)
    elif name == 'sita':
        D.hair('long', '#140c08', part_line=True)
        D.braid('#140c08', length=0.5)
        D.blouse('#c8501e', GOLD, top_z=0, bottom_z=T(0.46)[2], sleeve=0.4)
        D.skirt('#e0b03a', '#c8501e', top=T(0.24)[2], hem=ankle + 0.02, hem_r=0.25)
        # The pallu: from the right hip, across the chest, over the left shoulder.
        N = J['Neck']
        sl = J['LeftArm']
        D.drape('#e6b840', '#c8501e', [J['RightUpLeg'] + np.array([-0.04, -0.12, 0.1]), T(0.55, -0.15) + np.array([0.0, 0, 0]),
                                       T(0.82, -0.12) + np.array([0.09, 0, 0]), sl + np.array([-0.06, -0.02, 0.07]),
                                       sl + np.array([-0.07, 0.1, 0.05]), T(0.5, 0.14) + np.array([0.08, 0, 0])], width=0.16)
        D.bangles(3)
        D.necklace(drop=0.06, beads=True, pendant=True, name='Necklace')
        D.earrings('drop')
    elif name == 'ravana':
        D.hair('crown', '#0a0608')
        D.hair_fall('#0a0608', length=0.12, width=0.09)
        D.beard('#0a0608', moustache_only=True)
        D.blouse('#9a1424', GOLD, top_z=0, bottom_z=T(0.0)[2], sleeve=0.55, neck=0.06, name='Tunic', thick=0.008)
        D.skirt('#c8922e', '#9a1424', top=T(0.22)[2], hem=ankle + 0.02, hem_r=0.27)
        D.band('#e0b04a', '#9a1424', T(0.16)[2], T(0.26)[2], thick=0.024, name='Sash', flap=(-0.06, 0.08, T(0.17)[2], T(-0.45)[2]))
        sl = J['LeftArm']
        D.drape('#c8922e', '#9a1424', [T(0.2, -0.17) + np.array([-0.12, 0, 0]), T(0.6, -0.15) + np.array([0.02, 0, 0]),
                                       sl + np.array([-0.05, -0.04, 0.07]), sl + np.array([-0.06, 0.1, 0.05]),
                                       T(0.4, 0.16) + np.array([-0.06, 0, 0])], width=0.14, name='Drape')
        D.armlets()
        D.bangles(2)
        D.necklace(drop=0.12, name='Necklace')
        D.necklace(drop=0.06, beads=False, pendant=False, name='Necklace2')
        D.earrings('hoop')
        D.crown(height=0.14, petals=12, gem='#1a4ac0', scale=1.04)
    elif name == 'guard':
        D.beard('#0c0806', moustache_only=True, goatee=True)
        D.horns()
        D.fangs()
        D.dhoti('#5a1a14', '#2a1a12', top=T(0.2)[2], hem=knee + 0.05, flare=0.012, front_panel=True)
        D.band('#2a1a12', '#8a6a3a', T(0.14)[2], T(0.26)[2], thick=0.02, name='Belt')
        D.blouse('#4a3424', '#8a6a3a', top_z=0, bottom_z=T(0.3)[2], sleeve=0.2, neck=0.075, name='Armour', thick=0.012)
        D.armlets(0.45)
    elif name == 'rakshasi':
        D.hair('long', '#120a0e')
        D.hair_fall('#120a0e', length=0.3)
        D.horns()
        D.fangs(0.008)
        D.blouse('#2a3a6a', GOLD, top_z=0, bottom_z=T(0.55)[2], sleeve=0.3)
        D.skirt('#4a1a3a', GOLD, top=T(0.22)[2], hem=ankle + 0.03, hem_r=0.26)
        D.bangles(2)
        D.necklace(drop=0.07, color='#d62828', name='Beads')
        D.earrings('hoop')


def uv_sphere(center, r, rings=10, segs=16):
    verts = []
    for i in range(1, rings):
        th = np.pi * i / rings
        for j in range(segs):
            ph = 2 * np.pi * j / segs
            verts.append([np.sin(th) * np.cos(ph), np.sin(th) * np.sin(ph), np.cos(th)])
    verts = [[0, 0, 1]] + verts + [[0, 0, -1]]
    faces = []
    for j in range(segs):
        faces.append([0, 1 + j, 1 + (j + 1) % segs])
    for i in range(rings - 2):
        for j in range(segs):
            a = 1 + i * segs + j
            b = 1 + i * segs + (j + 1) % segs
            faces.append([a, a + segs, b])
            faces.append([b, a + segs, b + segs])
    last = len(verts) - 1
    base = 1 + (rings - 2) * segs
    for j in range(segs):
        faces.append([base + j, last, base + (j + 1) % segs])
    v = np.asarray(verts, dtype=np.float64)
    # Pole facing forward (-Y) so the iris is drawn round it smoothly.
    v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    return v * r + center, np.asarray(faces)


def build(role, heads, tails, mh, log=print):
    J = anatomy.Joints(heads, tails)
    # The sculpted figure is kept for its measures (the torso's levels and
    # widths the wardrobe is cut to); the body itself is MakeHuman's mesh.
    body = anatomy.Body(J, role['build'], step=0.003)
    body.build()
    M, s = body.marks['M'], body.marks['s']
    lm = mhbody.landmarks(mh, M, s)
    mhbody.shape_role(mh, role['build'].get('face'), M, s, lm)
    body.marks.update(mhbody.landmarks(mh, M, s))
    tris = mhbody.triangles(mh.V, mh.faces(mhbody.KEEP + ('Eyes',)))
    mhbody.distance_field(body.field, mh.V, tris, log=log)
    log('body field')
    D = costume.Dresser(body, role['look'])
    dress(role['name'], D)
    log(f'{len(D.parts)} costume parts')
    return dict(body=body, D=D, J=J, mh=mh)


def to_blender(parts, arm, role, log=print):
    import bltools as bt
    body, D = parts['body'], parts['D']
    look = role['look']
    F = body.field
    objs = []

    def mesh_part(p):
        v, f, _ = p.field.mesh(p.level)
        # Drop faces buried in the body (garment caps, the hidden half of a ring).
        cen = v[f].mean(1)
        keep = F.sample(cen) > -0.002
        return v, f[keep]

    # The body: MakeHuman's skin, less what the garments cover.
    mh = parts['mh']
    polys = mh.faces(mhbody.KEEP)
    ids = np.unique(np.concatenate([f for f, _ in polys]))
    covered = np.zeros(len(mh.V), bool)
    for p in D.parts:
        if p.covers:
            covered[ids] |= p.field.sample(mh.V[ids]) < -0.004
    polys = [(f, uv) for f, uv in polys if not covered[f].all()]
    used = np.unique(np.concatenate([f for f, _ in polys]))
    remap = -np.ones(len(mh.V), int)
    remap[used] = np.arange(len(used))
    me_faces = [remap[f] for f, _ in polys]
    ob = bt.mesh_object('Body', mh.V[used], me_faces)
    bt.set_uvs(ob, np.concatenate([uv for _, uv in polys]))
    bt.skin_from(ob, arm, [mh.weights[i] for i in used])
    log(f'body mesh {bt._tris(ob)} tris')
    zface = parts['J']['Neck'][2] + 0.03
    bt.decimate(ob, role['body_tris'], fine=lambda P: P[:, 2] > zface, fine_tris=int(role['body_tris'] * 0.45))
    bt.shade_smooth(ob)
    P, N = bt.vertex_arrays(ob)
    uv = bt.vertex_uvs(ob)
    head = P[:, 2] > zface
    brows = np.zeros(len(P))
    lashes = np.zeros(len(P))
    brows[head] = mh.card_weight('Eyebrows', P[head], 0.005)
    lashes[head] = mh.card_weight('Eyelashes', P[head], 0.004)
    # Coverage to strength: the densest part of each card reads as solid.
    brows = np.clip(brows / max(brows.max(), 0.12), 0, 1)
    lashes = np.clip(lashes / max(lashes.max(), 0.12), 0, 1)
    tex = mhbody.sample(mh.skin_img, uv)[:, :3]
    bt.set_colors(ob, tint.skin_mh(P, N, tex, brows, lashes, body.marks, look, F))
    bt.assign(ob, bt.material('Skin', rough=0.55))
    log(f'body skinned, {len(ob.data.polygons)} tris, {len(ob.vertex_groups)} groups')
    body_ob = ob
    objs.append(ob)

    # The eyes.
    re = body.marks['eye_r']
    for d in (-1, 1):
        c = body.marks[f'eye{d}']
        v, f = uv_sphere(c, re, 14, 22)
        ob = bt.mesh_object(f'Eye{d}', v, f)
        bt.shade_smooth(ob)
        P, N = bt.vertex_arrays(ob)
        fwd = np.array([0.06 * d, -1, 0.0])
        fwd /= np.linalg.norm(fwd)
        bt.set_colors(ob, tint.eyeball(P, c, fwd, look.get('iris', '#3a2412')))
        bt.assign(ob, bt.material('Eyes', rough=0.12))
        bt.skin_rigid(ob, arm, 'Head')
        objs.append(ob)

    MATS = dict(Cloth=dict(rough=0.8), Hair=dict(rough=0.45), Gold=dict(rough=0.3, metal=0.9), Gem=dict(rough=0.1),
                Horn=dict(rough=0.5), Teeth=dict(rough=0.3))
    for p in D.parts:
        v, f = mesh_part(p)
        if len(f) == 0:
            log(f'  {p.name}: empty')
            continue
        ob = bt.mesh_object(p.name, v, f)
        bt.decimate(ob, p.tris)
        bt.shade_smooth(ob)
        P, N = bt.vertex_arrays(ob)
        bt.set_colors(ob, p.color(P, N))
        bt.assign(ob, bt.material(p.mat, **MATS.get(p.mat, {})))
        skin_part(bt, ob, p, body_ob, arm, parts['J'])
        log(f'  {p.name}: {len(ob.data.polygons)} tris')
        objs.append(ob)

    for ob in objs:
        if ob.vertex_groups:
            bt.limit_weights(ob, 4)
    # One mesh per material keeps draw calls down.
    bt.join_by_material(objs)


def skin_part(bt, ob, p, body_ob, arm, J):
    mode = p.skin
    if mode == 'transfer':
        bt.skin_transfer(ob, body_ob, arm)
    elif mode[0] == 'bone':
        bt.skin_rigid(ob, arm, mode[1])
    elif mode[0] == 'skirt':
        _, top, hem = mode
        P, _ = bt.vertex_arrays(ob)
        z, x = P[:, 2], P[:, 0]
        hipz = J['Hips'][2]
        kneez = J['LeftLeg'][2]
        wh = tint.smoothstep(hipz - 0.1, max(top, hipz + 0.02), z)
        wl = tint.smoothstep(kneez + 0.06, kneez - 0.14, z)
        wu = np.clip(1 - wh - wl, 0, 1)
        side = tint.smoothstep(-0.05, 0.05, x)
        bt.skin_weights(ob, arm, {
            'Hips': wh,
            'LeftUpLeg': wu * side, 'RightUpLeg': wu * (1 - side),
            'LeftLeg': wl * side, 'RightLeg': wl * (1 - side),
        })
    elif mode[0] == 'hair':
        zneck = mode[1]
        P, _ = bt.vertex_arrays(ob)
        wh = tint.smoothstep(zneck - 0.04, zneck + 0.06, P[:, 2])
        wn = (1 - wh) * tint.smoothstep(zneck - 0.25, zneck - 0.05, P[:, 2])
        bt.skin_weights(ob, arm, {'Head': wh, 'Neck': wn, 'Spine2': 1 - wh - wn})
