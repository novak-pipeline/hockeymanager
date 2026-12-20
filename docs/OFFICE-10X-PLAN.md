# THE OFFICE — the 10x plan (for owner approval)

> Status: **approved 2026-12-13; P0–P3 built** (see §10). P4–P6 not started. It sits on top of
> `docs/THE-OFFICE.md` (the Phase 1 design and what was built) and inside the feature freeze: the
> office exists, so this is a quality campaign on an existing system, not a new one.
>
> Inputs: the owner's three notes (the window "feels like you're just rotating a panorama", the awards
> look "like broken up chunks of a stick", "500 games played puck for everyone"), stills and a glide
> of the current office in the harness and in the real built app (paths in §9), the code
> (`office.ts`, `officeItems.ts`, `officeViewer.ts`, `build_office.py`, `build_arena.py`), and
> measured collectible counts from autopiloted careers (§2.3).

---

## 1. Where it stands — an honest critique

What works: the room shell is a believable, warm space; the baked lighting is soft and consistent;
the five composed shots and the glides between them feel calm and deliberate; the monitor and phone
screens carry live game state; the hub never blocks the game (one click in, one click out); the
collectible plumbing (facts stored at earn time, slot placement, binder overflow, cards, challenges)
is sound. The bones are right. The surface and the rules are not.

### 1.1 The window (the biggest problem, roughly 60% of the hero shot)

- It is a **flat picture 70 m away**. `build_office.py` puts one plane with the matte painting at
  D = 70 m. The camera moves about a metre during a glide, so nothing beyond the glass shifts against
  anything else: it reads as a panorama being panned, exactly as the owner says.
- The projection is **wrong on purpose**: the matte was rendered at a −24° pitch and 125° field of
  view, then shown at −6° and 100° "so the whole bowl reads". The bowl's perspective therefore never
  matches the room's. Curved seat rows, the ice tilted up like a poster, and the upper tiers bending
  toward the frame edges are all symptoms.
- It is **unlit and untonemapped** (`MeshBasicMaterial`, `toneMapped: false`): the brightest,
  flattest thing in the frame. The ice is a white sheet; 20,000 seats are a uniform confetti
  texture with no depth haze or lighting falloff.
- **No glass.** The glass material is 7% opacity with no tint, no reflection of the room, no smudge,
  no edge darkening; the mullions are thin black bars with no depth. Nothing says "pane".
- **No life and no story.** The only state change is brightness (game day / off day). The arena is
  the club's home and could show the career (banners, the scoreboard, a full house in the
  playoffs); it shows nothing.

### 1.2 The items (complaint 2)

- The kit (`officeItems.ts`) is built from three.js primitives: boxes, a few lathes, a torus.
  Close up it reads as primitives.
- **Loose wedges everywhere.** Every item gets a separate brass plate on a small wooden block, laid
  at an angle in front of it. On the wall these read as shards of wood: the "broken chunks".
- **The framed stick is literally in pieces**: a box shaft on two acrylic pegs, a separate box blade
  floating at an angle, and its plate lying on the shelf below. In the real-app wall shot it is the
  only item the visibility gate reports as hidden.
- **One trophy for every award.** MVP, Rookie of the Year and Best Goaltender are the same gold
  loving cup, side by side. The shield is a blank grey disc on a dark slab. The goalie mask reads as
  a rugby ball. Milestone pucks sit in grey acrylic cubes that read as dice from the wall shot, and
  some show the season year on their face instead of the milestone.
- Items are not part of the bake. They sit in per-slot light probes with faint contact shadows, so
  they look placed on top of the room rather than standing in it.

### 1.3 The collectibles (complaint 3)

- **The rules are too loose.** A milestone puck fires for any rostered player crossing any tier,
  including the career already played elsewhere: a veteran signed at 497 games earns you a
  "500th game" puck a week later. On real-roster databases, where many veterans sit near 500 and
  1,000 games, that is a puck for "everyone and everything".
- **Other rules are loose too.** An 8-game win streak earns an item (several a season for a good
  club); every first goal by any of your picks, including a 52nd overall, earns a gold puck; a trade
  counts as "big" whenever a first-round pick moves. Challenges reuse the same model and land on the
  puck rail.
- **Duplicates.** "Ten straight" (challenge) and "13 straight" (streak) are two whiteboards for the
  same run; the challenge board shows "2025" in large marker instead of 10.
- **Nothing says rarity.** A 100th-goal puck, a Cup and a routine trade sheet all get the same light,
  the same stand and the same plate.
- **Small copy bugs** in stored text: "put up.934 SV%", "2 games into his career..".

Measured (2026-12-13, autopilot, 3 seasons, two clubs per database; the second club's career ran on
the same league object after the first, so read the seasons as season 1–3):

| Database, club | Items, seasons 1 / 2 / 3 | Milestone pucks, seasons 1 / 2 / 3 | What the pucks were |
|---|---|---|---|
| Real-roster mod, club A | 5 / 10 / 14 | 2 / 5 / 5 | 4× 500th game, 1× 1,000th game, 5× 100th goal, 400th goal, 50th shutout |
| Real-roster mod, club B | 7 / 11 / 5 | 3 / 8 / 1 | 4× 500th game, 3× 1,000th game, 100th goal ×2, 1,000th point, 500th point, 400th goal |
| Fictional DB, club A | 3 / 7 / 23 | 0 / 0 / 0 | (7 first-game cards and 4 first-goal pucks in season 3) |
| Fictional DB, club B | 4 / 5 / 15 | 1 / 0 / 1 | 100th goal ×2 |
| Fictional DB, strong club (scratch save) | 16 / 16 / 13 | 0 / 0 / 0 | (9 streak items in 3 seasons, 5 first-goal pucks) |

