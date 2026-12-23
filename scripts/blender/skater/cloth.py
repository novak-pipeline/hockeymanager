"""
Finishes the hung clothes (back to the rest pose, rolled edges, collar), draws their relief and shade on the kit sheet's
layout, and packs the whole new skater into one file.
  blender -b --factory-startup -P cloth.py -- <sweater.npz> <pants.npz> <gear.npz> <out folder> [size]
Writes new_skater.bin, new_cloth_n.png (relief) and new_cloth_r.png (R open to light, G rough).
"""
import json
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import args  # noqa: E402
from rig import *  # noqa: E402,F403

SW, PA, GE, OUT = args()[:4]
SIZE = int(args()[4]) if len(args()) > 4 else 2048
opt = lambda k, d: next((float(a.split("=")[1]) for a in args() if a.startswith(f"--{k}=")), d)
sw, pa, ge = np.load(SW), np.load(PA), np.load(GE)
PARTS, SHEET = [], []  # game triangles; what is drawn on the sheet


def finish(G, W, H, M, F, rims, calm, keep, soften=2):
    """Hung shape to rest pose. calm: 0..1 where only broad waves stay; keep: how far back to the pattern there."""
    E = edges_of(F); free = np.ones(len(G)); free[rims] = 0
    H = smooth(H, E, soften, .35, free)
    rs = np.zeros(len(G), bool); rs[rims] = True; RE = E[rs[E].all(1)]
    for _ in range(10):
        H = smooth(H, E, 1, .5, calm * free)
        d = np.zeros_like(H); np.add.at(d, RE[:, 0], H[RE[:, 1]] - H[RE[:, 0]]); np.add.at(d, RE[:, 1], H[RE[:, 0]] - H[RE[:, 1]]); H += .25 * d * calm[:, None]
    A = np.einsum("vb,bij->vij", W, M)
    n = vertex_normals(H, F)
    P = unskin(H, W, M); P += (G - P) * (keep * calm)[:, None]
    N = np.einsum("vji,vj->vi", A[:, :, :3], n); N /= np.linalg.norm(N, axis=1, keepdims=True)
    return P, N, H


def shade(H, F, others=(), reach=.45, rays=40):
    """How open to the light each point is, in the pose it hangs in."""
    trees = [BVHTree.FromPolygons(v.tolist(), [tuple(map(int, f)) for f in f_]) for v, f_ in ((H, F), *others)]
    n = vertex_normals(H, F); k = np.arange(rays) + .5; z, a = 1 - 2 * k / rays, k * np.pi * (1 + 5 ** .5)
    D = np.stack([np.cos(a) * np.sqrt(1 - z * z), np.sin(a) * np.sqrt(1 - z * z), z], 1)
    out = np.zeros(len(H))
    for i in range(len(H)):
        c = D @ n[i]; s = t = 0.
        for d, w in zip(D[c > .1], c[c > .1]):
            hit = min((h[3] for h in (tr.ray_cast(Vector(H[i] + n[i] * .012), Vector(d), reach) for tr in trees) if h[0] is not None), default=reach)
            s += w * (hit / reach) ** .7; t += w
        out[i] = s / max(t, 1e-9)
    return smooth(out[:, None], edges_of(F), 1, .5)[:, 0]


def emit(P, N, W, F, FUV, ao):
    T, U = [], []
    for f, u in zip(F, FUV):
        for t in ((0, 1, 2), (0, 2, 3)):
            if len({f[i] for i in t}) == 3: T.append([f[i] for i in t]); U.append([u[i] for i in t])
    T, U = np.array(T).ravel(), np.array(U).reshape(-1, 2)
    PARTS.append(("clothes", P[T], N[T], np.c_[U[:, 0], 1 - U[:, 1]], W[T])); SHEET.append((U, ao[T]))


