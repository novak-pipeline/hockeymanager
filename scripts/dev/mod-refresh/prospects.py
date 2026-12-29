"""Puts back the clubs and the young prospects the real-roster mod is missing. Run it after every refresh.

    python prospects.py <database.json in> <folder of the EHM export> <private list.json> <out folder> [facepack folder ...]

Writes <out folder>/database.json, plus faces.json and faces/ with only the pictures that are new. Nothing is
changed in place, and running it on its own output changes nothing.

What it does, in order:
 1. A club of our leagues that the database lacks comes back with its men, by the importer's own roster rule. Men
    of such a club who sit on an NHL club's farm without a contract go home to it.
 2. Every graded prospect of 15 to 18 (the top of his potential band reaches PROSPECT_CEILING) who has a club and is
    not in the database is added. His club, first match: the private list, his EHM club, the junior club that holds
    his contract or drafted him. A man with none of these is printed, not added: give him a line in the list.
 3. Ages follow the EHM calendar (season year minus birth year). A man under 15 cannot be held by the game: one on a
    farm list, aged up to 16, is taken out and printed as waiting.

The private list names real men, so it lives beside the database (git-ignored), never here:
    {"men": [{"man": "<faceId>", "club": "<club name as in clubs.xlsx>", "how": "public" | "own club" | "guess"}],
     "no picture": ["<faceId>"]}     men whose facepack file is not a portrait (an action shot, a caged helmet)
"""
import collections, difflib, json, os, re, shutil, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import import_ehm as im

YOUNGEST, OLDEST = 15, 18
EXPORT_YEAR = im.SEASON_YEAR           # the season the export describes; the database may be a later one


def born(key):
    m = re.search(r"_(\d+)_(\d+)_(\d{4})$", key or "")
    return (int(m[3]), int(m[2]), int(m[1])) if m else None


def words(name):
    return [w for w in re.split(r"[^a-z]+", im.norm(name).replace("'", "").replace("_", " ")) if w]


def same_man(a, b):
    """Two spellings of one man, given one birthday: the same surname and a like first name, or nearly the same letters."""
    a, b = words(a), words(b)
    if not a or not b:
        return False
    if a[-1] == b[-1] and (set(a[:-1]) & set(b[:-1]) or a[0][:3] == b[0][:3] or any(x.endswith(y) or y.endswith(x) for x in a[:-1] for y in b[:-1])):
        return True
    return difflib.SequenceMatcher(None, "".join(a), "".join(b)).ratio() >= 0.88


def read_export(folder):
    """Every player row of the export, streamed once, and the ceiling of each negative potential code."""
    import openpyxl
    ws = openpyxl.load_workbook(os.path.join(folder, "players_&_non-players.xlsx"), read_only=True, data_only=True)["Sheet1"]
    it = ws.iter_rows(values_only=True); next(it); im.detect_clause_columns(next(it))
    rows, tops = [], {}
    for r in it:
        if "player" not in str(r[im.C_JOB] or "").lower():
            continue
        rows.append(r)
        ca, pa = im.to_int(r[im.C_CA], 0), im.to_int(r[im.C_PA], 0)
        if pa < 0 and ca > tops.get(pa, 0):
            tops[pa] = ca
    im.NEG_PA_CEILINGS.update(tops)
    return rows


