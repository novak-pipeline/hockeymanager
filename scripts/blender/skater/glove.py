"""
The new glove (his left; the right is its mirror), built from our own padded panels to the proportions of real gloves
(docs/SKATER-REWORK.md): three rolls a finger, a knuckle row, a backhand roll, a short cuff, a dark leather palm.
The hold is the game's: the shaft runs through GRIP along AXIS in the hand bone's frame, and stays.
  blender -b --factory-startup -P glove.py -- <out.blend> [picture prefix]
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403
from rig import ramp  # noqa: E402

OUT = args()[0]
GRIP, AXIS = np.array([-.0716, -.5299, -.0094]), np.array([-.0606, .2648, -.9624])
HAND = np.array(JOINTS["hand_L"])
bpy.ops.wm.read_factory_settings(use_empty=True)
# f: down toward the fingertips, p: out of the palm, t: toward the thumb
SHAFT, PC = lambda t: .535 + .275 * t, -GRIP[0]
WRAP = .108  # the middle of a finger's padding, from the middle of the shaft


def block(n, half, bevel, puff=.0, groove=0.):
    """A padded block: a box with round edges, its outer side (+z) swelling a little, a stitched line round that side. n: steps over a flat, over an edge."""
    h = np.array(half, float); V, F = [], []
    def line(k):
        a = (h[k] - bevel) / h[k]; e = 1 - np.cos(np.linspace(0, np.pi / 2, n[1] + 1)); e = a + (1 - a) * np.linspace(0, 1, n[1] + 1)
        return np.concatenate([-e[::-1], np.linspace(-a, a, n[0] + 1)[1:-1], e])
    L = [line(k) for k in range(3)]
    for ax in range(3):
        b, c = (ax + 1) % 3, (ax + 2) % 3
        for s in (1, -1):
            u, v = np.meshgrid(L[b], L[c], indexing="ij"); P = np.zeros((*u.shape, 3)); P[..., ax], P[..., b], P[..., c] = s, u, v
            k0 = sum(len(x) for x in V); nu, nv = u.shape; V.append(P.reshape(-1, 3))
            for i in range(nu - 1):
                for j in range(nv - 1): q = [k0 + i * nv + j, k0 + (i + 1) * nv + j, k0 + (i + 1) * nv + j + 1, k0 + i * nv + j + 1]; F.append(q if s > 0 else q[::-1])
    U = np.concatenate(V); P = U * h; core = np.clip(P, -(h - bevel), h - bevel); d = P - core; ln = np.linalg.norm(d, axis=1, keepdims=True)
    P = core + d / np.maximum(ln, 1e-9) * np.where(ln > 0, bevel, 0)
    # (the flats keep their own height; only edges and corners are turned)
    top = np.clip(U[:, 2], 0, 1); r = np.maximum(np.abs(U[:, 0]), np.abs(U[:, 1])); P[:, 2] += top * puff * (1 - U[:, 0] ** 2) * (1 - U[:, 1] ** 2)
    if groove: m = np.minimum(h[0] * (1 - np.abs(U[:, 0])), h[1] * (1 - np.abs(U[:, 1]))); P[:, 2] -= (U[:, 2] > .99) * groove * np.exp(-((m - .021) / .0028) ** 2)
    # one point where faces meet
    key = np.round(U * 1e5).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    return P[first], [[int(inv[i]) for i in f] for f in F]


PARTS = []  # (name, half sizes along / across / out, bevel, puff, how it is laid on the hand, trim, palm)
def part(half, bevel, puff, lay, trim=0., palm=0., groove=0.): PARTS.append((half, bevel, puff, lay, trim, palm, groove))


def flat(f, p, t):
    """Laid on the back of his hand: x down the hand, y toward the thumb, z out of the back."""
    return lambda q: np.stack([f + q[:, 0], p - q[:, 2], t + q[:, 1]], 1)


def rolled(t, a0, a1, short=0.):
    """A finger's roll: from angle a0 to a1 round the shaft (0 = on the back of the hand); before 0 it runs straight."""
    def lay(q):
        s = (a0 + a1) / 2 * WRAP + q[:, 0]; r = WRAP - short + q[:, 2]; tt = t + q[:, 1]; a = np.maximum(s, 0) / WRAP
        return np.stack([SHAFT(tt) + np.minimum(s, 0) + r * np.sin(a), PC - r * np.cos(a), tt], 1)
    return lay


def cuffed(f, mid, rad):
    """Bent round his wrist: y runs round it, z out."""
    def lay(q):
        a = mid + q[:, 1] / rad; r = rad + q[:, 2] - .10 * (q[:, 0]) * 1.0  # (it opens toward the arm)
        return np.stack([f + q[:, 0], .005 - r * np.cos(a) * .92, r * np.sin(a) * 1.04], 1)
    return lay


