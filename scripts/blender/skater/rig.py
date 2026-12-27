"""The skeleton the new skater is built round: bones, poses, skinning and its inverse. Game space (feet, y up, +z ahead)."""
import math

import numpy as np

from common import JOINTS

MIDDLE = ("hips", "spine", "chest", "neck", "head")
PARENT = {"hips": "root", "spine": "hips", "chest": "spine", "neck": "chest", "head": "neck", "shoulder": "chest", "upperarm": "shoulder",
          "forearm": "upperarm", "hand": "forearm", "thigh": "hips", "shin": "thigh", "foot": "shin", "uptwist": "upperarm", "foretwist": "forearm"}
BONES = ["root"] + [n + s for n in PARENT for s in ([""] if n in MIDDLE else ["_L", "_R"])]
B = {n: i for i, n in enumerate(BONES)}
J = {}
for n in PARENT:
    p = np.array(JOINTS[n if n in MIDDLE else {"uptwist": "upperarm", "foretwist": "forearm"}.get(n, n) + "_L"], float)
    if n in MIDDLE:
        J[n] = p
    else:
        J[n + "_L"], J[n + "_R"] = p, p * [-1, 1, 1]

# How he stands when his clothes are hung on him: local turns (x, y, z, w) from rest, left side; the right mirrors it.
BODY = {"hips": (0.25, 0, 0, 0.97), "spine": (0.02, 0, 0, 1), "chest": (0.07, 0, 0, 1), "neck": (0.06, 0, 0, 1),
        "thigh": (-0.46, 0.07, 0.04, 0.88), "shin": (0.49, 0, 0, 0.87)}
OPEN = {**BODY, "shoulder": (-0.01, -0.15, 0.08, 0.99), "upperarm": (-0.36, 0, 0.11, 0.93), "forearm": (-0.34, 0, 0.02, 0.94), "foretwist": (0, 0.3, 0, 0.95)}
BENT = {**BODY, "shoulder": (-0.02, -0.10, 0.15, 0.98), "upperarm": (-0.04, -0.22, 0.23, 0.95), "forearm": (-0.79, 0, 0.04, 0.61),
        "uptwist": (0, 0.16, 0, 0.99), "foretwist": (0, -0.12, 0, 0.99)}
OUT_DEG = 50
CUT = {"upperarm": (0, 0, math.sin(math.radians(OUT_DEG / 2)), math.cos(math.radians(OUT_DEG / 2)))}


def qmat(q):
    x, y, z, w = np.array(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mix(a, b, t):
    out = {}
    for k in set(a) | set(b):
        p, q = np.array(a.get(k, (0, 0, 0, 1)), float), np.array(b.get(k, (0, 0, 0, 1)), float)
        p, q = p / np.linalg.norm(p), q / np.linalg.norm(q)
        out[k] = (1 - t) * p + t * (q if p @ q >= 0 else -q)
    return out


def matrices(pose):
    G = {"root": (np.eye(3), np.zeros(3))}
    for n, up in PARENT.items():
        for s in ([""] if n in MIDDLE else ["_L", "_R"]):
            q = np.array(pose.get(n, (0, 0, 0, 1)), float)
            R, t = G[up if up in G else up + s]
            j, q = J[n + s], qmat(q * [1, -1, -1, 1] if s == "_R" else q)
            G[n + s] = (R @ q, R @ j + t - R @ q @ j)
    M = np.zeros((len(BONES), 3, 4))
    for i, n in enumerate(BONES):
        M[i, :, :3], M[i, :, 3] = G[n]
    return M


def skin(P, W, M):
    A = np.einsum("vb,bij->vij", W, M)
    return np.einsum("vij,vj->vi", A[:, :, :3], P) + A[:, :, 3]


def unskin(Q, W, M, floor=0.4):
    A = np.einsum("vb,bij->vij", W, M)
    U, S, Vt = np.linalg.svd(A[:, :, :3])
    inv = np.einsum("vji,vj,vkj->vik", Vt, 1 / np.maximum(S, floor), U)
    return np.einsum("vij,vj->vi", inv, Q - A[:, :, 3])


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bone_weights(n, **parts):
    """Rows of weights from named shares; whatever is left over is an error the caller sees as a sum below 1."""
    W = np.zeros((n, len(BONES)))
    for k, v in parts.items():
        W[:, B[k]] += v
    return W


def limit4(W):
    keep = np.sort(W, 1)[:, -4][:, None]
    W = np.where(W >= keep, W, 0)
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def smooth(X, E, n, k=0.5, w=None):
    X = X.copy()
    deg = np.maximum(np.bincount(E.ravel(), minlength=len(X)).astype(float), 1)
    for _ in range(n):
        s = np.zeros_like(X)
        np.add.at(s, E[:, 0], X[E[:, 1]])
        np.add.at(s, E[:, 1], X[E[:, 0]])
        d = (s / deg[:, None] - X) * k
        X += d if w is None else d * w[:, None]
    return X


def edges_of(F):
    F = np.asarray(F)
    n = F.shape[1]
    e = np.concatenate([np.stack([F[:, i], F[:, (i + 1) % n]], 1) for i in range(n)])
    e = np.sort(e[e[:, 0] != e[:, 1]], 1)
    return np.unique(e, axis=0)


def vertex_normals(P, F):
    F = np.asarray(F)
    T = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]) if F.shape[1] == 4 else F
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    n = np.zeros_like(P)
    for k in range(3):
        np.add.at(n, T[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
