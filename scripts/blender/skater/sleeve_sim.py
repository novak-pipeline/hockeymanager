"""Hangs the sleeve (sleeves.py prep) over the padded arm: blender -b --python sleeve_sim.py -- <work folder> [first last]"""
import os
import sys
import time

import bpy
import numpy as np

a = sys.argv[sys.argv.index("--") + 1:]; W = a[0]; z = np.load(W + "/job.npz"); lo, hi = (int(a[1]), int(a[2])) if len(a) > 2 else (0, int(z["n"])); frames = int(z["frames"]); BEND, SELF, STEPS = (float(v) for v in os.environ.get("HANG", "150 0 7").split())


def thing(name, P, T):
    m = bpy.data.meshes.new(name); m.from_pydata(P.tolist(), [], T.tolist()); m.update(); o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o); return o


def follow(o, f):
    c = o.modifiers.new("way", "MESH_CACHE"); c.cache_format = "PC2"; c.filepath = f; c.frame_start = 1; c.interpolation = "LINEAR"


for k in range(lo, hi):
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, frames; sc.render.fps = 30
    solid = thing("solid", z["solid"], z["ST"]); follow(solid, f"{W}/solid{k}.pc2"); solid.modifiers.new("hit", "COLLISION"); q = solid.collision; q.thickness_outer = .006; q.thickness_inner = .03; q.cloth_friction = 9; q.damping = .6
    o = thing("cloth", z["cut"], z["T"]); follow(o, f"{W}/cloth{k}.pc2"); g = o.vertex_groups.new(name="sewn"); [g.add([i], float(1 - f), "REPLACE") for i, f in enumerate(z["free"]) if f < 1]
    c = o.modifiers.new("cloth", "CLOTH"); s = c.settings; s.quality = int(STEPS); s.mass = .22; s.air_damping = 1.5; s.bending_model = "ANGULAR"; s.tension_stiffness = 25; s.compression_stiffness = 12; s.shear_stiffness = 6; s.bending_stiffness = BEND; s.tension_damping = 5; s.compression_damping = 5; s.shear_damping = 5; s.bending_damping = .5 + BEND * .1
    s.vertex_group_mass = "sewn"; s.pin_stiffness = 4; r = c.collision_settings; r.collision_quality = 3; r.distance_min = .005; r.use_self_collision = SELF > 0; r.self_distance_min = .004; r.self_friction = 5; c.point_cache.frame_start, c.point_cache.frame_end = 1, frames
    for f in range(1, frames + 1): sc.frame_set(f)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); P = np.empty(len(e.data.vertices) * 3); e.data.vertices.foreach_get("co", P); np.save(f"{W}/out{k}.npy", P.reshape(-1, 3)); print("HUNG", k, round(time.time() - t0, 1), "s", flush=True)
