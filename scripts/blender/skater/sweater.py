"""
The new sweater: cut from a flat pattern the shape of the kit sheet (one piece: back, over the shoulders, front, a sleeve
each side), sewn, and hung in Blender's cloth solver on a padded man made of plain shapes, in the pose he plays in.
  blender -b --factory-startup -P sweater.py -- <out.npz> [--pics=prefix]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import args  # noqa: E402
from hang import hang  # noqa: E402
from rig import *  # noqa: E402,F403

OUT = args()[0]
PICS = next((a[7:] for a in args() if a.startswith("--pics=")), None)
opt = lambda k, d: next((float(a.split("=")[1]) for a in args() if a.startswith(f"--{k}=")), d)

# ── the pattern ──
FINE = int(opt("fine", 1))
NU, NB, NY, NS = 40 * FINE, 22 * FINE, 14 * FINE, 28 * FINE  # across, hem to armpit, armpit to shoulder, along a sleeve
# (hung on the game's own grid: on a finer one the solver makes tissue paper of it, hundreds of small creases)
HEM_DIP = np.array([[0, 0], [.027, .003], [.044, .0065], [.058, .0108], [.08, .0195], [.106, .0265], [.136, .0245], [.167, .013]])
BACK_HEM, FRONT_HEM, CUFF, MID = .162, .845, .380, .5
ARMPIT_B, ARMPIT_F = .345, .655
ARMPIT_Y, HEM_Y, SEAM_X = 4.56, opt("hem", 3.10), .66
CZ = -.04


def ring(y, n, front):
    """n + 1 points round the front (his right to his left) or the back of the body at height y; the side seam sits a little forward."""
    t = ramp(ARMPIT_Y, HEM_Y, y)
    w, d, e = .66 + .05 * t, .50 + .10 * t, 2.7
    a = np.linspace(0, 2 * np.pi, 4001)
    c, s = np.cos(a), np.sin(a)
    r = (np.abs(c / w) ** e + np.abs(s / d) ** e) ** (-1 / e)
    P = np.stack([c * r, s * r], 1)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    seam = .055 * L[-1]  # (the front is the narrower piece)
    lo, hi = (L[-1] / 2 - seam, seam) if front else (L[-1] / 2 + 0 - seam, L[-1] + seam)
    at = np.linspace(lo, hi, n + 1)
    x, z = np.interp(at % L[-1], L, P[:, 0]), np.interp(at % L[-1], L, P[:, 1])
    return np.stack([x, np.full(n + 1, y), z + CZ], 1)


s = np.linspace(-1, 1, NU + 1)
ROWS = 2 * NB + 2 * NY + 1  # back hem ... shoulder line ... front hem
body, uv = np.zeros((ROWS, NU + 1, 3)), np.zeros((ROWS, NU + 1, 2))
top_y = 5.53 - .09 * np.abs(s) ** 1.8
top = np.stack([s * SEAM_X, top_y, np.full(NU + 1, CZ - .03)], 1)
for j in range(NB + 1):
    y = HEM_Y + (ARMPIT_Y - HEM_Y) * j / NB
    body[j], body[ROWS - 1 - j] = ring(y, NU, False), ring(y, NU, True)
for j in range(1, NY + 1):
    f = np.pi / 2 * j / NY
    up, out = math.sin(f) ** (2 / 2.5), math.cos(f) ** (2 / 2.5)
    for front in (0, 1):
        base = body[ROWS - 1 - NB if front else NB]
        d = (1 if front else -1) * .50 * (1 - np.abs(s * .78) ** 2.7) ** (1 / 2.7) + CZ
        k = ramp(0, .5, j / NY)
        z0 = base[:, 2] * (1 - k) + d * k
        P = np.stack([base[:, 0] * (1 - k) + s * SEAM_X * k, ARMPIT_Y + (top_y - ARMPIT_Y) * up, CZ + (z0 - CZ) * out + (top[:, 2] - CZ) * (1 - out)], 1)
        body[ROWS - 1 - NB - j if front else NB + j] = P
hw_b, hw_f = .1667, .1155
for j in range(ROWS):
    if j <= NB: v, hw = BACK_HEM + (ARMPIT_B - BACK_HEM) * j / NB, hw_b + (.152 - hw_b) * ramp(.6, 1, j / NB)
    elif j < ROWS - 1 - NB: v, hw = ARMPIT_B + (ARMPIT_F - ARMPIT_B) * (j - NB) / (2 * NY), .152
    else: v, hw = ARMPIT_F + (FRONT_HEM - ARMPIT_F) * (j - (ROWS - 1 - NB)) / NB, .152 + (hw_f - .152) * ramp(0, .4, (j - (ROWS - 1 - NB)) / NB)
    du = np.abs(s) * hw
    dip = np.interp(du, HEM_DIP[:, 0], HEM_DIP[:, 1])
    e = min(v - BACK_HEM, FRONT_HEM - v)
    lift = dip * (1 - ramp(0, .13, e))
    uv[j] = np.stack([.5 + s * hw, np.where(v < .5, v + lift, v - lift)], 1)

# a sleeve: the armhole's loop runs down the arm
A = np.array([math.sin(math.radians(OUT_DEG)), -math.cos(math.radians(OUT_DEG)), 0])
SH, ACROSS = J["upperarm_L"], np.array([-A[1], A[0], 0])
LEN = opt("sleeve", 1.80)
sleeve, suv = np.zeros((NS + 1, 2 * NY + 1, 3)), np.zeros((NS + 1, 2 * NY + 1, 2))
hole = body[NB:ROWS - NB, -1].copy()
a = np.linspace(0, 2 * np.pi, 2 * NY + 1)
for k in range(NS + 1):
    t = k / NS
    at = SH + A * (.02 + LEN * t) + ACROSS * (-.02 * math.sin(np.pi * t))
    r = np.interp(t, [0, .25, .5, .72, .9, 1], [.40, .37, .345, .32, .265, .235])
    c = at + ACROSS * (-np.cos(a) * r)[:, None] + np.array([0, 0, 1]) * (-np.sin(a) * r * .97)[:, None]
    b = ramp(0, .30, t)
    sleeve[k] = (hole + A * LEN * t) * (1 - b) + c * b
    du = .152 + (CUFF - .152) * t
    v0 = uv[NB:ROWS - NB, -1, 1]
    suv[k] = np.stack([np.full(2 * NY + 1, .5 + du), .5 + (v0 - .5) * (1 - .30 * t)], 1)

# ── sew it: one list of points, seams shared ──
P, F, FUV = [], [], []
add = lambda p: (P.append(p), len(P) - 1)[1]
ib = np.zeros((ROWS, NU + 1), int)
for j in range(ROWS):
    for i in range(NU + 1):
        if j > ROWS - 1 - NB - 1 and i in (0, NU): ib[j, i] = ib[ROWS - 1 - j, i]  # the side seams
        else: ib[j, i] = add(body[j, i])
for j in range(ROWS - 1):
    for i in range(NU):
        q = [(j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1)]
        F.append([ib[a_] for a_ in q]); FUV.append([uv[a_] for a_ in q])
panel = [0] * len(F)
SL = {}
for side in (1, -1):
    ids = np.zeros((NS + 1, 2 * NY + 1), int)
    for k in range(NS + 1):
        for j in range(2 * NY + 1):
            if k == 0: ids[k, j] = ib[NB + j, NU if side > 0 else 0]
            elif j == 2 * NY: ids[k, j] = ids[k, 0]  # the seam under the arm
            else: ids[k, j] = add(sleeve[k, j] * [side, 1, 1])
    for k in range(NS):
        for j in range(2 * NY):
            q = [(k, j), (k, j + 1), (k + 1, j + 1), (k + 1, j)]
            if side < 0: q = q[::-1]
            F.append([ids[a_] for a_ in q])
            FUV.append([[.5 + side * (suv[a_][0] - .5), suv[a_][1]] for a_ in q]); panel.append(side)
    SL[side] = ids
P, F, FUV, panel = np.array(P), np.array(F), np.array(FUV), np.array(panel)
# (faces look outward: the back panel runs up, so left to right gives out)
E = edges_of(F)
n = vertex_normals(P, F)
if (n[ib[NB // 2, NU // 2]][2] > 0): F, FUV = F[:, ::-1], FUV[:, ::-1]

# the neck: cells inside an oval come out, and the cut edge is laid on the oval
NECK = np.array([.5, .512]); NR = np.array([.0315, .047])
cu = FUV.mean(1)
out = (((cu - NECK) / NR) ** 2).sum(1) >= 1
F, FUV, panel = F[out], FUV[out], panel[out]
cnt = {}
for f in F:
    for x in range(4):
        e = tuple(sorted((f[x], f[(x + 1) % 4]))); cnt[e] = cnt.get(e, 0) + 1
rim = {v for e, c_ in cnt.items() if c_ == 1 for v in e}
vuv = np.zeros((len(P), 2)); vuv[F.ravel()] = FUV.reshape(-1, 2)
neck = np.array(sorted(v for v in rim if np.abs(vuv[v] - NECK).max() < .08))
hem = np.array(sorted(rim & (set(ib[0]) | set(ib[-1]))))
cuff = np.array(sorted(rim - set(neck) - set(hem)))
print("RIMS neck", len(neck), "hem", len(hem), "cuffs", len(cuff), "points", len(P), "faces", len(F))
J0 = {}
gu, gv = uv[NB + NY, :, 0], uv[:, NU // 2, 1]
def on_body(q):  # a place on the sheet to a place on the body, near the neck
    x, y = np.interp(q[0], gu, np.arange(NU + 1)), np.interp(q[1], gv, np.arange(ROWS))
    i, j = min(int(x), NU - 1), min(int(y), ROWS - 2); x -= i; y -= j
    return (body[j, i] * (1 - x) + body[j, i + 1] * x) * (1 - y) + (body[j + 1, i] * (1 - x) + body[j + 1, i + 1] * x) * y
for v in neck:
    d = (vuv[v] - NECK) / NR
    vuv[v] = NECK + d / np.linalg.norm(d) * NR
    P[v] = on_body(vuv[v])
near = {v: vuv[v] for v in neck}
for a_, f in enumerate(F):
    for x in range(4):
        if f[x] in near: FUV[a_, x] = near[f[x]]

# ── which bone moves what ──
arm = np.zeros(len(P)); along = np.zeros(len(P)); sd = np.sign(P[:, 0])
for side in (1, -1):
    for k in range(NS + 1):
        arm[SL[side][k]] = 1; along[SL[side][k]] = .02 + LEN * k / NS
torso = arm < .5
y = P[:, 1]
W = np.zeros((len(P), len(BONES)))
h, c = 1 - ramp(3.45, 4.0, y), ramp(4.0, 4.55, y)
W[torso, B["hips"]] = h[torso]; W[torso, B["chest"]] = c[torso]; W[torso, B["spine"]] = np.clip(1 - h - c, 0, 1)[torso]
near_arm = ramp(.30, .68, np.abs(P[:, 0])) * ramp(4.5, 5.15, y)
for s_, nm in ((1, "L"), (-1, "R")):
    m = torso & (sd == s_)
    W[m] *= (1 - .75 * near_arm[m])[:, None]
    W[m, B["shoulder_" + nm]] += .75 * near_arm[m]
    m = ~torso & (sd == s_)
    q, t = along[m], along[m] / .962
    fore = ramp(.80, 1.14, q)
    up, tw = 1 - fore, 1 - ramp(.25, .75, q)
    root = 1 - ramp(-.10, .34, q)
    under = ramp(5.0, 4.7, y[m])  # under the arm the cloth stays with his side
    W[m, B["shoulder_" + nm]] = root * (1 - .8 * under); W[m, B["chest"]] = root * .8 * under
    W[m, B["uptwist_" + nm]] = (1 - root) * up * tw; W[m, B["upperarm_" + nm]] = (1 - root) * up * (1 - tw)
    ft = ramp(1.2, 1.6, q)
    W[m, B["forearm_" + nm]] = fore * (1 - ft); W[m, B["foretwist_" + nm]] = fore * ft
E = edges_of(F)
fixed = np.zeros(len(P), bool); fixed[np.r_[neck, hem, cuff]] = True
P = smooth(P, E, 25 if FINE > 1 else 8, .5, (~fixed).astype(float))
leg = .3 * ramp(3.95, 3.1, P[:, 1]) * torso * (.45 + .55 * ramp(-.3, .3, P[:, 2]))
left = ramp(-.35, .35, P[:, 0])
W *= (1 - leg)[:, None]; W[:, B["thigh_L"]] += leg * left; W[:, B["thigh_R"]] += leg * (1 - left)
W = limit4(smooth(W, E, 14 if FINE > 1 else 5, .5))
M0 = matrices(CUT)
G = unskin(P, W, M0)  # the pattern on him at rest

used = np.unique(F)  # (the points cut out of the neck go)
new = np.full(len(P), -1); new[used] = np.arange(len(used))
F, P, W, G, along, torso, vuv = new[F], P[used], W[used], G[used], along[used], torso[used], vuv[used]
neck, hem, cuff, ib, SL = new[neck], new[hem], new[cuff], new[ib], {k: new[v] for k, v in SL.items()}
E = edges_of(F)

dn = np.sqrt(((G[:, None] - G[neck][None, ::FINE]) ** 2).sum(-1).min(1))
w = 1 - ramp(.10, opt("yoke", .6), dn)
w = np.maximum(w, (1 - torso) * ramp(LEN - .22, LEN - .02, along))
w = np.maximum(w, 0)
H, M = hang(OUT, P, G, W, F, w, CUT, OPEN, opt, pics=PICS, dry="--dry" in args())
np.savez(OUT, G=G, W=W, H=H, M=M, F=F, FUV=FUV, panel=panel, neck=neck, hem=hem, cuff=cuff, ib=ib, slL=SL[1], slR=SL[-1], vuv=vuv, along=along, torso=torso,
         dims=[NU, NB, NY, NS], bones=BONES)
