"""Tile skate-lab pictures: python skate-sheet.py out.jpg cols dir [dir2 ...]  (one block of rows per dir)"""
import sys, glob, os
from PIL import Image, ImageDraw
out, cols, dirs = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
rows = []
for d in dirs:
    fs = sorted(glob.glob(d + '/*.jpg'))
    for i in range(0, len(fs), cols):
        rows.append((os.path.basename(d.rstrip('/')), fs[i:i + cols]))
w, h = Image.open(rows[0][1][0]).size
im = Image.new('RGB', (w * cols, h * len(rows)), 'white')
g = ImageDraw.Draw(im)
for y, (n, fs) in enumerate(rows):
    for x, f in enumerate(fs):
        im.paste(Image.open(f), (x * w, y * h))
        g.text((x * w + 6, y * h + 4), f'{n} {int(os.path.basename(f)[:-4]) / 60:.2f}s', fill=(200, 0, 0))
im.save(out, quality=88)
