#!/usr/bin/env python3
"""
DEV-ONLY EHM roster importer.

Reads an EHM "Players and non-players" .xlsx export, filters to the 32 NHL
clubs AND their 32 AHL affiliates, and emits a fictional-DB-shaped mod our
loader understands:

    mods/nhl-ehm/database.json   - ModDatabase (real names/teams/positions)
    mods/nhl-ehm/faces.json      - faceId -> relative faces/<faceId>.png path

Nothing here is committed (mods/ is gitignored). The shipped game stays
fictional; this is only to make local review familiar.

Non-player staff (coaches, scouts, GMs, owners) are collected per NHL club and
emitted as ModTeam.staff[]. The loader builds a real TeamStaff from these
entries, filling missing roles with generated staff. EHM job strings map to our
staff roles as follows:
  "Head Coach"      -> headCoach
  "Assistant Coach" -> assistantCoach
  "General Manager" -> assistantGM   (treated as the GM/decision-maker)
  "Assistant GM"    -> assistantGM
  "Scout"           -> scout
  "Owner"           -> owner
  "Physio"          -> physio
  "Fitness Coach"   -> physio
Rows whose job is "Player" are collected as today; all other job strings that
don't match above are skipped. Staff faces are resolved from the facepack dirs
the same way as player faces (same norm(first_last_dob) key).

AHL affiliates:
  Each NHL ModTeam now carries an optional `affiliate` field (ModAffiliate) with
  the AHL club's city/nickname/abbreviation/colors and its player roster. Players
  whose ClubPlaying matches a known AHL club are routed to that parent's affiliate.
  Only the real AHL players we match are emitted (an affiliate may be thin or
  empty); the game's mod loader tops every affiliate up to valid roster minimums
  with synthesised depth fillers, so we never duplicate an NHL player onto two
  teams.

AHL->NHL parent map (32 affiliates):
  Toronto Marlies     -> TOR    Laval Rocket          -> MTL
  Hershey Bears       -> WSH    Providence Bruins     -> BOS
  Rochester Americans -> BUF    Grand Rapids Griffins -> DET
  Charlotte Checkers  -> FLA    Belleville Senators   -> OTT
  Syracuse Crunch     -> TBL    Cleveland Monsters    -> CBJ
  Utica Comets        -> NJD    Bridgeport Islanders  -> NYI
  Hartford Wolf Pack  -> NYR    Lehigh Valley Phantoms-> PHI
  W-B/Scranton Pens   -> PIT    Rockford IceHogs      -> CHI
  Colorado Eagles     -> COL    Texas Stars           -> DAL
  Iowa Wild           -> MIN    Milwaukee Admirals    -> NSH
  Springfield T-Birds -> STL    Tucson Roadrunners    -> UTA
  Manitoba Moose      -> WPG    San Diego Gulls       -> ANA
  Calgary Wranglers   -> CGY    Bakersfield Condors   -> EDM
  Ontario Reign       -> LAK    San Jose Barracuda    -> SJS
  Coachella Valley    -> SEA    Abbotsford Canucks    -> VAN
  Henderson Silver K. -> VGK    Capitals AHL*         -> WSH (fallback)

* WSH has Hershey Bears as its primary affiliate.

Usage:
    py scripts/dev/import_ehm.py <export.xlsx> <out_dir> [facepack_dir ...]
"""
import sys, os, io, json, re, unicodedata, glob, shutil, zlib

# ── Season the export describes, and the real NHL salary ceiling for it. ─────
# Bump BOTH when refreshing the database for a new season; the second is not
# cosmetic — the loader prices every club's cap room against it.
#   2025-26 $95.5M · 2026-27 $104.0M · 2027-28 $113.5M (announced ladder)
DB_SEASON = "2026-27"
DB_SALARY_CAP = 104_000_000


# Column indices (0-based) for the full "Players and non-players" EHM export
# (two header rows: section markers on row 0, field names on row 1; data row 2+).
# Mapped against mods/spreadsheet exports/players_&_non-players.xlsx (133 cols).
C_FIRST, C_SECOND, C_DOB, C_NATION = 1, 2, 3, 4
C_JOB = 9           # "Job For Club" — "Player" for players
C_CLUB = 12         # "Club Playing" — current club (routes AHL/loan players correctly)
C_LEAGUE = 13       # "League Playing" — tells an NHL club from a junior club that shares its nickname
C_CA, C_PA = 39, 40
C_GOALIE, C_LD, C_RD, C_LW, C_C, C_RW = 44, 45, 46, 47, 48, 49
C_HAND = 53
C_EXPIRES = 15      # "Contract Expires Club", e.g. "30.6.2027"
C_WAGE = 16         # "Estimated Wage" = annual salary (accurate, e.g. 8700000)
C_ROLE = 52         # "Role", e.g. "Centre: Playmaker", "Defenceman: Defensive"
C_BIRTHTOWN = 7     # "Birth Town", e.g. "cole harbour:ns:can"
C_FAV_NUM, C_SQUAD_NUM = 54, 55   # favourite / squad jersey number
# FM-style personality (each 1-20), maps 1:1 onto our Personality scale.
C_AMBITION, C_DETERMINATION, C_LOYALTY, C_PROFESSIONALISM, C_TEMPERAMENT = 32, 33, 34, 36, 38
C_ADAPTABILITY, C_PRESSURE, C_SPORTSMANSHIP = 31, 35, 37
C_INTL_APPS, C_INTL_GOALS, C_INTL_ASSISTS, C_STANLEY_CUPS = 23, 24, 25, 27
C_HOME_REP, C_CURRENT_REP, C_WORLD_REP = 41, 42, 43
C_JUNIOR_PREF = 59
C_NHL_DRAFT_ELIGIBLE, C_NHL_DRAFTED = 29, 30

# #185: trade-protection clause columns aren't at a stable index across export
# versions (many exports omit them entirely), so we auto-detect them from the
# field-name header row. None => the export carries no clause data and the game
# synthesises a realistic veteran-only fallback instead.
CLAUSE_NTC_COL = None
CLAUSE_NMC_COL = None

def detect_clause_columns(header):
    """Scan the field-name header for no-trade / no-movement clause columns."""
    global CLAUSE_NTC_COL, CLAUSE_NMC_COL
    for i, name in enumerate(header or ()):
        n = str(name or "").strip().lower()
        if CLAUSE_NTC_COL is None and ("no trade" in n or "no-trade" in n or n in ("ntc", "no trade clause")):
            CLAUSE_NTC_COL = i
        if CLAUSE_NMC_COL is None and ("no movement" in n or "no-movement" in n or "no move" in n or n in ("nmc", "no movement clause")):
            CLAUSE_NMC_COL = i

def clause_truthy(v):
    s = str(v if v is not None else "").strip().lower()
    return s in ("1", "yes", "true", "y", "t", "on") or s.startswith("yes")

# Physical sizes + the full 1-20 attribute columns (EHM scale). Mapped to our
# 1-99 RawAttributes so imported players start out exactly as the DB describes.
C_HEIGHT_CM, C_WEIGHT_KG = 57, 58
C_AGGRESSION, C_ANTICIPATION, C_BRAVERY, C_CONSISTENCY, C_DECISIONS = 60, 61, 62, 63, 64
C_DIRTINESS, C_FLAIR, C_IMPORTANT, C_LEADERSHIP, C_MORALE = 65, 66, 67, 68, 69
C_PASS_TENDENCY, C_TEAMWORK, C_CREATIVITY, C_WORKRATE = 70, 71, 72, 73
C_ACCELERATION, C_AGILITY, C_BALANCE, C_FIGHTING, C_HITTING = 74, 75, 76, 77, 78
C_INJURY_PRONE, C_NAT_FITNESS, C_PACE, C_STAMINA, C_STRENGTH = 79, 80, 81, 82, 83
C_AGITATION, C_CHECKING, C_DEFLECTIONS, C_DEKING, C_FACEOFFS = 84, 85, 86, 87, 88
C_MOVEMENT, C_ONEONONE, C_PASSING, C_POKECHECK, C_POSITIONING = 89, 90, 91, 92, 93
C_SLAPSHOT, C_STICKHANDLING, C_VERSATILITY, C_WRISTSHOT = 94, 95, 96, 97
C_BLOCKER, C_GLOVE, C_REBOUNDS, C_RECOVERY, C_REFLEXES = 98, 99, 100, 101, 102

# Non-player (staff) columns — coaches/scouts/GMs/owners use THESE, not the
# player CA/attribute columns (which are blank for staff).
C_NP_CA = 103            # non-player Current Ability
C_JUDGEMENT, C_JUDGING_POT = 120, 121   # judging ability / potential (1-20)
C_COACH_G, C_COACH_D, C_COACH_F = 116, 117, 118   # coaching goalies/def/fwd
C_COACH_TECH, C_TACTICS_KNOW = 119, 122
C_PHYSIO_SKILL = 123

SEASON_YEAR = 2025

