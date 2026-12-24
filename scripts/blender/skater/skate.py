"""
The new skate (his left; the right is its mirror): the boot from our own text-made block-out (Tripo, see
docs/SKATER-REWORK.md), cut off at the sole, on a holder and steel drawn here.
  blender -b --factory-startup -P skate.py -- <skate.obj> <out.blend> [picture prefix]
Leaves two objects: skate_high (to bake from) and skate_low (the game's mesh), rest pose, game space.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403

SRC, OUT = args()[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=SRC)
boot = active(bpy.context.selected_objects[0])
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
P = to_game(coords(boot))
print("RAW", P.min(0).round(3), P.max(0).round(3))
# which way the toe points: the tongue and laces are high toward the heel, the toe end is low
lo = P[P[:, 1] > P[:, 1].min() + .75 * np.ptp(P[:, 1])]
long = 2 if np.ptp(P[:, 2]) > np.ptp(P[:, 0]) else 0
if long == 0: P = np.stack([-P[:, 2], P[:, 1], P[:, 0]], 1); lo = P[P[:, 1] > P[:, 1].min() + .75 * np.ptp(P[:, 1])]
if lo[:, 2].mean() > (P[:, 2].min() + P[:, 2].max()) / 2: P = P * [-1, 1, -1]
SCALE = 1.17
P = (P - [np.median(P[:, 0]), P[:, 1].min(), P[:, 2].min()]) * SCALE
P[:, 0] *= 1.02
P[:, 2] -= .40  # the heel behind the ankle
X0 = JOINTS["foot_L"][0]
set_coords(boot, to_blender(P + [X0, 0, 0]))
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
print("PLACED", P.min(0).round(3), P.max(0).round(3))
if "--raw" in args():
    look(f"{args()[2]}-side.png", (.444, .55, .15), 5, 90, 4, 100, 900); look(f"{args()[2]}-under.png", (.444, .55, .15), 5, 60, -25, 100, 900); sys.exit()

# off with everything under the sole
sole = lambda z: .252 + .012 * (z - .1)
from mathutils import Vector


def off_sole(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(to_blender((X0, sole(.1), .1))), plane_no=Vector((0, .012, 1)).normalized(), clear_inner=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(o.data); bm.free(); loose(o, 1500)


low = lowpoly(boot, "boot_low", 3000, .0095, cut=off_sole)  # (skinned whole, then cut: an open shell has no skin)
off_sole(boot); loose(boot, 3000)
boot.name = "boot_high"


def plate(name, loops, thick, bevel, res=2):
    """A flat shape in his (z ahead, y up) plane, holes and all, given thickness."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"; cu.extrude = thick / 2 - bevel; cu.bevel_depth = bevel; cu.bevel_resolution = res
    for pts, soft in loops:
        sp = cu.splines.new("POLY"); q = np.array(pts, float)
        for _ in range(soft):  # rounded corners
            q = np.stack([q * .75 + np.roll(q, -1, 0) * .25, q * .25 + np.roll(q, -1, 0) * .75], 1).reshape(-1, 2)
        sp.points.add(len(q) - 1); sp.use_cyclic_u = True
        for p, (z, y) in zip(sp.points, q): p.co = (z, y, 0, 1)
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); active(o); bpy.ops.object.convert(target="MESH")
    c = coords(o)
    set_coords(o, to_blender(np.stack([c[:, 2], c[:, 1], c[:, 0]], 1)))
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")
    return o


TOP = .012
outer = [(-.335, sole(-.335) + TOP), (.66, sole(.66) + TOP), (.70, .175), (.725, .115), (.70, .078), (-.33, .078), (-.375, .105), (-.36, .17)]
window = [(-.10, .215), (.30, .222), (.345, .135), (.31, .108), (-.12, .108), (-.15, .14)]
made = {}
for q, res, soft in (("high", 3, 3), ("low", 0, 1)):
    h = plate("holder_" + q, [(outer, soft), (window, soft)], .062, .012 if q == "high" else .007, res)
    c = to_game(coords(h))
    if q == "high":  # rows to bend: the towers flare into the sole
        pass
    c[:, 0] *= 1 + 1.35 * np.clip((c[:, 1] - .125) / .11, 0, 1) ** 1.5
    c[:, 0] += X0
    set_coords(h, to_blender(c))
    run = [(.735, .086), (.725, .050), (.69, .024), (.60, .008), (.42, .001), (.15, 0), (-.12, .002), (-.27, .010), (-.36, .026), (-.392, .055), (-.385, .086)]
    st_ = plate("steel_" + q, [(run, 1 if q == "high" else 0)], .017, .003 if q == "high" else .001, 1 if q == "high" else 0)
    c = to_game(coords(st_)); c[:, 0] += X0; set_coords(st_, to_blender(c))
    made[q] = (h, st_)
print("LOW boot", sum(len(p.vertices) - 2 for p in low.data.polygons), "holder", *(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made["low"]))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
if len(args()) > 2:
    col = {"boot": ((.03, .03, .035), .4, 0), "holder": ((.75, .75, .74), .35, 0), "steel": ((.75, .77, .8), .18, 1)}
    for o in bpy.data.objects:
        if o.type == "MESH": o.data.materials.clear(); o.data.materials.append(mat(o.name.split("_")[0], *col[o.name.split("_")[0]]))
    for q in ("high", "low"):
        for o in bpy.data.objects:
            if o.type == "MESH": o.hide_render = not o.name.endswith(q)
        look(f"{args()[2]}-{q}1.png", (.444, .5, .17), 4.2, 90, 6, 100, 800)
        look(f"{args()[2]}-{q}2.png", (.444, .5, .17), 4.2, 40, 14, 100, 800)