def lip(G_, P, N, W, F, FUV, rim, rolls, ao, uvmove):
    """Rolls an open edge under: rows (in from the cloth, along past the edge). uvmove: sheet offset per ft along."""
    R = set(map(int, rim)); nb = {}
    for a, b in edges_of(F): nb.setdefault(int(a), []).append(int(b)); nb.setdefault(int(b), []).append(int(a))
    cnt = {}
    for f, u in zip(F, FUV):
        for i in range(4):
            a, b = int(f[i]), int(f[(i + 1) % 4]); cnt.setdefault(tuple(sorted((a, b))), []).append((a, b, u[i], u[(i + 1) % 4]))
    seg = [v[0] for k, v in cnt.items() if len(v) == 1 and v[0][0] in R and v[0][1] in R]
    into = {}
    at = {}  # (points on a cut seam share one direction)
    for a in R: at.setdefault(tuple(np.round(G_[a], 3)), []).append(a)
    N = N.copy()
    for q in at.values(): N[q] = N[q].mean(0) / np.linalg.norm(N[q].mean(0))
    for a in R:
        u = N[a]; d = np.array([0, 1., 0]) - u * u[1]; into[a] = d / max(np.linalg.norm(d), 1e-9)
    for _ in range(6):
        mean = {a: into[a] * 2 + sum(into[b] for b in nb[a] if b in into) for a in into}; into = {a: d / max(np.linalg.norm(d), 1e-9) for a, d in mean.items()}
    p, n, w, uv, sh = [], [], [], [], []
    rows = [(0, 0), *rolls]
    for a, b, ua, ub in seg:
        ring = [[(P[v] - N[v] * i + into[v] * o) for v in (a, b)] for i, o in rows]
        tone = [[(N[v] if r == 0 else -into[v] * .9 + N[v] * .2 if r < len(rows) - 2 else -N[v]) for v in (a, b)] for r in range(len(rows))]
        for r in range(len(rows) - 1):
            for q in ((r, 0), (r + 1, 0), (r + 1, 1), (r, 0), (r + 1, 1), (r, 1)):
                v = (a, b)[q[1]]; p.append(ring[q[0]][q[1]]); n.append(tone[q[0]][q[1]]); w.append(W[v])
                uv.append(np.array((ua, ub)[q[1]]) + uvmove(np.array((ua, ub)[q[1]])) * (.0012 * q[0])); sh.append(ao[v])
    n = np.array(n); n /= np.linalg.norm(n, axis=1, keepdims=True); uv = np.array(uv)
    PARTS.append(("clothes", np.array(p), n, np.c_[uv[:, 0], 1 - uv[:, 1]], np.array(w)))


# ── the sweater ──
G, W, H, M, F, FUV, vuv = (sw[k] for k in ("G", "W", "H", "M", "F", "FUV", "vuv"))
neck, hem, cuff, torso = sw["neck"], sw["hem"], sw["cuff"], sw["torso"]
y = G[:, 1]
arm_x = np.abs(G[:, 0])
calm = np.maximum((1 - ramp(3.12, 3.65, y)) * torso, .75 * ramp(.36, .52, arm_x) * (1 - ramp(.72, .80, arm_x)) * ramp(4.55, 4.75, y) * (1 - ramp(5.2, 5.35, y)) * (G[:, 2] > 0))  # hem, and the crumple in front of the shoulder
P, N, H1 = finish(G, W, H, M, F, np.r_[neck, hem, cuff], calm, .55 * torso)
# over the point of the shoulder: rounder, and bending over a wider stretch when the arm lifts
E_ = edges_of(F); sh_ = np.exp(-((arm_x - .66) / .17) ** 2 - ((y - 5.28) / .20) ** 2); sh_[np.r_[neck, hem, cuff]] = 0
P = smooth(P, E_, int(opt("shoulder", 14)), .5, sh_); W = np.where(sh_[:, None] > .02, smooth(W, E_, int(opt("give", 16)), .5, sh_), W); N = np.where(sh_[:, None] > .05, smooth(N, E_, 6, .5, sh_), N); N /= np.linalg.norm(N, axis=1, keepdims=True)
P[:, 1] += .02 * ramp(3.95, 3.45, y) * ~torso  # the sleeve ends on the glove cuff, above its backhand roll
ao = shade(H1, F, [(pa["H"], pa["F"])])
emit(P, N, W, F, FUV, ao)
inward = lambda u: np.array([0, 1.0 if u[1] < .5 else -1.0])
lip(G, P, N, W, F, FUV, hem, [(.004, -.010), (.016, -.012), (.024, .010), (.034, .20)], ao, inward)
lip(G, P, N, W, F, FUV, cuff, [(.008, -.006), (.022, .0), (.030, .10)], ao, lambda u: np.array([-1.0 if u[0] > .5 else 1.0, 0]))
# the collar: a stitched band standing round the neck, its own piece
cn = P[neck].mean(0); a = np.arctan2(P[neck, 0] - cn[0], P[neck, 2] - cn[2]); order = neck[np.argsort(a)]
n = 48; t = np.linspace(0, len(order), n, endpoint=False)
ringp = np.array([P[order[int(i)]] * (1 - i % 1) + P[order[(int(i) + 1) % len(order)]] * (i % 1) for i in t]); ringw = np.array([W[order[int(round(i)) % len(order)]] for i in t])
for _ in range(4): ringp = ringp * .5 + (np.roll(ringp, 1, 0) + np.roll(ringp, -1, 0)) * .25
c = ringp.mean(0); outw = ringp - c; outw[:, 1] = 0; outw /= np.linalg.norm(outw, axis=1, keepdims=True); up = np.array([0, 1., 0])
prof = [(.030, -.020), (.032, .002), (.026, .022), (.012, .038), (-.004, .044), (-.016, .038), (-.020, .020), (-.018, -.03), (-.12, -.07)]
rings = np.array([ringp + outw * o + up * h for o, h in prof])
cv, cf, cuvs = rings.reshape(-1, 3), [], []
ang = np.arctan2(outw[:, 0], outw[:, 2])
for r in range(len(prof) - 1):
    for i in range(n):
        q = [(r, i), (r, (i + 1) % n), (r + 1, (i + 1) % n), (r + 1, i)]; cf.append([k * n + j for k, j in q])
        uu = []
        for k, j in ((r, i), (r, i + 1), (r + 1, i + 1), (r + 1, i)):
            g = 2 * np.pi * j / n; m = .90 - .10 * k / (len(prof) - 1); uu.append([.5 + .0345 * m * np.sin(g), .509 + .054 * m * np.cos(g)])
        cuvs.append(uu)