# nickname -> (city, abbr, conference, division, primary, secondary)
NHL = {
    "Bruins": ("Boston", "BOS", "Eastern", "Atlantic", "#FFB81C", "#000000"),
    "Sabres": ("Buffalo", "BUF", "Eastern", "Atlantic", "#003087", "#FFB81C"),
    "Red Wings": ("Detroit", "DET", "Eastern", "Atlantic", "#CE1126", "#FFFFFF"),
    "Panthers": ("Florida", "FLA", "Eastern", "Atlantic", "#041E42", "#C8102E"),
    "Canadiens": ("Montreal", "MTL", "Eastern", "Atlantic", "#AF1E2D", "#192168"),
    "Senators": ("Ottawa", "OTT", "Eastern", "Atlantic", "#C8102E", "#000000"),
    "Lightning": ("Tampa Bay", "TBL", "Eastern", "Atlantic", "#002868", "#FFFFFF"),
    "Maple Leafs": ("Toronto", "TOR", "Eastern", "Atlantic", "#00205B", "#FFFFFF"),
    "Hurricanes": ("Carolina", "CAR", "Eastern", "Metropolitan", "#CC0000", "#000000"),
    "Blue Jackets": ("Columbus", "CBJ", "Eastern", "Metropolitan", "#002654", "#CE1126"),
    "Devils": ("New Jersey", "NJD", "Eastern", "Metropolitan", "#CE1126", "#000000"),
    "Islanders": ("New York", "NYI", "Eastern", "Metropolitan", "#00539B", "#F47D30"),
    "Rangers": ("New York", "NYR", "Eastern", "Metropolitan", "#0038A8", "#CE1126"),
    "Flyers": ("Philadelphia", "PHI", "Eastern", "Metropolitan", "#F74902", "#000000"),
    "Penguins": ("Pittsburgh", "PIT", "Eastern", "Metropolitan", "#FCB514", "#000000"),
    "Capitals": ("Washington", "WSH", "Eastern", "Metropolitan", "#C8102E", "#041E42"),
    "Blackhawks": ("Chicago", "CHI", "Western", "Central", "#CF0A2C", "#000000"),
    "Avalanche": ("Colorado", "COL", "Western", "Central", "#6F263D", "#236192"),
    "Stars": ("Dallas", "DAL", "Western", "Central", "#006847", "#000000"),
    "Wild": ("Minnesota", "MIN", "Western", "Central", "#154734", "#A6192E"),
    "Predators": ("Nashville", "NSH", "Western", "Central", "#FFB81C", "#041E42"),
    "Blues": ("St. Louis", "STL", "Western", "Central", "#002F87", "#FCB514"),
    "Mammoth": ("Utah", "UTA", "Western", "Central", "#69BE28", "#010101"),
    "Jets": ("Winnipeg", "WPG", "Western", "Central", "#041E42", "#004C97"),
    "Ducks": ("Anaheim", "ANA", "Western", "Pacific", "#F47A38", "#B09862"),
    "Flames": ("Calgary", "CGY", "Western", "Pacific", "#C8102E", "#F1BE48"),
    "Oilers": ("Edmonton", "EDM", "Western", "Pacific", "#FF4C00", "#041E42"),
    "Kings": ("Los Angeles", "LAK", "Western", "Pacific", "#111111", "#A2AAAD"),
    "Sharks": ("San Jose", "SJS", "Western", "Pacific", "#006D75", "#000000"),
    "Kraken": ("Seattle", "SEA", "Western", "Pacific", "#001628", "#99D9D9"),
    "Canucks": ("Vancouver", "VAN", "Western", "Pacific", "#00205B", "#00843D"),
    "Golden Knights": ("Vegas", "VGK", "Western", "Pacific", "#B4975A", "#333F42"),
}

# AHL club nickname keywords -> (parent NHL abbreviation, city, full nickname,
#                                 abbreviation, primary, secondary)
# Keyword matching: if any word in this key appears in ClubPlaying (case-insensitive).
AHL_CLUBS = {
    "Marlies":       ("TOR", "Toronto",              "Marlies",       "TOR", "#003E7E", "#FFFFFF"),
    "Rocket":        ("MTL", "Laval",                "Rocket",        "LAV", "#AF1E2D", "#192168"),
    "Hershey":       ("WSH", "Hershey",              "Bears",         "HER", "#862633", "#C0A96A"),
    "Providence":    ("BOS", "Providence",           "Bruins",        "PRO", "#FFB81C", "#000000"),
    "Rochester":     ("BUF", "Rochester",            "Americans",     "ROC", "#003087", "#FFB81C"),
    "Grand Rapids":  ("DET", "Grand Rapids",         "Griffins",      "GRR", "#CE1126", "#FFFFFF"),
    "Charlotte":     ("FLA", "Charlotte",            "Checkers",      "CLT", "#041E42", "#C8102E"),
    "Belleville":    ("OTT", "Belleville",           "Senators",      "BEL", "#C8102E", "#000000"),
    "Syracuse":      ("TBL", "Syracuse",             "Crunch",        "SYR", "#002868", "#FFFFFF"),
    "Cleveland":     ("CBJ", "Cleveland",            "Monsters",      "CLE", "#002654", "#CE1126"),
    "Utica":         ("NJD", "Utica",                "Comets",        "UTI", "#CE1126", "#000000"),
    "Bridgeport":    ("NYI", "Bridgeport",           "Islanders",     "BRI", "#00539B", "#F47D30"),
    "Hartford":      ("NYR", "Hartford",             "Wolf Pack",     "HAR", "#0038A8", "#CE1126"),
    "Lehigh":        ("PHI", "Lehigh Valley",        "Phantoms",      "LHV", "#F74902", "#000000"),
    "Wilkes":        ("PIT", "Wilkes-Barre",         "Penguins",      "WBS", "#FCB514", "#000000"),
    "Rockford":      ("CHI", "Rockford",             "IceHogs",       "RFD", "#CF0A2C", "#000000"),
    "Colorado Eagles": ("COL", "Colorado",           "Eagles",        "COE", "#6F263D", "#236192"),
    "Texas":         ("DAL", "Cedar Park",           "Stars",         "TEX", "#006847", "#000000"),
    "Iowa":          ("MIN", "Des Moines",           "Wild",          "IOW", "#154734", "#A6192E"),
    "Milwaukee":     ("NSH", "Milwaukee",            "Admirals",      "MIL", "#FFB81C", "#041E42"),
    "Springfield":   ("STL", "Springfield",          "Thunderbirds",  "SPR", "#002F87", "#FCB514"),
    "Tucson":        ("UTA", "Tucson",               "Roadrunners",   "TUC", "#69BE28", "#010101"),
    "Manitoba":      ("WPG", "Winnipeg",             "Moose",         "MAN", "#041E42", "#004C97"),
    "San Diego":     ("ANA", "San Diego",            "Gulls",         "SDG", "#F47A38", "#B09862"),
    "Wranglers":     ("CGY", "Calgary",              "Wranglers",     "CGW", "#C8102E", "#F1BE48"),
    "Bakersfield":   ("EDM", "Bakersfield",          "Condors",       "BAK", "#FF4C00", "#041E42"),
    "Ontario":       ("LAK", "Ontario",              "Reign",         "ONT", "#111111", "#A2AAAD"),
    "Barracuda":     ("SJS", "San Jose",             "Barracuda",     "SJB", "#006D75", "#000000"),
    "Coachella":     ("SEA", "Palm Desert",          "Firebirds",     "CVF", "#001628", "#99D9D9"),
    "Abbotsford":    ("VAN", "Abbotsford",           "Canucks",       "ABB", "#00205B", "#00843D"),
    "Henderson":     ("VGK", "Henderson",            "Silver Knights","HEN", "#B4975A", "#333F42"),
}

def norm(s):
    """Lowercase, strip accents, spaces->underscores — for face matching."""
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode("ascii")
    return s.lower().replace(" ", "_").strip()

def match_nhl_club(club):
    """Return the NHL nickname key if the club string matches an NHL team."""
    if not club or club == "[None]":
        return None
    for nick in NHL:
        if nick.lower() in str(club).lower():
            return nick
    return None

def match_ahl_club(club):
    """Return the AHL keyword key if the club string matches a known AHL affiliate."""
    if not club or club == "[None]":
        return None
    club_lower = str(club).lower()
    for keyword in AHL_CLUBS:
        # Multi-word keywords (e.g. "Grand Rapids", "San Diego") need all words present.
        if all(word.lower() in club_lower for word in keyword.split()):
            return keyword
    return None

PRO_LEAGUES = ("", "[None]", "National Hockey League", "American Hockey League")


def route_club(club, league, club_league_map):
    """Where a man at this club belongs: (nhl nickname, ahl keyword, competition club), at most one of them set.

    The NHL and AHL matches look for a nickname inside the club name, and many junior, college and European
    clubs share one, so a club of our own leagues is recognised by its full name first, and the nickname only
    counts for a man whose league is the NHL or the AHL (or not given).
    """
    info = club_league_map.get(str(club or "").strip().lower())
    if info is not None:
        return None, None, info
    if str(league or "").strip() not in PRO_LEAGUES:
        return None, None, None
    # AHL first: many AHL club names contain an NHL nickname ("Providence Bruins").
    ahl_kw = match_ahl_club(club)
    return (None, ahl_kw, None) if ahl_kw else (match_nhl_club(club), None, None)


