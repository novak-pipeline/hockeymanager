"""
Clean armpits for the bought skater (docs/SKATER-REWORK.md). Sleeve and trunk are hung apart (sleeves.py, trunk.py) and the game adds
them up between poses: under the arm, where both move, the cloth went through itself and showed torn edges. Here the sum is taken in
many real poses, ironed there, and what the sleeve's poses hold is worked out again so that the game comes as near to it as it can;
the trunk's folds end where the armpit begins. Last step of a bake, before relight.mjs; both files are changed in place.
  python pits.py <folder with whole_skater.bin and whole_sleeves.bin> <frames.json> [bones.json to count in, else frames kept back]
Output is the bought model's: git-ignored folders only.
"""
import json
import struct
import sys

import numpy as np

import sleeves
import trunk
from sleeves import blend, dense, norm, normals, read, skin, smooth

ROUNDS, BY = 90, .6  # how long and how hard the armpit is ironed
SPREAD = 40  # and how far the pull of arm and chest is evened out there (rounds)
POSES = 900  # real men looked at
SEAM = .008  # edges nearer than this are one seam (ft)
HOLD = .02  # how strongly a stored pose keeps what it had
RARE = .3  # a man whose arm is this far from every stored pose counts for little (feature space)
CLEAN = 25  # and so does an armpit with this many turned bits left after ironing
WILD, FAR = 6, 1.5  # a blend whose inverse is larger than this (a plain turn: 1.7), or a move longer than this (ft), is not believed
NEAR = 2 * .2 ** 2  # (as sleeves.ts)


def shares(poses, x):
    """The poses the game blends for each man and how much of each (sleeves.ts sleeveShares), men by poses."""
    d = ((x[:, None] - np.array(poses)[None]) ** 2).sum(2); i = np.argsort(d, 1)[:, :5]; d = np.take_along_axis(d, i, 1); s = np.exp((d[:, :1] - d) / NEAR); s = s[:, :4] - s[:, 4:]; s /= np.maximum(s.sum(1, keepdims=True), 1e-9); out = np.zeros((len(x), len(poses))); np.put_along_axis(out, i[:, :4], s, 1); return out


def sewn(P, at, T, ids):
    """His armhole has a seam that is open by a hair: its two edges count as one place, or the ironing pulls them apart. New place numbers, without gaps."""
    to = np.zeros(ids.max() + 1, int); to[ids] = at; t = to[T]; e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1); e, c = np.unique(e[e[:, 0] != e[:, 1]], axis=0, return_counts=True); edge = np.unique(e[c == 1]); Q = np.zeros((at.max() + 1, 3)); Q[at] = P; Q = Q[edge]
    d = np.sqrt(((Q[:, None] - Q[None]) ** 2).sum(2)); np.fill_diagonal(d, 9); near = d.argmin(1); into = np.arange(at.max() + 1); i = np.flatnonzero((d.min(1) < SEAM) & (near[near] == np.arange(len(near))) & (near < np.arange(len(near)))); into[edge[i]] = edge[near[i]]; return np.unique(into[at], return_inverse=True)[1].ravel()


def load(folder):
    f = folder + "/whole_skater.bin", folder + "/whole_sleeves.bin"; h, o, raw = read(f[0]); b = open(f[1], "rb").read(); n = struct.unpack("<I", b[:4])[0]; H = json.loads(b[4:4 + n]); u, t, at = H["points"], H["trunk"], 4 + n
    row = np.frombuffer(b, "<u2", u, at).astype(int); at += (u + 1) // 2 * 4; sl = at; px = np.frombuffer(b, "<f2", H["cloth"] * H["poses"] * 8, at).reshape(H["cloth"], H["poses"], 2, 4).astype(float); at += px.size * 2; tr = at
    tx = np.frombuffer(b, "<f2", t["cloth"] * t["poses"] * 8, at).reshape(t["cloth"], t["poses"], 2, 4).astype(float); at += tx.size * 2; trow = np.frombuffer(b, "<u2", u, at).astype(int)
    return dict(files=f, h=h, o=o, raw=raw, b=b, W=dense(o, len(h["bones"])), row=row, px=px, trow=trow, tx=tx, at=H["at"], tat=t["at"], sl=sl, tr=tr)


