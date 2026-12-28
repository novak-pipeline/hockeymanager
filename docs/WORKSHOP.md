# Steam Workshop: mods as packages

Owner-approved item: "Steam Workshop for mods (databases, face packs, jerseys, era databases)." This note is the
design, what is built, and the steps only the owner can take. Built 2026-12-20 on branch `improve-loop` work.

**State:** the game side is built and tested behind a `ModSource` interface. The local mods folder is the only
source today; the Workshop source is a stub that returns nothing until the Steamworks SDK is approved. No
Steamworks account, app ID, key or SDK was touched, and nothing was installed.

---

## 1. The package format

A mod is one folder with a `mod.json` manifest beside its data:

```
lakeland-league/
  mod.json          the manifest (required for new mods)
  preview.png       Workshop preview, PNG or JPEG, 1 MB at most
  database.json     database / era mods: the league (MODDING.md schema)
  faces/<faceId>.png   face packs (any mod may carry faces)
  faces/<faceId>.mask.png   optional shirt mask: the portrait wears the player's club sweater (MODDING.md)
  logos/<logoId>.png   club logos
  kits.json         kits mods: club colours (below)
  skin-tones.json   faceId -> 0..7 (MODDING.md)
  looks.json        faceId -> hair and beard in words (MODDING.md)
  readme.txt        optional notes
```

### mod.json

```jsonc
{
  "manifestVersion": 1,                 // must be 1
  "id": "lakeland-league",              // 3-64 chars: a-z 0-9 and dashes; stable forever (NOT the folder name:
                                        // Workshop folders are item numbers)
  "title": "Lakeland Hockey League",    // 1-128 chars (Steam's title limit)
  "author": "Your name",                // 1-64 chars
  "version": "1.0.0",                   // x.y.z
  "gameVersion": ">=1.0.0 <2.0.0",      // range of game versions: "*", "1.2.3", or comparators >= <= > < =
  "kind": "database",                   // database | facepack | kits | era
  "description": "…",                   // optional, up to 8000 chars (Steam's limit)
  "season": "1987-88",                  // optional label for database/era mods
  "dependencies": ["lakeland-league@>=1.0.0", { "id": "other-mod", "version": "*" }],
  "conflicts": ["some-other-kits"],     // mods that must not run alongside
  "loadOrder": "normal",                // first | normal | last: where a NEW mod lands in the order
  "preview": "preview.png",             // inside the folder
  "tags": ["fictional"]
}
```

Validation (`src/domain/modManifest.ts validateManifest`) lists every problem with its field named
("title: required", "kind: one of database, facepack, kits, era"), not just the first.

Folders from before `mod.json` (the owner's `mods/nhl-ehm` until today) still load: the game makes a manifest up
from what is inside (database.json meta → title/author/season; faces/ → facepack; logos/ or kits.json → kits) and
the Mods screen says so. `mods/nhl-ehm/mod.json` was written 2026-12-20 (git-ignored like the rest of `mods/`).

### kits.json

```json
{ "teams": { "lhl-team-1": { "primary": "#3B2A5E", "secondary": "#8FD3C7" }, "WPT": { "primary": "#007A78", "logoId": "Westpoint_Thunder" } } }
```

Keys are a club's `externalId` or abbreviation (affiliates by `externalId`). Running kits mods are applied, in
load order, to a database mod when a career is built from it.

### Uniforms

The easy way is the game's own editor: Mods, then Uniform editor (or a club's page, Change the sweaters). It writes the
files below into `<userData>/mods/my-uniforms/`, which can be zipped and shared like any other mod.

A club in `kits.json` may carry a `uniforms` block. Here the key may also be the club's **full name**, which works in every
league, the game's own included. Unlike the colours above, uniforms are put on when the game draws a club, so they show in
careers that are already running and come off when the mod is switched off.

