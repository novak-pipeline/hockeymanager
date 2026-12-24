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


def glove(s, frames=False):
    """frames: instead of the mesh, where each bone of his hand puts his own points (metres), in our hand bone's frame."""
    P, U, W, F, key = left(s, "GLOVE"); at = {n: s.at[i][:3, 3] for i, n in enumerate(s.names)}; I = {n: i for i, n in enumerate(s.names)}
    R = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.]])  # his arm was out at his side, palm down; ours hangs, palm to the thigh
    move = np.array([opt("gx", .10), opt("gy", -.13), opt("gz", .012)]); put = lambda p: (p - at["LeftHand"]) @ R.T * K * [1, 1, opt("gw", 1.)] + move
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
    r_, palm = opt("shaft", .052), np.array([-1., 0, 0])
    for f in ("Index", "Middle", "Ring", "Little"):
        for part, most in (("Proximal", opt("a1", 78)), ("Intermediate", opt("a2", 100)), ("Distal", opt("a3", 60))):
            n = f"Left{f}{part}"; kids = {"Proximal": "Intermediate", "Intermediate": "Distal"}.get(part); mine = W[:, I[n]] > .55; a = 0
            tip = pose[n][0] @ (joint[f"Left{f}{kids}"] if kids else Q[mine].mean(0)) + pose[n][1] - (pose[n][0] @ joint[n] + pose[n][1]); axis = np.cross(tip, pose[n][0] @ palm); axis[1] *= .3
            want = {"Proximal": opt("b1", 48), "Intermediate": opt("b2", 78), "Distal": opt("b3", 42)}[part]  # a loose fist, let go where it would press into the shaft
            best = min(range(0, int(most) + 1, 3), key=lambda d: (bend(n, turn(axis, np.radians(d))), np.maximum(r_ - off(posed(mine)), 0).sum() * 40 + abs(d - want) / 60, bend(n, turn(axis, np.radians(-d))))[1])
            bend(n, turn(axis, np.radians(best))); a = best
            print(n, a, "deg, off the shaft", off(posed(mine)).min().round(3))
    down = np.array([0, -1., 0])
    bend("LeftThumbMetacarpal", turn(down, np.radians(opt("t0", 30)))); bend("LeftThumbMetacarpal", turn(np.array([1., 0, 0]), np.radians(opt("t1", 0))))
    for n, d in (("LeftThumbProximal", opt("t2", 15)), ("LeftThumbDistal", opt("t3", 20))): bend(n, turn(down, np.radians(d)))
    th = np.isin(W.argmax(1), [I[n] for n in I if n.startswith("LeftThumb")]); print("thumb off the shaft", off(posed(th)).min().round(3))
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


