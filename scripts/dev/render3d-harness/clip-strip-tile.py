"""Tile clip-strip.mjs frames into one sheet: a row per view, a column per clip frame
(system Python + Pillow).
   python scripts/dev/render3d-harness/clip-strip-tile.py <outDir> <clip> [crop=x0,y0,x1,y1] [scale=0.6] [out=<png>]"""
import glob, os, re, sys
from PIL import Image, ImageDraw

out_dir, clip = sys.argv[1], sys.argv[2]
opts = dict(a.split('=', 1) for a in sys.argv[3:])
crop = tuple(int(v) for v in opts['crop'].split(',')) if 'crop' in opts else (230, 150, 670, 640)
scale = float(opts.get('scale', 0.6))
files = {}
for p in glob.glob(os.path.join(out_dir, clip + '-az*-f*.png')):
    m = re.search(r'-az(-?\d+)-f(\d+)\.png$', p)
    if m and os.path.basename(p).startswith(clip + '-az'):
        files[(int(m.group(1)), int(m.group(2)))] = p
views = sorted({k[0] for k in files}, reverse=True)
frames = sorted({k[1] for k in files})
tw, th = int((crop[2] - crop[0]) * scale), int((crop[3] - crop[1]) * scale)
sheet = Image.new('RGB', (len(frames) * tw, len(views) * th), (20, 20, 20))
dr = ImageDraw.Draw(sheet)
for r, az in enumerate(views):
    for c, f in enumerate(frames):
        if (az, f) not in files:
            continue
        im = Image.open(files[(az, f)]).convert('RGB').crop(crop).resize((tw, th), Image.LANCZOS)
        sheet.paste(im, (c * tw, r * th))
        dr.rectangle((c * tw, r * th, c * tw + 78, r * th + 14), fill=(0, 0, 0))
        dr.text((c * tw + 3, r * th + 1), 'f%d az%d' % (f, az), fill=(255, 235, 60))
dst = opts.get('out', os.path.join(out_dir, clip + '-sheet.png'))
sheet.save(dst)
print(dst)
