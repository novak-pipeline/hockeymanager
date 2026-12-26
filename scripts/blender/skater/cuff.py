"""
Cuts the bought skater's sleeves to length (docs/handoff/player-model.md). They were hung to end past the glove's own cuff and hid
half the glove. Nothing is hung again: every point from the elbow out takes the place, in every stored pose, of the cloth a little
further up the sleeve, so the open end hangs as loose as the cloth did there. The turned edge follows, the glove gets back the
fullness it had lost under the sleeve, and its own edge reaches further up the arm inside it, so no arm shows between the two.
After trunk.py still, before relight.mjs. Both files are changed in place; run on cut sleeves it changes nothing.
  python cuff.py <folder with whole_skater.bin and whole_sleeves.bin> [where the sleeve ends, ft from his middle]
Output is the bought model's: git-ignored folders only.
"""
import sys

import numpy as np

import pits
from sleeves import EDGE, GRASP, norm, smooth

END = 2.21  # just over the top of the glove's cuff (that starts at 2.12, his wrist is at 2.30)
FROM = 1.35  # cut from here out: above the elbow nothing changes
UP = .11  # how much further up his arm the glove's edge reaches, inside the sleeve (with twice that it ended at his elbow, and came out there when he bent it)
FOLD, FURTHEST = .3, .5  # a hung pose moves the cloth as it hung up to the first (ft), and never past the second: the two hardest-folded arms (6, 31) moved it 1.6 ft to undo their own twist, and on an arm folded like them but twisted another way that stood up as a lump beside his head
BESIDE = .5  # a hung pose is left out, and gets the plain sleeve, when more than this share of the lines straight out from the forearm's middle meet no cloth: the arm had come out of the sleeve while it hung (5 of 32), the cloth lay beside it, and the glove's edge stood in the open
REST, KEEP = .25, .4  # the open end rests on the glove's cuff: what stands out further than this from the arm's middle keeps so much of it (it was 65 cm round, a real one is about 40, and stood round the hand like a bucket)
SLIDE = .06  # and on an arm held straight up it slides so far back
MID = np.array([5.03, -.26])  # the forearm's middle line (height, depth)


def cut(x, end, was):
    """Where on the long sleeve a point of the short one lies."""
    return x - (was - end) * np.clip((x - FROM) / (was - FROM), 0, 1) ** 1.4


def on(P, T, Q):
    """For each of Q the triangle of P it lies on, and how much of each corner."""
    A, B, C = (P[T[:, k]] for k in range(3)); e1, e2 = B - A, C - A; d11, d12, d22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); den = np.maximum(d11 * d22 - d12 * d12, 1e-12); tr = np.zeros(len(Q), int); bc = np.zeros((len(Q), 3))
    for i, q in enumerate(Q):
        v = q - A; v1, v2 = (v * e1).sum(1), (v * e2).sum(1); b1, b2 = (d22 * v1 - d12 * v2) / den, (d11 * v2 - d12 * v1) / den; b = np.clip(np.stack([1 - b1 - b2, b1, b2], 1), 0, None); b /= b.sum(1, keepdims=True); j = ((b[:, :1] * A + b[:, 1:2] * B + b[:, 2:] * C - q) ** 2).sum(1).argmin(); tr[i], bc[i] = j, b[j]
    return T[tr], bc


def beside(P, T, px, row):
    """The hung poses whose sleeve has left the forearm."""
    X = P.copy(); i = row > 0; T = T[(P[T, 0] > 1.1).all(1) & (row[T] > 0).all(1)]; out = []
    for k in range(px.shape[1]):
        X[i] = P[i] + px[row[i] - 1, k, 0, :3]; A, B, C = (X[T[:, j]] for j in range(3)); e1, e2 = B - A, C - A; miss = []
        for x in np.arange(FROM, 1.95, .1):
            for a in np.arange(0, 2 * np.pi, np.pi / 4):
                d = np.array([0, np.sin(a), np.cos(a)]); p = np.cross(d, e2); det = (e1 * p).sum(1); det = np.where(abs(det) < 1e-12, 1e-12, det); s = np.array([x, *MID]) - A; u = (s * p).sum(1) / det; q = np.cross(s, e1); v = q @ d / det
                miss.append(not ((u >= 0) & (v >= 0) & (u + v <= 1) & ((e2 * q).sum(1) / det > 0)).any())
        if np.mean(miss) > BESIDE: out.append(k)
    return out


