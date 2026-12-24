"""
Picks the arm poses the sleeves are hung in (sleeves.py): the most different ones among all the arms seen in real games.
  python sleeve_poses.py <whole_skater.bin> <frames.json {names, out: [{kind, m: 61 bones x 3 rows x 4}]}> <poses.npz> [how many]
A pose is where the upper arm and the forearm point in his chest's frame, and which way is down; right arms are mirrored to left.
"""
import json
import sys

import numpy as np

from sleeves import feature, read

if __name__ == "__main__":
    h, _, _ = read(sys.argv[1]); d = json.load(open(sys.argv[2])); his = h["bones"]; assert d["names"] == his; J = np.array(h["joints"]); K = int(sys.argv[4]) if len(sys.argv) > 4 else 18
    H = np.array([q["m"] for q in d["out"]], float).reshape(-1, len(his), 3, 4); kind = [q["kind"] for q in d["out"]]; swap = [his.index(n.replace("Left", "#").replace("Right", "Left").replace("#", "Right")) for n in his]
    R = np.diag([-1., 1, 1]) @ H[:, swap] @ np.diag([-1., 1, 1, 1]); A = np.concatenate([H, R]); F = feature(A, his, J); rng = np.random.default_rng(2)
    o = rng.permutation(len(F)); X = F[o]; far = lambda c: np.min([((X - q) ** 2).sum(1) for q in c], 0); c = [X.mean(0)]
    for i in range(K - 1): e = far(c); c.append(X[np.argsort(e)[-max(3, len(X) // 1500)]] if i % 2 else X[rng.choice(len(X), p=e / e.sum())])
    c = np.array(c)
    for _ in range(60):
        # (a rare pose counts for more than its frames: every reach needs folds of its own)
        l = ((X[:, None] - c[None]) ** 2).sum(2).argmin(1); w = 1 / (.02 + np.exp(-((X - c[l]) ** 2).sum(1) / .02)); c = np.array([(X[l == i] * w[l == i, None]).sum(0) / w[l == i].sum() if (l == i).any() else c[i] for i in range(K)])
    pick = [o[((X - q) ** 2).sum(1).argmin()] for q in c]
    for _ in range(2): pick.append(int(np.min([((F - F[p]) ** 2).sum(1) for p in pick], 0).argmax())); K += 1  # (and the two that are left furthest out)
    dist = np.sqrt(np.min([((F - F[p]) ** 2).sum(1) for p in pick], 0)); n = np.bincount(((X[:, None] - F[pick][None]) ** 2).sum(2).argmin(1), minlength=K)
    for i, m in zip(pick, n): print(m, kind[i % len(H)], "R" if i >= len(H) else "L", F[i].round(2))
    print("to the nearest pose: mean", dist.mean().round(3), "95%", np.percentile(dist, 95).round(3), "worst", dist.max().round(2)); np.savez(sys.argv[3], M=A[pick], F=F[pick])
