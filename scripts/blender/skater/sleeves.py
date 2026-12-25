"""
Loose sleeves for the bought skater (docs/SKATER-REWORK.md): his sweater's arms let out to a real one's width, then hung over a
padded arm by a cloth simulation (sleeve_sim.py, Blender in the background) in the poses the game really uses. What each pose
does to every point goes into whole_sleeves.bin; src/render3d/sleeves.ts blends them by where the arm is.
  python sleeves.py <whole_skater.bin (whole.py)> <poses.npz (sleeve_poses)> <work folder> prep | bake <out folder>
Output is the bought model's: git-ignored folders only.
"""
import json
import os
import struct
import sys

import numpy as np

FT = .3048
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))  # (a > b: falling)
norm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
# half the sleeve's height and depth by distance out (ft), and its middle line's depth: as wide at the elbow as above it, narrower from there, its end open and a quarter wider than the glove's cuff
WIDE = np.array([[.95, .37, .38], [1.2, .335, .345], [1.55, .325, .35], [1.85, .315, .36], [2.1, .292, .385], [2.25, .28, .405], [2.45, .275, .41]])
MID = np.array([[.95, -.15], [1.2, -.17], [1.55, -.20], [2.1, -.265], [2.32, -.268]])
END = 2.45  # (where the sleeve ends: just past the glove's own cuff)
SLACK = .24  # cloth to spare along the forearm (ft): it bunches above the glove
DROP = .045  # how far the open cuff hangs under the wrist (ft)
TILT = 34  # no fold turns further than this from the lie of the cloth round it (degrees): nearly edge-on it shines as a smear with a black notch
KEEN = .8  # the light sees the folds this much steeper than they hang
DEEP = .035  # a point this far under the cloth round it lies in full shade (ft)
FOLDS = .6  # how much deeper than hung the folds are drawn: they have to be seen from the gantry
EVEN = 25  # how far the weights of his pants' legs are evened out round the leg (rounds)
TUCK = .3  # how far the top of his pants is drawn in under the sweater
GRASP = .27  # and the glove under the sleeve's edge
EDGE = .035  # how thick the turned edge of cuffs and hem is (ft)
CALM, HEM = 12, .16  # how far the open edge at the wrist is evened out along itself (rounds), and how far up the sleeve the cloth follows (ft)
SETTLE, MOVE = 60, 45
THIN = .45  # (see back)


def read(f):
    b = open(f, "rb").read(); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); u, c = h["unique"], h["count"]; L = sum(g["count"] for l in h["levels"] for g in l); at = 4 + n; o = {}
    for k, w in (("P", 3), ("N", 3), ("own", 2), ("kit", 2), ("W", 4)): o[k] = np.frombuffer(b, "<f4", u * w, at).reshape(-1, w).astype(float); at += u * w * 4
    o["pt"] = np.frombuffer(b, "<u4", c + L, at); o["B"] = np.frombuffer(b, "u1", u * 4, at + (c + L) * 4).reshape(-1, 4); return h, o, (b, 4 + n)


def dense(o, nb):
    W = np.zeros((len(o["P"]), nb + 2)); np.add.at(W, (np.arange(len(W))[:, None], o["B"].astype(int)), o["W"]); return W[:, :nb]


def middle(P):
    """The old sleeve's middle line and half height and depth."""
    at = np.arange(.85, 2.36, .05); r = []
    for a in at:
        m = (abs(abs(P[:, 0]) - a) < .06) & (P[:, 1] > (4.62 if a < 1.05 else 4.3)); m = m if m.sum() > 9 else abs(P[:, 0]) > 2.2; y, z = P[m, 1], P[m, 2]; r.append([(y.min() + y.max()) / 2, (z.min() + z.max()) / 2, np.ptp(y) / 2, np.ptp(z) / 2])
    r = np.array(r); k = np.hanning(7)[1:-1]; k /= k.sum(); r = np.stack([np.convolve(np.pad(v, 2, "edge"), k, "valid") for v in r.T], 1); return lambda x: np.stack([np.interp(x, at, v) for v in r.T], -1)