def map_role(role_str, pos):
    """Map an EHM role string (e.g. 'Centre: Playmaker') to our PlayerRole."""
    s = str(role_str or "").lower()
    if pos == "G":
        return "starter"
    if pos == "D":
        if "offensive" in s or "puck" in s or "two" in s:
            return "offensiveD"
        if "stay" in s:
            return "stayAtHomeD"
        return "shutdownD"  # "Defensive", "All around", default
    # Forwards.
    if "playmaker" in s:
        return "playmaker"
    if "sniper" in s or "goal" in s or "scorer" in s:
        return "sniper"
    if "power" in s:
        return "powerForward"
    if "enforcer" in s or "fighter" in s:
        return "enforcer"
    return "twoWay"  # "Two-way", "Defensive", "Grinder", "All around", default

def contract_from_row(row):
    """Build {salary, years[, noTradeClause, noMovementClause]} from the EHM
    wage + contract-expiry columns, plus any real clause columns found."""
    salary = to_int(row[C_WAGE], 0)
    if salary <= 0:
        return None
    parts = str(row[C_EXPIRES] or "").split(".")
    exp_year = to_int(parts[2]) if len(parts) == 3 else 0
    # Floor at 0, not 1: a contract already expired in the DB means the player
    # reaches free agency at the game's opening summer (accurate day-one UFAs
    # for exports that carry them; the post-frenzy Pivot rosters have none).
    years = clamp(exp_year - SEASON_YEAR, 0, 8) if exp_year else 2
    out = {"salary": salary, "years": years}
    # #185: carry real trade protection from the DB when the export has it.
    if CLAUSE_NTC_COL is not None:
        out["noTradeClause"] = clause_truthy(row[CLAUSE_NTC_COL])
    if CLAUSE_NMC_COL is not None:
        out["noMovementClause"] = clause_truthy(row[CLAUSE_NMC_COL])
    return out

def personality_from_row(row):
    """EHM personality columns (1-20) -> our Personality (same 1-20 scale)."""
    def p(col):
        return clamp(to_int(row[col], 10), 1, 20)
    return {
        "ambition": p(C_AMBITION),
        "professionalism": p(C_PROFESSIONALISM),
        "loyalty": p(C_LOYALTY),
        "temperament": p(C_TEMPERAMENT),
        "determination": p(C_DETERMINATION),
    }

def extended_fields_from_row(row):
    """Build the extended EHM-sourced fields for a player dict.
    Only emits keys that are meaningful (non-zero / non-empty).
    All returned keys are optional; absence is always a valid fallback."""
    out = {}

    # Gameplay attrs (EHM 1-20 -> our 1-99 via s20)
    for key, col in [
        ("leadership",    C_LEADERSHIP),
        ("teamwork",      C_TEAMWORK),
        ("flair",         C_FLAIR),
        ("agitation",     C_AGITATION),
        ("movement",      C_MOVEMENT),
        ("oneOnOnes",     C_ONEONONE),
        ("versatility",   C_VERSATILITY),
    ]:
        raw = to_int(row[col], 0)
        if raw > 0:
            out[key] = s20(row, col)

    # fighting is also 1-20 -> 1-99
    raw_fight = to_int(row[C_FIGHTING], 0)
    if raw_fight > 0:
        out["fighting"] = s20(row, C_FIGHTING)

    # injuryProneness / naturalFitness (1-20 -> 1-99)
    raw_ip = to_int(row[C_INJURY_PRONE], 0)
    if raw_ip > 0:
        out["injuryProneness"] = s20(row, C_INJURY_PRONE)
    raw_nf = to_int(row[C_NAT_FITNESS], 0)
    if raw_nf > 0:
        out["naturalFitness"] = s20(row, C_NAT_FITNESS)

    # Personality-adjacent (keep EHM 1-20 scale, clamp 1-20)
    for key, col in [
        ("adaptability",  C_ADAPTABILITY),
        ("pressure",      C_PRESSURE),
        ("sportsmanship", C_SPORTSMANSHIP),
    ]:
        raw = to_int(row[col], 0)
        if raw > 0:
            out[key] = clamp(raw, 1, 20)

    # History counts (emit only if > 0)
    for key, col in [
        ("intlApps",    C_INTL_APPS),
        ("intlGoals",   C_INTL_GOALS),
        ("intlAssists", C_INTL_ASSISTS),
        ("stanleyCups", C_STANLEY_CUPS),
    ]:
        val = to_int(row[col], 0)
        if val > 0:
            out[key] = val

    # Reputation (0-200, emit as-is; emit if > 0)
    for key, col in [
        ("homeReputation",    C_HOME_REP),
        ("currentReputation", C_CURRENT_REP),
        ("worldReputation",   C_WORLD_REP),
    ]:
        val = to_int(row[col], 0)
        if val > 0:
            out[key] = val

    # Draft booleans — coerce from Python True/False or string 'True'/'False'
    def to_bool(v):
        if isinstance(v, bool):
            return v
        s = str(v).strip().lower()
        if s in ("true", "1", "yes"):
            return True
        if s in ("false", "0", "no", "[none]", ""):
            return False
        return None

    eligible = to_bool(row[C_NHL_DRAFT_ELIGIBLE] if len(row) > C_NHL_DRAFT_ELIGIBLE else None)
    if eligible is not None:
        out["nhlDraftEligible"] = eligible

    drafted = to_bool(row[C_NHL_DRAFTED] if len(row) > C_NHL_DRAFTED else None)
    if drafted is not None:
        out["nhlDrafted"] = drafted

    # Junior preference string (skip '[None]' and empty)
    jp = str(row[C_JUNIOR_PREF] or "").strip()
    if jp and jp != "[None]":
        out["juniorPreference"] = jp

    return out


def birthplace_from_row(row):
    """EHM birth town 'cole harbour:ns:can' -> 'Cole Harbour, NS'."""
    raw = str(row[C_BIRTHTOWN] or "").strip()
    if not raw or raw == "[None]":
        return None
    parts = [x for x in raw.split(":") if x]
    if not parts:
        return None
    town = parts[0].title()
    if len(parts) >= 2 and len(parts[1]) <= 3:
        return f"{town}, {parts[1].upper()}"
    return town

def position(row):
    g = row[C_GOALIE] or 0
    d = max(row[C_LD] or 0, row[C_RD] or 0)
    c = row[C_C] or 0
    w = max(row[C_LW] or 0, row[C_RW] or 0)
    best = max((g, "G"), (d, "D"), (c, "C"), (w, "W"), key=lambda t: t[0])
    return best[1]

def clamp(v, lo, hi):
    return max(lo, min(hi, v))

def to_int(v, default=0):
    try:
        return int(float(v))
    except Exception:
        return default

def s20(row, col):
    """EHM 1-20 attribute -> our 1-99 scale."""
    return clamp(round(to_int(row[col], 0) / 20.0 * 99), 1, 99)

# EHM graded potential bands. Negative PA codes -1..-10 are a CEILING grade
# (NOT tied to current ability) — -10 is generational. Verified empirically
# against this DB: the -10 cohort tops out at CA 185 and contains the marquee
# prospects (Gavin McKenna, Porter Martone, Ivan Demidov). Each is a [lo,hi]
# range on the 1-200 scale; the engine rolls within it per career.
NEG_PA_BANDS = {
    -1:  (40, 70),
    -2:  (50, 80),
    -3:  (58, 88),
    -4:  (68, 98),
    -5:  (80, 110),
    -6:  (95, 125),
    -7:  (112, 142),
    -8:  (130, 160),
    -9:  (150, 182),
    -10: (172, 200),
}

# Data-driven ceiling per negative PA code, filled by compute_neg_pa_ceilings()
# at import time: the best current ability any player with that code has reached
# (i.e. proof of how high the code can develop). Covers the bulk codes (-11..-20)
# the curated bands above don't, so EVERY negative code translates correctly.
NEG_PA_CEILINGS = {}


def compute_neg_pa_ceilings(xlsx):
    """Stream the players sheet and return {neg_pa_code: max CA observed}."""
    import openpyxl
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    ws = wb["Sheet1"]
    it = ws.iter_rows(values_only=True); next(it); next(it)
    out = {}
    for r in it:
        if "player" not in str(r[C_JOB] or "").lower():
            continue
        ca = to_int(r[C_CA], 0); pa = to_int(r[C_PA], 0)
        if pa < 0 and ca > 0 and ca > out.get(pa, 0):
            out[pa] = ca
    wb.close()
    return out


def _roll_unit(seed):
    """Deterministic center-weighted [0,1) for a player (avg of two hashes →
    triangular: most land mid-band, few at the extremes — how a cohort's true
    ceilings actually distribute)."""
    a = (zlib.crc32((seed + "|pa1").encode("utf-8")) % 100000) / 100000.0
    b = (zlib.crc32((seed + "|pa2").encode("utf-8")) % 100000) / 100000.0
    return (a + b) / 2.0


