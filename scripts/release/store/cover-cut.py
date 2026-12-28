"""Cuts the people of cover-prompts.py out of their green ground: python scripts/release/store/cover-cut.py <out folder> <picture.png>...
How green a pixel is over its other colours gives the edge, hair included; the green light on skin and cloth is then taken off."""
import os
import sys

import cv2
import numpy as np


def cut(path):
    a = cv2.imread(path).astype(np.float32) / 255
    b, g, r = cv2.split(a)
    d = g - np.maximum(r, b)                    # 0 on skin, cloth and grey, high on the ground
    rim = np.concatenate([d[:8].ravel(), d[:, :8].ravel(), d[:, -8:].ravel()])
    ground = np.median(rim[rim > .15]) if (rim > .15).any() else .5
    m = np.clip((d - .06 * ground) / (.62 * ground), 0, 1)
    alpha = 1 - m
    # drop specks left in the ground
    solid = (alpha > .5).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(solid)
    big = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > .002 * solid.size]    # a raised fist may stand apart from the body
    keep = np.isin(lab, big)
    alpha *= cv2.GaussianBlur(cv2.dilate(keep.astype(np.float32), np.ones((9, 9))), (0, 0), 2)
    alpha = cv2.ximgproc.guidedFilter(a, alpha, 3, 1e-4) if hasattr(cv2, "ximgproc") else alpha
    alpha = np.clip((alpha - .06) / .88, 0, 1)
    # take the ground's own light out of the half-seen pixels, then cap green at the other two
    back = np.median(a[(m > .98)], axis=0)
    e = np.maximum(alpha, .12)[..., None]
    f = np.clip((a - (1 - e) * back) / e, 0, 1)
    f[..., 1] = np.minimum(f[..., 1], np.maximum(f[..., 0], f[..., 2]) * .5 + (f[..., 0] + f[..., 2]) * .25)
    return (np.dstack([f, alpha]) * 255).round().astype(np.uint8)


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for p in sys.argv[2:]:
        c = cut(p)
        cv2.imwrite(os.path.join(out, os.path.basename(p)), c)
        print(os.path.basename(p), "figure", f"{(c[..., 3] > 128).mean():.0%}", "soft edge", f"{((c[..., 3] > 12) & (c[..., 3] < 243)).mean():.1%}")
