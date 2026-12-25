"""
Folds over the bought skater's back and chest (docs/SKATER-REWORK.md): the body of his sweater, cut with a little cloth to
spare, hung over his padded trunk by the same simulation as the sleeves (sleeve_sim.py) in the ways he really bends and twists.
What each pose does to every point goes into whole_trunk.bin; src/render3d/trunk.ts blends the nearest ones.
  python trunk.py <whole_skater.bin (whole.py)> <frames.json> <work folder> poses [how many] | prep
  python trunk.py <whole_skater.bin (whole.py)> <frames.json> <work folder> bake <whole_skater.bin (sleeves.py)> <out folder>
  python trunk.py still <folder with whole_skater.bin and whole_sleeves.bin>   (last, after pits.py)
A last word `plain` after prep or bake makes the smooth back (round 3, the one in the game now) instead of the folded one. Each needs its own work folder: the cloth is held in different places.
Output is the bought model's: git-ignored folders only.
"""
import json
import os
import struct
import sys

import numpy as np

import sleeves
from sleeves import FT, MOVE, SETTLE, blend, garment, norm, normals, read, skin, smooth, tube, way, write_pc2

EASE = .25  # cloth to spare round his trunk (share)
LONG = .17  # and down it
CRUMBS = 2  # how often the hung cloth is ironed: small crumbs go, folds stay
DEEPER = .5  # folds drawn deeper than they hung: the picture is lit from all round
KEEN = 1.1  # the light sees the folds this much steeper than they hang
SINK = .025  # beside his armpits, where front and back lie close, no fold sinks further in than this (ft): the other side would show through
PIT = .014  # no dent lies deeper than this under the cloth round it (ft): in the light it is a stain, not a fold
MOST = .3  # no fold moves the cloth further (ft)
DEEP = .022  # a point this far under the cloth round it lies in full shade (ft)
CREST = 4.4, .5  # the sewn crest on his chest: its middle (height, ft) and half its size; it is stiff, no fold runs through it
PLAIN = sys.argv[-1] == "plain"
UNDER = .07  # his pads lie this far under the sweater as it was made (ft)


def feature(M, names, J):
    """How his trunk is held (src/render3d/trunk.ts does the same): his back's line and his chest's front seen from his hips, which way is down for his chest, and his upper arms."""
    at = lambda n: np.einsum("nij,j->ni", M[:, names.index(n)], np.r_[J[names.index(n)], 1]); turn = lambda n: (lambda R: R / np.linalg.norm(R, axis=1, keepdims=True))(M[:, names.index(n), :, :3])
    H, C = turn("Hips"), turn("UpperChest"); own = lambda R, q: np.einsum("nji,nj->ni", R, norm(q)); down = np.tile([0., -1, 0], (len(M), 1))
    return np.concatenate([own(H, at("UpperChest") - at("Hips")), own(H, C[:, :, 2]), own(C, down) * .4, *(own(C, at(s + "LowerArm") - at(s + "UpperArm")) * .3 for s in ("Left", "Right"))], 1)


def region(o, W, sweater):
    P = o["P"]; use = sweater & (abs(P[:, 0]) < .97) & (P[:, 1] < 5.3); T = o["pt"][:sleeves.HEAD["groups"][0]["count"]].reshape(-1, 3); T = T[use[T].all(1)]; ids = np.unique(T); _, first, inv = np.unique(P[ids].round(4), axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    to = np.full(len(P), -1); to[ids] = inv; t = to[T]; t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]; w = np.zeros((len(first), W.shape[1])); np.add.at(w, inv, W[ids]); w /= np.bincount(inv)[:, None]; return ids, inv, P[ids[first]], w, t


def give(P):
    """How free the cloth is: sewn at yoke and sleeves, held at the hem (it has a swing of its own, swing.ts). Behind, it hangs from the yoke and breaks over his shoulder blades; at the sides it stays held, or his chest comes through it by the armpit."""
    x, y = abs(P[:, 0]), P[:, 1]; b = 0 if PLAIN else smooth(.1, -.15, P[:, 2]); return smooth(5.02 + .1 * b, 4.72 + .14 * b, y) * (1 - smooth(.50, .72, x) * smooth(4.15, 4.4, y)) * smooth(3.3, 3.9, y)


