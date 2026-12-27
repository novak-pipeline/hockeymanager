"""Tile pictures named <row>-<col>.jpg into one labelled sheet.  python tile.py <dir> <out.jpg> [cell px]"""
import sys, glob, os
from PIL import Image, ImageDraw
d, out = sys.argv[1:3]; c = int(sys.argv[3]) if len(sys.argv) > 3 else 300
f = {tuple(os.path.basename(p)[:-4].split('-', 1)): p for p in glob.glob(os.path.join(d, '*-*.jpg'))}
R = sorted({a for a, _ in f}); C = sorted({b for _, b in f}); im = None
for (a, b), p in f.items():
    q = Image.open(p); h = c * q.height // q.width; q = q.resize((c, h))
    if im is None: im = Image.new('RGB', (c * len(C), h * len(R)))
    ImageDraw.Draw(q).text((5, 4), f'{a} {b}', fill=(200, 0, 80)); im.paste(q, (C.index(b) * c, R.index(a) * h))
im.save(out, quality=88)
