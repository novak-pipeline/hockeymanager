"""
Fits the skater model Max bought to our skeleton and our kit sheet (docs/SKATER-REWORK.md). The model and everything made
here stay in git-ignored folders; only this script is shared.
  blender -b --factory-startup -P bought.py -- <model.glb> <its textures> <our gear.npz and maps> <out folder> <poses.json>
Uses its head, sweater, breezers, socks and helmet; gloves and skates are ours (gear.py). Its own colours are never used:
the clubs' kits are painted by the game, and its helmet is painted flat, which also takes the marks off it.
"""
import heapq
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import args, to_game  # noqa: E402
from pack import wrists, write  # noqa: E402
from rig import *  # noqa: E402,F403
from sleeve import read_poses, shape, unlike  # noqa: E402

GLB, TEX, GEAR, OUT = args()[:4]
opt = lambda k, d: next((float(a.split("=")[1]) for a in args() if a.startswith(f"--{k}=")), d)
SIZE = 2048
K, DZ = 3.45, opt("dz", .06)  # their metres to our feet: elbow, knee and crown then lie on ours
OUT45 = np.radians(45)
norm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)

# ── read it: welded points, triangles, their uv, their weights on our bones ──
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
TO = {"Root": "hips", "Hips": "hips", "Spine": "spine", "Chest": "chest", "UpperChest": "chest", "Neck": "neck", "Head": "head"}
def ours(n):
    if n in TO: return TO[n]
    s, n = ("_L", n[4:]) if n.startswith("Left") else ("_R", n[5:])
    for k, v in (("Shoulder", "shoulder"), ("UpperArm", "upperarm"), ("LowerArm", "forearm"), ("UpperLeg", "thigh"), ("LowerLeg", "shin"), ("Foot", "foot"), ("Toes", "foot")):
        if n.startswith(k): return v + s
    return "hand" + s
def read(name):
    o = bpy.data.objects[name]; me = o.data; me.calc_loop_triangles()
    p = to_game(np.array([o.matrix_world @ v.co for v in me.vertices])) * K + [0, 0, DZ]
    key = {}; ids = np.array([key.setdefault(tuple(np.round(q, 4)), len(key)) for q in p])
    P = np.zeros((len(key), 3)); P[ids] = p
    W = np.zeros((len(key), len(BONES))); gn = [B[ours(g.name)] for g in o.vertex_groups]
    for v, i in zip(me.vertices, ids):
        w = np.zeros(len(BONES))
        for g in v.groups: w[gn[g.group]] += g.weight
        W[i] = w / max(w.sum(), 1e-9)
    uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    F = ids[np.array([t.vertices[:] for t in me.loop_triangles])]; U = uv[np.array([t.loops[:] for t in me.loop_triangles])]
    mats = [m.name for m in me.materials]; M = np.array([mats[t.material_index] for t in me.loop_triangles])
    ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])
    return P, F[ok], U[ok], W, M[ok]
def picture(name):  # rows run up, 0..1 as stored
    im = bpy.data.images.load(os.path.join(TEX, name)); im.colorspace_settings.name = "Non-Color"; w, h = im.size; a = np.empty(w * h * 4, "f4"); im.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., :3].astype(float)
def sample(a, uv): h, w = a.shape[:2]; return a[np.clip((uv[..., 1] % 1 * h).astype(int), 0, h - 1), np.clip((uv[..., 0] % 1 * w).astype(int), 0, w - 1)]
def half(a, n):
    while a.shape[0] > n: a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    return a
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
def blur(a, px):
    fy, fx = np.fft.fftfreq(a.shape[0]), np.fft.rfftfreq(a.shape[1]); g = np.exp(-2 * (np.pi * px) ** 2 * (fy[:, None] ** 2 + fx[None] ** 2))
    return np.stack([np.fft.irfft2(np.fft.rfft2(a[..., c]) * g, a.shape[:2]) for c in range(a.shape[2])], -1)
def pieces(F, n):
    up = np.arange(n)
    while True:
        m = up[F].min(1); new = up.copy(); np.minimum.at(new, F.ravel(), np.repeat(m, 3)); new = new[new]
        if (new == up).all(): return up
        up = new
def edge_faces(F):
    d = {}
    for f, t in enumerate(F):
        for i in range(3): d.setdefault((min(t[i], t[(i + 1) % 3]), max(t[i], t[(i + 1) % 3])), []).append(f)
    return d
def loops(F):
    """Open edges, joined into rings."""
    nb = {}
    for (a, b), f in edge_faces(F).items():
        if len(f) == 1: nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
    out, seen = [], set()
    for s in nb:
        if s in seen: continue
        r, c = [s], s; seen.add(s)
        while True:
            n = next((x for x in nb[c] if x not in seen), None)
            if n is None: break
            seen.add(n); r.append(n); c = n
        out.append(np.array(r))
    return out

def closed(F, rings, most):
    """Their meshes have a few holes that show the ice behind him: each is closed with a fan."""
    for r in rings:
        if len(r) > most or len(r) < 3: continue
        new = np.array([[r[0], r[i], r[i + 1]] for i in range(1, len(r) - 1)]); f0 = next(f for f in F if r[0] in f and r[1] in f)
        if (list(f0).index(r[1]) - list(f0).index(r[0])) % 3 == 1: new = new[:, ::-1]
        F = np.r_[F, new]; print("  closed a hole of", len(r))
    return F

# ── the pose they stand in, in our bones: arms swung half down first, by angle, so the shoulder keeps its size ──
def between(a, b):
    a, b = norm(np.array(a, float)), norm(np.array(b, float)); return np.r_[np.cross(a, b), 1 + a @ b]
def mul(p, q): return np.r_[p[3] * q[:3] + q[3] * p[:3] + np.cross(p[:3], q[:3]), p[3] * q[3] - p[:3] @ q[:3]]
inv = lambda q: q * [-1, -1, -1, 1]
yaw = lambda d: np.array([0, np.sin(np.radians(d) / 2), 0, np.cos(np.radians(d) / 2)])
HIP, KNEE, ANKLE = (np.array(p) * K for p in ((.12, .961, .002), (.184, .564, .064), (.228, .158, -.038)))
TURN = 13
qt = mul(between((0, -1, 0), KNEE - HIP), yaw(TURN * .5)); qs = mul(between((0, -1, 0), ANKLE - KNEE), yaw(TURN))
qt, qs = norm(qt), norm(qs)
STAND = {"thigh": qt, "shin": mul(inv(qt), qs), "foot": mul(inv(qs), yaw(TURN)), "upperarm": (0, 0, np.sin(OUT45 / 2), np.cos(OUT45 / 2))}
MB = matrices(STAND)
PIV = J["upperarm_L"]
def swing(P, a):
    """a: how much of the arm's turn each point takes."""
    s = np.sign(P[:, 0]); x = np.abs(P[:, 0]); x = np.where(x > 1.545, 1.545 + (x - 1.545) * 1.12, x)
    z = P[:, 2] + (.29 - DZ) * ramp(.35, 1.35, x) * a
    t = -(np.pi / 2 - OUT45) * a; dx, dy = x - PIV[0], P[:, 1] - PIV[1]
    return np.stack([s * (PIV[0] + dx * np.cos(t) - dy * np.sin(t)), PIV[1] + dx * np.sin(t) + dy * np.cos(t), z], 1)

