"""
The new skater's head: a MakeHuman man (MPFB core assets, CC0) shaped into a player, with the neck down to the collar,
and MPFB's own brows, lashes and eyes fitted to him (gear.py lays the brows and lashes into his skin).   blender -b --factory-startup -P head.py -- <out.blend> [face number] [picture prefix]
"""
import importlib
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403

FACES = [  # a player's face: jaw, brow and nose, each moved a little (targets are 0..1)
    {"chin/chin-width-incr": .35, "chin/chin-prominent-incr": .3, "chin/chin-bones-incr": .5, "head/head-rectangular": .45, "nose/nose-hump-incr": .35,
     "nose/nose-scale-horiz-incr": .25, "head/head-fat-decr": .35, "cheek/l-cheek-bones-incr": .4, "cheek/r-cheek-bones-incr": .4, "neck/neck-scale-horiz-incr": .5,
     "forehead/forehead-trans-forward": .25, "mouth/mouth-angles-up": .55, "mouth/mouth-lowerlip-volume-incr": .3, "eyes/l-eye-height2-incr": .55, "eyes/r-eye-height2-incr": .55, "eyes/l-eye-height1-incr": .3, "eyes/r-eye-height1-incr": .3, "eyes/l-eye-height3-incr": .3, "eyes/r-eye-height3-incr": .3},
    # long and lean, young
    {"_age": .47, "_weight": .40, "head/head-oval": .7, "head/head-fat-decr": .6, "nose/nose-scale-vert-incr": .4, "nose/nose-scale-horiz-decr": .5, "chin/chin-height-incr": .5, "chin/chin-width-decr": .4, "neck/neck-scale-horiz-incr": .3},
    # broad, thick jaw, a nose that has been broken
    {"_weight": .68, "head/head-square": .8, "chin/chin-width-incr": .9, "chin/chin-jaw-drop-decr": .2, "nose/nose-hump-incr": .7, "nose/nose-scale-horiz-incr": .7, "nose/nose-curve-convex": .4, "head/head-fat-incr": .35, "neck/neck-scale-horiz-incr": .8, "mouth/mouth-scale-horiz-incr": .4},
    # african features
    {"_race": (0, .15, .85), "_weight": .52, "chin/chin-width-incr": .3, "chin/chin-bones-incr": .4, "head/head-oval": .3, "neck/neck-scale-horiz-incr": .5},
    # african features, a veteran: lean, long jaw, narrower nose
    {"_race": (0, .3, .7), "_age": .62, "_weight": .46, "head/head-rectangular": .7, "head/head-fat-decr": .6, "nose/nose-hump-incr": .5, "nose/nose-scale-horiz-decr": .3, "chin/chin-prominent-incr": .5, "chin/chin-height-incr": .4, "cheek/l-cheek-bones-incr": .7, "cheek/r-cheek-bones-incr": .7, "neck/neck-scale-horiz-incr": .4},
    # rounder, short nose, high cheekbones
    {"_race": (.55, .45, 0), "_weight": .60, "head/head-round": .5, "nose/nose-point-up": .4, "nose/nose-scale-vert-decr": .3, "cheek/l-cheek-bones-incr": .5, "cheek/r-cheek-bones-incr": .5, "neck/neck-scale-horiz-incr": .5},
]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module=MPFB)
svc = lambda n, c: getattr(importlib.import_module(f"{MPFB}.services.{n}"), c)
Human, Target, Loc = svc("humanservice", "HumanService"), svc("targetservice", "TargetService"), svc("locationservice", "LocationService")

out, face = args()[0], int(args()[1]) if len(args()) > 1 else 0
data = Loc.get_mpfb_data("targets")


def person(spec):
    macro = Target.get_default_macro_info_dict()
    macro.update(gender=1.0, age=spec.get("_age", .56), muscle=.8, weight=spec.get("_weight", .52), height=.6, proportions=.65)
    a, c, b = spec.get("_race", (0, 1, 0)); macro["race"].update(asian=a, caucasian=c, african=b)
    o = Human.create_human(mask_helpers=False, macro_detail_dict=macro)
    for name, w in spec.items():
        if name[0] == "_": continue
        f = os.path.join(data, name + ".target.gz")
        if os.path.exists(f): Target.load_target(o, f, weight=w)
        else: print("MISSING TARGET", name)
    Target.bake_targets(o)
    return o


