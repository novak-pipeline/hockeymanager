"""Real names on the store's screens: python scripts/release/store/real-names.py <real roster database.json> <folder with the shots' .txt> ["Extra Name" ...]"""
import glob
import json
import os
import re
import sys

real = set()


def walk(o):
    if isinstance(o, dict):
        for n in (o.get("name"), f"{o.get('firstName')} {o.get('lastName')}"):
            if isinstance(n, str) and " " in n:
                real.add(n.lower())
        for v in o.values():
            walk(v)
    elif isinstance(o, list):
        for v in o:
            walk(v)


walk(json.load(open(sys.argv[1], encoding="utf-8")))
pages = {os.path.basename(p): open(p, encoding="utf-8").read() for p in sorted(glob.glob(sys.argv[2] + "/*.txt"))}
pages["(given names)"] = "\n".join(sys.argv[3:])
bad = 0
for page, text in pages.items():
    words = re.findall(r"[^\W\d_][\w'’.-]*", text.lower())
    hit = {" ".join(words[i:i + k]) for k in (2, 3) for i in range(len(words))} & real
    bad += len(hit)
    print(f"{page}: {', '.join(sorted(hit)) or 'none'}")
print(len(real), "real names;", bad, "found")
sys.exit(bad > 0)