def finer(P, F, W, N, attrs, k=.6, pick=None):
    """Each triangle in four, the new points lifted onto the curve their neighbours make (Phong)."""
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); a, b = E.T; m = (P[a] + P[b]) / 2
    pa = m - ((m - P[a]) * N[a]).sum(1, keepdims=True) * N[a]; pb = m - ((m - P[b]) * N[b]).sum(1, keepdims=True) * N[b]
    P2 = np.r_[P, m * (1 - k) + (pa + pb) / 2 * k]; W2 = np.r_[W, (W[a] + W[b]) / 2]
    at = {(int(x), int(y)): len(P) + i for i, (x, y) in enumerate(E)}; mid = lambda x, y: np.array([at[(min(i, j), max(i, j))] for i, j in zip(x.tolist(), y.tolist())])
    ab, bc, ca = mid(F[:, 0], F[:, 1]), mid(F[:, 1], F[:, 2]), mid(F[:, 2], F[:, 0])
    F2 = np.concatenate([np.stack(t, 1) for t in ((F[:, 0], ab, ca), (ab, F[:, 1], bc), (ca, bc, F[:, 2]), (ab, bc, ca))])
    out = []
    for A in attrs: x, y, z = A[:, 0], A[:, 1], A[:, 2]; o, p, q = (x + y) / 2, (y + z) / 2, (z + x) / 2; out.append(np.concatenate([np.stack(t, 1) for t in ((x, o, q), (o, y, p), (q, p, z), (o, p, q))]))
    return P2, F2, W2, out
def rest(Q, W, F):
    """Bound to our bones where it stands; its normals too."""
    n = vertex_normals(Q, F); A = np.einsum("vb,bij->vij", W, MB)[:, :, :3]
    return unskin(Q, W, MB), norm(np.einsum("vji,vj->vi", A, n))

PARTS, SHEET = [], []
def emit(group, P, N, W, F, U, sheet=None):
    PARTS.append((group, P[F.ravel()], N[F.ravel()], U.reshape(-1, 2), W[F.ravel()]))
    if sheet is not None: SHEET.append((U, sheet[F]))
def shade(H, F, others=(), reach=.45, rays=40):
    trees = [BVHTree.FromPolygons(v.tolist(), f_.tolist()) for v, f_ in ((H, F), *others)]
    n = vertex_normals(H, F); k = np.arange(rays) + .5; z, a = 1 - 2 * k / rays, k * np.pi * (1 + 5 ** .5)
    D = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1); out = np.zeros(len(H))
    for i in range(len(H)):
        c = D @ n[i]; s = t = 0.
        for d, w in zip(D[c > .1], c[c > .1]):
            hit = min((h[3] for h in (tr.ray_cast(Vector(H[i] + n[i] * .012), Vector(d), reach) for tr in trees) if h[0] is not None), default=reach); s += w * (hit / reach) ** .7; t += w
        out[i] = s / max(t, 1e-9)
    return smooth(out[:, None], edges_of(F), 1, .5)[:, 0]
def raster(U, V, size=SIZE, img=None):
    img = np.ones((size, size)) if img is None else img
    for q, v in zip(U.reshape(-1, 3, 2) * size - .5, V.reshape(-1, 3)):
        lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 2, size)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(d) < 1e-9: continue
        a = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / d; b = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / d
        ok = (a > -.1) & (b > -.1) & (a + b < 1.1); img[Y[ok], X[ok]] = (a * v[0] + b * v[1] + (1 - a - b) * v[2])[ok]
    return img

# ── the sweater ──
P, F, U0, W, _ = read("JERSEY")
Fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); Fc = P[F].mean(1)
spots = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 1], [1, 3, 3], [3, 1, 3]], float); spots /= spots.sum(1, keepdims=True)
c = sample(picture("JERSEY BASE.png"), np.einsum("kc,fcd->fkd", spots, U0))
marked = (((c[..., 0] > .55) & (c[..., 0] > c[..., 2])) | (c.min(-1) > .55)).mean(1)  # red or white in its picture: near his neck, the collar band
by_neck = (np.abs(Fc[:, 0]) < .60) & (Fc[:, 1] > 4.75); at_ = np.nonzero(by_neck)[0]
twin = at_[((Fc[at_][:, None] * [-1, 1, 1] - Fc[at_][None]) ** 2).sum(-1).argmin(1)]
band = np.zeros(len(F), bool); band[at_] = marked[at_] + marked[twin] > .9
for _ in range(2):  # (a triangle the band all but closes round is the band's)
    next_ = np.zeros(len(F)); 
    for fs in edge_faces(F).values():
        for a in fs: next_[a] += any(band[b] for b in fs if b != a)
    more = by_neck & ~band & (next_ >= 2); print("  band takes", more.sum(), Fc[more].round(2).tolist()[:8]); band |= more
isle = pieces(F[~band], len(P)); n_ = np.bincount(isle[F[~band][:, 0]]); big, shirt = np.argsort(-n_)[:2]
band |= (isle[F[:, 0]] != big) & (isle[F[:, 0]] != shirt); print("  pieces", np.sort(n_)[::-1][:6])  # (scraps between the two are the band's)
inner = ~band & (isle[F[:, 0]] != big)
low, cuffx = P[:, 1].min(), np.abs(P[:, 0]).max()
lining = ~band & ~inner & (((Fc[:, 1] < low + .12) & (Fn[:, 0] * Fc[:, 0] + Fn[:, 2] * (Fc[:, 2] - DZ) < 0)) | ((np.abs(Fc[:, 0]) > cuffx - .12) & (Fn[:, 1] * (Fc[:, 1] - 5.02) + Fn[:, 2] * (Fc[:, 2] - DZ + .27) < 0)))
sort = band * 1 + inner * 2 + lining * 3
P, F, W, (sort,) = finer(P, F, W, vertex_normals(P, F), (np.repeat(sort[:, None, None], 3, 1),)); sort = sort[:, 0, 0]
band, inner, lining = sort == 1, sort == 2, sort == 3; cloth = sort == 0
print("SWEATER cloth", cloth.sum(), "band", band.sum(), "inner", inner.sum(), "lining", lining.sum())
HIS = P.copy(), F.copy(), U0  # (whole.py: his own points and uv, and which of these four-to-one triangles is which)
C = F[cloth]; L = sorted(loops(C), key=lambda r: -len(r)); 