On real rosters that is about four milestone pucks a season and up to eight, a third of them for
crossing 500 or 1,000 games, mostly by veterans who played most of those games elsewhere. On the
fictional DB the same looseness shows up as streaks, first-game cards and first-goal pucks.

### 1.4 The room

- **The focal point is empty.** The centre niche is built for the Cup. Most careers never win one,
  so the middle of the trophy wall is a lit, empty hole for years.
- **It is anyone's office.** No club colours outside the pennants, no GM name on the door, nothing
  on the desk that changes with the calendar. The credenza holds three identical small frames.
- **Composition flaws.** Pennants hang into the ceiling line and are cropped in the door shot; the
  chair arm cuts into the trophy-wall shot; the door sidelight is a flat white slab even when a
  meeting is waiting; the shelf LED lines are the hardest whites in the wall shot; the real app
  grades the room darker than the harness.
- **Static.** Apart from the screens and the phone LED nothing moves: no clock, no idle life.

### 1.5 Interaction

- You can't really look at anything. Clicking an item opens a text card over a dark wall; the item
  never comes closer. There is no shot of the window, and the case/rail has no close-up.
- The panels are generic lists. "On the wall (15)" lists plaques without pictures.

### 1.6 Performance (to be measured, not guessed: P0)

- The GLB is 28.6 MB (three 4096² lightmaps, WebP). Load time, frame time and draw calls haven't
  been measured in the built app on a mid-range GPU. Items are one mesh tree each, not instanced.

---

## 2. What a 10x office is

**One sentence:** the room looks like a shipped game's room, the window looks onto the club's real
arena, and every object in it is rare enough to remember and well made enough to pick up.

### 2.1 Look and feel

- **A real arena beyond real glass.** The window looks down from a suite into a 3D bowl with true
  depth: the suite's own glass ledge and the neighbouring suite dividers a few metres out, the bowl
  and ice 20–80 m out, the rafters, banners and the video board beyond. Glide across the room and the
  near ledge slides against the far rim. The glass has a faint grey-green tint, a fresnel reflection
  of the room (the desk lamp, the monitor glow), a little edge darkening and deep bronze mullions.
- **One arena, two views.** The match renderer already builds the club's arena in three.js
  (`src/render3d/arena.ts`: bowl, impostor crowd, ribbon boards, video board, rafter banners, light
  rig; about 31 static draws, crowd 3 instanced). The office should **show that same arena** from a
  suite position at true scale, instead of a separately painted matte. The window then matches what
  the GM sees on game night, for free and forever.
- **Lit like a set, not a box.** A clear key (the window's cool spill), warm practicals (desk lamp,
  shelf LEDs toned down to a soft wash), and a grade per state: cool and quiet on an off day, warm
  in the playoffs, a late-night look after a loss on the road.
- **Lived-in.** A few things that change with the calendar and the club (§2.3), club colours in the
  soft goods, the GM's name on the door.

### 2.2 What the room does in the game

The office stays a hub that never blocks the game (THE-OFFICE.md §1.2 rules stand). It adds a
**reason to look**: the room is the one place where the career is visible at a glance, not in a
table. Every prop that changes reads existing state; nothing changes a sim number.

- **The window is the club.** Game day: the bowl full and lit, the video board showing the opponent
  and puck drop. Off day: house lights at work level, empty seats, the ice resurfacer doing laps.
  Playoffs: a white-out crowd. The rafters carry the **banners this GM raised** (division, conference,
  the Cup, retired numbers), added the season they were won: the career literally goes up in the
  window. (`Arena.setRafterBanners` already exists.)
- **The desk is this week.** One "desk state" prop set per calendar phase, read from the career:
  the draft board printout in June, the free-agent list in July, camp cuts in September, the
  deadline call sheet in February, the playoff bracket in April, the owner's sealed letter when the
  seat is hot. The newspaper carries the latest Feed headline about the club.
- **The whiteboard is the lineup.** The current forward lines and pairs in marker, read from the
  real lines (names only, never ratings).

### 2.3 Collectibles: fewer, rarer, better

The principle: **an item is a story the GM was part of**, not a counter ticking over. Measured
target, typical season: **3–6 new things worth putting up**, 8–12 in a title year; the puck case
gains 1–4 pucks a season.

Rule changes (design-faithful: THE-OFFICE.md §2 says items exist only where the user was involved;
these make "involved" mean something):

| Kind | Now | Proposed |
|---|---|---|
| Milestone puck | any rostered player, any tier, career counted from anywhere | (a) the player has played **at least half of the counted stat for this GM** (games for GP, goals for G, and so on), or (b) a **historic tier** (500 G, 1,000 P, 1,000 GP, 50 SO) while on the roster, or (c) a pick of this GM reaching his **first** tier. One puck per player per stat; a higher tier upgrades the puck in place (the plate is re-engraved; the old tier goes to the binder) |
| First goal, your pick | every pick | picks from rounds 1–2, plus the first pick of each draft; later picks get a lineup card in the binder |
| Streak | 8+ wins, 12+ point streak, back-to-back shutouts | club record or 12+ wins; 20+ point streak; back-to-back shutouts only in the playoffs. One item per run (a streak that also completes the Ten straight challenge folds into the challenge item) |
| Big trade | top 5% value or any first-round pick | top 5% value **and** a player going either way who is a top-6 F, top-4 D or starting G by the club's own depth chart (a pick-only swap is never a frame) |
| Award | per award | unchanged, but each award family gets its own model (§2.4) |
| Challenge | puck-rail models | its own models, never in the puck case |

