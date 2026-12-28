"""Measures the rendered moments and writes the listening page (listen.mjs, last step). Run with python -I.

One gain for every clip, old and new, so that a quiet game stays quieter than a goal: the loudest clip sits
at -16 LUFS, and no clip's true peak passes -1 dB. Nothing is played; nothing plays by itself on the page.
"""
import base64
import html
import json
import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import audiolib as A  # noqa: E402

WORK, OUT = sys.argv[1:3]
SR = A.SR
MOMENTS = [
    ('quiet', 'Calm play', 'Even play, nothing on. Listen to the building underneath: a real arena between two plays.'),
    ('rush', 'A rush that builds', 'The home side keeps the puck in their end, then the shot.'),
    ('nearMiss', 'A near miss', 'Past the net from in close.'),
    ('homeGoal', 'Home goal', 'The roar first, the horn over it, then the long way down. The horn is the old one.'),
    ('awayGoal', 'Away goal', 'A groan, then the few who travelled.'),
    ('hit', 'A big hit', 'Into the boards at full force.'),
    ('slap', 'A slap shot off the boards', 'Wide of the net and off the end boards.'),
    ('chance', 'A real chance', 'The home side shoots from a good spot and the goalie stops it.'),
    ('save', 'A big save', 'The visitors get the chance and the home goalie robs them.'),
    ('post', 'Off the post', 'A home shot that rings the iron.'),
    ('otWinner', 'Overtime winner', 'A playoff night, sudden death, home side wins.'),
]
FIRST = 7  # the two minutes that matter; the rest stand under a line


def read(which, name):
    p = os.path.join(WORK, which, name + '.f32')
    return np.fromfile(p, '<f4').reshape(-1, 2).T.copy() if os.path.exists(p) else None


def curve(x, hop=0.05):
    kw = A.kweight(x)
    w, h = int(0.4 * SR), int(hop * SR)
    cs = np.concatenate([np.zeros((2, 1)), np.cumsum(kw ** 2, axis=1)], axis=1)
    st = np.arange(0, kw.shape[1] - w + 1, h)
    return -0.691 + 10 * np.log10(np.maximum(((cs[:, st + w] - cs[:, st]) / w).sum(axis=0), 1e-9))


def svg(c, gain):
    w, h = 300, 46
    pts = ' '.join(f'{i / max(1, len(c) - 1) * w:.1f},{h - max(0, min(1, (v + gain + 50) / 42)) * h:.1f}' for i, v in enumerate(c))
    return f'<svg viewBox="0 0 {w} {h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,{h} {pts} {w},{h}"/></svg>'


def repeats(x):
    """How alike the bed is to itself 5 s or more later (0 = never the same twice, 1 = a loop come round), and its deepest hole, dB."""
    m = A.mono(x).astype(np.float64)[::4]
    m -= m.mean()
    sr, n, worst = SR // 4, len(m), 0.0
    for a in range(0, n - 8 * sr, 4 * sr):
        q = m[a:a + 2 * sr]
        rest = m[a + 5 * sr:]
        if len(rest) < len(q):
            break
        size = 1 << int(np.ceil(np.log2(len(rest) + len(q))))
        c = np.fft.irfft(np.fft.rfft(rest, size) * np.conj(np.fft.rfft(q, size)), size)[:len(rest) - len(q) + 1]
        e = np.concatenate([[0], np.cumsum(rest ** 2)])
        worst = max(worst, float(np.max(np.abs(c) / np.sqrt(np.maximum((e[len(q):] - e[:-len(q)]) * (q ** 2).sum(), 1e-12)))))
    lv = curve(x)
    return worst, float(np.median(lv) - lv.min())


