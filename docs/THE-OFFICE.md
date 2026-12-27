# THE OFFICE — Phase 1 design (for owner approval)

> Status: **proposal + working prototype**, 2026-10-24. Nothing here is wired into the game yet.
> Inspiration: ESPN NFL 2K5's *Crib*. The GM's office is the game's hub. It fills up over a career
> with things the career actually earned. The phone rings here, a door leads to the meeting room, and
> sitting down at the desk computer opens the FM-style UI we already have.
>
> Feature-freeze note: this is a new system, so it sits behind the 1.0 excellence bar
> (`docs/EXCELLENCE.md`). Phase 1 is scoped so it can ship as an **opt-in hub** that reads existing
> state and changes no sim number.

> **10x pass (2026-12-13):** `docs/OFFICE-10X-PLAN.md` — approved by the owner and P0–P3 built: the
> earning rules tightened, every puck in one glass-front puck case, an item library built in Blender, and
> the club's real arena through the window. The "10x pass" section below is the current state; the
> Phase 1 text after it is kept as history where it differs.

---

> **Binder (2026-12-15):** the archive binder is now a tab of the card binder, which opens over the office
> and as its own screen. Office collectibles also earn card packs: `docs/CARD-PACKS.md`.

## 10x pass — as built (2026-12-13)

| Piece | Where |
|---|---|
| Earning rules (plan §2.3): milestone pucks need half the count in your colours, a historic tier (500 G, 1,000 P, 1,000 GP, 50 SO) or a pick's first tier; one puck per player per stat (a higher tier takes the lower one's stand); first-goal pucks on display only for round 1–2 picks and the first pick of each draft (the rest go to the binder); a first-game lineup card waits in the drawer (the binder) and goes up when that pick reaches 100 games for you, as §2.1 #3 always said; win streaks 12+, point streaks 20+, back-to-back shutouts only in the playoffs; one item per run (a run that finished Ten straight is that whiteboard, showing the run's length); a framed trade needs a top-5% value (rolling sample across seasons) **and** a top-six F / top-four D / starting G moving; the game-7 puck (Down 3–1) sits under a dome on the wall | `src/engine/career/office.ts` (+ tests); `normalizeOffice()` brings a loaded save forward (nothing earned is removed) |
| The puck case: the trophy wall's bottom row, four glass-front bays × two tiers × four stands = 32 (`CASE_CAPACITY`), filled oldest first (reading order from the room); beyond 32 the best stay on the stands (historic tiers, then your picks), all are listed | `office.ts` (`case_00…31`, `casePucks`), view `OfficeView.puckCase`; slots generated from the niche probes in `officeViewer.ts`; the **Puck case** panel in `OfficeHub.tsx` (search, pages of 12) |
| Item library: every solid collectible (the cup, an award trophy per family, puck stands, the game-7 dome, the stick in a shadow box, the mask, ring box, phone, nameplates, the case bay), plates and puck faces engraved at runtime from the stored facts; ≤ 3k triangles each, a loose-part check in the build log | `scripts/blender/office/build_items.py` (headless, seconds) → `$OFFICE_LAB/export/office_items.glb` (out of git, CC0 by construction); loaded by `officeItems.ts` (`itemLibrary`, `buildItem`), procedural fallback when the file is missing |
| The window: the match renderer's arena (`src/render3d/arena.ts`, imported read-only) at true scale from a club-level suite behind the end bowl, drawn first and clipped at the glass; the room drawn over it; a tinted pane with a fresnel reflection of the room; the club's colours, its rafter banners (titles, retired numbers, as on game night), a full house on game days, empty seats and house lights at work level otherwise | `src/render3d/office/officeWindow.ts` (+ test), `officeViewer.ts` (`windowArena` option); the Phase 1 matte stays in the GLB, hidden (`?view=matte` in the harness shows it) |
| QA tools | `office.counts.harness.test.ts` (items per season by kind, fictional + mod DB), `scripts/dev/office-harness/parallax.mjs` (measured parallax on pixels), harness `?kit=0|45|90` (item contact sheet), `?pucks=N` (fill the case), `shoot-app.mjs --clip` |

Round 2 (same day, plan §11): a real stick on a walnut board, a helmet-shaped goalie mask in club
colours, engraved medallions on the shields, printed certificates, items scaled up in the niches, a
warm spot per filled niche, the club's crest board in the centre niche until a Cup, visible case glass.

Round 3 (plan §12): re-baked with the arena glow, a desk lamp and wall sconces, binder/clipboard/clock/
succulent (CC0), the lines whiteboard, a window shot, grade + GTAO + close-up DOF, a new rotary phone.
Art built into `K:/office-lab/r3`, published to `K:/office-lab/export` (the round-2 art kept in
`K:/office-lab/export-r2`).

