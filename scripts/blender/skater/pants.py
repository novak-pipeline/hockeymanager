"""
Breezers and socks, on the kit sheet's own corners: each leg one piece round the thigh. The breezers are hung like the
sweater (stiffer cloth, over thigh and hip pads); the socks are drawn tight over shin pads.
  blender -b --factory-startup -P pants.py -- <out.npz> [--pics=prefix]
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import args  # noqa: E402
from hang import FORM, hang  # noqa: E402
from rig import *  # noqa: E402,F403

OUT = args()[0]
PICS = next((a[7:] for a in args() if a.startswith("--pics=")), None)
opt = lambda k, d: next((float(a.split("=")[1]) for a in args() if a.startswith(f"--{k}=")), d)
NC, NR = 32, 30
WAIST, CROTCH, KNEE = 4.02, 2.93, opt("knee", 2.02)
rows = np.linspace(WAIST, KNEE, NR + 1)
k0 = int(np.argmin(np.abs(rows - CROTCH)))
rows[:k0 + 1], rows[k0:] = np.linspace(WAIST, CROTCH, k0 + 1), np.linspace(CROTCH, KNEE, NR - k0 + 1)
c = np.linspace(0, 1, NC + 1)
P1, UV = np.zeros((NR + 1, NC + 1, 3)), np.zeros((NR + 1, NC + 1, 2))
sup = lambda a, w, d, e: (np.abs(np.cos(a) / w) ** e + np.abs(np.sin(a) / d) ** e) ** (-1 / e)
for r, y in enumerate(rows):
    a = np.pi / 2 - np.pi * c  # centre front, round his left side, centre back
    w, d = np.interp(y, [2.9, 3.4, 4.02], [.72, .665, .56]), np.interp(y, [2.9, 3.4, 4.02], [.50, .50, .41])
    q = sup(a, w, d, 2.6)
    seat = np.stack([np.maximum(np.cos(a) * q, 0), np.full(NC + 1, y), np.sin(a) * q - .04], 1)
    b = np.pi - 2 * np.pi * c  # round the leg from the inside seam: front, outside, back
    t = (y - KNEE) / (CROTCH - KNEE)
    w, d, cx = np.interp(t, [0, .5, 1], [.350, .390, .385]), np.interp(t, [0, .5, 1], [.395, .450, .46]), np.interp(t, [0, 1], [.445, .36])
    q = sup(b, w, d, 2.2)
    leg = np.stack([cx + np.cos(b) * q, np.full(NC + 1, y), np.sin(b) * q - .01], 1)
    k = float(ramp(CROTCH + .38, CROTCH, y))
    if r < k0: k *= .8
    P1[r] = seat * (1 - k) + leg * k
    if r < k0: P1[r, [0, -1], 0] = 0
    UV[r] = np.stack([.5 + .142 + .335 * c, np.full(NC + 1, .742 + (.978 - .742) * r / NR)], 1)
P1[k0:, [0, -1]] = P1[k0:, [0, -1]].mean(1, keepdims=True)
P, F, FUV, ids = [], [], [], {}
for s_ in (1, -1):
    I = np.zeros((NR + 1, NC + 1), int)
    for r in range(NR + 1):
        for i in range(NC + 1):
            if r > k0 and i == NC: I[r, i] = I[r, 0]
            elif r == k0 and i == NC: I[r, i] = I[r, 0]
            elif s_ < 0 and i in (0, NC) and r <= k0: I[r, i] = ids[1][r, i]
            else: P.append(P1[r, i] * [s_, 1, 1]); I[r, i] = len(P) - 1
    ids[s_] = I
    for r in range(NR):
        for i in range(NC):
            q = [(r, i), (r + 1, i), (r + 1, i + 1), (r, i + 1)]
            if s_ < 0: q = q[::-1]
            F.append([I[x] for x in q]); FUV.append([[.5 + s_ * (UV[x][0] - .5), UV[x][1]] for x in q])
P, F, FUV = np.array(P), np.array(F), np.array(FUV)
nrm = vertex_normals(P, F)
if nrm[ids[1][NR // 2 + 5, NC // 2]][0] < 0: F, FUV = F[:, ::-1], FUV[:, ::-1]
E = edges_of(F)
hem = np.r_[ids[1][NR], ids[-1][NR]]; waist = np.r_[ids[1][0], ids[-1][0]]
free = np.ones(len(P)); free[np.r_[hem, waist]] = 0
P = smooth(P, E, 10, .5, free)
W = np.zeros((len(P), len(BONES)))
th = ramp(3.62, 2.98, P[:, 1])
left = np.where(P[:, 1] < CROTCH - .02, (P[:, 0] > 0) * 1.0, ramp(-.16, .16, P[:, 0]))
up = .5 * ramp(3.6, 4.0, P[:, 1])
W[:, B["hips"]] = (1 - th) * (1 - up); W[:, B["spine"]] = (1 - th) * up
W[:, B["thigh_L"]], W[:, B["thigh_R"]] = th * left, th * (1 - left)
W = limit4(smooth(W, E, 4, .5))
hold = np.maximum(ramp(3.35, 3.75, P[:, 1]), 0) * .9
# (over thicker thigh pads than the sweater is hung on)
form = [f if not f[0].startswith("thigh") else (f[0], (np.sign(f[1][0]) * .40, 2.74, 0), (.32, .66, .42), 2.5) for f in FORM]
H, M = hang(OUT, P, P, W, F, hold, {}, OPEN, lambda k, d: opt(k, {"bend": 60, "tension": 80, "compress": 60}.get(k, d)), form=form, pics=PICS, dry="--dry" in args())

# ── socks over shin pads ──
NC2, NR2 = 24, 30
sy = np.linspace(2.30, .86, NR2 + 1)
key = lambda *v: np.interp(-sy, -np.array([2.30, 2.12, 1.96, 1.80, 1.55, 1.25, 1.02, .92, .86]), v)
fr = key(.25, .290, .325, .285, .262, .238, .205, .188, .178)   # out to the front: knee cap, shin ridge
bk = key(.22, .220, .215, .250, .285, .270, .215, .190, .180)   # to the back: calf
sd_ = key(.25, .272, .285, .262, .262, .250, .210, .188, .172)
Sp, Si = [], {}
b = np.linspace(0, 2 * np.pi, NC2 + 1)  # from the middle of the back
for r in range(NR2 + 1):
    cx = -np.cos(b); sx = np.sin(b)
    z = np.where(cx > 0, cx * fr[r], cx * bk[r])
    box = 1 + .07 * np.sin(2 * b) ** 2  # the pad's flat sides
    Sp.append(np.stack([.444 + sx * sd_[r] * box, np.full(NC2 + 1, sy[r]), z * box], 1))
Sp = np.array(Sp)
SP, SF, SUV = [], [], []
for s_ in (1, -1):
    I = np.zeros((NR2 + 1, NC2 + 1), int)
    for r in range(NR2 + 1):
        for i in range(NC2 + 1):
            if i == NC2: I[r, i] = I[r, 0]
            else: SP.append(Sp[r, i] * [s_, 1, 1]); I[r, i] = len(SP) - 1
    for r in range(NR2):
        for i in range(NC2):
            q = [(r, i), (r + 1, i), (r + 1, i + 1), (r, i + 1)]
            if s_ < 0: q = q[::-1]
            SF.append([I[x] for x in q]); SUV.append([[.5 + s_ * (.205 + .262 * x[1] / NC2), .025 + .258 * x[0] / NR2] for x in q])
SP, SF, SUV = np.array(SP), np.array(SF), np.array(SUV)
n2 = vertex_normals(SP, SF)
if (n2[:, 0] * (SP[:, 0] - np.sign(SP[:, 0]) * .444)).sum() < 0: SF, SUV = SF[:, ::-1], SUV[:, ::-1]
SW = np.zeros((len(SP), len(BONES)))
sh = ramp(2.22, 1.70, SP[:, 1]); ft = ramp(1.02, .80, SP[:, 1])
for s_, nm in ((1, "L"), (-1, "R")):
    m = np.sign(SP[:, 0]) == s_
    SW[m, B["thigh_" + nm]] = (1 - sh)[m]; SW[m, B["shin_" + nm]] = (sh * (1 - ft))[m]; SW[m, B["foot_" + nm]] = (sh * ft)[m]
np.savez(OUT, G=P, W=W, H=H, M=M, F=F, FUV=FUV, hem=hem, waist=waist, idsL=ids[1], idsR=ids[-1], sG=SP, sW=limit4(SW), sF=SF, sFUV=SUV, bones=BONES)
print("PANTS", len(P), len(F), "SOCKS", len(SP), len(SF))
