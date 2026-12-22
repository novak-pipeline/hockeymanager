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


def shirt_mask(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Shirt, collar band and shoulder band (boolean H x W) for a uint8 portrait.

    Below the shirt's top edge everything is shirt (folds and deep shadows go nearly black and would fool a colour
    test). Where skin sits right above that edge it is the neckline: the collar band. Elsewhere it is the shoulder line.
    """
    h, w = rgb.shape[:2]
    top = contour(rgb)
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
    # the inside of the back of the collar shows above the neckline: dark, not skin; it is shirt too
    lining = ~skinish & (a[..., 2] >= a[..., 0]) & (lum < 70)
    for x in np.nonzero(neck)[0]:
        y = int(top[x]) - 1
        while y > top[x] - h * 0.07 and lining[y, x]:
            m[y, x] = True
            y -= 1
    cw = max(4, int(h * 0.026))  # collar rib depth
    sw = max(6, int(h * 0.075))  # shoulder yoke depth
    depth = rows - top[None, :]
    collar = m & neck[None, :] & (depth < cw)
    shoulder = m & ~neck[None, :] & (depth < sw)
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