def loose(P, sweater):
    """The sweater's points with the sleeves let out."""
    Q = P.copy(); x = abs(P[:, 0]); m = sweater & (x > .86) & (P[:, 1] > 4.3); q = P[m]; x = x[m]; y0, z0, ry, rz = middle(P[sweater])(x).T
    a, b = (q[:, 1] - y0) / ry, (q[:, 2] - z0) / rz; r = np.hypot(a, b); keep = np.where(r > .72, 1, r / .72) / np.maximum(r, 1e-6)
    f = smooth(.9, 1.25, x); out = x + (END - 2.298) * np.clip(x - 1.3, 0, 1) ** 1.4; RY, RZ = np.interp(out, WIDE[:, 0], WIDE[:, 1]), np.interp(out, WIDE[:, 0], WIDE[:, 2]); z1 = np.interp(x, MID[:, 0], MID[:, 1]); y1 = y0 + (5.03 - y0) * smooth(1.6, 2.2, x)
    new = np.stack([q[:, 0], y1 + a * keep * RY, z1 + b * keep * RZ], 1); new[:, 0] = np.sign(q[:, 0]) * out
    Q[m] = q + (new - q) * f[:, None]; return Q


def skin(P, W, M): return np.einsum("ij,ijk->ik", np.c_[P, np.ones(len(P))], np.einsum("nb,bkj->njk", W, M))
def back(G):
    """The way back from a blend of bones. A bone turned hard against its neighbour leaves a blend that is nearly flat, and its plain inverse threw cloth 17 ft away: no direction may shrink below THIN."""
    u, s, v = np.linalg.svd(G); return np.einsum("...ji,...j,...kj->...ik", v, 1 / np.maximum(s, THIN), u)


def blend(W, M): return np.einsum("nb,bij->nij", W, M)


def normals(P, T):
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k], c)
    return norm(N)


def quat(R):
    """Rotation matrices to unit quaternions (w x y z)."""
    K = np.zeros((len(R), 4, 4)); m = R
    K[:, 0, 0] = m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]; K[:, 1, 1] = m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2]; K[:, 2, 2] = m[:, 1, 1] - m[:, 0, 0] - m[:, 2, 2]; K[:, 3, 3] = m[:, 2, 2] - m[:, 0, 0] - m[:, 1, 1]
    for i, j, a, b, s in ((0, 1, 2, 1, -1), (0, 2, 0, 2, -1), (0, 3, 1, 0, -1), (1, 2, 0, 1, 1), (1, 3, 0, 2, 1), (2, 3, 1, 2, 1)): K[:, i, j] = K[:, j, i] = m[:, a, b] + s * m[:, b, a]
    return np.linalg.eigh(K)[1][:, :, -1]


def matrix(q):
    w, x, y, z = q.T; return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], -1), np.stack([2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], -1), np.stack([2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], -1)], 1)


def way(M, J, parent, t):
    """His bones on the way from the T he was made in to a pose: turned that far, joint on joint."""
    U, _, V = np.linalg.svd(M[:, :, :3]); R = U @ V; q = quat(R); q *= np.where(q[:, :1] < 0, -1, 1); half = np.arccos(np.clip(q[:, 0], -1, 1)); s = np.maximum(np.sin(half), 1e-9)
    def chain(t):
        qt = np.c_[np.cos(half * t), q[:, 1:] / s[:, None] * np.sin(half * t)[:, None]]; r = matrix(qt); out = np.zeros_like(M)
        for i, p in enumerate(parent): at = J[i] if p < 0 else out[p] @ np.r_[J[i], 1]; out[i] = np.c_[r[i], at - r[i] @ J[i]]
        return out
    return chain(t) + (M - chain(1.)) * t


def tube(a, b, ra, rb, n=20, rings=7):
    """A capsule from a to b, as points and triangles."""
    d = norm(b - a); u = norm(np.cross(d, [0, 0, 1.] if abs(d[2]) < .9 else [1., 0, 0])); v = np.cross(d, u); P = []; T = []
    for k in range(rings): f = -np.pi / 2 + np.pi / 2 * k / (rings - 1); P.append(a + d * ra * np.sin(f) + ra * np.cos(f) * np.stack([np.cos(g) * u + np.sin(g) * v for g in np.arange(n) * 2 * np.pi / n]))
    for k in range(rings): f = np.pi / 2 * k / (rings - 1); P.append(b + d * rb * np.sin(f) + rb * np.cos(f) * np.stack([np.cos(g) * u + np.sin(g) * v for g in np.arange(n) * 2 * np.pi / n]))
    for i in range(2 * rings - 1):
        for j in range(n): p, q, r, s = i * n + j, i * n + (j + 1) % n, (i + 1) * n + j, (i + 1) * n + (j + 1) % n; T += [(p, q, s), (p, s, r)]
    return np.concatenate(P), np.array(T)