def main(src, export, private, out_dir, facepacks):
    db = json.load(open(src, encoding="utf-8"))
    season = int(db["meta"]["season"][:4])
    listed = json.load(open(private, encoding="utf-8")) if os.path.exists(private) else {}
    said = {m["man"]: m for m in listed.get("men", [])}
    x = lambda name: os.path.join(export, name)
    clubs = im.load_club_league_map(x("clubs.xlsx"))
    club_id = lambda info: f"ehm-{im.COMP_LEAGUES[info['league']].lower()}-{im.norm(info['name'])}"
    rows = {}
    for r in read_export(export):
        key = im.norm(f"{str(r[im.C_FIRST] or '').strip()}_{str(r[im.C_SECOND] or '').strip()}_{'_'.join(str(r[im.C_DOB] or '').split('.'))}")
        if born(key):
            rows.setdefault(key, r)

    comps = {c["name"]: c for c in db["competitions"]}
    team_of = {t["externalId"]: t for c in db["competitions"] for t in c["teams"]}
    ids, here, birthdays = set(), {}, collections.defaultdict(list)
    def remember(p, home, kind):
        ids.add(p["externalId"])
        if born(p.get("faceId")):
            here[p["faceId"]] = (p, home, kind)
            birthdays[born(p["faceId"])].append(p["faceId"])
    for c in db["conferences"]:
        for d in c["divisions"]:
            for t in d["teams"]:
                for p in t["players"]: remember(p, t, "nhl")
                for p in t.get("affiliate", {}).get("players", []): remember(p, t["affiliate"], "farm")
    for t in team_of.values():
        for p in t["players"]: remember(p, t, "club")
    before = len(here)

    def known(key):
        """The database's own record of this man, under this spelling or another."""
        if key in here:
            return here[key]
        for other in birthdays[born(key)]:
            if other not in rows and same_man(re.sub(r"[\d_]+$", "", key), here[other][0]["name"]):
                return here[other]
        return None

    fresh = []                                   # new men, for the history, the drafts and the faces
    def make(key):
        r = rows[key]
        p = im.player_from_row(r, min_age=YOUNGEST)
        p["age"] = min(45, season - born(key)[0])
        if "contract" in p:
            p["contract"]["years"] = max(1, p["contract"]["years"] - (season - EXPORT_YEAR))
            if p["age"] < OLDEST:
                del p["contract"]                # a junior's club deal is not a pro contract
        if p["externalId"] in ids:
            p["externalId"] += f"-{born(key)[2]}{born(key)[1]}"
        ids.add(p["externalId"])
        fresh.append(p)
        return p

    stuck = lambda rec: rec is not None and rec[2] == "farm" and not rec[0].get("contract")
    def fetch(key):
        """The man as he should stand at his junior club: off the farm if he is there, else new. None if he has a place."""
        rec = known(key)
        if rec is None:
            return make(key)
        if not stuck(rec):
            return None
        p, home, _ = rec
        home["players"].remove(p)
        moved.append(p)
        p["age"] = season - born(key)[0]
        if "attributes" not in p:                # the refresh made him from a draft list: give him his real body
            full = make(key)
            fresh.remove(full)
            keep = ("externalId", "faceId", "nhlDrafted", "nhlDraftEligible", "draftYear", "draftRound", "draftOverall", "draftClub", "careerHistory")
            full.update({k: p[k] for k in keep if k in p})
            p.clear(); p.update({k: v for k, v in full.items() if not k.startswith("_")})
            rebodied.append((key, p))
        return p
    moved, rebodied = [], []

    def settle(p, key, team):
        team["players"].append(p)
        rec = (p, team, "club")
        here[p["faceId"]] = here[key] = rec
        birthdays[born(key)].append(p["faceId"])

    # 1. the missing clubs
    by_club = collections.defaultdict(list)
    for key, r in rows.items():
        info = clubs.get(str(r[im.C_CLUB] or "").strip().lower())
        if info:
            by_club[club_id(info)].append((key, info))
    back, thin = [], []
    for cid, men in sorted(by_club.items()):
        info = men[0][1]
        if cid in team_of or info["league"] not in comps:
            continue
        free = []
        for key, _ in men:
            rec = known(key)
            if (rec is None or stuck(rec)) and season - born(key)[0] <= 45:
                q = im.player_from_row(rows[key], min_age=YOUNGEST)
                q["_key"], q["_home"] = key, rec is not None
                free.append(q)
        chosen = im.pick_comp_roster(free)
        if chosen is None:
            thin.append((info["league"], info["name"], len(men))); continue
        chosen += [q for q in free if q["_home"] and q not in chosen]       # nobody is left on a farm he never signed with
        team = im.comp_team(im.COMP_LEAGUES[info["league"]], info, [])
        team_of[cid] = team
        comps[info["league"]]["teams"].append(team)
        comps[info["league"]]["teams"].sort(key=lambda t: t["externalId"])
        for q in chosen:
            settle(fetch(q["_key"]), q["_key"], team)
        back.append((info["league"], info["name"], len(team["players"])))

    # 2. the prospects, and any other man on a farm he never signed with whose own club is ours
    rights = im.load_draft_history(x("draft_history.xlsx"), set(rows))
    def home_for(key):
        r = rows[key]
        for how, name in (("list", said.get(key, {}).get("club")), ("EHM club", r[im.C_CLUB]), ("rights", r[10]), ("rights", rights.get(key, {}).get("draftClub"))):
            info = clubs.get(str(name or "").strip().lower())
            if info and club_id(info) in team_of:
                return (said[key]["how"] if how == "list" else how), team_of[club_id(info)]
        return None, None
    placed, homeless, waiting = [], [], []
    for key, r in rows.items():
        age, rec = season - born(key)[0], known(key)
        if age < YOUNGEST:
            if rec and rec[2] == "farm":
                rec[1]["players"].remove(rec[0]); waiting.append(rec[0]["name"])
            continue
        if rec is not None and not stuck(rec):
            continue
        club = str(r[im.C_CLUB] or "").strip()
        if rec is None:
            if age > OLDEST or club in ("", "[None]"):
                continue                         # EHM's invented men have no club
            q = im.player_from_row(r, min_age=YOUNGEST)
            if (q.get("potentialRange") or [0, q["potential"]])[1] < im.PROSPECT_CEILING:
                continue
        elif club.lower() not in clubs and (age > OLDEST or rec[0].get("nhlDrafted")):
            continue
        how, team = home_for(key)
        if team is None:
            homeless.append(f"{key} ({club})" + (", stays on his farm" if rec else "")); continue
        settle(fetch(key), key, team)
        placed.append((how, age))

    # 3. what the importer adds from the other sheets
    keys = {p["_key"] for p in fresh} | {key for key, _ in rebodied}
    hist = im.find_career_history(x("players_&_non-players.xlsx"))
    career = im.load_career_history(hist, keys) if hist else {}
    index = {}
    for d in facepacks:
        for f in os.listdir(d):
            if f.lower().endswith(".png"):
                index[im.norm(f[:-4])] = os.path.join(d, f)
    faces_file = os.path.join(os.path.dirname(os.path.abspath(src)), "faces.json")
    faces = json.load(open(faces_file, encoding="utf-8")) if os.path.exists(faces_file) else {}
    os.makedirs(os.path.join(out_dir, "faces"), exist_ok=True)
    pictures = 0
    for key, p in rebodied:
        if key in career: p.setdefault("careerHistory", career[key])
    for p in fresh:
        key = p["_key"]
        if key in career: p["careerHistory"] = career[key]
        if key in rights: p.update(rights[key])
        if key in index and key not in faces and key not in listed.get("no picture", []):
            shutil.copyfile(index[key], os.path.join(out_dir, "faces", key + ".png"))
            faces[key] = key + ".png"; pictures += 1
        for k in [k for k in p if k.startswith("_")]: del p[k]
    json.dump(db, open(os.path.join(out_dir, "database.json"), "w", encoding="utf-8"), ensure_ascii=False)
    json.dump(faces, open(os.path.join(out_dir, "faces.json"), "w", encoding="utf-8"), ensure_ascii=False)

    print(f"{before} men before, {before + len(fresh) - len(waiting)} after: {len(fresh)} new, {len(moved)} moved off a farm ({len(rebodied)} of them given their full EHM record), {pictures} with a picture from the facepacks")
    print(f"clubs back: {len(back)}"); [print("  ", *b) for b in back]
    print(f"clubs still too thin to ice a side: {len(thin)}"); [print("  ", *b) for b in thin]
    print("prospects placed by source and age:"); [print("  ", *k, n) for k, n in sorted(collections.Counter(placed).items())]
    print(f"waiting, under {YOUNGEST}: {waiting}")
    print(f"no club found, give each a line in the private list: {len(homeless)}"); [print("  ", h) for h in homeless]


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(*sys.argv[1:5], sys.argv[5:])