def middle(folder):
    """A point keeps four bones, and on his chest a fifth was dropped: his left shoulder at one point, his right at the next, so a reaching
    arm put a kink in the crest and waves in a band. Each shoulder now lets go of the cloth toward the middle of him, evenly."""
    f = folder + "/whole_skater.bin"; h, o, _ = read(f); b = bytearray(open(f, "rb").read()); u, c = h["unique"], h["count"]; at = 4 + struct.unpack("<I", b[:4])[0]
    L, R, C = (h["bones"].index(n) for n in ("LeftShoulder", "RightShoulder", "Chest")); P, W, B = o["P"], o["W"].copy(), o["B"]; cloth = np.zeros(u, bool); cloth[o["pt"][:h["groups"][0]["count"]]] = True
    x = P[:, 0]; on = cloth & (abs(x) < .97) & (P[:, 1] > 3.3) & (P[:, 1] < 5.2); low = smooth(5.15, 4.95, P[:, 1]); had = W.sum(1)
    for bone, side in ((L, x), (R, -x)): W *= np.where((B == bone) & on[:, None], 1 - low[:, None] * (1 - smooth(0, .5, side)[:, None]), 1)
    gone = had - W.sum(1); chest = (B == C) & (W > 0); one = chest & (np.cumsum(chest, 1) == 1); W += one * gone[:, None]; rest = ~one.any(1) & (gone > 0); W[rest] *= (had[rest] / W[rest].sum(1))[:, None]
    print("shoulders let go of", int((gone > .005).sum()), "points, most", gone.max().round(2)); b[at + u * 40:at + u * 56] = W.astype("<f4").tobytes(); open(f, "wb").write(b)


def still(folder, rounds=30, low=(4.1, 4.4), pit=(.66, .52)):
    """Beside his arm, where the cloth is sewn down, and where the sleeve's cloth ends and the trunk's begins, it was pushed along itself within a
    hand's width, and the edge of a chest band, straight on the sheet, came out torn there. How far it goes along itself is spread evenly over his
    chest, for the sleeve's share as for the trunk's; in and out it moves as it hung. At his belly (under `low`) only across, his sides after the
    middle, which stays as it hung: there the slide takes up the slack when he bends, or the cloth folds over itself."""
    h, o, _ = read(folder + "/whole_skater.bin"); f = folder + "/whole_sleeves.bin"; b = bytearray(open(f, "rb").read()); n = struct.unpack("<I", b[:4])[0]; s = json.loads(b[4:4 + n]); u = s["points"]
    arm = 4 + n + (u + 1) // 2 * 4; body = arm + s["cloth"] * s["poses"] * 16; K, C = s["trunk"]["poses"], s["trunk"]["cloth"]
    # the cloth's points, one for each place; what does not hang (row 0) stays where it is
    pt = o["pt"][:h["groups"][0]["count"]]; ids = np.unique(pt); ids = ids[(abs(o["P"][ids, 0]) < 1.1) & (o["P"][ids, 1] > 3.2)]; _, first, inv = np.unique(o["P"][ids].round(4), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); to = np.full(u, -1); to[ids] = inv
    k = len(first); P = o["P"][ids[first]]; N = np.zeros((k, 3)); np.add.at(N, inv, o["N"][ids]); N = norm(N); t = to[pt.reshape(-1, 3)]; t = t[(t >= 0).all(1)]; x, y, z = abs(P[:, 0]), P[:, 1], P[:, 2]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = e[e[:, 0] != e[:, 1]]; e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); way = P[e[:, 1]] - P[e[:, 0]]; flat = np.hypot(way[:, 0], way[:, 2]) / np.maximum(np.linalg.norm(way, axis=1), 1e-9)
    side = smooth(.25, .5, x); high = (smooth(low[0] - .3, low[1] - .3, y) * side + smooth(*low, y) * (1 - side)) * smooth(.0, .2, z); front = smooth(-.3, -.05, z) * smooth(3.4, 3.65, y) * np.maximum(smooth(*low, y), smooth(.2, .4, x)) * np.maximum(smooth(*pit, x), smooth(4.0, 3.8, y))  # (not in the fold under his arm: pits.py has ironed that)
    pull = high[e[:, 0]] + (1 - high[e[:, 0]]) * flat ** 6; deg = np.zeros(k); np.add.at(deg, e[:, 0], pull); deg = np.maximum(deg, 1e-3)[:, None, None]; pull = pull[:, None, None]
    for what, at, C, K, row, m in (("trunk", body, C, K, np.frombuffer(b, "<u2", u, body + C * K * 16).astype(int), front), ("sleeve", arm, s["cloth"], s["poses"], np.frombuffer(b, "<u2", u, 4 + n).astype(int), front * smooth(.28, .42, x) * smooth(5., 4.8, y))):
        px = np.frombuffer(b, "<f2", C * K * 8, at).reshape(C, K, 2, 4).copy(); hangs = np.zeros(k, int); np.maximum.at(hangs, inv, row[ids]); m = (m * (hangs > 0))[:, None, None]
        d = np.where((hangs > 0)[:, None, None], px[np.maximum(hangs - 1, 0), :, 0, :3], 0).astype(float); out = (d * N[:, None]).sum(2, keepdims=True) * N[:, None]; along = d - out; even = along.copy()
        for _ in range(rounds): q = np.zeros_like(even); np.add.at(q, e[:, 0], even[e[:, 1]] * pull); even += (q / deg - even) * .6 * m
        even -= (even * N[:, None]).sum(2, keepdims=True) * N[:, None]; even = along + (even - along) * m; step = lambda a: np.percentile(np.linalg.norm(a[e[:, 0]] - a[e[:, 1]], axis=2)[m[e[:, 0], 0, 0] > .5], 99).round(3)
        print(what, "neighbours slid apart: worst 1% was", step(along), "is", step(even), "ft"); i = row[ids] > 0; new = out + even; px[row[ids][i] - 1, :, 0, :3] = np.where(m[inv[i]] > 0, new[inv[i]], px[row[ids][i] - 1, :, 0, :3]); b[at:at + C * K * 16] = px.tobytes()
    open(f, "wb").write(b)


