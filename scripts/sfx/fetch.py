"""Fetch the CC0 recordings for the match soundscape (npm run build:sfx, step 'fetch').

Two passes, so the asset list exists before a byte of audio is downloaded:
  1. read every Freesound page in sources.json: the licence (must be CC0 1.0), duration,
     title and the public preview URL; HEAD the preview for its size; write $SFX_LAB/ASSETS.md.
  2. download the previews of the CC0 items only, into $SFX_LAB/src/ (skipping files already there).

No account, no API key: Freesound serves the 128 kbps MP3 preview of every sound publicly.
Run with python -I (isolated): nothing here imports from the working directory.
"""
import html
import json
import os
import re
import sys
import time
import urllib.request

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
HERE = os.path.dirname(os.path.abspath(__file__))
LAB = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
SRC = os.path.join(LAB, 'src')
UA = {'User-Agent': 'Mozilla/5.0 (sfx build)'}
PREVIEW = re.compile(r'^https://cdn\.freesound\.org/previews/\d+/\d+_\d+-hq\.mp3$')


def get(url, method='GET'):
    req = urllib.request.Request(url, headers=UA, method=method)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.headers, (r.read() if method == 'GET' else b'')


def scan(item):
    page = f"https://freesound.org/people/{item['user']}/sounds/{item['id']}/"
    _, body = get(page)
    s = body.decode('utf8', 'replace')
    cc0 = 'creativecommons.org/publicdomain/zero/1.0' in s
    other = sorted(set(re.findall(r'creativecommons\.org/licenses/([a-z-]+)', s)))
    dur = re.search(r'duration="([\d.]+)"', s)
    title = re.search(r'og:audio:title" content="([^"]*)"', s)
    prev = re.search(r'(https://cdn\.freesound\.org/previews/\d+/\d+_\d+)-lq\.mp3', s)
    url = prev.group(1) + '-hq.mp3' if prev else None
    size = None
    if url and PREVIEW.match(url):
        h, _ = get(url, 'HEAD')
        size = int(h.get('Content-Length') or 0) or None
    return {
        **item, 'page': page, 'cc0': cc0 and not other, 'licence': 'CC0 1.0' if cc0 and not other else ('other: ' + ','.join(other) if other else 'unknown'),
        'duration': float(dur.group(1)) if dur else None, 'title': html.unescape(title.group(1)) if title else '',
        'preview': url, 'bytes': size, 'file': f"fs{item['id']}.mp3",
    }


def main():
    os.makedirs(SRC, exist_ok=True)
    cache = os.path.join(LAB, 'sources.scan.json')
    items = json.load(open(os.path.join(HERE, 'sources.json'), encoding='utf8'))['freesound']
    old = {}
    if os.path.exists(cache):
        old = {r['id']: r for r in json.load(open(cache, encoding='utf8'))}
    rows = []
    for it in items:
        r = old.get(it['id'])
        if not r or r.get('user') != it['user']:
            r = scan(it)
            time.sleep(0.4)
        r['use'] = it['use']
        if it.get('raw'):
            r['raw'] = True
        rows.append(r)
        print(f"scanned {r['id']} {r['licence']} {r['duration']}s {r['title'][:60]}")
    json.dump(rows, open(cache, 'w', encoding='utf8'), indent=1)

    total = sum(r['bytes'] or 0 for r in rows if r['cc0'])
    lines = [
        '# Match SFX source assets', '',
        'Built by `npm run build:sfx` (scripts/sfx). Every item is a Freesound upload whose page states',
        '**Creative Commons 0 (CC0 1.0)**; the licence is re-read from the page on every scan and any',
        'other licence is refused. Only the public 128 kbps MP3 preview is fetched (no account, no API key),',
        'except the files marked "whole file", which the owner downloaded with their own account.',
        'Nothing here is committed to git; the game reads the processed export only.', '',
        f'Items: {len(rows)} ({sum(1 for r in rows if r["cc0"])} CC0, download {total / 1e6:.1f} MB).', '',
        '| # | Freesound | Title | Uploader | Licence | Duration | Preview size | Used for |',
        '|---|---|---|---|---|---|---|---|',
    ]
    for i, r in enumerate(rows, 1):
        t = r['title'].replace('|', '/')
        lines.append(f"| {i} | [{r['id']}]({r['page']}) | {t} | {r['user']} | {r['licence']} | "
                     f"{(r['duration'] or 0):.1f} s | {((r['bytes'] or 0) / 1e3):.0f} kB | {r['use']}{' (whole file)' if r.get('raw') else ''} |")
    lines += ['', 'Procedural (synthesised in scripts/sfx/process.py, no recording): the period-end horn, the',
              'tonal layer of the goal horn, the organ stings, the puck drop tick.', '']
    open(os.path.join(LAB, 'ASSETS.md'), 'w', encoding='utf8').write('\n'.join(lines))
    print(f'wrote {LAB}/ASSETS.md')
    if '--scan-only' in sys.argv:
        return

    for r in rows:
        if not r['cc0'] or not r['preview'] or not PREVIEW.match(r['preview']):
            print(f"skip {r['id']}: {r['licence']}")
            continue
        dst = os.path.join(SRC, r['file'])
        if r.get('raw') and os.path.exists(os.path.join(LAB, 'raw', f"fs{r['id']}.wav")):
            continue
        if os.path.exists(dst) and r['bytes'] and os.path.getsize(dst) == r['bytes']:
            continue
        _, data = get(r['preview'])
        if not data.startswith(b'ID3') and data[:2] not in (b'\xff\xfb', b'\xff\xf3', b'\xff\xf2'):
            print(f"skip {r['id']}: not an MP3")
            continue
        open(dst, 'wb').write(data)
        print(f"fetched {r['file']} {len(data) / 1e3:.0f} kB")
        time.sleep(0.3)


if __name__ == '__main__':
    main()