hem = next(r for r in L if P[r][:, 1].max() < low + .3); neck = next(r for r in L if np.abs(P[r][:, 0]).max() < .6 and P[r][:, 1].min() > 4.8)
cuff = {int(np.sign(P[r][:, 0].mean())): r for r in L if np.abs(P[r][:, 0]).min() > cuffx - .3}
C = closed(C, L, 10)

# cut along the sides and under the arms, laid flat on the kit sheet with every edge pinned to its place there
ARM, HOLE = (.345, .655), opt("hole", .122); BACK_HEM, FRONT_HEM, CUFF = .162, .845, .380
HEM_DIP = np.array([[0, 0], [.027, .003], [.044, .0065], [.058, .0108], [.08, .0195], [.106, .0265], [.136, .0245], [.167, .013]])
dip = lambda du: np.interp(du, HEM_DIP[:, 0], HEM_DIP[:, 1])
E = np.unique(np.sort(np.concatenate([C[:, [0, 1]], C[:, [1, 2]], C[:, [2, 0]]]), 1), axis=0)
nb = {}
for a, b in E: nb.setdefault(int(a), []).append(int(b)); nb.setdefault(int(b), []).append(int(a))
PIT_Y = 4.52
def off(p):  # how far a point is from where a tailor would sew: the side seam a little forward at the hem, then under the arm
    x, y, z = abs(p[0]), p[1], p[2] - DZ
    if x > .98: return abs(z + .27) + max(0, y - 4.72) * 2
    return abs(z - np.interp(y, [3.2, 4.0, 4.5], [.17, .08, -.10])) + max(0, .62 - x) * 3
def path(a, b):
    best, came, todo = {a: 0}, {}, [(0, a)]
    while todo:
        d, v = heapq.heappop(todo)
        if v == b: break
        if d > best[v]: continue
        for w in nb[v]:
            c_ = d + np.linalg.norm(P[v] - P[w]) * (1 + 14 * (off(P[v]) + off(P[w])) / 2)
            if c_ < best.get(w, 1e9): best[w] = c_; came[w] = v; heapq.heappush(todo, (c_, w))
    r = [b]
    while r[-1] != a: r.append(came[r[-1]])
    return r[::-1]
sew, side_of = {}, {}
for s in (1, -1):
    h = hem[P[hem][:, 0] * s > .4]; start = h[np.argmin(np.abs(P[h][:, 2] - DZ - .17))]
    end = cuff[s][np.argmin(P[cuff[s]][:, 1])]; sew[s] = path(int(start), int(end)); print("  seam", s, len(sew[s]))
cut = {tuple(sorted(e)) for r in sew.values() for e in zip(r, r[1:])}
on = {v for r in sew.values() for v in r}
# corners round a seam point fall in two fans, front and back
ef = edge_faces(C); cid = {}; up = {}
def top(k):
    while up.setdefault(k, k) != k: k = up[k]
    return k
for e, fs in ef.items():
    if len(fs) == 2 and e not in cut:
        for v in e:
            if v in on: up[top((fs[0], v))] = top((fs[1], v))
CU = C.copy(); extra = []; front_of = {}
for f, t in enumerate(C):
    for i, v in enumerate(t):
        if int(v) in on:
            k = top((f, int(v)))
            if k not in cid: cid[k] = len(P) + len(extra); extra.append(int(v))
            CU[f, i] = cid[k]
Q = np.r_[P, P[extra]]; n0 = len(P); src = np.r_[np.arange(n0), extra]
fan = {}
for f, t in enumerate(CU):
    for v in t:
        if v >= n0: fan.setdefault(int(v), []).append(Q[t].mean(0)[2])
is_front = {v: np.mean(z) > Q[v][2] for v, z in fan.items()}
for s, r in sew.items():  # (a point's two fans: the one further ahead is the front)
    for v in r:
        two = sorted((k for k in fan if src[k] == v), key=lambda k: np.mean(fan[k]))
        if len(two) == 2: is_front[two[0]], is_front[two[1]] = False, True
PIN = np.full((len(Q), 2), np.nan)
def along(r): return np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[r], axis=0), axis=1))]
for s, r in sew.items():
    r = np.array(r); pit = next(i for i, v in enumerate(r) if abs(P[v][0]) > .84 and P[v][1] > 4.2 or i == len(r) - 1); a = along(r)
    for i, v in enumerate(r):
        for k in (k for k in fan if src[k] == v):
            fr = is_front[k]
            if i <= pit:
                t = a[i] / a[pit]; hw = .1155 + (HOLE - .1155) * ramp(0, .6, t) if fr else .1667 + (HOLE - .1667) * ramp(.2, 1, t)
                e0 = FRONT_HEM - dip(.1155) if fr else BACK_HEM + dip(.1667); vv = e0 + (ARM[1 if fr else 0] - e0) * t
            else:
                t = (a[i] - a[pit]) / (a[-1] - a[pit]); hw = HOLE + (CUFF - HOLE) * t; vv = .5 + (.155 if fr else -.155) * (1 - .3 * t)
            PIN[k] = .5 + s * hw, vv
def ring_from(r, v0):
    r = np.array(r); i = int(np.nonzero(r == v0)[0][0]); return np.roll(r, -i)
def spread(run, put):
    a = along(run); [put(int(v), x) for v, x in zip(run, a / a[-1])]
r = ring_from(hem, sew[1][0]); j = int(np.nonzero(r == sew[-1][0])[0][0]); halves = (r[:j + 1], np.r_[r[j:], r[0]][::-1])
for q in halves:  # from his left seam to his right one
    fr = P[q].mean(0)[2] > P[r].mean(0)[2]; hw = .1155 if fr else .1667
    def put(v, x):
        if v in on: return
        u = hw * (1 - 2 * x); PIN[v] = .5 + u, FRONT_HEM - dip(abs(u)) if fr else BACK_HEM + dip(abs(u))
    spread(q, put)
for s, q in cuff.items():
    q = ring_from(q, sew[s][-1]); q = np.r_[q, q[0]]
    if P[q[1:4]].mean(0)[2] < P[q[0]][2]: q = q[::-1]  # up the front, over, down the back
    spread(q, lambda v, x: None if v in on else PIN.__setitem__(v, (.5 + s * CUFF, .5 + .1085 * (1 - 2 * x))))
b0 = neck[np.lexsort((np.abs(P[neck][:, 0]).round(2), P[neck][:, 2]))[0]]; f0 = neck[np.argmin(P[neck][:, 1])]
q = ring_from(neck, b0); j = int(np.nonzero(q == f0)[0][0])
RING = {}
for run in (q[:j + 1], np.r_[q[j:], q[0]][::-1]):
    s = np.sign(P[run].mean(0)[0])
    def put(v, x): th = np.pi * (1 - x); RING[v] = th * s; PIN[v] = .5 + s * .036 * np.sin(th), .508 + .058 * np.cos(th)
    spread(run, put)
