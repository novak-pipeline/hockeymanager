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
    'modern_arm_chair_01': ('2k', 'was the guest chair; removed in round 4 (it cut the trophy-wall shot)'),
    'modern_wooden_cabinet': ('2k', 'credenza on the door wall'),
    'standing_picture_frame_01': ('1k', 'desk photo frame'),
    'standing_picture_frame_02': ('1k', 'credenza photo frame'),
    'decorative_book_set_01': ('1k', 'downloaded, NOT used in the scene'),
    'book_encyclopedia_set_01': ('1k', 'books on the credenza and in the lounge book cabinet'),
    'potted_plant_01': ('1k', 'plant, window corner'),
    'potted_plant_02': ('1k', 'plant, door corner'),
    # round 3 set dressing (docs/OFFICE-10X-PLAN.md §12)
    'desk_lamp_arm_01': ('1k', 'desk lamp (a warm practical)'),
    'binder_notebook': ('1k', 'the scouting binder on the desk'),
    'clipboard': ('1k', 'papers on the desk'),
    'wall_clock': ('1k', 'clock on the door wall'),
    'potted_plant_04': ('1k', 'succulent on the credenza'),
    # round 4 (docs/OFFICE-10X-PLAN.md §13): the lounge, the mini bar, the wall dressing
    'sofa_02': ('1k', 'sofa in the lounge corner'),
    'Ottoman_01': ('1k', 'ottoman in the lounge'),
    'modern_coffee_table_01': ('1k', 'coffee table in the lounge'),
    'vintage_cabinet_01': ('1k', 'book cabinet on the south wall'),
    'industrial_wall_sconce': ('1k', 'wall sconces on the door wall'),
    'modern_ceiling_lamp_01': ('1k', 'pendant over the lounge'),
    'brass_candleholders': ('1k', 'on the coffee table'),
    'hanging_picture_frame_01': ('1k', 'club photo over the sofa'),
    'hanging_picture_frame_02': ('1k', 'club photo over the sofa'),
    'hanging_picture_frame_03': ('1k', 'club photo over the sofa'),
    'fancy_picture_frame_01': ('1k', 'framed print over the mini bar'),
    'mantel_clock_01': ('1k', 'on the book cabinet'),
    'marble_bust_01': ('1k', 'downloaded, tried on the book cabinet, cut (wrong note for the room)'),
    'ClassicConsole_01': ('1k', 'the mini bar'),
    'wine_bottles_01': ('1k', 'on the mini bar'),
    'brass_goblets': ('1k', 'on the mini bar'),
    'stationery_supplies': ('1k', 'downloaded, tried on the desk, cut (read as clutter)'),
    'office_notepads': ('1k', 'on the desk'),
}
TEXTURES = {
    'herringbone_parquet': ('2k', 'floor (diffuse contrast eased in gen/parquet_clean.jpg)'),
    'plastered_wall_04': ('2k', 'walls (normal map; diffuse re-tinted to warm off-white in gen/wall_paint.jpg)'),
    'walnut_veneer': ('2k', 'desk, built-ins, door (diffuse darkened in gen/walnut_dark.jpg)'),
    'wool_boucle': ('1k', 'rug (diffuse re-tinted navy in gen/rug_navy.jpg)'),
    'brown_leather': ('1k', 'was the desk pad; replaced by fabric_leather_02 in round 4'),
    'fabric_leather_01': ('2k', 'downloaded, NOT used (the GM chair keeps its own atlas; the guest chair is gone)'),
    'fabric_leather_02': ('1k', 'the desk pad'),
    'velour_velvet': ('1k', 'drapes at the window ends'),
    'poly_wool_herringbone': ('1k', 'downloaded, tried as a throw on the sofa, cut (read as a slab)'),
    'dark_wood': ('2k', 'the lounge coffee table'),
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
# keep the sections other fetchers own (fetch_ambientcg.py, the Sketchfab credits) below this table
_old = open(f'{LAB}/ASSETS.md', encoding='utf-8').read() if os.path.exists(f'{LAB}/ASSETS.md') else ''
_cut = min([i for i in (_old.find('\n## ambientCG'), _old.find('\n## Sketchfab')) if i >= 0], default=-1)
open(f'{LAB}/ASSETS.md', 'w', encoding='utf-8').write('\n'.join(lines) + (_old[_cut:] if _cut >= 0 else ''))
print(f'fetch ok: {len(rows)} assets, {fetched} files downloaded', flush=True)