class Zone:
    """The sweater round both armpits as one sheet: `ids` one of his points for each place, `T` its triangles, `m` how much of it is ironed."""
    def __init__(s, L):
        P, T, own = L["o"]["P"], L["o"]["pt"][:L["h"]["groups"][0]["count"]].reshape(-1, 3), L["o"]["own"]; x, y = abs(P[:, 0]), P[:, 1]; T = T[(own[T, 0] < .6665).all(1)]; T = T[((x > .28) & (x < 1.6) & (y > 3.7) & (y < 5.1))[T].any(1)]
        every = np.unique(T); _, f, inv = np.unique(P[every].round(4), axis=0, return_index=True, return_inverse=True); inv = sewn(P[every], inv.ravel(), T, every); f = np.unique(inv, return_index=True)[1]; to = np.full(len(P), -1); to[every] = inv; t = to[T]; s.T = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]; s.ids, s.every, s.inv = every[f], every, inv; s.P = P[s.ids]; x, y = abs(s.P[:, 0]), s.P[:, 1]
        s.m = smooth(4.04, 4.22, y) * smooth(.42, .6, x) * smooth(1.35, 1.1, x) * smooth(5., 4.7, y) * np.minimum.reduceat((L["row"][every] > 0)[np.argsort(inv, kind="stable")], np.r_[0, np.cumsum(np.bincount(inv))[:-1]])
        e = np.concatenate([s.T[:, [0, 1]], s.T[:, [1, 2]], s.T[:, [2, 0]]]); e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); n = len(s.ids); A = np.zeros((n, n), "f4"); A[e[:, 0], e[:, 1]] = 1; A /= np.maximum(A.sum(1, keepdims=True), 1); s.A, s.I = A, np.eye(n, dtype="f4"); s.left = s.P[:, 0] > 0
    def iron(s, rounds, by, m=None): return np.linalg.matrix_power(s.I + by * (s.m if m is None else m)[:, None].astype("f4") * (s.A - s.I), rounds)
    def torn(s, X):
        """Which triangles face against the cloth round them."""
        far = s.far @ X; fn = np.cross(X[s.T[:, 1]] - X[s.T[:, 0]], X[s.T[:, 2]] - X[s.T[:, 0]]); return ((fn * normals(far, s.T)[s.T].mean(1)).sum(1) < 0) & (s.m[s.T].mean(1) > .5)


def men(f, names):
    d = json.load(open(f))
    if "men" in d: assert d["names"] == names; return np.array([q[1] for q in d["men"]], float).reshape(-1, len(names), 4, 4).transpose(0, 1, 3, 2)[:, :, :3]
    assert d["names"] == names; return np.array([q["m"] for q in d["out"] if q["kind"] == "man"], float).reshape(-1, len(names), 3, 4)


def weigh(L, M):
    names, J = L["h"]["bones"], np.array(L["h"]["joints"]); return [shares(L["at"], sleeves.feature(M, names, J, side)) for side in ("Left", "Right")], shares(L["tat"], trunk.feature(M, names, J))


def moved(L, z, a, b, sh, k, what):
    """What is added to each point of the zone in man k: its move (what 0) or its facing (1), before his bones."""
    out = np.zeros((len(z.ids), 3)); r, q = L["row"][z.ids], L["trow"][z.ids]
    for s, side in enumerate((z.left, ~z.left)): i = side & (r > 0); out[i] = np.einsum("k,nkj->nj", a[s][k], L["px"][r[i] - 1, :, what, :3])
    if what: out = np.where((r > 0)[:, None], norm(out), L["o"]["N"][z.ids])
    i = q > 0; out[i] += np.einsum("k,nkj->nj", b[k], L["tx"][q[i] - 1, :, what, :3]) * sh[i, None]; return out


def count(L, z, M):
    a, b = weigh(L, M); w = L["W"][z.ids]; r = []
    for k in range(len(M)): bad = z.torn(skin(z.P + moved(L, z, a, b, np.ones(len(z.ids)), k, 0), w, M[k])); l = z.left[z.T[:, 0]]; r += [(bad & l).sum(), (bad & ~l).sum()]
    return f"turned bits per armpit: mean {np.mean(r):.1f}, 90% {np.percentile(r, 90):.0f}, most {max(r)}"


