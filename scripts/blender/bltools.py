"""Blender helpers: rig import, meshes from arrays, skinning, colours, export."""

import bpy
import bmesh
import numpy as np

# Bones that carry no skin: leaf ends, the eyes and the jaw (the mocap never moves them).
NON_DEFORM = ('_End', 'Eye', 'Jaw', 'Top_End')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_rig(path):
    """Import an armature with its actions and read its MakeHuman body; then
    drop the meshes, materials and images that came with it."""
    import mhbody
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = mhbody.MHBody(arm, NON_DEFORM)
    for o in list(bpy.data.objects):
        if o.type != 'ARMATURE':
            bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        bpy.data.images.remove(im)
    for b in arm.data.bones:
        b.use_deform = not any(t in b.name for t in NON_DEFORM)
    return arm, body


def joints(arm):
    mw = arm.matrix_world
    heads = {b.name: tuple(mw @ b.head_local) for b in arm.data.bones}
    tails = {b.name: tuple(mw @ b.tail_local) for b in arm.data.bones}
    return heads, tails


def mesh_object(name, verts, faces, colors=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(verts, dtype=np.float64).tolist(), [], np.asarray(faces).tolist())
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if colors is not None:
        set_colors(ob, colors)
    return ob


def activate(ob):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)


def _tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def _collapse(ob, ratio, only=None):
    """One collapse pass; `only` (a boolean per vertex) limits it to those vertices."""
    activate(ob)
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.ratio = min(1.0, max(ratio, 1e-4))
    mod.use_collapse_triangulate = True
    if only is not None:
        vg = ob.vertex_groups.new(name='_only')
        vg.add(np.nonzero(only)[0].tolist(), 1.0, 'REPLACE')
        vg.add(np.nonzero(~only)[0].tolist(), 0.0, 'REPLACE')
        mod.vertex_group = vg.name
    bpy.ops.object.modifier_apply(modifier=mod.name)
    if only is not None:
        ob.vertex_groups.remove(ob.vertex_groups['_only'])


def decimate(ob, target_tris, fine=None, fine_tris=0):
    """Collapse to about target_tris. With `fine` (a function of vertex
    positions -> bool) that region (the face) is cut separately to fine_tris,
    so the limbs and torso cannot starve it."""
    if _tris(ob) <= target_tris:
        return
    if fine is None:
        _collapse(ob, target_tris / _tris(ob))
        return
    co, _ = vertex_arrays(ob)
    sel = fine(co)
    rest_tris = target_tris - fine_tris
    # A vertex group restricts the collapse to its members; the ratio counts
    # the whole mesh, so aim for the region's share.
    def region_tris(mask):
        tri = np.array([p.vertices[0] for p in ob.data.polygons])
        return int(mask[tri].sum())
    total = _tris(ob)
    now_fine = region_tris(sel)
    _collapse(ob, (rest_tris + now_fine) / total, ~sel)
    co, _ = vertex_arrays(ob)
    sel = fine(co)
    _collapse(ob, target_tris / _tris(ob), sel)


def smooth(ob, factor=0.5, repeat=2):
    activate(ob)
    mod = ob.modifiers.new('sm', 'SMOOTH')
    mod.factor = factor
    mod.iterations = repeat
    bpy.ops.object.modifier_apply(modifier=mod.name)


def shade_smooth(ob):
    for p in ob.data.polygons:
        p.use_smooth = True


def vertex_arrays(ob):
    me = ob.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get('co', co)
    me.calc_normals_split() if hasattr(me, 'calc_normals_split') else None
    nr = np.empty(n * 3)
    me.vertices.foreach_get('normal', nr)
    return co.reshape(-1, 3), nr.reshape(-1, 3)


def set_colors(ob, rgb):
    """Per-vertex colour (N, 3 or 4), linear floats, stored as the active colour attribute."""
    me = ob.data
    rgb = np.asarray(rgb, dtype=np.float32)
    if rgb.shape[1] == 3:
        rgb = np.concatenate([rgb, np.ones((len(rgb), 1), np.float32)], 1)
    attr = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    attr.data.foreach_set('color', rgb.ravel())
    me.color_attributes.active_color = attr
    me.color_attributes.render_color_index = me.color_attributes.find('Col')


def material(name, rough=0.6, metal=0.0, color=(1, 1, 1, 1), vcol=True):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True if hasattr(mat, 'use_nodes') else None
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if vcol:
        node = nt.nodes.new('ShaderNodeVertexColor')
        node.layer_name = 'Col'
        nt.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def assign(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)


def skin_auto(ob, arm):
    """Parent with bone-heat weights."""
    activate(ob)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    return len(ob.vertex_groups)


def skin_rigid(ob, arm, bone):
    ob.parent = arm
    vg = ob.vertex_groups.new(name=bone)
    vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def skin_transfer(ob, src, arm):
    """Copy weights from the nearest surface of `src` (clothing from the body)."""
    activate(ob)
    for g in src.vertex_groups:
        if g.name not in ob.vertex_groups:
            ob.vertex_groups.new(name=g.name)
    mod = ob.modifiers.new('wt', 'DATA_TRANSFER')
    mod.object = src
    mod.use_vert_data = True
    mod.data_types_verts = {'VGROUP_WEIGHTS'}
    mod.vert_mapping = 'POLYINTERP_NEAREST'
    mod.layers_vgroup_select_src = 'ALL'
    mod.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.modifier_apply(modifier=mod.name)
    ob.parent = arm
    arm_mod = ob.modifiers.new('Armature', 'ARMATURE')
    arm_mod.object = arm


def limit_weights(ob, count=4):
    activate(ob)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=count)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def export(path):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=False,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_skins=True,
        export_morph=False,
        export_apply=False,
        export_yup=True,
        export_texcoords=False,
        export_normals=True,
        export_materials='EXPORT',
    )


def skin_from(ob, arm, weights):
    """Bind with weights given per vertex as {bone: weight} dicts."""
    ob.parent = arm
    groups = {}
    for i, w in enumerate(weights):
        for bone, x in w.items():
            vg = groups.get(bone) or groups.setdefault(bone, ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone))
            vg.add([i], float(x), 'REPLACE')
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def set_uvs(ob, loop_uv):
    layer = ob.data.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', np.asarray(loop_uv, dtype=np.float32).ravel())


def vertex_uvs(ob):
    me = ob.data
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    vi = np.empty(len(me.loops), int)
    me.loops.foreach_get('vertex_index', vi)
    out = np.zeros((len(me.vertices), 2))
    out[vi] = uv.reshape(-1, 2)
    return out


def skin_weights(ob, arm, weights):
    """Bind with explicit per-vertex weights: {bone: array}."""
    ob.parent = arm
    n = len(ob.data.vertices)
    for bone, w in weights.items():
        w = np.asarray(w, dtype=np.float64)
        vg = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
        for i in np.nonzero(w > 1e-3)[0]:
            vg.add([int(i)], float(w[i]), 'REPLACE')
    mod = ob.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm


def join_by_material(objs):
    groups = {}
    for ob in objs:
        if ob.name not in bpy.data.objects:
            continue
        groups.setdefault(ob.data.materials[0].name, []).append(ob)
    for name, obs in groups.items():
        if len(obs) > 1:
            for o in bpy.context.selected_objects:
                o.select_set(False)
            for o in obs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = obs[0]
            bpy.ops.object.join()
        obs[0].name = name
        obs[0].data.name = name