used = np.unique(CU); at = np.full(len(Q), -1); at[used] = np.arange(len(used)); G_ = at[CU]; X = Q[used]; pin = PIN[used]; fixed = ~np.isnan(pin[:, 0])
A = np.zeros((len(used), len(used)))
for i in range(3):
    a, b, c_ = G_[:, i], G_[:, (i + 1) % 3], G_[:, (i + 2) % 3]; e1, e2 = X[a] - X[c_], X[b] - X[c_]
    w = np.clip((e1 * e2).sum(1) / np.maximum(np.linalg.norm(np.cross(e1, e2), axis=1), 1e-9), .08, 6) / 2; np.add.at(A, (a, b), w); np.add.at(A, (b, a), w)
Lp = np.diag(A.sum(1)) - A; uvp = pin.copy()
crease = ~fixed & (np.abs(np.abs(X[:, 0]) - opt("crease", .80)) < .035) & (X[:, 1] > 4.5) & (X[:, 1] < 5.32)  # where the arm begins, the body's design ends
pin[crease, 0] = .5 + np.sign(X[crease, 0]) * .130 * np.abs(X[crease, 0]) / opt("crease", .80)
for k, held in ((0, fixed | crease), (1, fixed)): uvp[~held, k] = np.linalg.solve(Lp[np.ix_(~held, ~held)], -Lp[np.ix_(~held, held)] @ pin[held, k]); uvp[held, k] = pin[held, k]
UC = uvp[G_]
ar = np.linalg.det(np.stack([UC[:, 1] - UC[:, 0], UC[:, 2] - UC[:, 0]], 1)); print("  sheet: turned over", min((ar > 0).sum(), (ar < 0).sum()), "of", len(ar), "pinned", fixed.sum())

# the band goes inside the collar's oval, what is under it (his undershirt) is plain black
ell = lambda th, k: np.stack([.5 + .036 * k * np.sin(th), .508 + .058 * k * np.cos(th)], -1)
rp, rt = P[list(RING)], np.array(list(RING.values())); o_ = np.argsort(rt); rp, rt = rp[o_], rt[o_]
rp = np.r_[rp[-1:], rp]; rt = np.r_[rt[-1] - 2 * np.pi, rt]; f_ = np.arange(0, len(rt) - 1 + 1e-9, .05); i_ = np.minimum(f_.astype(int), len(rt) - 2); f_ = f_ - i_
rp = rp[i_] * (1 - f_)[:, None] + rp[i_ + 1] * f_[:, None]; rt = rt[i_] * (1 - f_) + rt[i_ + 1] * f_  # (a fine ring, so the knit does not bunch at its corners)
def round_neck(p):
    i, d = np.array([(lambda e: (e.argmin(), e.min()))(((rp - q) ** 2).sum(1)) for q in p]).T; return rt[i.astype(int)], np.sqrt(d)
th, dn = round_neck(P)
be = edges_of(F[band]); loose_ = np.zeros(len(P)); loose_[F[band].ravel()] = 1; loose_[neck] = 0; loose_ *= P[:, 2] > .05
th[(np.abs(P[:, 0]) < .02) & (loose_ > 0)] = 0; th = smooth(th[:, None], be, 12, .5, loose_ * (np.abs(th) < .35))[:, 0]; th = smooth(th[:, None], be, 2, .5, loose_)[:, 0]  # (at the point of the V the nearest side flips over)
k_ = .965 - .12 * (1 - np.exp(-dn / .12))  # (no further in than the sheet's neck hole)
vuv = ell(th, k_)
BF = F[band]; UB = vuv[BF]
for t in range(len(BF)):  # (straight behind him the angle turns over)
    a = th[BF[t]]
    if np.ptp(a) > np.pi: a = np.where(a < 0, a + 2 * np.pi, a); UB[t] = ell(a, k_[BF[t]])
LF = F[lining]; uvw = np.zeros((len(P), 2)); known = np.zeros(len(P), bool)
uvw[C.ravel()] = UC.reshape(-1, 2); known[C.ravel()] = True
kp = P[known]; ku = uvw[known]; UL = np.zeros((len(LF), 3, 2))
for t, f in enumerate(LF):  # turned under: the cloth it lies against
    pt = P[f]; m = np.argsort(((kp - pt.mean(0)) ** 2).sum(1))[:1]; UL[t] = ku[m] + np.array([[0, 0], [.002, 0], [0, .002]])

# (a collar standing off his nape shows a hole when he leans over the puck: drawn in behind)
# (a level hem: the model's rises at each side, and with his legs bent that folds into a peak)
turn = lambda p: np.degrees(np.arctan2(p[:, 0], p[:, 2] - DZ)); ha, hy = turn(P[hem]), P[hem][:, 1]; way = lambda a, b: np.abs((a - b + 180) % 360 - 180)
ahead, back_ = (np.median(hy[way(ha, c) < 25]) for c in (0, 180)); level = lambda a: ahead + (back_ - ahead) * (1 - np.cos(np.radians(a))) / 2
g_ = np.exp(-(way(turn(P)[:, None], ha[None]) / 9) ** 2); up_ = (g_ @ hy) / g_.sum(1) - level(turn(P)); print("  hem ahead", ahead.round(2), "behind", back_.round(2), "sides up to", hy.max().round(2))
P[:, 1] -= opt("level", .85) * up_ * ramp(4.15, 3.45, P[:, 1]) * (np.abs(P[:, 0]) < .84)
seat = ramp(4.05, 3.65, P[:, 1]) * ramp(.10, -.25, P[:, 2] - DZ) * (np.abs(P[:, 0]) < .84) * opt("seat", .07)  # (and it lies closer to his seat than on the model, who stands up straight)
flank = np.exp(-(way(np.abs(turn(P)), 100) / 34) ** 2) * (np.abs(P[:, 0]) < .84); seat = np.maximum(seat, opt("flank", .075) * flank * ramp(3.95, 3.35, P[:, 1]))  # (the same at his sides, where the hem flares)
belly = np.exp(-(turn(P) / 50) ** 2) * ramp(4.15, 3.6, P[:, 1]) * opt("belly", .03); seat = np.maximum(seat, belly)  # (and in front, where he folds: his gloves and stick pass there)
P = P - seat[:, None] * norm((P - [0, 0, DZ]) * [1, 0, 1])
# (Max's picture: the V a little narrower and shorter than the model's; the cloth round it follows)
tip = P[f0]; arms_ = P[neck][(P[neck][:, 1] > tip[1] + .18) & (P[neck][:, 1] < tip[1] + .30) & (P[neck][:, 2] > 0)].mean(0); lift = norm((arms_ - tip) * [0, 1, 1])
v_ = np.exp(-(dn / .30) ** 2) * ramp(.02, .15, P[:, 2]) * ramp(tip[1] - .5, tip[1] - .1, P[:, 1]) * ramp(tip[1] + .75, tip[1], P[:, 1])
P = P + (opt("vshort", .075) * v_)[:, None] * lift; P[:, 0] *= 1 - opt("vnarrow", .09) * v_
nape = (1 - ramp(.08, .55, dn)) * ramp(-.05, -.30, P[:, 2]) * ramp(4.7, 5.1, P[:, 1]); P = P + nape[:, None] * [0, 0, opt("nape", .06)]

