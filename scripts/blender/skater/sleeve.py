"""
The bought sweater's sleeves without the rings the seller sculpted round them (docs/SKATER-REWORK.md): the same sleeve drawn
smooth along the arm, narrower from elbow to cuff, with a few long folds running from armpit and elbow. Numpy alone; used by whole.py.
"""
import numpy as np

START, FULL, ELBOW, CUFF = .86, 1.12, 1.55, 2.3  # (ft from his middle, arms out: where the shoulder's pad ends, all sleeve, elbow, end)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
# folds: from (x, way round) to (x, way round), depth and width in ft. Way round: 0 on top (his outside with the arm down), + to his front, pi at the armpit.
FOLDS = [((1.00, 2.75), (1.50, 1.15), .026, .050), ((1.02, -2.7), (1.46, -1.0), .024, .055), ((1.12, 3.0), (1.62, 2.0), .020, .040), ((1.16, -3.0), (1.66, -1.9), .018, .045),
         ((1.50, 1.9), (1.92, .55), .022, .042), ((1.56, 2.3), (2.06, 1.35), .018, .038), ((1.52, -1.7), (1.98, -.5), .020, .046), ((1.44, 1.5), (1.16, .35), .016, .044), ((1.72, -2.6), (2.12, -1.5), .014, .038)]


def middle(p, live):
    """The sleeve's middle line: height and depth by distance out."""
    at = np.arange(.8, 2.4, .05); q = p[live]; x = abs(q[:, 0]); y, z = [], []
    for a in at:
        m = abs(x - a) < .07; m = m if m.sum() > 5 else x > 2.15; y.append((q[m, 1].min() + q[m, 1].max()) / 2); z.append((q[m, 2].min() + q[m, 2].max()) / 2)
    pad = lambda v: np.convolve(np.pad(v, 4, "edge"), np.hanning(11)[1:-1] / np.hanning(11).sum(), "valid"); y, z = pad(np.array(y)), pad(np.array(z)); ok = at > 1.1
    y, z = np.interp(at, at[ok], y[ok]), np.interp(at, at[ok], z[ok]); return lambda x: (np.interp(x, at, y), np.interp(x, at, z))


def weld(p):
    _, i = np.unique(p.reshape(-1, 3).round(3), axis=0, return_inverse=True); return i.ravel(), i.max() + 1


def polar(q, mid):
    x = abs(q[:, 0]); y, z = mid(x); return x, np.arctan2(q[:, 2] - z, q[:, 1] - y), np.hypot(q[:, 1] - y, q[:, 2] - z)