```json
{ "teams": { "Northport Glaciers": { "uniforms": {
  "home": {
    "base": "primary",
    "hem":    [{ "colour": "secondary", "width": 5 }, { "colour": "white", "width": 2 }],
    "sleeve": [{ "colour": "#8FD3C7", "width": 5 }],
    "shoulders": { "style": "yoke", "colour": "secondary" },
    "collar": { "style": "laceUp", "colour": "secondary" },
    "numbers": { "font": "serif", "fill": "white", "outline": "secondary" }
  },
  "third": { "sheet": "sheets/northport-third.png" },
  "thirdNights": "often"
} } } }
```

`home`, `away` and `third` are each optional, and so is every line in them: what is left out stays as the club has it.

| Part | What it takes |
|---|---|
| `base`, `pants`, `helmet`, `cuffs`, `gloves` | a colour. A `helmet` you give is worn as given; without one a white sweater goes with a white helmet |
| `hem`, `sleeve` | up to 8 stripes from the edge up: `{ "colour", "width" }`, width in cm (0.1 to 30); `[]` for none |
| `hemShape` | `straight` `wave` `peaks` `zigzag` `arch` `vee` `slant` `steps` `scallops` |
| `pattern` | `{ "style", "colour", "trim" }` with style `chestBand` `sash` `chevron` `crossBelts` `sidePanels` `pinstripes` `blanket` `rays` `raglan` `checkSleeves` `twinBands` `jaggedBand` `centreStripe` `halves` `quarters` `diagonal` `bars` `hoops` `fade` `slashes` `shards` `claws` `bolt` `cross` `diamonds` `checker` `stars` `camo`; `null` takes the club's own off |
| `shoulders` | `{ "style", "colour" }`: `none` `yoke` `contrastShoulders` `capeYoke` |
| `collar` | `{ "style", "colour" }`: `crew` `vNeck` `laceUp` `crossover` `vNeckInsert` |
| `socks` | `{ "base", "stripes" }` |
| `numbers` | `{ "font", "fill", "outline" }`: `block` `serif` `rounded` `angular` `condensed` |
| `name` | the same three, each optional: what is missing follows the number |
| `patch`, `patchImage` | `"crest"` or `"none"`; or a PNG of 32 to 1024 pixels a side |
| `sheet` | a painted sheet: square PNG, 512 to 4096 pixels a side, 4 MB at most |
| `thirdNights` | beside the three sweaters: `never`, `some` (about one home game in six), `often` (one in three) |

A **colour** is `#RRGGBB`, or one of the club's own (`primary`, `secondary`, `tertiary`), `white`, `black`, or `base` (the
sweater's own colour). A picture's path is inside the mod folder: letters, digits, `-`, `_` and `.`, forward slashes.

**Painted sheets.** `examples/mod-examples/uniform-template.png` shows where each garment lies, which way up, and in red
what the game sews on by itself (crest, number, name, patches). Paint over it on a layer of its own and save that layer. Clear
areas keep the kit's colours, so set those to match: helmet and gloves are never on the sheet. The flat drawings (portraits,
2D rink, cards) take the sheet's main colours and its front and back.

**What the game decides.** A number or name that would not read against its cloth is given a colour that does. When the two
clubs would be hard to tell apart, the visitors change. The third sweater is never worn in the playoffs.

**When a file is broken** the Mods screen says which club, which part and why; that part is left out and the rest is worn.
Files are only ever read as text or pictures: sizes are checked before a picture is opened, and nothing in a mod is run.

### Load order and what runs

The Mods screen keeps the player's order (`<userData>/mods-state.json`: switched-off ids + order). New mods land by
their `loadOrder` hint, each after any new mod it depends on. **Later mods win** when two change the same thing
(faces, logos, skin tones and kit colours are looked up from the last running mod first).

A mod is **held back** (listed, not loaded) when: its manifest is broken; its `gameVersion` range excludes this
game; a dependency is missing, switched off, too old or itself held back; it conflicts with a mod that loads before
it; or its id duplicates one already found (local wins over Workshop). A dependency loading *after* its dependant
is a warning only. All of it is in `resolveMods`, pure and tested.

### Saves