# weights: the body's by height, the arm's by place along it, from theirs
def arm_weights(P, W):
    arm = {s: W[:, [B[f"upperarm_{n}"], B[f"forearm_{n}"], B[f"hand_{n}"]]].sum(1) for s, n in ((1, "L"), (-1, "R"))}
    V = W.copy(); q = np.abs(P[:, 0]) - .595; q = np.where(q > .95, .95 + (q - .95) * 1.12, q)
    for s, n in ((1, "L"), (-1, "R")):
        a = arm[s]; fore = ramp(.80, 1.14, q); tw = 1 - ramp(.25, .75, q); ft = ramp(1.2, 1.6, q)
        for k, v in (("uptwist", (1 - fore) * tw), ("upperarm", (1 - fore) * (1 - tw)), ("forearm", fore * (1 - ft)), ("foretwist", fore * ft), ("hand", 0 * q)): V[:, B[f"{k}_{n}"]] = a * v
    return V, arm[1] + arm[-1]
E_ = edges_of(F); W = smooth(W, E_, 10, .5); W, arm = arm_weights(P, W)
for m in ("neck", "head"): W[:, B["chest"]] += W[:, B[m]]; W[:, B[m]] = 0
near = 1 - ramp(.10, .45, dn); W *= (1 - near)[:, None]; W[:, B["chest"]] += near  # (the collar keeps its shape)
arm *= 1 - near
# (the hem goes with his thighs: they lift it in front, and behind they let it hang from his seat instead of standing off his back)
behind = ramp(.30, -.50, P[:, 2] - DZ); leg = (opt("legfront", .62) + (opt("legback", .55) - opt("legfront", .62)) * behind) * (1 - opt("sides", .5) * flank) * ramp(3.95 - .1 * behind, 3.2, P[:, 1]) * (arm < .3); leg = smooth(leg[:, None], E_, 14, .5)[:, 0]; left = ramp(-.35, .35, P[:, 0])
for m in ("thigh_L", "thigh_R", "shin_L", "shin_R"): W[:, B["hips"]] += W[:, B[m]]; W[:, B[m]] = 0
W *= (1 - leg)[:, None]; W[:, B["thigh_L"]] += leg * left; W[:, B["thigh_R"]] += leg * (1 - left)
W = limit4(W); arm = smooth(arm[:, None], E_, 10, .5)[:, 0]
allF = np.concatenate([C, BF, LF, F[inner]]); allU = np.concatenate([UC, UB, UL, np.zeros((inner.sum(), 3, 2)) + [.95, .8]]); kind = np.r_[np.zeros(len(C)), np.ones(len(BF)), np.full(len(LF), 2), np.full(inner.sum(), 3)]
POSES = read_poses(args()[4])[0]; JP, W = shape(P, np.unique(C), allF, W, near, arm, swing, MB, POSES[unlike(POSES, 20)], opt("stiff", 35), int(opt("rounds", 50)))
jer = (JP, allF, W, allU, kind)

# ── breezers and socks: laid round each leg ──
def side_uv(P, F, fn):
    s = np.where(P[F].mean(1)[:, 0] > 0, 1, -1); c, v = fn(P[F] * np.stack([s, 0 * s + 1, 0 * s + 1], 1)[:, None])
    c = np.where(np.ptp(c, 1)[:, None] > .5, np.where(c < .5, c + 1, c), c); c -= (c.mean(1) > 1)[:, None]
    return s, c, v
P, F, U0, W, _ = read("SHORTS "); F = closed(F, loops(F), 24)
print("BREEZERS", P.min(0).round(2), P.max(0).round(2))
SP, SF, SW, SFn = P, F, W, vertex_normals(P, F)
def shorts_uv(p):
    y, z = p[..., 1], p[..., 2] - DZ; seat = np.arctan2(np.maximum(p[..., 0], 0), z) / np.pi  # 0 ahead, 1 behind
    cx = np.interp(y, [1.8, 3.2], [.53, .44]); leg = ((np.pi - np.arctan2(z, p[..., 0] - cx)) % (2 * np.pi)) / (2 * np.pi)
    k = ramp(3.05, 2.72, y); return seat * (1 - k) + leg * k, (P[:, 1].max() - y) / np.ptp(P[:, 1])
s, c, v = side_uv(P, F, shorts_uv)
SU = np.stack([.5 + s[:, None] * (.142 + .335 * np.clip(c, 0, 1)), .742 + .236 * v], -1)
E_ = edges_of(F); W = W.copy()
for m in ("spine", "chest"): W[:, B["hips"]] += W[:, B[m]]; W[:, B[m]] = 0
for n in "LR": W[:, B["thigh_" + n]] += W[:, B["shin_" + n]]; W[:, B["shin_" + n]] = 0
W = smooth(W, E_, 3, .5); up_ = .5 * ramp(3.3, 3.6, P[:, 1]); W[:, B["spine"]] += up_ * W[:, B["hips"]]; W[:, B["hips"]] *= 1 - up_
tuck = ramp(3.0, 3.35, P[:, 1]); tuck = np.maximum(tuck, opt("front", 1.3) * ramp(2.70, 3.15, P[:, 1]) * ramp(-.05, .25, P[:, 2]))  # (in front his thighs push them up against the hem)
SP = P.copy(); SP[:, 0] *= 1 - .10 * tuck; SP[:, 2] = DZ + (SP[:, 2] - DZ) * (1 - .14 * tuck)
SP[:, 2] -= opt("lap", .035) * ramp(.0, .35, SP[:, 2]) * ramp(3.4, 3.1, SP[:, 1]) * ramp(1.8, 2.2, SP[:, 1])
SW = limit4(W)
LP, LF_, _, LW, _ = read("LEGS")
print("SOCKS", LP.min(0).round(2), LP.max(0).round(2))
def sock_uv(p):
    y = p[..., 1]; cx = np.interp(y, [.6, 1.95, 2.5], [.72, .635, .52]); cz = np.interp(y, [.6, 1.95, 2.5], [-.10, -.02, .0]) + DZ
    return (np.arctan2(p[..., 0] - cx, -(p[..., 2] - cz)) / (2 * np.pi)) % 1, np.clip((2.42 - y) / (2.42 - .76), 0, 1)