def feature(M, names, J, side="Left"):
    """Where the arm is (src/render3d/sleeves.ts does the same): upper arm and forearm in his chest's frame, and what is down there."""
    s = 1 if side == "Left" else -1; at = lambda n: np.einsum("nij,j->ni", M[:, names.index(n)], np.r_[J[names.index(n)], 1]); a, b, c = (at(side + n) for n in ("UpperArm", "LowerArm", "Hand"))
    R = M[:, names.index("UpperChest"), :, :3]; R = R / np.linalg.norm(R, axis=1, keepdims=True); own = lambda q: np.einsum("nji,nj->ni", R, norm(q)) * [s, 1, 1]
    return np.concatenate([own(b - a), own(c - b), own(np.tile([0., -1, 0], (len(M), 1))) * .4], 1)


def garment(src):
    h, o, raw = read(src); names = h["bones"]; W = dense(o, len(names)); P = o["P"]; cl = np.zeros(len(P), bool); cl[o["pt"][:h["groups"][0]["count"]]] = True; sweater = cl & (o["own"][:, 0] < .6665)
    Q = loose(P, sweater)
    # the cuff lies on the glove: it goes where the glove's own cuff goes
    x = abs(P[:, 0]); f = smooth(1.95, 2.2, x) * (sweater & (P[:, 1] > 4.3))
    for side, s in (("Left", 1), ("Right", -1)): m = P[:, 0] * s > 0; e = np.zeros(len(names)); e[names.index(side + "LowerArm_twist_01")] = 1; W[m] += (e - W[m]) * f[m, None]
    return h, o, raw, names, W, Q, sweater


def left(o, Q, W, sweater):
    """The left arm and shoulder as one sheet of cloth: which of his points are in it, welded, its triangles."""
    P = o["P"]; use = sweater & (P[:, 0] > .28) & (P[:, 1] > 4.02); T = o["pt"][:len(o["pt"])]; h_ = T[:HEAD["groups"][0]["count"]].reshape(-1, 3); T = h_[use[h_].all(1)]
    ids = np.unique(T); _, first, inv = np.unique(P[ids].round(4), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); to = np.full(len(P), -1); to[ids] = inv; t = to[T]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
    w = np.zeros((len(first), W.shape[1])); np.add.at(w, inv, W[ids]); w /= np.bincount(inv)[:, None]; return ids, inv, P[ids[first]], Q[ids[first]], w, t


def give(P):
    """How free the cloth is: 0 sewn to his body, 1 all its own. The cuff is held by two thirds: free, it slid up to his elbow."""
    x, y = P[:, 0], P[:, 1]; return smooth(.40, .66, x) * np.maximum(smooth(4.12, 4.45, y), smooth(.8, 1, x)) * (1 - .67 * smooth(2.12, 2.24, x))


def calm(N, lie, most=TILT):
    """The way each point faces, never more than `most` degrees off the lie of the cloth round it; gentle folds stay as they are."""
    c = np.clip((N * lie).sum(1, keepdims=True), -1, 1); a = np.arccos(c); m = np.radians(most) if np.isscalar(most) else np.radians(most)[:, None]; side = norm(N - lie * c); b = m * np.tanh(a / m); return norm(lie * np.cos(b) + side * np.sin(b))