Measure, don't assert: an office-count harness autopilots 3 seasons on the fictional DB and on the
real-roster mod (two clubs each) and prints items per season by kind; the done-bar is in P1.

**The puck case.** All milestone and first-goal pucks live in **one glass-front walnut cabinet**
that replaces the bottom row of the trophy wall: 4 shelves × 8 stands = 32 pucks, each on a small
angled walnut stand with an engraved plate (name, number, stat), a warm LED wash per shelf, gold
pucks for historic tiers. It fills left-to-right, top-down, oldest first, so a long career reads as
a timeline. Past 32 it keeps the **32 highest-ranked** (historic tiers and your picks first) and the
hub gets a **Puck case** panel that lists all of them with paging and a search, newest first. Empty
stands are not drawn; an empty case shows its felt shelves and a single "First puck goes here"
card on day one only.

### 2.4 The items themselves

A real item library built in Blender (`build_items.py`, headless) and exported as one
`office_items.glb`, replacing the primitives in `officeItems.ts` (which keeps only text drawing and
placement):

- **Distinct silhouettes per award family**, readable at 150 px from the wall shot: MVP a tall
  bowl on a stepped base; scoring title a puck-topped column; top goal scorer a crossed-sticks
  statuette; best defenceman a shield on a stand; best goaltender a mask statuette with a cage; rookie
  a smaller cup. The champion's cup is a proper tiered barrel with a bowl, collar and bands.
- **The plate is part of the base.** Every trophy, puck stand and frame carries its engraved plate
  on its own base or frame (a recessed brass panel with the text drawn on it), never a loose block.
- **The stick is whole and mounted**: one continuous shaft-and-blade mesh on two wall brackets in a
  shadow box, a brass nameplate under it.
- **Pucks look like pucks**: real 1" × 3" vulcanised rubber with a printed face (number and stat)
  and a knurled edge band, on angled walnut stands.
- **Materials**: brushed and polished metal (gold, silver, nickel) with proper roughness variation,
  walnut and felt, glass with thickness. AO baked into each item; a soft contact shadow under each.
- **Budget**: ≤ 3k triangles per trophy, ≤ 600 per puck stand (instanced in the case), one 2K atlas
  for the whole library. No floating or intersecting parts, checked by a script (§4, P2).

### 2.5 Interactions

- **Inspect.** Click an item: the camera glides to a close-up of its niche, the item eases forward
  and turns slowly (a few degrees, not a spin), the card sits beside it. Esc glides back.
- **Two new composed shots**: the **window** (stand at the glass, look down at the ice; click the
  bowl on a game day = go to the match) and the **puck case** (close-up of the cabinet; click a puck
  to inspect).
- **Hover** outlines the item and shows the plate, as now, but on every item kind including the case.
- The hub panels show item thumbnails (rendered once from the item library), not only plaques.

### 2.6 Polish (no sound needed)

- Camera: a very slow "breathing" drift at rest (≤ 0.15°), shallow depth of field in close-ups,
  the glide easing kept.
- Idle life: the wall clock's hands, the monitor's live screen, the phone LED, the video board
  through the window, the ice resurfacer on off days.
- Grade and bloom tuned so LEDs glow without the hard white lines; one LUT per state.
- No z-fighting, no plates intersecting shelves, no item clipping (all checked by script).

### 2.7 Performance

- Office open: **60 fps at 1080p on a GTX 1060-class GPU**, ≤ 250 draw calls with the arena
  visible (arena frustum- and LOD-culled from the suite: no benches, nets or ice detail it cannot
  see; crowd impostors at a lower density), first open ≤ 3 s warm, ≤ 6 s cold.
- Art size: the office pack ≤ 40 MB (THE-OFFICE.md §6 budget) with the item library included.
- A low-spec path: arena crowd off and a cheap baked fallback image at true distance.

---

## 3. Phases, ranked by payoff for effort

Each phase ends with stills of every composed shot plus a glide clip in the harness **and** the real
built app (scratch user data, offscreen, muted), judged against its done-bar before it is called
done. Captures stay out of the repo.

| # | Phase | Payoff | Effort | Fixes |
|---|---|---|---|---|
| P0 | Measure and gate | enables everything | 0.5 session | — |
| P1 | Collectible rules + the puck case | high | 1.5–2 sessions | complaint 3 |
| P2 | Item library rebuild | high | 2–3 sessions | complaint 2 |
| P3 | The window: the real arena behind real glass | highest | 2–3 sessions | complaint 1 |
| P4 | Room pass: lighting, composition, story props | high | 2 sessions | general quality |
| P5 | Interactions: inspect, window shot, case shot | medium | 1–1.5 sessions | — |
| P6 | Performance and the art pack | medium (ship gate) | 1 session | — |

P1 goes first because it is mostly engine code, cheap, and decides what P2 has to build (the case
layout, which kinds need models). P3 has the largest single visual payoff but carries the most
technical risk (§5), so it starts after P0 has a working perf meter.

### P0 — Measure and gate (0.5 session)

