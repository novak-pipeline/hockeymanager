"""Draw an NHL-proportioned ice sheet (fictional club crest) -> K:/office-lab/gen/ice.png
Run with system python (PIL). 200x85 ft rink, 28 ft corners."""
from PIL import Image, ImageDraw, ImageFilter
import random, math, os

LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
os.makedirs(f'{LAB}/gen', exist_ok=True)
FT = 0.3048
L, W, R = 200 * FT, 85 * FT, 28 * FT
PX = 70  # px per metre
w, h = int(L * PX), int(W * PX)  # long axis along image x
img = Image.new('RGB', (w, h), (236, 241, 245))
d = ImageDraw.Draw(img)

def X(m): return w / 2 + m * PX
def Y(m): return h / 2 - m * PX

RED = (196, 30, 44)
BLUE = (22, 66, 160)
CREASE = (150, 196, 232)

# subtle skate-scuff noise
rnd = random.Random(7)
for _ in range(9000):
    x, y = rnd.uniform(0, w), rnd.uniform(0, h)
    a = rnd.uniform(0, math.pi); l = rnd.uniform(8, 60)
    c = rnd.randint(222, 236)
    d.line([(x, y), (x + math.cos(a) * l, y + math.sin(a) * l)], fill=(c, c + 4, c + 8), width=1)

def band(xm, width_m, col):
    d.rectangle([X(xm - width_m / 2), 0, X(xm + width_m / 2), h], fill=col)

band(0, 1 * FT, RED)
for s in (-1, 1):
    band(s * 25 * FT, 1 * FT, BLUE)
    band(s * (L / 2 - 11 * FT), 2 / 12 * FT, RED)
# centre circle and spot
cr = 15 * FT
d.ellipse([X(-cr), Y(cr), X(cr), Y(-cr)], outline=BLUE, width=int(2 / 12 * FT * PX) + 1)
# end-zone circles + spots + hash marks
for sx in (-1, 1):
    gx = sx * (L / 2 - 11 * FT)
    cx = gx - sx * 20 * FT
    for sy in (-1, 1):
        cy = sy * 22 * FT
        d.ellipse([X(cx - cr), Y(cy + cr), X(cx + cr), Y(cy - cr)], outline=RED, width=int(2 / 12 * FT * PX) + 1)
        sp = 1 * FT
        d.ellipse([X(cx - sp), Y(cy + sp), X(cx + sp), Y(cy - sp)], fill=RED)
        for hx in (-1, 1):
            for hy in (-1, 1):
                x0 = cx + hx * 3 * FT / 2 * 1.0
                y0 = cy + hy * cr
                d.line([(X(x0), Y(y0)), (X(x0), Y(y0 + hy * 2 * FT))], fill=RED, width=3)
        # neutral-zone spots
        nx = sx * (25 * FT - 5 * FT)
        d.ellipse([X(nx - sp), Y(cy + sp), X(nx + sp), Y(cy - sp)], fill=RED)
    # crease (semicircle 6 ft) + goal frame line
    cr2 = 6 * FT
    box = [X(gx - cr2), Y(cr2 * 0.67 + 0.0), X(gx + cr2), Y(-cr2 * 0.67)]
    if sx > 0:
        d.pieslice([X(gx - cr2), Y(4 * FT), X(gx + cr2), Y(-4 * FT)], 90, 270, fill=CREASE, outline=RED)
    else:
        d.pieslice([X(gx - cr2), Y(4 * FT), X(gx + cr2), Y(-4 * FT)], -90, 90, fill=CREASE, outline=RED)
    # trapezoid behind net
    d.line([(X(gx), Y(11 * FT)), (X(sx * L / 2), Y(14 * FT))], fill=RED, width=3)
    d.line([(X(gx), Y(-11 * FT)), (X(sx * L / 2), Y(-14 * FT))], fill=RED, width=3)
d.ellipse([X(-0.5 * FT), Y(0.5 * FT), X(0.5 * FT), Y(-0.5 * FT)], fill=BLUE)

# centre-ice crest (fictional): navy disc, gold ring, white chevron + star
NAVY, GOLD = (20, 33, 61), (224, 165, 38)
rr = 9 * FT
d.ellipse([X(-rr), Y(rr), X(rr), Y(-rr)], fill=GOLD)
r2 = rr * 0.86
d.ellipse([X(-r2), Y(r2), X(r2), Y(-r2)], fill=NAVY)
pts = [(-0.55, 0.15), (0, -0.45), (0.55, 0.15), (0.55, -0.12), (0, -0.72), (-0.55, -0.12)]
d.polygon([(X(px * rr), Y(py * rr * -1)) for px, py in pts], fill=(245, 245, 245))
star = []
for i in range(10):
    a = math.pi / 2 + i * math.pi / 5
    rad = (0.32 if i % 2 == 0 else 0.13) * rr
    star.append((X(math.cos(a) * rad), Y(math.sin(a) * rad + 0.28 * rr)))
d.polygon(star, fill=GOLD)

# rounded-corner alpha (outside the rink = boards colour)
mask = Image.new('L', (w, h), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], radius=int(R * PX), fill=255)
out = Image.new('RGB', (w, h), (250, 250, 250))
out.paste(img.filter(ImageFilter.GaussianBlur(0.6)), (0, 0), mask)
out.save(f'{LAB}/gen/ice.png')
print('ice', w, h)