if __name__ == "__main__":
    L = pits.load(sys.argv[1]); end = float(sys.argv[2]) if len(sys.argv) > 2 else END; o, h, px, row = L["o"], L["h"], L["px"], L["row"]; P, N, W, u = o["P"].copy(), o["N"].copy(), L["W"].copy(), h["unique"]; kit = o["kit"]
    S = o["pt"][:h["groups"][0]["count"]].reshape(-1, 3); PLAIN = beside(P, S[(P[S, 1] > 4.3).all(1) & (o["own"][S, 0] < .6665).all(1)], px, row); print("hung beside the arm, left out:", *PLAIN)
    far_ = np.linalg.norm(px[:, :, 0, :3], axis=2); most = np.where(far_ > FOLD, FOLD + (FURTHEST - FOLD) * np.tanh((far_ - FOLD) / (FURTHEST - FOLD)), far_); px[:, :, 0, :3] *= (most / np.maximum(far_, 1e-9))[:, :, None]; px[:, PLAIN, 0] = 0; px[:, PLAIN, 1, 3] = 0; g_ = np.zeros(len(px), int); g_[row[row > 0] - 1] = np.flatnonzero(row > 0); px[:, PLAIN, 1, :3] = N[g_][:, None]; print("moves held back:", ' '.join(f"{k}:{n}" for k, n in enumerate((far_ > FOLD).sum(0)) if n), "of", len(px))
    # the turned edge: the last points of the file, three rows that repeat the edge's own places on the sheet
    x = abs(P[:, 0]); far = np.flatnonzero(x > 2.2); R = next(r for r in range(20, 2000) if 3 * r < u and x[-3 * r:].min() > 2 and np.array_equal(kit[-r:], kit[-2 * r:-r]) and np.array_equal(kit[-r:], kit[-3 * r:-2 * r])); lip = np.arange(u - 3 * R, u).reshape(3, R)
    T = o["pt"][:h["groups"][0]["count"]].reshape(-1, 3); T = T[(T < lip[0, 0]).all(1) & (o["own"][T, 0] < .6665).all(1) & (P[T, 1] > 4.3).all(1)]; cloth = np.unique(T); cloth = cloth[x[cloth] > FROM]; was = x[cloth].max()
    if was < end + .01: raise SystemExit(f"the sleeves end at {was:.3f} already")
    # each point of the lip belongs to the edge point with its place on the sheet
    edge = np.array([next(i for i in cloth[x[cloth] > was - .2] if np.array_equal(kit[i], kit[q]) and P[i, 0] * P[q, 0] > 0 and abs(P[i] - P[q]).max() < 3 * EDGE) for q in lip[0]]); mul = np.array([.5, 1, 1])
    around = lambda n, at: norm(np.stack([np.bincount(at, n[:, k], at.max() + 1) for k in range(3)], 1))[at]; weld = np.unique(P.round(4), axis=0, return_inverse=True)[1].ravel()[edge]; weld = np.unique(weld, return_inverse=True)[1]
    n0 = around(N[edge], weld); back = [P[lip[j]] - P[edge] + n0 * EDGE * mul[j] for j in range(3)]; loose = row[edge] > 0; ok = np.flatnonzero(loose)
    # laid round a straight pipe, each point finds the cloth that lies further up in the same direction from the middle of the arm
    pipe = lambda x, p: np.c_[x, .33 * norm(p[:, 1:] - MID)]; oldP, oldN, oldW, oldpx = P.copy(), N.copy(), W.copy(), px.copy(); hang = np.where(row[:, None, None, None] > 0, px[np.maximum(row - 1, 0)], 0.)
    for s in (1, -1):
        i = cloth[P[cloth, 0] * s > 0]; t = T[(oldP[T, 0] * s > FROM - .3).all(1)]; use = np.unique(t); to = np.zeros(u, int); to[use] = np.arange(len(use)); tr, bc = on(pipe(oldP[use, 0] * s, oldP[use]), to[t], pipe(cut(oldP[i, 0] * s, end, was), oldP[i])); tr = use[tr]
        lay = lambda a: np.einsum("nk,nk...->n...", bc, a[tr]); P[i], N[i], W[i] = lay(oldP), norm(lay(oldN)), lay(oldW); r = row[i] > 0; q = lay(hang); q[:, :, 1, :3] = norm(q[:, :, 1, :3]); px[row[i[r]] - 1] = q[r]
    # the end comes in over its last stretch, in every pose, and slides back as far as that pose holds the forearm up
    A = np.array(L["at"]); high = np.clip(-(A[:, 3:6] * A[:, 6:9]).sum(1) / np.maximum(np.linalg.norm(A[:, 6:9], axis=1), 1e-9), 0, 1); w = smooth(1.7, end - .04, abs(P[cloth, 0])); line = np.array([5.03, -.25])
    def end_(X, w, up, s): d = X[:, 1:] - line; r = np.linalg.norm(d, axis=1); to = np.where(r > REST, REST + (r - REST) * KEEP, r); X[:, 1:] = line + d * (1 + (to / np.maximum(r, 1e-9) - 1) * w)[:, None]; X[:, 0] -= s * SLIDE * up * w; return X
    side = np.sign(P[cloth, 0]); base = P[cloth].copy(); r = row[cloth] > 0; q = row[cloth[r]] - 1
    for k in range(px.shape[1]): px[q, k, 0, :3] = end_(base[r] + px[q, k, 0, :3], w[r], high[k], side[r]) - base[r]
    fix = ~r; P[cloth[fix]] = end_(base[fix], w[fix], 0, side[fix])
    n1 = around(N[edge], weld); turn = lambda nd: np.stack([around(nd[:, k], np.unique(weld[ok], return_inverse=True)[1]) for k in range(nd.shape[1])], 1); pn = turn(px[row[edge[ok]] - 1, :, 1, :3])
    for j in range(3): P[lip[j]] = P[edge] + back[j] - n1 * EDGE * mul[j]; W[lip[j]] = W[edge]; q = row[lip[j][ok]] - 1; px[q, :, 0, :3] = px[row[edge[ok]] - 1, :, 0, :3] - (pn - n1[ok][:, None]) * EDGE * mul[j]
    # the glove: the fullness it had to give up under the long sleeve, and an edge that reaches up inside the short one
    g = next(q for q in h["groups"] if q["group"] == "gear"); glove = np.unique(o["pt"][g["start"]:g["start"] + g["count"]]); glove = glove[(o["own"][glove] < .5).all(1) & (P[glove, 1] > 4.3) & (abs(P[glove, 0]) > 2)]; x = abs(P[glove, 0]); k = GRASP * smooth(2.12, 2.25, x) * smooth(2.56, 2.4, x); mid = np.array([5.03, -.25])
    P[glove, 1:] = (P[glove, 1:] - mid * k[:, None]) / (1 - k[:, None]); up = smooth(2.17, 2.13, x); P[glove, 0] -= np.sign(P[glove, 0]) * UP * up; P[glove, 1:] += (mid - P[glove, 1:]) * .15 * up[:, None]
    for s, side in ((1, "Left"), (-1, "Right")): i = glove[P[glove, 0] * s > 0]; e = np.zeros(W.shape[1]); e[h["bones"].index(side + "LowerArm_twist_01")] = 1; W[i] += (e - W[i]) * up[P[glove, 0] * s > 0][:, None]  # (inside the sleeve it goes with the sleeve)
    # into the files, four bones a point as the game has it
    hit = np.unique(np.concatenate([cloth, lip.ravel(), glove[up > 0]])); I = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, I, 1); V /= np.maximum(V.sum(1, keepdims=True), 1e-9); w4, b4 = o["W"].copy(), o["B"].copy(); w4[hit], b4[hit] = V[hit], I[hit]
    buf, at = L["raw"]; out = bytearray(buf); out[at:at + u * 24] = P.astype("<f4").tobytes() + N.astype("<f4").tobytes(); out[at + u * 40:at + u * 56] = w4.astype("<f4").tobytes(); out[len(buf) - u * 4:] = b4.astype("u1").tobytes(); open(L["files"][0], "wb").write(out)
    out = bytearray(L["b"]); c = px.astype("<f2").tobytes(); out[L["sl"]:L["sl"] + len(c)] = c; open(L["files"][1], "wb").write(out)
    print(f"SLEEVES cut from {was:.3f} to {abs(P[cloth, 0]).max():.3f} ft: {len(cloth)} points, {R} on the turned edge; glove {len(glove)} points, its edge at {abs(P[glove, 0]).min():.3f}")
