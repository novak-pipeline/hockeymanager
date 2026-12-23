"""
The new glove (his left; the right is its mirror): our own text-made block-out (Tripo), an open hand, closed round the
stick here. The hold itself is the game's: the shaft runs through GRIP along AXIS in the hand bone's frame, and stays.
  blender -b --factory-startup -P glove.py -- <glove.obj> <out.blend> [picture prefix]
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403
from rig import ramp  # noqa: E402

SRC, OUT = args()[:2]
GRIP, AXIS = np.array([-.0716, -.5299, -.0094]), np.array([-.0606, .2648, -.9624])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=SRC)
o = active(bpy.context.selected_objects[0]); bpy.ops.object.transform_apply()
c = coords(o)
K = 1.12
# f: down toward the fingertips, p: out of the palm, t: toward the thumb side
f, p, t = (c[:, 2] - .10) * K + .53, (c[:, 0] - .055) * K, (-c[:, 1] + .03) * K
slope = -AXIS[1] / AXIS[2] * 1.0  # the shaft climbs toward the little finger
RAD = .050  # the shaft, and the leather it presses in
pc = -GRIP[0]
shift = (pc - RAD) - np.percentile(p[(np.abs(t) < .1) & (np.abs(f - .5) < .1)], 99)
p = p + shift
raw = (f.copy(), p.copy(), t.copy())
# the thumb comes off the side of the hand: turned in across the palm, its tip laid over the shaft
foot_f, foot_t = .30, .125
th = ramp(.125, .185, t - .10 * ramp(.60, .75, f)) * ramp(foot_f - .06, foot_f + .16, f)
a = th * math.radians(72)
dt, dp = t - foot_t, p - (pc - RAD - .06)
t2, p2 = foot_t + dt * np.cos(a) - dp * np.sin(a), (pc - RAD - .06) + dt * np.sin(a) + dp * np.cos(a)
b = th * math.radians(24) * ramp(foot_f, foot_f + .3, f)
f2 = f - th * .02
t, p, f = t2 - .015 * th, p2 + .035 * th, f2
# the fingers: rolled up round the shaft
f0 = .535 + slope * t
R = .128
past = np.maximum(f - f0, 0) * (1 - th)
ang = past / R
rho = pc - p
roll = past > 0
f = np.where(roll, f0 + rho * np.sin(ang), f)
p = np.where(roll, pc - rho * np.cos(ang), p)
hand = np.array(JOINTS["hand_L"])
P = hand + np.stack([-p, -f, t], 1)
set_coords(o, to_blender(P)); o.name = "glove_high"
for n_, v_ in (("raw_f", raw[0]), ("raw_p", raw[1]), ("raw_t", raw[2])):  # (where each point was on the open hand: the palm is painted by it)
    o.data.attributes.new(n_, "FLOAT", "POINT").data.foreach_set("value", v_.astype("f4"))
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
print("GLOVE", P.min(0).round(3), P.max(0).round(3))


def no_stump(x):
    """The block-out holds a stump of its pole up the cuff: out (after the skin is made: an open mesh has none)."""
    import bmesh
    q = to_game(coords(x)) - hand
    f_, p_, t_ = -q[:, 1], -q[:, 0], q[:, 2]
    c0 = (-.014 - .055) * K + shift, (.018 + .03) * K
    bm = bmesh.new(); bm.from_mesh(x.data); bm.verts.ensure_lookup_table()
    m = (np.abs(p_ - c0[0]) < .044) & (np.abs(t_ - c0[1]) < .050) & (f_ < .08)
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(m)[0]], context="VERTS"); bm.to_mesh(x.data); bm.free(); loose(x, 300)


low = lowpoly(o, "glove_low", 4000, .0105, least=.10, cut=no_stump)
no_stump(o)
print("LOW glove", tris(low))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
if len(args()) > 2:
    o.data.materials.clear(); o.data.materials.append(mat("glove", (.05, .11, .3), .45)); low.data.materials.clear(); low.data.materials.append(mat("glove", (.05, .11, .3), .45))
    bpy.ops.mesh.primitive_cylinder_add(radius=.04, depth=2.2, vertices=20)
    s = bpy.context.object
    from mathutils import Vector
    s.location = Vector(to_blender(hand + GRIP)); s.rotation_euler = Vector(to_blender(AXIS)).to_track_quat("Z", "Y").to_euler(); s.data.materials.append(mat("stick", (.6, .5, .3), .5))
    for q in ("high", "low"):
        o.hide_render, low.hide_render = q == "low", q == "high"
        for n, az, el in (("out", 90, 5), ("in", -90, 5), ("front", 0, 5), ("under", 60, -50)): look(f"{args()[2]}-{q}-{n}.png", hand + [0, -.35, 0], 4.2, az, el, 100, 700)