s, c, v = side_uv(LP, LF_, sock_uv); LU = np.stack([.5 + s[:, None] * (.205 + .262 * c), .025 + .258 * v], -1)
# (inside the breezers a sock goes with the thigh and lies closer to it, or it comes out through them when he kneels or falls)
in_ = ramp(1.80, 2.08, LP[:, 1])
for n in "LR": k_ = in_ * LW[:, B["shin_" + n]]; LW[:, B["thigh_" + n]] += k_; LW[:, B["shin_" + n]] -= k_
LW = limit4(smooth(LW, edges_of(LF_), 2, .5)); q_ = opt("sock", .24) * ramp(1.86, 2.15, LP[:, 1]); s_ = np.sign(LP[:, 0]); LP = LP.copy()
LP[:, 0] = LP[:, 0] * (1 - q_) + s_ * np.interp(LP[:, 1], [1.95, 2.5], [.635, .52]) * q_; LP[:, 2] = LP[:, 2] * (1 - q_) + DZ * q_

if "--sheet" in args():  # where every corner of his clothes lies on the kit sheet, for whole.py
    n4 = len(HIS[1]); kit = np.zeros((n4, 3, 2)); what = np.zeros(n4, int)
    for m, u, k in ((cloth, UC[:cloth.sum()], 0), (band, UB, 1), (lining, UL, 2), (inner, np.zeros((inner.sum(), 3, 2)) + [.95, .8], 3)): kit[m] = u; what[m] = k
    raw = {}
    for n, nice in (("JERSEY", "sweater"), ("SHORTS ", "pants"), ("LEGS", "socks")):
        p_, f_, u_, _, _ = read(n); raw[nice + "_P"], raw[nice + "_F"], raw[nice + "_U"] = p_, f_, u_
    np.savez(os.path.join(OUT, "sheet.npz"), sweater_kit=kit, sweater_kind=what, pants_kit=SU[:len(raw["pants_F"])], socks_kit=LU, **raw); print("SHEET", n4, len(raw["sweater_F"]), len(raw["pants_F"]), len(LU)); sys.exit()

# ── his head, neck and eyes ──
HP, HF, HU, HW, _ = read("BODY"); isle = pieces(HF, len(HP)); hb = np.bincount(isle).argmax(); eye = isle != hb
print("HEAD", HP.min(0).round(2), HP.max(0).round(2), "eyes", HP[eye].mean(0).round(3), [HP[eye & (HP[:, 0] * s > 0)].mean(0).round(3).tolist() for s in (1, -1)], "chin", HP[(np.abs(HP[:, 0]) < .03) & (HP[:, 2] > .2)][:, 1].min().round(2))
h = ramp(opt("h0", 5.30), opt("h1", 5.56), HP[:, 1] + .35 * np.clip(HP[:, 2] - .02, 0, .3)); c = ramp(5.36, 5.12, HP[:, 1] - .15 * np.clip(HP[:, 2], -.3, .3))
lowline = np.interp(HP[:, 2], [-.3, .1, .3], [5.12, 5.04, 5.17]) - opt("lower", .05)  # (below this he is under his shirt)
wide = ramp(5.42, 5.10, HP[:, 1]) * ~eye; HP[:, 0] *= 1 - .12 * wide; HP[:, 2] -= (HP[:, 2] + .10) * .04 * wide
def cut_at(P, F, U, d, more):
    """Triangles that cross d = 0 split along it, so skin and shirt part in a clean line."""
    P, d, more = P.tolist(), d.tolist(), [m.tolist() for m in more]; at_ = {}; F2, U2 = [], []
    def mid(a, b):
        k = (min(a, b), max(a, b))
        if k not in at_:
            t = d[k[0]] / (d[k[0]] - d[k[1]]); at_[k] = len(P); P.append([x + (y - x) * t for x, y in zip(P[k[0]], P[k[1]])]); d.append(0.)
            for m in more: m.append(m[k[0]] + (m[k[1]] - m[k[0]]) * t)
        return at_[k]
    for f, u in zip(F.tolist(), U):
        up_ = [d[v] > 0 for v in f]
        if sum(up_) in (0, 3) or min(abs(d[v]) for v in f) == 0: F2.append(f); U2.append(u); continue
        i = up_.index(sum(up_) == 1); a, b, c_ = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; ua, ub, uc = u[i], u[(i + 1) % 3], u[(i + 2) % 3]
        x, y = mid(a, b), mid(a, c_); ux = ua + (ub - ua) * (d[a] / (d[a] - d[b])); uy = ua + (uc - ua) * (d[a] / (d[a] - d[c_]))
        F2 += [[a, x, y], [x, b, c_], [x, c_, y]]; U2 += [[ua, ux, uy], [ux, ub, uc], [ux, uc, uy]]
    return np.array(P), np.array(F2), np.array(U2, float), [np.array(m) for m in more]
HP, HF, HU, (h, c, lowline, eye) = cut_at(HP, HF, HU, np.where(eye, 1., HP[:, 1] - lowline), (h, c, lowline, eye * 1.)); eye = eye > .5
HW = np.zeros((len(HP), len(BONES))); HW[:, B["head"]] = h; HW[:, B["chest"]] = (1 - h) * c; HW[:, B["neck"]] = (1 - h) * (1 - c); HW[eye] = np.eye(len(BONES))[B["head"]]
KP, KF, KU, _, KM = read("HELMET"); KW = np.eye(len(BONES))[np.full(len(KP), B["head"])]
isle = pieces(KF, len(KP)); lowest = np.full(len(KP), 9.); np.minimum.at(lowest, isle, KP[:, 1]); size = np.bincount(isle, minlength=len(KP)); strap = (lowest[isle] < 5.60) & (isle != size.argmax())
st_ = KP[strap]; up_ = ramp(5.60, 5.72, st_[:, 1]) * ramp(.04, .12, st_[:, 2]); bk = ramp(.02, -.12, st_[:, 2])  # its front ends go up beside his ears, its back ends behind them
st_[:, 1] += .11 * up_ + .12 * bk; st_[:, 2] -= .08 * up_ + .03 * bk; up_ = np.maximum(up_, bk); st_[:, 0] *= 1 - opt("strapin", .19) * up_; KP[strap] = st_
print("HELMET", KP.min(0).round(2), KP.max(0).round(2), "uv", KU.reshape(-1, 2).min(0).round(2), KU.reshape(-1, 2).max(0).round(2), "strap points", strap.sum())

