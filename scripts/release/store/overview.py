"""One sheet with everything in the store folder: python scripts/release/store/overview.py <store dir>"""
import glob, os, sys
from PIL import Image, ImageDraw, ImageFont
D = sys.argv[1]; W, M = 2400, 24; F = lambda n: ImageFont.truetype(os.path.join(os.path.dirname(__file__), '../../../src/renderer/assets/fonts/BarlowCondensed-ExtraBold.ttf'), n)
rows = []  # (title, height, [(file, caption)])
sh = sorted(glob.glob(f'{D}/screenshots/*.png')); cap = lambda p: os.path.splitext(os.path.basename(p))[0]
for t, g in (('SCREENSHOTS, THE SIX IN ORDER', sh[:6]), ('SPARE SCREENSHOTS', sh[6:])):
    for i in range(0, len(g), 3): rows.append((t if i == 0 else '', 428, [(p, cap(p)) for p in g[i:i + 3]]))
c = lambda n: glob.glob(f'{D}/capsules/{n}*')[0]
rows += [('CAPSULES', 430, [(c(n), n.replace('_', ' ')) for n in ('main_capsule', 'header_capsule', 'small_capsule')]), ('', 520, [(c(n), n.replace('_', ' ')) for n in ('vertical_capsule', 'library_capsule', 'library_hero')]),
         ('', 200, [(c(n), n.replace('_', ' ')) for n in ('library_logo', 'page_background', 'shortcut_icon_256', 'app_icon')])]
if os.path.exists(f'{D}/trailer-sheet.jpg'): rows.append(('TRAILER, ONE PICTURE EVERY FEW SECONDS', 0, [(f'{D}/trailer-sheet.jpg', '')]))
if os.path.exists(f'{D}/capsule-directions.jpg'): rows.append(('THE THREE DIRECTIONS THE CAPSULE CAME FROM', 1200, [(f'{D}/capsule-directions.jpg', '')]))
S = Image.new('RGB', (W, 9000), (20, 22, 28)); d = ImageDraw.Draw(S); y = M; d.text((M, y), 'DYNASTY HOCKEY MANAGER: STEAM STORE, FIRST FULL DRAFT', font=F(56), fill='white'); y += 80
for t, h, items in rows:
    if t: d.text((M, y), t, font=F(38), fill=(246, 196, 84)); y += 50
    x = M; ims = [(Image.open(p).convert('RGBA'), k) for p, k in items]; h = h or round(ims[0][0].height * (W - 2 * M) / ims[0][0].width)
    k = min(1, (W - 2 * M - M * (len(ims) - 1)) / sum(i.width * h / i.height for i, _ in ims)); low = 0
    for im, name in ims:
        im = im.resize((round(im.width * h / im.height * k), round(h * k)), Image.LANCZOS); S.paste(im, (x, y), im); d.text((x, y + im.height + 2), name, font=F(24), fill=(190, 195, 205)); x += im.width + M; low = max(low, im.height)
    y += low + 44
S.crop((0, 0, W, y)).save(f'{D}/overview.jpg', quality=90); print('overview', W, y)
