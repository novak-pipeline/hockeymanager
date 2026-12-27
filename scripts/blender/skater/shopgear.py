"""
The bought model's own gloves and skates against our bones (docs/SKATER-REWORK.md): the glove's fingers are closed round the
shaft where the game holds it, the skate stands with its steel where today's stands. Numpy alone.
Used by whole.py.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    import bpy  # noqa: F401
except ModuleNotFoundError:  # (common.py wants Blender for its other half)
    from unittest.mock import MagicMock
    sys.modules.update({k: MagicMock() for k in ("bpy", "bmesh", "mathutils", "mathutils.bvhtree")})
from rig import B, BONES, J  # noqa: E402
from shop import Shop  # noqa: E402

K = 3.45
GRIP, AXIS = np.array([-.0716, -.5299, -.0094]), np.array([-.0606, .2648, -.9624])  # (glove.py: the shaft in the hand bone's frame; it stays)
opt = lambda k, d: next((float(a.split("=")[1]) for a in sys.argv if a.startswith(f"--{k}=")), d)
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def turn(axis, a):
    x, y, z = axis / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + s * k + (1 - c) * k @ k


def normals(P, F, key):
    """Smooth over the uv seams too."""
    n = np.zeros((key.max() + 1, 3)); c = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    for i in range(3): np.add.at(n, key[F[:, i]], c)
    n = n[key]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def left(s, name):
    P, N, U, W, F = s.mesh(name); on = P[:, 0] > 0; at = np.cumsum(on) - 1; F = at[F[on[F].all(1)]]
    return P[on], U[on], W[on], F, np.unique(P[on].round(5), axis=0, return_inverse=True)[1].ravel()


def pads(P, W, F):
    """The loose pads under his wrist are pieces of their own, hung on other bones than the glove they lie on: they stood off it as soon as
    the wrist bent, one corner did so from the start. Each is laid flat on the glove and rides, whole, on the spot it covers."""
    key = np.unique(P.round(5), axis=0, return_inverse=True)[1].ravel(); up = np.arange(key.max() + 1); T = key[F]
    while True:
        low = up[T].min(1); new = up.copy(); np.minimum.at(new, T.ravel(), np.repeat(low, 3)); new = new[new]
        if (new == up).all(): break
        up = new
    piece = up[key]; P, W = P.copy(), W.copy(); size = {c: (piece[F[:, 0]] == c).sum() for c in np.unique(piece)}; big = np.isin(piece, [c for c, n in size.items() if n > 400])
    for c, n in size.items():
        if n > 400: continue
        m = piece == c; d = np.linalg.norm(P[m][:, None] - P[big][None], axis=2); W[m] = W[big][d.argmin(1)].mean(0)
        q = P[m]; A = np.c_[np.ones(len(q)), q - q.mean(0)]; gap = P[big][d.argmin(1)] - q; P[m] = q + A @ np.linalg.lstsq(A, gap, rcond=1e-2)[0] * .8  # (tipped and set down, not squashed point by point)
        print("PAD", n, "triangles, off the glove", (d.min() * K).round(3), "to", (d.min(1).max() * K).round(3), "ft, now to", (np.linalg.norm(P[m][:, None] - P[big][None], axis=2).min(1).max() * K).round(3), "size", (np.ptp(q, 0) * K).round(2), (np.ptp(P[m], 0) * K).round(2))
    return P, W


def glove(s, frames=False):
    """frames: instead of the mesh, where each bone of his hand puts his own points (metres), in our hand bone's frame."""
    P, U, W, F, key = left(s, "GLOVE"); at = {n: s.at[i][:3, 3] for i, n in enumerate(s.names)}; I = {n: i for i, n in enumerate(s.names)}
    R = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.]])  # his arm was out at his side, palm down; ours hangs, palm to the thigh
    move = np.array([opt("gx", .02), opt("gy", -.215), opt("gz", .012)]); put = lambda p: (p - at["LeftHand"]) @ R.T * K * [1, 1, opt("gw", 1.)] + move
    Q = put(P); joint = {n: put(p) for n, p in at.items() if n.startswith("Left")}
    off = lambda q: np.linalg.norm(np.cross(q - GRIP, AXIS), axis=1)
    pose = {n: (np.eye(3), np.zeros(3)) for n in s.names}
    def bend(n, r):
        """Turns joint n and all beyond it about its own (already moved) place."""
        c = pose[n][0] @ joint[n] + pose[n][1]
        for m in s.names:
            k = m
            while k != n and s.parent[I[k]] >= 0: k = s.names[s.parent[I[k]]]
            if k == n: A, t = pose[m]; pose[m] = (r @ A, r @ (t - c) + c)
    def posed(only=None):
        M = np.stack([pose[n][0] for n in s.names]); t = np.stack([pose[n][1] for n in s.names]); q = Q if only is None else Q[only]; w = W if only is None else W[only]
        return np.einsum("vb,bij,vj->vi", w, M, q) + w @ t
    r_, palm = opt("shaft", .052), np.array([-1., 0, 0]); near = 0; bill = 0; bends = np.radians(np.array(np.meshgrid(np.arange(0, 91, 9), np.arange(30, 118, 8), np.arange(20, 91, 10), indexing="ij")).reshape(3, -1).T)
    ax = AXIS / np.linalg.norm(AXIS); e1 = np.array([1., 0, 0]); e1 -= ax * (e1 @ ax); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1); e2 = e2 if e2[1] < 0 else -e2
    way = lambda q: np.arctan2((q - GRIP) @ e2, (q - GRIP) @ e1)  # which side of the shaft: 0 his palm's, a quarter under it, a half its far side, minus a quarter over it
    for f in ("Index", "Middle", "Ring", "Little"):
        # the whole finger at once: the three bends that lay it round the shaft, not one joint after the other (the first would stop against it, straight)
        chain = [f"Left{f}{q}" for q in ("Proximal", "Intermediate", "Distal")]; ids = [I[n] for n in chain]; on = W[:, ids].sum(1) > .5; q, w = Q[on], W[on][:, ids]; w = np.c_[w, 1 - w.sum(1)]; own = [w[:, i] > .55 for i in range(3)]
        d = joint[chain[2]] - joint[chain[0]]; close = turn(np.array([1., 0, 0]), np.arctan2(d[2], -d[1]) * opt("close", .85)); axis = np.cross(close @ d, palm); axis /= np.linalg.norm(axis); best = None
        for want in bends:
            R0 = turn(axis, want[0]) @ close; c0 = joint[chain[0]]; R1 = turn(axis, want[1]) @ R0; c1 = R0 @ (joint[chain[1]] - c0) + c0; R2 = turn(axis, want[2]) @ R1; c2 = R1 @ (joint[chain[2]] - joint[chain[1]]) + c1
            g = w[:, :1] * ((q - c0) @ R0.T + c0) + w[:, 1:2] * ((q - joint[chain[1]]) @ R1.T + c1) + w[:, 2:3] * ((q - joint[chain[2]]) @ R2.T + c2) + w[:, 3:] * q; o = off(g)
            cost = np.maximum(r_ - o, 0).mean() * 60 + sum(abs(o[m].min() - r_) * k for m, k in zip(own, (1, 4, 6))) + ((want - np.radians([52, 70, 42])) ** 2).sum() * .06 + max(0, near and abs(want.sum() - near) - .3) * .3
            round_ = (way(g[own[2]].mean(0)) + 1) % (2 * np.pi) - 1; cost += max(0, 2.75 - round_) * 1.2 + max(0, round_ - 4.2)  # (under the shaft and round to its far side, or he only touches it with a closed fist beside it)
            if best is None or cost < best[0]: best = cost, want, [o[m].min().round(3) for m in own] + [np.degrees(round_).round()]
        cost, want, o = best; near = want.sum(); bill += cost; print(f, np.degrees(want).round(), "deg, off the shaft, how far round", o, "cost", round(cost, 3)); bend(chain[0], close)
        for n, a in zip(chain, want): bend(n, turn(axis, a))
    print("FIST", round(bill, 3))
    down = np.array([0, -1., 0])
    th = np.isin(W.argmax(1), [I[n] for n in I if n.startswith("LeftThumb")]); last = W[:, I["LeftThumbDistal"]] > .5; index = posed(W[:, I["LeftIndexDistal"]] > .5).mean(0); keep = {n: pose[n] for n in pose}; best = None
    along = lambda q: (q - GRIP) @ (AXIS / np.linalg.norm(AXIS))
    def thumb(t):
        pose.update(keep); bend("LeftThumbMetacarpal", turn(down, t[0])); bend("LeftThumbMetacarpal", turn(np.array([1., 0, 0]), t[1])); bend("LeftThumbProximal", turn(down, t[2])); bend("LeftThumbDistal", turn(down, t[3])); bend("LeftThumbProximal", turn(np.array([0, 0, 1.]), t[4]))
    for t in np.radians(np.array(np.meshgrid((10, 25, 40), (-25, 0, 25, 45), (0, 20, 40), (0, 25, 50), (-40, 0, 40, 70), indexing="ij")).reshape(5, -1).T):
        thumb(t); q = posed(th); o = off(q); tip = off(posed(last)); mid = posed(last).mean(0)
        # laid over the shaft beside the first finger: touching it, all of it near, neither in the shaft nor in the finger
        cost = np.maximum(r_ - o, 0).mean() * 60 + abs(tip.min() - r_) * 5 + np.maximum(o - .17, 0).mean() * 14 + max(0, .13 - np.linalg.norm(mid - index)) * 6 + (np.array(t) ** 2).sum() * .01
        round_ = -(((way(mid) - 1.2) % (2 * np.pi)) + 1.2 - 2 * np.pi); cost += abs(round_ - 2.3) * 1.5  # (over the shaft, to meet the first finger)
        if best is None or cost < best[0]: best = cost, t, tip.min().round(3), o.max().round(3), round_
    thumb(best[1]); print("THUMB", np.degrees(best[1]).round(), "tip off the shaft", best[2], "farthest", best[3], "round", np.degrees(best[4]).round(), "cost", best[0].round(3))
    if frames:
        S_ = R * K * np.array([[1], [1], [opt("gw", 1.)]]); return {n: (A @ S_, A @ (move - S_ @ at["LeftHand"]) + t) for n, (A, t) in pose.items() if n == "LeftHand" or any(f in n for f in ("LeftIndex", "LeftMiddle", "LeftRing", "LeftLittle", "LeftThumb"))}
    G = posed(); print("GLOVE off the shaft", off(G).min().round(3), "share inside it", (off(G) < .04).mean().round(3)); G = G + J["hand_L"]
    w = np.zeros((len(G), len(BONES))); fore = ramp(J["hand_L"][1] - .10, J["hand_L"][1] + .04, G[:, 1]) * .5; w[:, B["hand_L"]] = 1 - fore; w[:, B["foretwist_L"]] = fore
    return G, normals(G, F, key), U, w, F, ramp(.25, .6, -normals(P, F, key)[:, 1]) * ramp(.05, -.1, G[:, 1] - J["hand_L"][1])


def skate_frame(s):
    """Where his foot bone puts his own points (metres) so his steel stands on today's, in our space."""
    P, *_ = left(s, "SHOE"); low = P[:, 1] < .012; c = P[low].mean(0); q = P[low] - c; d = np.linalg.svd(q[:, [0, 2]], full_matrices=False)[2][0]; d = d * np.sign(d[1])
    a = np.arctan2(d[0], d[1]); A = turn(np.array([0, 1., 0]), -a) * K; Q = P @ A.T; on = Q[:, 1] < Q[:, 1].min() + .05
    t = np.array([.4435 - Q[on, 0].mean(), -Q[:, 1].min(), .165 - (Q[on, 2].min() + Q[on, 2].max()) / 2]); print("SKATE turned in", np.degrees(a).round(1), "deg, steel", (Q[on, 2].min() + t[2]).round(2), (Q[on, 2].max() + t[2]).round(2)); return A, t


