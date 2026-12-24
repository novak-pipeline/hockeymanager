"""
The new helmet, modelled here from nothing: one shell function (radius by direction, plus two crown ridges, a side
panel, slanted vents, a split line, a rim and screws; read from photos of current helmets) sampled finely for the bake and coarsely for the game, a foam lining, and a clear visor.
  blender -b --factory-startup -P helmet.py -- <head.blend> <out.blend> [picture prefix]
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403
from rig import ramp  # noqa: E402

HEAD, OUT = args()[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
CY, CZ, AX, AF, AB, AT, EX = 5.84, .045, .308, .398, .392, .378, 2.55
# the shell's lower edge by angle from his nose (degrees): over the brow, down before the ear, over it, down to the nape
EDGE = np.array([[0, 5.935], [20, 5.930], [42, 5.915], [56, 5.880], [65, 5.785], [73, 5.742], [81, 5.752], [89, 5.835], [97, 5.865], [106, 5.850], [114, 5.760], [124, 5.690], [145, 5.655], [180, 5.645]])


def smoothstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def edge_y(phi):
    d = np.abs(np.degrees((phi + math.pi) % (2 * math.pi) - math.pi)); k = np.arange(0, 181.)
    e = np.interp(k, EDGE[:, 0], EDGE[:, 1]); pad = np.pad(e, 12, mode="reflect"); g = np.exp(-(np.arange(-12, 13) / 3.6) ** 2); e = np.convolve(pad, g / g.sum(), "valid")
    return np.interp(d, k, e)


def base(q, phi):
    """q: 0 crown, 1 widest, on down the wall. Returns the bare shell and its outward direction."""
    a = np.minimum(q, 1) * math.pi / 2; dy = np.maximum(q - 1, 0) * .5
    h = np.sin(a) ** (2 / EX); y = CY + AT * np.cos(a) ** (2 / EX) - dy
    back = smoothstep(math.radians(95), math.radians(150), np.abs((phi + math.pi) % (2 * math.pi) - math.pi))
    h = h * (1 - (.9 + 2.6 * back) * dy ** 2 / .3)
    sx, cz = np.sin(phi), np.cos(phi); az = np.where(cz > 0, AF, AB)
    r = (np.abs(sx / AX) ** 2.25 + np.abs(cz / az) ** 2.25) ** (-1 / 2.25)
    x, z = r * sx * h, r * cz * h
    n = np.stack([x / AX ** 2, np.where(q < 1, (y - CY) / AT ** 2, .0), z / az ** 2], -1)
    return np.stack([x, y, z + CZ], -1), n / np.linalg.norm(n, axis=-1, keepdims=True)


def q_of(y):
    k = np.linspace(0, 1, 2000); up = CY + AT * np.cos(k * math.pi / 2) ** (2 / EX)
    return np.where(y >= CY, np.interp(-y, -up, k), 1 + (CY - y) / .5)


def slot(u, v, hu, hv, r):
    """Signed distance to a rounded box."""
    a, b = np.abs(u) - hu + r, np.abs(v) - hv + r
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


def sculpt(p, low, q):
    """Height off the bare shell, how dark (vents, the split), at base points p. `low`: distance above the edge."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
    out, dark = np.zeros(x.shape), np.zeros(x.shape)
    s = np.where(z > CZ, 1, -1) * np.minimum(q, 1.6)  # along the crown line, front to back
    top = 1 - smoothstep(.95, 1.05, q)
    # front shell lies over the back one
    split = z - (-.045 + .10 * smoothstep(.10, .30, x) - .05 * smoothstep(5.95, 5.75, y))
    out += .013 * smoothstep(-.003, .003, split); dark += .8 * np.exp(-((split + .004) / .0035) ** 2)
    # two ridges run the crown from brow to back, a flat channel between them; outside each a hard crease falls to the side panel
    w = .098 + .030 * smoothstep(.30, -.10, z) - .028 * smoothstep(-.10, -.34, z); d = x - w
    crown = smoothstep(5.945, 5.990, y)
    out += .019 * crown * smoothstep(-.024, -.006, d) * smoothstep(.034, -.002, d)
    out -= .007 * crown * smoothstep(-.020, -.030, d)
    out -= .012 * smoothstep(.022, .070, d) * smoothstep(.185, .115, d) * smoothstep(5.955, 6.02, y)
    # the side panel: a raised wedge from the brow over the ear, its upper edge climbing to the back
    line = y - (6.030 + .16 * (.12 - z) * (z < .12) - .10 * (z - .12) * (z >= .12))
    out += .015 * smoothstep(.006, -.006, line) * smoothstep(.150, .185, x) * smoothstep(-.31, -.27, z) * smoothstep(.345, .315, z)
    # a second step, low at the brow
    out += .007 * smoothstep(5.985, 5.978, y + .12 * x) * smoothstep(.17, .20, z)
    def vent(d, depth=.022):
        nonlocal out, dark
        out = out - depth * smoothstep(.003, -.004, d) + .0035 * np.exp(-((d - .005) / .004) ** 2); dark = np.maximum(dark, smoothstep(.001, -.003, d))
    # vents: slanted pairs in the side panel, two in the crown channel in front, two behind, one each side of the back
    lean = lambda z0, y0, k: (z - z0 + k * (y - y0), y - y0)
    a, b = lean(.205, 5.985, .9); vent(slot(a, b, .024, .016, .005) + (x < .15))
    a, b = lean(.125, 6.005, .9); vent(slot(a, b, .024, .018, .005) + (x < .15))
    a, b = lean(-.150, 6.020, -.6); vent(slot(a, b, .030, .015, .005) + (x < .15))
    vent(slot(x - .042, z - .250, .012, .026, .005)); vent(slot(x - .046, z + .080, .012, .034, .005)); vent(slot(x - .046, z + .215, .012, .030, .005))
    # the band round his nape, with its adjuster
    nape = smoothstep(-.20, -.235, z) * smoothstep(5.800, 5.792, y)
    out += .008 * nape; out -= .004 * nape * (np.abs(slot(x, y - 5.745, .060, .006, .005)) < .003)
    # rim
    out += .007 * smoothstep(.022, .016, low); out -= .010 * smoothstep(.006, .0, low)
    # screws: visor mount, sides
    for sy, sz in ((5.945, .250), (5.985, -.10), (5.84, -.215)):
        d = np.hypot(y - sy, z - sz) + (x < .12); out += .0045 * smoothstep(.0125, .0105, d) - .004 * smoothstep(.0045, .0030, d); dark = np.maximum(dark, .75 * smoothstep(.0125, .0115, d))
    return out, np.clip(dark, 0, 1)


