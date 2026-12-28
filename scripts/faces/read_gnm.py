"""Reads our own invented portraits with Google GNM's small reader: 729 points of its head and how sure each is (processor, about 0.3 s each).

    <gnm>/venv/Scripts/python.exe -I scripts/faces/read_gnm.py <gnm folder> <out folder> <picture.png>...

Writes <picture>.gnm.json for shape.py. Only our own text-made portraits go in: never a photo of a real person, never the bought
head or a picture of it. <gnm folder> (default place K:/facegen-lab/gnm) holds models/glr_small.tflite and its metadata, and a venv
with numpy, opencv-python-headless and ai-edge-litert at exact versions. Nothing of it is in the repo or the game.
"""
import json
import os
import sys

import cv2
import numpy as np
from ai_edge_litert.interpreter import Interpreter


def main():
    gnm, out, *files = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    run = Interpreter(f"{gnm}/models/glr_small.tflite", num_threads=4).get_signature_runner()
    with open(f"{gnm}/models/glr_small.metadata.json") as f:
        index = json.load(f)["signatures"][0]["tasks"][0]["landmarks"]["landmark_indices"]
    for name in files:
        a = cv2.cvtColor(cv2.imread(name), cv2.COLOR_BGR2RGB)
        h, w = a.shape[:2]
        # the square starts where our portraits hold the head and is tightened round the points themselves
        cx, cy, s = w / 2, h * .38, h * .75
        for _ in range(4):
            k = 448 / s
            crop = cv2.warpAffine(a, np.float32([[k, 0, 224 - cx * k], [0, k, 224 - cy * k]]), (448, 448), flags=cv2.INTER_AREA)
            r = run(image=crop[None])
            p = r["landmarks_pixel"][0] / k + [cx - 224 / k, cy - 224 / k]
            var = r["landmarks_variances"][0][:, 0]
            lo, hi = p.min(0), p.max(0)
            (cx, cy), s = (lo + hi) / 2, (hi - lo).max() * 1.2
        stem = os.path.splitext(os.path.basename(name))[0]
        with open(f"{out}/{stem}.gnm.json", "w") as f:
            json.dump({"points": p.tolist(), "var": var.tolist(), "index": index, "size": [w, h]}, f)
        print(stem, "middle doubt", round(float(np.median(var)), 3))


main()
