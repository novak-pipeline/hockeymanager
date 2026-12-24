"""
Head, helmet, visor, gloves and skates of the new skater on one sheet: unwraps the game meshes, paints the dense ones by
place, and bakes colour, what the club colours, shine and relief.
  blender -b --factory-startup -P gear.py -- <folder with head/helmet/glove/skate.blend> <out folder> [size]
Writes gear.npz (mesh, weights, uv) and gear_d.png (colour), gear_n.png (relief), gear_m.png (R helmet, on the glove its fingers and thumb; G trim, B skin),
gear_r.png (R open to light, G rough, B metal); and the six men's skins, three across and two up: face_d.png (colour),
face_m.png (R hair, G rough, B helmet padding).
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
BROWS = ["eyebrow001", "eyebrow008", "eyebrow009", "eyebrow012", "eyebrow001", "eyebrow012"]
got = {o.name: o for o in grab(os.path.join(SRC, "head.blend"), ["head", "low-poly", "eyelashes01", *set(BROWS)])}
head = got["head"]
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
# the slit between his lips is closed a little way in, or the collar behind shows through it
slit = bm.faces.layers.int.new("slit"); dl = bm.verts.layers.deform.active; ul = bm.loops.layers.uv.active
rim = [e for e in bm.edges if len(e.link_faces) == 1 and all(5.50 < w.co.z < 5.72 and abs(w.co.x) < .16 and -w.co.y > .20 for w in e.verts)]
skin_uv = {w: w.link_loops[0][ul].uv.copy() for e in rim for w in e.verts}
grown = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]; inner = [w for w in grown if isinstance(w, bmesh.types.BMVert)]
from_ = {w: min(skin_uv, key=lambda o: (o.co - w.co).length) for w in inner}
for w in inner: w.co.y += .012
new = [f for f in grown if isinstance(f, bmesh.types.BMFace)] + bmesh.ops.holes_fill(bm, edges=[e for e in grown if isinstance(e, bmesh.types.BMEdge) and len(e.link_faces) == 1], sides=0)["faces"]
for f in new:
    f.smooth = True; f[slit] = 1
    for l in f.loops: l[ul].uv = skin_uv[from_.get(l.vert, l.vert)]
print("LIPS closed", len(rim), "edges", len(new), "faces")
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
dark = head.data.attributes["slit"].data; crown = int(np.argmax(P[vi][:, 1]))
for p, s0 in zip(head.data.polygons, start):  # (between the lips: the black of the helmet's padding)
    if dark[p.index].value: U[s0:s0 + len(p.vertices)] = U[crown]; V[s0:s0 + len(p.vertices)] = V[crown] - .02
r = RECT["head"]; pad = .012
U = r[0] + (r[2] - r[0]) * (pad + (1 - 2 * pad) * (U + 1) / 2 / 1.05); V = r[1] + (r[3] - r[1]) * (pad + (1 - 2 * pad) * V)
uv2.data.foreach_set("uv", np.stack([U, V], 1).ravel())
print("HEAD", tris(head))

# the eyes: MPFB's, a ball each, both on one picture
EYE = np.array([.099, 5.787, .3065])
UP = math.radians(9)  # (he skates with his head bowed: his eyes look up from it, at the play)
def eyeball():
    o = got["low-poly"]; p = to_game(coords(o)); s = np.sign(p[:, 0]); mid = {k: (p[s == k].min(0) + p[s == k].max(0)) / 2 for k in (1, -1)}
    c = np.array([mid[k] for k in s]); d = p - c; ca, sa = math.cos(UP), math.sin(UP)
    set_coords(o, to_blender(c + np.stack([d[:, 0], d[:, 1] * ca + d[:, 2] * sa, d[:, 2] * ca - d[:, 1] * sa], 1)))
    layer = o.data.uv_layers[0]; layer.name = "UVMap"; a = np.empty(len(o.data.loops) * 2); layer.data.foreach_get("uv", a); a = a.reshape(-1, 2)
    li = np.empty(len(o.data.loops), int); o.data.loops.foreach_get("vertex_index", li); e = np.array(RECT["eye"])
    for k in (1, -1): m = s[li] == k; a[m] = (a[m] - EYE_AT[int(a[m][:, 0].mean() > .5)]) / EYE_WIDE * .96 + .5
    layer.data.foreach_set("uv", (e[:2] + a * (e[2:] - e[:2])).ravel())
    for q in o.data.polygons: q.use_smooth = True
    return o
# (the two irises on MPFB's eye picture, v up, and how much of it one eye takes)
EYE_AT, EYE_WIDE = np.array([[.293, .306], [.703, .708]]), .60
eyes = [eyeball()]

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
def apart(o, d):
    """The glove's panels, moved apart (d = 1) or back (-1): one must not catch its neighbour's paint."""
    k = np.empty(len(o.data.vertices), "f4"); o.data.attributes["part"].data.foreach_get("value", k); set_coords(o, coords(o) + d * np.stack([np.zeros(len(k)), k * 1., np.zeros(len(k))], 1))
apart(glo_l, 1)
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

gv = {k: np.empty(len(glo_h.data.vertices), "f4") for k in ("trim", "palm", "tape")}
for k in gv: glo_h.data.attributes[k].data.foreach_get("value", gv[k])
shell = np.clip(1 - gv["palm"] - gv["trim"], 0, 1); gc = mixc((.80, .80, .80), (.055, .054, .054), gv["palm"]); gc = mixc(gc, (.012, .012, .013), gv["tape"])
paint(glo_h, gc, np.stack([shell, gv["trim"], 0 * shell], 1), .46 + .26 * gv["palm"] + .3 * gv["tape"], 0)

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
print("PAINTED", "lace share", lace[reg].mean().round(2))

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
def bake(high, low, cage, ray, only=("col", "mask", "orm", "n", "ao")):
    high.data.materials.clear(); high.data.materials.append(em); low.data.materials.clear(); low.data.materials.append(tgt)
    for o in bpy.data.objects: o.hide_render = o not in (high, low)
    bpy.ops.object.select_all(action="DESELECT"); high.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    for k in only:
        ti.image = IM[k]; S.cycles.samples = 24 if k == "ao" else 1
        if k in ("col", "mask", "orm"): at.attribute_name = k
        bpy.ops.object.bake(type={"n": "NORMAL", "ao": "AO"}.get(k, "EMIT"), use_selected_to_active=True, cage_extrusion=cage, max_ray_distance=ray, margin=6, use_clear=False)
        print("BAKED", low.name, tris(low))
bake(hel_h, hel_l, .012, .03); apart(glo_h, 1); bake(glo_h, glo_l, .026, .060, ("col", "mask", "orm", "n")); apart(glo_h, -1); apart(glo_l, -1); bake(glo_h, glo_l, .002, .02, ("ao",)); bake(b, sk["boot_low"], .014, .035)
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
SKINS = os.path.join(os.path.expanduser("~"), "AppData/Roaming/Blender Foundation/Blender/5.1/extensions/.user/blender_org/mpfb/data/skins")
PAINTED = np.array([.871, .494, .328])  # newSkater.ts PAINTED_SKIN: every man's cheek, before his own tone goes on
ax = np.abs(q[:, 0]); front = ramp(.02, .16, q[:, 2])
s_uv = suv[hit][:, :2]


def picture(path):
    im = bpy.data.images.load(path); w, h = im.size; a = np.empty(w * h * 4, "f4"); im.pixels.foreach_get(a); a = a.reshape(h, w, 4).astype(float)
    a[..., :3] = np.where(a[..., :3] <= .04045, a[..., :3] / 12.92, ((a[..., :3] + .055) / 1.055) ** 2.4)
    return a


def at(a, uv):
    h, w = a.shape[:2]; x, y = np.clip(uv[:, 0] * w - .5, 0, w - 1.001), np.clip(uv[:, 1] * h - .5, 0, h - 1.001); i, j = x.astype(int), y.astype(int); tx, ty = (x - i)[:, None], (y - j)[:, None]
    return (a[j, i] * (1 - tx) + a[j, i + 1] * tx) * (1 - ty) + (a[j + 1, i] * (1 - tx) + a[j + 1, i + 1] * tx) * ty


def laid(o, png, reach):
    """MPFB's brow or lash cards laid down on the skin they stand on: how much of each texel is hair."""
    me = o.data; me.calc_loop_triangles(); p = to_game(coords(o)); T = np.array([t.vertices[:] for t in me.loop_triangles]); L = np.array([t.loops[:] for t in me.loop_triangles])
    uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    t = BVHTree.FromPolygons(p.tolist(), T.tolist()); lo, hi = p.min(0) - reach, p.max(0) + reach
    hair = np.zeros(len(q)); spot, where_ = [], []
    for i in np.nonzero(((q > lo) & (q < hi)).all(1))[0]:
        c, _, f, d = t.find_nearest(Vector(q[i]), reach)
        if f is None: continue
        a, b, c_ = p[T[f]]; n_ = np.cross(b - a, c_ - a); n_ /= max(np.linalg.norm(n_), 1e-12); off_ = q[i] - np.array(c)
        if d > 1e-4 and abs(off_ @ n_) < .97 * d: continue  # (past the card's edge: bare skin)
        v0, v1, v2 = b - a, c_ - a, np.array(c) - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; k = d00 * d11 - d01 * d01
        if k < 1e-16: continue
        v = (d11 * d20 - d01 * d21) / k; w = (d00 * d21 - d01 * d20) / k; spot.append((1 - v - w) * uv[L[f, 0]] + v * uv[L[f, 1]] + w * uv[L[f, 2]]); where_.append(i)
    if spot: hair[where_] = at(png[..., 3:], np.array(spot))[:, 0]
    return hair


