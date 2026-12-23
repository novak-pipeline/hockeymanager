"""
Head, helmet, visor, gloves and skates of the new skater on one sheet: unwraps the game meshes, paints the dense ones by
place, and bakes colour, what the club colours, shine and relief.
  blender -b --factory-startup -P gear.py -- <folder with head/helmet/glove/skate.blend> <out folder> [size]
Writes gear.npz (mesh, weights, uv) and gear_d.png (colour), gear_n.png (relief), gear_m.png (R helmet, G trim, B skin),
gear_r.png (R open to light, G rough, B metal).
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403
from rig import B, BONES, ramp  # noqa: E402

SRC, OUT = args()[:2]
SIZE = int(args()[2]) if len(args()) > 2 else 2048
RECT = {"head": (0, .5, .5, 1), "helmet": (.5, .5, 1, 1), "boot": (0, .1, .4, .5), "glove": (.4, 0, .9, .5), "holder": (0, 0, .4, .07), "steel": (0, .07, .4, .1),
        "strap": (.9, .28, 1, .5), "eye": (.9, .0, 1, .1), "boot2": (.9, .1, 1, .28)}  # (u0, v0, u1, v1, v up)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = np.random.default_rng(7)


def noise(p, f):
    """Cheap smooth 3D noise, 0..1."""
    p = p * f; i = np.floor(p).astype(int); t = p - i; t = t * t * (3 - 2 * t)
    h = lambda q: (np.sin(q[..., 0] * 127.1 + q[..., 1] * 311.7 + q[..., 2] * 74.7) * 43758.5453) % 1
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[..., 0] if a else 1 - t[..., 0]) * (t[..., 1] if b else 1 - t[..., 1]) * (t[..., 2] if c else 1 - t[..., 2])
                out = out + w * h(i + np.array([a, b, c]))
    return out


# ── the head: trimmed, and unwrapped round his face ──
head = grab(os.path.join(SRC, "head.blend"), ["head"])[0]
import bmesh
gi = {g.name: g.index for g in head.vertex_groups}
bm = bmesh.new(); bm.from_mesh(head.data); dl = bm.verts.layers.deform.active; ul = bm.loops.layers.uv.active
has = lambda v, n: v[dl].get(gi[n], 0) > .5
kill = [v for v in bm.verts if not has(v, "body")]
bmesh.ops.delete(bm, geom=kill, context="VERTS")
kill = []
for f in bm.faces:
    u, v = np.mean([l[ul].uv[:] for l in f.loops], 0)
    y = np.mean([w.co.z for w in f.verts])
    face_isle = u > .63 and .16 < v < .84
    if (y > 5.45 and not face_isle) or y < 5.14: kill.append(f)  # the mouth's inside, and what the sweater hides
bmesh.ops.delete(bm, geom=kill, context="FACES")
bm.to_mesh(head.data); bm.free(); loose(head, 200)
P = to_game(coords(head))
old = head.data.uv_layers[0]; old.name = "skin"
uv2 = head.data.uv_layers.new(name="UVMap")
nl = len(head.data.loops)
vi = np.empty(nl, int); head.data.loops.foreach_get("vertex_index", vi)
ang = np.arctan2(P[:, 0], P[:, 2] - np.interp(P[:, 1], [5.2, 5.55], [-.09, .06])) / np.pi  # -1..1, 0 = ahead
wide = np.sign(ang) * np.abs(ang) ** .72  # his face gets most of the room
yy = np.interp(P[:, 1], [5.10, 5.40, 5.95, 6.16], [0, .16, .88, 1])
U, V = wide[vi].copy(), yy[vi]
start = np.empty(len(head.data.polygons), int); head.data.polygons.foreach_get("loop_start", start)
for p, s0 in zip(head.data.polygons, start):  # (the seam runs down the back)
    k = slice(s0, s0 + len(p.vertices)); u = U[k]
    if np.ptp(u) > 1: U[k] = np.where(u < 0, u + 2, u)
r = RECT["head"]; pad = .012
U = r[0] + (r[2] - r[0]) * (pad + (1 - 2 * pad) * (U + 1) / 2 / 1.05); V = r[1] + (r[3] - r[1]) * (pad + (1 - 2 * pad) * V)
uv2.data.foreach_set("uv", np.stack([U, V], 1).ravel())
print("HEAD", tris(head))

# the eyes: a ball each, its front on a little picture of an iris
EYE = np.array([.099, 5.787, .3065]); ER = .0462
def eyeball(x):
    n, m = 18, 10
    v, q, uvs = [], [], []
    for j in range(m + 1):
        b = math.radians(105) * j / m
        for i in range(n):
            a = 2 * math.pi * i / n; bump = 1 + .035 * max(0, 1 - (b / .5) ** 2)  # the cornea stands proud
            v.append((x * EYE[0] + ER * math.sin(b) * math.cos(a) * bump, EYE[1] + ER * math.sin(b) * math.sin(a) * bump - .004 * math.cos(b), EYE[2] + ER * math.cos(b) * bump))
    e = RECT["eye"]; at = lambda j, i: (e[0] + (e[2] - e[0]) * (.5 + .47 * j / m * math.cos(2 * math.pi * i / n)), e[1] + (e[3] - e[1]) * (.5 + .47 * j / m * math.sin(2 * math.pi * i / n)))
    for j in range(m):
        for i in range(n):
            i2 = (i + 1) % n; c = [(j, i), (j + 1, i), (j + 1, i2), (j, i2)]
            q.append([a * n + b for a, b in c]); uvs += [at(a, b if not (k in (2, 3) and i2 == 0) else n) for k, (a, b) in enumerate(c)]
    return new_mesh("eye", np.array(v), q, uvs)
eyes = [eyeball(1), eyeball(-1)]

# ── hard gear ──
hel_h, hel_l, vis = [grab(os.path.join(SRC, "helmet.blend"), [n])[0] for n in ("helmet_high", "helmet_low", "visor_low")]
glo_h, glo_l = [grab(os.path.join(SRC, "glove.blend"), [n])[0] for n in ("glove_high", "glove_low")]
sk = {n: grab(os.path.join(SRC, "skate.blend"), [n])[0] for n in ("boot_high", "boot_low", "holder_high", "holder_low", "steel_high", "steel_low")}

# the strap: under his chin from ear to ear
hb = BVHTree.FromPolygons(coords(head).tolist(), [tuple(p.vertices) for p in head.data.polygons])
c0, dn = np.array([0, 5.60, .13]), np.array([0, -.90, .44]); side = np.array([1., 0, 0]); across = np.cross(side, dn); across /= np.linalg.norm(across)
sv, sq, su = [], [], []
N = 26
e = RECT["strap"]
for i in range(N + 1):
    a = math.radians(-96 + 192 * i / N); d = math.sin(a) * side + math.cos(a) * dn; d /= np.linalg.norm(d)
    hit = hb.ray_cast(Vector(to_blender(c0 + d * 1.2)), Vector(to_blender(-d)))[0]
    at = to_game(np.array(hit)) if hit else c0 + d * .2
    out_ = .026 + .006 * abs(math.sin(a)) ** 6
    k = float(ramp(62, 96, abs(math.degrees(a)))); tab = np.array([math.copysign(.283, d[0]), 5.79, .150]); at = at * (1 - k) + tab * k; out_ *= 1 - k  # up inside the helmet's tab
    for w, h_ in ((-.021, 0), (-.021, .010), (.021, .010), (.021, 0)): sv.append(at + d * (out_ + h_) + across * w)
sv = np.array(sv).reshape(N + 1, 4, 3)
for _ in range(5): sv[1:-1] = sv[1:-1] * .5 + (sv[:-2] + sv[2:]) * .25
for i in range(N):
    for j in range(4):
        c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
        sq.append([a * 4 + b % 4 for a, b in c]); su += [(e[0] + (e[2] - e[0]) * (.08 + .84 * b / 4), e[1] + (e[3] - e[1]) * (.03 + .94 * a / N)) for a, b in c]
strap = new_mesh("strap", sv.reshape(-1, 3), sq, su)
active(strap); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode="OBJECT")

def unwrap(o, rect, angle=80):
    active(o)
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=.004, area_weight=.6)
    bpy.ops.object.mode_set(mode="OBJECT")
    a = np.empty(len(o.data.loops) * 2); u = o.data.uv_layers[0].data; u.foreach_get("uv", a); a = a.reshape(-1, 2)
    a = (a - a.min(0)) / np.ptp(a, 0).max() if rect[2] - rect[0] == rect[3] - rect[1] else (a - a.min(0)) / np.ptp(a, 0)
    m = .006
    u.foreach_set("uv", (np.array(rect[:2]) + m / 2 + a * (np.array(rect[2:]) - rect[:2] - m)).ravel())
u_ = hel_l.data.uv_layers[0].data; a = np.empty(len(hel_l.data.loops) * 2); u_.foreach_get("uv", a); r_ = np.array(RECT["helmet"]); u_.foreach_set("uv", (r_[:2] + .003 + a.reshape(-1, 2) * (r_[2:] - r_[:2] - .006)).ravel())
for o, k in ((glo_l, "glove"), (sk["boot_low"], "boot"), (sk["holder_low"], "holder"), (sk["steel_low"], "steel")): unwrap(o, RECT[k])

# ── paint: (colour, helmet / trim / skin shares, rough, metal) at every point of the dense meshes ──
def paint(o, col, mask, rough, metal):
    n = len(o.data.vertices); full = lambda a, k: np.broadcast_to(np.asarray(a, float), (n, k) if k else (n,))
    for name, rgb in (("col", full(col, 3)), ("mask", full(mask, 3)), ("orm", np.stack([np.zeros(n), full(rough, 0), full(metal, 0)], 1))):
        o.data.attributes.new(name, "FLOAT_COLOR", "POINT").data.foreach_set("color", np.c_[rgb, np.ones(n)].ravel().astype("f4"))
def normals(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("normal", a); return to_game(a.reshape(-1, 3))
mixc = lambda a, b, t: np.asarray(a) * (1 - t[:, None]) + np.asarray(b) * t[:, None]

p, n = to_game(coords(hel_h)), normals(hel_h)
dark = np.empty(len(p), "f4"); hel_h.data.attributes["dark"].data.foreach_get("value", dark); foam = np.empty(len(p), "f4"); hel_h.data.attributes["foam"].data.foreach_get("value", foam)
paint(hel_h, mixc((.8, .8, .8), (.022, .023, .026), dark), np.stack([1 - dark, 0 * dark, 0 * dark], 1), .27 + .30 * dark + .28 * foam, 0)

raw = {k: np.empty(len(glo_h.data.vertices), "f4") for k in ("raw_f", "raw_p", "raw_t")}
for k in raw: glo_h.data.attributes[k].data.foreach_get("value", raw[k])
f, pp, t = raw["raw_f"], raw["raw_p"], raw["raw_t"]
mid = np.median(pp[(f > .45) & (f < .6)])
palm = ramp(mid + .008, mid + .03, pp) * ramp(.18, .20, f)
cuff = ramp(.175, .150, f)
roll = ramp(.33, .35, f) * ramp(.52, .50, f)  # the backhand's rolls
trim = np.clip(np.maximum(cuff, roll) * (1 - palm), 0, 1)
gc = mixc((.030, .031, .035), (.36, .33, .29), palm); gc = mixc(gc, (.8, .8, .8), trim)
paint(glo_h, gc, np.stack([0 * trim, trim, 0 * trim], 1), .50 + .25 * palm, 0)

b = sk["boot_high"]; p, n = to_game(coords(b)), normals(b)
sm = b.copy(); sm.data = b.data.copy(); bpy.context.scene.collection.objects.link(sm)
m = sm.modifiers.new("v", "REMESH"); m.mode = "VOXEL"; m.voxel_size = .014; m = sm.modifiers.new("s", "SMOOTH"); m.iterations = 14; apply_mods(sm)
bv = BVHTree.FromPolygons(coords(sm).tolist(), [tuple(q.vertices) for q in sm.data.polygons])
reg = (p[:, 2] > .12) & (p[:, 2] < .56) & (np.abs(p[:, 0] - .444) < .125) & (p[:, 1] > .43) & (p[:, 1] < .84) & (n[:, 1] + n[:, 2] * .7 > -.2)
up = np.zeros(len(p))
for i in np.nonzero(reg)[0]:
    q, qn, _, _ = bv.find_nearest(Vector(to_blender(p[i]))); up[i] = (to_blender(p[i]) - np.array(q)) @ np.array(qn)
lace = ramp(.0022, .0048, up) * reg
tongue = ramp(.80, .83, p[:, 1]) * ramp(.02, .06, p[:, 2])
bc = mixc((.018, .018, .020), (.16, .165, .17), tongue); bc = mixc(bc, (.86, .86, .84), lace)
toe = ramp(.50, .56, p[:, 2]) * ramp(.48, .44, p[:, 1])
paint(b, bc, (0, 0, 0), .42 + .4 * lace + .35 * tongue - .16 * toe, 0)
bpy.data.objects.remove(sm)
paint(sk["holder_high"], (.74, .75, .75), (0, 0, 0), .30, 0)
q = to_game(coords(sk["steel_high"])); paint(sk["steel_high"], (.62, .64, .67), (0, 0, 0), .16 + .22 * ramp(.05, .075, q[:, 1]), 1)
print("PAINTED", "lace share", lace[reg].mean().round(2), "trim share", trim.mean().round(2))

# ── bake ──
S = bpy.context.scene; S.render.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = 1
if S.world is None: S.world = bpy.data.worlds.new("w")
em = bpy.data.materials.new("emit"); em.use_nodes = True; nt = em.node_tree; nt.nodes.clear()
at = nt.nodes.new("ShaderNodeAttribute"); e_ = nt.nodes.new("ShaderNodeEmission"); o_ = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(at.outputs["Color"], e_.inputs["Color"]); nt.links.new(e_.outputs[0], o_.inputs[0])
IM = {}
for k in ("col", "mask", "orm", "n", "ao"):
    im = bpy.data.images.new(k, SIZE, SIZE, float_buffer=k in ("col",), is_data=True); im.colorspace_settings.name = "Non-Color"; IM[k] = im
    im.generated_color = {"n": (.5, .5, 1, 1), "ao": (1, 1, 1, 1)}.get(k, (0, 0, 0, 1))
tgt = bpy.data.materials.new("target"); tgt.use_nodes = True
ti = tgt.node_tree.nodes.new("ShaderNodeTexImage"); tgt.node_tree.nodes.active = ti
def bake(high, low, cage, ray):
    high.data.materials.clear(); high.data.materials.append(em); low.data.materials.clear(); low.data.materials.append(tgt)
    for o in bpy.data.objects: o.hide_render = o not in (high, low)
    bpy.ops.object.select_all(action="DESELECT"); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    for k in ("col", "mask", "orm", "n", "ao"):
        ti.image = IM[k]; S.cycles.samples = 24 if k == "ao" else 1
        if k in ("col", "mask", "orm"): at.attribute_name = k
        bpy.ops.object.bake(type={"n": "NORMAL", "ao": "AO"}.get(k, "EMIT"), use_selected_to_active=True, cage_extrusion=cage, max_ray_distance=ray, margin=6, use_clear=False)
        print("BAKED", low.name, tris(low))
bake(hel_h, hel_l, .012, .03); bake(glo_h, glo_l, .014, .035); bake(b, sk["boot_low"], .014, .035)
bake(sk["holder_high"], sk["holder_low"], .008, .02); bake(sk["steel_high"], sk["steel_low"], .006, .015)
px = {}
for k, im in IM.items(): a = np.empty(SIZE * SIZE * 4, "f4"); im.pixels.foreach_get(a); px[k] = a.reshape(SIZE, SIZE, 4)[:, :, :3].astype(float)  # rows run up

# ── his face, painted by where each texel is on him ──
def raster(UV, tri, vals):
    """Values of the points laid out over the sheet; the last column says whether a texel is covered."""
    img = np.zeros((SIZE, SIZE, vals.shape[1] + 1))
    for t in tri:
        q = UV[t[0]] * SIZE - .5; lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 2, SIZE)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(d) < 1e-9: continue
        a = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / d
        b_ = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / d
        ok = (a > -.06) & (b_ > -.06) & (a + b_ < 1.06)
        w = np.stack([a[ok], b_[ok], 1 - a[ok] - b_[ok]], 1)
        img[Y[ok], X[ok], :-1] = w @ vals[t[1]]; img[Y[ok], X[ok], -1] = 1
    return img
me = head.data; me.calc_loop_triangles()
def luv(layer): a = np.empty(nl_ * 2); layer.data.foreach_get("uv", a); return a.reshape(-1, 2)
nl_ = len(me.loops); new, skinuv = luv(me.uv_layers["UVMap"]), luv(me.uv_layers["skin"])
P = to_game(coords(head)); lips = np.array([any(g.group == gi["lips"] and g.weight > .5 for g in v.groups) for v in me.vertices], float)
LT = [(list(t.loops), list(t.vertices)) for t in me.loop_triangles]
vals = np.c_[P, lips]
where = raster(new, [(l, v) for l, v in LT], vals)
suv = raster(new, [(l, l) for l, v in LT], skinuv)
hit = where[:, :, -1] > 0
q = where[hit][:, :3]; lip = where[hit][:, 3]
img = bpy.data.images.load(os.path.join(os.path.expanduser("~"), "AppData/Roaming/Blender Foundation/Blender/5.1/extensions/.user/blender_org/mpfb/data/skins/young_caucasian_male/young_lightskinned_male_diffuse.png"))
w, h = img.size; a = np.empty(w * h * 4, "f4"); img.pixels.foreach_get(a); a = a.reshape(h, w, 4)[:, :, :3]
s = suv[hit][:, :2]; x, y = np.clip(s[:, 0] * w - .5, 0, w - 1.001), np.clip(s[:, 1] * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); fx, fy = (x - i)[:, None], (y - j)[:, None]
skin = (a[j, i] * (1 - fx) + a[j, i + 1] * fx) * (1 - fy) + (a[j + 1, i] * (1 - fx) + a[j + 1, i + 1] * fx) * fy
skin = np.where(skin <= .04045, skin / 12.92, ((skin + .055) / 1.055) ** 2.4)  # linear light
ax = np.abs(q[:, 0]); strand = noise(q * [2.6, .55, 1], 330); grain = noise(q, 520)
cheek = skin[(np.abs(ax - .13) < .03) & (np.abs(q[:, 1] - 5.68) < .03) & (q[:, 2] > .2)].mean(0)
# blood under the skin: nose, cheeks, ears; colder round the jaw
red = .22 * np.exp(-((ax - .02) ** 2 / .0018 + (q[:, 1] - 5.69) ** 2 / .003)) * (q[:, 2] > .35) + .16 * np.exp(-((ax - .15) ** 2 / .004 + (q[:, 1] - 5.69) ** 2 / .004)) + .15 * ramp(.24, .27, ax)
skin = skin * (1 + np.stack([red * .35, -red * .55, -red * .45], 1)); skin *= (.94 + .12 * noise(q, 26))[:, None]
beard = ramp(5.70, 5.61, q[:, 1]) * ramp(5.38, 5.46, q[:, 1]) * ramp(.02, .14, q[:, 2]) * (1 - ramp(.2, .5, lip)) * (1 - .55 * ramp(5.60, 5.66, q[:, 1]) * ramp(.10, .06, ax * 0 + .1))
beard = np.maximum(beard * .8, ramp(5.70, 5.67, q[:, 1]) * ramp(.10, .07, ax) * ramp(.36, .38, q[:, 2]) * (1 - ramp(.2, .5, lip)) * ramp(5.57, 5.59, q[:, 1]))
beard *= .30 + .62 * ramp(.42, .72, grain)
t_ = (ax - .030) / .148; by = 5.8455 + .009 * np.sin(np.pi * np.clip(t_ * .82 + .02, 0, 1)) - .003 * t_
thick = .0165 * np.clip(1.2 - t_ * .75, .3, 1)
brow = np.exp(-((q[:, 1] - by) / thick) ** 2 * 1.3) * ramp(-.04, .10, t_) * ramp(1.05, .82, t_) * (q[:, 2] > .2) * (.45 + .75 * strand)
de = np.linalg.norm(np.c_[ax, q[:, 1:]] - EYE, axis=1); lash = ramp(.0535, .0490, de) * (q[:, 2] > .30) * np.where(q[:, 1] > EYE[1], 1, .45)
hair = np.maximum(ramp(5.955, 5.985, q[:, 1]), ramp(.07, .02, q[:, 2] + .05 * noise(q, 40)) * ramp(5.50, 5.60, q[:, 1]) * (1 - ramp(.262, .275, ax) * (q[:, 1] < 5.83) * (q[:, 2] > -.06)))
hair *= .55 + .55 * strand
socket = .13 * np.exp(-((ax - .099) ** 2 / .0035 + (q[:, 1] - 5.80) ** 2 / .0011)) * (q[:, 2] > .2)
HAIR = np.array([.030, .019, .012])
cover = np.clip(np.maximum.reduce([hair, brow * .92, lash * .9, beard * .55]), 0, 1)
skin = skin * (1 - socket)[:, None]; skin = skin * (1 - cover[:, None]) + HAIR * cover[:, None]
px["col"][hit] = skin
px["mask"][hit] = np.stack([0 * cover, 0 * cover, 1 - np.clip(np.maximum.reduce([hair, brow * .92, lash * .9]), 0, 1)], 1)
px["orm"][hit] = np.stack([0 * cover, np.clip(.50 + .22 * cover - .14 * ramp(.3, .7, lip) - .07 * ramp(.03, .01, ax) * (q[:, 2] > .33), .2, 1), 0 * cover], 1)
# pores and hairs stand off the skin a little
H = np.zeros((SIZE, SIZE)); H[hit] = .0009 * grain * (1 - cover) + .0030 * cover * strand
gx, gy = np.gradient(H, axis=1), np.gradient(H, axis=0); k = 1 / (1.35 / (SIZE * .5))
nn = np.stack([-gx * k, -gy * k, np.ones_like(H)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
px["n"][hit] = (nn * .5 + .5)[hit]
AO = np.ones((SIZE, SIZE))
# (shut in under the helmet, in the sockets, under the jaw)
AO[hit] = np.clip(1 - .55 * ramp(5.86, 5.96, q[:, 1]) - .5 * ramp(5.47, 5.33, q[:, 1]) - 1.2 * socket, .15, 1)
px["ao"][hit] = AO[hit][:, None]

# the eye
e = [int(v * SIZE) for v in RECT["eye"]]; Y, X = np.mgrid[e[1]:e[3], e[0]:e[2]]
u, v = ((X + .5) / SIZE - RECT["eye"][0]) / .1 - .5, ((Y + .5) / SIZE - RECT["eye"][1]) / .1 - .5
ang_ = np.hypot(u, v) / .47 * math.radians(105); th = np.arctan2(v, u)
rad = ER * np.sin(np.minimum(ang_, 1.57)); IR = .0205
iris = ramp(IR + .0010, IR - .0010, rad); pup = ramp(.0088, .0076, rad); ring = np.exp(-((rad - IR) / .0024) ** 2)
fib = .72 + .5 * noise(np.stack([np.cos(th) * 5, np.sin(th) * 5, rad * 60], -1), 2.4)
white = np.array([.62, .575, .55]) * (1 - .35 * ramp(.6, 1.2, ang_))[..., None]
blue = np.array([.105, .20, .30]) * fib[..., None] * (1 + .9 * np.exp(-((rad - .012) / .004) ** 2))[..., None]
c = white * (1 - iris[..., None]) + blue * iris[..., None]; c = c * (1 - .7 * ring)[..., None]; c = c * (1 - pup[..., None]) + .002 * pup[..., None]
c *= (1 - .45 * ramp(.10, .30, v))[..., None]  # the lid's shade
sl = (slice(e[1], e[3]), slice(e[0], e[2]))
px["col"][sl] = c; px["mask"][sl] = 0; px["orm"][sl] = (0, .06, 0); px["n"][sl] = (.5, .5, 1); px["ao"][sl] = 1
e = [int(v * SIZE) for v in RECT["boot2"]]; sl = (slice(e[1], e[3]), slice(e[0], e[2])); px["col"][sl] = .03; px["mask"][sl] = 0; px["orm"][sl] = (0, .85, 0); px["n"][sl] = (.5, .5, 1); px["ao"][sl] = .8  # the sleeve on his forearm
px["col"][e[1]:e[1] + SIZE // 40, e[0]:e[2]] = .9; px["orm"][e[1]:e[1] + SIZE // 40, e[0]:e[2]] = (0, .12, 0)  # the visor's cut edge
e = [int(v * SIZE) for v in RECT["strap"]]; sl = (slice(e[1], e[3]), slice(e[0], e[2]))
Y, X = np.mgrid[sl]; px["col"][sl] = .035; px["mask"][sl] = 0; px["orm"][sl] = (0, .7, 0); px["ao"][sl] = .9
px["n"][sl] = np.stack([np.full(Y.shape, .5), .5 + .10 * np.sin(Y * 1.6), np.ones(Y.shape)], -1)

# ── out ──
def save(name, a, srgb=False):
    a = np.clip(a, 0, 1)
    if srgb: a = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
    im = bpy.data.images.new(name, SIZE, SIZE, is_data=True); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.concatenate([a, np.ones((SIZE, SIZE, 1))], -1).astype("f4").ravel()); im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()
save("gear_d", px["col"], True); save("gear_n", px["n"]); save("gear_m", px["mask"])
save("gear_r", np.stack([px["ao"][..., 0], px["orm"][..., 1], px["orm"][..., 2]], -1))

parts = []
def take(o, weigh, group="gear"):
    me = o.data; me.calc_loop_triangles(); L = np.array([t.loops[:] for t in me.loop_triangles]).ravel()
    vi = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", vi)
    uv = np.zeros((len(me.loops), 2))
    if me.uv_layers: a = np.empty(len(me.loops) * 2); (me.uv_layers.get("UVMap") or me.uv_layers[0]).data.foreach_get("uv", a); uv = a.reshape(-1, 2)
    P, N, W = to_game(coords(o)), normals(o), weigh(to_game(coords(o)))
    I = vi[L]; parts.append((group, P[I], N[I], uv[L], W[I]))
    return parts[-1]
def one(b): return lambda P: np.eye(len(BONES))[np.full(len(P), B[b])]
def neck(P):
    W = np.zeros((len(P), len(BONES))); h = ramp(5.36, 5.56, P[:, 1] + .25 * np.clip(P[:, 2], 0, .3)); c = ramp(5.34, 5.20, P[:, 1])
    W[:, B["head"]] = h; W[:, B["chest"]] = (1 - h) * c; W[:, B["neck"]] = (1 - h) * (1 - c); return W
def wrist(P):
    W = np.zeros((len(P), len(BONES))); k = ramp(3.12, 3.34, P[:, 1]); W[:, B["hand_L"]] = 1 - k; W[:, B["foretwist_L"]] = k; return W
SWAP = [BONES.index(n[:-1] + {"L": "R", "R": "L"}[n[-1]]) if n[-2:] in ("_L", "_R") else i for i, n in enumerate(BONES)]
def both(part):
    g, P, N, uv, W = part; m = np.arange(len(P)).reshape(-1, 3)[:, ::-1].ravel()
    parts.append((g, P[m] * [-1, 1, 1], N[m] * [-1, 1, 1], uv[m], W[m][:, SWAP]))
take(head, neck); [take(o, one("head")) for o in eyes]; take(hel_l, one("head")); take(strap, neck)
both(take(glo_l, wrist))
for n_ in ("boot_low", "holder_low", "steel_low"): both(take(sk[n_], one("foot_L")))
take(vis, one("head"), "visor")
faces = []
for i in range(1, 99):
    if f"face{i}" not in head.data.attributes: break
    a = np.empty(len(head.data.vertices) * 3, "f4"); head.data.attributes[f"face{i}"].data.foreach_get("vector", a)
    c0_, n0_ = coords(head).copy(), normals(head); set_coords(head, c0_ + a.reshape(-1, 3)); head.data.update()
    take(head, neck); f_ = parts.pop(); set_coords(head, c0_); head.data.update(); faces.append(np.stack([f_[1] - parts[0][1], f_[2] - parts[0][2]]))
np.savez(os.path.join(OUT, "gear.npz"), faces=np.array(faces), n=len(parts), bones=BONES, **{f"{k}{i}": v for i, p_ in enumerate(parts) for k, v in zip(("group", "P", "N", "uv", "W"), p_)})
print("GEAR triangles", sum(len(p_[1]) for p_ in parts) // 3, "skin linear", cheek.round(3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "gear.blend"))