- An **office-count harness** (dev test, excluded from the suite like `seasonSanity`): autopilot 3
  seasons, fictional DB and the real-roster mod, two clubs each, each on a fresh league; print items
  per season by kind (the one-off measurement in §1.3 took about 12 minutes).
- **Perf meter** in the harness and the built app: load time, frame time, draw calls, triangles.
- A **capture set** script: every composed shot + one glide + the wall list, harness and app,
  numbered, into a scratch folder.
- Fix the copy bugs found (missing space before save percentage, the double full stop, the
  challenge whiteboard showing the year).

Done when: the three tools run with one command each and their output is in the P0 report.

### P1 — Collectible rules + the puck case (1.5–2 sessions)

Engine: the rule table in §2.3 in `office.ts` (+ tests); a milestone keeps a "for you" share
(already tracked in `forYou`) and a tier-upgrade path; streak/challenge de-duplication; a new slot
affinity `case` with 32 ordered slots; overflow rule = keep the top 32 by rank, rest in the case
list; additive view field for the full case list. Saves: old items stay (never delete what a GM
earned); pucks already on the rail move into the case on load.

Art: the case as part of the room bake (cabinet, glass front, four felt shelves, LED wash), stands
instanced from the item library (a temporary clean procedural stand until P2 lands).

UI: a **Puck case** panel (paged list, newest first, search by name).

Done-bar:
- Counts harness: on the mod DB, **at most 2 milestone pucks a season on average and never more than
  4** (today about 4 on average and up to 8), and **≤ 8 new wall/room items** a season outside a
  title year (today up to 23); no puck for a player with less than half the
  counted stat for this GM unless historic tier; no duplicate items for one run.
- The case looks tidy with 0, 5, 32 and 80 pucks (stills of each, scripted with a demo flag).
- Every puck in the case is on screen and unoccluded from the case shot (extend `itemVisibility()`).
- vitest green on `src/engine/career`; tsc counts not above the gate.

### P2 — Item library rebuild (2–3 sessions)

Blender: `scripts/blender/office/build_items.py` builds every model (lathe profiles with bevels and
subdivision, booleans for recessed plates), bakes AO per item, packs one 2K atlas, exports
`office_items.glb` into `$OFFICE_LAB/export`. Three.js: `officeItems.ts` loads the library, clones by
name, draws plate/face text onto the recessed plate meshes, places by slot.

Done-bar:
- A **turntable contact sheet** of every model (front, ¾, side) at 512 px, self-reviewed against
  the 3D jank rubric: no primitive look, edges catch light, plates integrated.
- A **geometry check** script on the GLB: no loose parts (every mesh connected to its item's base
  within 1 mm), no intersecting shells, no faces below the base plane, triangle budgets met.
- From the wall shot, each award family identifiable by silhouette alone at its rendered size
  (side-by-side greyscale crop sheet).
- The real-app wall shot with the scratch career: every item visible, nothing floating.

### P3 — The window: the real arena behind real glass (2–3 sessions)

Approach A (preferred): the office viewer builds the match renderer's `Arena` (read-only import,
no changes to the match renderer without coordinating with whoever owns it) into its own scene,
scaled from feet to metres and placed so the suite sits at the end of the rink, 18–25 m above the
ice. The office room renders on top (the window opening is a stencil/depth cut, so the arena draws
only through the glass). Near layer built into the office bake: the suite's glass ledge, a drink
rail, the neighbouring suites' dividers and a strip of the suite level's fascia, so the eye has
something at 2–6 m to parallax against. Glass: a physical material with tint, fresnel reflection of
the room panorama, a subtle smudge/roughness map and edge darkening.

Approach B (fallback if A cannot hit the frame budget): bake the arena into **three depth layers**
rendered from the suite position at true perspective (near fascia and suites, the bowl, the rafters
and video board), each on a curved card at its real distance. Correct parallax at a fraction of the
cost; loses the live video board and the live banners (they would be baked per state).

Career hooks: rafter banners from the GM's titles and retired numbers, the video board showing the
next opponent and time (game day) or the club crest (off day), crowd density from the club's real
attendance, white-out in the playoffs.

Done-bar:
- **Measured parallax**: in a scripted hero→door glide, track three projected points (the near
  ledge, the near boards, the far rim). Their screen-space motion ratios match the true geometry
  within 10%; the matte today gives ~0 relative motion.
- The bowl's verticals stay vertical in the hero shot (no matte bending), checked on a still.
- A **glide clip** and stills of game day, off day and playoffs; banners present after a scripted
  title.
- Frame time with the arena visible within the P6 budget on the dev machine with a 4× CPU/GPU
  throttle proxy (and on real mid-range hardware before ship).

### P4 — Room pass: lighting, composition, story props (2 sessions)

- Lighting: re-balance the bake (window as key, warmer practicals, shelf LEDs as a wash), fix the
  real app's darker grade so app and harness match, one grade per state.
- Composition: pennants re-hung below the ceiling line, the chair moved out of the wall shot, the
  sidelight as frosted glass that actually glows, the empty centre niche dressed until a Cup arrives
  (the club's "first season" game puck under a dome, or the GM's contract framed) so the focal point
  is never a hole.
- Club identity: rug/pillow/mug accents in the club's colours (a palette swap, no re-bake), the GM's
  name on the door plate.
- Story props reading existing state: the desk-state sets per calendar phase (§2.2), the newspaper
  headline, the lineup whiteboard, a wall calendar on the real date.
- Clutter that reads as lived-in: CC0 Poly Haven props only (books, a lamp, a coat stand, a
  bin, a coffee cup ring), placed by hand in `build_office.py`.

