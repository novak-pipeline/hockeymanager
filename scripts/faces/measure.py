"""Head against portrait, so nobody has to judge two thousand men by eye (docs/FACES-AND-CRESTS.md). Pure arithmetic: no model sees the head.

    python scripts/faces/measure.py <owner folder> <points folder> <fits folder> <pictures> <side pictures> <held.json> <who>...

1. From the front, in eye distances: jaw width at the mouth and low down, chin width, chin length under the mouth, where the mouth sits.
   The head's hand-set marks (face_marks.json) stand where the portrait's landmarks do. Only pictures without a beard count.
2. From the side, which the fit does not use: how far back the throat lies under the chin, against the outline of his side view.
Prints the worst first; writes the men over the limit, with the reason, to <held.json>: pack.py ships their portraits without a head.
"""
import json
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cast  # noqa: E402
from bearded import beard_seen  # noqa: E402
from fit import Head, marks  # noqa: E402
from shape import LENS, as_seen, bone_age, shared  # noqa: E402
from throat import measure as under, picture, profile  # noqa: E402

NAMES = ("jaw at mouth", "jaw low", "chin width", "chin length", "mouth place")
LIMIT = np.array([.10, .12, .08, .08, .05])  # at the age his bone is read from; the older man's jaw may differ by twice as much
THROAT = .2  # of nose tip to chin


def ratios(p):
    a, b = p[33], p[263]; e = np.linalg.norm(b - a); r = (b - a) / e; d = np.array([-r[1], r[0]]); wide = lambda i, j: abs((p[j] - p[i]) @ r) / e; down = lambda i, j: (p[j] - p[i]) @ d / e
    return np.array([wide(58, 288), wide(136, 365), wide(149, 378), down(17, 152), ((p[13] - (a + b) / 2) @ d) / e])


def main():
    owner, pts, fits, pics, sides, held_at, *who = sys.argv[1:]; head = Head(owner); ids, M, _ = marks(owner, head); sk = np.where(head.skin)[0]; j, w = shared(head.P[sk], M, 3, .002); first = np.zeros(len(head.P), int); first[head.at] = np.arange(len(head.at)); rows, held = [], {}
    shape = lambda m, a: head.P + np.fromfile(f"{fits}/{m}.a{a}.head.bin", "<f2").reshape(-1, 6)[first, :3]
    for m in who:
        man = cast.man(int(m[4:])); why = []
        if not os.path.exists(f"{fits}/{m}.a28.head.bin"): continue
        img = {a: cv2.imread(f"{pics}/{m}.a{a}.png") for a in cast.STAGES}; L = {a: np.array(json.load(open(f"{pts}/{m}.a{a}.front.points.json"))["points"], float) for a in cast.STAGES}; born = bone_age(man, {a: beard_seen(img[a], L[a]) for a in (20, 28)})
        for a in cast.STAGES:
            said = as_seen(man, a, img[a], L[a]); bare = not any(x in said for x in ("beard", "goatee", "heavy", "sideburns")); q = (shape(m, a)[sk[j]] * w[..., None]).sum(1); e = np.linalg.norm(L[a][263, :2] - L[a][33, :2]); z = .31 * LENS * img[a].shape[0] / e - q[:, 2]
            d = ratios({i: np.array([x / f, -(y - 5.7) / f]) for i, (x, y, _), f in zip(ids, q, z)}) - ratios(dict(enumerate(L[a][:, :2]))); rows.append((m, a, d, said, bare)); over = np.abs(d) > LIMIT * (1 if a == born else 2)
            if bare and over.any(): why.append(f"{a}: " + ", ".join(f"{n} {x:+.2f}" for n, x, o in zip(NAMES, d, over) if o))
        side = f"{sides}/{m}.a{born}.side.png"
        if os.path.exists(side):
            y, z = picture(side); t, n = int(.2 * len(y)), int(.93 * len(y)); p, _, _ = under(y[t:n].astype(float), z[t:n]); h, _, _ = under(*profile(shape(m, born), head))
            if .4 < p[2] < 1.1 and abs(h[2] - p[2]) > THROAT: why.append(f"throat {h[2]:.2f} against {p[2]:.2f}")
        if why: held[m] = "; ".join(why)
    print(f"{'':14}" + "".join(f"{n:>14}" for n in NAMES) + "   (head minus portrait, eye distances; the worst thirty without a beard)")
    for m, a, d, z, _ in sorted((r for r in rows if r[4]), key=lambda r: -np.abs(r[2] / LIMIT).max())[:30]: print(f"{m} {a:>3} " + "".join(f"{x:>14.3f}" for x in d) + "   " + z)
    with open(held_at, "w") as f: json.dump(held, f, indent=1)
    print(f"{len({r[0] for r in rows})} men measured, {len(held)} held back"); [print(" ", m, v) for m, v in held.items()]


if __name__ == "__main__": main()
