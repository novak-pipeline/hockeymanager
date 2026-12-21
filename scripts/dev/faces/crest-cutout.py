"""Cut a generated crest off its white background and write the shipped sizes (src/render2d/clubArt/crests/).

    python -I scripts/dev/faces/crest-cutout.py <candidate.png> <out-dir> <stem>
    python -I scripts/dev/faces/crest-cutout.py --sheet <candidates-dir> <sheet.png>     (contact sheet to pick from)

Writes <stem>-256.webp and <stem>-64.webp (transparent, square, the crest centred with a small margin). The background
is the white that touches the frame edge (flood fill), so white inside the crest (letters, a white field) stays.
Edge pixels get alpha from how far they are from white and their colour un-mixed from the white matte, so the cut edge
has no white fringe on a dark screen. Dev-time only; ComfyUI's embedded Python (PIL, numpy, scipy).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage


def cutout(path: str) -> Image.Image:
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = rgb.shape
    lo = rgb.min(axis=2)
    spread = rgb.max(axis=2) - lo
    whiteish = (lo > 214) & (spread < 30)
    lab, _ = ndimage.label(whiteish)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    # a soft rim: pixels next to the background blend from white
    near = ndimage.binary_dilation(bg, iterations=3) & ~bg
    alpha = np.where(bg, 0.0, 1.0)
    a_rim = np.clip((255.0 - lo) / 60.0, 0.0, 1.0)
    alpha = np.where(near, a_rim, alpha)
    # un-mix the white matte from the rim colour
    a3 = np.maximum(alpha, 1e-3)[..., None]
    col = np.where(near[..., None], np.clip((rgb - 255.0 * (1 - a3)) / a3, 0, 255), rgb)
    rgba = np.dstack([col, alpha * 255]).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    box = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    if box:
        im = im.crop(box)
    # square, with a 3% margin
    side = int(max(im.size) * 1.06)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.size[0]) // 2, (side - im.size[1]) // 2))
    return sq


def write(sq: Image.Image, out: str, stem: str) -> None:
    os.makedirs(out, exist_ok=True)
    big = sq.resize((256, 256), Image.LANCZOS)
    big.save(os.path.join(out, f'{stem}-256.webp'), 'WEBP', quality=90, method=6, exact=False)
    # small badges: a two-step downscale and a touch of sharpening keep the emblem's edges crisp at 24-64 px
    small = sq.resize((128, 128), Image.LANCZOS).resize((64, 64), Image.LANCZOS)
    rgb = small.convert('RGB').filter(ImageFilter.UnsharpMask(radius=0.8, percent=60, threshold=2))
    small = Image.merge('RGBA', (*rgb.split(), small.getchannel('A')))
    small.save(os.path.join(out, f'{stem}-64.webp'), 'WEBP', quality=92, method=6, exact=False)


def sheet(src: str, dst: str) -> None:
    names = sorted(n for n in os.listdir(src) if n.endswith('.png'))
    groups: dict[str, list[str]] = {}
    for n in names:
        groups.setdefault(n.rsplit('_', 1)[0], []).append(n)
    cell = 200
    cols = max(len(v) for v in groups.values())
    rows = list(groups.items())
    per = 2  # clubs side by side
    W = per * cols * cell + (per - 1) * 24
    H = ((len(rows) + per - 1) // per) * (cell + 22)
    out = Image.new('RGB', (W, H), (40, 42, 48))
    d = ImageDraw.Draw(out)
    for i, (club, files) in enumerate(rows):
        ox = (i % per) * (cols * cell + 24)
        oy = (i // per) * (cell + 22)
        d.text((ox + 4, oy + 2), club, fill=(230, 230, 230))
        for j, n in enumerate(files):
            im = Image.open(os.path.join(src, n)).convert('RGB').resize((cell - 6, cell - 6), Image.LANCZOS)
            out.paste(im, (ox + j * cell, oy + 18))
            d.text((ox + j * cell + 4, oy + cell - 2), n.rsplit('_', 1)[1][:-4], fill=(250, 200, 80))
    out.save(dst)


if __name__ == '__main__':
    if sys.argv[1] == '--sheet':
        sheet(sys.argv[2], sys.argv[3])
    else:
        write(cutout(sys.argv[1]), sys.argv[2], sys.argv[3])
