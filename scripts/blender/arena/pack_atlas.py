"""Pack the arena export: the crowd atlas pair + the bowl textures + manifest.json.
  python -I pack_atlas.py            (ARENA_LAB defaults to K:/arena-lab)

crowd_mask.png  RGBA: shirt, skin, hair/headwear weights (trousers = the rest), coverage
crowd_shade.png RGBA: R = clay shading, G = jersey-trim weight, B = 0, A = coverage
Colours are bled out past each figure's edge so mipmaps never pull in the black background.
"""
import json, os, shutil, sys
import numpy as np
from PIL import Image

LAB = os.environ.get('ARENA_LAB', 'K:/arena-lab').replace('\\', '/')
GEN, OUT = f'{LAB}/gen', f'{LAB}/export'


def bleed(rgb, alpha, steps=6):
    """Spread edge colours into transparent texels (8-neighbour average, a few rings)."""
    rgb = rgb.astype(np.float32)
    known = alpha > 8
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(alpha.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                k = np.roll(np.roll(known, dy, 0), dx, 1)
                c = np.roll(np.roll(rgb, dy, 0), dx, 1)
                acc += c * k[..., None]
                cnt += k
        grow = (~known) & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        known = known | grow
    return np.clip(rgb, 0, 255).astype(np.uint8)


def main():
    os.makedirs(OUT, exist_ok=True)
    mask = np.array(Image.open(f'{GEN}/crowd_mask.png').convert('RGBA'))
    shade = np.array(Image.open(f'{GEN}/crowd_shade_raw.png').convert('RGBA'))
    trim = np.array(Image.open(f'{GEN}/crowd_trim.png').convert('RGBA'))
    a = mask[..., 3]
    m_rgb = bleed(mask[..., :3], a)
    s = np.zeros_like(shade)
    s[..., 0] = shade[..., 0]
    s[..., 1] = trim[..., 0]
    s[..., 3] = a
    s_rgb = bleed(s[..., :3], a)
    Image.fromarray(np.dstack([m_rgb, a])).save(f'{OUT}/crowd_mask.png', optimize=True)
    Image.fromarray(np.dstack([s_rgb, a])).save(f'{OUT}/crowd_shade.png', optimize=True)
    layout = json.load(open(f'{GEN}/crowd_layout.json'))
    tex = {}
    for name in ('concrete', 'metal'):
        src = f'{GEN}/{name}.jpg'
        if os.path.exists(src):
            shutil.copyfile(src, f'{OUT}/{name}.jpg')
            tex[name] = f'{name}.jpg'
    manifest = {
        'version': 1,
        'crowd': {**layout, 'mask': 'crowd_mask.png', 'shade': 'crowd_shade.png'},
        'textures': tex,
        'licence': 'Crowd figures: modelled by scripts/blender/arena/build_crowd.py (original). Textures: ambientCG CC0 1.0 (see ASSETS.md).',
    }
    open(f'{OUT}/manifest.json', 'w').write(json.dumps(manifest, indent=1))
    total = sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT))
    print(f'ok packed export ({total / 1e6:.2f} MB): ' + ', '.join(sorted(os.listdir(OUT))), flush=True)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # noqa: BLE001
        print(f'Error: {e}', file=sys.stderr)
        sys.exit(1)