def rise(x, at, after=4.0):
    """Seconds from the goal until the building is within 3 dB of its loudest (50 ms steps)."""
    e = (A.kweight(x) ** 2).sum(axis=0)
    h = SR // 20
    v = 10 * np.log10(e[:len(e) // h * h].reshape(-1, h).mean(axis=1) + 1e-12)
    i = int(at * 20)
    w = v[i:i + int(after * 20)]
    return float(np.argmax(w > np.percentile(w, 90) - 3) / 20)


def main():
    clips = {}
    for name, _, _ in MOMENTS:
        for which in ('old', 'new'):
            x = read(which, name)
            if x is None:
                continue
            i, m = A.loudness(x)
            c = curve(x)
            clips[which, name] = dict(x=x, lufs=i, mom=m, tp=A.true_peak_db(x), curve=c, low=float(np.percentile(c, 10)))
    gain = min(-16 - max(c['lufs'] for c in clips.values()), -1.3 - max(c['tp'] for c in clips.values()))
    os.makedirs(OUT, exist_ok=True)
    rows, facts = [], {'gainDb': round(gain, 2), 'clips': {}}
    for name, title, about in MOMENTS:
        cells = []
        for which, label in (('old', 'Before'), ('new', 'Now')):
            c = clips.get((which, name))
            if not c:
                cells.append('<div class="none">Before: no recording to compare with</div>')
                continue
            x = c['x'] * 10 ** (gain / 20)
            n = int(0.15 * SR)
            x[:, :n] *= np.linspace(0, 1, n)
            x[:, -n * 4:] *= np.linspace(1, 0, n * 4)
            ogg = os.path.join(WORK, f'{which}-{name}.ogg')
            A.encode_opus(x, ogg, kbps=112)
            back = A.decode(ogg)
            i, m = A.loudness(back)
            tp = A.true_peak_db(back)
            facts['clips'][f'{which}/{name}'] = {'lufs': round(i, 1), 'loudest400ms': round(m, 1), 'truePeak': round(tp, 1), 'seconds': round(x.shape[1] / SR, 1),
                                                 'asPlayed': {'lufs': round(c['lufs'], 1), 'loudest400ms': round(c['mom'], 1), 'quietest': round(c['low'], 1), 'truePeak': round(c['tp'], 2)}}
            if i > -15.5 or tp > -0.9:
                print(f'Error {which}/{name}: {i:.1f} LUFS, true peak {tp:.1f}')
                sys.exit(1)
            b = base64.b64encode(open(ogg, 'rb').read()).decode()
            cells.append(f'<button class="play {which}" type="button" aria-label="Play {html.escape(title)}, {label.lower()}"><b>{label}</b><span>{x.shape[1] / SR:.0f} s</span>{svg(c["curve"], gain)}<i></i></button><audio preload="none" src="data:audio/ogg;base64,{b}"></audio>')
        rows.append(f'<section><div><h2>{html.escape(title)}</h2><p>{html.escape(about)}</p></div>{"".join(f"<div>{c}</div>" for c in cells)}</section>')
    rows.insert(FIRST, '<h1 class="more">If you have longer</h1>')
    page = PAGE.replace('ROWS', '\n'.join(rows))
    open(os.path.join(OUT, 'listen.html'), 'w', encoding='utf8').write(page)
    json.dump(facts, open(os.path.join(OUT, 'measured.json'), 'w'), indent=1)
    for k, v in facts['clips'].items():
        print(f"ok {k:18s} page {v['lufs']:6.1f} LUFS, peak {v['truePeak']:5.1f} | in the game {v['asPlayed']['lufs']:6.1f}, loudest {v['asPlayed']['loudest400ms']:6.1f}, quietest {v['asPlayed']['quietest']:6.1f}, true peak {v['asPlayed']['truePeak']:5.2f}")
    for which in ('old', 'new'):
        b = read(which, 'bed')
        if b is not None:
            r, hole = repeats(b)
            print(f'ok {which} bed: most alike to itself {r:.2f}, deepest hole {hole:.1f} dB')
            if which == 'new' and (r > 0.6 or hole > 6):
                print('Error the bed repeats or has a hole in it')
                sys.exit(1)
        g = read(which, 'homeGoal')
        if g is not None:
            print(f'ok {which} home goal: up in {rise(g, 6.0):.2f} s')
    print(f'wrote {OUT}/listen.html (one gain for all: {gain:.1f} dB)')


PAGE = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game sounds: before and now</title>
<style>
:root{--bg:#12161b;--fg:#e8ecf0;--dim:#98a4b0;--line:#28313a;--old:#8a96a3;--new:#5fb3e6;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 "Segoe UI",system-ui,sans-serif}
main{max-width:1080px;margin:0 auto;padding:36px 24px 80px}h1{font-size:28px;margin:0 0 6px}header p{color:var(--dim);margin:0 0 6px;max-width:68ch}
label{display:inline-flex;gap:12px;align-items:center;margin:14px 0 18px}input{width:220px;accent-color:var(--new)}
section{display:grid;grid-template-columns:1fr 330px 330px;gap:18px;align-items:center;padding:16px 0;border-top:1px solid var(--line)}
h2{font-size:18px;margin:0}section p{margin:2px 0 0;color:var(--dim);font-size:14px}
.play{position:relative;width:100%;display:grid;grid-template-columns:1fr auto;gap:2px 8px;text-align:left;padding:10px 12px;background:#1a2027;color:var(--fg);border:1px solid var(--line);border-radius:8px;cursor:pointer;font:inherit;overflow:hidden}
.play:hover{border-color:#46535f}.play:focus-visible{outline:2px solid var(--new);outline-offset:2px}.play span{color:var(--dim);font-size:14px}.play svg{grid-column:1/-1;width:100%;height:46px}
.old polyline{fill:var(--old);opacity:.55}.new polyline{fill:var(--new);opacity:.65}.play i{position:absolute;left:12px;right:12px;bottom:10px;height:46px;pointer-events:none}
.play i::after{content:"";position:absolute;top:0;bottom:0;left:calc(var(--at,0)*100%);width:2px;background:#fff;opacity:var(--on,0)}.play.on{border-color:var(--fg)}
h1.more{font-size:20px;margin:40px 0 12px}.none{color:var(--dim);font-size:14px;padding:12px}@media(max-width:860px){section{grid-template-columns:1fr}}
</style></head><body><main><header><h1>Game sounds: before and now</h1>
<p>The first seven rows take about two minutes. Grey is the last set, blue is the new one. Each button plays one clip; press it again to stop. The clips come from real simulated games, mixed by the game's own sound code at its default volumes. All of them share one gain, so a quiet stretch is as much quieter than a goal as it is in the game.</p>
<label>Volume <input id="vol" type="range" min="0" max="100" value="70"></label></header>
ROWS
</main><script>
const vol=document.getElementById('vol'),all=[...document.querySelectorAll('.play')]
const au=b=>b.nextElementSibling,stop=b=>{const a=au(b);a.pause();a.currentTime=0;b.classList.remove('on');b.lastElementChild.style.setProperty('--on',0)}
for(const b of all){const a=au(b),bar=b.lastElementChild
b.onclick=()=>{const on=b.classList.contains('on');all.filter(o=>o.classList.contains('on')).forEach(stop);if(on)return;a.volume=(vol.value/100)**2;b.classList.add('on');bar.style.setProperty('--on',1);a.play()}
a.ontimeupdate=()=>bar.style.setProperty('--at',a.currentTime/(a.duration||1));a.onended=()=>stop(b)}
vol.oninput=()=>all.forEach(b=>au(b).volume=(vol.value/100)**2)
</script></body></html>'''

if __name__ == '__main__':
    main()