grain = noise(q, 420)
mouth = ramp(.15, .6, lip)
USER = os.path.dirname(SKINS)
# under today's helmet: dark padding, so its vents show no bare skin (its lower edge by angle from his nose)
round_ = np.degrees(np.arctan2(ax, q[:, 2] - .05)); line = np.interp(round_, [0, 26, 38, 60, 100, 140, 180], [5.925, 5.925, 5.945, 5.905, 5.89, 5.80, 5.74]); padded = ramp(line, line + .012, q[:, 1])
lash = laid(got["eyelashes01"], picture(os.path.join(USER, "eyelashes/eyelashes01/eyelashes01.png")), .006)
scalp = np.maximum(ramp(5.955, 5.985, q[:, 1]), ramp(.07, .02, q[:, 2] + .05 * noise(q, 40)) * ramp(5.50, 5.60, q[:, 1]) * (1 - ramp(.262, .275, ax) * (q[:, 1] < 5.83) * (q[:, 2] > -.06)))
scalp *= .62 + .38 * noise(q * [2.6, .55, 1], 330)
# where a beard grows: below a soft line from the sideburn to the corner of the mouth, off the lips, down to the throat
edge_ = np.interp(ax, [0, .055, .10, .17, .24], [5.60, 5.60, 5.61, 5.655, 5.76]) + .03 * (noise(q, 60) - .5)
jaw = ramp(edge_ + .045, edge_ - .050, q[:, 1]) * ramp(5.38, 5.52, q[:, 1]) * ramp(-.02, .12, q[:, 2]) * (1 - ramp(.262, .285, ax))
tache = np.exp(-(ax / .075) ** 4 - ((q[:, 1] - 5.628 + .10 * ax) / .022) ** 2) * (q[:, 2] > .30)
chin = np.exp(-(ax / .075) ** 2 - ((q[:, 1] - 5.515) / .045) ** 2) * (q[:, 2] > .15)

