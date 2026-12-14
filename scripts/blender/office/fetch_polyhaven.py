"""Fetch the office's CC0 Poly Haven assets (models as glTF, textures as jpg maps) into $OFFICE_LAB/assets
through Poly Haven's public API (no account, no key), and record every asset in $OFFICE_LAB/ASSETS.md.
  python -I fetch_polyhaven.py            (OFFICE_LAB defaults to K:/office-lab)
Files already on disk with a matching md5 are not downloaded again."""
import json, os, urllib.request, hashlib

LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace('\\', '/')
ROOT = f'{LAB}/assets'
# asset id -> (resolution, what it is used for in the office)
MODELS = {
    'mid_century_lounge_chair': ('2k', "GM's leather desk chair"),
    'modern_arm_chair_01': ('2k', 'guest chair by the trophy wall'),
    'modern_wooden_cabinet': ('2k', 'credenza on the door wall'),
    'standing_picture_frame_01': ('1k', 'desk photo frame'),
    'standing_picture_frame_02': ('1k', 'credenza photo frame'),
    'decorative_book_set_01': ('1k', 'downloaded, NOT used in the scene'),
    'book_encyclopedia_set_01': ('1k', 'books on the credenza'),
    'potted_plant_01': ('1k', 'plant, window corner'),
    'potted_plant_02': ('1k', 'plant, door corner'),
    # round 3 set dressing (docs/OFFICE-10X-PLAN.md §12)
    'desk_lamp_arm_01': ('1k', 'desk lamp (a warm practical)'),
    'binder_notebook': ('1k', 'the scouting binder on the desk'),
    'clipboard': ('1k', 'papers on the desk'),
    'wall_clock': ('1k', 'clock on the door wall'),
    'potted_plant_04': ('1k', 'succulent on the credenza'),
}
TEXTURES = {
    'herringbone_parquet': ('2k', 'floor (diffuse contrast eased in gen/parquet_clean.jpg)'),
    'plastered_wall_04': ('2k', 'walls (normal map; diffuse re-tinted to warm off-white in gen/wall_paint.jpg)'),
    'walnut_veneer': ('2k', 'desk, built-ins, door (diffuse darkened in gen/walnut_dark.jpg)'),
    'wool_boucle': ('1k', 'rug (diffuse re-tinted navy in gen/rug_navy.jpg)'),
    'brown_leather': ('1k', 'desk pad'),
}
MAPS = ['Diffuse', 'nor_gl', 'Rough', 'arm']
API = 'https://api.polyhaven.com'


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'the-show-office-build/1.0'})) as r:
        return r.read()


def md5_of(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def save(url, path, md5=None):
    if os.path.exists(path) and (md5 is None or md5_of(path) == md5):
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise RuntimeError('md5 mismatch ' + url)
    open(path, 'wb').write(data)
    return True


rows = []
fetched = 0
for aid, (res, use) in MODELS.items():
    info = json.loads(get(f'{API}/info/{aid}'))
    files = json.loads(get(f'{API}/files/{aid}'))
    kind = 'gltf' if 'gltf' in files else 'blend'
    g = files[kind][res][kind]
    d = f'{ROOT}/models/{aid}'
    fetched += save(g['url'], f'{d}/{aid}.{kind}', g.get('md5'))
    for rel, f in g.get('include', {}).items():
        fetched += save(f['url'], f'{d}/{rel}', f.get('md5'))
    rows.append((info.get('name', aid), 'model', aid, res, list(info.get('authors', {}).keys()), use))
    print('model', aid, flush=True)

for aid, (res, use) in TEXTURES.items():
    info = json.loads(get(f'{API}/info/{aid}'))
    files = json.loads(get(f'{API}/files/{aid}'))
    d = f'{ROOT}/textures/{aid}'
    for m in MAPS:
        if m in files and res in files[m]:
            f = files[m][res]['jpg']
            fetched += save(f['url'], f'{d}/{aid}_{m}_{res}.jpg', f.get('md5'))
    rows.append((info.get('name', aid), 'texture', aid, res, list(info.get('authors', {}).keys()), use))
    print('texture', aid, flush=True)

json.dump([list(r[:5]) for r in rows], open(f'{ROOT}/manifest.json', 'w'), indent=1)

lines = [
    '# Office lab — third-party assets',
    '',
    'Every third-party asset in The Office. All from **Poly Haven** (https://polyhaven.com), licence **CC0 1.0** '
    '(public domain, https://polyhaven.com/license). No account used; files fetched from the public API '
    '(api.polyhaven.com) by `scripts/blender/office/fetch_polyhaven.py` (run by `npm run build:office`) into `assets/`. '
    'No Sketchfab, Poly Pizza, generated (AI) or Fab assets are used. None of these files are committed to the game repo.',
    '',
    '| Asset | Type | Resolution | Poly Haven URL | Authors | Licence | Used for |',
    '|---|---|---|---|---|---|---|',
]
for name, typ, aid, res, authors, use in rows:
    lines.append(f'| {name} | {typ} | {res} | https://polyhaven.com/a/{aid} | {", ".join(authors)} | CC0 | {use} |')
lines += [
    '',
    'Everything else (room, desk, built-ins, door, monitor, phone, keyboard, the arena and its crowd, the ice markings, '
    'the fictional club crest, screen/phone UI art, photo prints, and every collectible on the wall) is procedural: made by '
    'the scripts in `scripts/blender/office/` or drawn at runtime by `src/render3d/office/` — no third-party content.',
    '',
    'Generated derivatives of the CC0 textures (tints, eased contrast) live in `gen/` and are equally CC0-derived.',
    '',
]
open(f'{LAB}/ASSETS.md', 'w', encoding='utf-8').write('\n'.join(lines))
print(f'fetch ok: {len(rows)} assets, {fetched} files downloaded', flush=True)