Round 4 (plan §13): Poly Haven lounge corner (sofa, ottoman, dark-wood coffee table, candleholders,
pendant), a mini bar, a book cabinet, industrial sconces, navy velvet drapes, an ambientCG navy rug and
brushed metal; three CC BY Sketchfab models in the item library (the goalie mask, the MVP trophy, the
goblets); a seventh shot, the lounge, with the club's own prints in its frames.

Round 5 (2026-12-27): the room was rebuilt around its light and around the GM's day.

| Piece | Where |
|---|---|
| **Two bakes**, day and evening, on the same lightmap UVs; only the one on screen is read from disk | `bake_export.py` (`STATES`), art in `$OFFICE_LAB/export-r5` (manifest version 3); the item library stays in `$OFFICE_LAB/export` |
| **The day decides the light**: evening before a home game, sun or cloud by season and city otherwise, rain on a losing run, bottles on the table the summer after a Cup, boxes on day one | `src/render3d/office/officeMood.ts` (+ test): derived from the date and the city, never from the sim's random stream |
| **A street window** on the lounge wall: the city's own skyline (seeded by its name), sky, rain, snow, and a sun that falls on the floor | `src/render3d/office/officeCity.ts` |
| **The club's room**: accent wall, crest rug, niche backs, puck-case cloth and screens in its colours, with its crest | `officeViewer.setClub`, painters in `officeBoards.ts` |
| **Things to use**: the monitor (real mail), the in-tray (its height is the unread count), the whiteboard (next games, lines), the TV (last game, table), the paper (`OfficeView.paper`, only mail the inbox already shows), the framed sweater (`OfficeView.jersey`: the newest retired number, else the captain; with neither, the club's own with its crest, and the pin leads to naming a captain) | `officePins.ts` (+ test) says what is pressed from which view and where it leads; `OfficeHub.tsx` draws the pins and the dock |
| **Keyboard**: Tab and Enter on every pin, left/right along the dock, Esc back. Reduced motion: no glides or sway, a short dip to black | `OfficeHub.tsx` |
| **Made ahead of time**: the files are read on the title screen, and the room is built hidden while the GM reads the desk, a step a turn, only when nothing is being played. It stays standing between visits (three minutes on a Deck or under 8 GB, where it is not made ahead either), is let go the moment a match loads and is made again after | `App.tsx` (`officeWarms`), `src/renderer/lib/idlePace.ts` (+ test), `officeViewer.warm()` |
| **Opened early**: pictures not unpacked yet come as 512 px copies (`office_first.bin`, 2 MB, optional: without it the room only opens slower) and the full ones replace them within seconds, what is on the screen first | `scripts/blender/office/first_look.py` (build step `first`; run it after every export, the copies carry the model's size), `src/renderer/lib/firstLook.ts` (+ test), `officeViewer.sharpen()` |
| **What the first view does not need** (lounge, crowd before a dark house) is made after it | `officeViewer.settle()`, `Arena.raiseCrowd()` |
| **Reopening** hangs only what changed since; a hidden room sleeps while days are played | `OfficeHub.tsx` (`hang`, `asleep`), `useScreenData(…, paused)` |
| **Frame cost**: what stands still and looks alike is merged after dressing (picking still works on the originals); no contact shadows while the camera travels; a room at rest is drawn a few times a second | `src/render3d/office/officeBatch.ts` (+ test), `officeViewer.tick()` |
| Pictures, opening time and frame cost in the real app | `scripts/dev/office-snap.mjs` |

What reads as a result comes only from the dashboard and the inbox, so the room never knows more than the desk does.

### Third-party art credits (CC BY 4.0 — must ship in the in-game credits)

The office art pack uses these CC BY 4.0 models (https://creativecommons.org/licenses/by/4.0/); the
full list with links lives in `$OFFICE_LAB/ASSETS.md`. Planned in-game line (Credits screen, "Office
art"): *Hockey Goalie Mask by matýsek; Golden Trophy by Incg5764; Antique Trophy Goblets by
Mad_Lobster_Workshop — CC BY 4.0, via Sketchfab. Office props and materials from Poly Haven and
ambientCG (CC0).*

Engine numbers live as named constants in `office.ts` (`TEAM_STREAK_MIN`, `POINT_STREAK_MIN`,
`isHistoricTier`, `CASE_CAPACITY`). The trophy-wall camera moved a step back and up (all four case bays
clear the guest chair); niche nameplates are brass plates fixed flush to the shelf lip (no more loose
wedges). Building the art: `npm run build:office` runs the new `items` step; on an existing art folder
`blender -b --factory-startup -P scripts/blender/office/build_items.py` adds the library in seconds,
no re-bake.

## Phase 1 — as built (2026-10-30)

The owner's calls (delegated, final): warm walnut kept with a light material pass beside Clean
Broadcast; art out of git; a loaded career opens at the desk with the office one click away (topbar
**Office** button or **O**); the window stays at the end of the rink; additive views/protocol only;
trophy names from league/mod data (`ModDatabase.rules.trophyNames` → `League.trophyNames`; the
fictional DB uses its own names such as "Continental Cup", "Regular Season Shield").

| Piece | Where |
|---|---|
| Local art build: fetch CC0 Poly Haven (public API, writes `$OFFICE_LAB/ASSETS.md`) → 2D art → Blender build → Cycles bake + 16 slot light probes → WebP GLB (28.6 MB) | `npm run build:office` (`scripts/blender/office/build.mjs`; `--from`, `--only bake\|export`, `--force`); output `$OFFICE_LAB/export` (default `K:/office-lab/export`) |
| Art lookup + fallback | `src/main/officeArt.ts` (`$HOCKEY_OFFICE_ART` → `<userData>/office` → dev `$OFFICE_LAB/export`); missing art = Office button disabled with the reason, a failed load closes the office with a toast |
| Collectibles (15 kinds), challenges (22), wall placement, evolution | `src/engine/career/office.ts` (+ `office.test.ts`, `office.career.test.ts`); hooks in `career.ts`; save field `CareerSnapshot.office` |
| Plaque/card pools | `src/engine/story/officeCopy.ts` (facts-gated variants; the bare fallback only when no factual line fits) |
| Views / protocol (additive) | `OfficeView`, `OfficeItemView`, `OfficeChallengeView`; `getOffice`, `markOfficeSeen` |
| Hub UI | `src/renderer/components/OfficeHub.tsx` (hotspots, wall list, cards, challenges, binder, meeting doors, call log) |
| Item kit + slot lighting | `src/render3d/office/officeItems.ts` (procedural models, engraved plates, paperwork drawn from the stored facts), per-slot PMREM probes + contact shadows in `officeViewer.ts` |
| Real-app capture | `scripts/dev/office-harness/shoot-app.mjs` (+ `office.scratchSave.harness.test.ts` to make a scratch save) |

Wall rules (fix 2026-10-30): no blank baked nameplates. A niche gets its engraved plate only when an
item stands in it, and puck stands carry their own. The header counts the trophy wall ("N on the
trophy wall · M around the room") separately from the desk, credenza and door wall. The shelf LEDs are
one continuous strip per shelf. `shoot-app.mjs` checks that every wall item is on screen and
unoccluded in the wall shot (`itemVisibility()`).

Evolution in Phase 1: day-one moving boxes (gone after the first season), the wall/shelves/desk
filling in, engraved niche nameplates once a niche holds something, overflow to the archive binder,
a lit/full arena on a home game day and house lights down otherwise, a warmer grade in the playoffs,
the door sidelight glowing when a meeting is waiting, a glass case on the Cup niche for a dynasty,
and an office tier label (1–3). **Phase 2:** separate tier bakes (§4), a second (off-day) matte, the
GM's name on the door, real portraits in the draft photos, the move-clubs packing flow, the desk-first
"Put it up" placement choice, and the meeting room itself (Phase 3 rooms).

## 0. The prototype (what exists today)

| Piece | Where |
|---|---|
| Blender build scripts (procedural room, desk, built-ins, door, props; Poly Haven CC0 furniture) | `K:/office-lab/scripts/` (mirrored in the repo at `scripts/blender/office/`; no assets): `fetch_polyhaven.py`, `build_arena.py`, `make_textures.py`, `build_office.py` |
| Arena matte seen through the window (stylised bowl, fictional crest, about 20,000 seats, each a fan or an empty chair) | `K:/office-lab/gen/arena_matte.png` |
| Lightmap bake + equirect env + GLB export | `K:/office-lab/scripts/bake_export.py` → `K:/office-lab/export/` |
| Real-time viewer (lightmaps, IBL, fixed shots, glides, hotspot picking) | `src/render3d/office/officeViewer.ts`, `officeGlide.ts` (+ test) |
| Standalone harness + headless capture | `scripts/dev/office-harness/` (`vite.config.mjs`, `main.ts`, `shoot.mjs`, `encode_clip.py`) |
| Stills, clip, Blender comparison renders | `.cache/office-prototype/` |
| Asset licences | `K:/office-lab/ASSETS.md` (all CC0, Poly Haven) |

**How the look is made.** Cycles bakes the diffuse lighting (direct + bounce, no albedo) for every
static surface into three 4096² lightmaps (room shell, furniture, props), denoised with OIDN. The
GLB carries each lightmap in the emissive slot on UV1; the viewer moves it to `material.lightMap`.
Reflections come from an equirect render of the room (PMREM), with the panorama's diffuse removed
on lightmapped surfaces and its reflections occluded where the bake is dark. No dynamic lights. The
window is a matte painting: the arena is rendered once from a suite at the end of the rink and shown
at a gentler pitch and a narrower angle than it was shot at, so the whole bowl reads in the glass.
AgX tone mapping on both sides, so Blender and three.js agree.

**Camera.** Five composed first-person shots (`hero`, `computer`, `phone`, `trophies`, `door`),
smootherstep glides along a slightly bowed path, the aim trailing the eye a touch so it reads as a
head turn. No avatar, no walking, no free look.

---

## 1. The office as the hub

### 1.1 Hotspots

| Hotspot | Looks like | Click does | Ties into |
|---|---|---|---|
| **Computer** | Monitor on the desk showing a live thumbnail of the dashboard | Glide to the seated shot, then cross-fade into the full FM shell at the Home screen. `Esc` / the sidebar's new *Office* item glides back out. | Existing shell (`App.tsx`, `NavContext`), unchanged inside. The monitor texture is a cheap render of the current `DashboardView` headline + next game. |
| **Phone** | Desk phone; red message LED, display shows the caller | When `pickCall()` (`src/renderer/lib/phoneCalls.ts`) returns a call, the handset LED blinks and the phone rings in the room. Click = glide to the phone shot and open the existing `PhoneCallOverlay` with that call. No call = the call log (last 10 calls, who and why). | `pickCall` ranking (owner > blockbuster GM offer > serious player concern) stays the single source of truth. The office only changes *where* the ring is heard. |
| **Meeting-room door** | Walnut door, frosted sidelight that glows when someone is waiting | Glide to the door; the door opens on the meeting room (Phase 3 room; Phase 1 = the existing meeting overlay). Light behind the glass = a convened meeting is due. | `BoardMeetingScene` (`boardMeeting.ts`), `StaffMeetingScene` (`staffMeetingScene.ts`), `ScoutMeetingScene` (`scoutMeeting.ts`), agent negotiations (`NEGOTIATION-CONVERSATIONS.md`), and every `PlayerInteraction` with `inPerson: true` (the coach about a feud, a player at your door). The knock is the in-person version of the phone. |
| **Trophy wall** | East built-in: 10 lit niches, a puck rail, frames | Glide to the wall; hover an item for its plaque, click for its card (story text, date, linked player profile, chronicle headline). | Collectibles (§2), Wrapped (`wrapped.ts`) for the "this was the year" link. |
| *Window* (Phase 1.5) | The arena | Game day: the bowl is lit and full; click = match center / "To game". Off day: house lights at half, empty seats (second matte). | `matchNight.ts`, schedule. |

### 1.2 Rules that keep the hub from getting in the way

- **Never slower than the menu.** From any screen, the office is one click away and the computer is
  one click from the office. A setting "Start at the desk" skips the room on launch; the room is
  never a forced stop between days.
- **Continue lives on the desk too.** The monitor shows the same Continue label as the topbar
  (`continueLabel`), clickable from the hero shot.
- **Autopilot never sees it.** The office is a view; autopilot drives the career layer and is
  unaffected. Nothing in the office gates progress.
- **The renderer sleeps.** While the shell is open the office WebGL context is paused (no rAF) and
  disposed after 60 s hidden. The GLB is cached for the session.
- **Hidden numbers stay hidden.** Plaques and cards speak in facts and words, never ratings.

---

## 2. Collectibles from real career events

Every item is **derived from the chronicle and the record book**, written once at the moment it is
earned (so it survives chronicle pruning and rollovers), and carries the facts it was built from.
User involvement is the gate: an item exists only when `userInvolved` (or the player's rights belong
to the user's org at the time).

### 2.1 Categories, exact triggers, display

| # | Item | Exact trigger (existing state) | Display |
|---|---|---|---|
| 1 | **Milestone puck** | `emitCareerMilestones`: a key `${pid}:g|p|gp|so:${n}` fires for a player in `ownOrgIds()` (tiers `GOAL_MILES` 100…800, `POINT_MILES` 500…2000, `GAME_MILES` 500/1000/1500, `SHUTOUT_MILES` 25…100). **Since 2026-12-13:** only when at least half the count came in your colours, the tier is historic (500 G, 1,000 P, 1,000 GP, 50 SO), or it is a pick's first tier; one puck per player per stat. | Puck on an angled walnut stand with its number printed on the face, brass plate. Lives in the **puck case** (bottom row of the trophy wall), oldest first. |
| 2 | **First NHL goal (your pick)** | Chronicle `milestone` with `details.moment === 'firstGoal'` whose player's provenance has `draftedBy === userTeamId` **and** `draftYear` inside this GM's tenure. **Since 2026-12-13:** on display only for round 1–2 picks and the first pick of each draft; later picks' firsts go to the binder. | The game puck, "1ST" on its face. In the puck case. |
| 3 | **First NHL game (your pick)** | Chronicle `debut` (or first `gp` for the player) for a pick drafted on your watch. | Lineup card from that night, framed small. Desk drawer → wall when the pick reaches 100 GP. |
| 4 | **Draft-day photo** | Chronicle `draftPick` for the user club, round 1 (or the first pick of each draft). | Framed photo: the kid in your sweater at the podium (Phase 2 portrait from the facepack; Phase 1 a crest card with his name). Wall frames. |
| 5 | **Division title** | Season end: user club first in its division (standings at `archiveSeason`). | Felt pennant, team colours, year. Door-side wall, hung in a row. |
| 6 | **Best record in the league** | `SeasonArchive.presidentsTeamName === userTeam.name`. | Silver plate on a walnut shield. Trophy wall. |
| 7 | **Conference champions** | Chronicle `playoffSeries` won by the user club in the conference final round. | Pennant with the gold trim + a puck from the clinching game. |
| 8 | **The Cup** | Chronicle `championship` with the user club in `teamIds`. | The replica (the prototype's centre piece) in the merged centre niche; a ring box on the desk the first summer. The real trophy name follows the league ruleset string, never hard-coded in the office. |
| 9 | **Big trade** | Chronicle `trade` with `userInvolved`, where the trade's value is in the league's top 5% (a rolling sample across seasons) **and** a top-six forward, top-four defenceman or starting goalie moves either way (since 2026-12-13; a first-round pick alone no longer frames it). | Framed trade call sheet: both sides' `ChronicleAsset.label`s, date, the other GM's name. Wall frames. A **hindsight sticker** is added at the next Wrapped when HINDSIGHT has a verdict on it. |
| 10 | **Award (your player)** | `recordsState.awards` entry (NHL scope) whose player was on the user club that season. | Small trophy model per award family (MVP, scoring title, top goal scorer, best D, rookie, best goalie). Trophy wall. |
| 11 | **Record broken** | Chronicle `recordBroken` with `userInvolved`. | Framed record-book page: the old mark, the new mark, the names. Trophy wall top row. |
| 12 | **Streak** | User club wins 12 straight; a skater's point streak reaches 20; a goalie posts back-to-back shutouts in the playoffs (since 2026-12-13; was 8 / 12 / any back-to-back). A run that completes Ten straight is that challenge's whiteboard. | Whiteboard in the corner with the streak count in marker; the stick from the night it ended (signed). |
| 13 | **Retired number** | A `team.retiredNumbers` entry added during this GM's tenure for a player who played for him. | Framed sweater, the number, years. The south wall (becomes visible in later shots). |
| 14 | **Hockey-soul moments** | `hockeySoul.ts` events that already fire: the Cup's day at a player's hometown (`dayWithTheCup`), the Conn Smythe (`connSmythe`), playoff beards (`beardsLine`). | Polaroids pinned to a corkboard on the credenza; the Conn Smythe photo framed. |
| 15 | **Kept promise** | Chronicle `promise` resolved `met` (board meeting commitments). | The owner's letter, framed small, desk-side. A `missed` promise leaves nothing (no punishment items). |

### 2.2 Story text (plaques and cards)

Two layers per item, following `.claude/skills/game-writing/SKILL.md`:

- **Plaque** — engraved label, PA/UI voice. Terse, no sentence where a label works.
- **Card** — what you read when you click it. Beat-writer voice: the fact first, then one telling
  detail from state. 1–3 sentences. Every slot is a fact the trigger already holds; a variant whose
  claim the facts cannot support is not selectable.

Pools are written 5+ deep per item kind, equal-specificity siblings, picked with `pickStable` keyed
on the item id so the card never changes between visits. Sample variants (real pools go in
`src/engine/story/officeCopy.ts` and into the prose-audit harness coverage):

**Milestone puck** — plaque: `{NAME} · {N}TH CAREER {STAT} · {DATE} VS {OPP}`
- "{name} got his {nth} {stat} against {oppShort} on {date}. {nGamesForYou} of them came in your sweater."
- "{nth} career {stat} for {name}, at {arena}. He was {age} and in his {seasonsWithClub} season with the club."
- "{name} reached {n} {stat}s on {date}. The puck came back to the bench in the first intermission."
  *(the last only when the goal was scored in the first period)*

**First NHL goal, your pick** — plaque: `{NAME} · FIRST NHL GOAL · {DATE}`
- "You took {name} {pickOrdinal} overall in {draftYear}. {gamesToFirst} games later he scored against {oppShort}."
- "{name}'s first goal, {date}, assisted by {assist1}. He was a {round}-round pick of yours in {draftYear}."
- "{gamesToFirst} games, then one off {goalie}. {name}, drafted {draftYear}, round {round}."

**Big trade** — plaque: `TRADE · {DATE} · WITH {OTHER_CLUB}`
- "You sent {outList} to {otherClub} for {inList}. {otherGm} made the call."
- "{date}: {inHeadliner} in, {outHeadliner} out. {otherClub} also got {outRest}."
- Hindsight sticker (added at Wrapped, only with a HINDSIGHT verdict): "Two years on: {inHeadliner} {inPoints} points for you, {outHeadliner} {outPoints} for them."

**The Cup** — plaque: `{CUP_NAME} CHAMPIONS · {YEAR}`
- "{teamName} beat {finalOpp} {seriesResult} in the final. {connSmythe} took the playoff MVP."
- "{year}. Game {clinchGame} against {finalOpp}, {clinchScore}. {captain} lifted it first."
- "The first one in {yearsSinceLast} years for this club." *(only when the archive has a prior title; else)* "The first in club history."

**Division title** pennant card:
- "{teamName}, first in the {division} at {wins}-{losses}-{otl}. {pointsAhead} points clear of {secondTeam}."
- "{points} points and the {division}. {topScorer} led the club with {topPoints}."

**Streak whiteboard**:
- "{n} straight, {startDate} to {endDate}. It ended at {endOpp}, {endScore}."
- "{name}'s point streak: {n} games, {g} goals and {a} assists."

**Award**:
- "{name} won the {award} with {value}. He was on a {contractYears}-year deal you signed in {signYear}." *(only when the user signed him)*
- "{award}, {year}: {name}, {value}."

Banned in all of it: the AI tells in §2 of the skill ("testament", "journey", "a night to remember",
summary endings). The audit harness runs over the pools before they ship.

### 2.3 Placement and the empty wall

The wall is a grid of **slots** with a category affinity (puck rail, centre niche, top row, frames,
pennants). Items land in the first free slot of their affinity, newest at eye level. Empty slots are
shown honestly: a blank brass nameplate and LED light on an empty shelf. That is the "fills up" read
in the prototype (three of ten niches are empty). When a category overflows, the oldest items move
to the **archive binder** on the credenza (still browsable) and the wall keeps the best of each kind
(Cups first, then records, awards, titles, milestones).

New items arrive **on the desk first** (a box, a frame lying flat) with the card open; clicking
"Put it up" places it. One click, skippable ("place automatically" is the default).

---

## 3. Challenges (2K5-style) that unlock rarer items

Fairness rules (the "fun over realism" memory): a challenge is completed by playing the career well,
never by playing it weird. None needs a roster move that hurts the team, none rewards churn, none
has a failure state, and autopilot seasons count exactly like manual ones (autopilot is never
penalised). Every check reads existing state. All are once per career unless marked.

| # | Challenge | Completes when | Unlocks |
|---|---|---|---|
| 1 | **Homegrown** | 8+ of the dressed 20 in a playoff game were drafted by you. | Framed team photo, "drafted here" ribbon. |
| 2 | **Late-round find** | A pick of yours from round 4 or later plays 200 NHL games for the club. | His draft card, signed. |
| 3 | **Steal of the draft** | A pick outside the top 60 finishes a season top-6 F / top-4 D by TOI on your club within five years of his draft. | Scouting report framed, the scout's name on it. |
| 4 | **Man of his word** | Every board promise `met` for three straight seasons. | The owner's handwritten note. |
| 5 | **Won the trade** | Two seasons after a trade, Wrapped HINDSIGHT rates it a clear win for you. | Gold hindsight sticker on that trade's frame. |
| 6 | **Worst to first** | Playoffs the season after a bottom-five finish. | Newspaper front page, framed. |
| 7 | **The goalie whisperer** | A goalie you acquired posts a .915+ save percentage over 50+ starts for you in a season. | His mask, signed. |
| 8 | **Captain's letter** | A captain you named wears the C for five seasons. | The game-worn C, framed. |
| 9 | **Ten straight** | A ten-game winning streak. | Streak whiteboard in gold marker. |
| 10 | **Road warriors** | Win a playoff series without home ice. | Bus-trip photo. |
| 11 | **Down 3–1** | Win a series after trailing 3–1. | Game 7 puck. |
| 12 | **Quiet room** | A season with no trade request and no open feud. | Dressing-room nameplate set. |
| 13 | **Farm to table** | Three players you developed in the AHL each play 40+ NHL games for you in one season. | Affiliate pennant. |
| 14 | **Rivalry owned** | Win the season series against your top rival (`rivalriesState`) three years running. | Rival's pennant, upside down. |
| 15 | **Rookie of the year, ours** | A player you drafted wins the rookie award. | Mini rookie trophy. |
| 16 | **Rebuild done right** | Within four seasons of a sub-.450 season, win the division. | Blueprint frame (the plan, dated). |
| 17 | **Good word** | GM reputation standing (`gmReputation.standing`) 75+ at season end. | The league's executive nameplate. |
| 18 | **Deadline ace** | A player acquired at the deadline scores 10+ playoff points that spring. | Deadline-day phone (a second, vintage handset on the shelf). |
| 19 | **Back-to-back** | Two Cups in a row. | Second ring box, the pair on the desk. |
| 20 | **Dynasty** | Three Cups in five seasons. | The Cup niche gets a dedicated light and a glass case. |
| 21 | **One club man** | A player you drafted plays 1,000 NHL games, all for you. | His sweater, retired-number frame (if the club retires it). |
| 22 | **Everybody eats** | Four 20-goal scorers in one season. | Signed team stick. |

Explicitly rejected (degenerate): "make 20 trades in a season", "win with the lowest payroll",
"never re-sign anyone", anything timed to the minute, anything that fails you.

---

## 4. How the office evolves over a career

- **Day one.** Boxes on the floor, empty niches, a blank nameplate on the door, the previous GM's
  nail holes. The phone works; the wall is bare.
- **First season.** The wall stays honest: two or three pucks, maybe a pennant. The desk collects
  what you dealt with this year (the trade sheet, the draft card).
- **Office tier.** When the owner's budget and the GM's standing rise (board meeting outcomes, a
  title, a long tenure), the club offers a better office: Tier 1 modest (current prototype minus the
  built-ins), Tier 2 built-ins and the leather chair, Tier 3 the corner suite with the bigger
  window. Each tier is a separate baked GLB with the same slot names, so items carry over.
- **The season shows.** Game day the bowl is full and lit; off days it is dark. Playoffs: a beard
  photo board, the room lights go warmer. Hot seat: the owner's letter sits unopened on the desk.
- **A move.** Fired or hired away: the next club's office in its colours, the items packed in boxes
  on day one, then unpacked to the new wall (the career's items are the GM's, not the club's; club
  banners stay behind).
- **Decades.** The archive binder thickens. The wall becomes a curated best-of and the binder holds
  the rest, so year 20 looks earned without looking like a storage room.

---

## 5. Later phases

1. **Mirror and the GM avatar.** A mirror by the door; click = customise (suit, tie, glasses,
   hairline, age that advances with the career). The avatar is a single head-and-shoulders bust for
   now, reused in the GM-box cutaways. Assets: the existing mocap / Blender pipeline, no new engine.
2. **GM box during games and broadcast cutaways.** A second baked room (the press-level box) with
   the same viewer. The match renderer's director (`requestCut`, S7 camera) gets a new cut kind:
   after a goal for/against, a two-second cutaway of the GM's reaction, chosen from the score state
   (reactions are clips, not physics). Never during live play, only at stoppages, like the S7 rule.
3. **Rooms: interview, combine, draft day.** The door leads to a meeting room that dresses for the
   event: the interview table (`interview.ts` questions), the combine testing floor (scouting
   reads), the draft-day war room with the board on the wall (`scoutDraftRead`, the real draft
   flow). Each is a baked room plus the existing scene UI on top.
4. **Weekly highlight show.** A SportsCenter-style package once a week in-season: top five plays
   from the match engine's event stream (goals with xG, saves, hits), a desk anchor reading pool
   copy, the standings strip, one feature on your club. Rendered by the match renderer's replay
   system; copy from the Feed / beat-writer pools. Plays from the TV on the office credenza.
5. **The "VIP" profile — rival GMs learn your habits.** A per-GM read of the user built from what he
   actually does: trade frequency, positions he pays for, deadline buyer or seller, how hard he
   bargains, promises kept. Rival GMs open calls differently ("You always want a right-shot D"),
   and the AI's pricing tilts *only within* existing bounds (never widen a lever; see
   `LEVER-AUDIT.md`). It extends `gmReputation.ts` (which already tracks contacts, strikes and
   standing) with a `tendencies` block. Visible to the user on a "How the league sees you" card
   in the office binder, so it is never a hidden punishment.

---

## 6. Data and contract changes (additive only)

| Area | Change | Notes |
|---|---|---|
| Save (`CareerSnapshot`) | Optional `office?: OfficeState` = `{ items: CollectibleItem[]; slots: Record<string, string>; challenges: Record<string, { done: boolean; year?: number }>; tier: 1 | 2 | 3; seenCallIds?: string[] }` | Envelope `version` stays 1 (optional field, old saves load with an empty office). |
| `CollectibleItem` | `{ id; kind; year; day; playerIds; teamIds; chronicleId?; facts: Record<string, string | number>; plaque: string; card: string; slotAffinity }` | Text written once at earn time and stored, like Wrapped cards, so it survives pruning. |
| Career layer | `officeTick()` after the existing chronicle writes (milestones, season end, Wrapped) that turns triggers into items; pure builder `collectiblesFrom(...)` in `src/engine/career/office.ts` | Zero sim impact: reads only. |
| Copy | `src/engine/story/officeCopy.ts` pools + prose-audit coverage | Skill rules, `pickStable`. |
| Views (`views.ts`, frozen) | **Add** `OfficeView` (items, slots, challenges, tier, the monitor summary). No existing type changes. | Needs the owner's OK to touch a frozen file, additive only. |
| Protocol (`protocol.ts`, frozen) | **Add** `getOfficeView`, `placeCollectible`, `setOfficePrefs` requests. | Same. |
| Renderer | New screen `office` (`OfficeScreen.tsx`) hosting `OfficeViewer`; `NavContext` gets the id; the sidebar gets "Office". Phone ring routed through the existing `PhoneCallOverlay`. | |
| render3d | `src/render3d/office/` (exists as prototype): slot system, item kit GLB (pucks, frames, pennants, trophies), per-niche light probes so items added after the bake sit in the baked light (a small SH probe and a contact-shadow decal per slot). | Items are not in the bake by design. |
| Assets | Office GLBs per tier + the item kit, shipped under `src/render3d/assets/office/` once the owner approves. Poly Haven CC0 (licence file alongside). Budget: ≤40 MB per tier (KTX2 / WebP lightmaps; the prototype GLB is ~95 MB with PNG lightmaps). | Never the owner's Fab assets. |

### Effort (focused sessions)

| Phase | Scope | Estimate |
|---|---|---|
| **1a** Office hub | Office screen, hotspots to existing UI (computer/shell, phone overlay, meetings), monitor summary, start-at-desk setting, renderer sleep. Uses the prototype GLB. | 2–3 sessions |
| **1b** Collectibles | `OfficeState`, triggers for the 15 kinds, copy pools + audit, slot placement, item kit (6–8 models), probes/decals, card UI. | 4–6 sessions |
| **1c** Challenges | 22 checks over existing state, unlock items, binder page. | 2 sessions |
| **1d** Evolution | Day-one boxes, game-day/off-day mattes, tier 1 and tier 3 bakes, move-clubs flow. | 3–4 sessions |
| 2 | Mirror + avatar bust | 3–5 sessions (art-heavy) |
| 3 | GM box + broadcast cutaways | 3–4 sessions |
| 4 | Interview / combine / draft-day rooms | 2 sessions each |
| 5 | Weekly highlight show | 4–6 sessions |
| 6 | VIP profile (rival GMs learn your habits) | 3 sessions (engine) + 1 (UI) |

---

## 7. Decisions for the owner

1. **The look.** Is the prototype's "warm walnut suite over a stylised bowl" the direction, or should
   the office go further toward the clean-stylised broadcast look (flatter colours, fewer textures)?
   The materials are plain PBR + baked light, so either way is a material pass, not a rebuild.
2. **Commit the assets?** The .blend, Poly Haven props and baked GLB are outside the repo
   (`K:/office-lab/`). Commit them (CC0, ~95 MB today, ~40 MB after compression) or keep the office
   as a downloadable art pack?
3. **Default landing.** Should a loaded career open in the office (2K5) or at the desk (FM), with the
   other one a setting?
4. **Where the office is.** The prototype puts it in a suite at the end of the rink, looking down the
   ice. Alternative: centre-ice press level (more ice in the window, less bowl).
5. **Frozen contracts.** Phase 1 needs additive types in `views.ts` and `protocol.ts`. OK to add?
6. **Trophy naming.** Plaques use the league ruleset's trophy names (the code already says
   "Stanley Cup" in places). Keep, or route every office string through the fictional-default
   naming so a real-roster mod supplies the real names?