# six men: a CC0 skin each, MPFB brows (how dense), and what he shaves (jaw, moustache, chin)
MEN = [("young_caucasian_male", .92, (.16, .12, .18)), ("young_caucasian_male2", .85, (0, 0, 0)), ("middleage_caucasian_male", .9, (.34, .36, .40)),
       ("young_african_male", .95, (.10, .22, .30)), ("middleage_african_male", .95, (.30, .38, .46)), ("young_asian_male", .95, (0, .08, .06))]
CELL = SIZE // 2; r0, c0 = int(RECT["head"][1] * SIZE), int(RECT["head"][0] * SIZE)
sheet, marks = np.zeros((CELL * 2, CELL * 3, 3)), np.zeros((CELL * 2, CELL * 3, 3))
ck = (np.abs(ax - .13) < .03) & (np.abs(q[:, 1] - 5.68) < .03) & (q[:, 2] > .2)
for k_, (name, dense, (jaw_, tache_, chin_)) in enumerate(MEN):
    d = os.path.join(SKINS, name); c = at(picture(os.path.join(d, next(f for f in os.listdir(d) if "diffuse" in f and f.endswith(".png"))))[..., :3], s_uv)
    # the picture's own detail, against his own cheek; only its redness is eased, more on the lips
    c = c / c[ck].mean(0); lum = c @ [.3, .5, .2]; sk_ = PAINTED * lum[:, None] ** .9 * (c / lum[:, None]) ** (.72 - .30 * mouth)[:, None]
    brow = dense * laid(got[BROWS[k_]], picture(os.path.join(USER, "eyebrows", BROWS[k_], BROWS[k_] + ".png")), .022) ** .65
    beard = np.maximum.reduce([jaw * jaw_, tache * tache_, chin * chin_]) * (1 - ramp(.05, .4, lip)) * (.70 + .60 * (grain - .2))
    hair = np.clip(np.maximum.reduce([scalp, brow, lash * np.where(q[:, 1] > EYE[1], .95, .25), beard]), 0, .97)
    y_, x_ = np.nonzero(hit); y_, x_ = np.clip(y_ - r0, 0, CELL - 1) + CELL * (k_ // 3), np.clip(x_ - c0, 0, CELL - 1) + CELL * (k_ % 3)
    sheet[y_, x_] = sk_
    shine = .52 - .07 * np.exp(-(ax / .035) ** 2) * front - .05 * np.exp(-((q[:, 1] - 5.90) / .04) ** 2) * front - .10 * mouth + .20 * hair + .05 * (grain - .5)
    marks[y_, x_] = np.stack([hair, np.clip(shine, .25, 1), padded], 1)
    print("MAN", k_, name, BROWS[k_], "brow", (brow > .3).sum(), "lash", (lash > .3).sum(), "lum", np.percentile(lum[front > .9], [2, 50, 98]).round(2))
    if k_ == 0: cheek = sk_[ck].mean(0)
px["col"][hit] = PAINTED; px["mask"][hit] = (0, 0, 1); px["orm"][hit] = (0, .5, 0)
# pores stand off the skin a little (the same for all: the finest detail)
H = np.zeros((SIZE, SIZE)); H[hit] = .0008 * grain + .0016 * scalp * noise(q * [2.6, .55, 1], 330)
gx, gy = np.gradient(H, axis=1), np.gradient(H, axis=0); k = 1 / (1.35 / (SIZE * .5))
nn = np.stack([-gx * k, -gy * k, np.ones_like(H)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
px["n"][hit] = (nn * .5 + .5)[hit]
socket = np.exp(-((ax - .099) ** 2 / .0035 + (q[:, 1] - 5.80) ** 2 / .0011)) * (q[:, 2] > .2)
AO = np.ones((SIZE, SIZE))
# (shut in under the helmet, a little in the sockets, under the jaw)
AO[hit] = np.clip(1 - .45 * ramp(5.88, 5.97, q[:, 1]) - .5 * ramp(5.47, 5.33, q[:, 1]) - .10 * socket, .15, 1)
px["ao"][hit] = AO[hit][:, None]

# the eye: MPFB's blue one (the game swaps the blue for his own colour)
e = [int(v * SIZE) for v in RECT["eye"]]; Y, X = np.mgrid[e[1]:e[3], e[0]:e[2]]
u, v = ((X + .5) / SIZE - RECT["eye"][0]) / .1 - .5, ((Y + .5) / SIZE - RECT["eye"][1]) / .1 - .5
c = at(picture(os.path.join(USER, "eyes/materials/blue_eye.png"))[..., :3], (np.stack([u, v], -1).reshape(-1, 2) / .96 * EYE_WIDE + EYE_AT[0])).reshape(*u.shape, 3)
c *= (1 - .22 * ramp(.10, .26, v))[..., None]  # the lid's shade
sl = (slice(e[1], e[3]), slice(e[0], e[2]))
px["col"][sl] = c; px["mask"][sl] = 0; px["orm"][sl] = (0, .08, 0); px["n"][sl] = (.5, .5, 1); px["ao"][sl] = 1
e = [int(v * SIZE) for v in RECT["boot2"]]; sl = (slice(e[1], e[3]), slice(e[0], e[2])); px["col"][sl] = .03; px["mask"][sl] = 0; px["orm"][sl] = (0, .85, 0); px["n"][sl] = (.5, .5, 1); px["ao"][sl] = .8  # the sleeve on his forearm
px["col"][e[1]:e[1] + SIZE // 40, e[0]:e[2]] = .9; px["orm"][e[1]:e[1] + SIZE // 40, e[0]:e[2]] = (0, .12, 0)  # the visor's cut edge
e = [int(v * SIZE) for v in RECT["strap"]]; sl = (slice(e[1], e[3]), slice(e[0], e[2]))
Y, X = np.mgrid[sl]; px["col"][sl] = .035; px["mask"][sl] = 0; px["orm"][sl] = (0, .7, 0); px["ao"][sl] = .9
px["n"][sl] = np.stack([np.full(Y.shape, .5), .5 + .10 * np.sin(Y * 1.6), np.ones(Y.shape)], -1)

# ── out ──
def save(name, a, srgb=False):
    a = np.clip(a, 0, 1); h_, w_ = a.shape[:2]
    if srgb: a = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
    im = bpy.data.images.new(name, w_, h_, is_data=True); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.concatenate([a, np.ones((h_, w_, 1))], -1).astype("f4").ravel()); im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()
save("face_d", sheet, True); save("face_m", marks)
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
take(head, neck); [take(o, one("head")) for o in eyes]; take(hel_l, one("head"), "helmet"); take(strap, neck)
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
