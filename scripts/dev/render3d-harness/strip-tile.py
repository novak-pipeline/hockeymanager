"""Tile event-strips.mjs frames into one film strip per event (system Python + Pillow).
   python scripts/dev/render3d-harness/strip-tile.py <outDir> [ev=shot] [crop=x0,y0,x1,y1] [cols=8]
Each tile is labelled with its time from the event and the blade-to-puck gap."""
import json, os, sys
from PIL import Image, ImageDraw

out_dir = sys.argv[1]
opts = dict(a.split('=', 1) for a in sys.argv[2:])
ev = opts.get('ev', 'shot')
crop = tuple(int(v) for v in opts['crop'].split(',')) if 'crop' in opts else (200, 90, 700, 640)
cols = int(opts.get('cols', 8))
report = json.load(open(os.path.join(out_dir, ev + '.json')))
for e in report:
    d = os.path.join(out_dir, '%s-%02d' % (ev, e['k']))
    frames = e['frames']
    tw, th = crop[2] - crop[0], crop[3] - crop[1]
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * th), (20, 20, 20))
    dr = ImageDraw.Draw(sheet)
    for i, f in enumerate(frames):
        p = os.path.join(d, 'f-%02d.png' % i)
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGB').crop(crop)
        x, y = (i % cols) * tw, (i // cols) * th
        sheet.paste(im, (x, y))
        lab = '%+.2fs' % f['u']
        if f.get('gap') is not None:
            lab += '  gap %.1f ft  heel %+.1f  elbows %d/%d' % (f['gap'], f.get('heelY', 0), f['elbowL'], f['elbowR'])
        dr.rectangle((x, y, x + tw, y + 30), fill=(0, 0, 0))
        dr.text((x + 5, y + 3), lab, fill=(255, 235, 60))
        dr.text((x + 5, y + 16), ' '.join(f.get('clips', []))[:70], fill=(160, 220, 255))
    dst = os.path.join(out_dir, '%s-%02d-strip.png' % (ev, e['k']))
    sheet.save(dst)
    print(dst, e.get('shotType'))
