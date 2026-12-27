"""Shared helpers for building the new skater (docs/SKATER-REWORK.md). Game space: feet, y up, +z forward, his left +x."""
import math
import os
import sys

import bpy
import numpy as np

# The skeleton's rest joints (ft). The rig is ours to keep; nothing else of the old skater is read here.
JOINTS = {
    "hips": (0, 3.39, 0), "spine": (0, 3.83, 0), "chest": (0, 4.269, 0.023), "neck": (0, 5.38, -0.102), "head": (0, 5.54, -0.058),
    "shoulder_L": (0.227, 5.211, 0), "upperarm_L": (0.595, 5.14, 0), "forearm_L": (0.595, 4.178, 0), "hand_L": (0.595, 3.312, 0),
    "thigh_L": (0.444, 3.39, 0), "shin_L": (0.444, 1.948, 0), "foot_L": (0.444, 0.766, 0),
}
MPFB = "bl_ext.blender_org.mpfb"


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def to_blender(p):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def to_game(p):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def coords(o):
    a = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def set_coords(o, p):
    o.data.vertices.foreach_set("co", np.asarray(p, float).ravel())
    o.data.update()


def new_mesh(name, verts, faces, uvs=None):
    """An object from game-space points; uvs = one (u, v) per face corner, in face order."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_blender(verts).tolist(), [], [tuple(int(i) for i in f) for f in faces])
    if uvs is not None:
        me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.asarray(uvs, float).ravel())
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    return o


def active(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return o


def apply_mods(o):
    active(o)
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def mat(name, color, rough=0.5, metal=0.0, image=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if image:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(image)
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    return m


def look(path, target, dist, az=30, el=8, lens=70, size=900):
    """A quick studio picture (EEVEE), to judge a shape by."""
    s = bpy.context.scene
    if "key" not in bpy.data.objects:
        for name, loc, e, sz in (("key", (3, -5, 9), 700, 2.5), ("fill", (-6, -4, 5), 180, 5), ("rim", (-2, 6, 8), 600, 2)):
            l = bpy.data.lights.new(name, "AREA"); l.energy = e; l.size = sz
            o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = loc
            c = o.constraints.new("TRACK_TO"); c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
            t = bpy.data.objects.get("aim") or bpy.data.objects.new("aim", None)
            t.location = (0, 0, 4)
            if t.name not in s.collection.objects: s.collection.objects.link(t)
            c.target = t
        w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.38, 0.42, 1)
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(cam); s.camera = cam
        for e in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
            try: s.render.engine = e; break
            except TypeError: pass
        s.view_settings.view_transform = "AgX"
    cam = bpy.data.objects["cam"]
    a, b = math.radians(az), math.radians(el)
    t = to_blender(target)
    from mathutils import Vector
    d = Vector((math.sin(a) * math.cos(b), -math.cos(a) * math.cos(b), math.sin(b)))
    cam.location = Vector(t) + d * dist
    cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    cam.data.lens = lens
    s.render.resolution_x = s.render.resolution_y = size
    s.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def loose(o, small):
    """Drops every loose piece with fewer than `small` points."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    seen, kill = set(), []
    for v0 in bm.verts:
        if v0 in seen: continue
        isle, st = [], [v0]; seen.add(v0)
        while st:
            v = st.pop(); isle.append(v)
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen: seen.add(w); st.append(w)
        if len(isle) < small: kill += isle
    bmesh.ops.delete(bm, geom=kill, context="VERTS"); bm.to_mesh(o.data); bm.free()


def lowpoly(high, name, count, voxel, snap=False, small=200, fill=0, cut=None, block=(), least=.05):
    """A clean game mesh over a dense one: one closed skin (no hidden inner walls), reduced, laid back on the original."""
    o = high.copy(); o.data = high.data.copy(); o.name = name
    bpy.context.scene.collection.objects.link(o)
    if fill:  # (thin or open pieces are thickened first, or the skin would have holes)
        m = o.modifiers.new("s", "SOLIDIFY"); m.thickness = fill; m.offset = -1
    m = o.modifiers.new("v", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel; m.use_smooth_shade = True
    apply_mods(o); loose(o, small)
    if cut: cut(o)
    for n in (count * 4, count):
        m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, n / tris(o)); m.use_collapse_triangulate = True
        apply_mods(o)
        if n > count: hidden(o, block, least); loose(o, small // 4)
    if snap:
        m = o.modifiers.new("w", "SHRINKWRAP"); m.target = high; m.wrap_method = "NEAREST_SURFACEPOINT"
        apply_mods(o)
    for p in o.data.polygons: p.use_smooth = True
    return o


def grab(path, names):
    """Objects out of another .blend."""
    with bpy.data.libraries.load(path) as (src, dst): dst.objects = [n for n in src.objects if n in names]
    for o in dst.objects: bpy.context.scene.collection.objects.link(o)
    return list(dst.objects)


def hidden(o, block=(), least=.05, rays=64):
    """Drops the faces nobody outside can see (the insides of hollow things); `block`: what else stands in the way."""
    import bmesh
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    trees = [BVHTree.FromPolygons(coords(x).tolist(), [tuple(p.vertices) for p in x.data.polygons]) for x in (o, *block)]
    k = np.arange(rays) + .5
    z, a = 1 - 2 * k / rays, k * math.pi * (1 + 5 ** .5)
    D = [Vector(d) for d in np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1)]
    bm = bmesh.new(); bm.from_mesh(o.data)
    kill = []
    for f in bm.faces:
        at, n = f.calc_center_median() + f.normal * .002, f.normal
        front = [d for d in D if d.dot(n) > .05]
        free = sum(all(t.ray_cast(at, d)[0] is None for t in trees) for d in front)
        if free < least * len(front): kill.append(f)
    print("HIDDEN", o.name, len(kill), "of", len(bm.faces))
    bmesh.ops.delete(bm, geom=kill, context="FACES"); bm.to_mesh(o.data); bm.free()
