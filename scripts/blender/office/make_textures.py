"""2D art for the office props -> K:/office-lab/gen/*.png (system python + PIL)."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import random, math

import os as _os; LAB = _os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
G = f'{LAB}/gen'
F = lambda n, s: ImageFont.truetype(f'C:/Windows/Fonts/{n}', s)
BG0, BG1, BG2, BG3 = '#0b0d11', '#14171e', '#1d212b', '#262c38'
TEXT, MUTED, LINE, VIOLET, AMBER = '#e8eaf0', '#828c9e', '#2c3340', '#8b5cf6', '#f59e0b'
NAVY, GOLD = (20, 33, 61), (224, 165, 38)
rnd = random.Random(3)

# ---- monitor: the FM-style shell (in-game dashboard mock) ----
W, H = 1600, 900
im = Image.new('RGB', (W, H), BG0); d = ImageDraw.Draw(im)
d.rectangle([0, 0, 220, H], fill=BG1)
d.rounded_rectangle([20, 24, 200, 84], 10, fill=NAVY)
d.text((40, 38), 'THE SHOW', font=F('bahnschrift.ttf', 30), fill=GOLD)
for i, s in enumerate(['Home', 'Inbox', 'Roster', 'Tactics', 'Schedule', 'Scouting', 'Transfers', 'Finances', 'Data Hub']):
    y = 120 + i * 52
    if i == 0: d.rounded_rectangle([12, y - 8, 208, y + 34], 8, fill=BG3)
    d.ellipse([30, y + 4, 46, y + 20], fill=VIOLET if i == 0 else LINE)
    d.text((62, y), s, font=F('segoeui.ttf', 24), fill=TEXT if i == 0 else MUTED)
d.rectangle([220, 0, W, 64], fill=BG1)
d.text((248, 16), 'Tue Nov 12  ·  vs Harbour City  ·  7:00 PM', font=F('segoeui.ttf', 24), fill=TEXT)
d.rounded_rectangle([W - 260, 12, W - 20, 52], 10, fill=VIOLET)
d.text((W - 228, 18), 'Continue  ▸', font=F('segoeuib.ttf', 24), fill='white')
def card(x, y, w, h, title):
    d.rounded_rectangle([x, y, x + w, y + h], 14, fill=BG2)
    d.text((x + 20, y + 14), title, font=F('segoeuib.ttf', 22), fill=MUTED)
card(244, 88, 640, 360, 'STANDINGS · CENTRAL')
for i in range(8):
    y = 136 + i * 38
    d.rectangle([260, y, 868, y + 34], fill=BG3 if i == 2 else BG2)
    d.text((272, y + 4), f'{i+1}', font=F('segoeui.ttf', 22), fill=MUTED)
    d.rectangle([306, y + 8, 326, y + 26], fill=[NAVY, (120, 30, 30), GOLD, (40, 90, 60), (80, 80, 90), (30, 60, 120), (110, 60, 20), (60, 40, 90)][i])
    d.text((340, y + 4), ['Granite Falls', 'Port Ellery', 'Your Club', 'North Shore', 'Kessington', 'Lakehead', 'Redcliff', 'St. Aubin'][i], font=F('segoeui.ttf', 22), fill=TEXT)
    pts = 34 - i * 3 + (2 if i == 2 else 0)
    d.text((780, y + 4), f'{pts}', font=F('segoeuib.ttf', 22), fill=TEXT)
card(904, 88, 672, 360, 'FORM · LAST 10')
xs = [940 + i * 62 for i in range(10)]
vals = [rnd.uniform(0.3, 0.9) for _ in xs]
for i, (x, v) in enumerate(zip(xs, vals)):
    hh = int(v * 220)
    d.rounded_rectangle([x, 410 - hh, x + 40, 410], 6, fill=VIOLET if v > 0.55 else '#3a4255')
card(244, 468, 820, 410, 'INBOX')
msgs = [('Assistant GM', 'Waiver claim on Lindqvist cleared.'), ('Head Scout', 'Report: two forwards worth a second look.'),
        ('Owner', 'Good start. Keep it going through December.'), ('Agent — R. Malloy', 'My client would like to talk extension.'),
        ('Medical', 'Okafor cleared for contact on Thursday.'), ('Media', 'Pregame availability moved to 5:15.')]
for i, (a, b) in enumerate(msgs):
    y = 516 + i * 58
    d.ellipse([264, y + 6, 300, y + 42], fill=[VIOLET, AMBER, GOLD, '#4a8f6a', '#5a6a8a', '#8a5a5a'][i])
    d.text((316, y), a, font=F('segoeuib.ttf', 22), fill=TEXT)
    d.text((316, y + 26), b, font=F('segoeui.ttf', 20), fill=MUTED)
card(1084, 468, 492, 410, 'NEXT GAME')
d.text((1110, 530), 'vs Harbour City', font=F('segoeuib.ttf', 36), fill=TEXT)
d.text((1110, 580), 'Tuesday · Home · 7:00 PM', font=F('segoeui.ttf', 24), fill=MUTED)
d.rounded_rectangle([1110, 640, 1550, 700], 12, fill=AMBER)
d.text((1250, 652), 'Game Plan', font=F('segoeuib.ttf', 28), fill='#1a1206')
im.save(f'{G}/screen_ui.png')

# ---- phone display ----
im = Image.new('RGB', (480, 240), (8, 12, 18)); d = ImageDraw.Draw(im)
d.text((24, 20), '10:42 PM', font=F('segoeuib.ttf', 44), fill=(235, 240, 250))
d.text((24, 84), '1 missed call', font=F('segoeui.ttf', 30), fill=(245, 170, 60))
d.text((24, 128), 'Agent · R. Malloy', font=F('segoeui.ttf', 30), fill=(170, 180, 200))
d.rectangle([0, 200, 480, 240], fill=(22, 30, 44))
for i, s in enumerate(['Calls', 'VM 2', 'Dir']):
    d.text((30 + i * 160, 204), s, font=F('segoeui.ttf', 26), fill=(170, 180, 200))
im.save(f'{G}/phone_ui.png')

# ---- photos: crops of the arena matte, graded like prints ----
ar = Image.open(f'{G}/arena_matte.png').convert('RGB')
def photo(box, name, warm=1.0, bw=False):
    p = ar.crop(box).resize((900, 600), Image.LANCZOS)
    if bw:
        p = p.convert('L').convert('RGB')
    else:
        r, g, b = p.split()
        p = Image.merge('RGB', (r.point(lambda v: min(255, int(v * warm))), g, b.point(lambda v: int(v / warm))))
    p.save(f'{G}/{name}.png')
photo((1450, 900, 2650, 1700), 'photo_centre_ice', 1.05)
photo((1100, 700, 3000, 1967), 'photo_bowl', 1.08)
photo((1650, 1050, 2450, 1583), 'photo_faceoff_bw', bw=True)

# ---- pennant: text kept inside the left half so the triangle never clips it ----
PW, PH = 2048, 640
im = Image.new('RGB', (PW, PH), NAVY); d = ImageDraw.Draw(im)
d.rectangle([0, 0, 150, PH], fill=GOLD)
d.text((215, 215), 'GRANITE CITY', font=F('bahnschrift.ttf', 140), fill=(250, 248, 240))
d.text((222, 375), 'CHAMPIONS', font=F('bahnschrift.ttf', 64), fill=GOLD)
im.save(f'{G}/pennant.png')

# ---- signature scrawl on a stick-blade strip (transparent bg baked onto stick colour) ----
im = Image.new('RGB', (2048, 128), (22, 22, 24)); d = ImageDraw.Draw(im)
pts = []
x = 700
for i in range(160):
    x += rnd.uniform(3, 6)
    y = 64 + math.sin(i * 0.45) * 26 + rnd.uniform(-6, 6)
    pts.append((x, y))
d.line(pts, fill=(245, 245, 240), width=6, joint='curve')
d.line([(820, 96), (1350, 88)], fill=(245, 245, 240), width=5)
d.text((120, 30), 'GAME 7', font=F('bahnschrift.ttf', 64), fill=(224, 165, 38))
im.save(f'{G}/stick_sig.png')

# ---- plaques ----
def plaque(text, name, size=(1024, 256), fs=120):
    im = Image.new('RGB', size, (150, 112, 52)); d = ImageDraw.Draw(im)
    f = F('bahnschrift.ttf', fs)
    tw = d.textlength(text, font=f)
    d.text(((size[0] - tw) / 2, (size[1] - fs) / 2 - 12), text, font=f, fill=(40, 28, 12))
    im.save(f'{G}/{name}.png')
plaque('MEETING ROOM', 'plaque_meeting')
plaque('FIRST NHL GOAL', 'plaque_goal', fs=110)
print('ok')

# ---- tinted tiling maps ----
from PIL import ImageOps, ImageEnhance
A = f'{LAB}/assets/textures'
def tint(src, dst, col, sat=0.15, lift=0.0, contrast=1.0):
    im = Image.open(src).convert('RGB')
    g = ImageOps.grayscale(im)
    g = ImageEnhance.Contrast(g).enhance(contrast)
    base = Image.new('RGB', im.size, col)
    out = Image.composite(base, base, g)  # placeholder
    px_g = g.point(lambda v: int(min(255, v * (1 - lift) + 255 * lift)))
    col_img = Image.merge('RGB', [px_g.point(lambda v, c=c: int(v * c / 255)) for c in col])
    out = Image.blend(col_img, im, sat)
    out.save(dst, quality=93)
# Material pass (2026-10-29, owner call): the office stays warm walnut but sits beside the Clean
# Broadcast rink, so the busiest maps are calmed — grain and weave kept, high-contrast detail eased.
tint(f'{A}/plastered_wall_04/plastered_wall_04_Diffuse_2k.jpg', f'{G}/wall_paint.jpg', (236, 228, 214), sat=0.0, lift=0.58, contrast=0.48)
tint(f'{A}/wool_boucle/wool_boucle_Diffuse_1k.jpg', f'{G}/rug_navy.jpg', (70, 84, 118), sat=0.06, lift=0.12, contrast=0.9)
# round 4: the velvet drapes in the club's navy (glTF carries one colour map, so the tint is baked in)
if _os.path.exists(f'{A}/velour_velvet/velour_velvet_Diffuse_1k.jpg'):
    tint(f'{A}/velour_velvet/velour_velvet_Diffuse_1k.jpg', f'{G}/velvet_navy.jpg', (58, 74, 122), sat=0.0, lift=0.18, contrast=1.15)
print('tints ok')


def ease(src, dst, contrast, scale=1.0, sat=1.0):
    im = Image.open(src).convert('RGB')
    im = ImageEnhance.Contrast(im).enhance(contrast)
    im = ImageEnhance.Color(im).enhance(sat)
    if scale != 1.0:
        im = im.point(lambda v: int(min(255, v * scale)))
    im.save(dst, quality=93)


ease(f'{A}/walnut_veneer/walnut_veneer_Diffuse_2k.jpg', f'{G}/walnut_dark.jpg', contrast=0.82, scale=0.62, sat=0.92)
ease(f'{A}/herringbone_parquet/herringbone_parquet_Diffuse_2k.jpg', f'{G}/parquet_clean.jpg', contrast=0.72, sat=0.9)
print('material pass ok')

# ---- round 5: neutral maps the game tints in the club's colours, and a warmer oak floor ----
tint(f'{A}/plastered_wall_04/plastered_wall_04_Diffuse_2k.jpg', f'{G}/accent_paint.jpg', (118, 120, 124), sat=0.0, lift=0.55, contrast=0.5)
if _os.path.exists(f'{A}/velour_velvet/velour_velvet_Diffuse_1k.jpg'):
    tint(f'{A}/velour_velvet/velour_velvet_Diffuse_1k.jpg', f'{G}/velvet_neutral.jpg', (150, 150, 152), sat=0.0, lift=0.18, contrast=1.15)
_c12 = f'{LAB}/assets/ambientcg/Carpet012/Carpet012_2K-JPG_Color.jpg'
if _os.path.exists(_c12):
    im = ImageOps.autocontrast(ImageOps.grayscale(Image.open(_c12)), cutoff=1).point(lambda v: int(70 + v * 0.36))
    Image.merge('RGB', [im] * 3).resize((1024, 1024), Image.LANCZOS).save(f'{G}/rug_neutral.jpg', quality=93)
ease(f'{A}/herringbone_parquet/herringbone_parquet_Diffuse_2k.jpg', f'{G}/parquet_oak.jpg', contrast=0.8, scale=0.74, sat=1.12)
Image.new('RGB', (64, 64), (96, 98, 104)).save(f'{G}/crest_rug.png')
print('round 5 maps ok')