def resolve_potential(pa, ca, age, seed=""):
    """Return (true_pa, band) on the 1-200 CA scale — the player's INVISIBLE TRUE
    ceiling (what development aims at), not what anyone perceives.

    A PA code is a *band*, not a point: positive PA is an exact ceiling; a
    negative code names a range and we roll each player an individual, center-
    weighted true PA inside it (deterministic per player). This is how EHM/FM
    actually work, and it de-clusters the generic bulk codes the DB author left
    un-individualised (the cause of hundreds of prospects sharing one potential).
    Analyst optimism/noise is a SEPARATE perception layer applied at ranking
    time — it is deliberately NOT baked into this truth."""
    if pa is None or pa >= 0:
        return max(pa or ca, ca), None
    # Determine the band [lo, hi] this code represents.
    band = NEG_PA_BANDS.get(pa)
    if band is None:
        ceiling = NEG_PA_CEILINGS.get(pa, 0)
        if ceiling > ca:
            hi = min(200, ceiling)
            lo = round(hi * 0.62)                      # band floor a touch below the reach
        else:
            # Unseen code: a CA + age-scaled headroom band.
            room = (90 if age <= 17 else 80 if age == 18 else 64 if age == 19 else
                    48 if age == 20 else 34 if age == 21 else 22 if age == 22 else 12)
            lo, hi = ca + round(room * 0.3), ca + room
        band = (lo, hi)
    lo, hi = band
    lo = max(lo, ca); hi = max(hi, lo)                  # ceiling never below current ability
    true_pa = round(lo + _roll_unit(seed) * (hi - lo)) # individual draw within the band
    return true_pa, (lo, hi)

def avg20(row, *cols):
    """Average of several EHM 1-20 attributes -> our 1-99 scale."""
    vals = [to_int(row[c], 0) for c in cols]
    return clamp(round(sum(vals) / len(vals) / 20.0 * 99), 1, 99)

def height_rating(row):
    """Height in cm -> a 1-99 size rating (≈165cm -> 1, ≈203cm -> 99)."""
    cm = to_int(row[C_HEIGHT_CM], 0)
    if cm <= 0:
        return None
    return clamp(round((cm - 165) / (203 - 165) * 99), 1, 99)

def build_attributes(row, pos):
    """Map the EHM 1-20 attribute columns onto our flat ModPlayerAttributes
    (1-99 each), so an imported player starts out exactly as the DB describes.
    Attributes our model has but EHM doesn't are derived from the closest EHM
    inputs (e.g. offensiveIQ from Decisions+Creativity)."""
    a = {
        # Technical
        "wristShot": s20(row, C_WRISTSHOT),
        "slapShot": s20(row, C_SLAPSHOT),
        "stickhandling": avg20(row, C_STICKHANDLING, C_DEKING),
        "passing": s20(row, C_PASSING),
        "deflections": s20(row, C_DEFLECTIONS),
        "faceoffs": s20(row, C_FACEOFFS),
        # Physical
        "speed": s20(row, C_PACE),
        "acceleration": s20(row, C_ACCELERATION),
        "strength": s20(row, C_STRENGTH),
        "balance": s20(row, C_BALANCE),
        "stamina": s20(row, C_STAMINA),
        "agility": s20(row, C_AGILITY),
        # Mental
        "offensiveIQ": avg20(row, C_DECISIONS, C_CREATIVITY),
        "defensiveIQ": avg20(row, C_DECISIONS, C_POSITIONING),
        "positioning": s20(row, C_POSITIONING),
        "vision": s20(row, C_CREATIVITY),
        "aggression": s20(row, C_AGGRESSION),
        "composure": avg20(row, C_CONSISTENCY, C_IMPORTANT),
        "workRate": s20(row, C_WORKRATE),
        # Dirtiness is inverse of discipline.
        "discipline": clamp(round((20 - to_int(row[C_DIRTINESS], 5)) / 20.0 * 99), 1, 99),
        "anticipation": s20(row, C_ANTICIPATION),
        # Defensive
        "checking": s20(row, C_CHECKING),
        "shotBlocking": avg20(row, C_BRAVERY, C_CHECKING),
        "stickChecking": s20(row, C_POKECHECK),
        "takeaway": avg20(row, C_POKECHECK, C_ANTICIPATION),
    }
    h = height_rating(row)
    if h is not None:
        a["height"] = h
    if pos == "G":
        a.update({
            "reflexes": s20(row, C_REFLEXES),
            "positioningG": s20(row, C_POSITIONING),
            "reboundControl": s20(row, C_REBOUNDS),
            "glove": s20(row, C_GLOVE),
            "blocker": s20(row, C_BLOCKER),
            "recovery": s20(row, C_RECOVERY),
            "puckHandlingG": avg20(row, C_STICKHANDLING, C_PASSING),
        })
    return a

def our_name(club):
    """A club's name as the game spells it (city + nickname carries no accent), so name matches find it."""
    s = str(club or "").strip()
    return "Montreal Canadiens" if s == "Montréal Canadiens" else s


def staff_home(club, divisions, club_league_map):
    """Where a staff man works: ("nhl", nickname), ("farm", NHL abbreviation), ("club", competition club) or None.

    Goes by the club's own division, never by a nickname inside its name: junior, college and British clubs share
    the nicknames, and their scouts and owners once sat on NHL lists.
    """
    key = str(club or "").strip().lower()
    info = club_league_map.get(key)
    if info is not None:
        return ("club", info)
    div = divisions.get(key)
    if div == "National Hockey League":
        nick = match_nhl_club(club)
        return ("nhl", nick) if nick else None
    if div == "American Hockey League":
        # Carolina's farm is a hand-added affiliate (mod-db-2026-nonplayer.mjs), so it has no keyword.
        kw = match_ahl_club(club)
        abbr = AHL_CLUBS[kw][0] if kw else "CAR" if key == "chicago wolves" else None
        return ("farm", abbr) if abbr else None
    return None


def staff_from_row(r):
    """(staff entry in the mod's shape, face key) of a non-player row, or None for a job the game has no chair for."""
    role = map_staff_role(r[C_JOB])
    first, last = str(r[C_FIRST] or "").strip(), str(r[C_SECOND] or "").strip()
    if role is None or not (first or last):
        return None
    parts = str(r[C_DOB] or "").split(".")
    face = norm(f"{first}_{last}_{'_'.join(parts)}") if len(parts) == 3 else None
    # Staff use the NON-PLAYER ability column (player CA is blank).
    np_ca = to_int(r[C_NP_CA], 0)
    out = {"name": f"{first} {last}".strip(), "role": role,
           "rating": clamp(round(np_ca / 2), 1, 99) if np_ca > 0 else 40}
    # Judgment from the EHM judging-ability / judging-potential (1-20).
    jraw = max(to_int(r[C_JUDGEMENT], 0), to_int(r[C_JUDGING_POT], 0))
    if jraw > 0:
        out["judgment"] = clamp(round(jraw / 20.0 * 100), 0, 100)
    specialty = staff_specialty(r, role)
    if specialty is not None:
        out["specialty"] = specialty
    attrs = staff_attrs(r)
    if attrs:
        out["attributes"] = attrs
    return out, face


def map_staff_role(job_str):
    """Map an EHM job string to our StaffMember role union, or return None to skip.

    EHM job strings are title-case, e.g. 'Head Coach', 'Assistant Coach',
    'General Manager', 'Assistant General Manager', 'Scout', 'Owner',
    'Physio', 'Fitness Coach'. Rows whose job is 'Player' are handled
    separately in the player loop and must NOT be passed here.
    """
    s = str(job_str or "").lower()
    if "head coach" in s:
        return "headCoach"
    if "assistant coach" in s or s.strip() == "coach" or "goaltending coach" in s or "skills coach" in s:
        return "assistantCoach"
    if "assistant" in s and ("gm" in s or "general manager" in s):
        return "assistantGM"
    if "general manager" in s:
        return None  # the GM is the human player's job — don't add as staff
    if "chairman" in s or "owner" in s or "governor" in s or "president" in s:
        return "owner"
    if "scout" in s or "director of personnel" in s:
        return "scout"
    if "physio" in s or "fitness" in s or "trainer" in s or "therapist" in s:
        return "physio"
    return None  # skip all other front-office roles


# Non-player attribute columns (EHM 1-20) -> our StaffAttributes keys.
STAFF_ATTR_COLS = {
    "attacking": 109, "directness": 110, "freeRoles": 111, "lineMatching": 112,
    "penaltyKill": 113, "physical": 114, "powerplay": 115,
    "coachingGoaltenders": 116, "coachingDefensemen": 117, "coachingForwards": 118,
    "coachingTechnique": 119, "judgingPlayers": 120, "judgingPotential": 121,
    "tactics": 122, "physiotherapy": 123, "business": 124, "patience": 125,
    "resources": 126, "discipline": 127, "manManagement": 129, "motivating": 130,
    "developingYoungsters": 131,
}

def staff_attrs(r):
    """Per-discipline staff attributes (1-20), omitting zeros."""
    out = {}
    for key, col in STAFF_ATTR_COLS.items():
        v = to_int(r[col], 0)
        if v > 0:
            out[key] = v
    return out


