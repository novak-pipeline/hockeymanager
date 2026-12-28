"""The store's pre-made pictures (docs/STEAM-PAGE.md): made on this PC from text alone, lettered here with our own type.
  python scripts/release/store/hero.py <ideas.json> <pictures dir> <out.jpg>     one sheet to choose from: every idea as a header and as a small capsule, down to 120 px
ideas.json: [{"title", "file", "head": [cx, cy, zoom], "small": [cx, cy, zoom], "shade": [x0, x1], "wipe": [[x, y, w, h], ...]}]; cx, cy, zoom place the cut, shade is where the
title's dark side ends, wipe is made-up lettering to smudge out, in the picture's own pixels.
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from capsules import FONT, arr, cover, img, put

def clean(path, wipe):
    """The picture without the scribbles the model put where a maker's name would be."""
    im = Image.open(path).convert('RGB')
    for x, y, w, h in wipe:
        g = max(3, h // 2); box = (x - g, y - g, x + w + g, y + h + g); part = im.crop(box)
        m = Image.new('L', part.size); ImageDraw.Draw(m).rounded_rectangle((g, g, g + w, g + h), g, fill=255)
        flat = part.filter(ImageFilter.MedianFilter(2 * (h // 2) + 3)).filter(ImageFilter.GaussianBlur(h * .35)); im.paste(flat, box[:2], m.filter(ImageFilter.GaussianBlur(g * .4)))
    return im

def cut(im, w, h, cx, cy, zoom):
    k = max(w / im.width, h / im.height) * zoom; bw, bh = w / k, h / k; x, y = (im.width - bw) * cx, (im.height - bh) * cy
    return im.resize((w, h), Image.LANCZOS, (x, y, x + bw, y + bh))

def shaded(im, x0, x1, low=.2):
    a = arr(im); x = np.linspace(0, 1, a.shape[1], dtype=np.float32); f = np.clip((x - x0) / (x1 - x0), 0, 1); f = f * f * (3 - 2 * f)
    return img(a * (low + (1 - low) * f)[None, :, None])

def card(im, job, key, w, h, width):
    cx, cy, z = job[key]; x0, x1 = job.get('shade', [.2, .62])
    if key == 'small': x0, x1 = x0 + .12, x1 + .16
    return put(shaded(cut(im, w * 2, h * 2, cx, cy, z), x0, x1), width, .035, .5).resize((w, h), Image.LANCZOS)

if __name__ == '__main__':
    jobs = json.load(open(sys.argv[1], encoding='utf-8')); src, out = sys.argv[2:4]; F = lambda n: ImageFont.truetype(FONT, n)
    W, rowh = 2000, 560; S = Image.new('RGB', (W, 110 + rowh * len(jobs)), (20, 22, 28)); d = ImageDraw.Draw(S)
    d.text((40, 26), 'DYNASTY HOCKEY MANAGER: PICK ONE FOR THE STORE', font=F(56), fill='white')
    for i, j in enumerate(jobs):
        y = 110 + i * rowh; im = clean(f"{src}/{j['file']}", j.get('wipe', [])); d.text((40, y), f"{i + 1}  {j['title']}", font=F(40), fill=(246, 196, 84)); y += 56
        S.paste(card(im, j, 'head', 920, 430, .53), (40, y)); s = card(im, j, 'small', 462, 174, .66); S.paste(s, (990, y))
        S.paste(s.resize((184, 69), Image.LANCZOS), (990, y + 194)); S.paste(s.resize((120, 45), Image.LANCZOS), (1194, y + 194))
        S.paste(cut(im, 480, 268, .5, .5, 1), (1480, y)); d.text((1480, y + 274), 'the whole picture', font=F(24), fill=(190, 195, 205)); d.text((990, y + 274), 'small capsule, and as search results show it', font=F(24), fill=(190, 195, 205))
    S.save(out, quality=92); print(out, S.size)