def plain(p, w, outer):
    """p corners (n, 3, 3), w their weights: the sleeves drawn smooth. Gives back p, w and the middle line."""
    p, w = p.copy(), w.copy(); live = np.repeat(outer, 3); i, n = weld(p); q = np.zeros((n, 3)); q[i] = p.reshape(-1, 3); W = np.zeros((n, w.shape[-1])); W[i] = w.reshape(-1, w.shape[-1])
    use = np.zeros(n, bool); use[i[live]] = True; mid = middle(q, use & (abs(q[:, 0]) > .85) & (q[:, 1] > 4.3)); t = i.reshape(-1, 3)[outer]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); u, many = np.unique(np.sort(e, 1), axis=0, return_counts=True); rim = np.zeros(n, bool); rim[u[many == 1].ravel()] = True
    arm = use & (abs(q[:, 0]) > START - .1) & (q[:, 1] > 4.3); x, way, r = polar(q, mid); far = np.where(arm, smooth(START, FULL, x), 0)
    # places first: a ring that hangs over its neighbour is drawn out flat
    a = np.stack([x, np.sin(way), np.cos(way)], 1); deg = np.zeros(n); [np.add.at(deg, u[:, k], 1) for k in (0, 1)]
    for turn in range(30):
        s = np.zeros((n, 3)); s2 = np.zeros_like(W)
        for k in (0, 1): np.add.at(s, u[:, k], a[u[:, 1 - k]])
        a = np.where((arm & ~rim)[:, None], a + (s / np.maximum(deg, 1)[:, None] - a) * .5 * far[:, None], a)
        if turn < 8:
            for k in (0, 1): np.add.at(s2, u[:, k], W[u[:, 1 - k]])
            W = np.where((arm & ~rim)[:, None], W + (s2 / np.maximum(deg, 1)[:, None] - W) * .5 * far[:, None], W)
    x2, way2 = a[:, 0], np.arctan2(a[:, 1], a[:, 2]); src = np.where(arm & (x > .8))[0]; out = r.copy(); base = {}
    for side in (1, -1):
        m = src[np.sign(q[src, 0]) == side]; todo = np.where(arm & (np.sign(q[:, 0]) == side))[0]
        for c in np.array_split(todo, max(1, len(todo) // 800)):
            dw = (way2[c, None] - way[None, m] + np.pi) % (2 * np.pi) - np.pi; k = np.exp(-((x2[c, None] - x[None, m]) / .15) ** 2 - (dw / .45) ** 2); k *= np.exp((x2[c, None] - 1.55) * 0)
            # (a sloping sleeve: each neighbour's radius carried along the slope, or both ends come out blunt)
            d = x[None, m] - x2[c, None]; kk = k.sum(1); mr, md = (k * r[m]).sum(1) / kk, (k * d).sum(1) / kk; b = ((k * d * r[m]).sum(1) / kk - mr * md) / np.maximum((k * d * d).sum(1) / kk - md * md, 1e-4); out[c] = mr - np.clip(b, -1.2, 0) * md
    slim = 1 - .06 * smooth(1.0, 1.3, x2) - .10 * smooth(1.45, 1.85, x2) * (1 - smooth(2.0, 2.2, x2)); out = out * slim; y, z = mid(x2)
    new = np.stack([np.sign(q[:, 0]) * x2, y + out * np.cos(way2), z + out * np.sin(way2)], 1); q = np.where(arm[:, None], q + (new - q) * far[:, None], q)
    W = np.where(arm[:, None], W / W.sum(1, keepdims=True), W); keep = live; P = p.reshape(-1, 3); P[keep] = q[i][keep]; w_ = w.reshape(-1, w.shape[-1]); w_[keep] = W[i][keep]
    return P.reshape(p.shape), w_.reshape(w.shape), mid


def folds(p, nn, outer, mid):
    """Long folds pressed in, and the light that goes with the new shape."""
    P = p.reshape(-1, 3).copy(); live = np.repeat(outer, 3) & (abs(P[:, 0]) > START - .1) & (P[:, 1] > 4.3); q = P[live]; x, way, r = polar(q, mid); side = np.sign(q[:, 0]); push = np.zeros(len(q))
    for k, ((x0, a0), (x1, a1), deep, wide) in enumerate(FOLDS):
        shift = np.where(side > 0, 0, .05 * np.sin(k * 2.4)); a, b = np.array([x0, a0 * .28]), np.array([x1, a1 * .28]); d = b - a; L = np.hypot(*d)
        for lap in (-2 * np.pi, 0, 2 * np.pi):
            g = np.stack([x + shift - a[0], (way + lap) * .28 - a[1]], 1); t = np.clip(g @ d / L ** 2, 0, 1); off = (g[:, 0] * d[1] - g[:, 1] * d[0]) / L; end = np.linalg.norm(g - t[:, None] * d, axis=1); bow = off + .02 * np.sin(t * 3.1 + k)
            # a ridge with a soft hollow beside it, deepest near where it is pulled from
            push += np.where(end < wide * 4, deep * (np.exp(-(bow / wide) ** 2) - .6 * np.exp(-((bow - wide * 1.7) / (wide * 1.2)) ** 2)) * np.exp(-((end ** 2 - np.minimum(abs(off), end) ** 2) / (wide * 2) ** 2)) * (1 - .75 * t) * smooth(0, .12, t + .06), 0)
    push *= smooth(START, FULL, x) * (1 - smooth(2.05, 2.2, x)); y, z = mid(x); P[live] = q + np.stack([np.zeros(len(q)), np.cos(way), np.sin(way)], 1) * push[:, None]
    i, n = weld(p); t = P.reshape(-1, 3, 3); c = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); s = np.zeros((n, 3)); o = np.repeat(outer, 3)
    for k in range(3): np.add.at(s, i.reshape(-1, 3)[outer, k], c[outer])
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9); N = nn.reshape(-1, 3).copy(); f = np.where(live, 0., 0.); f[live] = smooth(START - .06, START + .1, x); m = N * (1 - f[:, None]) + s[i] * f[:, None]
    N = np.where(live[:, None], m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9), N); return P.reshape(p.shape), N.reshape(nn.shape)


def lay(p, kit, outer, mid):
    """The kit sheet laid even round the sleeve: along it by length, round it by angle."""
    kit = kit.copy(); P = p.reshape(-1, 3); K = kit.reshape(-1, 2); live = np.repeat(outer, 3) & (abs(P[:, 0]) > .95) & (abs(K[:, 0] - .5) > .13) & (P[:, 1] > 4.3)
    for side in (1, -1):
        m = np.where(live & (np.sign(P[:, 0]) == side))[0]; x, way, _ = polar(P[m], mid); k = K[m]; top = (k[:, 1] - .5) ; ok = abs(way) < 2.6; A = lambda x, w: np.stack([w ** i * (x - 1.6) ** j for i in range(4) for j in range(3)], 1)
        cv = np.linalg.lstsq(A(x[ok], way[ok]), k[ok, 1], rcond=None)[0]; o = np.argsort(x); cu = np.polyfit(x, k[:, 0], 4)
        fv = A(x, way) @ cv; fu = np.polyval(cu, x); print("   sleeve sheet off by", np.percentile(abs(fv - k[:, 1])[ok], [50, 95]).round(3), np.percentile(abs(fu - k[:, 0]), [50, 95]).round(3), "round", np.polyfit(way[ok], k[ok, 1], 1).round(4), "along", np.polyfit(x, k[:, 0], 1).round(4))
        f = smooth(.95, 1.15, x) * (1 - smooth(2.2, 2.9, abs(way))); f2 = smooth(.95, 1.15, x); K[m, 1] += (fv - k[:, 1]) * f; K[m, 0] += (fu - k[:, 0]) * f2
    return kit


def width(p, outer, at):
    q = p[outer].reshape(-1, 3); m = (abs(q[:, 0] - at) < .05) & (q[:, 1] > 4.3); return np.ptp(q[m, 1]).round(2), np.ptp(q[m, 2]).round(2)