def staff_specialty(r, role):
    """Specialty from the EHM non-player coaching/judging columns."""
    if role in ("headCoach", "assistantCoach"):
        opts = [
            (to_int(r[C_COACH_F], 0), "Forwards"),
            (to_int(r[C_COACH_D], 0), "Defense"),
            (to_int(r[C_COACH_G], 0), "Goaltending"),
            (to_int(r[C_TACTICS_KNOW], 0), "Tactics"),
        ]
        opts.sort(key=lambda t: -t[0])
        return opts[0][1] if opts[0][0] > 0 else None
    if role == "scout":
        return "Prospects" if to_int(r[C_JUDGING_POT], 0) >= to_int(r[C_JUDGEMENT], 0) else "Pro Scouting"
    if role == "physio":
        return "Fitness"
    return None


# player_career_history.xlsx column indices (positional).
CH_FIRST, CH_SECOND, CH_DOB = 1, 2, 3
CH_ONLOAN, CH_PLAYOFFS, CH_YEAR, CH_CLUB, CH_COMP = 4, 5, 6, 7, 8
CH_GP, CH_G, CH_A, CH_PIM, CH_PM = 9, 10, 11, 12, 13
CH_MINS, CH_GA, CH_SO, CH_W, CH_L, CH_TOT, CH_SAVES = 14, 15, 16, 17, 18, 19, 20


def _sibling(input_xlsx, name, env):
    e = os.environ.get(env)
    if e and os.path.exists(e):
        return e
    sib = os.path.join(os.path.dirname(os.path.abspath(input_xlsx)), name)
    if os.path.exists(sib):
        return sib
    repo = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    guess = os.path.join(repo, "mods", "spreadsheet exports", name)
    return guess if os.path.exists(guess) else None


def load_draft_history(path, keep_keys):
    """draft_history.xlsx -> key -> {year, round, overall, club}. Keyed name+DOB.
    The sheet also holds the junior leagues' own drafts: only the NHL's counts, or a 17-year-old who was a
    ninth-round pick of his junior club reads as drafted.
    Cols: Draft1 Year2 Round3 Overall4 Club5 First6 Second7 DOB8."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it)
    out = {}
    for r in it:
        if str(r[1] or "").strip() != "NHL Entry Draft":
            continue
        first = str(r[6] or "").strip(); last = str(r[7] or "").strip()
        parts = str(r[8] or "").split(".")
        if len(parts) != 3:
            continue
        key = norm(f"{first}_{last}_{'_'.join(parts)}")
        if key not in keep_keys or key in out:
            continue
        out[key] = {
            "draftYear": to_int(r[2], 0),
            "draftRound": to_int(r[3], 0),
            "draftOverall": to_int(r[4], 0),
            "draftClub": our_name(r[5]),
        }
    wb.close()
    return out


def load_club_records(path):
    """club_records.xlsx (TWO header rows) -> list of real franchise player records.
    Cols: Club0 RecordType1 Year2 Value3 First4 Second5 DOB6.

    Keeps only PLAYER records ('... in a season' / 'career ...' types, which carry
    a name) with a real value and year; drops team-level rows and the year-1900,
    zero-value placeholders EHM emits for clubs with no history. The record `type`
    string is kept verbatim — the runtime maps the ones it charts (goals/assists/
    points/wins/shutouts in a season; career goals/assists/points/games) and
    ignores the rest. Result feeds the imported all-time leaderboards."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it); next(it)  # title row + column-header row
    out = []
    for r in it:
        rtype = str(r[1] or "").strip()
        if "in a season" not in rtype and "career" not in rtype:
            continue  # team-level record (no player)
        value = to_int(r[3], 0)
        if value <= 0:
            continue
        year = to_int(r[2], 0)
        if year <= 1900:
            continue  # EHM placeholder
        club = our_name(r[0])
        player = (str(r[4] or "").strip() + " " + str(r[5] or "").strip()).strip()
        if not club or not player:
            continue
        out.append({"club": club, "type": rtype, "year": year, "value": value, "player": player})
    wb.close()
    return out


def load_competition_history(path):
    """club_competition_history.xlsx (1 header row) -> list of competition seasons.
    Cols: id0 Competition1 Year2 1st3 2nd4 3rd5 RegSeasonChampion6 Hosts7.
    '[None]' placeholders are normalised to empty strings. Feeds the champions +
    Presidents'-Trophy archive; the runtime picks the competition whose winners
    overlap the current clubs the most."""
    import openpyxl
    def clean(x):
        s = our_name(x)
        return "" if s in ("[None]", "None") else s
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it)  # column-header row
    out = []
    for r in it:
        comp = clean(r[1]); year = to_int(r[2], 0)
        if not comp or year <= 0:
            continue
        out.append({
            "competition": comp,
            "year": year,
            "champion": clean(r[3]),
            "runnerUp": clean(r[4]),
            "third": clean(r[5]),
            "regularChampion": clean(r[6]),
        })
    wb.close()
    return out


def load_clubs(path):
    """clubs.xlsx (1 header row) -> full-name(lower) -> {arena, capacity} for NHL clubs.
    Cols: Name1 Abbreviation4 Division5 Arena13 MaxAttendance19 Cash20 PlayerBudget21."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it)
    out = {}
    for r in it:
        if str(r[5] or "").strip() != "National Hockey League":
            continue
        name = str(r[1] or "").strip()
        if not name:
            continue
        out[name.lower()] = {
            "arena": str(r[13] or "").strip(),
            "capacity": to_int(r[19], 0),
        }
    wb.close()
    return out


# ── Multi-league world (#95) ────────────────────────────────────────────
# Top-level league names (exact, from club_competitions / clubs "Division")
# to import as quick-sim/background competitions, mapped to the abbrev the
# engine's NHLe leagueStrength model recognises. NCAA is split into conferences
# in the DB; each is imported as its own competition tagged 'NCAA' for strength.
COMP_LEAGUES = {
    "Ontario Hockey League": "OHL",
    "Western Hockey League": "WHL",
    "United States Hockey League": "USHL",
    # USA Hockey National Team Development Program (Hughes brothers etc.). The DB
    # may file it under any of these names; all map to the NTDP feeder. If the DB
    # instead lumps the NTDP clubs into the USHL division, they import as USHL.
    "United States National Team Development Program": "NTDP",
    "USA Hockey National Team Development Program": "NTDP",
    "US National Team Development Program": "NTDP",
    "USA NTDP": "NTDP",
    "Kontinental Hockey League": "KHL",
    "Swedish Hockey League": "SHL",
    "Finnish Liiga": "LIIGA",
    "Swiss National League": "NL",
    "Czech Tipsport Extraliga": "EXTRALIGA",
    "Deutsche Eishockey Liga": "DEL",
    "ECHL": "ECHL",
    "Swedish HockeyAllsvenskan": "HA",
    # CHL major-junior: Quebec league (Villeneuve, Shilov, etc. play here).
    "Québec Maritimes Junior Hockey League": "QMJHL",
    # NCAA Division I — clubs file under this umbrella name (where US college
    # draft prospects like Gavin McKenna play).
    "National Collegiate Athletic Association": "NCAA",
    # ── Top junior/prospect leagues by nation (NHL-draft feeders) ──────────
    # Russia's premier junior league (MHL) — Demidov-tier prospects. The lower
    # "Natsyonalnaya" tier (NMHL) is deliberately NOT whitelisted (exact match).
    "Russian Molodyozhnaya Hokkeinaya Liga": "MHL",
    # Nordic top junior tiers (where SHL/Liiga clubs' teenagers play).
    "Swedish U20 Nationell": "J20",
    "Finnish U20 SM-sarja": "U20SM",
    # British Columbia Hockey League — now an elite Tier-1 junior drawing
    # NHL first-rounders and NCAA commits.
    "British Columbia Hockey League": "BCHL",
    # North American Hockey League — US Tier-II junior.
    "North American Hockey League": "NAHL",
    # Czech / Slovak / German top junior leagues (Slafkovský, Stützle paths).
    # Exact match keeps the "… 2/3/4/5" German sub-tiers out.
    "Czech DHL Extraliga junioru": "CZEJR",
    "Slovenská Extraliga juniorov": "SVKJR",
    "Deutsche Nachwuchs Liga": "DNL",
}
COMP_BY_LOWER = {k.lower(): k for k in COMP_LEAGUES}

# Leagues the DB splits across "… <Region> Division" sub-rows. We match these by
# prefix so the FULL league is captured (the umbrella row alone misses ~half the
# clubs). Maps lowercase prefix -> canonical league name. NCAA stays exact-only
# (prefix would drag in Division II/III).
PREFIX_LEAGUES = {
    "ontario hockey league": "Ontario Hockey League",
    "western hockey league": "Western Hockey League",
    "québec maritimes junior hockey league": "Québec Maritimes Junior Hockey League",
}

# Deterministic team color palette ('#RRGGBB' primary, secondary) for imported
# competition clubs (the source DB has no per-club colors).
COMP_PALETTE = [
    ("#1f4e8c", "#c8d6e5"), ("#8c1f2f", "#e5c8cc"), ("#1f8c5a", "#c8e5d6"),
    ("#8c6a1f", "#e5dcc8"), ("#4a1f8c", "#d6c8e5"), ("#1f7d8c", "#c8e1e5"),
    ("#8c3d1f", "#e5d2c8"), ("#5a8c1f", "#d8e5c8"), ("#2b2f38", "#cfd4dc"),
    ("#8c1f6a", "#e5c8dc"),
]


def match_comp_league(div):
    """Canonical whitelisted league name for a club's Division, or None.
    Exact match first (covers NCAA without dragging in Division II/III); then a
    prefix match for leagues the DB splits into '… <Region> Division' sub-rows
    (OHL/WHL/QMJHL), so the full league is captured."""
    s = str(div or "").strip()
    exact = COMP_BY_LOWER.get(s.lower())
    if exact:
        return exact
    low = s.lower()
    for prefix, proper in PREFIX_LEAGUES.items():
        if low.startswith(prefix):
            return proper
    return None


def load_competition_meta(path):
    """club_competitions.xlsx -> name(lower) -> {abbrev, nation, level, reputation, ageLimit}."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True); next(it)
    out = {}
    for r in it:
        name = str(r[2] or "").strip()
        if not name:
            continue
        out[name.lower()] = {
            "abbrev": str(r[4] or "").strip(),
            "nation": str(r[6] or "").strip(),
            "level": to_int(r[8], 1),
            "reputation": to_int(r[10], 10),
            "ageLimit": to_int(r[11], 0),
        }
    wb.close()
    return out


