"""
The front of the bought skater's sweater when he bends far (docs/SKATER-REWORK.md). Leaning on the boards his chest comes down over his
belly, there is more cloth in front than room for it, and it went through itself: its bands showed as torn shreds. Lying just clear of itself
is not enough: a deep pleat swallows the bands and looks as torn. In a pose with more than TORN crossed triangles
(leaning on the boards) the cloth between chest and hem is evened out until the slack is gone and it spans from one to the other. The
others stay as they hung: skaters bend like that in play, and with the slack their crest went up under the chest.
  python belly.py <folder with whole_skater.bin and whole_sleeves.bin> <poses.npz of trunk.py>
Runs after cuff.py, before relight.mjs; whole_sleeves.bin is changed in place. Output is the bought model's: git-ignored folders only.
"""
import sys

import numpy as np

import pits
import trunk
from sleeves import back, blend, norm, normals, skin, smooth

ROUNDS = 1500  # how long it is evened out
TORN = 100  # so many crossed triangles are a torn belly; bent skaters have up to 54
REACH = .12  # no triangle or edge there is longer than this from its middle (ft)


def crossed(X, T, E):
    """Which triangles an edge of the same sheet goes through."""
    A, e1, e2 = X[T[:, 0]], X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]; mid = X[T].mean(1); hit = np.zeros(len(T), bool)
    for lo in range(0, len(E), 400):
        e = E[lo:lo + 400]; O, D = X[e[:, 0]], X[e[:, 1]] - X[e[:, 0]]; i, n = np.nonzero((abs((O + D / 2)[:, None] - mid[None]) < REACH).all(2))
        ok = (T[n] != e[i][:, [0]]).all(1) & (T[n] != e[i][:, [1]]).all(1); i, n = i[ok], n[ok]; d = D[i]; p = np.cross(d, e2[n]); det = (e1[n] * p).sum(1); det = np.where(abs(det) < 1e-12, 1e-12, det)
        t = O[i] - A[n]; u = (t * p).sum(1) / det; q = np.cross(t, e1[n]); v = (d * q).sum(1) / det; s = (e2[n] * q).sum(1) / det; hit[n[(u > 0) & (v > 0) & (u + v < 1) & (s > 0) & (s < 1)]] = True
    return hit


if __name__ == "__main__":
    L = pits.load(sys.argv[1]); o, h, P = L["o"], L["h"], L["o"]["P"]; M = np.load(sys.argv[2])["M"]
    assert len(M) == len(L["tat"]) and abs(trunk.feature(M, h["bones"], np.array(h["joints"])) - L["tat"]).max() < .002, "not the poses this trunk was hung in"
    T = o["pt"][:h["groups"][0]["count"]].reshape(-1, 3); T = T[(o["own"][T, 0] < .6665).all(1)]; T = T[((abs(P[:, 0]) < .97) & (P[:, 1] > 3.2) & (P[:, 1] < 5.1) & (P[:, 2] > -.2))[T].all(1)]
    ids = np.unique(T); _, first, inv = np.unique(P[ids].round(4), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); to = np.full(len(P), -1); to[ids] = inv; T = to[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])]
    g = ids[first]; Q, W = P[g], L["W"][g]; row = L["trow"][g]; x, y, z = abs(Q[:, 0]), Q[:, 1], Q[:, 2]; n = len(g)
    m = (smooth(-.1, .12, z) * smooth(3.3, 3.5, y) * smooth(4.85, 4.55, y) * smooth(.95, .75, x) * (row > 0))[:, None]
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); A = np.zeros((n, n), "f4"); A[e[:, 0], e[:, 1]] = 1; A /= np.maximum(A.sum(1, keepdims=True), 1); step = np.eye(n, dtype="f4") + .5 * m.astype("f4") * (A - np.eye(n, dtype="f4"))
    look = (m[T, 0] > .3).all(1); t = T[look]; E = e[(e[:, 0] < e[:, 1]) & (m[e, 0] > .3).all(1)]; made = int(crossed(Q, t, E).sum()); print("belly", n, "points,", len(t), "triangles; crossed as made", made, flush=True)
    r = np.maximum(row - 1, 0); on = row > 0; every = np.flatnonzero(L["trow"][ids] > 0); j = inv[every]; to_ = L["trow"][ids[every]] - 1
    for k in range(len(M)):
        plain = skin(Q, W, M[k]); X0 = skin(Q + L["tx"][r, k, 0, :3] * on[:, None], W, M[k]); up = [norm(M[k, h["bones"].index(b), :, 1][None])[0] for b in ("Hips", "UpperChest")]; bend = np.degrees(np.arccos(np.clip(up[0] @ up[1], -1, 1)))
        was = int(crossed(X0, t, E).sum()) if bend > 40 else 0
        if was < TORN: continue
        X = np.linalg.matrix_power(step, ROUNDS) @ X0; left = int(crossed(X, t, E).sum())
        R = back(blend(W, M[k])[:, :, :3]); turn = lambda a: norm(np.einsum("nij,nj->ni", R, a)); d = np.einsum("nij,nj->ni", R, X - plain); f = turn(normals(X, T)) - turn(normals(plain, T))
        L["tx"][to_, k, 0, :3] = d[j] * (m[j] > 0) + L["tx"][to_, k, 0, :3] * (m[j] == 0); c = np.clip(4 * m[j], 0, 1); L["tx"][to_, k, 1, :3] = f[j] * c + L["tx"][to_, k, 1, :3] * (1 - c)
        print("pose", k, "bent", round(bend), "crossed", was, "->", left, "; most it moves", np.linalg.norm(X - X0, axis=1).max().round(2), "ft; most stored", np.linalg.norm(d, axis=1).max().round(2), flush=True)
    out = bytearray(L["b"]); c = L["tx"].astype("<f2").tobytes(); out[L["tr"]:L["tr"] + len(c)] = c; open(L["files"][1], "wb").write(out)
