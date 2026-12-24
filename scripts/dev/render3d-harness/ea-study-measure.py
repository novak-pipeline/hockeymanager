"""Measures for docs/3D-EA-STUDY.md. Numbers only: it reads a video kept outside the repo and writes no picture.
  python ea-study-measure.py cuts VIDEO              the shot list (start, end)
  python ea-study-measure.py clock VIDEO X Y W H     when a scorebug's clock runs, so whistle to drop (box round the clock digits)
  python ea-study-measure.py light VIDEO t1,t2,...   ice brightness and colour (CIE Lab)
  python ea-study-measure.py camera POINTS.json      where the camera stands, from rink marks: [[x_ft, y_ft, px, py], ...]
Camera frame: x along the ice from centre, y toward the camera from the middle, height up, 1920x1080 pictures."""
import json
import subprocess
import sys

import cv2
import numpy as np


def frames(video, w, h, fps=None, vf='', fmt='bgr24', ss=None, n=None):
    f = ([f'fps={fps}'] if fps else []) + ([vf] if vf else []) + [f'scale={w}:{h}']
    cmd = ['ffmpeg', '-v', 'error'] + (['-ss', str(ss)] if ss is not None else []) + ['-i', video, '-an', '-vf', ','.join(f)]
    cmd += (['-frames:v', str(n)] if n else []) + ['-f', 'rawvideo', '-pix_fmt', fmt, '-']
    c = 3 if fmt == 'bgr24' else 1
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    while len(b := p.stdout.read(w * h * c)) == w * h * c:
        yield np.frombuffer(b, np.uint8).reshape(h, w, c)


def cuts(video, fps=10):
    prev, d = None, []
    for im in frames(video, 80, 45, fps):
        g = im.astype(np.int16)
        hist = np.concatenate([np.histogram(g[..., c], 24, (0, 255))[0] for c in range(3)]).astype(float)
        d.append((np.abs(g - prev[0]).mean(), np.abs(hist - prev[1]).sum() / hist.sum()) if prev else (0, 0))
        prev = (g, hist)
    d = np.array(d)
    med = [np.median(d[max(0, i - 8):i + 9, 0]) for i in range(len(d))]
    cut = [0]
    for i in range(1, len(d)):
        if ((d[i, 0] > 22 and d[i, 0] > 3.2 * med[i]) or (d[i, 1] > .38 and d[i, 0] > 2.2 * med[i] + 4)) and i - cut[-1] >= 5:
            cut.append(i)
    for a, b in zip(cut, cut[1:] + [len(d)]):
        print(a / fps, b / fps)


def clock(video, x, y, w, h, fps=5):
    a = np.array([f[..., 0] > 170 for f in frames(video, w, h, fps, f'crop={w}:{h}:{x}:{y}', 'gray')])
    ch = np.array([0] + [(p ^ q).mean() for p, q in zip(a, a[1:])])
    run = np.convolve(ch > .01, np.ones(6), 'same') >= 3
    edge = np.flatnonzero(np.diff(np.r_[0, run.astype(int), 0]))
    span = [(s / fps, e / fps) for s, e in zip(edge[::2], edge[1::2]) if (e - s) / fps > 1.5]
    for s, e in span:
        print('runs', s, e)
    print('stopped for', [round(float(b[0] - q[1]), 1) for q, b in zip(span, span[1:])])


def light(video, times):
    out = []
    for t in times:
        im = next(frames(video, 1920, 1080, ss=t, n=1))[60:1000, 100:1400]
        lab, sat = cv2.cvtColor(im, cv2.COLOR_BGR2LAB).astype(float), cv2.cvtColor(im, cv2.COLOR_BGR2HSV)[..., 1]
        ice = (lab[..., 0] > 185) & (sat < 40)
        out.append([lab[..., 0][ice].mean() / 2.55, np.percentile(lab[..., 0][ice], 98) / 2.55, lab[..., 1][ice].mean() - 128, lab[..., 2][ice].mean() - 128])
    print('ice L*, L* 98th, a*, b*', np.mean(out, 0).round(1))


def camera(pts):
    p = np.array(pts, float)
    world, img, best = np.c_[p[:, :2], np.zeros(len(p))], p[:, 2:].copy(), None
    for f in range(900, 5000, 20):
        k = np.array([[f, 0, 960], [0, f, 540], [0, 0, 1.]])
        _, r, t = cv2.solvePnP(world, img, k, None, flags=cv2.SOLVEPNP_ITERATIVE)
        e = np.sqrt(((cv2.projectPoints(world, r, t, k, None)[0][:, 0] - img) ** 2).sum(1).mean())
        if best is None or e < best[0]:
            best = (e, f, r, t)
    e, f, r, t = best
    m = cv2.Rodrigues(r)[0]
    c, fwd = (-m.T @ t).ravel(), m[2]
    print(f'error {e:.1f} px, camera {c.round(1)} ft, {np.degrees(np.arcsin(abs(fwd[2]))):.1f} deg down, '
          f'{np.degrees(np.arctan2(fwd[0], -fwd[1])):.1f} deg across, lens {2 * np.degrees(np.arctan(540 / f)):.1f} deg high')


if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]
    if what == 'cuts':
        cuts(a[0])
    elif what == 'clock':
        clock(a[0], *map(int, a[1:5]))
    elif what == 'light':
        light(a[0], map(float, a[1].split(',')))
    elif what == 'camera':
        camera(json.load(open(a[0])))
