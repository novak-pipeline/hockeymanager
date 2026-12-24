"""
Shapes the bought sweater's sleeves for how a hockey player holds his arms (docs/SKATER-REWORK.md). It was modelled in a
T-pose: a ball of a shoulder, a groove round the arm and folds that stack up when he reaches for the ice. Here the folds are
taken out, the cap slopes into a straight loose sleeve, the turn of the arm is shared over more cloth, and the rest shape is
solved so that it is smooth in the game's own poses (pose-dump.mjs), not only in one. Plain numpy, no Blender.
"""
import json

import numpy as np

from rig import B, BONES, J, edges_of, limit4, ramp, smooth, unskin, vertex_normals


def read_poses(path, names=BONES):
    """Skin matrices (pose, bone, 3, 4) in this file's bone order, and what he is doing in each."""
    d = json.load(open(path))
    at = [d["names"].index(n) if n in d["names"] else None for n in names]
    M = np.array([o["m"] for o in d["out"]], float).reshape(len(d["out"]), -1, 4, 4).transpose(0, 1, 3, 2)
    out = np.zeros((len(M), len(names), 3, 4))
    out[:, :, :3, :3] = np.eye(3)
    for i, a in enumerate(at):
        if a is not None:
            out[:, i] = M[:, a, :3]
    return out, [o["k"] + " " + o["play"].split("+")[-1] for o in d["out"]]


def unlike(M, n):
    """n poses as unlike each other as can be, by where they put the arms (a point on each arm bone, seen from the chest)."""
    c = M[:, B["chest"]]
    q = []
    for b in ("shoulder_L", "upperarm_L", "forearm_L", "shoulder_R", "upperarm_R", "forearm_R"):
        p = np.r_[J[b] + [(-.6 if b.endswith("R") else .6), -.6, 0], 1]
        w = np.einsum("pij,j->pi", M[:, B[b]], p) - c[:, :, 3]
        q.append(np.einsum("pji,pj->pi", c[:, :, :3], w))
    q = np.concatenate(q, 1)
    pick = [int(((q - np.median(q, 0)) ** 2).sum(1).argmin())]
    d = ((q - q[pick[0]]) ** 2).sum(1)
    while len(pick) < n:
        pick.append(int(d.argmax()))
        d = np.minimum(d, ((q - q[pick[-1]]) ** 2).sum(1))
    return pick


def cot_weights(P, F, lo=.05, hi=3.):
    """Edge weights that let a smoothing step move cloth in and out without sliding it along."""
    d = {}
    for i in range(3):
        a, b, c = F[:, i], F[:, (i + 1) % 3], F[:, (i + 2) % 3]
        e, f = P[a] - P[c], P[b] - P[c]
        w = (e * f).sum(1) / np.maximum(np.linalg.norm(np.cross(e, f), axis=1), 1e-9) / 2
        for x, y, v in zip(np.minimum(a, b).tolist(), np.maximum(a, b).tolist(), w.tolist()):
            d[(x, y)] = d.get((x, y), 0) + v
    return np.array(list(d)), np.clip(np.array(list(d.values())), lo, hi)


class Lap:
    """x minus the weighted mean of its neighbours, and the transpose of that."""
    def __init__(self, E, w, n):
        self.a, self.b, self.w, self.n = E[:, 0], E[:, 1], w, n
        s = np.bincount(self.a, w, n) + np.bincount(self.b, w, n)
        self.s = np.maximum(s, 1e-9)

    def sum(self, X):
        return np.stack([np.bincount(self.a, self.w * X[self.b, k], self.n) + np.bincount(self.b, self.w * X[self.a, k], self.n) for k in range(X.shape[1])], 1)

    def __call__(self, X):
        return X - self.sum(X) / self.s[:, None]

    def t(self, Y):
        return Y - self.sum(Y / self.s[:, None])


def fair(X0, W, L, mask, poses, stiff, hold, steps=120):
    """Rest positions near X0 whose cloth bends as little as it can over all the poses. Conjugate gradients."""
    A = np.einsum("vb,pbij->pvij", W, poses)
    R, T = A[..., :3], A[..., 3]
    free = mask[:, None]
    k = stiff / len(poses)
    app = lambda D: hold * D + k * sum(np.einsum("vji,vj->vi", r, L.t(mask[:, None] ** 2 * L(np.einsum("vij,vj->vi", r, D)))) for r in R)
    # (what is asked of the bend: none beyond that of the shape itself, so his size stays)
    g = -k * sum(np.einsum("vji,vj->vi", r, L.t(mask[:, None] ** 2 * L(np.einsum("vij,vj->vi", r, X0) + t))) for r, t in zip(R, T)) * free
    D = np.zeros_like(X0)
    r = g.copy()
    p = r.copy()
    rr = (r * r).sum()
    for _ in range(steps):
        q = app(p * free) * free
        a = rr / max((p * q).sum(), 1e-20)
        D += a * p
        r -= a * q
        n = (r * r).sum()
        if n < 1e-12:
            break
        p = r + p * n / rr
        rr = n
    return X0 + D * free


