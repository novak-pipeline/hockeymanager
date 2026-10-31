"""Fetch the arena's CC0 ambientCG textures into $ARENA_LAB and reduce them to the maps the game uses.
  python -I fetch_assets.py            (ARENA_LAB defaults to K:/arena-lab)

Every download is untrusted: each zip is extracted into its own new, empty folder
($ARENA_LAB/src/<id>/), only plain image members with safe relative names are written, and
nothing inside an archive is ever executed. Zips already on disk are not downloaded again.
Network: ambientcg.com only (public API, no account). Every ambientCG asset is CC0 1.0.
"""
import json, os, re, shutil, sys, urllib.request, zipfile

LAB = os.environ.get('ARENA_LAB', 'K:/arena-lab').replace('\\', '/')
UA = {'User-Agent': 'the-show-arena-build/1.0'}
# asset id -> (download attribute, output basename, what it is for)
TEXTURES = {
    'Concrete034': ('1K-JPG', 'concrete', 'seating-bowl risers and aisles'),
    'MetalPlates006': ('1K-JPG', 'metal', 'video-board shell, truss, fascia panels'),
}
SAFE = re.compile(r'^[A-Za-z0-9_.-]+\.(jpg|jpeg|png)$')


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def safe_extract(zpath, dest):
    """Extract image members only, flat, into an EMPTY folder made for this archive."""
    if os.path.isdir(dest):
        shutil.rmtree(dest)
    os.makedirs(dest)
    out = []
    with zipfile.ZipFile(zpath) as z:
        for info in z.infolist():
            name = info.filename.replace('\\', '/')
            base = name.rsplit('/', 1)[-1]
            if info.is_dir() or '..' in name or name.startswith('/') or ':' in name or not SAFE.match(base):
                continue
            if info.file_size > 64 * 1024 * 1024:
                raise RuntimeError(f'{zpath}: member {base} too large')
            with z.open(info) as src, open(os.path.join(dest, base), 'wb') as dst:
                shutil.copyfileobj(src, dst)
            out.append(base)
    return out


def main():
    from PIL import Image  # Pillow, outside the archive dirs
    os.makedirs(f'{LAB}/dl', exist_ok=True)
    os.makedirs(f'{LAB}/gen', exist_ok=True)
    rows = []
    for aid, (attr, outname, use) in TEXTURES.items():
        meta = json.loads(get(f'https://ambientcg.com/api/v2/full_json?id={aid}&include=downloadData'))
        found = [a for a in meta.get('foundAssets', []) if a.get('assetId') == aid]
        if not found:
            raise RuntimeError(f'ambientCG has no asset {aid}')
        dls = found[0]['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads']
        dl = next(d for d in dls if d['attribute'] == attr)
        url = dl['fullDownloadPath']
        if not url.startswith('https://ambientcg.com/'):
            raise RuntimeError(f'unexpected download host for {aid}: {url}')
        zpath = f'{LAB}/dl/{aid}_{attr}.zip'
        if not (os.path.exists(zpath) and os.path.getsize(zpath) == int(dl['size'])):
            data = get(url)
            open(zpath, 'wb').write(data)
            print(f'fetched {aid} {len(data) / 1e6:.2f} MB', flush=True)
        members = safe_extract(zpath, f'{LAB}/src/{aid}')
        color = next((m for m in members if re.search(r'_Color\.(jpg|png)$', m)), None)
        if not color:
            raise RuntimeError(f'{aid}: no colour map in {members}')
        im = Image.open(os.path.join(LAB, 'src', aid, color)).convert('RGB').resize((512, 512), Image.LANCZOS)
        im.save(f'{LAB}/gen/{outname}.jpg', quality=88)
        print(f'ok {aid} -> gen/{outname}.jpg ({use})', flush=True)
        rows.append(f"| {found[0].get('displayName', aid)} ({attr}) | https://ambientcg.com/view?id={aid} — file {url} | CC0 1.0 (ambientCG: every asset CC0) | {int(dl['size']) / 1e6:.2f} MB | {use} |")
    if not os.path.exists(f'{LAB}/ASSETS.md'):  # a hand-kept ASSETS.md (with review notes) is never overwritten
        open(f'{LAB}/ASSETS.md', 'w', encoding='utf-8').write(
            '# Arena art — third-party assets (all CC0)\n\nFetched by `npm run build:arena`; nothing here is committed to git.\n\n'
            '| Asset | Source URL | Licence | Size (download) | Used for |\n|---|---|---|---|---|\n' + '\n'.join(rows) + '\n\n'
            'Crowd figures: modelled by scripts/blender/arena/build_crowd.py (original work, no third-party art).\n')


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # noqa: BLE001
        print(f'Error: {e}', file=sys.stderr)
        sys.exit(1)
