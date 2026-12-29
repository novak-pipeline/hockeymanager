"""Copy team logos from an EHM logo megapack into a mod's logos/ folder.

Dev-only (gitignored output; we never ship real NHL marks - fictional DB only).

The pack (Steam workshop) is organized as clubs/{huge,large,small}/<League>/<Team>.png,
keyed by club NAME. We read the mod's database.json, collect every team-like
object (anything with both "name" and "abbreviation"), and copy the matching
huge PNG to mods/<mod>/logos/<sanitized-name>.png. The renderer resolves crests
by the same sanitization at run time, so no database changes are needed.

Usage:
  python scripts/dev/import_logos.py [pack_dir] [mod_dir] [--missing]

--missing leaves logos that are there alone. A club whose name in the database is not the pack's can be told apart in
the mod's own logo-aliases.json (git-ignored): {"<City Nickname>": "<League folder>/<file without .png>"}.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import unicodedata
from pathlib import Path

DEFAULT_PACK = Path(r"X:/SteamLibrary/steamapps/workshop/content/301120/1720743334")
DEFAULT_MOD = Path(__file__).resolve().parents[2] / "mods" / "nhl-ehm"

# NHL/AHL first so their versions win when a name exists in several leagues.
PRIORITY_LEAGUES = ["National Hockey League", "American Hockey League"]

# DB names ("City Nickname") -> the pack's real club branding.
ALIASES = {
    "Wilkes-Barre Penguins": "Wilkes-Barre/Scranton Penguins",
    "Cedar Park Stars": "Texas Stars",
    "Des Moines Wild": "Iowa Wild",
    "Winnipeg Moose": "Manitoba Moose",
    "Palm Desert Firebirds": "Coachella Valley Firebirds",
}


def sanitize(name: str) -> str:
    """Mirror of the renderer's logoIdFor(): keep [A-Za-z0-9._-], rest -> _."""
    return re.sub(r"[^A-Za-z0-9._-]", "_", name)[:60]


def loose(name: str) -> str:
    """Fuzzy key: lowercase alphanumerics only (St. Louis == St Louis)."""
    return re.sub(r"[^a-z0-9]", "", name.lower())


def fold(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)).lower().strip()


def shown(city: str, nickname: str) -> str:
    """The name the game shows, which is what it looks the logo up by. Mirror of clubDisplayName() in src/data/modSchema.ts."""
    c, n = city.strip(), nickname.strip()
    if not n or not c:
        return n or c
    fc, fn = fold(c), fold(n)
    if fc.endswith(" " + fn):
        return c
    if fc.replace("-", " ") == fn.replace("-", " ") or fn.startswith((fc + " ", fc + "-")) or fn.endswith(" " + fc):
        return n
    return f"{c} {n}"


def collect_team_names(node: object, out: dict[str, str]) -> None:
    if isinstance(node, dict):
        # Team-like objects carry city + nickname (full name = "Boston Bruins").
        if isinstance(node.get("city"), str) and isinstance(node.get("nickname"), str):
            out[f"{node['city']} {node['nickname']}"] = shown(node["city"], node["nickname"])
        for v in node.values():
            collect_team_names(v, out)
    elif isinstance(node, list):
        for v in node:
            collect_team_names(v, out)


def main() -> None:
    args = [a for a in sys.argv[1:] if a != "--missing"]
    missing_only = "--missing" in sys.argv
    pack = Path(args[0]) if args else DEFAULT_PACK
    mod = Path(args[1]) if len(args) > 1 else DEFAULT_MOD
    clubs = pack / "clubs" / "huge"
    if not clubs.is_dir():
        sys.exit(f"pack clubs/huge not found at {clubs}")
    db_path = mod / "database.json"
    if not db_path.is_file():
        sys.exit(f"mod database not found at {db_path}")

    names: dict[str, str] = {}
    collect_team_names(json.loads(db_path.read_text(encoding="utf-8")), names)
    print(f"{len(names)} team names in {db_path.name}")

    # Index the pack: loose-name -> png path. Priority leagues first;
    # first writer wins, so NHL/AHL versions beat minor-league name clashes.
    index: dict[str, Path] = {}
    league_dirs = [clubs / lg for lg in PRIORITY_LEAGUES if (clubs / lg).is_dir()]
    league_dirs += sorted(d for d in clubs.iterdir() if d.is_dir() and d.name not in PRIORITY_LEAGUES)
    for d in league_dirs:
        for png in d.glob("*.png"):
            index.setdefault(loose(png.stem), png)
    print(f"{len(index)} distinct club logos in pack")

    out_dir = mod / "logos"
    out_dir.mkdir(exist_ok=True)
    own_file = mod / "logo-aliases.json"
    own = json.loads(own_file.read_text(encoding="utf-8")) if own_file.is_file() else {}
    copied, missed = 0, []
    for name in sorted(names):
        if missing_only and (out_dir / f"{sanitize(names[name])}.png").is_file():
            continue
        src = clubs / f"{own[name]}.png" if name in own else index.get(loose(ALIASES.get(name, name)))
        if name in own and not src.is_file():
            sys.exit(f"no such logo in the pack: {src}")
        if src is None:
            missed.append(name)
            continue
        shutil.copyfile(src, out_dir / f"{sanitize(names[name])}.png")
        copied += 1
    print(f"copied {copied} logos -> {out_dir}")
    if missed:
        print(f"no logo found for {len(missed)}:")
        for n in missed:
            print(f"  - {n}")


if __name__ == "__main__":
    main()