if __name__ == "__main__":
    L = load(sys.argv[1]); names = L["h"]["bones"]; z = Zone(L); z.far = z.iron(25, .5, np.ones(len(z.ids))); M = men(sys.argv[2], names); np.random.default_rng(5).shuffle(M); test = men(sys.argv[3], names) if len(sys.argv) > 3 else M[POSES:POSES + 60]; M = M[:POSES]
    print("before:", count(L, z, test)); a, b = weigh(L, M); n = len(z.ids); far_ = [np.sqrt(((sleeves.feature(M, names, np.array(L["h"]["joints"]), q)[:, None] - np.array(L["at"])[None]) ** 2).sum(2).min(1)) for q in ("Left", "Right")]; iron = z.iron(ROUNDS, BY); w0 = L["W"][z.ids]
    # the pull of the bones, evened out, four to a point as the game has it
    W = z.iron(SPREAD, BY) @ w0; I = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, I, 1); V /= V.sum(1, keepdims=True); hit = z.m > 0; w = w0.copy(); w[hit] = 0; w[np.flatnonzero(hit)[:, None], I[hit]] = V[hit]
    keepT = 1 - z.m; r = L["row"][z.ids]; K = len(L["at"]); G = [np.zeros((K, K)) for _ in (0, 1)]; D = np.zeros((n, K, 3)); N = np.zeros((n, K, 3)); one = np.ones(n); wild = 0
    for k in range(len(M)):
        X = iron @ skin(z.P + moved(L, z, a, b, one, k, 0), w0, M[k]); far = normals(X, z.T); R = sleeves.back(blend(w, M[k])[:, :, :3])
        d = np.einsum("nij,nj->ni", R, X - skin(z.P, w, M[k])); f = norm(np.einsum("nij,nj->ni", R, far)); t = L["trow"][z.ids] > 0
        d[t] -= np.einsum("k,nkj->nj", b[k], L["tx"][L["trow"][z.ids][t] - 1, :, 0, :3]) * keepT[t, None]
        # (a bone turned hard against its neighbour: their blend is nearly flat and its inverse throws the point across the rink. There it keeps what it had)
        lost = (np.linalg.norm(R, axis=(1, 2)) > WILD) | (np.linalg.norm(d, axis=1) > FAR); wild += lost.sum()
        for s, side in enumerate((z.left, ~z.left)): i = np.flatnonzero(lost & side); r_ = r[i]; h_ = (r_ > 0)[:, None]; q_ = L["px"][np.maximum(r_, 1) - 1]; d[i] = np.einsum("k,nkj->nj", a[s][k], q_[:, :, 0, :3]) * h_; f[i] = np.where(h_, norm(np.einsum("k,nkj->nj", a[s][k], q_[:, :, 1, :3])), L["o"]["N"][z.ids][i])
        bad = z.torn(X)
        for s, side in enumerate((z.left, ~z.left)): q = a[s][k]; on = np.flatnonzero(q); c = np.exp(-(far_[s][k] / RARE) ** 2 - ((bad & side[z.T[:, 0]]).sum() / CLEAN) ** 2); D[np.ix_(side, on)] += c * q[on][None, :, None] * d[side][:, None]; N[np.ix_(side, on)] += c * q[on][None, :, None] * f[side][:, None]; G[s] += c * np.outer(q, q)
    print(f"kept as they were: {wild} of {len(M) * n} points")
    for s, side in enumerate((z.left, ~z.left)):
        i = np.flatnonzero(side & hit & (r > 0)); old = L["px"][r[i] - 1]; lam = HOLD * np.trace(G[s]) / K; fit = lambda B, was: np.einsum("jk,nkc->njc", np.linalg.inv(G[s] + lam * np.eye(K)), B[i] + lam * was)
        m = z.m[i, None, None]; m = np.clip(3 * m, 0, 1); D[i] = fit(D, old[:, :, 0, :3]); N[i] = norm(fit(N, old[:, :, 1, :3])) * m + old[:, :, 1, :3] * (1 - m)
    # into the files: every one of his points at each place
    who = np.flatnonzero(hit[z.inv]); p, j = z.every[who], z.inv[who]; ok = L["row"][p] > 0; p, j = p[ok], j[ok]; q = L["row"][p] - 1; L["px"][q, :, 0, :3] = D[j]; L["px"][q, :, 1, :3] = N[j]; L["px"][q, :, 0, 3] *= 1 - z.m[j, None]
    g = L["trow"][p] > 0; L["tx"][L["trow"][p[g]] - 1] *= keepT[j[g], None, None, None]
    buf, at = L["raw"]; u = L["h"]["unique"]; out = bytearray(buf); V4 = np.frombuffer(buf, "<f4", u * 4, at + u * 40).reshape(-1, 4).copy(); end = len(buf) - u * 4; B4 = np.frombuffer(buf, "u1", u * 4, end).reshape(-1, 4).copy(); V4[p], B4[p] = V[j], I[j]; out[at + u * 40:at + u * 56] = V4.tobytes(); out[end:] = B4.tobytes(); open(L["files"][0], "wb").write(out)
    out = bytearray(L["b"])
    for x, o in ((L["px"], L["sl"]), (L["tx"], L["tr"])): c = x.astype("<f2").tobytes(); out[o:o + len(c)] = c
    open(L["files"][1], "wb").write(out); L = load(sys.argv[1]); print("after: ", count(L, z, test), "| points", len(np.unique(j)), "| most a pose moves one", np.linalg.norm(L["px"][np.unique(q), :, 0, :3], axis=2).max().round(2), "ft")
