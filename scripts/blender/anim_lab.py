"""Animation lab helpers for a live Blender session (authoring you can watch).

Nothing here is used by the build. It lets a pose or a clip be tried on a rig that
is already open in Blender, with the same solver the bake uses, and shows the stick
the game draws instead of whatever stick the body mesh carries.

    import anim_lab as lab
    lab.profile(arm, grip_path)          # solve for this rig's bones and palms
    lab.game_stick(arm, body)            # lab stand-in for the drawn stick; hides the mesh's own
    lab.pose(arm, dict(stick='carry'))   # preview one key pose, no keyframes written
    lab.unprofile()

Feet and renderer axes throughout (see rig.py); the stick is 5.0 ft, the drawn length.
"""
import json

import bpy
from mathutils import Vector

import rig
import posekit
from rig import BONE_NAMES, PARENT

# What stickMesh.ts draws (feet).
DRAWN = dict(len=5.0, shaftW=0.09, shaftD=0.068, bladeLen=0.98, bladeH=0.24, bladeT=0.055)


def profile(arm, grip_path=None, stick_len=DRAWN['len']):
    """Point the solver at this armature's proportions (and its palms, if measured)."""
    jr = {t: rig.b2r(arm.data.bones[t].head_local) for t in BONE_NAMES}
    off = {t: tuple(jr[t] - (jr[PARENT[t]] if PARENT[t] else Vector())) for t in BONE_NAMES}
    ln = lambda b: Vector(off[b]).length
    dims = dict(upperArm=ln('forearm_L'), forearm=ln('hand_L'), thigh=ln('shin_L'), shin=ln('foot_L'),
                skate=jr['foot_L'].y, stickLen=stick_len)
    rig.set_profile(off, dims)
    if grip_path:
        g = json.load(open(grip_path))
        posekit.GRIP.update({L: dict(palm=Vector(v['palm']), axis=Vector(v['axis'])) for L, v in g.items()})
    return dims


def unprofile():
    rig.reset_profile()
    posekit.GRIP.update({'L': None, 'R': None})


def _box(lo, hi):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return v, f


def game_stick(arm, body=None, name='LabStick'):
    """A stand-in for the stick the game draws: a 5.0 ft shaft on the `stick` bone and
    a blade on `stick_blade`, whose frame the solver sets to the drawn blade. The body
    mesh's own stick (if it has one) is hidden with masks, not deleted."""
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    d = DRAWN
    parts = []
    # rest space, Blender axes: the shaft runs up +Z from the heel, the blade out +X
    h = arm.data.bones['stick'].head_local
    parts.append(('stick', _box((h.x - d['shaftW'] / 2, h.y - d['shaftD'] / 2, h.z),
                                (h.x + d['shaftW'] / 2, h.y + d['shaftD'] / 2, h.z + d['len'])), 0))
    h = arm.data.bones['stick_blade'].head_local
    parts.append(('stick_blade', _box((h.x, h.y - d['bladeT'] / 2, h.z),
                                      (h.x + d['bladeLen'], h.y + d['bladeT'] / 2, h.z + d['bladeH'])), 1))
    verts, faces, groups, mats = [], [], {}, []
    for bone, (v, f), mi in parts:
        base = len(verts)
        verts += v
        faces += [tuple(i + base for i in q) for q in f]
        groups[bone] = list(range(base, base + len(v)))
        mats += [mi] * len(f)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for nm, col in (('LabShaft', (0.85, 0.85, 0.8, 1)), ('LabBlade', (0.03, 0.03, 0.03, 1))):
        m = bpy.data.materials.get(nm) or bpy.data.materials.new(nm)
        m.diffuse_color = col
        me.materials.append(m)
    for p, mi in zip(me.polygons, mats):
        p.material_index = mi
    ob = bpy.data.objects.new(name, me)
    arm.users_collection[0].objects.link(ob)
    ob.parent = arm
    for bone, idx in groups.items():
        ob.vertex_groups.new(name=bone).add(idx, 1.0, 'REPLACE')
    ob.modifiers.new('Armature', 'ARMATURE').object = arm
    if body is not None:
        for g in ('stick', 'stick_blade'):
            if g in body.vertex_groups and ('LabHide_' + g) not in body.modifiers:
                m = body.modifiers.new('LabHide_' + g, 'MASK')
                m.vertex_group = g
                m.invert_vertex_group = True
    return ob


def show_mesh_stick(body, show=True):
    """Bring the body mesh's own stick back (or hide it again)."""
    for m in body.modifiers:
        if m.name.startswith('LabHide_'):
            m.show_viewport = not show


def pose(arm, P, goalie=False):
    """Preview one key pose on the rig. Writes no keyframes; the current action is
    set aside (it keeps its fake user), so nothing authored is lost."""
    if arm.animation_data:
        arm.animation_data.action = None
    fk = posekit.build(P, goalie)
    posekit.key_pose(arm, fk, 0, None, key=False)
    bpy.context.view_layer.update()
    rep = dict(fk.report) if getattr(fk, 'report', None) else {}
    return {k: (dict(v) if isinstance(v, dict) else v) for k, v in rep.items()}


def set_grip(palm, axis, low_flip=False):
    """Grip line for both hands from the LEFT hand's (renderer axes, hand frame): the
    right is its mirror. `axis` runs toward the little finger, and both hands have the
    knob on that side: the top hand (R, as authored) over the shaft, the low hand (L)
    under it. `low_flip` turns the low hand over the top instead (not a hockey hold;
    kept only to compare)."""
    p, a = Vector(palm), Vector(axis).normalized()
    mx = lambda v: Vector((-v.x, v.y, v.z))
    posekit.GRIP.update({'L': dict(palm=p, axis=-a if low_flip else a), 'R': dict(palm=mx(p), axis=mx(a))})


def through(arm, body, weight=0.3):
    """How much glove the drawn shaft passes through: per hand, the number of glove
    vertices inside the shaft's box and the deepest one (feet). 0 is a clean hold."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = ev.to_mesh()
    bone = arm.data.bones['stick']
    inv = bone.matrix_local @ arm.pose.bones['stick'].matrix.inverted() @ arm.matrix_world.inverted() @ body.matrix_world
    h = bone.head_local
    hw, hd = DRAWN['shaftW'] / 2, DRAWN['shaftD'] / 2
    out = {}
    for L in ('L', 'R'):
        gi = body.vertex_groups['hand_' + L].index
        n, deep = 0, 0.0
        for v in body.data.vertices:
            if not any(g.group == gi and g.weight > weight for g in v.groups):
                continue
            r = inv @ me.vertices[v.index].co
            dx, dy, dz = abs(r.x - h.x), abs(r.y - h.y), r.z - h.z
            if dx < hw and dy < hd and 0 < dz < DRAWN['len']:
                n += 1
                deep = max(deep, min(hw - dx, hd - dy))
        out[L] = (n, round(deep, 3))
    ev.to_mesh_clear()
    return out