# ── bind, shade, hand over ──
P1, F1, W1, U1, kind = jer
S1 = (SP, F); hold = [(HP, HF), (KP[:], KF)]
ao = shade(P1, F1, [S1, (HP, HF)]); aos = shade(SP, F, [(P1, F1[kind < 2])]); aol = shade(LP, LF_, [S1]); aoh = shade(HP, HF, [(P1, F1)], .3)
G, N = rest(P1, W1, F1)
for k in (0, 1, 2): m = kind == k; emit("clothes", G, N, W1, F1[m], np.stack([U1[m][..., 0], 1 - U1[m][..., 1]], -1)); SHEET.append((U1[m], ao[F1[m]])) if k < 2 else None
flip = lambda U: np.stack([U[..., 0], 1 - U[..., 1]], -1)
G2, N2 = rest(SP, SW, F); seen_ = SP[F][..., 1].min(1) < opt("waist", 3.5); print("  waist under his sweater left out", (~seen_).sum()); emit("clothes", G2, N2, SW, F[seen_], flip(SU)[seen_]); SHEET.append((SU, aos[F]))
G3, N3 = rest(LP, LW, LF_); emit("clothes", G3, N3, LW, LF_, flip(LU)); SHEET.append((LU, aol[LF_]))
for n_, (u, v_, du_, dv_) in {"number": (.5, .32, .03, .03), "name": (.5, .378, .04, .012), "crest": (.499, .674, .03, .035), "shoulder": (.594, .502, .02, .02), "sleeve": (.724, .503, .02, .025)}.items():
    q = U1.mean(1); m = (np.abs(q - [u, v_]) < [du_, dv_]).all(1) & (kind == 0); e, d = [], []
    for i in range(3): e.append(U1[m][:, (i + 1) % 3] - U1[m][:, i]); d.append(P1[F1[m]][:, (i + 1) % 3] - P1[F1[m]][:, i])
    M_ = np.linalg.lstsq(np.concatenate(e), np.concatenate(d), rcond=None)[0]; print("SIZE", n_, m.sum(), "ft a sheet across, down", np.linalg.norm(M_, axis=1).round(2))
def as_is(P, F): return P, vertex_normals(P, F)
HG, HN = as_is(HP, HF); skin = ~eye[HF[:, 0]] & ((HP[:, 1] - lowline)[HF].max(1) > 1e-6)
emit("gear", HG, HN, HW, HF[skin], HU[skin] * .5 + [0, .5])
under = ~skin & ~eye[HF[:, 0]]; emit("gear", HG - [0, 0, .04], HN, HW, HF[under], HU[under] * 0 + [.95, .2])  # what his shirt covers is shirt, so no gap shows ice through him
ey = eye[HF[:, 0]]; EY = HF[ey]; EU = HU[ey]; first = HP[EY[:, 0]][:, 0] > 0; boxes = []
for k, m in enumerate((first, ~first)):
    a = EU[m].reshape(-1, 2); lo2, hi2 = a.min(0), a.max(0); boxes.append((lo2, hi2)); EU[m] = [.901 + .05 * k, .001] + (EU[m] - lo2) / (hi2 - lo2) * [.048, .098]
emit("gear", HG, HN, HW, EY, EU)
KN = vertex_normals(KP, KF); glass = KM == "VISOR"; st = strap[KF[:, 0]] & ~glass
for g, m in (("gear", st), ("helmet", ~st & ~glass), ("visor", glass)): emit(g, KP, KN, KW, KF[m], KU[m] * .5 + .5)
m = kind == 3; emit("gear", G, N, W1, F1[m], U1[m] * 0 + [.95, .2])
m = (kind == 0) & (near[F1].min(1) > .15); emit("gear", G - N * .004, -N, W1, F1[m][:, ::-1], U1[m] * 0 + [.95, .2])  # the inside of the cloth round the collar (the band has its own)
# the inside of his hem, of the breezers' waist and of their legs, where one looks up into them (cloth is drawn from one side only)
m = (kind == 0) & (P1[F1][..., 1].max(1) < 3.62) & (np.abs(P1[F1][..., 0]).max(1) < 1); emit("clothes", G, -N, W1, F1[m][:, ::-1], np.stack([U1[m][:, ::-1, 0], 1 - U1[m][:, ::-1, 1]], -1)); m_ = ((SP[F][..., 1].min(1) > 2.95) & (SP[F][..., 2].min(1) < .2) & seen_) | (SP[F][..., 1].max(1) < 1.98)
emit("gear", G2, -N2, SW, F[m_][:, ::-1], SU[m_] * 0 + [.95, .2]); print("  insides", m.sum(), m_.sum())
def fewer(P, N, U, W, share):
    """The same piece in fewer triangles: none of the lost ones can be told apart at the distance a player is seen from."""
    if len(P) < 3000: return P, N, U, W
    key = np.unique(P.round(4), axis=0, return_inverse=True)[1].ravel(); n_ = key.max() + 1; at_ = np.zeros(n_, int); at_[key] = np.arange(len(P)); T = key.reshape(-1, 3); ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])
    me = bpy.data.meshes.new("few"); me.from_pydata(P[at_].tolist(), [], T[ok].tolist()); me.uv_layers.new().data.foreach_set("uv", U.reshape(-1, 3, 2)[ok].ravel()); o = bpy.data.objects.new("few", me); bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = share; m.use_collapse_triangulate = True; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    V = np.array([v.co for v in e.vertices]); T2 = np.array([t.vertices[:] for t in e.loop_triangles]); L2 = np.array([t.loops[:] for t in e.loop_triangles]); uv = np.array([d.uv for d in e.uv_layers[0].data])[L2].reshape(-1, 2)
    p = V[T2]; fn = norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])).repeat(3, 0); p = p.reshape(-1, 3); src_ = np.zeros(len(p), int)
    for i in range(len(p)): src_[i] = (((P - p[i]) ** 2).sum(1) - .0006 * (N @ fn[i])).argmin()  # (its shine and its bones from the nearest old corner that faces the same way)
    print("  fewer", len(P) // 3, "->", len(p) // 3); return p, N[src_], uv, W[src_]
def funnel(k, down):
    """A dark floor hung from the edge of an opening, so nobody sees ice through him."""
    r = min((r for r in loops(F1[kind == k]) if len(r) > 12), key=lambda r: np.linalg.norm(P1[r] - np.roll(P1[r], 1, 0), axis=1).sum()); n_ = len(r)
    RP, RW = np.r_[G[r], [G[r].mean(0) - [0, down, 0]]], np.r_[W1[r], [W1[r].mean(0)]]; RF = np.array([[i, (i + 1) % n_, n_] for i in range(n_)]); print("  floor", n_, RP.min(0).round(2), RP.max(0).round(2))
    for f_ in (RF, RF[:, ::-1]): emit("gear", RP, np.tile([0, -1., 0], (n_ + 1, 1)), RW, f_, np.zeros((n_, 3, 2)) + [.95, .2])
funnel(3, .05); funnel(1, .7)  # (his shirt's neck; the sweater's collar, from its own edge down behind the shirt)
ge = np.load(os.path.join(GEAR, "gear.npz"))
for i in range(int(ge["n"])):  # our gloves and skates
    y = ge[f"P{i}"][:, 1]
    if str(ge[f"group{i}"]) == "gear" and y.max() < 4: PARTS.append(("gear", *fewer(*(ge[f"{k}{i}"].astype(float) for k in ("P", "N", "uv", "W")), opt("fewer", .55))))
PARTS += wrists((3.60, 3.50, 3.40, 3.28, 3.15), (.085, .085))
write(os.path.join(OUT, "cgt_skater.bin"), PARTS)
if "--mesh" in args(): sys.exit()

# ── maps ──
def save(name, a):
    h_, w_ = a.shape[:2]; im = bpy.data.images.new(name, w_, h_, is_data=True); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((h_, w_, 1))], -1).astype("f4").ravel()); im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()
