"""Fetch the office's CC0 ambientCG materials (docs/OFFICE-10X-PLAN.md §13) into $OFFICE_LAB/assets/ambientcg
through ambientCG's public API v2 (no account, no key), unzip only the colour/normal/roughness/metalness
JPGs, and append each material to $OFFICE_LAB/ASSETS.md.
  python -I fetch_ambientcg.py            (OFFICE_LAB defaults to K:/office-lab)
Zips already unpacked are not downloaded again."""
import io, json, os, urllib.request, zipfile

LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace('\\', '/')
ROOT = f'{LAB}/assets/ambientcg'
MATERIALS = {
    'Carpet016': ('2K-JPG', 'downloaded, compared, NOT used (too pale for the room)'),
    'Carpet012': ('2K-JPG', 'the navy rug under the desk'),
    'Metal009': ('2K-JPG', 'brushed metal: the monitor arm, the lamp, the sconce plates'),
}
KEEP = ('_Color.jpg', '_NormalGL.jpg', '_Roughness.jpg', '_Metalness.jpg', '_AmbientOcclusion.jpg')
UA = {'User-Agent': 'the-show-office-build/1.0'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r:
        return r.read()


rows = []
for aid, (attr, use) in MATERIALS.items():
    d = f'{ROOT}/{aid}'
    if not (os.path.isdir(d) and any(f.endswith('_Color.jpg') for f in os.listdir(d))):
        info = json.loads(get(f'https://ambientcg.com/api/v2/full_json?id={aid}&include=downloadData'))
        asset = info['foundAssets'][0]
        dl = next(x for x in asset['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads'] if x['attribute'] == attr)
        z = zipfile.ZipFile(io.BytesIO(get(dl['downloadLink'])))
        os.makedirs(d, exist_ok=True)
        for n in z.namelist():
            base = os.path.basename(n)
            if base.endswith(KEEP) and '/' not in n.strip('/'):
                open(f'{d}/{base}', 'wb').write(z.read(n))
        print('fetched', aid, flush=True)
    rows.append(f'| {aid} | texture | {attr} | https://ambientcg.com/view?id={aid} | ambientCG | CC0 | {use} |')

assets_md = f'{LAB}/ASSETS.md'
text = open(assets_md, encoding='utf-8').read() if os.path.exists(assets_md) else ''
marker = '\n## ambientCG (CC0)\n'
if marker in text:
    text = text[:text.index(marker)]
text += marker + '\n| Name | Kind | Resolution | Source | Author | Licence | Used for |\n|---|---|---|---|---|---|---|\n' + '\n'.join(rows) + '\n'
open(assets_md, 'w', encoding='utf-8').write(text)
print('ambientcg ok:', len(rows), 'materials')