cf, cuvs = np.array(cf), np.array(cuvs); cN = vertex_normals(cv, cf)
if (cN[2 * n:3 * n] * outw).sum() < 0: cf, cuvs, cN = cf[:, ::-1], cuvs[:, ::-1], -cN
emit(cv, cN, np.tile(ringw, (len(prof), 1)), cf, cuvs, np.repeat(np.linspace(.9, .45, len(prof)), n))

# ── breezers ──
G, W, H, M, F, FUV = (pa[k] for k in ("G", "W", "H", "M", "F", "FUV"))
Pp, Np, H2 = finish(G, W, H, M, F, np.r_[pa["hem"], pa["waist"]], 1 - ramp(2.03, 2.25, G[:, 1]), .8)
tuck = ramp(2.92, 3.30, Pp[:, 1]); Pp[:, [0, 2]] *= (1 - np.array([.17, .23]) * tuck[:, None])  # (under the sweater: drawn in)
aop = shade(H2, F, [(H1, sw["F"])])
emit(Pp, Np, W, F, FUV, aop)
lip(G, Pp, Np, W, F, FUV, pa["hem"], [(.008, -.010), (.026, -.008), (.034, .02), (.050, .14)], aop, lambda u: np.array([0, -1.0]))
# ── socks ──
Ps, Fs = pa["sG"], pa["sF"]; Ns = vertex_normals(Ps, Fs)
aos = np.clip(1 - .55 * ramp(2.0, 2.2, Ps[:, 1]) - .3 * ramp(1.05, .95, Ps[:, 1]), .3, 1)
emit(Ps, Ns, pa["sW"], Fs, pa["sFUV"], aos)

# ── the sheet: shade, and a relief drawn by place (heights in ft) ──
def raster(U, V):
    img = np.ones((SIZE, SIZE)); 
    for q, v in zip(U.reshape(-1, 3, 2) * SIZE - .5, V.reshape(-1, 3)):
        lo = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(q.max(0)).astype(int) + 2, SIZE)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(d) < 1e-9: continue
        a = ((q[1, 1] - q[2, 1]) * (X - q[2, 0]) + (q[2, 0] - q[1, 0]) * (Y - q[2, 1])) / d; b = ((q[2, 1] - q[0, 1]) * (X - q[2, 0]) + (q[0, 0] - q[2, 0]) * (Y - q[2, 1])) / d
        ok = (a > -.1) & (b > -.1) & (a + b < 1.1); img[Y[ok], X[ok]] = (a * v[0] + b * v[1] + (1 - a - b) * v[2])[ok]
    return np.clip(img, 0, 1)