def turned(o, count, Q, N, at, D, ND):
    """Cuffs get a sewn, turned edge (his hem came with one): the cloth goes round it and a little way back up inside. Returns every list of points, longer."""
    P = o["P"]; T = o["pt"][:count].reshape(-1, 3); T = T[(o["own"][T, 0] < .6665).all(1)]; weld = np.unique(P.round(4), axis=0, return_inverse=True)[1].ravel()
    E = np.concatenate([T[:, [0, 1, 2]], T[:, [1, 2, 0]], T[:, [2, 0, 1]]]); _, i, c = np.unique(np.sort(weld[E[:, :2]], 1), axis=0, return_inverse=True, return_counts=True); E = E[c[i.ravel()] == 1]; m = P[E[:, :2]].mean(1); E = E[abs(m[:, 0]) > 2]
    back = np.zeros((weld.max() + 1, 3)); d = norm(Q[E[:, 2]] - Q[E[:, :2]].mean(1)); [np.add.at(back, weld[E[:, k]], d) for k in (0, 1)]; ids = np.unique(E[:, :2]); b = norm(back[weld[ids]]); smoothN = np.zeros_like(back); np.add.at(smoothN, weld, N * np.isin(np.arange(len(N)), T)[:, None]); n = norm(smoothN[weld[ids]]); b = norm(b - n * (b * n).sum(1, keepdims=True)); u, R = len(P), len(ids); at = at.copy()
    place = lambda n, j: (-n * EDGE / 2 - b * EDGE / 2, -n * EDGE, -n * EDGE + b * EDGE * 2.5)[j]; face = lambda n, j: (-b, -n, -n)[j]
    where = np.concatenate([ids] * 3); newQ = np.concatenate([Q[ids] + place(n, j) for j in range(3)]); newN = np.concatenate([face(n, j) for j in range(3)]); rows = at[ids].astype(int) - 1; hung = rows >= 0; more, moreN, extra = [], [], []
    for j in range(3):
        r = rows[hung]; pn = np.zeros((weld.max() + 1, *ND.shape[1:])); np.add.at(pn, weld[ids[hung]], ND[r]); pn = norm(pn[weld[ids[hung]]]); k = pn.shape[1]; q = np.stack([(-pn[:, i] * EDGE * (.5 if j == 0 else 1)) - (-n[hung] * EDGE * (.5 if j == 0 else 1)) for i in range(k)], 1); more.append(D[r] + np.concatenate([q, 0 * q[:, :, :1]], 2)); moreN.append(np.repeat(face(n, 0)[hung][:, None], k, 1) if j == 0 else -pn)
        a = np.zeros(R, int); a[hung] = 1 + len(D) + j * hung.sum() + np.arange(hung.sum()); extra.append(a)
    to = np.zeros(u, int); to[ids] = np.arange(R); A, B = to[E[:, 0]], to[E[:, 1]]; t = []
    for j in range(3): a0, b0 = (E[:, 0], E[:, 1]) if j == 0 else (u + (j - 1) * R + A, u + (j - 1) * R + B); a1, b1 = u + j * R + A, u + j * R + B; t += [np.stack([b0, a0, a1], 1), np.stack([b0, a1, b1], 1)]
    return where, np.concatenate([Q, newQ]), np.concatenate([N, newN]), np.concatenate([at, *extra]).astype("<u2"), np.concatenate([D, *more]), np.concatenate([ND, *moreN]), np.concatenate(t).ravel()


def write_pc2(f, frames):
    a = np.asarray(frames, "<f4")
    with open(f, "wb") as fh: fh.write(b"POINTCACHE2\0" + struct.pack("<iiffi", 1, a.shape[1], 0., 1., a.shape[0]) + a.tobytes())


