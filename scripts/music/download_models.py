"""Fetch the ACE-Step 1.5 weights at PINNED revisions into the lab checkout. See docs/SOUNDTRACK.md.

    python -I scripts/music/download_models.py

Plain HTTPS from the official model hub (huggingface.co/ACE-Step/...), no token and no account:
the repos are public and ungated (licence evidence in the doc). ~24 GB in all. Re-running
resumes partial files and skips complete ones; bump a pin only together with the doc's licence
table. Needs curl on PATH; standard library otherwise.
"""
import json
import os
import subprocess
import sys
import urllib.request
from pathlib import Path

CKPT = Path(os.environ.get("MUSIC_LAB", "K:/music-lab")) / "ACE-Step-1.5" / "checkpoints"
HUB = "https://huggingface.co"

# (repo id, pinned revision, sub-folder of checkpoints or None for its root)
PINS = [
    # VAE + text encoder + 1.7B planner LM + the 2B turbo DiT
    ("ACE-Step/Ace-Step1.5", "19671f406d603126926c1b7e2adc169acbcade22", None),
    # the 4B turbo DiT the soundtrack is generated with
    ("ACE-Step/acestep-v15-xl-turbo", "d4a0b288b83ebb7e25a8c0b32c573c22e134e8ee", "acestep-v15-xl-turbo"),
]


def tree(repo, rev):
    """Every file in the repo at that revision: [(path, size)]."""
    out, stack = [], [""]
    while stack:
        sub = stack.pop()
        url = f"{HUB}/api/models/{repo}/tree/{rev}/{sub}".rstrip("/")
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "curl/8"}), timeout=60) as r:
            for e in json.load(r):
                if e["type"] == "directory":
                    stack.append(e["path"])
                else:
                    out.append((e["path"], int((e.get("lfs") or {}).get("size") or e["size"])))
    return sorted(out)


failed = 0
for repo, rev, sub in PINS:
    dest = CKPT / sub if sub else CKPT
    files = tree(repo, rev)
    total = sum(s for _, s in files)
    print(f"[download] {repo}@{rev[:10]}: {len(files)} files, {total / 1e9:.1f} GB -> {dest}", flush=True)
    for path, size in files:
        if path.startswith(".git"):
            continue
        out = dest / path
        if out.exists() and out.stat().st_size == size:
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        url = f"{HUB}/{repo}/resolve/{rev}/{path}"
        print(f"[download]   {path} ({size / 1e6:.0f} MB)", flush=True)
        rc = subprocess.run(["curl", "-sS", "-L", "--fail", "--retry", "5", "-C", "-", "-o", str(out), url]).returncode
        if rc != 0 or out.stat().st_size != size:
            print(f"[download]   FAILED {path} (curl {rc})", flush=True)
            failed += 1
print("[download] done" if not failed else f"[download] {failed} files failed; run again", flush=True)
sys.exit(1 if failed else 0)
