"""Reads the bought model's file (GLB) with numpy alone: meshes, joints, weights, maps' places. Nothing of it is ever committed."""
import json
import struct

import numpy as np

KIND = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDE = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Shop:
    def __init__(self, path):
        b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]
        self.j, self.b = json.loads(b[20:20 + n]), b[28 + n:]
        s = self.j["skins"][0]; self.names = [self.j["nodes"][i]["name"] for i in s["joints"]]
        self.at = np.linalg.inv(self.get(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1))  # each joint's frame in the bind pose
        up = {c: i for i, q in enumerate(self.j["nodes"]) for c in q.get("children", [])}
        self.parent = [s["joints"].index(up[i]) if up.get(i) in s["joints"] else -1 for i in s["joints"]]

    def get(self, i):
        a = self.j["accessors"][i]; v = self.j["bufferViews"][a["bufferView"]]; w = WIDE[a["type"]]; t = np.dtype(KIND[a["componentType"]])
        at, step = v.get("byteOffset", 0) + a.get("byteOffset", 0), v.get("byteStride", t.itemsize * w)
        raw = np.frombuffer(self.b, "u1", count=step * (a["count"] - 1) + t.itemsize * w, offset=at)
        raw = np.lib.stride_tricks.as_strided(raw, (a["count"], t.itemsize * w), (step, 1)); return np.frombuffer(raw.tobytes(), t).reshape(a["count"], w).astype(float)

    def mesh(self, name, part=0):
        """Points, normals, uv (v down, as in the picture), weights over its joints, triangles."""
        p = next(m for m in self.j["meshes"] if m["name"].strip() == name)["primitives"][part]; a = {k: self.get(i) for k, i in p["attributes"].items()}
        W = np.zeros((len(a["POSITION"]), len(self.names))); np.add.at(W, (np.arange(len(W))[:, None], a["JOINTS_0"].astype(int)), a["WEIGHTS_0"])
        return a["POSITION"], a["NORMAL"], a["TEXCOORD_0"], W / W.sum(1, keepdims=True), self.get(p["indices"]).astype(int).reshape(-1, 3)