AO = np.ones((SIZE, SIZE))
for U, v in SHEET: AO = np.minimum(AO, raster(U, v))
TEX, tex = GEAR, TEX
du = np.abs((np.arange(SIZE) + .5) / SIZE - .5)[None]; vv = 1 - (np.arange(SIZE)[:, None] + .5) / SIZE
rough = np.where((vv > .72) & ((vv > .85) | (du > .13)), .80, .92); save("cgt_cloth_r", np.stack([AO[::-1], rough, 0 * AO], -1)); cn = picture("new_cloth_n.png")
cn[((np.arange(SIZE) + .5) / SIZE - .5)[None] ** 2 / .038 ** 2 + (vv - .508) ** 2 / .061 ** 2 < 1] = [.5, .5, 1]; save("cgt_cloth_n", cn)  # (the collar's ribs are drawn by the game)
g = {k: picture(f"gear_{k}.png") for k in "dnmr"}; TEX = tex
hs, hel = (slice(SIZE // 2, SIZE), slice(0, SIZE // 2)), (slice(SIZE // 2, SIZE), slice(SIZE // 2, SIZE))
# his skin: the light baked in it (a sheen on one temple, a shadow on one cheek) evened out, brought to the game's painted tone
face = lin(picture("FACE BASE.jpg")); place = np.zeros((SIZE, SIZE, 3)); cover = np.zeros((SIZE, SIZE))
SK = HF[skin]; SKU = HU[skin]
for c_ in range(3): place[..., c_] = raster(SKU, HP[SK][..., c_], img=np.full((SIZE, SIZE), np.nan))
cov = ~np.isnan(place[..., 0]); cw = blur(cov[..., None] * 1., 70); flat = blur(np.where(cov[..., None], face, 0), 70) / np.maximum(cw, 1e-3)
cheek = np.median(face[cov & (place[..., 2] > .15) & (place[..., 1] > 5.55) & (place[..., 1] < 5.75) & (np.abs(place[..., 0]) > .10)], 0); print("CHEEK", cheek.round(3))
gl, cl = flat @ [.3, .5, .2], cheek @ [.3, .5, .2]; tone = (cheek / cl) / np.maximum(flat / np.maximum(gl, .02)[..., None], .05); even = face * ((cl / np.maximum(gl, .02)) ** opt("even", .7))[..., None] * tone ** .75; even = np.where(cov[..., None], even, cheek)
even = even / cheek * [.871, .480, .318]; save("cgt_face_d", srgb(np.minimum(even, 1)))
round_ = np.degrees(np.arctan2(np.abs(place[..., 0]), place[..., 2] - .05)); line = np.interp(round_, [0, 26, 38, 60, 100, 140, 180], [5.99, 5.99, 6.0, 5.98, 5.95, 5.86, 5.80])
pad = np.nan_to_num(ramp(line, line + .012, place[..., 1])); fr_ = picture("FACE ROUGH.JPEG")[..., 0]; print("FACE rough", np.median(fr_[cov]).round(2))
save("cgt_face_m", np.stack([0 * pad, np.clip(.50 + (fr_ - np.median(fr_[cov])) * .6, .32, .8), pad], -1))
g["n"][hs] = .5 + (half(picture("FACE NORMAL.jpg"), SIZE // 2) - .5) * [.65, .65, 1]; g["m"][hs] = [0, 0, 1]; g["d"][hs] = .8
op = np.ones((SIZE, SIZE)); raster(SKU, aoh[SK], img=op); g["r"][hs] = half(np.stack([op, 0 * op + .5, 0 * op], -1), SIZE // 2)
raw = picture("FACE BASE.jpg")
for k, (a, b) in enumerate(boxes):
    xs = int(round((.901 + .05 * k) * SIZE)); n_, m_ = int(.048 * SIZE) + 2, int(.098 * SIZE) + 2; uu, ww = np.meshgrid(np.linspace(a[0], b[0], n_), np.linspace(a[1], b[1], m_)); sl = (slice(2, 2 + m_), slice(xs, xs + n_))
    g["d"][sl] = sample(raw, np.stack([uu, ww], -1)); g["m"][sl] = 0; g["n"][sl] = [.5, .5, 1]; g["r"][sl] = [.9, .12, 0]
# the helmet: shell, hard white parts, black padding; painted flat, so no mark of its maker is left
hb_ = half(picture("HELMET BASE.png"), SIZE // 2); mx, mn = hb_.max(-1), hb_.min(-1); sat = (mx - mn) / np.maximum(mx, .02)
vv, uu = np.mgrid[0:SIZE // 2, 0:SIZE // 2] / (SIZE // 2); mark = (uu < .09) & (vv > .26) & (vv < .34)  # (a maker's mark; v runs up)
shell = ((sat > .45) & (hb_[..., 2] > .18)) | mark; white = ~shell & (mn > .20)
sh = blur(shell[..., None] * 1., .8)[..., 0]; wh = blur(white[..., None] * 1., .8)[..., 0]
g["d"][hel] = srgb(.028 + sh[..., None] * .77 + wh[..., None] * .70); g["m"][hel] = np.stack([sh, 0 * sh, 0 * sh], -1)
hn = half(picture("HELMET NORMAL.jpg" if os.path.exists(os.path.join(TEX, "HELMET NORMAL.jpg")) else next(f for f in os.listdir(TEX) if f.startswith("HELMET NORMAL"))), SIZE // 2); hn[mark] = [.5, .5, 1]; g["n"][hel] = hn
g["r"][hel] = np.stack([0 * sh + 1, .75 - .37 * sh - .30 * wh, 0 * sh], -1)
print("HELMET shell share", shell.mean().round(2), "white", white.mean().round(2))
for k in "dnmr": save("cgt_gear_" + k, g[k])
