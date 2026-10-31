"""Compose contact-sheet stills (frames.json from contact-sheet.mjs) into labelled grid PNGs.

    python -I scripts/dev/contact-sheet-compose.py <frames.json> <out dir>
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

frames = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
out = Path(sys.argv[2])
COLS, TW, TH, LAB = 4, 480, 270, 22
PER = 24
try:
    font = ImageFont.truetype("arial.ttf", 15)
except OSError:
    font = ImageFont.load_default()
for page in range(0, len(frames), PER):
    chunk = frames[page:page + PER]
    rows = (len(chunk) + COLS - 1) // COLS
    sheet = Image.new("RGB", (COLS * TW, rows * (TH + LAB)), (20, 20, 24))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(chunk):
        x, y = (i % COLS) * TW, (i // COLS) * (TH + LAB)
        try:
            im = Image.open(f["file"]).convert("RGB")
            im.thumbnail((TW, TH))
            sheet.paste(im, (x, y + LAB))
        except OSError:
            pass
        d.text((x + 4, y + 3), f"#{page + i} {f['label']}", fill=(255, 230, 120), font=font)
    p = out / f"sheet-{page // PER + 1}.png"
    sheet.save(p)
    print(f"sheet: {p}")
