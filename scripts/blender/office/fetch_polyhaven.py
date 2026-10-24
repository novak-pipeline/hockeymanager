"""Fetch CC0 Poly Haven assets (models as glTF, textures as jpg maps) into K:/office-lab/assets.
Run: python -I K:/office-lab/scripts/fetch_polyhaven.py
Records every asset in K:/office-lab/ASSETS.md."""
import json, os, urllib.request, hashlib

ROOT = 'K:/office-lab/assets'
MODELS = {
    'mid_century_lounge_chair': '2k',   # GM's leather chair
    'modern_arm_chair_01': '2k',        # guest chair by the trophy wall
    'modern_wooden_cabinet': '2k',      # credenza under the door-side wall
    'standing_picture_frame_01': '1k',  # desk photo
    'standing_picture_frame_02': '1k',  # credenza photo
    'decorative_book_set_01': '1k',     # shelf books
    'book_encyclopedia_set_01': '1k',   # shelf books
    'potted_plant_01': '1k',            # corner plant
    'potted_plant_02': '1k',
}
TEXTURES = {
    'herringbone_parquet': '2k',        # floor
    'plastered_wall_04': '2k',          # walls
    'walnut_veneer': '2k',              # desk, built-ins, door
    'wool_boucle': '1k',                # rug
    'brown_leather': '1k',              # desk pad
}
MAPS = ['Diffuse', 'nor_gl', 'Rough', 'arm']

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'office-lab/1.0'})) as r:
        return r.read()

def save(url, path, md5=None):
    if os.path.exists(path) and (md5 is None or hashlib.md5(open(path, 'rb').read()).hexdigest() == md5):
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise RuntimeError('md5 mismatch ' + url)
    open(path, 'wb').write(data)

rows = []
for aid, res in MODELS.items():
    info = json.loads(get(f'https://api.polyhaven.com/info/{aid}'))
    files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
    kind = 'gltf' if 'gltf' in files else 'blend'
    g = files[kind][res][kind]
    d = f'{ROOT}/models/{aid}'
    save(g['url'], f'{d}/{aid}.{kind}', g.get('md5'))
    for rel, f in g.get('include', {}).items():
        save(f['url'], f'{d}/{rel}', f.get('md5'))
    rows.append((info.get('name', aid), 'model', aid, res, info.get('authors', {})))
    print('model', aid)

for aid, res in TEXTURES.items():
    info = json.loads(get(f'https://api.polyhaven.com/info/{aid}'))
    files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
    d = f'{ROOT}/textures/{aid}'
    for m in MAPS:
        if m in files and res in files[m]:
            f = files[m][res]['jpg']
            save(f['url'], f'{d}/{aid}_{m}_{res}.jpg', f.get('md5'))
    rows.append((info.get('name', aid), 'texture', aid, res, info.get('authors', {})))
    print('texture', aid)

json.dump([list(r[:4]) + [list(r[4].keys())] for r in rows], open(f'{ROOT}/manifest.json', 'w'), indent=1)