def along(a, b, out):
    a, b = np.array(a, float), np.array(b, float); x = (b - a) / np.linalg.norm(b - a); z = np.array(out, float); z -= x * (z @ x); z /= np.linalg.norm(z); y = np.cross(z, x)
    return lambda q: (a + b) / 2 + q[:, :1] * x + q[:, 1:2] * y + q[:, 2:] * z


W = .126  # a finger's room
for i, t in enumerate((1.5 * W, .5 * W, -.5 * W, -1.5 * W)):  # first finger to little
    ln = (1.0, 1.05, 1.0, .92)[i]
    for a0, a1 in ((-1.42 * ln, -.10), (.02, 1.34), (1.46, 2.78 * ln)):
        part(((a1 - a0) / 2 * WRAP + .004, W / 2 - .002, .054), .024, .018, rolled(t, a0, a1), groove=.0)
for a0, a1 in ((-1.36, -.04), (-.04, 1.40), (1.40, 2.60)):  # the glove's body behind the rolls, or the stick shows between them
    part(((a1 - a0) / 2 * WRAP + .006, 2 * W - .016, .036), .016, 0, rolled(0, a0, a1, -.004))
for t in (W, -W): part((.058, W - .004, .056), .030, .012, flat(.318, -.044, t), groove=.004)  # knuckles
part((.050, 2 * W - .002, .058), .032, .012, flat(.204, -.046, 0), trim=1, groove=.004)  # backhand
for mid, w in ((0, .165), (1.52, .105), (-1.52, .105)): part((.098, w, .024), .020, .008, cuffed(.040, mid, .182), trim=1, groove=.004)
part((.080, .150, .018), .014, 0, cuffed(.030, math.pi, .170), palm=1)  # the strap under his wrist
part((.215, 2 * W - .030, .046), .030, 0, flat(.300, -.012, 0))  # the hand inside
part((.165, 2 * W - .040, .014), .012, 0, lambda q: np.stack([.330 + q[:, 0], .026 + q[:, 2], q[:, 1]], 1), palm=1)  # palm leather
part((.105, .060, .054), .034, .006, along((.135, .010, .185), (.300, .045, .245), (0, -.3, 1)))  # heel of the thumb
part((.078, .056, .054), .034, .010, along((.290, .050, .258), (.420, .100, .262), (0, -.35, 1)))
part((.080, .054, .050), .034, .010, along((.425, .118, .246), (.488, .176, .108), (-.4, .9, .5)))


def build(name, n):
    V, F, at = [], [], {k: [] for k in ("trim", "palm", "tape", "part")}
    for i, (half, bevel, puff, lay, trim, palm, groove) in enumerate(PARTS):
        P, Q = block(n, half, bevel, puff, groove if n[0] > 4 else 0); G = lay(P)
        k0 = sum(len(v) for v in V); V.append(HAND + np.stack([-G[:, 1], -G[:, 0], G[:, 2]], 1))
        a, b, c = (V[-1][Q[0][k]] for k in (0, 1, 2)); mid = V[-1].mean(0)
        if np.cross(b - a, c - a) @ (a - mid) < 0: Q = [q[::-1] for q in Q]
        F += [[k0 + j for j in q] for q in Q]
        for k, v in (("trim", trim), ("palm", palm), ("tape", 0), ("part", i)): at[k].append(np.full(len(P), v, "f4"))
    o = new_mesh(name, np.concatenate(V), F)
    for k, v in at.items(): o.data.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", np.concatenate(v))
    return o


o, low = build("glove_high", (22, 8)), build("glove_low", (2, 1))
P = to_game(coords(low)); print("LOW glove", tris(low), "high", tris(o), "box", (P.min(0) - HAND).round(3), (P.max(0) - HAND).round(3))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
if len(args()) > 1:
    for x in (o, low):
        tr = np.empty(len(x.data.vertices), "f4"); x.data.attributes["trim"].data.foreach_get("value", tr); pa = np.empty(len(tr), "f4"); x.data.attributes["palm"].data.foreach_get("value", pa)
        for m in (mat("black", (.035, .036, .04), .5), mat("trim", (.6, .6, .6), .45), mat("palm", (.075, .072, .07), .8)): x.data.materials.append(m)
        for q in x.data.polygons: q.material_index = 1 if tr[q.vertices[0]] > .5 else 2 if pa[q.vertices[0]] > .5 else 0
    bpy.ops.mesh.primitive_cylinder_add(radius=.043, depth=2.2, vertices=20)
    s = bpy.context.object
    from mathutils import Vector
    s.location = Vector(to_blender(HAND + GRIP)); s.rotation_euler = Vector(to_blender(AXIS)).to_track_quat("Z", "Y").to_euler(); s.data.materials.append(mat("stick", (.6, .5, .3), .5))
    for q in ("high", "low"):
        o.hide_render, low.hide_render = q == "low", q == "high"
        for n, az, el in (("out", 90, 5), ("in", -90, 5), ("front", 0, 5), ("under", 60, -50)): look(f"{args()[1]}-{q}-{n}.png", HAND + [0, -.30, 0], 4.2, az, el, 110, 700)
