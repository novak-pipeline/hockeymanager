"""Tile action-lab.mjs frames, one sheet an event: python action-tile.py <outDir> <act> [cols=8] [crop=x0,y0,x1,y1] [w=300]"""
import json, os, sys
from PIL import Image, ImageDraw
out, act = sys.argv[1:3]
o = dict(a.split('=', 1) for a in sys.argv[3:])
cols, tw = int(o.get('cols', 8)), int(o.get('w', 300))
for e in json.load(open(os.path.join(out, act + '.json'))):
    d = os.path.join(out, '%s-%02d' % (act, e['k']))
    fr = [x for x in e['fr'] if 'img' in x]
    if not fr: continue
    im0 = Image.open(os.path.join(d, 'f-0000.jpg'))
    c = tuple(int(v) for v in o['crop'].split(',')) if 'crop' in o else (0, 0) + im0.size
    th = tw * (c[3] - c[1]) // (c[2] - c[0])
    sheet = Image.new('RGB', (cols * tw, ((len(fr) + cols - 1) // cols) * th))
    dr = ImageDraw.Draw(sheet)
    for i, x in enumerate(fr):
        im = Image.open(os.path.join(d, 'f-%04d.jpg' % x['img'])).crop(c).resize((tw, th))
        p = ((i % cols) * tw, (i // cols) * th)
        sheet.paste(im, p)
        dr.rectangle((*p, p[0] + tw, p[1] + 13), fill=(0, 0, 0))
        dr.text((p[0] + 3, p[1] + 1), '%+.2f %s' % (x['u'], ' '.join(x.get('clips', []))[:44]), fill=(255, 230, 60))
    dst = os.path.join(out, '%s-%02d.jpg' % (act, e['k']))
    sheet.save(dst, quality=88)
    print(dst)