def shell(rows, cols, name, lining=((.016, .000), (.026, .020), (.034, .075), (.044, .15))):
    """The shell as a round fan from the crown (its picture is a disc), then the foam turned up inside it."""
    phi = np.arange(cols) * 2 * math.pi / cols
    if cols < 200:  # closer together where the edge turns round the ear
        k = np.linspace(0, 2 * math.pi, 4000); d = np.abs(np.degrees((k + math.pi) % (2 * math.pi) - math.pi)); f = 1 + 1.5 * np.exp(-((d - 88) / 34) ** 2); c = np.concatenate([[0], np.cumsum((f[1:] + f[:-1]) / 2)]); phi = np.interp(np.arange(cols) * c[-1] / cols, c, k)
    t = np.arange(1, rows + 1) / rows; t = t ** .92 if cols < 200 else t
    ye = edge_y(phi); qe = q_of(ye); Q = t[:, None] * qe[None]; PH = np.broadcast_to(phi, Q.shape)
    p, n = base(Q, PH); h, dark = sculpt(p, (1 - t[:, None]) * qe[None] * .5, Q)
    if cols < 200:  # the game's shell keeps the broad shape only: vents and lines are in its relief picture
        acc = wgt = 0
        for a in np.linspace(-1.8, 1.8, 9):
            for b in np.linspace(-1.8, 1.8, 9):
                q2 = np.clip(Q + a * qe[None] / rows, 1e-6, qe[None]); w = math.exp(-(a * a + b * b) / 1.6); acc = acc + w * sculpt(base(q2, PH + b * 2 * math.pi / cols)[0], 0 * Q + .03, q2)[0]; wgt += w
        h = acc / wgt
    P = p + n * h[..., None]
    crown, cn = base(np.array([1e-6]), np.array([0.])); ch, cd = sculpt(crown, np.array([1.]), np.array([0.]))
    V = [crown + [[0, ch[0], 0]], P.reshape(-1, 3)]; D = [cd, dark.ravel()]; R = [np.zeros(1), np.repeat(t * .455, cols)]; F0 = [np.zeros(1), np.zeros(rows * cols)]
    for i, (d, up) in enumerate(lining):
        e, en = base(q_of(ye + up), phi); V.append(e - en * d); D.append(np.ones(cols)); R.append(np.full(cols, .455 + .011 * (i + 1))); F0.append(np.ones(cols))
    V, D, R, F0 = (np.concatenate(a) for a in (V, D, R, F0)); m = rows + len(lining); A = np.concatenate([[0], np.tile(phi, m)])
    uv = np.stack([.5 + R * np.sin(A), .5 + R * np.cos(A)], 1)
    F = [(0, 1 + j, 1 + (j + 1) % cols) for j in range(cols)] + [(1 + i * cols + j, 1 + (i + 1) * cols + j, 1 + (i + 1) * cols + (j + 1) % cols, 1 + i * cols + (j + 1) % cols) for i in range(m - 1) for j in range(cols)]
    o = new_mesh(name, V, F, np.concatenate([uv[list(f)] for f in F]))
    for k, a in (("dark", D), ("foam", F0)): o.data.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", a.astype("f4"))
    return o


