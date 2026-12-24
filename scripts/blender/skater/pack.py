"""The skater's file for the game (src/render3d/newSkater.ts reads it), and the bit of arm between sleeve and glove."""
import json
import struct

import numpy as np

from rig import B, BONES, J, ramp, vertex_normals

NAMES = BONES + ["stick", "stick_blade"]
GROUPS = ("clothes", "gear", "helmet", "visor")  # (the game leaves out the last two when it has today's helmet)


def wrists(ys=(4.05, 3.8, 3.55, 3.40, 3.28, 3.15), wide=(.165, .120)):
    """A black sleeve on each forearm, into the glove, and a dark floor in its cuff; ys: its rings, wide: its radius at the top and at the hand."""
    out = []
    for s_ in (1, -1):
        m_ = 14
        side = "L" if s_ > 0 else "R"; cx = J[f"hand_{side}"][0]
        v_, f_, w_ = [], [], []
        for y_ in ys:
            t_ = ramp(4.05, 3.15, y_); r_ = wide[0] + (wide[1] - wide[0]) * t_; cxy = J[f"forearm_{side}"] * (1 - ramp(4.178, 3.312, y_)) + J[f"hand_{side}"] * ramp(4.178, 3.312, y_)
            for i in range(m_):
                a_ = 2 * np.pi * i / m_; v_.append([cxy[0] + r_ * np.cos(a_), y_, cxy[2] + r_ * np.sin(a_)])
                w = np.zeros(len(BONES)); h_ = ramp(3.42, 3.22, y_); k_ = ramp(4.1, 3.5, y_) * .5; w[B[f"hand_{side}"]] = h_; w[B[f"foretwist_{side}"]] = (1 - h_) * k_; w[B[f"forearm_{side}"]] = (1 - h_) * (1 - k_); w_.append(w)
        for r in range(len(ys) - 1):
            for i in range(m_): f_.append([r * m_ + i, r * m_ + (i + 1) % m_, (r + 1) * m_ + (i + 1) % m_, (r + 1) * m_ + i])
        v_, f_, w_ = np.array(v_), np.array(f_), np.array(w_); n_ = vertex_normals(v_, f_)
        if (n_[:, 0] * (v_[:, 0] - cx)).sum() < 0: f_ = f_[:, ::-1]; n_ = -n_
        # and a dark floor in the glove's cuff, so nobody looks through it
        k0 = len(v_); ctr_ = J[f"hand_{side}"] + [0, -.075, 0]; ring_ = np.array([ctr_ + [.145 * np.cos(2 * np.pi * i / m_), 0, .150 * np.sin(2 * np.pi * i / m_)] for i in range(m_)])
        v_ = np.r_[v_, ring_, [ctr_ + [0, .03, 0]]]; hw = np.zeros(len(BONES)); hw[B[f"hand_{side}"]] = 1; w_ = np.r_[w_, np.tile(hw, (m_ + 1, 1))]; n_ = np.r_[n_, np.tile([0, 1., 0], (m_ + 1, 1))]
        f_ = np.r_[f_, [[k0 + m_, k0 + (i + 1) % m_, k0 + i, k0 + i] for i in range(m_)]]
        T = np.array([[f[i] for i in t] for f in f_ for t in ((0, 1, 2), (0, 2, 3))]).ravel()
        out.append(("gear", v_[T], n_[T], np.full((len(T), 2), (.95, .2)), w_[T]))
    return out


def write(path, parts, faces=()):
    """parts: (group, points, normals, uv, weights), three rows a triangle; faces: other faces for the head, the first of the gear."""
    parts = list(parts)
    pad = lambda W, k=None: np.c_[W, np.zeros((len(W), 2))] if k is None else np.eye(len(NAMES))[np.full(len(W), NAMES.index(k))]
    def marks(p, bone):
        p = np.array(p, float); return ("gear", p, np.tile([0, 1., 0], (len(p), 1)), np.full((len(p), 2), .95), pad(np.zeros((len(p), len(BONES))), bone))
    parts.append(marks([(0, .49, 0), (.01, 5.627, 0), (-.01, 5.627, 0)], "stick"))
    parts.append(marks([(.530, 0, -.0103), (.550, 0, -.0103), (.5390, .02, -.0101)], "stick_blade"))
    allp = {k: [] for k in GROUPS}
    for g, p, n, uv, w in parts: allp[g].append((p, n, uv, w if w.shape[1] == len(NAMES) else pad(w)))
    rows, groups = [], []
    at = 0
    for g in GROUPS:
        c_ = sum(len(x[0]) for x in allp[g]); groups.append({"group": g, "start": at, "count": c_}); at += c_; rows += allp[g]
    P, N, UV, W = (np.concatenate([r[i] for r in rows]) for i in range(4))
    top = np.argsort(-W, 1)[:, :4]; wt = np.take_along_axis(W, top, 1); wt /= wt.sum(1, keepdims=True)
    assert np.isfinite(P).all() and np.isfinite(N).all() and np.isfinite(wt).all()
    g0 = next(g["start"] for g in groups if g["group"] == "gear")  # (the head is the first of the gear)
    head = json.dumps({"faces": {"n": len(faces), "start": g0 if len(faces) else 0, "count": faces.shape[2] if len(faces) else 0}, "count": len(P), "bones": NAMES, "groups": groups, "stickLen": 5.627}).encode(); head += b" " * (-(len(head) + 4) % 4)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<I", len(head)) + head)
        for a in (P, N, UV, wt): fh.write(np.asarray(a, "<f4").tobytes())
        fh.write(top.astype("u1").tobytes())
        if len(faces): fh.write(np.concatenate([faces, np.zeros((*faces.shape[:3], 1))], -1).astype("<f2").tobytes())  # per face: how far each point and its normal move
    print("PACKED", len(P) // 3, "triangles", {g["group"]: g["count"] // 3 for g in groups}, "box", P.min(0).round(2), P.max(0).round(2))