AO = np.ones((SIZE, SIZE))
for U, v in SHEET: r = raster(U, v); AO = np.minimum(AO, r)
yy, xx = np.mgrid[0:SIZE, 0:SIZE]; u, v = (xx + .5) / SIZE, (yy + .5) / SIZE; du = np.abs(u - .5)
def noise(x, y, s=0):
    i, j = np.floor(x), np.floor(y); fx, fy = x - i, y - j; fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    h = lambda a, b: (np.sin(a * 127.1 + b * 311.7 + s * 17.3) * 43758.5453) % 1
    return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy
def seam(d, w=.0016): return -.006 * np.exp(-(d / w) ** 2) + .0022 * np.exp(-((np.abs(d) - .0036) / .0011) ** 2)
def stitch(d, along, at=.0036): return -.0022 * np.exp(-((np.abs(d) - at) / .0008) ** 2) * (np.sin(along * SIZE * .9) > -.2)
rel = np.zeros((SIZE, SIZE)); rough = np.full((SIZE, SIZE), .85)
sock, pants = (v < .3) & (du > .18), (v > .85) | ((v > .72) & (du > .13)); jer = ~sock & ~pants
dip = np.interp(du, [0, .027, .044, .058, .08, .106, .136, .163], [0, .003, .0065, .0108, .0195, .0265, .0245, .015])
hemd = np.where(v < .5, v - .162, .845 - v) - dip
arm = du - .152
j = seam(arm) * ((v > .345) & (v < .655)) + stitch(arm, v, .0050) * ((v > .345) & (v < .655))
j += -.004 * np.exp(-((hemd - .0085) / .0009) ** 2) + stitch(hemd - .0085, u, .0016) + .003 * ramp(.0085, .0065, hemd)
j += seam(v - (.345 + .10 * ramp(0, .15, du)), .0013) * (du < .152) * .8   # the yoke across his back
cu = .380 - du; j += (-.004 * np.exp(-((cu - .012) / .0009) ** 2) + .002 * ramp(.012, .010, cu)) * (du > .2) * (v > .3) * (v < .7)
# small creases where cloth is worked: the bend of the elbow, the armpit, the small of the back
bend = np.exp(-((du - .272) / .045) ** 2) * (v > .3) * (v < .7) + .8 * np.exp(-(((du - .15) / .04) ** 2 + ((np.abs(v - .5) - .15) / .05) ** 2)) + .5 * np.exp(-((hemd - .09) / .05) ** 2) * (du < .17)
w1 = noise(u * 34 + 3 * noise(u * 7, v * 7, 1), v * 13 + 2 * noise(u * 5, v * 9, 2), 3); w2 = noise(u * 15 + 4 * noise(u * 6, v * 5, 5), v * 40 + 2 * noise(u * 9, v * 4, 6), 4)
crease = lambda w: 1 - np.abs(2 * w - 1)
j += .017 * bend * (crease(np.where(du > .2, w1, w2)) ** 2 - .33)
rel += j * jer
pu = (du - .142) / .335; pv = (v - .742) / .236
side_ = np.abs(pu - .5) * .335
p_ = seam(side_ - .030, .0014) + seam((pv - .55) * .236, .0014) * (side_ < .030) * 0 + seam((pv - .965) * .236, .0010) + stitch((pv - .93) * .236, u, .001)
p_ += .010 * ramp(.034, .030, side_) * ramp(.30, .34, pv) * ramp(.93, .89, pv)  # the thigh pad's panel stands proud
p_ += .010 * (crease(noise(u * 26 + 3 * noise(u * 8, v * 8, 8), v * 22, 9)) ** 2 - .33) * (1 - .6 * ramp(.034, .028, side_))
rel += p_ * pants
su, sv = (du - .205) / .262, (v - .025) / .258
s_ = .0035 * np.sin(su * 2 * np.pi * 46) * .35
s_ += .012 * (crease(noise(su * 7, sv * 44 + 3 * noise(su * 5, sv * 9, 11), 12)) ** 2 - .33) * (np.exp(-((sv - .93) / .07) ** 2) + .7 * np.exp(-((sv - .24) / .06) ** 2) * (np.abs(su - .5) > .28))
s_ += .006 * (np.abs(np.abs(su - .5) - .20) < .008) * (sv > .3) * (sv < .85)  # the shin pad's edges
rel += s_ * sock
rough[pants] = .55; rough[sock] = .92
FT = 1 / 7.0  # sheet widths a foot, near enough
gx, gy = np.gradient(rel, axis=1) * SIZE * FT, np.gradient(rel, axis=0) * SIZE * FT
nn = np.stack([-gx, gy, np.ones_like(gx)], -1); nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
def save(name, a):
    im = bpy.data.images.new(name, SIZE, SIZE, is_data=True); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((SIZE, SIZE, 1))], -1)[::-1].astype("f4").ravel()); im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()