man = person(FACES[face])
worn = []
def wear(kind, name):
    """One of MPFB's own pieces, fitted to him."""
    o = Human.add_mhclo_asset(os.path.join(Loc.get_user_data(), kind, name, name + ".mhclo"), man, subdiv_levels=0, material_type="NONE", set_up_rigging=False, interpolate_weights=False, import_subrig=False, import_weights=False)
    for m in list(o.modifiers): o.modifiers.remove(m)
    o.parent = None; o.name = name; worn.append((o, to_game(coords(o))))
for n in ("eyebrow001", "eyebrow008", "eyebrow009", "eyebrow012"): wear("eyebrows", n)
wear("eyelashes", "eyelashes01"); wear("eyes", "low-poly")
others = []
for i, spec in enumerate(FACES):
    if i != face: o = person(spec); others.append((i, to_game(coords(o)))); bpy.data.objects.remove(o)

names = [g.name for g in man.vertex_groups]
def group(n):
    i = names.index(n)
    return np.array([any(g.group == i and g.weight > .5 for g in v.groups) for v in man.data.vertices])
P = to_game(coords(man))
gm = {n: group(n) for n in ("body", "helper-l-eye", "helper-r-eye", "helper-hair", "helper-l-eyelashes-1", "helper-l-eyelashes-2", "helper-r-eyelashes-1", "helper-r-eyelashes-2", "ears", "lips", "scalp", "joint-head", "joint-neck", "joint-l-eye", "joint-mouth")}
crown = P[gm["body"]][:, 1].max()
j = {k: P[gm[k]].mean(0) for k in ("joint-head", "joint-neck", "joint-l-eye", "joint-mouth")}
print("CROWN", crown, {k: v.round(3).tolist() for k, v in j.items()})
# feet, and the crown where a 6 ft man on skates has it; the neck stands on the rig's neck joint
k = 3.281 * 0.985
P = P * k
off = np.array([0, 6.15 - crown * k, JOINTS["neck"][2] + .02 - (j["joint-neck"][2] * k)])
P += off
print("EYE", (j["joint-l-eye"] * k + off).round(3), "NECK", (j["joint-neck"] * k + off).round(3), "HEAD", (j["joint-head"] * k + off).round(3), "MOUTH", (j["joint-mouth"] * k + off).round(3))
set_coords(man, to_blender(P))
for o, Q in worn: set_coords(o, to_blender(Q * k + off)); print("WORN", o.name, (Q * k + off).min(0).round(3), (Q * k + off).max(0).round(3), len(o.data.uv_layers))
# the other faces: the same points moved, his eyes staying where they are and the neck joining the same collar
eye = gm["joint-l-eye"]
for i, Q in others:
    Q = Q * k; Q += P[eye].mean(0) * [0, 1, 1] - Q[eye].mean(0) * [0, 1, 1]
    low = np.clip((P[:, 1] - 5.34) / .20, 0, 1)[:, None]; Q = P + (Q - P) * low * low * (3 - 2 * low)
    # (over the scalp nothing may grow through the helmet; round the eyes the lids must meet the same balls)
    d = np.linalg.norm(np.c_[np.abs(P[:, 0]), P[:, 1:]] - [.099, 5.787, .3065], axis=1); near = np.clip((d - .050) / .045, 0, 1)
    top = np.clip((5.99 - P[:, 1]) / .06, 0, 1); Q = P + (Q - P) * (near * top)[:, None]
    man.data.attributes.new(f"face{i}", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", to_blender(Q - P).ravel().astype("f4"))
man.scale = (1, 1, 1)
keep = gm["body"] & (P[:, 1] > 5.02) & (np.abs(P[:, 0]) < .42) | gm["helper-l-eye"] | gm["helper-r-eye"] | gm["helper-l-eyelashes-1"] | gm["helper-l-eyelashes-2"] | gm["helper-r-eyelashes-1"] | gm["helper-r-eyelashes-2"]
import bmesh
for n in ("body", "helper-l-eye", "helper-r-eye"):
    pass
bm = bmesh.new(); bm.from_mesh(man.data); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.nonzero(~keep)[0]], context="VERTS")
bm.to_mesh(man.data); bm.free()
man.name = "head"
user = Loc.get_user_data()
man.data.materials.clear()
skin = os.path.join(user, "skins/young_caucasian_male/young_lightskinned_male_diffuse.png")
man.data.materials.append(mat("skin", (1, 1, 1), .5, 0, skin))
for p in man.data.polygons: p.use_smooth = True
print("HEADMESH", len(man.data.vertices), sum(len(p.vertices) - 2 for p in man.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=out)
if len(args()) > 2:
    for n, az in (("front", 0), ("q", 40), ("side", 90), ("back", 180)):
        look(f"{args()[2]}-{n}.png", (0, 5.75, 0), 4.2, az, 4, 95, 700)