if __name__ == "__main__":
    if sys.argv[1] == "still": middle(sys.argv[2]); still(sys.argv[2]); raise SystemExit
    SRC, FRAMES, WORK, what = sys.argv[1:5]; os.makedirs(WORK, exist_ok=True); h, o, raw, names, W, Q, sweater = garment(SRC); sleeves.HEAD = h; J = np.array(h["joints"]); ix = names.index
    if what == "poses":
        d = json.load(open(FRAMES)); assert d["names"] == names; K = int(sys.argv[5]) if len(sys.argv) > 5 else 16; A = np.array([q["m"] for q in d["out"] if q["kind"] == "man"], float).reshape(-1, len(names), 3, 4); F = feature(A, names, J); rng = np.random.default_rng(3)
        c = [F.mean(0)]
        for _ in range(K - 1): e = np.min([((F - q) ** 2).sum(1) for q in c], 0); c.append(F[rng.choice(len(F), p=e / e.sum())])
        c = np.array(c)
        for _ in range(60): l = ((F[:, None] - c[None]) ** 2).sum(2).argmin(1); v = 1 / (.02 + np.exp(-((F - c[l]) ** 2).sum(1) / .03)); c = np.array([(F[l == i] * v[l == i, None]).sum(0) / v[l == i].sum() if (l == i).any() else c[i] for i in range(K)])
        pick = [int(((F - q) ** 2).sum(1).argmin()) for q in c]; dist = np.sqrt(np.min([((F - F[p]) ** 2).sum(1) for p in pick], 0)); print(len(F), "men; to the nearest pose: mean", dist.mean().round(3), "95%", np.percentile(dist, 95).round(3), "worst", dist.max().round(2)); print(F[pick].round(2)); np.savez(WORK + "/poses.npz", M=A[pick], F=F[pick]); raise SystemExit
    z = np.load(WORK + "/poses.npz"); M = z["M"]; ids, inv, P0, w, T = region(o, W, sweater); free = give(P0)
    if what == "prep":
        up = lambda a: a[..., [0, 2, 1]] * [1, -1, 1] * FT
        N = normals(P0, T); cut = P0.copy(); k = (1 + EASE * smooth(5.0, 4.6, P0[:, 1]) * smooth(3.25, 3.8, P0[:, 1]))[:, None]; cut[:, [0, 2]] = (cut[:, [0, 2]] - [0, .03]) * k + [0, .03]; cut[:, 1] = 4.9 + (cut[:, 1] - 4.9) * np.where(cut[:, 1] < 4.9, 1 + LONG, 1)
        # his pads: the sweater as it was made, drawn in; under the skirt his pants too
        pads = P0 - N * UNDER; c0 = h["groups"][0]["count"]; pt = o["pt"][:c0].reshape(-1, 3); m = ~sweater & (o["P"][:, 1] > 2.3); pt = pt[m[pt].all(1)]; pi, pt = np.unique(pt, return_inverse=True); pt = pt.reshape(-1, 3); jt = lambda m, b, p=None: m[ix(b)] @ np.r_[J[ix(b)] if p is None else p, 1]
        for k in range(len(M)):
            cloth, solid = [], []
            for fr in range(MOVE + SETTLE + 1):
                t = min(1, fr / MOVE); t = t * t * (3 - 2 * t); m = way(M[k], J, h["parents"], t) if t < 1 else M[k]; s = min(1, fr / 15); cloth.append(skin(cut + (P0 - cut) * s, w, m) if fr else cut)
                parts = [(skin(pads, w, m), T), (skin(o["P"][pi], W[pi], m), pt)]
                for side in ("Left", "Right"): a, e = jt(m, side + "UpperArm"), jt(m, side + "LowerArm"); parts.append(tube(a + norm(e - a) * .25, e, .17, .19))
                solid.append(np.concatenate([q[0] for q in parts]))
            if not k: base = np.cumsum([0] + [len(q[0]) for q in parts]); ST = np.concatenate([q[1] + b for q, b in zip(parts, base)])
            write_pc2(f"{WORK}/cloth{k}.pc2", up(np.array(cloth))); write_pc2(f"{WORK}/solid{k}.pc2", up(np.array(solid)))
        np.savez(f"{WORK}/job.npz", cut=up(cut), T=T, free=free, solid=up(np.array(solid[0])), ST=ST, n=len(M), frames=MOVE + SETTLE + 1); print("cloth", len(P0), "points", len(T), "triangles, poses", len(M))
    if what == "bake":
        SKATER, OUT = sys.argv[5:7]; down = lambda a: a[:, [0, 2, 1]] * [1, 1, -1] / FT; K = len(M); u0 = len(o["P"]); nb = len(names)
        I = np.argsort(-w, 1)[:, :4]; V = np.take_along_axis(w, I, 1); V /= np.maximum(V.sum(1, keepdims=True), 1e-9); w4 = np.zeros((len(P0), nb)); np.put_along_axis(w4, I, V, 1)
        e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); e = np.unique(np.concatenate([e, e[:, ::-1]]), axis=0); deg = np.maximum(np.bincount(e[:, 0], minlength=len(P0)), 1)[:, None]
        def soften(X, n, by=.5):
            for _ in range(n): s = np.zeros_like(X); np.add.at(s, e[:, 0], X[e[:, 1]]); X = X + (s / deg - X) * by
            return X
        crest = (smooth(CREST[1] + .15, CREST[1] - .05, abs(P0[:, 0])) * smooth(CREST[1] + .15, CREST[1] - .05, abs(P0[:, 1] - CREST[0])) * smooth(.2, .35, P0[:, 2]))[:, None]
        def opened(d, plain):  # a fold that has gone through itself is ironed until every bit of cloth faces out again
            for go in range(70):
                X = plain + d; flat = normals(soften(X, 25), T); bad = ((normals(X, T) * flat).sum(1) < .8).astype(float) * (free > 0)
                if not bad.any(): break
                for _ in range(2 + go // 20): s = np.zeros(len(P0)); np.maximum.at(s, e[:, 0], bad[e[:, 1]]); bad = np.maximum(bad, .85 * s)
                d = soften(X, 3 + go // 10, .5 * bad[:, None] * (free > 0)[:, None]) - plain
            return d, int((bad > .99).sum())
        def smooth_back(d, plain):  # the plain mode's cloth, its facing and no fold shade
            d = soften(d, 3) * smooth(0, .12, free)[:, None]; d += DEEPER * (d - soften(d, 40)) * free[:, None]; l = np.linalg.norm(d, axis=1, keepdims=True); d *= MOST * np.tanh(l / MOST) / np.maximum(l, 1e-6); d = soften(d, 60, .5 * crest)
            for _ in range(60):
                X = plain + d; flat = normals(soften(X, 25), T); bad = ((normals(X, T) * flat).sum(1) < .35).astype(float) * (free > 0)
                if not bad.any(): break
                for _ in range(2): s = np.zeros(len(P0)); np.maximum.at(s, e[:, 0], bad[e[:, 1]]); bad = np.maximum(bad, .8 * s)
                d = soften(X, 3, .5 * bad[:, None] * (free > 0)[:, None]) - plain
            return d, norm(normals(plain + d, T) + .5 * normals(soften(plain + d, 6), T))
        D, ND, HO, worst = [], [], [], []
        for k in range(K):
            G = blend(w4, M[k]); R = np.linalg.inv(G[:, :, :3]); plain = skin(P0, w4, M[k]); d = down(np.load(f"{WORK}/out{k}.npy")) - skin(P0, w, M[k]); turn = lambda n: norm(np.einsum("nij,nj->ni", R, n))
            if PLAIN: d, facing = smooth_back(d, plain); D.append(np.einsum("nij,nj->ni", R, d)); ND.append(turn(facing) - turn(normals(plain, T))); HO.append(np.zeros(len(P0))); continue
            # crumbs are ironed out; what is left is folds, never more than a hand deep
            behind = smooth(.1, -.15, P0[:, 2])[:, None]; d = soften(soften(d, CRUMBS), 2, .5 * (1 - behind)) * smooth(0, .12, free)[:, None]; d += DEEPER * (d - soften(d, 40)) * free[:, None]; l = np.linalg.norm(d, axis=1, keepdims=True); d *= MOST * np.tanh(l / MOST) / np.maximum(l, 1e-6)
            held = (smooth(.42, .66, abs(P0[:, 0])) * smooth(3.7, 4.15, P0[:, 1]))[:, None]; d = soften(soften(d, 60, .5 * crest), 40, .5 * held)  # by the armpits front and back lie too close to fold: the cloth keeps its old, plain shape
            n = normals(soften(plain, 8), T); into = -(d * n).sum(1); side = smooth(.45, .62, abs(P0[:, 0])) * smooth(3.7, 4.1, P0[:, 1]); lim = SINK + (1 - side) * MOST; d += (np.maximum(into - lim * np.tanh(np.maximum(into, 0) / lim), 0) * (into > 0))[:, None] * n
            d, left = opened(d, plain)
            for _ in range(3): X = plain + d; s = soften(X, 14); n = normals(s, T); deep = -((X - s) * n).sum(1) * (free > 0); d = d + soften((np.maximum(deep - PIT * np.tanh(np.maximum(deep, 0) / PIT), 0) * (deep > 0))[:, None], 2) * n
            X = plain + d; lie = X - soften(X, 14); lie -= (plain - soften(plain, 14)) * (1 - free[:, None]); facing = norm(normals(X + KEEN * lie * free[:, None] * (1 - held), T) + .35 * normals(soften(X, 6), T)); round_ = normals(soften(X, 25), T); facing = norm(facing * (1 - held * (free[:, None] > 0)) + round_ * held * (free[:, None] > 0)); facing = np.where(free[:, None] > 0, sleeves.calm(facing, round_), facing); worst.append(np.degrees(np.arccos(np.clip((facing * round_).sum(1), -1, 1)))[free > 0].max()); HO.append(np.clip((lie * normals(soften(X, 14), T)).sum(1) / DEEP, -.6, 1) * smooth(.02, .3, free) * (1 - held[:, 0]))
            D.append(np.einsum("nij,nj->ni", R, d)); ND.append(turn(facing) - turn(normals(plain, T))); print("pose", k, "moves: mean", np.linalg.norm(d, axis=1).mean().round(3), "most", np.linalg.norm(d, axis=1).max().round(2), "turns: mean deg", np.degrees(np.linalg.norm(ND[-1], axis=1)).mean().round(1), "inside out:", left)
        if worst: print("most a point turns off the lie of the cloth, by pose:", np.round(worst).astype(int))
        D, ND = np.stack(D, 1), np.stack(ND, 1); keep = np.linalg.norm(D, axis=2).max(1) > .003; row = np.zeros(len(P0), int); row[keep] = 1 + np.arange(keep.sum())
        n = struct.unpack("<I", open(SKATER, "rb").read(4))[0]; u = json.loads(open(SKATER, "rb").read(4 + n)[4:])["unique"]; at = np.zeros(u, "<u2"); at[ids] = row[inv]  # (the cuffs' turned edge comes after his own points)
        f = OUT + "/whole_sleeves.bin"; b = open(f, "rb").read(); n = struct.unpack("<I", b[:4])[0]; head = json.loads(b[4:4 + n]); mine = 4 + n + (head["points"] + 1) // 2 * 4 + head["cloth"] * head["poses"] * 16; assert head["points"] == u
        px = np.zeros((keep.sum(), K, 2, 4), "<f2"); px[:, :, 0, :3] = D[keep]; px[:, :, 0, 3] = np.stack(HO, 1)[keep]; px[:, :, 1, :3] = ND[keep]
        head["trunk"] = {"cloth": int(keep.sum()), "poses": K, "at": feature(M, names, J).round(4).tolist()}; top = json.dumps(head).encode(); top += b" " * (-len(top) % 4); out = struct.pack("<I", len(top)) + top + b[4 + n:mine] + px.tobytes() + at.tobytes() + b"\0" * (-(u * 2) % 4); open(f, "wb").write(out); print("TRUNK", keep.sum(), "points,", K, "poses; the file is", round(len(out) / 1e6, 1), "MB")