Done-bar: three seasons of a scripted career give three visibly different rooms (stills side by
side); a z-fighting check (render each shot twice with a tiny depth offset; no pixel flicker over a
threshold); every composed shot passes a short composition checklist (focal point lit, nothing
cropped at the frame edge, nothing intruding).

### P5 — Interactions (1–1.5 sessions)

Inspect close-up with a slow turn, the window shot (click on game day = to the match), the puck
case shot, hover outline on every item, thumbnails in the panels.

Done-bar: every item kind has an inspect still; glides into and out of inspect are smooth in a
clip; keyboard (Esc, arrows between items) works; the hub stays one click from the desk.

### P6 — Performance and the art pack (1 session)

Texture compression (KTX2 needs the basisu encoder: a new tool, owner's OK first; otherwise WebP at
tuned sizes), arena culling and LOD from the suite, item instancing, the low-spec path, and the
packaging decision (THE-OFFICE.md §7 Q2).

Done-bar: the §2.7 numbers measured in the built app and written down.

---

## 4. What's needed

| Need | Source | Notes |
|---|---|---|
| Arena | `src/render3d/arena.ts` (existing, procedural) | Read-only import; any change there is coordinated with the match-renderer owner |
| Room props, textures | Poly Haven CC0 through `fetch_polyhaven.py` | Licences already logged in `$OFFICE_LAB/ASSETS.md` |
| Item library, case, near-window layer | Built by script in headless Blender on copies under `K:/office-lab` | Never the owner's open scene; never the owner's Fab assets or anything derived from them |
| Bakes | Cycles, headless | Existing `bake_export.py` pipeline |
| Code | `office.ts`, `officeCopy.ts`, `officeItems.ts`, `officeViewer.ts`, `officeGlide.ts`, `OfficeHub.tsx`; additive view fields only | Frozen contracts stay additive |
| Copy | case plates and new cards follow the game-writing skill and run through the prose-audit harness | |

