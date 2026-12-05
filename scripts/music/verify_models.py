"""Check every downloaded weight file against the model hub's SHA-256 at the pinned revision.

    python -I scripts/music/verify_models.py

Reading the files end to end also pulls them into the OS file cache, which matters on a slow
or flaky disk: the model loader memory-maps them, and a read error under a memory map kills
the process (segmentation fault) instead of raising. Exits 1 on any mismatch.
"""
import hashlib
import importlib.util
import json
import sys
import urllib.request
from pathlib import Path

spec = importlib.util.spec_from_file_location("dl", Path(__file__).with_name("download_models.py"))
src = Path(__file__).with_name("download_models.py").read_text(encoding="utf-8")
ns = {}
exec(src.split("failed = 0")[0], ns)  # the pins and the hub constants, without running the download
HUB, CKPT, PINS = ns["HUB"], ns["CKPT"], ns["PINS"]

bad = 0
for repo, rev, sub in PINS:
    dest = CKPT / sub if sub else CKPT
    stack = [""]
    while stack:
        d = stack.pop()
        url = f"{HUB}/api/models/{repo}/tree/{rev}/{d}".rstrip("/")
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=60) as r:
            for e in json.load(r):
                if e["type"] == "directory":
                    stack.append(e["path"])
                    continue
                want = (e.get("lfs") or {}).get("oid")
                if not want:
                    continue
                f = dest / e["path"]
                h = hashlib.sha256()
                try:
                    with open(f, "rb") as fh:
                        while chunk := fh.read(1 << 24):
                            h.update(chunk)
                    ok = h.hexdigest() == want
                except OSError as err:
                    ok = False
                    print(f"[verify] READ ERROR {f}: {err}", flush=True)
                print(f"[verify] {'ok ' if ok else 'BAD'} {repo} {e['path']}", flush=True)
                bad += 0 if ok else 1
print("[verify] all files match" if not bad else f"[verify] {bad} files do not match: delete them and run download_models.py again", flush=True)
sys.exit(1 if bad else 0)
