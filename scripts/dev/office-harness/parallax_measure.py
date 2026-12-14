"""Measure how far image patches moved between two renders (parallax.mjs writes the spec).

For each landmark: take a 48x48 patch around its projected position in frame 0 and find the best
horizontal+vertical shift into frame 1 (sum of squared differences, +-90 px, +-12 px). Prints the
measured shift, the shift the real geometry predicts, and for each mode the spread between the
nearest and farthest landmark (near/far ratio): a painted backdrop gives ~1, depth gives > 1.
Usage: python -I parallax_measure.py <dir>/parallax.json
"""
import json, sys
import numpy as np
from PIL import Image

spec = json.load(open(sys.argv[1]))
P, SX, SY = 24, 90, 12


def load(f):
    return np.asarray(Image.open(f).convert('L'), dtype=np.float32)


def measure(a, b, x, y):
    h, w = a.shape
    x, y = int(round(x)), int(round(y))
    if x - P - SX < 0 or x + P + SX >= w or y - P - SY < 0 or y + P + SY >= h:
        return None
    pa = a[y - P:y + P, x - P:x + P]
    if pa.std() < 2.0:
        return None  # flat patch: nothing to match
    best = None
    for dy in range(-SY, SY + 1):
        for dx in range(-SX, SX + 1):
            pb = b[y + dy - P:y + dy + P, x + dx - P:x + dx + P]
            e = float(((pa - pb) ** 2).mean())
            if best is None or e < best[0]:
                best = (e, dx, dy)
    return best[1], best[2]


print(f"eye slid {spec['shift']} m sideways; shift of each landmark's patch, px (measured | predicted by geometry)")
for mode, files in spec['frames'].items():
    a, b = load(files[0]), load(files[1])
    shifts = {}
    for m in spec['marks']:
        pr = spec['predicted'].get(m)
        if not pr or not pr[0] or not pr[1]:
            continue
        p0, p1 = pr
        got = measure(a, b, p0['x'], p0['y'])
        pred = p1['x'] - p0['x']
        shifts[m] = got[0] if got else None
        print(f"  {mode:6s} {m:11s} at ({p0['x']:6.0f},{p0['y']:5.0f})  measured {('%+4d' % got[0]) if got else '  n/a'}  predicted {pred:+6.1f}")
    vals = [abs(v) for v in shifts.values() if v is not None]
    if len(vals) >= 2 and min(vals) > 0:
        print(f"  {mode:6s} near/far shift ratio {max(vals) / min(vals):.2f} (spread {max(vals) - min(vals)} px)")
    elif len(vals) >= 2:
        print(f"  {mode:6s} spread {max(vals) - min(vals)} px (smallest shift 0)")