hel = shell(520, 1500, "helmet_high"); low = shell(26, 92, "helmet_low")
head = grab(HEAD, ["head"])[0]
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bv = BVHTree.FromPolygons(coords(low).tolist(), [tuple(q.vertices) for q in low.data.polygons]); mid = Vector(to_blender((0, 5.85, 0)))
sc = [v.co for v in head.data.vertices if v.co.z > 5.96 and v.co.y > -.25]; print("SCALP points", len(sc), "outside the shell", sum(bv.ray_cast(c, (c - mid).normalized())[0] is None for c in sc))
print("LOW helmet", tris(low))


def visor():
    """A clear sheet off the brow, curved to the temples, its lower corners rounded away."""
    n, m = 26, 6
    V, Q = [], []
    for j in range(m + 1):
        for i in range(n + 1):
            a = math.radians(-66 + 132 * i / n); t = j / m; side = abs(a) / math.radians(66)
            drop = .245 * (1 - side ** 7) ** .5 * (1 - .12 * side ** 2) + .02
            V.append((math.sin(a) * .345, 5.955 - drop * t, .045 + math.cos(a) * .428 - .020 * t * math.cos(a)))
    for j in range(m):
        for i in range(n): q = j * (n + 1) + i; Q.append((q, q + n + 1, q + n + 2, q + 1))
    return new_mesh("visor_low", np.array(V), Q)


vis = visor()
bpy.ops.wm.save_as_mainfile(filepath=OUT)
if len(args()) > 2:
    for o in (hel, low): o.data.materials.append(mat("shell", (.05, .11, .3), .3))
    g = mat("glass", (.8, .9, 1), .05); next(x for x in g.node_tree.nodes if x.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = .15; g.surface_render_method = "BLENDED"
    vis.data.materials.append(g)
    for q in ("high", "low"):
        hel.hide_render, low.hide_render = q == "low", q == "high"
        for n, az, el in (("q", 40, 20), ("s", 90, 5), ("b", 150, 25), ("t", 15, 60)): look(f"{args()[2]}-{q}-{n}.png", (0, 5.85, 0), 4.2, az, el, 100, 700)
