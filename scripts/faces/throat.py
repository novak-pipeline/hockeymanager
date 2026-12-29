"""The line under his chin, head against side view, which the fit does not use: how far back the throat lies at set depths under the chin's underside, and the angle there.

    python throat.py <owner folder> <side pictures folder> <fits folder> <who>...      (all lengths: nose base to chin = 1)
"""
import os, sys
import cv2, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cast
from fit import Head
AT = np.array([.1, .2, .3, .45, .6])


def picture(path):
    """Front edge of the outline per row, forward = +, in pixels."""
    im = cv2.imread(path).astype(float); h, w = im.shape[:2]; bg = np.median(np.concatenate([im[:40, :40].reshape(-1, 3), im[:40, -40:].reshape(-1, 3)]), 0); on = np.abs(im - bg).max(2) > 26
    on = cv2.morphologyEx(on.astype("u1"), cv2.MORPH_OPEN, np.ones((5, 5))) > 0; rows = np.arange(h); l = np.where(on.any(1), on.argmax(1), w); r = np.where(on.any(1), w - 1 - on[:, ::-1].argmax(1), 0)
    band = slice(int(.35 * h), int(.7 * h)); right = np.ptp(np.sort(r[band])[-60:]) > np.ptp(np.sort(l[band])[:60]); return rows, (r if right else w - l).astype(float)


def reading(y, z):
    """y down, z forward, along the outline from brow to neck: nose, chin and what is under it."""
    n = len(y); k = np.argmax(np.where((y > y[0] + .30 * (y[-1] - y[0])) & (y < y[0] + .72 * (y[-1] - y[0])), z, -1e9)); return k


def curve(y, z, nose, one):
    """From the nose tip down: chin point (farthest forward of the lowest bulge), its underside, the throat."""
    s = (y - y[nose]) / one; ok = (s > .75) & (s < 1.6); i = np.where(ok)[0]; chin = i[np.argmax(z[i])]; return chin


def measure(y, z):
    """All in head sizes of nose tip to chin point."""
    nose = reading(y, z); span = y[-1] - y[0]; lo = (y > y[nose] + .12 * span) & (y < y[nose] + .45 * span); i = np.where(lo)[0]; d = np.diff(z)
    # chin point: last local maximum before the line runs back for good
    best = max(i, key=lambda k: z[k] + .55 * (y[k] - y[nose])); one = y[best] - y[nose]; f = lambda t: (z[best] - np.interp(y[best] + t * one, y, z)) / one
    back = np.array([f(t) for t in AT]); return back, np.degrees(np.arctan2(back[2], AT[2])), one


def profile(P, head):
    """The head's outline from the side, all of its skin."""
    T = P[head.F[head.skin[head.F[:, 0]]]]; ys = np.arange(5.95, 5.24, -.0025); out = []
    for y in ys:
        a = T[:, :, 1] - y; z = []
        for i, j in ((0, 1), (1, 2), (2, 0)): c = a[:, i] * a[:, j] < 0; t = a[c, i] / (a[c, i] - a[c, j]); q = T[c, i] + (T[c, j] - T[c, i]) * t[:, None]; z.append(q[np.abs(q[:, 0]) < .06, 2])
        z = np.concatenate(z); out.append(z.max() if len(z) else np.nan)
    z = np.array(out); ok = np.isfinite(z); return -ys[ok], z[ok]


def main():
    owner, sides, fits, *who = sys.argv[1:]; head = Head(owner); first = np.zeros(len(head.P), int); first[head.at] = np.arange(len(head.at)); print("back from the chin at", AT, "under it, then the angle (0 = straight down, 90 = straight back)")
    y, z = profile(head.P, head); b, a, _ = measure(y, z); print("the bought head      ", b.round(2), round(a))
    for m in who:
        man = cast.man(int(m[4:])); age = 20 if any(w in man["fuzz"]["28"] for w in ("beard", "goatee")) else 28; p = f"{sides}/{m}.a{age}.side.png"
        if not os.path.exists(p): print(m, "no side view at", age); continue
        ry, rz = picture(p); top = int(.2 * len(ry)); b1, a1, _ = measure(ry[top:int(.93 * len(ry))].astype(float), rz[top:int(.93 * len(ry))])
        P = head.P + np.frombuffer(open(f"{fits}/{m}.a{age}.head.bin", "rb").read(), "<f2").reshape(-1, 6)[first, :3]; b2, a2, _ = measure(*profile(P, head)); print(m, "picture", b1.round(2), round(a1), "  head", b2.round(2), round(a2))


if __name__ == "__main__": main()