def bend(X, W, L, mask, poses):
    """Mean bend of the cloth in a pose: the number the solve brings down."""
    return np.array([np.average(np.linalg.norm(L(np.einsum("vij,vj->vi", a[..., :3], X) + a[..., 3]), axis=1), weights=mask + 1e-9) for a in np.einsum("vb,pbij->pvij", W, poses)])


SIZE_AT = ((.60, .80, 1.0, 1.3, 1.6, 1.85, 2.05), (1, .96, .93, .97, 1.02, 1.05, 1))  # the sleeve's girth against theirs, by how far out (T-pose, ft)


def straight(T, cloth, size=SIZE_AT):
    """In the T-pose: the sleeve's folds and groove averaged out into one loose tube that narrows evenly from the cap."""
    T = T.copy()
    for s in (1, -1):
        x = T[:, 0] * s
        on = np.nonzero(x > .50)[0]
        src = cloth[x[cloth] > .72]
        knots = np.linspace(.72, x.max(), 24)
        mid = np.array([[(lambda q: (q.min() + q.max()) / 2)(T[src[np.abs(x[src] - k) < .10], c]) for c in (1, 2)] for k in knots])
        mid = np.stack([np.polyval(np.polyfit(knots, mid[:, c], 2), knots) for c in (0, 1)], 1)
        at = lambda v: np.stack([np.interp(v, knots, mid[:, c]) for c in (0, 1)], 1)
        off = T[:, 1:] - at(x)
        r, a = np.linalg.norm(off, axis=1), np.arctan2(off[:, 0], off[:, 1])
        k = ramp(.62, 1.0, x[on])
        for i, v in zip(k.nonzero()[0], on[k > 0]):
            w = np.exp(-((x[src] - x[v]) / .16) ** 2 - ((np.angle(np.exp(1j * (a[src] - a[v])))) / .5) ** 2)
            d = np.c_[np.ones(len(src)), x[src] - x[v]] * w[:, None]
            m = np.linalg.solve(d.T @ np.c_[np.ones(len(src)), x[src] - x[v]] + 1e-6 * np.eye(2), d.T @ r[src])[0]
            new = (r[v] * (1 - k[i]) + m * k[i]) * np.interp(x[v], *size)
            T[v, 1:] = at(x[v:v + 1])[0] + off[v] / max(r[v], 1e-9) * new
    return T


def folds(T, near):
    """Where to push the finished sleeve in and out (ft): a few soft folds across the inside of the elbow and one under the shoulder cap."""
    x, out = np.abs(T[:, 0]), np.zeros(len(T))
    round_ = np.arctan2(T[:, 1] - 4.95, T[:, 2] + .14)  # 0 ahead of the arm (inside of the elbow), up is positive
    side = .35 + .65 * (.5 + .5 * np.cos(round_ + .5))
    for at, size, wide, lean in ((1.18, .020, .055, .10), (1.42, .024, .050, -.05), (1.58, .022, .045, .07), (1.76, .016, .05, -.06)):
        d = (x - at - lean * np.sin(round_)) / wide
        out += size * side * (np.exp(-d * d) - .6 * np.exp(-((d - 1.6) ** 2)))
    return out * (1 - near)


def shape(T, cloth, F, W, near, arm, swing, MB, poses, stiff=35., rounds=50):
    """The whole job: T-pose points and weights in, where they stand and the weights to use out. swing(T, arm) stands him up."""
    x = np.abs(T[:, 0])
    body = 1 - ramp(4.5, 4.1, T[:, 1]) * (x < .86)
    P = swing(straight(T, cloth), arm)
    E, w = cot_weights(P, F)
    L = Lap(E, w, len(T))
    W = limit4(smooth(W, E, rounds, .5, ramp(.30, .6, x) * (1 - near) * body))
    mask = ramp(.35, .75, x) * (1 - near) * ramp(1.99, 1.88, x) * (1 - ramp(4.2, 3.7, T[:, 1]) * (x < .86))
    R = unskin(P, W, MB)
    X = fair(R, W, L, mask, poses, stiff, .02)
    print("  SLEEVES bend a pose", bend(R, W, L, mask, poses).mean().round(4), "to", bend(X, W, L, mask, poses).mean().round(4), "moved", np.abs(X - R).max().round(2))
    A = np.einsum("vb,bij->vij", W, MB)
    P = np.einsum("vij,vj->vi", A[..., :3], X) + A[..., 3]
    return P + vertex_normals(P, F) * folds(T, near)[:, None], W