save("new_cloth_n", nn * .5 + .5); save("new_cloth_r", np.stack([AO, rough, 0 * AO], -1))

# ── gear, and the stick's place on the bones (the game draws the stick itself; it looks for these) ──
for i in range(int(ge["n"])): PARTS.append((str(ge[f"group{i}"]), ge[f"P{i}"], ge[f"N{i}"], ge[f"uv{i}"], ge[f"W{i}"]))
# what shows between sleeve and glove: a black sleeve on his forearm, into the glove
for s_ in (1, -1):
    ys, m_ = [4.05, 3.8, 3.55, 3.40, 3.28, 3.15], 14
    side = "L" if s_ > 0 else "R"; cx = J[f"hand_{side}"][0]
    v_, f_, w_ = [], [], []
    for y_ in ys:
        t_ = ramp(4.05, 3.15, y_); r_ = .165 - .045 * t_; cxy = J[f"forearm_{side}"] * (1 - ramp(4.178, 3.312, y_)) + J[f"hand_{side}"] * ramp(4.178, 3.312, y_)
        for i in range(m_):
            a_ = 2 * np.pi * i / m_; v_.append([cxy[0] + r_ * np.cos(a_), y_, cxy[2] + r_ * np.sin(a_)])
            w = np.zeros(len(BONES)); h_ = ramp(3.42, 3.22, y_); k_ = ramp(4.1, 3.5, y_) * .5; w[B[f"hand_{side}"]] = h_; w[B[f"foretwist_{side}"]] = (1 - h_) * k_; w[B[f"forearm_{side}"]] = (1 - h_) * (1 - k_); w_.append(w)
    for r in range(len(ys) - 1):
        for i in range(m_): f_.append([r * m_ + i, r * m_ + (i + 1) % m_, (r + 1) * m_ + (i + 1) % m_, (r + 1) * m_ + i])
    v_, f_, w_ = np.array(v_), np.array(f_), np.array(w_); n_ = vertex_normals(v_, f_)
    if (n_[:, 0] * (v_[:, 0] - cx)).sum() < 0: f_ = f_[:, ::-1]; n_ = -n_
    # and a dark floor in the glove's cuff, so nobody looks through it
    k0 = len(v_); ctr_ = J[f"hand_{side}"] + [0, -.075, 0]; ring_ = np.array([ctr_ + [.145 * np.cos(2 * np.pi * i / m_), 0, .150 * np.sin(2 * np.pi * i / m_)] for i in range(m_)])
    v_ = np.r_[v_, ring_, [ctr_ + [0, .03, 0]]]; hw = np.zeros(len(BONES)); hw[B[f"hand_{side}"]] = 1; w_ = np.r_[w_, np.tile(hw, (m_ + 1, 1))]; n_ = np.r_[n_, np.tile([0, 1., 0], (m_ + 1, 1))]
    f_ = np.r_[f_, [[k0 + m_, k0 + (i + 1) % m_, k0 + i, k0 + i] for i in range(m_)]]
    T = np.array([[f[i] for i in t] for f in f_ for t in ((0, 1, 2), (0, 2, 3))]).ravel()
    PARTS.append(("gear", v_[T], n_[T], np.full((len(T), 2), (.95, .2)), w_[T]))
