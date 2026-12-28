"""One sheet with everything in the store folder: python scripts/release/store/overview.py <store dir>"""
import glob
import os
import sys

from PIL import Image, ImageDraw, ImageFont

D, W, M = sys.argv[1], 2400, 24
HERE = os.path.dirname(os.path.abspath(__file__))


def font(n):
    return ImageFont.truetype(os.path.join(HERE, "../../../src/renderer/assets/fonts/BarlowCondensed-ExtraBold.ttf"), n)


def name(p):
    return os.path.splitext(os.path.basename(p))[0].replace("-", " ").replace("_", " ")


# (title, pictures, how many side by side)
parts = [("SCREENSHOTS, IN ORDER", sorted(glob.glob(f"{D}/screenshots/*.png")), 3), ("RESERVE", sorted(glob.glob(f"{D}/screenshots/reserve/*.png")), 5),
         ("TRAILER, ONE PICTURE A SHOT", glob.glob(f"{D}/trailer/*-sheet.jpg"), 1), ("CAPSULES", sorted(glob.glob(f"{D}/capsules/*.*g")), 4), ("PICK ONE OF THESE FOR THE CAPSULES", glob.glob(f"{D}/hero-choices.jpg"), 1)]
S = Image.new("RGB", (W, 14000), (20, 22, 28))
d, y = ImageDraw.Draw(S), M
d.text((M, y), "DYNASTY HOCKEY MANAGER: STEAM STORE DRAFT", font=font(56), fill="white")
y += 90
for title, files, across in parts:
    if not files:
        continue
    d.text((M, y), title, font=font(38), fill=(246, 196, 84))
    y += 54
    cell = (W - M * (across + 1)) // across
    for i in range(0, len(files), across):
        low = 0
        for k, p in enumerate(files[i:i + across]):
            im = Image.open(p).convert("RGBA")
            im = im.resize((cell, round(im.height * cell / im.width)), Image.LANCZOS)
            S.paste(im, (M + k * (cell + M), y), im)
            if across > 1:
                d.text((M + k * (cell + M), y + im.height + 2), name(p), font=font(26), fill=(190, 195, 205))
            low = max(low, im.height)
        y += low + 44
S.crop((0, 0, W, y)).save(f"{D}/overview.jpg", quality=90)
print("overview", W, y)