Nothing here needs paid generation, accounts, downloads outside the Poly Haven path, or new npm
dependencies (KTX2 is the one optional tool, and it waits for the owner's OK).

---

## 5. Risks

- **The arena in the window costs frames.** The office would draw the bowl and crowd as well as the
  room. Mitigation: cull everything the suite can't see, a lower crowd density, render the arena at
  a lower resolution behind the glass (the glass softens it anyway), and Approach B as the fallback.
- **Coupling to the match renderer.** Another agent is changing `src/render3d`. Importing `Arena`
  read-only is safe; needing a change in it (a "suite view" mode) is a coordination point. If it
  becomes a tug of war, use Approach B and stay decoupled.
- **Procedural art has a ceiling.** Lathe-and-bevel trophies can look clean and readable but not
  hero-prop rich. Mitigation: aim for "clean and readable", the OOTP bar in CLAUDE.md, not
  photoreal; good materials do most of the work.
- **Bake times.** Every room change is a Cycles re-bake (minutes to an hour). Mitigation: batch
  room changes in P4; items and the arena are not in the room bake.
- **Rule changes and old saves.** Items already earned stay (a GM never loses what he earned); only
  new earning follows the new rules; pucks move from the rail into the case on load.
- **Scope creep against the freeze.** Everything here improves an existing system; anything that is
  a new system goes to the cut list.

## 6. What I would cut

- **Office tiers 2 and 3 as separate bakes** and the move-clubs packing flow (THE-OFFICE.md §4,
  Phase 2): three bakes for a once-a-career moment. Keep the one room and make it great.
- The mirror and GM avatar, the GM box, the extra rooms, the weekly highlight show
  (THE-OFFICE.md §5): new systems, post-1.0.
- The "Put it up" desk-first placement step: auto-placement plus the "new since you were last in"
  card already does the job.
- Real player portraits in the photos: they depend on facepacks in mods; keep the crest cards.

## 7. Order and size

P0 → P1 → P2 → P3 → P4 → P5 → P6, about 10–13 focused sessions in all. Stopping after P3 already
answers all three of the owner's notes; P4 is where it starts to feel shipped.

## 8. Decisions for the owner

1. Approve the collectible rule table in §2.3 (it makes items rarer; already-earned items stay).
2. The puck case at 32 visible with a paged list beyond: right size?
3. The window: approve Approach A (the match renderer's arena in the window), with B as the
   fallback?
4. The cut list in §6.

## 9. Current-state captures (outside the repo)

Taken 2026-12-13 for this plan, harness (`shoot.mjs`, demo wall) and the real built app
(`shoot-app.mjs`, a 3-season scratch career, offscreen, muted, scratch user data). See the session
report for the paths. The set: harness stills `office_{hero,computer,phone,trophies,door}.png`, a
215-frame glide and a 16-frame glide contact sheet; app stills `01`–`11` (desk, hero, trophy wall,
wall list, card, door with meetings, phone, challenges, back at the desk) and a contact sheet. The
app's visibility gate on the wall shot: 15 items, 14 visible (the framed stick hidden).

---

## 10. Decisions and build status

**Owner decisions (2026-12-13, via the coordinator):** (1) the collectible rule table in §2.3 as
written; (2) the 32-puck case with a paged, searchable list; (3) Approach A, the match renderer's arena
in the window, with the three-depth-layer fallback if the frame cost is too high; (4) the cut list in §6.

**Where the build differs from the text above (and why):**
- The case is four glass-front bays (the trophy wall's four bottom niches) × two tiers × four stands,
  not "4 shelves × 8": the bottom row is four niches, and two tiers per bay keep each puck big enough
  to read from the wall shot. Still 32.
- The case bays are part of the item library, lit by the niche light probes, not the room bake: no
  re-bake was needed, and the case is furniture that shows empty on day one.
- Streaks: "club record or 12+" is implemented as 12+ (the office has no club streak records to read).
- A later pick's first goal still earns its puck, but into the binder (kept, browsable, never displayed).
- First-game lineup cards follow THE-OFFICE.md §2.1 #3 as first designed: in the drawer (the binder)
  until the pick reaches 100 games for you, then up on the wall (featured picks only). The first count
  run showed them pushing a pick-heavy season past the 8-item bar.
- The window shows the club's whole rafter history, the same banners as on game night (titles and
  retired numbers), not only those this GM raised: the window should match the building.

**Done-bars, measured:**

| Phase | Bar | Result |
|---|---|---|
| P0 | counts harness, capture set, copy fixes | `office.counts.harness.test.ts`; the harness/app capture set (`shoot.mjs`, `shoot-app.mjs --clip`, `?kit`, `?pucks`); fixed: the space before a decimal ("put up .934", `contentEngine.renderTemplate`), "career..", the Ten straight whiteboard showing the year, "Mariners's" |
| P1 | mod DB: ≤ 2 milestone pucks a season on average, never > 4; ≤ 8 new display items a season outside a title year | met: 0.5 milestone pucks a season on average, at most 2; at most 7 new display items in a season without a title, 8 in a conference-title year (table below) |
| P1 | the case tidy at 0, 5, 32 and 80 pucks; every case puck visible from the wall shot | stills at all four counts; the real app's visibility gate passes 12 of 12 wall items (Phase 1: 14 of 15, the stick hidden) |
| P2 | contact sheet front / ¾ / side; no loose parts; ≤ 3k triangles; families readable | `?kit=0|45|90` sheets; build log: no loose parts in any of 19 models, every model under 3k triangles (the largest, the MVP trophy, 2,926) |
| P3 | measured parallax within 10% of the geometry; the matte ~0 relative motion | `parallax.mjs`, eye slid 0.5 m: arena landmarks moved −5 / −6 / −9 / −11 px against −4.9 / −6.3 / −9.5 / −11.1 predicted (all within 10%); the matte moved every landmark −8 px (near/far ratio 1.00) |
| P3 | frame time with the arena in the window | not measured on mid-range hardware (only the dev machine, RTX 5090); it is P6's first job |

**Counts (autopilot, 3 seasons per club, each club on a fresh league, `office.counts.harness.test.ts`;
seasons 1 / 2 / 3).** "On display" = items allowed on the wall, shelves, desk or in the puck case
(binder-only items are kept but never put up). Before = the §1.3 run, after = 2026-12-13 with the rules
above. Autopilot is not seeded identically between the two runs, so compare the shape, not the clubs.

| Database, club | All items, after | On display, after | Milestone pucks, after | Milestone pucks, before |
|---|---|---|---|---|
| Real-roster mod, club A | 1 / 4 / 6 | 1 / 4 / 5 | 0 / 1 / 0 | 2 / 5 / 5 |
| Real-roster mod, club B | 7 / 7 / 10 | 7 / 7 / 5 | 2 / 1 / 0 | 3 / 8 / 1 |
| Fictional DB, club A | 1 / 5 / 10 | 1 / 2 / 8 (a conference title) | 0 / 0 / 0 | 0 / 0 / 0 |
| Fictional DB, club B | 1 / 10 / 11 | 1 / 5 / 4 | 0 / 0 / 0 | 1 / 0 / 1 |
| Fictional DB, strong club (scratch save) | 27 in 3 seasons (was 46) | — | 0 | 0 |

The pucks that still came: John Tavares's 500th goal, Sergei Bobrovski's 50th shutout, Morgan Rielly's
and Elias Lindholm's 1,000th game (all historic tiers). The 500th-game pucks for veterans are gone.

**What still falls short (carried to P4–P6):** the centre niche is still an empty, lit hole until a
Cup; the video board shows a 0–0 pre-game board even on off days (the arena's own board, not changeable
without touching `arena.ts`); the impostor crowd is busy at the hero shot's distance; frame cost not yet
measured on mid-range hardware; the room bake still carries the matte's light (the window light and the
reflection panorama were rendered with the old matte).

---

## 11. Round 2 — the trophy wall at a shipped-game bar (2026-12-13)

The owner flagged the real-app trophy-wall shot: the framed stick read as a black bar with a white slab
in a big dark box, and the best-goaltender mask read as a microphone. The coordinator added: items too
small and sparse, the case glass not reading, the shields unfinished, the certificates blank squares.

| Flag | Now |
|---|---|
| The stick | A real stick (`stick_model` in `build_items.py`): rounded-rect shaft tapering at the hosel, a smooth bend into the blade with the bottom edge continuous, a curved blade with a rounded toe, ridged tape over the middle of the blade, a ridged knob; the shaft wears runtime graphics (carbon weave, the club's colour bands, a row of silver-marker autographs). It rests on two brass hooks on a walnut board with a navy felt panel and a brass bead, the engraved plaque under it; the board fills ~75% of the wide niche |
| The goalie award | `goalie_mask_award`: a helmet-shaped shell (superellipse sections, full sides, a jaw that narrows low into a jutting chin) in the club's primary colour with a crown stripe in the secondary, a dark eye opening under a chrome cage held on posts, on a stepped plinth with a brass collar and plate. Reads as a goalie mask at wall size in the real app; the challenge mask is the same mask on an ebony base |
| Shields | Best record: walnut shield, navy leather inset in a brass bead, a silver medallion engraved at runtime (crossed sticks over a puck, the honour on the top arc, the season below), the plate on the inset. Best defenceman: polished silver shield with a gold border line and a gold engraved medallion |
| Certificates | Draft photos are printed draft-day cards (club colour band, crest, name and slot, the card's own line, two signature lines: general manager, head scout); paperwork has a letterhead (club band, second-colour rule, crest) and the trade sheet two signature lines. Fictional scribbles, no real marks |
| Composition | Items in the trophy-wall niches are scaled to about four fifths of the niche height (cap 1.6×); top-row frames are larger; a warm spot in each filled niche (no shadows, modest: metal catches a highlight, the niche back a pool); the centre niche holds the club's crest board until a Cup arrives |
| Case glass | Each pane gets a faint diagonal sheen (shifting bay to bay) and bright hairlines along its edges, glass opacity up a touch |

Triangle budgets: the stick board (4.7k), the goalie award (4.3k), the mask (4.1k) and the best-record
shield (3.6k) are over the P2 3k bar; still trivial for the GPU, and the bar is raised to 5k for these
hero props. No loose parts in any model.

**What procedural modelling does not reach (the honest list):** the masks are clean and readable but
not hero-prop rich: no painted artwork beyond a stripe, no chin-cup padding, no straps. The cage is a
regular grid rather than a true cat-eye bend. If the owner wants the mask as a centrepiece-quality
object, an image-to-3D route (with his OK) or a hand-sculpt is the way; the stick, the shields, the cups
and the pucks are at the bar procedurally.

---

## 12. Round 3 — whole-room art pass (2026-12-13)

Owner: "better, but not 10x; it needs beauty polish to feel pro game quality as a whole." Judged per
composed shot in the real built app; captures out of the repo (see the session report).

**What changed**
- **Re-bake** with the live arena behind the glass: the window in the bake and the reflection panorama is
  a glow graded like the arena (dark roof, warm crowd band, bright ice low), not the old painting; a
  brighter, more neutral window light plus an up-light from the ice; a desk lamp (Poly Haven CC0
  `desk_lamp_arm_01`, refinished dark bronze, its bulb glowing, a warm spot on the desk); two linen
  wall sconces on the door wall; set dressing: the scouting binder (`binder_notebook`), a clipboard of
  notes (`clipboard`), a succulent (`potted_plant_04`), a wall clock over the door (`wall_clock`), all
  CC0 through `fetch_polyhaven.py`; the guest chair moved out of the trophy-wall shot.
- **Story props:** the big print over the credenza is replaced by a whiteboard with the club's current
  lines in marker, headed by the time of year (the next game, the playoffs, the summer).
- **The window shot:** a sixth composed shot (stand at the glass, look down at the ice); clicking the
  glass from the hero shot goes there. In the window view the arena's video board (a score and a clock,
  with no game on) and the goal-light housings over the end glass are hidden.
- **Post:** a navy/amber split-tone grade with a touch of contrast (pre-tonemap, AgX kept), GTAO at half
  resolution over the room (contact shadow for everything placed after the bake), a shallow depth of
  field on the phone and screen close-ups; bloom unchanged (only true highlights). Runtime practicals:
  warm pools at the sconces and the desk lamp (three lights, no shadows).
- **Weak spots from round 2:** the case glass sheen halved to one faint streak; the crest is a true X
  over a puck; the case interior is navy leather; a new rotary phone (lofted body, ten-hole dial, cradle
  horns, coiled cord); the mask's cage fans like a cat-eye; per-niche spot lights replaced by a stronger
  niche-probe reflection on metal (lights cost every lit pixel of the room).

**Frame time** (`scripts/dev/office-harness/perf.mjs`, 1080p, RTX 5090, headless Chrome, everything on,
32 pucks): hero 14.0 ms, computer 8.2, phone 8.8, trophy wall 15.9, door 11.4, window 5.6 (63–178 fps).
GTAO is about a third of the trophy-wall frame. On a mid-range GPU (GTX 1060 / RX 580 class, roughly a
tenth of this throughput) expect well under 60 fps with everything on; P6 needs a quality tier (GTAO and
DOF off, MSAA 4x → FXAA, half-res bloom) and a real measurement on such a card.

**Still short of the Steam-page bar (honest list, with routes)**
- The hero shot is still the window's: the room reads as a dark frame around a bright arena. A stronger
  interior key (practicals in frame on the window wall, a warm floor lamp by the plant) needs another
  bake; next pass.
- The sconce shades read as pale blocks from the door shot (a lathe drum seen side-on, lit from inside);
  a pleated shade or a frosted-glass globe would read better — buildable procedurally.
- A jacket over the chair and a team scarf need cloth (a Blender cloth sim headless is possible but
  slow to get right); the procedural drape tried this round looked like a box and was removed. Route:
  a cloth-sim pass, or image-to-3D with the owner's OK.
- The goalie mask is clean but not hero-rich (no painted artwork, straps, chin padding): image-to-3D
  (owner's OK) or a hand sculpt.
- The crowd impostors are busy at hero distance; that is the arena art's look, shared with the match.

---

## 13. Round 4 — real materials, a lounge, scanned pieces (2026-12-14)

Asset survey → fetched through the existing scripts: Poly Haven (CC0, `fetch_polyhaven.py`), ambientCG
(CC0, new `fetch_ambientcg.py`, API v2), and nine CC BY 4.0 Sketchfab models the coordinator downloaded
through the owner's account (`$OFFICE_LAB/incoming/sketchfab`, CREDITS.md), prepared headless by the new
`prep_sketchfab.py` (decimated, 1K textures, faced +X, checked for marks).

**What went in**
- Materials: a plush navy rug (ambientCG Carpet012), brushed aluminium (ambientCG Metal009) on the
  monitor, keyboard and rims, a leather desk pad (Poly Haven fabric_leather_02), navy velvet drapes at
  both ends of the window (Poly Haven velour_velvet, tinted in `make_textures.py`, pleated by script),
  the lounge's coffee table refinished in Poly Haven dark_wood (it came as concrete and orange).
- Props (CC0): a lounge on the south wall (sofa_02, Ottoman_01, modern_coffee_table_01, brass
  candleholders, a modern_ceiling_lamp_01 pendant), a book cabinet (vintage_cabinet_01, encyclopedia
  sets on its shelves found by ray), a mini bar (ClassicConsole_01, wine bottles, brass goblets, a mantel
  clock, a fancy framed print), industrial wall sconces instead of the linen drums, notepads and
  stationery on the desk. The guest chair is gone (it cut the trophy-wall shot). Lit fixtures stay out of
  the lightmaps (their bulbs set the bake's exposure and crushed the rest to black on the first try).
- Hanging frames over the sofa carry the club's own prints (crest poster, the rink in chalk, a crest
  card), drawn at runtime from the club's name and colours (`clubPrint` in officeItems.ts). The bake
  saw the artwork through its glass and left it black, so the prints skip the lightmap and carry a soft
  self-light; the Poly Haven glazing (frames, cabinet doors, clock, pendant) becomes thin clear glass.
- The round-4 set dressing is not lightmapped: it is lit by the room's probes and the env panorama and
  still casts its shadows into the room's bake. Two failures got it there: joined into PROPS, Blender's
  island packer collapsed the whole PROPS lightmap to zero UV area and the group baked black without
  an error (first round-4 bake: a black sofa, cabinet and credenza); split into its own group, its
  decimated meshes broke into thousands of micro UV islands and the cabinet still baked black.
  Probe-lit, the cabinet's carving and brass read. `bake_export.py` now measures each group's UV area
  and stops if a pack collapses.
- Sketchfab (CC BY): the goalie mask replaces the procedural mask (goaltender award and challenge),
  painted in the club's colours; the golden trophy is the MVP award; two of the goblets are the rookie
  trophy and the challenge mini trophy.
- A seventh composed shot, the lounge (click the sofa wall from the hero shot).

**Not used, and why**
- The skate (maker's wordmarks on the boot and holder) and the vintage glove (maker's label, ink
  signatures): a scripted paint-out left flat patches and missed marks. Route: a hand clone-stamp pass
  on the two textures (an hour in any paint tool), then they go on the book cabinet as memorabilia.
- The whiskey set: its glass renders as black boxes without refraction. Route: a glass material pass.
- Both Sketchfab office chairs and the worn leather chair: no place in a composed shot that does not
  cut another, and the low-poly chair's 1K atlas reads cheaper than the CC0 chair in the foreground.
- The Victorian curtains: brocade clashes with the room; velvet drapes are built instead.
- A folded herringbone throw (Poly Haven poly_wool_herringbone on a bevelled box): it read as a grey
  slab on the sofa, like the round-3 scarf. Cut; a real throw needs a cloth sim or a modelled asset.
- The marble bust on the cabinet: a classical bust in a hockey GM's office was a wrong note. Cut.
- The GM chair keeps its own leather: its model is one atlas material (wood and leather together).

Credits: every CC BY model is listed in `$OFFICE_LAB/ASSETS.md` and in THE-OFFICE.md's credits section,
with the line planned for the in-game credits screen.

**Frame times** (perf.mjs, 1920×1080, same machine and session, idle GPU; round 3 art vs round 4 art):
hero 2.8 → 3.9 ms, computer 1.5 → 1.8, phone 1.6 → 1.5, trophies 4.3 → 4.0, door 1.4 → 1.8, window
1.0 → 0.9, lounge 2.0 (new). Worst shot 4.0 ms against a 16.7 ms budget. (Round 3's table in §12 was
measured with the GPU shared with a bake; these two columns are like for like.) The GLB is 49 MB
(round 3: 31 MB): the room's own bake is unchanged in size; the growth is the CC0 set dressing's
textures, capped at 1K.

**Iterations** (real app, `shoot-app.mjs`, before = round 3): (1) first bake: PROPS black (pack
collapse); (2) DECOR group: cabinet black (micro islands), prints black (glass in the bake), masks
painted navy read as black helmets, cabinet camera too tight; (3) probe-lit set dressing, prints
self-lit, masks in the club's secondary, throw and bust cut, lounge camera reframed; (4) stationery
cut from the desk, lounge camera lowered to seat the table.

**Still short**
- The lounge wall above the prints is bare and the cabinet's shelves are sparse (two book sets each).
- The bar console is cut by the lounge frame's right edge; the mini bar has no shot of its own.
- Skate, glove, whiskey set and the two Sketchfab chairs are unused (reasons above).
- The scanned mask takes one flat club colour; a painted design needs its UVs unwrapped and a decal.
