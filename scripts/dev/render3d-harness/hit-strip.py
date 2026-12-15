"""Tile hit-meter.mjs --strip folders: one row an event per run, cropped round the men at broadcast scale.
   python scripts/dev/render3d-harness/hit-strip.py <out.png> <dirA> [dirB ...] [half=130] [scale=1.6] [n=10]
Rows with the same event sit under each other (dirA = before, dirB = after)."""
import glob, json, os, sys
from PIL import Image, ImageDraw
out = sys.argv[1]
opts = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a)
dirs = [a for a in sys.argv[2:] if '=' not in a]
half, scale, n = int(opts.get('half', 130)), float(opts.get('scale', 1.6)), int(opts.get('n', 12))
rows = []
for ev in sorted({os.path.basename(d) for r in dirs for d in glob.glob(os.path.join(r, 's*-*'))}):
    for r in dirs:
        d = os.path.join(r, ev)
        if os.path.exists(os.path.join(d, 'info.json')):
            rows.append((os.path.basename(r), d, json.load(open(os.path.join(d, 'info.json')))))
t = int(half * 2 * scale)
sheet = Image.new('RGB', (n * t, len(rows) * t), (20, 20, 20))
dr = ImageDraw.Draw(sheet)
for y, (tag, d, info) in enumerate(rows):
    for i, f in enumerate(info['frames'][:n]):
        im = Image.open(os.path.join(d, 'f-%02d.png' % i)).convert('RGB')
        sheet.paste(im.crop((f['x'] - half, f['y'] - half, f['x'] + half, f['y'] + half)).resize((t, t), Image.LANCZOS), (i * t, y * t))
        dr.text((i * t + 6, y * t + 6), '%s %s %+.2f s' % (tag, (info['kind'] + ' f%.2f' % info['force']) if info.get('force') is not None else info['kind'], f['u']), fill=(10, 10, 10))
sheet.save(out)
print(out, sheet.size)