# the visor's cut edge catches the light: a thin bright band along it
i = next(i for i in range(int(ge["n"])) if str(ge[f"group{i}"]) == "visor"); V = ge[f"P{i}"]; VN = ge[f"N{i}"]
key = lambda p: tuple(np.round(p, 4)); seen = {}
for t in range(0, len(V), 3):
    for a, b, c in ((0, 1, 2), (1, 2, 0), (2, 0, 1)): seen.setdefault(tuple(sorted((key(V[t + a]), key(V[t + b])))), []).append((t + a, t + b, t + c))
ev, en = [], []
for q in seen.values():
    if len(q) != 1: continue
    a, b, c = q[0]
    if min(V[a][1], V[b][1]) > 5.88: continue  # (its top is under the brow)
    e_ = V[b] - V[a]; d_ = V[c] - V[a]; d_ = d_ - e_ * (d_ @ e_) / max(e_ @ e_, 1e-12); d_ /= max(np.linalg.norm(d_), 1e-9)
    for lift, flip in ((.003, 1), (-.003, -1)):
        q_ = [V[a] + VN[a] * lift, V[b] + VN[b] * lift, V[b] + VN[b] * lift + d_ * .007, V[a] + VN[a] * lift + d_ * .007]
        o_ = (0, 1, 2, 0, 2, 3); nn_ = np.cross(q_[1] - q_[0], q_[2] - q_[0]) @ VN[a] * flip
        if nn_ < 0: o_ = o_[::-1]
        ev += [q_[k] for k in o_]; en += [(VN[a] * flip) for _ in o_]
ev, en = np.array(ev), np.array(en); PARTS.append(("helmet", ev, en, np.full((len(ev), 2), (.95, .11)), np.eye(len(BONES))[np.full(len(ev), B["head"])]))
NAMES = BONES + ["stick", "stick_blade"]
pad = lambda W, k=None: np.c_[W, np.zeros((len(W), 2))] if k is None else np.eye(len(NAMES))[np.full(len(W), NAMES.index(k))]
def marks(p, bone):
    p = np.array(p, float); return ("gear", p, np.tile([0, 1., 0], (len(p), 1)), np.full((len(p), 2), .95), pad(np.zeros((len(p), len(BONES))), bone))
PARTS.append(marks([(0, .49, 0), (.01, 5.627, 0), (-.01, 5.627, 0)], "stick"))
PARTS.append(marks([(.530, 0, -.0103), (.550, 0, -.0103), (.5390, .02, -.0101)], "stick_blade"))
GROUPS = ("clothes", "gear", "helmet", "visor")  # (the game leaves out the last two when it has today's helmet)
allp = {k: [] for k in GROUPS}
for g, p, n, uv, w in PARTS: allp[g].append((p, n, uv, w if w.shape[1] == len(NAMES) else pad(w)))
rows, groups = [], []
at = 0
for g in GROUPS:
    c_ = sum(len(x[0]) for x in allp[g]); groups.append({"group": g, "start": at, "count": c_}); at += c_; rows += allp[g]
P, N, UV, W = (np.concatenate([r[i] for r in rows]) for i in range(4))
top = np.argsort(-W, 1)[:, :4]; wt = np.take_along_axis(W, top, 1); wt /= wt.sum(1, keepdims=True)
assert np.isfinite(P).all() and np.isfinite(N).all() and np.isfinite(wt).all()
faces = ge["faces"]; g0 = next(g["start"] for g in groups if g["group"] == "gear")  # (the head is the first of the gear)
head = json.dumps({"faces": {"n": len(faces), "start": g0, "count": faces.shape[2]}, "count": len(P), "bones": NAMES, "groups": groups, "stickLen": 5.627}).encode(); head += b" " * (-(len(head) + 4) % 4)
with open(os.path.join(OUT, "new_skater.bin"), "wb") as fh:
    fh.write(struct.pack("<I", len(head)) + head)
    for a in (P, N, UV, wt): fh.write(np.asarray(a, "<f4").tobytes())
    fh.write(top.astype("u1").tobytes())
    fh.write(np.concatenate([faces, np.zeros((*faces.shape[:3], 1))], -1).astype("<f2").tobytes())  # per face: how far each point and its normal move
print("PACKED", len(P) // 3, "triangles", {g["group"]: g["count"] // 3 for g in groups}, "box", P.min(0).round(2), P.max(0).round(2), "shade", AO[AO < .999].mean().round(2))
