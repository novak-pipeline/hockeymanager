"""Measures a generated face: MediaPipe's 468 points on each picture, on the processor (a tenth of a second each).

    python scripts/faces/landmarks.py <face_landmark.tflite> <out folder> <picture.png>...   [--show: also a picture with the points on it]

Writes <picture>.points.json: x, y in pixels, z in the same unit (towards the camera is negative), and how sure it is. Only
our own text-made portraits go in, never the bought head or a picture of it: that one's points are placed by hand.
The model (Google MediaPipe Face Mesh) is read from wherever it lies on this PC; nothing of it is in the repo or the game.
"""
import json
import os
import sys

import cv2
import numpy as np


def points(net, a):
    h, w = a.shape[:2]
    # our portraits all hold the head in the same place; the square is tightened twice round the points themselves
    cx, cy, s, sure = .5 * w, .36 * h, .62 * h, 0
    for _ in range(4):
        k = 192 / s
        crop = cv2.warpAffine(a, np.float32([[k, 0, 96 - cx * k], [0, k, 96 - cy * k]]), (192, 192), flags=cv2.INTER_AREA)
        net.setInput(cv2.dnn.blobFromImage(crop, 1 / 255., (192, 192), swapRB=True))
        out = net.forward(net.getUnconnectedOutLayersNames())
        p = next(q for q in out if q.size == 1404).reshape(468, 3).astype(float)
        sure = float(next(q for q in out if q.size == 1).ravel()[0])
        p = p / k + [cx - 96 / k, cy - 96 / k, 0]
        lo, hi = p[:, :2].min(0), p[:, :2].max(0)
        (cx, cy), s = (lo + hi) / 2, 1.5 * (hi - lo).max()
    return p, sure


def main():
    show = "--show" in sys.argv
    model, out, *files = [a for a in sys.argv[1:] if a != "--show"]
    os.makedirs(out, exist_ok=True)
    net = cv2.dnn.readNetFromTFLite(model)
    for f in files:
        a = cv2.imread(f)
        p, sure = points(net, a)
        stem = os.path.join(out, os.path.splitext(os.path.basename(f))[0])
        with open(stem + ".points.json", "w") as o:
            json.dump({"size": [a.shape[1], a.shape[0]], "sure": round(sure, 2), "points": p.round(2).tolist()}, o)
        if show:
            for q in p:
                cv2.circle(a, (int(q[0]), int(q[1])), max(1, a.shape[0] // 500), (0, 255, 0), -1)
            cv2.imwrite(stem + ".points.jpg", a)
        print(os.path.basename(f), "sure", round(sure, 1), "eyes apart", round(float(np.linalg.norm(p[33, :2] - p[263, :2]))), "px")


main()