if __name__ == "__main__":
    SRC, POSES, WORK, what = sys.argv[1:5]; os.makedirs(WORK, exist_ok=True); h, o, raw, names, W, Q, sweater = garment(SRC); HEAD = h; J = np.array(h["joints"]); ix = names.index; z = np.load(POSES); M = z["M"]
    ids, inv, P0, P, w, T = left(o, Q, W, sweater); free = give(P0)
    if what == "prep":
        up = lambda a: a[..., [0, 2, 1]] * [1, -1, 1] * FT  # (Blender's z is up)
        cut = P0.copy(); cut[:] = P; cut[:, 0] += SLACK * smooth(1.35, 2.2, P0[:, 0])
        # his body without arms, a little inside the sweater, and the glove's cuff
        body = sweater & (o["P"][:, 1] < 5.12) & (abs(o["P"][:, 0]) < .62); bt = o["pt"][:h["groups"][0]["count"]].reshape(-1, 3); bt = bt[body[bt].all(1)]; bi, bt = np.unique(bt, return_inverse=True); bt = bt.reshape(-1, 3); BP = o["P"][bi] - o["N"][bi] * .05
        g = next(q for q in h["groups"] if q["group"] == "gear"); gp = np.unique(o["pt"][g["start"]:g["start"] + g["count"]]); gl = gp[(o["own"][gp] < .5).all(1) & (o["P"][gp, 0] > 1) & (o["P"][gp, 0] < 2.5)]
        ang = np.linspace(-np.pi, np.pi, 25)[:-1]; GP = []
        for a in np.arange(2.08, 2.7, .05):
            m = gl[(abs(o["P"][gl, 0] - max(a, 2.15)) < .05)]; q = o["P"][m][:, 1:] - [5.03, -.265]; way_ = np.arctan2(q[:, 1], q[:, 0]); GP.append([[a, 5.03 + r * np.cos(g_), -.265 + r * np.sin(g_)] for g_ in ang for r in [min(.33, max([np.hypot(*v) * np.cos(d) for v, d in zip(q, way_ - g_)] or [.2])) * (.8 if a < 2.12 else 1)]])
        n = len(ang); GP = np.array(GP).reshape(-1, 3); gt = np.array([t for i in range(len(GP) // n - 1) for j in range(n) for p, q, r, s in [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + j, (i + 1) * n + (j + 1) % n)] for t in ((p, q, s), (p, s, r))])
        GW = np.zeros((len(GP), len(names))); GW[:, ix("LeftLowerArm_twist_01")] = 1; jt = lambda m, b, p=None: m[ix(b)] @ np.r_[J[ix(b)] if p is None else p, 1]
        for k in range(len(M)):
            cloth, solid = [], []
            for fr in range(MOVE + SETTLE + 1):
                t = min(1, fr / MOVE); t = t * t * (3 - 2 * t); m = way(M[k], J, h["parents"], t) if t < 1 else M[k]; s = min(1, fr / 15)
                x = skin(cut + (P - cut) * s, w, m) if fr else cut
                if fr:  # the open cuff lies on top of the wrist and hangs below it
                    c, e = jt(m, "LeftLowerArm", J[ix("LeftHand")]), jt(m, "LeftLowerArm"); d = norm(c - e); fall = np.array([0, -1., 0]) - d * -d[1]; x = x + fall * DROP * s * smooth(1.95, 2.22, P0[:, 0])[:, None]
                cloth.append(x)
                a, e, c = jt(m, "LeftUpperArm"), jt(m, "LeftLowerArm"), jt(m, "LeftLowerArm", J[ix("LeftHand")]); d1, d2 = norm(e - a), norm(c - e); pad = lambda *p: jt(m, "LeftShoulder", p)
                parts = [(skin(BP, W[bi], m), bt), (skin(GP, GW, m), gt), tube(pad(.30, 5.20, -.17), pad(.70, 5.17, -.19), .185, .215), tube(pad(.70, 5.17, -.19), a + d1 * .12, .215, .215), tube(a + d1 * .1, e, .205, .195), tube(e - d1 * .1, e + d2 * .12, .205, .2), tube(e, e + (c - e) * .8, .185, .17)]
                solid.append(np.concatenate([q[0] for q in parts]))
            if not k: base = np.cumsum([0] + [len(q[0]) for q in parts]); ST = np.concatenate([q[1] + b for q, b in zip(parts, base)])
            write_pc2(f"{WORK}/cloth{k}.pc2", up(np.array(cloth))); write_pc2(f"{WORK}/solid{k}.pc2", up(np.array(solid)))
        np.savez(f"{WORK}/job.npz", cut=up(cut), T=T, free=free, solid=up(np.array(solid[0])), ST=ST, n=len(M), frames=MOVE + SETTLE + 1); print("cloth", len(P), "points", len(T), "triangles, poses", len(M))
    if what == "bake":
        up = lambda a: a[:, [0, 2, 1]] * [1, 1, -1] / FT
        done = [k for k in range(len(M)) if os.path.exists(f"{WORK}/out{k}.npy")]; M = M[done]; F = z["F"][done]; K = len(done); u = len(o["P"]); nb = len(names)
        # the legs of his pants: made, their lower edge goes with the shin by fits and starts, and its inner corners tipped over a bent knee
        idx = o["pt"][:h["groups"][0]["count"]].reshape(-1, 3); y = o["P"][:, 1]; legs = np.zeros(u, bool); legs[idx] = True; legs &= ~sweater & (o["own"][:, 1] >= .5) & (y < 2.6); idx = idx[legs[idx].all(1)]
        spot = np.unique(np.round(o["P"], 4), axis=0, return_inverse=True)[1].ravel(); pair = np.unique(np.sort(spot[np.concatenate([idx[:, [0, 1]], idx[:, [1, 2]], idx[:, [2, 0]]])], 1), axis=0); pair = np.concatenate([pair, pair[:, ::-1]]); pair = pair[pair[:, 0] != pair[:, 1]]
        n_ = spot.max() + 1; many = np.maximum(np.bincount(pair[:, 0], minlength=n_), 1)[:, None]; first = np.zeros(n_, int); first[spot[legs]] = np.flatnonzero(legs); G = W[first]; by = .5 * smooth(2.6, 2.3, y[first])[:, None] * (np.bincount(pair[:, 0], minlength=n_) > 0)[:, None]
        for _ in range(EVEN): s = np.zeros_like(G); np.add.at(s, pair[:, 0], G[pair[:, 1]]); G = G + (s / many - G) * by
        W[legs] = G[spot[legs]]; W[legs] /= W[legs].sum(1, keepdims=True)
        Q[:, 1] += smooth(.62, .3, abs(o["P"][:, 0])) * (.05 + .09 * smooth(.1, -.2, o["P"][:, 2])) * smooth(2.4, 1.95, y) * legs
        # four bones a point, as the game has it
        I = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, I, 1); V /= np.maximum(V.sum(1, keepdims=True), 1e-9); stick = o["B"].max(1) >= nb; I[stick] = o["B"][stick]; V[stick] = o["W"][stick]; W4 = np.zeros((u, nb + 2)); np.put_along_axis(W4, I, V, 1); W4 = W4[:, :nb]
        ring = [set() for _ in P]; [(ring[a].update((b, c)), ring[b].update((a, c)), ring[c].update((a, b))) for a, b, c in T]; e = np.array([(a, b) for a in range(len(P)) for b in ring[a]]); deg = np.bincount(e[:, 0], minlength=len(P))[:, None]
        first_ = np.searchsorted(e[:, 0], np.arange(len(P))); left_ = []
        def soften(X, n, by=.5 * free[:, None]):
            for _ in range(n): s = np.zeros_like(X); np.add.at(s, e[:, 0], X[e[:, 1]]); X = X + (s / deg - X) * by
            return X
        pit = (.5 * free * smooth(1.2, .9, P0[:, 0]) * smooth(5.2, 4.9, P0[:, 1]))[:, None]
        # the open edge at the wrist: hung, neighbouring points of it stood in and out like a frill. Smoothed along the edge alone, its big waves stay; the cloth behind it follows
        side = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); side, used = np.unique(side, axis=0, return_counts=True); side = side[(used == 1) & (P0[side, 0] > 2.0).all(1)]; rim = np.unique(side); both = np.concatenate([side, side[:, ::-1]]); on = np.searchsorted(rim, both); mates = np.maximum(np.bincount(on[:, 0], minlength=len(rim)), 1)[:, None]
        apart = np.linalg.norm(P0[:, None] - P0[rim][None], axis=2); mine = apart.argmin(1); near_ = smooth(HEM, 0, apart.min(1))[:, None]
        def frill(X):
            R = X[rim]; c = np.zeros_like(R); np.add.at(c, on[:, 0], R[on[:, 1]]); return np.linalg.norm(c / mates - R, axis=1).mean()
        def even(X):
            R = X[rim]
            for _ in range(CALM): c = np.zeros_like(R); np.add.at(c, on[:, 0], R[on[:, 1]]); R = R + .5 * (c / mates - R)
            return X + (R - X[rim])[mine] * near_
        def dress(X):  # the armpit's tangle is ironed out; the big folds are drawn deeper, the crumbs left out
            X = open_(soften(soften(X, 32, pit), 2)); return open_(X + FOLDS * (X - soften(X, 40)) * smooth(2.25, 2.1, P0[:, 0])[:, None] * (1 - np.clip(2 * pit, 0, 1)))
        def open_(X):  # a fold that has gone through itself shows its inside: ironed until every bit of cloth faces out again
            for go in range(140):  # (a stubborn one takes in more and more of the cloth round it)
                bad = ((normals(X, T) * normals(soften(X, 25), T)).sum(1) < .3 + .35 * smooth(2.2, 2.0, P0[:, 0])).astype(float) * (free > 0)
                if not bad.any(): break
                for _ in range(2 + go // 20): bad = np.maximum(bad, .85 * np.maximum.reduceat(bad[e[:, 1]], first_))
                X = soften(X, 3 + go // 10, .5 * bad[:, None])
            left_.append(int((bad > .99).sum())); return X
        X = np.stack([dress(up(np.load(f"{WORK}/out{k}.npy"))) for k in done]); before = np.mean([frill(x) for x in X]); X = np.stack([even(x) for x in X]); print("edge at the wrist:", len(rim), "points, frill", before.round(4), "->", np.mean([frill(x) for x in X]).round(4), "ft"); ease = np.clip(2 * pit, 0, 1); lies = [normals(soften(x, 25), T) for x in X]; lie = [x - soften(x, 14) for x in X]; most = TILT + (89 - TILT) * smooth(2.05, 2.25, P0[:, 0]); NX = np.stack([calm(norm(normals(x + KEEN * l, T) * (1 - ease) + q * ease), q, most) for x, l, q in zip(X, lie, lies)])  # (the pit is held: lit as the cloth round it; the cuff has a rim and may turn)
        hollow = np.stack([np.clip((l * normals(soften(x, 14), T)).sum(1) / DEEP, -1, 1) * smooth(.02, .3, free) * (1 - ease[:, 0]) for x, l in zip(X, lie)])  # how deep in a fold each point lies, how high on one
        off = np.stack([x - skin(P, w, m) for x, m in zip(X, M)]); own = smooth(.02, .3, free)
        print("points still inside out:", left_[1::2])
        print("cloth against the plain sleeve, mean and most ft:", np.linalg.norm(off, axis=2).mean(1).round(3), np.linalg.norm(off, axis=2).max(1).round(2))
        # both arms: every point of the sweater there finds its place on the left one, the right arm's in the mirror
        mir = np.array([-1., 1, 1]); swap = [ix(n.replace("Left", "#").replace("Right", "Left").replace("#", "Right")) for n in names]; near = [[] for _ in P0]; [near[a].append(i) for i, t in enumerate(T) for a in t]
        at = np.zeros(u, "<u2"); D, ND, HO, rest = [], [], [], o["N"].copy(); NQ = normals(P, T)
        for s in (1, -1):
            pick = np.where(sweater & (o["P"][:, 0] * s > .28) & (o["P"][:, 1] > 4.02))[0]; q = o["P"][pick] * (mir if s < 0 else 1); bc = np.zeros((len(pick), 3)); tr = np.zeros((len(pick), 3), int)
            cand = np.concatenate([np.argpartition(((c[:, None] - P0[None]) ** 2).sum(2), 4, 1)[:, :4] for c in np.array_split(q, 12)])
            for i in range(len(pick)):
                ts = np.unique([t for c in cand[i] for t in near[c]]); A, B, C = (P0[T[ts, k]] for k in range(3)); e1, e2, v = B - A, C - A, q[i] - A; d11, d12, d22, v1, v2 = ((a * b).sum(1) for a, b in ((e1, e1), (e1, e2), (e2, e2), (v, e1), (v, e2)))
                den = np.maximum(d11 * d22 - d12 * d12, 1e-12); b1, b2 = (d22 * v1 - d12 * v2) / den, (d11 * v2 - d12 * v1) / den; b = np.clip(np.stack([1 - b1 - b2, b1, b2], 1), 0, None); b /= b.sum(1, keepdims=True); gap = ((np.einsum("nk,nkj->nj", b, P0[T[ts]]) - q[i]) ** 2).sum(1); j = gap.argmin(); bc[i], tr[i] = b[j], T[ts[j]]
            lay = lambda a: np.einsum("nk,nk...->n...", bc, a[tr]); f = lay(own)[:, None]; flip = mir if s < 0 else 1; rest[pick] = norm(rest[pick] * (1 - f) + lay(NQ) * flip * f)
            d, n = [], []; ho = np.stack([lay(q) for q in hollow], 1)
            for k in range(K):
                m = M[k] if s > 0 else np.diag(mir) @ M[k][swap] @ np.diag([-1., 1, 1, 1]); G = blend(W4[pick], m); R = back(G[:, :, :3]); d.append(np.einsum("nij,nj->ni", R, lay(off[k]) * flip)); n.append(norm(norm(np.einsum("nij,nj->ni", R, lay(NX[k]) * flip)) * f + rest[pick] * (1 - f)))
            d, n = np.stack(d, 1), np.stack(n, 1); keep = (np.linalg.norm(d, axis=2).max(1) > .002) | (f[:, 0] > 0); at[pick[keep]] = 1 + sum(map(len, D)) + np.arange(keep.sum()); D.append(np.concatenate([d[keep], ho[keep][:, :, None]], 2)); ND.append(n[keep])
        D, ND = np.concatenate(D), np.concatenate(ND); OUT = sys.argv[5]
        # the top of his pants never shows: drawn in under the skirt, or his seat comes through it when he bends
        pants = np.zeros(u, bool); pants[o["pt"][:h["groups"][0]["count"]]] = True; pants &= ~sweater; k = TUCK * smooth(2.8, 3.2, Q[:, 1]) * pants; Q[:, 0] *= 1 - k; Q[:, 2] += (.03 - Q[:, 2]) * k
        # so is the glove where the sleeve's edge lies on it, or the back of a bent hand comes through
        g = next(q for q in h["groups"] if q["group"] == "gear"); glove = np.zeros(u, bool); glove[o["pt"][g["start"]:g["start"] + g["count"]]] = True; glove &= (o["own"] < .5).all(1); x = abs(Q[:, 0]); k = GRASP * smooth(2.12, 2.25, x) * smooth(2.56, 2.4, x) * glove; Q[:, 1] += (5.03 - Q[:, 1]) * k; Q[:, 2] += (-.25 - Q[:, 2]) * k
        c0 = h["groups"][0]["count"]; where, Q, rest, at, D, ND, hem = turned(o, c0, Q, rest, at, D, ND); longer = lambda a: np.concatenate([a, a[where]]); u = len(Q); head = dict(h, unique=u, count=h["count"] + len(hem), levels=[])
        head["groups"] = [dict(g, count=c0 + len(hem)) if not i else dict(g, start=g["start"] + len(hem)) for i, g in enumerate(h["groups"])]; pt = np.concatenate([o["pt"][:c0], hem, o["pt"][c0:h["count"]]]); print("turned edge:", len(where), "points", len(hem) // 3, "triangles")
        if "faces" in h: raise SystemExit("faces: move their start too")
        top = json.dumps(head).encode(); top += b" " * (-len(top) % 4)
        open(OUT + "/whole_skater.bin", "wb").write(struct.pack("<I", len(top)) + top + b"".join(np.asarray(a, "<f4").tobytes() for a in (Q, rest, longer(o["own"]), longer(o["kit"]), longer(V))) + pt.astype("<u4").tobytes() + longer(I).astype("u1").tobytes())
        head = json.dumps({"sleeves": 1, "points": u, "cloth": len(D), "poses": K, "at": F.round(4).tolist()}).encode(); head += b" " * (-(len(head) + 4) % 4); px = np.zeros((len(D), K, 2, 4), "<f2"); px[:, :, 0] = D; px[:, :, 1, :3] = ND
        b = struct.pack("<I", len(head)) + head + at.tobytes() + b"\0" * (-(u * 2) % 4) + px.tobytes(); open(OUT + "/whole_sleeves.bin", "wb").write(b); print("SLEEVES", len(D), "points,", K, "poses,", round(len(b) / 1e6, 1), "MB")
