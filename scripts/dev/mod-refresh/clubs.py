"""Puts staff, NHL drafts and NHL rights back where the EHM export has them. Run it after prospects.py.

    python clubs.py <database.json in> <folder of the EHM export> <out database.json>

Changes nothing in place, invents nobody, and running it on its own output changes nothing. It names no real man:
all names come from the two files.

 1. Staff. An NHL club keeps the men the export has at that club, plus every man put there by hand (one the export
    does not have there, or has with another rating); a man the export has at some other club leaves the list. Farms
    and the clubs of the other leagues get their own staff. The chairman is listed before a hired president, because
    the game takes the first one as the owner.
 2. Drafts. The export's sheet mixes the junior leagues' drafts with the NHL's. Only the NHL's stays on a man.
 3. Rights. `rightsClub` says who holds an unsigned man's NHL rights, "" for nobody. Without it the game gives them to
    the club that drafted him, whatever came after. Written only where the export knows; a man drafted since is left
    to his draft club. So is a man of under UFA_AGE who was with an NHL club's system in the export.
"""
import collections, json, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import import_ehm as im

UFA_AGE = 27
NHL_ORG = ("National Hockey League", "American Hockey League")


def sheet(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    yield from wb.active.iter_rows(values_only=True)
    wb.close()


def man_key(first, last, dob):
    parts = str(dob or "").split(".")
    return im.norm(f"{str(first or '').strip()}_{str(last or '').strip()}_{'_'.join(parts)}") if len(parts) == 3 else None


def strip(s):
    return {k: v for k, v in s.items() if k != "faceId"}


def main(src, export, out):
    db = json.load(open(src, encoding="utf-8"))
    x = lambda name: os.path.join(export, name)
    club_map, divisions = im.load_club_league_map(x("clubs.xlsx")), im.load_club_divisions(x("clubs.xlsx"))
    faces_file = os.path.join(os.path.dirname(os.path.abspath(src)), "faces.json")
    faces = json.load(open(faces_file, encoding="utf-8")) if os.path.exists(faces_file) else {}

    # One pass over the big sheet: the staff by club, and which league each player was in.
    lists, all_staff, league_of = {}, collections.defaultdict(list), {}
    outside, count, seen = collections.Counter(), collections.Counter(), set()
    for r in sheet(x("players_&_non-players.xlsx")):
        job = str(r[im.C_JOB] or "").lower()
        if "player" in job:
            league_of[man_key(r[im.C_FIRST], r[im.C_SECOND], r[im.C_DOB])] = str(r[im.C_LEAGUE] or "").strip()
            continue
        made = im.staff_from_row(r)
        if not made:
            continue
        s, face = made
        home = im.staff_home(r[im.C_CLUB], divisions, club_map)
        if home and home[0] == "club":
            home = ("club", f"ehm-{im.COMP_LEAGUES[home[1]['league']].lower()}-{im.norm(home[1]['name'])}")
        all_staff[s["name"]].append((s, home, str(r[im.C_CLUB] or "").strip()))
        if home and face and (home, face, s["role"]) in seen:
            count["entered twice at one club in the export, kept once"] += 1
            continue
        seen.add((home, face, s["role"]))
        if home:
            shown = {**s, **({"faceId": face} if face in faces else {})}
            lists.setdefault(home, []).append((0 if "chairman" in job else 1, shown))

    placed_by_hand = set()                 # men the hand-made list moved to an NHL club: gone from their old one
    nhl = [t for c in db["conferences"] for d in c["divisions"] for t in d["teams"]]
    in_game = {("club", t["externalId"]) for c in db["competitions"] for t in c["teams"]} | {("farm", t["abbreviation"]) for t in nhl if t.get("affiliate")}
    for t in nhl:
        here, kept = ("nhl", t["nickname"]), []
        for s in t.get("staff", []):
            same = [(h, club) for e, h, club in all_staff[s["name"]] if strip(e) == strip(s)]
            if any(h == here for h, _ in same):
                kept.append(s); continue
            if same:
                h, club = same[0]
                # Already moved by an earlier run, or on its way: his own club's list has him.
                count["left an NHL list for his own club" if h in in_game else "left an NHL list, his club is not in the game"] += 1
                if h not in in_game: outside[divisions.get(club.lower(), "no club")] += 1
                continue
            placed_by_hand.add(s["name"]); count["put there by hand, kept"] += 1
            kept.append(s)
        chair = {s["name"] for order, s in lists.get(here, []) if order == 0}
        kept.sort(key=lambda s: 0 if s["role"] != "owner" or s["name"] in chair else 1)
        t["staff"] = kept
        count["on NHL lists"] += len(kept)
        names = {s["name"] for s in kept}
        count["in the export at an NHL club, taken off by hand"] += sum(s["name"] not in names for _, s in lists.get(here, []))

    def give(team, home, label):
        men = [s for _, s in sorted(lists.get(home, []), key=lambda p: p[0]) if s["name"] not in placed_by_hand]
        team.pop("staff", None)
        if men:
            team["staff"] = men
            count[f"on {label} lists"] += len(men); count[f"{label}s with staff"] += 1
        else:
            count[f"{label}s without any"] += 1
    for t in nhl:
        if t.get("affiliate"):
            give(t["affiliate"], ("farm", t["abbreviation"]), "farm")
    for c in db["competitions"]:
        for t in c["teams"]:
            give(t, ("club", t["externalId"]), "other club")

    # Drafts and rights.
    drafts = {}
    for r in sheet(x("draft_history.xlsx")):
        k = man_key(r[6], r[7], r[8])
        if k and str(r[1]).strip() == "NHL Entry Draft":
            drafts.setdefault(k, (im.to_int(r[2], 0), im.to_int(r[3], 0), im.to_int(r[4], 0), im.our_name(r[5])))
    holder = {man_key(r[1], r[2], r[3]): im.our_name(r[5]) for r in sheet(x("player_rights.xlsx")) if r[4] == "National Hockey League"}
    fields = ("draftYear", "draftRound", "draftOverall", "draftClub")
    our_clubs = {f"{t['city']} {t['nickname']}": t["abbreviation"] for t in nhl}
    holds = collections.Counter()

    def tidy(p, unsigned):
        k = p.get("faceId")
        if "draftClub" in p:
            p["draftClub"] = im.our_name(p["draftClub"])
        if p.get("nhlDrafted"):
            if p.get("draftYear") is None and k in drafts:
                p.update(zip(fields, drafts[k])); count["NHL draft added"] += 1
        elif any(f in p for f in fields):
            for f in fields: p.pop(f, None)
            count["junior league's draft taken off"] += 1
        p.pop("rightsClub", None)
        if not unsigned or not p.get("nhlDrafted"):
            return
        club, by = p.get("draftClub") or "", None
        if (p.get("draftYear") or 0) <= im.SEASON_YEAR and k in league_of:
            if k in holder: by = holder[k]
            elif league_of[k] not in NHL_ORG or p["age"] >= UFA_AGE: by = ""
        now = club if club in our_clubs or club in our_clubs.values() else ""
        if by is not None and by != now:
            p["rightsClub"] = by
            count["rights: " + ("lapsed long ago" if not by else "held by another club than his draft club" if now else "were held by nobody, now by their club")] += 1
        end = now if by is None else by
        if end: holds[our_clubs.get(end, end)] += 1

    for t in nhl:
        for p in t["players"]: tidy(p, False)
        for p in (t.get("affiliate") or {}).get("players", []): tidy(p, False)
    for c in db["competitions"]:
        for t in c["teams"]:
            for p in t["players"]: tidy(p, True)

    json.dump(db, open(out, "w", encoding="utf-8"), ensure_ascii=False)
    for k, v in sorted(count.items()): print(f"{v:6}  {k}")
    print("left out, by the league of his club:", dict(outside.most_common(12)))
    print("NHL staff per club:", {t["abbreviation"]: len(t["staff"]) for t in nhl})
    print("unsigned rights per club:", dict(holds.most_common()))


if __name__ == "__main__":
    sys.exit("usage: python clubs.py <database.json in> <EHM export folder> <out database.json>") if len(sys.argv) != 4 else main(*sys.argv[1:])
