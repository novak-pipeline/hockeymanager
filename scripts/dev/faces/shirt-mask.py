"""Shirt masks for generated portraits (docs/FACES-AND-CRESTS.md, "Portraits in the club's jersey").

Every portrait is generated in one plain base shirt (navy crew-neck training top on a charcoal backdrop). This finds
that shirt and writes a mask next to each portrait, so the game can recolour the shirt to the player's current club at
runtime (src/render2d/faces/jerseyTint.ts) and a trade changes the jersey at once.

    python -I scripts/dev/faces/shirt-mask.py <in-dir> <out-dir> [--size 256] [--only p01_photo,p02_paint]

For each <name>.png in <in-dir> it writes, at --size px square:
    <name>.webp        the portrait (WebP, quality 88)
    <name>.mask.png    R = shirt (soft edge), G = collar band, B = shoulder band (where a yoke would sit)

Dev-time only: run with ComfyUI's embedded Python (PIL, numpy, scipy), nothing is installed. The classifier is tuned to
the base shirt prompt: navy reads as blue clearly above green (B - G), the backdrop is a neutral grey (B ~ G) and skin
and hair are warm or near-black. Keep the base shirt prompt unchanged, or re-tune these thresholds.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


def contour(rgb: np.ndarray) -> np.ndarray:
    """Per column, the first row of the shirt (h = no shirt in that column)."""
    a = rgb.astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    navy = (b - g > 7) & (b - r > 14) & (lum < 120)
    h, w = navy.shape
    # only the lower part of the frame holds the shirt; a blue cast in the hair or eyes is not it
    navy[: int(h * 0.45)] = False
    navy = ndimage.binary_opening(navy, iterations=2)
    # the shirt runs out of the frame: keep only the navy that reaches the bottom edge
    lab, _ = ndimage.label(np.vstack([navy, np.ones((1, w), bool)]))
    navy = (lab == lab[-1, 0])[:h]
    # first row where a column is solidly navy (a short run, so a stray blue pixel in a beard does not count)
    run = ndimage.uniform_filter1d(navy.astype(np.float32), size=max(3, h // 100), axis=0) > 0.9
    top = np.where(run.any(axis=0), np.argmax(run, axis=0), h)
    # smooth out spikes (an ear, a shadow fold) without rounding the neckline
    # in deep shadow the navy goes nearly black and fails the colour test; it still keeps green over red
    # (black hair and beards do not), so walk each column's edge up through it
    shade = (g - r >= 6) & (b - r >= 8) & (lum < 45)
    for x in range(w):
        y = int(top[x]) - 1
        while y > top[x] - h * 0.12 and y > h * 0.45 and shade[y, x]:
            y -= 1
        top[x] = min(top[x], y + 1)
    # at the frame's edges the sleeve can fall into full shadow and lose its colour altogether: carry the shoulder
    # line out from the last columns that still read
    good = np.nonzero(top < h)[0]
    if len(good):
        for edge, step in ((int(good[0]), -1), (int(good[-1]), 1)):
            inner = edge - step * max(8, w // 25)
            near = edge - step * max(2, w // 100)
            slope = (top[near] - top[inner]) / abs(near - inner)
            x = near + step
            while 0 <= x < w:
                top[x] = min(top[x], int(round(top[near] + max(0.0, slope) * abs(x - near))), h)
                x += step
    top = ndimage.median_filter(top, size=max(5, w // 60), mode='nearest')
    return np.rint(ndimage.uniform_filter1d(top.astype(np.float32), size=max(3, w // 90), mode='nearest')).astype(int)


def twin_shoulders(top: np.ndarray, h: int) -> np.ndarray:
    """One shoulder read wrong (a bluish wall taken for cloth, a sleeve in deep shadow missed): it is given the line of the other, from beside the neck outward."""
    w, half = len(top), len(top) // 2
    sides = [top[:half][::-1].astype(float), top[w - half:].astype(float)]  # from the middle out
    peak = [int(w * 0.1) + int(np.argmin(s[int(w * 0.1):int(w * 0.25)])) for s in sides]
    lines = [s[p:] for s, p in zip(sides, peak)]
    # a shoulder only falls, and never off a cliff
    wrong = [(np.maximum.accumulate(s) - s).max() + np.maximum(0, s[8:] - s[:-8] - h * 0.03).max() for s in lines]
    bad = int(wrong[1] > wrong[0])
    mine, other = lines[bad], lines[1 - bad]
    # (no model when it is ragged itself: then the wall reads as cloth on both sides)
    if np.abs(other - ndimage.uniform_filter1d(other, size=max(5, w // 12), mode='nearest'))[w // 24:-(w // 24)].max() > h * 0.008:
        return top
    n = min(len(mine), len(other))
    near = max(4, int(w * 0.04))
    line = other[:n] + np.clip(np.median(mine[:near] - other[:near]), -h * 0.03, h * 0.03)
    line = np.concatenate([line, line[-1] + np.arange(1, len(mine) - n + 1) * max(0.0, (line[-1] - line[-near]) / near)])
    side = sides[bad]
    side[peak[bad]:] = np.where(np.abs(mine - line) < h * 0.012, mine, line)
    out = top.copy()
    if bad:
        out[w - half:] = np.rint(side)
    else:
        out[:half] = np.rint(side)[::-1]
    return np.minimum(out, h)


def shirt_mask(rgb: np.ndarray, twin: bool = False) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Shirt, collar band and shoulder band (boolean H x W) for a uint8 portrait.

    Below the shirt's top edge everything is shirt (folds and deep shadows go nearly black and would fool a colour
    test). Where skin sits right above that edge it is the neckline: the collar band. Elsewhere it is the shoulder line.
    """
    h, w = rgb.shape[:2]
    top = twin_shoulders(contour(rgb), h) if twin else contour(rgb)
    rows = np.arange(h)[:, None]
    m = rows >= top[None, :]
    a = rgb.astype(np.int32)
    skinish = (a[..., 0] - a[..., 2] > 18) | (a.sum(axis=2) < 70)
    lum = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    backdrop = ~skinish & (np.abs(a[..., 2] - a[..., 1]) < 9) & (lum > 38)
    neck = np.zeros(w, bool)
    for x in range(w):
        y0 = int(top[x])
        if y0 < h:
            # skin within reach above the edge (through the dark collar lining), and not the grey backdrop
            above = slice(max(0, y0 - h // 14), y0)
            neck[x] = skinish[above, x].mean() > 0.25 and backdrop[above, x].mean() < 0.3
    # the neckline is one run of columns around the centre
    lab, _ = ndimage.label(neck)
    centre = lab[w // 2] or (np.bincount(lab[lab > 0]).argmax() if (lab > 0).any() else 0)
    neck = lab == centre if centre else np.zeros(w, bool)
    # Under a beard the collar goes nearly black, and the inside of its back shows dark beside the neck. Both are shirt:
    # cold dark cloth that hangs together with the shirt, a short way up, until skin (warm) or the backdrop (lighter).
    calm = ndimage.gaussian_filter(rgb.astype(np.float32), (h / 512, h / 512, 0))
    cr, cg, cb = calm[..., 0], calm[..., 1], calm[..., 2]
    calm_lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb
    cloth = (cb - cr >= 1) & ((calm_lum < 36) | ((cb - cg > 9) & (calm_lum < 70)))
    cols = np.nonzero(neck)[0]
    if len(cols):
        # he stands in the middle: a neckline read on one side only runs as far on the other
        lo, hi = min(cols[0], w - 1 - cols[-1]), max(cols[-1], w - 1 - cols[0])
        if hi - lo > 1.12 * (cols[-1] - cols[0]):
            neck[lo:hi + 1] = True
            cols = np.nonzero(neck)[0]
        # Long hair falls on the shoulders and can be as dark as the cloth: nothing above the line of the shoulder, carried
        # on to the neck, is shirt.
        x = np.arange(w)
        ceiling = np.zeros(w)
        lines = []
        for end, step in ((cols[0], -1), (cols[-1], 1)):
            out = step * (x - end)  # how far outside the neck
            on = (out > w * 0.05) & (out < w * 0.2) & (top < h)
            if on.sum() > w * 0.08:
                fall, start = np.polyfit(out[on], top[on], 1)
                lines.append((x <= w // 2 if step < 0 else x > w // 2, np.maximum(0, out), fall, start))
        for half, out, fall, start in lines:
            # a shoulder too dark to read is as high as the other one, give or take
            start = min(start, min(o[3] for o in lines) + h * 0.02)
            ceiling[half] = (start + fall * out - h * 0.035)[half]
        m &= rows >= ceiling[None, :]
        near = np.ones((h, w), bool)
        # (what is only dark, not plainly navy, has to be closer to that line)
        reach = (rows >= ceiling[None, :] + h * 0.022) & (ndimage.distance_transform_edt(~m) < h * 0.12)
        m = ndimage.binary_propagation(m, mask=m | (cloth & reach))
        # no specks left in the cloth, no teeth along its edge
        disc = np.hypot(*np.mgrid[-4:5, -4:5]) <= max(2, h / 200)
        small = np.hypot(*np.mgrid[-2:3, -2:3]) <= max(1, h / 512)
        clean = ndimage.binary_opening(ndimage.binary_closing(np.pad(m, 8, mode='edge'), disc), small)[8:-8, 8:-8]
        m = np.where(near, ndimage.binary_fill_holes(clean) | (m & (rows >= h - 8)), m)
    sw = max(6, int(h * 0.075))  # shoulder yoke depth
    # the rib is as wide all the way round: measured from the neck's own skin, not straight down
    collar = np.zeros((h, w), bool)
    if len(cols):
        bare = ~m & ~backdrop & (rows > h * 0.45)
        # (from where his skin begins to where it ends: hair on the shoulders is no neck)
        skin = (cr - cb > 6) & (calm_lum > 10) & (rows < top[None, :]) & (rows > top[None, :] - h * 0.12)
        warm = [c for c in cols if skin[:, c].sum() > h * 0.02] or cols
        inner = len(cols) // 8  # (never less than this much of the neckline, however dark it is there)
        bare[:, :min(warm[0], cols[inner])] = bare[:, max(warm[-1], cols[-1 - inner]) + 1:] = False
        if bare.any():
            collar = m & (ndimage.distance_transform_edt(~bare) < max(4, h * 0.032))
    shoulder = m & ~neck[None, :] & ~collar & (rows - np.argmax(m, axis=0)[None, :] < sw)
    return m, collar, shoulder


def soft(b: np.ndarray, radius: float) -> Image.Image:
    return Image.fromarray((b * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius))


def main() -> None:
    src, dst = sys.argv[1], sys.argv[2]
    size = int(sys.argv[sys.argv.index('--size') + 1]) if '--size' in sys.argv else 256
    only = sys.argv[sys.argv.index('--only') + 1].split(',') if '--only' in sys.argv else None
    os.makedirs(dst, exist_ok=True)
    for name in sorted(os.listdir(src)):
        if not name.lower().endswith('.png') or name.endswith('.mask.png') or (only and not any(name.startswith(o) for o in only)):
            continue
        im = Image.open(os.path.join(src, name)).convert('RGB')
        rgb = np.asarray(im)
        m, collar, shoulder = shirt_mask(rgb)
        k = rgb.shape[0] / 512
        layers = [soft(m, 1.2 * k), soft(collar, 1.0 * k), soft(shoulder, 2.0 * k)]
        mask = Image.merge('RGB', layers).resize((size, size), Image.LANCZOS)
        stem = os.path.splitext(name)[0]
        im.resize((size, size), Image.LANCZOS).save(os.path.join(dst, stem + '.webp'), 'WEBP', quality=88, method=6)
        mask.save(os.path.join(dst, stem + '.mask.png'), optimize=True)
        print(f'{stem}: shirt {m.mean():.1%}, collar {collar.sum()} px, shoulder {shoulder.sum()} px')


if __name__ == '__main__':
    main()