def load_club_divisions(path):
    """clubs.xlsx -> club-name(lower) -> division, for every club."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    it = wb.active.iter_rows(values_only=True); next(it)
    out = {str(r[1] or "").strip().lower(): str(r[5] or "").strip() for r in it}
    wb.close()
    return out


def load_club_league_map(path):
    """clubs.xlsx -> club-name(lower) -> {name, nickname, abbr, city, nation, league}
    for clubs whose Division is a whitelisted competition league."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True); next(it)
    out = {}
    for r in it:
        league = match_comp_league(r[5])
        if league is None:
            continue
        name = str(r[1] or "").strip()
        if not name:
            continue
        # HomeCity is "city:region:country" — take the city segment, title-cased.
        raw_city = str(r[11] or "").strip().split(":")[0].replace("_", " ").strip()
        out[name.lower()] = {
            "name": name,
            "nickname": str(r[3] or "").strip() or name.split()[-1],
            "abbr": (str(r[4] or "").strip() or name[:3]).upper()[:3],
            "city": raw_city.title(),
            "nation": str(r[12] or "").strip(),
            "league": league,
        }
    wb.close()
    return out


def load_retired_numbers(path):
    """retired_numbers.xlsx (2 header rows) -> full-club-name(lower) -> [{number, player}]."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it); next(it)
    out = {}
    for r in it:
        club = str(r[0] or "").strip()
        num = to_int(r[1], 0)
        player = str(r[2] or "").strip()
        if not club or num <= 0:
            continue
        out.setdefault(club.lower(), []).append({"number": num, "player": player})
    wb.close()
    return out


def find_career_history(input_xlsx):
    """Locate player_career_history.xlsx: sibling of the input, the repo's
    'mods/spreadsheet exports' folder, or the EHM_CAREER_HISTORY env override."""
    env = os.environ.get("EHM_CAREER_HISTORY")
    if env and os.path.exists(env):
        return env
    sibling = os.path.join(os.path.dirname(os.path.abspath(input_xlsx)), "player_career_history.xlsx")
    if os.path.exists(sibling):
        return sibling
    repo = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    guess = os.path.join(repo, "mods", "spreadsheet exports", "player_career_history.xlsx")
    return guess if os.path.exists(guess) else None


def load_career_history(path, keep_keys):
    """Stream the (large) career-history sheet, keeping regular-season rows only
    for players in keep_keys (norm first_last_dob). Returns key -> [season dicts]."""
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    it = ws.iter_rows(values_only=True)
    next(it)  # header
    out = {}
    for r in it:
        if str(r[CH_PLAYOFFS] or "").strip().lower() == "y":
            continue  # regular season only
        first = str(r[CH_FIRST] or "").strip()
        last = str(r[CH_SECOND] or "").strip()
        dob = str(r[CH_DOB] or "")
        parts = dob.split(".")
        if len(parts) != 3:
            continue
        key = norm(f"{first}_{last}_{'_'.join(parts)}")
        if key not in keep_keys:
            continue
        gp = to_int(r[CH_GP], 0)
        if gp <= 0:
            continue
        out.setdefault(key, []).append({
            "year": to_int(r[CH_YEAR], 0),
            "club": str(r[CH_CLUB] or "").strip(),
            "league": str(r[CH_COMP] or "").strip(),
            "gp": gp,
            "g": to_int(r[CH_G], 0),
            "a": to_int(r[CH_A], 0),
            "pim": to_int(r[CH_PIM], 0),
            "plusMinus": to_int(r[CH_PM], 0),
            "mins": to_int(r[CH_MINS], 0),
            "ga": to_int(r[CH_GA], 0),
            "so": to_int(r[CH_SO], 0),
            "w": to_int(r[CH_W], 0),
            "l": to_int(r[CH_L], 0),
            "otl": to_int(r[CH_TOT], 0),
            "saves": to_int(r[CH_SAVES], 0),
        })
    wb.close()
    # Newest first, cap to a sane number of seasons per player.
    for k in out:
        out[k].sort(key=lambda s: -s["year"])
        del out[k][25:]
    return out


def player_from_row(r, min_age=16):
    """One export row -> our player dict (keys starting with "_" are working values, stripped before writing).

    `min_age` is 15 for a junior club, where a 15-year-old may play; an NHL or AHL list starts at 16. A man
    clamped up a year would be drafted a year early.
    """
    first, last = str(r[C_FIRST] or "").strip(), str(r[C_SECOND] or "").strip()
    if not first and not last:
        return None
    dob = str(r[C_DOB] or "")
    parts = dob.split(".")
    year = to_int(parts[2]) if len(parts) == 3 else 0
    age = clamp(SEASON_YEAR - year if year else 25, min_age, 45)
    ca = to_int(r[C_CA], 50)
    pa_single, pa_band = resolve_potential(to_int(r[C_PA], ca), ca, age, seed=f"{first}|{last}|{dob}")
    face_id = norm(f"{first}_{last}_{'_'.join(parts)}") if len(parts) == 3 else None
    pos = position(r)
    extended = extended_fields_from_row(r)
    player = {
        "externalId": f"ehm-{norm(first)}-{norm(last)}-{year}",
        "name": f"{first} {last}".strip(),
        "age": age,
        "position": pos,
        "handedness": "L" if str(r[C_HAND] or "Right").lower().startswith("l") else "R",
        # overall is a caliber fallback only; the loader derives the shown
        # overall from the real attributes below. potential (PA) is the DB's
        # potential-ability number (negative = range code), halved to 1-99.
        "overall": clamp(round(ca / 2), 1, 99),
        "potential": clamp(round(pa_single / 2), 1, 99),
        **({"potentialRange": [clamp(round(pa_band[0] / 2), 1, 99), clamp(round(pa_band[1] / 2), 1, 99)]} if pa_band else {}),
        "attributes": build_attributes(r, pos),
        "role": map_role(r[C_ROLE], pos),
        "personality": personality_from_row(r),
        "faceId": face_id,
        "_ca": ca,
        "_pa": pa_single,
        "_key": face_id,  # norm(first_last_dob) — joins to player_career_history
        **extended,
    }
    contract = contract_from_row(r)
    if contract is not None:
        player["contract"] = contract
    nationality = str(r[C_NATION] or "").strip()
    if nationality and nationality != "[None]":
        player["nationality"] = nationality
    bp = birthplace_from_row(r)
    if bp is not None:
        player["birthplace"] = bp
    jersey = to_int(r[C_SQUAD_NUM], 0) or to_int(r[C_FAV_NUM], 0)
    if jersey > 0:
        player["jerseyNumber"] = jersey
    ht = to_int(r[C_HEIGHT_CM], 0)
    if ht > 0:
        player["heightCm"] = ht
    wt = to_int(r[C_WEIGHT_KG], 0)
    if wt > 0:
        player["weightKg"] = wt
    return player


# A junior club is capped at 25 men by present ability, which cuts its youngest first. A man of 17 or younger
# whose potential band reaches this overall stays whatever the cap says.
PROSPECT_CEILING = 55


def is_graded_prospect(p):
    top = (p.get("potentialRange") or [0, p["potential"]])[1]
    return p["age"] <= 17 and top >= PROSPECT_CEILING


MIN_COMP_ROSTER = 16  # need >= 2 G, 5 D, 9 F to ice quick-sim lines


def pick_comp_roster(plist):
    """The men a competition club carries, or None when the club cannot ice lines."""
    if len(plist) < MIN_COMP_ROSTER:
        return None
    roster = sorted(plist, key=lambda p: -p["_ca"])
    g = [p for p in roster if p["position"] == "G"]
    d = [p for p in roster if p["position"] == "D"]
    fwd = [p for p in roster if p["position"] in ("C", "W")]
    # Quick-sim only ices a starter (goalies[0]), so 1 goalie is enough.
    # National development squads (NTDP U17/U18) legitimately carry a
    # single goalie; a stricter 2-goalie floor wrongly drops the famous
    # U18 team (Hughes brothers et al.) and then the whole programme.
    if len(g) < 1 or len(d) < 5 or len(fwd) < 9:
        return None
    return [p for group, cap in ((g, 3), (d, 8), (fwd, 14))
            for i, p in enumerate(group) if i < cap or is_graded_prospect(p)]


def comp_team(abbrev, info, players):
    """The team object of a competition club."""
    club_name = info["name"]
    prim, sec = COMP_PALETTE[zlib.crc32(club_name.encode("utf-8")) % len(COMP_PALETTE)]
    team_city, team_nick = info["city"] or club_name, info["nickname"]
    # Some programmes (notably the NTDP) ice an under-17 and an under-18
    # squad that share a generic nickname ("Team USA") and city, which
    # collapses to one indistinguishable name. Disambiguate by the age
    # tier embedded in the club name ("… U18 Team" -> "USA" / "U18").
    age_tier = re.search(r"\bU(1[0-9]|2[0-9])\b", club_name)
    if age_tier:
        team_nick = age_tier.group(0)
        if abbrev == "NTDP":
            team_city = "USA"
    return {
        "externalId": f"ehm-{abbrev.lower()}-{norm(club_name)}",
        "city": team_city,
        "nickname": team_nick,
        "abbreviation": info["abbr"],
        "primary": prim,
        "secondary": sec,
        "players": players,
    }


def main():
    xlsx, out_dir = sys.argv[1], sys.argv[2]
    facedirs = sys.argv[3:]
    import openpyxl
    # Pre-pass: learn each negative PA code's true ceiling from the whole DB so
    # every prospect's potential translates correctly (not just the curated codes).
    NEG_PA_CEILINGS.update(compute_neg_pa_ceilings(xlsx))
    print(f"neg-PA ceilings: {dict(sorted(NEG_PA_CEILINGS.items(), reverse=True))}")
    wb = openpyxl.load_workbook(xlsx, read_only=True, data_only=True)
    ws = wb["Sheet1"]
    it = ws.iter_rows(values_only=True); next(it); field_header = next(it)
    detect_clause_columns(field_header)  # #185: find real NTC/NMC columns if present
    print(f"clause cols: ntc={CLAUSE_NTC_COL} nmc={CLAUSE_NMC_COL}")

    # team -> list of player dicts
    nhl_teams = {nick: [] for nick in NHL}
    # ahl_keyword -> list of player dicts
    ahl_teams = {kw: [] for kw in AHL_CLUBS}
    # ("nhl", nickname) | ("farm", NHL abbreviation) | ("club", (league, name)) -> [(order, staff dict)]
    staff_lists = {}

    # Multi-league world: load club->league + league metadata up front so the
    # player loop can route non-NHL/AHL players into their competition club.
    _clubs_path = _sibling(xlsx, "clubs.xlsx", "EHM_CLUBS")
    _comps_path = _sibling(xlsx, "club_competitions.xlsx", "EHM_CLUB_COMPETITIONS")
    club_league_map = load_club_league_map(_clubs_path) if _clubs_path else {}
    comp_meta = load_competition_meta(_comps_path) if _comps_path else {}
    divisions = load_club_divisions(_clubs_path) if _clubs_path else {}
    # league(proper) -> club-name -> {"info": club_info, "players": [...]}
    comp_clubs = {}

    for r in it:
        job = r[C_JOB]
        job_str = str(job or "")
        club = r[C_CLUB]
        is_player = job and "player" in job_str.lower()

        if not is_player:
            home = staff_home(club, divisions, club_league_map)
            made = staff_from_row(r) if home else None
            if made:
                staff_obj, face_id = made
                if face_id is not None:
                    staff_obj["_faceId"] = face_id  # resolved below
                kind, where = home
                where = (where["league"], where["name"]) if kind == "club" else where
                # The game's owner is the first one listed: the chairman, before a hired president.
                men = staff_lists.setdefault((kind, where), [])
                # The export enters a few men twice at one club.
                if face_id is None or not any(m.get("_faceId") == face_id and m["role"] == staff_obj["role"] for _, m in men):
                    men.append((0 if "chairman" in job_str.lower() else 1, staff_obj))
            continue

        # ── Players (original logic unchanged below) ─────────────────────

        nhl_nick, ahl_kw, comp_club_info = route_club(club, r[C_LEAGUE], club_league_map)
        if nhl_nick is None and ahl_kw is None and comp_club_info is None:
            continue

        player = player_from_row(r, min_age=15 if comp_club_info else 16)
        if player is None:
            continue
        if nhl_nick:
            nhl_teams[nhl_nick].append(player)
        elif ahl_kw:
            ahl_teams[ahl_kw].append(player)
        else:
            league = comp_club_info["league"]
            cname = comp_club_info["name"]
            bucket = comp_clubs.setdefault(league, {}).setdefault(
                cname, {"info": comp_club_info, "players": []})
            bucket["players"].append(player)

    # Attach real season-by-season career history from the DB export, for the
    # players we actually kept (NHL rosters + AHL affiliates + overflow).
    all_players = [p for plist in nhl_teams.values() for p in plist] + \
                  [p for plist in ahl_teams.values() for p in plist] + \
                  [p for clubs in comp_clubs.values() for b in clubs.values() for p in b["players"]]
    keep_keys = {p["_key"] for p in all_players if p.get("_key")}
    hist_path = find_career_history(xlsx)
    if hist_path:
        print(f"  career history: {hist_path}")
        career = load_career_history(hist_path, keep_keys)
        attached = 0
        for p in all_players:
            k = p.get("_key")
            if k and k in career:
                p["careerHistory"] = career[k]
                attached += 1
        print(f"  career history attached to {attached}/{len(all_players)} players")
        # Draft history (which club drafted each player, year/round/overall).
        draft_path = _sibling(xlsx, "draft_history.xlsx", "EHM_DRAFT_HISTORY")
        if draft_path:
            draft = load_draft_history(draft_path, keep_keys)
            dn = 0
            for p in all_players:
                k = p.get("_key")
                if k and k in draft:
                    p.update(draft[k]); dn += 1
            print(f"  draft history attached to {dn}/{len(all_players)} players")
    else:
        print("  career history: not found (skipping) — set EHM_CAREER_HISTORY or place player_career_history.xlsx beside the export")

    # Build face index from the facepack dirs (filename without .png -> path).
    face_index = {}
    for d in facedirs:
        for p in glob.glob(os.path.join(d, "*.png")):
            face_index[norm(os.path.splitext(os.path.basename(p))[0])] = p

    # Copy matched faces into the mod's own faces/ folder (self-contained,
    # per MODDING.md: faces/<faceId>.png). Keeps the mod portable instead of
    # depending on the multi-GB external facepacks at runtime.
    faces_dir = os.path.join(out_dir, "faces")
    os.makedirs(faces_dir, exist_ok=True)

    def resolve_faces(players, faces_out, total_ref, matched_ref):
        """Copy face images for a player list, return cleaned player list."""
        clean = []
        for p in players:
            total_ref[0] += 1
            fid = p.get("faceId")
            if fid and fid in face_index:
                dest = os.path.join(faces_dir, fid + ".png")
                if not os.path.exists(dest):
                    try:
                        shutil.copyfile(face_index[fid], dest)
                    except Exception:
                        pass
                faces_out[fid] = fid + ".png"
                matched_ref[0] += 1
            q = {k: v for k, v in p.items() if not k.startswith("_")}
            clean.append(q)
        return clean

    def resolve_staff_faces(staff_list, faces_out, staff_total_ref, staff_matched_ref):
        """Resolve faceId for staff entries and clean _faceId sentinel."""
        clean = []
        for s in staff_list:
            staff_total_ref[0] += 1
            fid = s.get("_faceId")
            out = {k: v for k, v in s.items() if k != "_faceId"}
            if fid and fid in face_index:
                dest = os.path.join(faces_dir, fid + ".png")
                if not os.path.exists(dest):
                    try:
                        shutil.copyfile(face_index[fid], dest)
                    except Exception:
                        pass
                faces_out[fid] = fid + ".png"
                out["faceId"] = fid
                staff_matched_ref[0] += 1
            clean.append(out)
        return clean

    # Build reverse lookup: NHL abbreviation -> NHL nickname key.
    abbr_to_nick = {v[1]: k for k, v in NHL.items()}

    # Club arena/capacity + retired numbers from the DB, matched by the whole club name: a nickname alone gave
    # Florida another Panthers' banners.
    clubs_path = _sibling(xlsx, "clubs.xlsx", "EHM_CLUBS")
    retired_path = _sibling(xlsx, "retired_numbers.xlsx", "EHM_RETIRED")
    clubs = load_clubs(clubs_path) if clubs_path else {}
    retired = load_retired_numbers(retired_path) if retired_path else {}

    # Real club/league history — actual champions + franchise records. Optional:
    # a mod without these sheets just omits the `history` key and the game seeds a
    # fabricated past instead.
    records_path = _sibling(xlsx, "club_records.xlsx", "EHM_CLUB_RECORDS")
    comphist_path = _sibling(xlsx, "club_competition_history.xlsx", "EHM_CLUB_COMPETITION_HISTORY")
    club_records = load_club_records(records_path) if records_path else []
    competition_history = load_competition_history(comphist_path) if comphist_path else []
    def by_full_name(table, nick):
        full = norm(f"{NHL[nick][0]} {nick}")
        return next((v for name, v in table.items() if norm(name) == full), None)

    def staff_of(kind, where):
        return [s for _, s in sorted(staff_lists.get((kind, where), []), key=lambda x: x[0])]

    # Assemble conferences/divisions/teams; per NHL team take a sensible roster.
    confs = {}
    faces_out = {}
    total, matched = [0], [0]
    ahl_total, ahl_matched = [0], [0]
    staff_total, staff_matched = [0], [0]

    for nick, (city, abbr, conf, div, prim, sec) in NHL.items():
        roster = sorted(nhl_teams[nick], key=lambda p: -p["_ca"])
        goalies = [p for p in roster if p["position"] == "G"][:3]
        d = [p for p in roster if p["position"] == "D"][:8]
        fwd = [p for p in roster if p["position"] in ("C", "W")][:14]
        chosen = goalies[:max(2, len(goalies))] + d + fwd
        overflow = [p for p in roster if p not in chosen]  # NHL players not selected

        if len(goalies) < 2 or len(d) < 7 or len(fwd) < 13:
            print(f"  WARN NHL {nick}: G{len(goalies)} D{len(d)} F{len(fwd)}")

        clean_nhl = resolve_faces(chosen, faces_out, total, matched)

        # Build the affiliate section for this NHL team.
        # Find the AHL club whose parent maps to this NHL abbreviation.
        aff_kw = None
        for kw, (parent_abbr, *_) in AHL_CLUBS.items():
            if parent_abbr == abbr:
                aff_kw = kw
                break

        affiliate_obj = None
        if aff_kw is not None:
            aff_info = AHL_CLUBS[aff_kw]  # (parent_abbr, city, nickname, abbr3, prim, sec)
            _, aff_city, aff_nick, aff_abbr, aff_prim, aff_sec = aff_info
            # Affiliate pool = players whose club matched the AHL keyword PLUS the
            # NHL org's overflow (players beyond the 23-man NHL roster). Folding
            # overflow in keeps real org prospects (e.g. recently-signed kids on
            # the NHL club's reserve list) instead of dropping them on the floor.
            # Dedupe by identity so a player is never on both NHL and AHL rosters.
            aff_pool = list(ahl_teams[aff_kw]) + list(overflow)
            # Prefer keeping young, high-potential players: rank by a blend of
            # current ability and upside (younger + higher PA scores higher) so
            # the caps below cut aging depth rather than prospects.
            def _aff_rank(p):
                ca = p.get("_ca", 0)
                pa = p.get("_pa", ca)
                age = p.get("age", 27)
                youth_bonus = max(0, 24 - age) * 1.5
                return -(ca * 0.5 + pa * 0.5 + youth_bonus)
            aff_roster = sorted(aff_pool, key=_aff_rank)
            aff_goalies = [p for p in aff_roster if p["position"] == "G"][:3]
            aff_d = [p for p in aff_roster if p["position"] == "D"][:10]
            aff_fwd = [p for p in aff_roster if p["position"] in ("C", "W")][:16]
            aff_chosen = aff_goalies[:max(2, len(aff_goalies))] + aff_d + aff_fwd

            if len(aff_goalies) < 2 or len(aff_d) < 5 or len(aff_fwd) < 9:
                # The game's loader tops every affiliate up to valid minimums
                # with synthesised depth fillers when still thin after overflow.
                print(f"  note AHL {aff_kw}: G{len(aff_goalies)} D{len(aff_d)} F{len(aff_fwd)} (incl. NHL overflow) — loader will fill the rest")

            clean_aff = resolve_faces(aff_chosen, faces_out, ahl_total, ahl_matched)

            farm_staff = resolve_staff_faces(staff_of("farm", abbr), faces_out, staff_total, staff_matched)
            affiliate_obj = {
                "city": aff_city,
                "nickname": aff_nick,
                "abbreviation": aff_abbr,
                "primary": aff_prim,
                "secondary": aff_sec,
                "players": clean_aff,
                **({"staff": farm_staff} if farm_staff else {}),
            }

        # Staff for this NHL club.
        clean_staff = resolve_staff_faces(staff_of("nhl", nick), faces_out, staff_total, staff_matched)

        team_obj = {
            "externalId": f"ehm-team-{abbr}",
            "city": city, "nickname": nick, "abbreviation": abbr,
            "primary": prim, "secondary": sec, "players": clean_nhl,
        }
        if affiliate_obj is not None:
            team_obj["affiliate"] = affiliate_obj
        if clean_staff:
            team_obj["staff"] = clean_staff
        meta = by_full_name(clubs, nick)
        if meta and meta.get("arena"):
            team_obj["arena"] = meta["arena"]
            if meta.get("capacity"):
                team_obj["arenaCapacity"] = meta["capacity"]
        rn = by_full_name(retired, nick)
        if rn:
            team_obj["retiredNumbers"] = rn

        confs.setdefault(conf, {}).setdefault(div, []).append(team_obj)

    # ── Build the wider-world competitions (#95) ────────────────────────────
    competitions_out = []
    comp_total, comp_matched = [0], [0]
    for league_proper, abbrev in COMP_LEAGUES.items():
        clubs_in = comp_clubs.get(league_proper)
        if not clubs_in:
            continue
        meta = comp_meta.get(league_proper.lower(), {})
        teams_out = []
        for club_name, bundle in sorted(clubs_in.items()):
            chosen = pick_comp_roster(bundle["players"])
            if chosen is None:
                continue
            clean = resolve_faces(chosen, faces_out, comp_total, comp_matched)
            team = comp_team(abbrev, bundle["info"], clean)
            men = resolve_staff_faces(staff_of("club", (league_proper, club_name)), faces_out, staff_total, staff_matched)
            if men:
                team["staff"] = men
            teams_out.append(team)
        if len(teams_out) < 2:
            continue
        comp_obj = {
            "id": norm(league_proper),
            "name": league_proper,
            "abbrev": abbrev,
            "nation": meta.get("nation", ""),
            "level": meta.get("level", 1),
            "reputation": meta.get("reputation", 10),
            "teams": teams_out,
        }
        if meta.get("ageLimit", 0) > 0:
            comp_obj["upperAgeLimit"] = meta["ageLimit"]
        competitions_out.append(comp_obj)

    db = {
        "formatVersion": 1,
        "meta": {"name": f"NHL (EHM import, dev) - {DB_SEASON}", "author": "local",
                 "season": DB_SEASON},
        # The exported contracts are real contracts, priced against the real
        # ceiling of DB_SEASON. Ship the ceiling with them: without it the
        # loader falls back to its own default and every club opens millions
        # over a wall that does not exist.
        "rules": {"salaryCap": DB_SALARY_CAP},
        "conferences": [
            {"name": cname, "divisions": [{"name": dname, "teams": dteams}
                                          for dname, dteams in divs.items()]}
            for cname, divs in confs.items()
        ],
        "competitions": competitions_out,
    }
    if club_records or competition_history:
        db["history"] = {
            "clubRecords": club_records,
            "competitionHistory": competition_history,
        }
    os.makedirs(out_dir, exist_ok=True)
    io.open(os.path.join(out_dir, "database.json"), "w", encoding="utf-8").write(
        json.dumps(db, ensure_ascii=False))
    io.open(os.path.join(out_dir, "faces.json"), "w", encoding="utf-8").write(
        json.dumps(faces_out, ensure_ascii=False))
    print(f"NHL teams: {sum(len(dd['teams']) for c in db['conferences'] for dd in c['divisions'])}")
    print(f"NHL players: {total[0]}  faces matched: {matched[0]} ({100*matched[0]//max(1,total[0])}%)")
    print(f"AHL players: {ahl_total[0]}  faces matched: {ahl_matched[0]} ({100*ahl_matched[0]//max(1,ahl_total[0])}%)")
    print(f"Staff: {staff_total[0]}  faces matched: {staff_matched[0]} ({100*staff_matched[0]//max(1,staff_total[0])}%)")
    print(f"Competitions: {len(competitions_out)}  "
          f"teams: {sum(len(c['teams']) for c in competitions_out)}  players: {comp_total[0]}")
    print(f"History: clubRecords={len(club_records)}  competitionHistory={len(competition_history)}")
    for c in competitions_out:
        print(f"  {c['abbrev']:6} {c['name'][:36]:36} teams={len(c['teams']):2}")

if __name__ == "__main__":
    main()