Every save now carries `mods` (CareerSnapshot, additive): the database mod the career was built from plus the face
packs and kits running. On load the game compares that with what runs now and asks before loading ("Different
mods": not running / other version / running now but not then). Rosters live inside the save, so a missing
database mod never breaks a career; only faces, logos and colours change.

---

## 2. Where the code is

| File | What |
|---|---|
| `src/domain/modManifest.ts` | Manifest type + validation, version ranges, load order, dependency/conflict resolution, save diff, safe paths, defensive JSON |
| `src/main/modFiles.ts` | File types allowed, size caps, PNG/JPEG/OGG/UTF-8 sniffing, confined path resolution, bounded walk |
| `src/main/modCatalog.ts` | `ModSource` (`LocalFolderSource`, `WorkshopSource` stub), reading a folder, player state, the catalog, kits.json |
| `src/main/modPackage.ts` | Prepare for upload: checks, strip, manifest + preview, `content/` + checklist |
| `src/main/mods.ts` | IPC: `mods:catalog`, `mods:setState`, `mods:preview`, `mods:prepare`, `mods:openFolder`; faces/logos/skin tones from running mods |
| `src/renderer/screens/ModsScreen.tsx` | The Mods screen (title menu → Mods; New Career → Manage mods) |
| `scripts/modding/prepare-upload.mjs` | Prepare for upload from the command line |
| `scripts/dev/mods-snap.mjs` | Photographs the screen on fictional fixture mods in a scratch profile |
| `examples/mod-examples/` | Two fictional example mods (a league and a kits mod that depends on it) |

---

## 3. Safety: mods are data only

- **No code runs from a mod.** The game reads JSON, PNG/JPEG and OGG; nothing is imported, evaluated or launched.
  A test greps the mod code for `require(`, `import(`, `eval(`, `new Function`, `child_process`, `vm`, `spawn(`.
  Programs and scripts found in an installed mod are listed on the Mods screen ("Carries 2 files the game never
  runs") and never packaged.
- **Paths stay inside the mod folder.** Every path a mod names (preview, faces, logos, database) goes through
  `isSafeRelativePath` (no `..`, absolute or drive paths, device names like `con`, alternate data streams, more than
  8 levels) and `resolveInside`, which also follows symlinks/junctions and refuses any whose real target leaves the
  folder. The folder walk never follows links. faceId/logoId keep their strict character allowlist.
- **Size caps:** mod.json 64 KB, database.json 160 MB, other JSON 8 MB, images 4 MB and 4096 px a side, preview
  1 MB, audio 8 MB, text 1 MB, 60,000 files and 2 GB a mod. Checked before reading.
- **JSON parsed defensively:** `parseJsonSafe` caps size before parsing, tolerates a BOM, drops `__proto__` /
  `constructor` / `prototype` keys and caps nesting depth with an iterative walk (no stack overflow). Never throws.
  Cost on the 37 MB real-roster database: ~15 ms over a plain parse.
- **Content, not names:** an image must be a real PNG/JPEG matching its extension; `.ogg` must start `OggS`; text
  must be clean UTF-8 with no NUL bytes.

Tests: `src/main/modSafety.test.ts` (each rule above), plus `src/domain/modManifest.test.ts`, `src/main/modCatalog.test.ts` and `src/main/modPackage.test.ts` (what packaging strips).

---

## 4. Creators: Prepare for upload

On the Mods screen select a local mod and press **Prepare for upload**, or run:

```
node scripts/modding/prepare-upload.mjs <modFolder> [--out <dir>] [--init] [--title ..] [--author ..] [--version x.y.z] [--kind ..]
```

It reads the mod folder (never changes it, except `--init` saving a newly written mod.json into it) and writes:

```
<out>/content/      the mod as players will get it: mod.json + kept files + preview
<out>/preview.png   the Workshop preview
<out>/checklist.txt every check, every file left out and why, the pre-upload checklist
<out>/report.json
```

In the game `<out>` is `<userData>/workshop-staging/<id>`. It strips executables/scripts, links, backups and hidden
files (`*.bak*`, dotfiles, Thumbs.db), file types a mod does not carry, oversize files and files whose contents do
not match their type; checks every JSON parses; runs database.json through the game's own loader
(`validateModDatabase`); flags non-square faces; writes mod.json when missing and a plain preview when there is
none. It only ever clears an output folder it made itself (marker file `.dhm-upload`).

---

## 5. Owner steps for the Workshop (only you can do these)

None of this has been done. In order:

1. **Steamworks partner account and the app.** The app ID comes with the Steam Direct fee (docs/RELEASE-PLAN.md).
2. **Turn on Workshop** for the app: Steamworks → App Admin → Workshop → enable "Steam Workshop"; choose
   "Single item per file, user-uploaded" (ISteamUGC); publish the change.
3. **Workshop tags** (App Admin → Workshop → tags): `database`, `era`, `facepack`, `kits` (the manifest `kind`),
   so players can filter.
4. **Legal agreement:** set the Workshop legal agreement and make sure the store page says real-roster mods are
   community-made (MODDING.md legal note).
5. **Approve the SDK route.** The game needs a Steamworks binding in the main process. The options are native
   modules (steamworks.js, greenworks), which run install scripts and ship binaries: that is a supply-chain
   decision for you (feedback: pin exact versions, `--ignore-scripts`, no native postinstall). Nothing is
   installed until you say which.
6. **Then, in code (one session):**
   - `WorkshopSource` (`src/main/modCatalog.ts`): `available()` = Steam running and the SDK loaded;
     `folders()` = `ugc.getSubscribedItems()` → for each item `getItemInstallInfo(id).folder`. Everything else
     (validation, safety, load order, the Mods screen, saves) already treats those folders like local ones.
   - An **Upload** button beside Prepare for upload: `createItem()` once (store the returned item id in the mod
     folder's `workshop.json`), then `submitItemUpdate` with `content/` as the content folder,
     `preview.png` as the preview, title/description from mod.json, tags from `kind`.
   - Subscribe/unsubscribe events → `getCatalog(true)`.
7. **Steam Cloud:** `mods-state.json` lives beside the saves but outside `saves/`; leave it out of Auto-Cloud
   (a Workshop subscription list is per machine).

---

## 6. Not done yet

- The Workshop itself (§5).
- Crest shapes in kits.json (a club's crest is changed with a logo picture today).
- The `primary`/`secondary`/`logoId` lines of kits.json apply to mod databases only; `uniforms` work in every league.
- An era database is treated like a database (own label and tag). Its season's cap goes in the database's own
  `rules.salaryCap` (ModRules); other era rules (no cap at all, old playoff formats) are not modelled.
- A database opens in its own season: `rules.startYear` (a calendar year), else the first year of `meta.season`
  ("1994-95"), else the game's default. Write each player's `age` as his age in that season (EHM's calendar-year
  rule: the season's first year minus the birth year). A summer start arrives the summer before that season.
- A database can set its own season length: `rules.gamesPerSeason` (40 to 100, games per club in the 32-club,
  4-division shape; another shape moves by the same games). It holds for every season of the career. Absent, each
  season plays the game's rules edition: 82 games in 2025-26, 84 from 2026-27.
- A database can set its own contract rules: `rules.minSalary` (the opening season's dollars; it moves with the cap),
  `rules.maxTermOwnClub` and `rules.maxTermFreeAgent` (whole years, 1 to 10). They hold for every season of the career.
  Absent, a database at the real cap of its season follows the real rules year by year ($850,000 and 8/7 years in the
  summer of 2026, 7/6 once 2026-27 opens); one with a cap of its own keeps 8/7 and a minimum that moves with its cap.
- A database can ask for an old broadcast: `rules.era` is `film` (black and white), `earlyColour`, `videotape`, or `byYear`,
  which follows the season's first year (film before 1967, early colour before 1980, tape before 1998, then today's
  picture). Watched games then open that way by themselves; Settings > Display > Old broadcasts turns it off or picks another.
  Any other word is refused with a message. Dress the clubs of the period with `uniforms` in a kits mod.
- A database with no `rules.salaryCap` opens at the game's default, $95.5M (it was $88M before 2026-12-21).
- The example league opens some clubs over the cap (its synthesised contracts against the default ceiling); a
  `rules.salaryCap` in its database.json would settle that.
- Changing mods mid-career: the Mods screen is on the title and New Career screens only.

---

## 7. The roster editor

Title menu > Roster editor, or New Career > Roster editor. It opens the fictional league (by world seed) or any
installed database **as a copy**, and saves the result as a mod folder of its own: `<userData>/mods/edited-<name>/` with
`mod.json`, `database.json` and `editor.json`. That last file marks the folder as the editor's, and only marked folders
can be overwritten or deleted by it, so the game's league and installed mods are never written to. New Career and the
Mods screen treat an edited league like any other database.

- **The model** is `src/data/rosterEdit.ts` (no React): edits, undo and redo, reset one man or club to the original,
  search and sort, and `issues()`. Errors (short of skaters or goalies, a missing name, two clubs with one
  abbreviation, an impossible age or contract) block Export and Play. Over the cap, an odd sweater number or an odd size is a warning: the game copes with
  those. A league with errors can still be saved, as unfinished work; New Career counts them again and
  refuses to start it.
- **The fictional league as a database**: `src/data/leagueDatabase.ts` writes out the generated league and reads it back.
  `generated.seed` in the file says which world the parts a database does not carry (staff, prospects) come from.
- **Ability and Ceiling** are the file's own 1 to 99 numbers; attributes are 1 to 20. The file holds an age, not a
  birth date.
- **Export and import** are one `database.json`. The file dialogs belong to the main process (`src/main/editedLeagues.ts`),
  an imported file is checked like any mod database, and nothing in it is used as a path.
- **Fields added to the format** (all optional, format version still 1): on a player `potentialAttributes`,
  `consistency`, `rightsDeadlineYear`, `contract.twoWay`; on a club or farm club `tertiary` (a third colour) and `crest`
  (the key of a crest the game ships, `src/data/shippedCrests.ts`); `meta.leagueName`; `generated.seed`.

## 8. Custom league rules

New Career > Rules and modes. The choices live in `src/data/careerRules.ts`, are written into the league when the career
starts (`League.careerRules`) and stay in the save. No choice means no field and the real rules, exactly as before.

| Rule | Real | Other choices | Read by |
|---|---|---|---|
| Season length | 82, then 84 | 56, 70, 82 | the schedule at the start and at every rollover (`League.gamesPerSeason`) |
| Points | 2-2-1 | 3-2-1, 2-2-0 | the table, odds, clinching, and every read of a club's points share (`customRules.ts`) |
| Playoff series | best of 7 | best of 5 | the bracket, the odds, series notes and labels |
| Size of the cap | the real one | 20% or 50% higher | every signing and trade; the floor, the minimum and prices stay on the real one |
| No-trade clauses | yes | none | talks, new deals, extensions; clauses in the database are taken off at the start |
| Waivers | yes | none | send-downs by every club |
| Trade deadline | early March | mid-January, late March | deadline day and the calendar |
| Overtime | 5 min 3-on-3, shootout | 10 min, or 3-on-3 until a goal | both sims, regular season only |
| Salary cap each summer | the real track | never moves, or up 8% | the rollover; floor, maximum and minimum follow the cap |
| Longest contract | 8 and 7, then 7 and 6 | 5 and 4, 8 and 7 | every signing, AI clubs included |
| Draft rounds | 7 | 4, 5 | pick assets, mock drafts, scouts and draft day |

Season length needs the real shape (32 clubs, four divisions of eight); any other league keeps its own. To add a rule,
first check that both sims, the AI clubs, every view and the rollover read it from one place. The new readers go
through `src/engine/league/customRules.ts`, which the Career installs at every start and load.

Left out, because the sim would not honour them everywhere:

- **Roster limits.** 23 and 26 are written into about forty places (call-ups, camp, AI signings).
- **Size of the playoff field.** Seeds, odds and clinching assume eight a conference.
- **No cap at all.** The largest contract, the floor and offer sheets are shares of the cap. 50% higher rarely binds.
- **A lower cap.** Clubs would open over it.
- **No trade deadline.** Deadline day is an event in the calendar.
- **Ties, or straight to a shootout.** Every result in the game has a winner, and overtime goals are part of the stats.
- **The draft lottery.** It was being rewritten when these rules were added.
