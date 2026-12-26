# Arena and picture (job 4)

## What EA does, why ours cannot, what I chose (24 December 2026)

EA's building is carried by four things. **People**: real modelled fans behind the glass, in club colours, clapping and
filming; further up a dense, dark, coloured mass. **Glass**: clear, thin, seen by its seams, posts, puck smears and faint
reflections, never by a grey veil. **Boards and ice as one lit set**: glossy boards whose lettering stands in the ice below
them, sharp at the foot of the wall and gone a few yards out. **Depth behind the glass**: ledges, aisles, rails, doors.

Ours cannot get there by tuning. The fans are 28 pixels a foot, painted once in Blender, three views, no real folds or
faces; at the glass they are smudges and up the bowl black cut-outs. The glass adds a constant grey to whatever is behind
it. The boards are one flat strip with a painted picture. Behind the glass there is one grey step and nothing on it.

Options for the people (everything else depends on them):
1. Render a bigger atlas. Cheapest; still flat cards two metres from the lens, still no movement between poses.
2. Buy or generate people. Not allowed (bought model may not ship as crowd art), and the Tripo plan refuses modelling.
3. **Chosen: one cast of our own people, two ways of drawing them.** Eight people modelled by script in Blender, their
   sweaters and coats hung on them with a real cloth simulation in each of 14 poses. The rows near the ice are drawn as
   real meshes from a table of poses on the graphics card (they move from one to the next); the bowl uses cards that the
   game itself draws from the same people when a match opens. So near and far match, a club change recolours all of them,
   and the art is one small file of ours in git instead of an optional folder outside it.

Glass, boards, ice, benches and bowl are rebuilt around that in `arena.ts` and new files beside it.

## Where it stands (round 1, 24 December 2026)

- `people.ts` + `assets/people.bin` (2.6 MB, `scripts/blender/arena/people.py`): the cast, `PeopleNear` (rows at the glass
  and the staff) and `bakePeopleCards` (the bowl). What a fan does is one shader text for both, `FAN_GLSL` in
  `crowdImpostor.ts`; the light on both is `FAN_LIGHT`. A club's second colour reaches the stands through `accentOf`.
- `rinkWall.ts`: the glass and the boards' wear. `arenaFit.ts`: aisles, ways in, suites, roof steel, benches, staff.
- The lower bowl is 17 rows, not 20, so no seated head reaches the ribbon board.
- Quality: `people: false` on the two lower steps draws the front rows on cards too.
- Measure with `arena-stills.mjs --perf=1` and read `gpu`; wall time on a shared PC moves by 20 ms by itself. Cost over the
  base, two rounds back to back: wide 0 and +2.0 ms, over the net +0.9 and +2.8, along the glass -0.1 and +1.2, bowl +0.2 and -0.3.

## Where it stands (round 2, 24 December 2026)

- `iceWear.ts`: every man's path since the period began, cut into one picture of the sheet (R cuts, G snow), 20 px a foot at
  the top step, 12 at the next, off below. It comes from the timeline, so a jump lands on the right ice, and it is wiped at
  the next period. `iceLook.ts` reads it (`tSheet`): the paint sits an inch down, cuts and snow dull the shine, lines keep
  more of their colour than bare ice. The mirror in `arena.ts` smears more the steeper you look and the more the ice is cut.
  The sheet's average brightness did not change (199.2 before, 199.0 after, at one spot in the wide view).
- Playback seconds include stoppages: period 2 of seed 3 starts at 1400.75, not 1200.
- `manLight.ts`: ice bounce and an edge from the far lamps, patched onto every man's material. The numbers are
  `manLight` in `artStyle.ts`; `R.manLight.set({...})` in the harness changes them live. A proposal, not settled.
- `scoreboard.ts`: replaces the old box and `paintJumbotron`. Three draw calls, real score, clock, period and crests; a club
  in black or white is lit in its second colour. The office still hides it by its place (y 62, x 0).
- Near fans wear the club's crest (`PeopleNear.setCrests`); the cards up the bowl keep the plain badge.
- Harness: `arena-stills.mjs --js=name:code;;name:code` shoots several looks of the same moment; `--perf=1` now gives `cpu`.
- Cost of round 2 over round 1 (two rounds back to back, median graphics time): wide +1.0 and +0.8 ms, net +1.7 and -1.0,
  close +1.5 and -0.3. Draw calls: wide 634 to 625, net 486 to 470. Processor time swung more between rounds than between
  versions, so no difference is shown either way.
- Open: which light on the men, which grading (`grades.jpg`), better faces in the first two rows, merging more draw calls.

## Where it stands (round 3, 24 December 2026)

- Settled: "middle" light on the men, grading A. Exposure barely moves the ice (it sits on the flat end of the tone curve),
  so the sheet itself is darker (`iceSurface.tone` 0.6). At 1100 s in the wide view the ice reads 196.1 (199.1 after round 2, 197.4 at b2161f61) and the crowd 7.2 (8.8 and 3.9).
- `footShade.ts`: a multiplying quad under each man instead of the old blobs. Eight lamps' worth of faint shadow from a
  slanted post between his skates and his chest, and a dark line under each blade that goes as the skate lifts. Strong
  numbers on purpose: bright ice squeezes a 40% drop to a few levels. Other looks keep the blobs.
- `houseLights.ts`: a ring of suites, doors and exit signs over the upper deck, light up the outer wall, phones in the stands
  (none in the first rows). `nearSide.ts`: walkway, backs of the boxes and back of the near boards; the last goes
  see-through with the boards (`softenNearBoards`).
- `goalShow.ts`: a home goal turns the ribbon, bands, outer wall and stands to the club's colour for 7.5 s; no strobe. The lamp
  behind the net lights the marks on the glass (`uGoalLamp`) for either side. The board shouts GOAL and the club's name,
  then shows the scorer until 13 s. Names come through `RinkColors.homeName` / `awayName` (new, optional).
- Glass: wet snow lies in bursts, low, on some panes, mostly at the corners; what is on glass well behind the man the camera
  is close on fades (`Rink3dRenderer.focusGlass`, `Arena.glassFocus`).
- `arena-stills.mjs`: views `lowwide`, `feet`, `faces`, `closeglass`.
- Cost against b2161f61, two rounds back to back, median graphics time (this includes what the rest of the team merged):
  wide +0.2 and +0.3 ms, net +2.2 and +2.3, close +2.4 and +0.8. Draw calls wide 549 to 470, net 416 to 469, close 540 to 582.
  Processor time: wide +1.0 and +5.6, net -2.8 and +3.1, close +4.8 and +8.6. Close is higher both times and not yet explained.

## Where it stands (round 4, 24 December 2026)

- Crowd: fans, seats and near boards all follow the camera that draws them (`cameraPosition` in the shaders), so a camera put in
  just before drawing no longer gets empty stands or fans showing through the ads. `crowd-seen.mjs` counts the taken seats in view and
  fails when a camera shows under three quarters of what the wide one shows: 60 shots, 0 empty (62df9877: 11 empty in the same run).
- Processor time, both render slots held, taken in turns with b2161f61, ms a frame (four moments, two rounds, profiler on):
  wide 18.0 against 19.7, net 17.3 against 16.8, close 15.2 against 15.5. So all of the team's work costs about nothing over the
  start. An earlier round on a busier PC read 28.9/26.2, 24.2/26.4, 33.9/31.4: differences under some 10% are noise here.
- What made it so: one light set for mirror and picture (`mirrorDark`; two sets made three.js look every program up again twice a
  picture), bones once a picture (`FollowSkeleton.begin/end`), no matrices for bench men out of the picture, all shafts in a few
  draws (`stickBatch.ts`), no shadows from bench sticks, a hold solver without small objects. At 125 s: 830 draws to 542.
- Dearest by self time now: three.js itself (updateMatrixWorld, projectObject, renderObject, multiplyMatrices, setProgram, setValue,
  refreshUniformsCommon), then `updatePose` (6 to 7 ms with all it calls in the busy round), `athlete.ts` apply (about 5), `follow.ts`.
- `same-picture.mjs` runs on a fixed clock: the bench refreshes its poses by the real clock, so two builds of different speed never
  matched exactly. Against 62df9877: bones at most 0.026 ft apart; the pictures differ in the club names (moved on purpose) and a
  few pixels at the bench.
- Memory: `memory-test.mjs` opens and leaves the match ten times; nothing is left (0 contexts, textures, canvases), heap 78 to 80 MB.
  Anything the session shares and swaps on a mesh must be handed to `letGo` in `destroy()`, as the officials' hand shapes are.
- The first mirror pass ran before there was a shadow map: 256 graphics errors at every start, now 0.
- Quality ladder: every step looks right. The lowest takes a third to a half off the graphics card (wide 2.0 to 1.3 ms, net 2.2 to
  1.1, men 2.1 to 1.4) but nothing off the processor. On a PC held up by its processor, as this one is, it is NOT faster than high.
- Penalty boxes: club names in the top third of the panels, clear of most heads.

## Where it stands (round 5, 24 December 2026)

Processor time, on the base with goalies r4, stickhandling, board battles and skating core r3 in.

- Measured with `cpu-profile.mjs --time=1` (a few frames of each build in turns; the share is the middle of neighbour against
  neighbour, so other jobs on the PC hit all builds alike). ms a frame, 24 December, busy PC, start b2161f61 / base bbc25dab / now:
  wide 21.8/21.2/19.7, net 17.0/16.5/14.9, close 16.7/15.8/12.7. In share, the start costs 9, 10 and 32% more than now. Two earlier
  runs in the round gave the same order (10/5/27 and 10/14/26%).
- `lessWork.ts`: men out of the picture are not skinned, swung or drawn (`Parked`; 10 ft of margin for shadow and mirror image); a
  man's shadow is one draw a light, not four (`OneShadow`: 148 shadow draws to 74 at 60 s); bones that carry nothing are skipped by
  every pass (`quietBones`; hang something on a bone later: `wakeBone` first).
- `rigBone.ts`: a bone works its matrices out only when something moved (some 15,000 asks a frame). Same numbers to the last bit.
- The hold's search: see `player-model.md`, round 5. Turns for men far off were tried and are off.
- Lowest quality step: holds one frame in three, the bench a quarter as often, one shadow lamp. Wide 16.5 ms, net 12.3, close 11.1:
  12 to 18% less than high. Against the lowest step of b2161f61 (16.5, 13.9, 12.5) that is level, 8% and 12% less. The old lowest step
  was already about a fifth under the old high by this clock, so round 4's "nothing off the processor" was wrong. The crowd moves on
  the graphics card and there is no cloth on this step, so there was nothing of theirs to take in turns.
- Checks: `same-picture.mjs` against bbc25dab: bones at most 0.07 ft apart, 0.03% of picture values differ (a run of the old build
  against itself: up to 0.29%). `hold-sweep.mjs`: same table. Its wrap columns read 0 for the new skater before and after: it does
  not find his glove, so they say nothing.
- Dearest now: three.js drawing (5 to 9 ms with all it calls), `updatePose` (about 5 in the profiler), the mirror pass (1.5 to 3).

## Second pass, the house level (24 December 2026): the dimmer for the show before a game

**For job 8 (and anybody who dims the house): `renderer.setHouse({ stands, signs, rig })`.** 1 = as in play, 0 = dark; leave out
what you do not change.
- `stands`: people and building. Aisle edges stay lit, doors and suites keep 30%. The goal show's beams dim with the people.
- `signs`: ribbon board and the club-colour bands. The scoreboard is not dimmed.
- `rig`: every lamp on the ice and the men with its housing in the roof, the fill between them, the extra light on the men
  (`manLight.ts`), the boards' own brightness and polish, what the glass and the visors mirror, and the lamps' shine in the ice.
- Call it as often as every picture; it builds no program. Ease the numbers yourself, it jumps to what you give it.
- All at 1 is the default and gives the picture of play back exactly (`standLight.test.ts`). Do that also when the show is skipped.
- Do not add lights to the scene for the show: a new light makes every material's program build again, which stops the picture.
  Beams: a mesh with additive colour, or `crowdShow` in `arena.ts`.

## Second pass, the stands lit (24 December 2026)

Max: "lets remove the heavy shadow on the crowd and give them and the arena some love as well". The shadow was three things:
building surfaces painted almost black, the scene's haze (it is for the ice; at the far stands it was a black curtain), and a
crowd light that left 22% at people's laps.

- `standLight.ts` is the light on everything in the stands but the people, and their dimmer. Same directions as the people's own
  (`FAN_LIGHT`), worked out in the surface's shader; the lamps on men and ice do not touch it, nor it them. New building parts:
  `light.surface(...)` for what is lit, `light.lamp(...)` for what shines by itself.
- The numbers are `crowd` in `artStyle.ts`: `bright`, `rinkside`, `overhead` for the people, `building` for the rest.
- For job 9: the cards no longer take the scene's fog, and `impostors.setLight` / `uHouse` are set from `Arena.setHouse`.
- New in the building (`arenaFit.ts`): ways in through the upper bowl (`PORTALS`), a wall and rail along the upper deck's front,
  a ribbed roof deck with air ducts, drapes in the home club's colours with its crest at both ends.

## Second pass, where a frame's processor time goes (24 December 2026, evening)

Wide camera, base 8ad9f0b2, four plays, profiler on, PC busy with the other jobs (so read the shares, not the milliseconds):

| ms | share | what |
|---|---|---|
| 6.88 | 18% | draws, main picture (about 203) |
| 6.19 | 16% | draws, mirror in the ice (about 73; it also does work the main picture would otherwise do, see below) |
| 4.85 | 13% | men: arms and hold |
| 3.89 | 10% | men: the rest of the pose |
| 2.58 | 7% | men: clips and layers |
| 2.02 | 5% | officials |
| 1.92 | 5% | draws, shadows (about 77) |
| 1.82 | 5% | world matrices of the whole scene |
| 1.39 | 4% | main picture: walking and sorting the scene |
| 1.27 | 3% | men: cloth |
| 1.24 | 3% | play state, puck, the rest of `renderAt` |
| 0.96 | 3% | benches |
| 0.75 | 2% | camera, labels, marks |
| 0.71 | 2% | the rest of the loop |
| 0.65 | 2% | post passes |
| 0.50 | 1% | goalies |
| 0.29 | 1% | crowd and arena updates |
| 0.30 | 1% | garbage collection, Chrome itself, telling the screen |
| 38.22 | | the whole |

What it saves when a thing is really switched off (`price-list.mjs`, whole picture 28.0 ms; switching off nothing reads 1.1 ms, so take
about 1 off each and trust nothing near it): all poses 13.2, the men's draws 4.6, all arena draws 3.3, `updateBench` 2.8, mirror 2.5,
shadows 1.9, mirror every second picture 1.2, cloth 1.1, stick shafts 1.0, near fans 1.0, bench men's draws 0.6.

- The mirror looks like 6 ms in a profile and gives back 1 to 2 when it goes: it is the first pass, so it prepares the skeletons and
  textures that the main picture then finds ready. Go by the price list, not the profile.
- Only the poses are big enough to give 5 ms.
- No merge between c8c1b693, 663a3b07 and 8ad9f0b2 made the frame slower: 26.2, 26.3, 25.7 ms in turns. 28.9 and 38.3 were the PC's load.
  The page's own processor time says the same (26.1, 26.5, 25.8): load makes each core slower, it does not make the page wait.
- Tried, exact, no faster, NOT in: lighter bone sums (9232f1c7, taken out again: 100 to 104%); all blades in one draw and no visor glass in
  the mirror (66 of 353 draws fewer: 98 to 99% at the wide camera, 101 to 102% at the net; kept as
  `build/next-level/4/r6/draws-alone.patch`). So fewer small draws is not the way either.
- The viewer probe costs players nothing: it only runs in an unpackaged build started with `HOCKEY_VIEWER_PROBE=1`.
- Tools: `cpu-profile.mjs --time=1` (now also the page's own processor time), `--raw=`; `frame-table.mjs`; `price-list.mjs`.

Next: men who are far from the puck posed every second picture, half of them in each, their bones in between on the others; the carrier,
whoever shoots, passes or receives, both goalies and everybody at a close camera stay at every picture. Rough guess 4 to 5 ms, not measured.

## Second pass, men far from the puck posed less often: tried, NOT in (24 December 2026, late)

On a quiet PC the wide picture takes 5.9 to 7 ms, close 5 to 6.4 (coordinator's ten quiet minutes; the built game ran at 117 pictures a
second). The 28 to 30 ms measured before were the PC's other work.

- The idea: men over 18 ft from the puck and 5 ft from anybody posed 20 times a second, a little ahead of the clock, and drawn between
  their last two real poses. Officials the same way; a calm bench every second picture.
- What it gives, quiet: 0.68 ms (noise 0.12). Only about half of the skaters are far enough from everything. Not worth it (coordinator).
- Skates and hands held on the pictures between: a planted skate slid 0.006 ft at most, a hand came 0.036 ft further off the shaft.
  At 15 a second the feet went on less evenly.
- Open: after a seek men stood up to 0.65 ft from where a fresh start puts them. Perhaps because a man's turn went by his place in the
  list of bodies, which a seek may change; not tested. Arm guard: some worst cases higher (seed 5: 138 to 167), seed 7 not run.
- Kept as `build/next-level/4/r7/far-men-posing.patch` (against a012aa23).

In: a stick's blade works out only the normals that change (`heelNormals`, exact), and a wall in the club's colour behind each penalty
box. The box never lacked a lamp: bench and box have the same light, the box had nothing behind the man.
New tools: `man-count.mjs`; `price-list.mjs --turn= --only=a,b`.

## Second pass, the building again (24 December 2026, night)

Pictures: `build/next-level/4/r8/` (`cmp1.jpg`, `cmp3.jpg`: before left, after right).

- The walkway behind the near boards (`nearSide.ts`) is worn black rubber now, not big blue slabs with yellow dashes. It stays empty:
  people there would hide the near boards from the wide camera.
- `FrontWall` (`arenaFit.ts`): panels, a stripe, the home club's name and a rail in front of the first row behind the benches and the
  penalty boxes, where the bare grey slope showed. Cut away for the wide camera on its own side.
- `ClubDrapes`: crest and club name in turn. `readable()` gives a cloth a trim that can be seen; a black and gold club had gold on gold.
  Title years and numbers stay on the rafter banners, which hang what the save really holds; none are made up for the drapes.
- `modest-pc.mjs`: every quality step with the page's processor slowed and the card's own time scaled. Needs both slots.

## A step down in quality froze the picture (24 December 2026, late)

Job 8 found it; `step-freeze.mjs` (harness) reproduces it: fresh browser profile, RTX 5090 through D3D11, a loaded PC.

| step | before: longest picture, new programs | now |
|---|---|---|
| 0 to 1 | 62 ms, 1 | 38 ms, 0 |
| 1 to 2 | 48 ms, 0 | 31 ms, 0 |
| 2 to 3 | **16,672 ms, 24** | 38 ms, 0 |

(A usual picture was 26 to 39 ms in those runs, so the numbers are rough; the program counts are exact.)

- Step 3 set `castShadow = false` on one lamp. three.js writes the number of shadow lamps into every lit program. Now `dropShadow`
  (lessWork.ts): in a running game the lamp stays a caster, its map is not drawn again and `shadow.intensity` is 0. It still costs its
  few reads a pixel and keeps its map's memory. A game that STARTS on Low builds without the lamp, as before.
- Step 1 threw the ice marks' material away and built it anew, with the resolution in the shader text. Now `IceWear.resize`.
- **Rule for the ladder:** a step taken in a game changes numbers only. Light count, shadow type, tone mapping, defines and
  `needsUpdate` on a material all mean new programs. Run `step-freeze.mjs` after touching it: it fails on any new program, in the
  step or at the next three cuts, and on a picture more than 50 ms over the usual.
- No waiting for a whistle is needed: there is nothing left to hide. The ladder still only goes down.

## The scoreboard's underside, the top of the bowl, the bench (24 December 2026, late)

- `scoreboard.ts`: under the main ring a second, smaller one leaning to the ice (club name, crests on its corners), pipe frame, four hangs
  of speakers, and a disc with the crest (no crest: the club's initial). The dark parts take the stands' light (`StandLight`).
- **The board as a guest's screen (job 8):** `arena.setBoardGuest(g | null)`, `BoardGuest` in scoreboard.ts. Painted when `key` changes. The
  underside is its own 512 px picture, seen as a disc, its top toward the camera's side.
- `arenaFit.ts buildTopDeck`: over the last row a concourse (y 66) and, on columns, suites and press desks (y 75 to 84). One 2048 x 256
  picture; `lamp(..., 0.3)`, so the rooms stay faintly lit in a dark house.
- Benches: everything there now takes the stands' light. The scene's lamps hardly reach in, which is why it was black whatever its
  colour. The wall is pale on purpose: a man in black has to stand out on it.

## The dashed outline round fast men (24 December 2026, late)

Found by job 5 in the shots with the lens blur. The streak's mask of the men (`motionBlur.ts`) is half size with a hard edge; the lens had
already spread dark cloth a few pixels past it, and those pixels were kept as still background while the edge inside them was averaged
light. Now a background pixel that a man's streak reaches takes the average of the background along the streak. Pictures:
`build/next-level/4/r9/s-mb.jpg` (before left). To look at it, force the pass on: it only runs in the close shots.

## The wide camera beside NHL frames (24 December 2026, late)

Pictures: `build/next-level/4/r9/cmp-wide.jpg` (before left). The NHL frames stay in K:/rink-lab, never here.

- Glass posts and top edge mid grey and thinner (`artStyle.ts` posts): black ones ruled the picture off. (They were dark after the EA footage.)
- The lamps' shine in the ice fades as the camera looks down steeply (`arena.ts`, `lamp *=`): upright white smears that no TV frame has.
  Low cameras keep it. It only ever takes light away from the ice.
- Two of four solid ad panels on the boards are white with coloured letters (`BRANDS.board`); the lit ribbon keeps its colours.
- Still says "game": the grey back of the near boards and the empty walkway along the bottom, the thick dark posts of the penalty boxes, men
  who all stand in much the same crouch, ice ads and centre logo with hard clean edges.

## The bottom of the wide picture, box posts, paint under the ice (25 December 2026)

Pictures: `build/next-level/4/r10/cmp-near.jpg` (before left), `near.jpg` (play on the near boards).

- **Near rows** (`crowdImpostor.ts` NEAR_SIDE_ROWS) sit about a foot higher, as high as `nearSeatClear` allows for a man sunk into his seat;
  the rubber walkway and the back of the boards fall into the dark they come out of. They still hide only floor: where the near boards go
  see-through for play on them, a head over the boards would hide a man's legs. `near-clear.mjs` draws the picture with and without the
  crowd and fails if a pixel over the ice differs (the timekeepers and box attendants at the glass are counted apart).
- **A little soft**: the grade pass (`artStyle.ts` uNearFans) turns its sharpening into softening below the foot of the near boards, in the
  wide camera only. No new pass, no new texture reads.
- **Box posts**: the door frame is boards-deep only up to the rail, a thin grey post above it; the partitions' posts are grey, not dark metal.
- **Paint** (`iceCanvas.ts` underIce): logo and ads on a layer of their own, worn, blurred by about an inch, a little ice over them. Lines
  are not touched. Costs one canvas when the sheet is painted, nothing per picture.

## Box backs, a black crest, soft reflections (25 December 2026)

Pictures: `build/next-level/4/r11/logo.jpg`, `refl.png` (before left; top row Medium, bottom row High).

- Backs of the penalty boxes (`nearSide.ts` paint): dark, a club stripe, a small dim name.
- Logo under the ice: half the blur and wear, ads a little less. Black went grey mostly in the ice shader (`iceLook.ts` `paint`): it knew
  paint by its colour, and black has none, so a black crest was hazed over like bare ice. Dark counts as paint now.
- Square steps in the men's reflections (`arena.ts`): the edge test asked "is there any colour here", so every half-covered pixel of the
  mirror counted as full; the low resolution (a quarter of the size on Medium) only set how big the squares were. The mirror's own alpha is
  the edge now, and the seven taps are never spread narrower than its pixels. Same number of taps.

## The quiet window: commands (25 December 2026)

From this worktree's folder, in Git Bash, one at a time, nothing else drawing. Each takes both slots, gives them back, prints and keeps a log
`build/next-level/4/quiet-<job>-<time>.log`. The servers are up (5254 = the newest commit, 5204 = 174a0749, 5244 = b2161f61).

| # | command | minutes |
|---|---|---|
| 0 | `bash scripts/dev/render3d-harness/quiet.sh serve` (only starts what is down) | under 1 |
| 1 | `bash scripts/dev/render3d-harness/quiet.sh cost` | 8 |
| 2 | `bash scripts/dev/render3d-harness/quiet.sh freeze 3` | 2 |
| 3 | `bash scripts/dev/render3d-harness/quiet.sh modest` | 5 |
| 4 | `bash scripts/dev/render3d-harness/quiet.sh stop` (5244 and 5254; 5204 was started by hand and stays) | under 1 |

Minutes: a trial with one round took 5.9 (cost), 0.6 for one run (freeze) and 2.9 (modest) on a busy PC; the full runs are worked out from that.

Reading them:
- **cost**: compare the three `frame` numbers of a block with each other only. A difference under about 1 ms is noise. b2161f61 is
  older code all through, so its men may be doing something else in that second.
- **freeze**: 0 new programs everywhere, and the longest picture less than 50 ms over the usual one. It says ok or FAIL itself.
- **modest**: a step holds 60 where processor and card are both under 16.7 ms, 55 (where auto steps down) under 18.2. 4x slower than Max's PC is a
  very weak processor; 2x and 3x (added since) show where 60 stops. The card's figure is the most it can need: it includes waiting for the processor.
- **The automatic setting**: High is right to start from if High holds 18.2 at 4x. If only Medium or lower does, auto takes 3 s a step to get
  there, with no freeze, and that is fine for one step. If High and Medium both miss by far, auto should start lower on such a PC:
  that is a proposal to make then, with these numbers, not before. If Low misses 4x by nearly as much as High, the processor is the
  limit and no start step helps: then the answer is less work for the processor, not another setting.

## Less work for the processor: where it goes now (25 December 2026, dd01b44b, nothing changed yet)

Wide camera, seconds 82 and 1100, 600 pictures a column, profiler on and other jobs running: read the shares. Quiet, the whole is 8.3 ms
on High and 6.9 on Low. `cpu-profile.mjs --views=wide --at=82,1100 --frames=300 --base=5254@3 --raw=x.json`, then `frame-table.mjs x.json`.

| what | High ms | share | Low ms | share |
|---|---|---|---|---|
| skaters: arms and hold | 3.08 | 15% | 2.76 | 17% |
| skaters: the rest of the pose | 2.09 | 11% | 1.97 | 12% |
| skaters: clips and layers | 1.54 | 8% | 1.56 | 10% |
| officials | 1.28 | 6% | 1.14 | 7% |
| benches | 0.62 | 3% | 0.36 | 2% |
| goalies | 0.26 | 1% | 0.25 | 2% |
| skinning: bones worked out and sent to the card | 0.99 | 5% | 1.35 | 8% |
| cloth | 0.80 | 4% | 0 | 0% |
| main picture: draws and state changes | 3.32 | 17% | 3.05 | 19% |
| main picture: walking and sorting the scene | 0.36 | 2% | 0.36 | 2% |
| mirror in the ice: draws | 1.96 | 10% | 0 | 0% |
| shadows: draws | 0.87 | 4% | 0.81 | 5% |
| post passes | 0.31 | 2% | 0.27 | 2% |
| world matrices of the whole scene | 0.62 | 3% | 0.91 | 6% |
| play state, puck, the rest of `renderAt` | 0.57 | 3% | 0.53 | 3% |
| camera, director, labels, marks | 0.44 | 2% | 0.39 | 2% |
| crowd and arena updates | 0.17 | 1% | 0.07 | 0% |
| rest of the loop, garbage, Chrome itself | 0.64 | 3% | 0.40 | 2% |
| whole | 19.92 | | 16.20 | |

Really switched off (`price-list.mjs`, now with `--step=`; busy PC, nothing switched off reads 0.2 to 0.3): High 13.0 ms: poses 6.1, arena draws
2.0, men's draws 1.7, mirror 1.6, officials 1.4, shadows 1.4. Low 12.9 ms: poses 7.2, men's draws 2.3, arena draws 1.3, bench men 0.9, the
rest within noise.

The poses are half of Low, and flat: under `renderAt` no function has more than 0.5 ms of its own. Making single functions quicker will not do it.

Where 60 holds: `modest-pc.mjs` now measures 1, 2, 3 and 4 times slower. Its first run was on a busy PC (wide, middle: High 12.2, 28.3, 50.5,
66.7; Low 9.1, 22.2, 42.2, 55.8). A straight line between the quiet 1x and 4x figures of dd01b44b puts 60 at about 1.7x for High, 1.9x for
Medium, 2.1x for step 2 and 2.2x for Low. An estimate until the next quiet window measures 2x and 3x.

## An even pace on fast screens (25 December 2026)

- `steadyPace.ts`: on a screen from about 116 Hz a picture is drawn at every second, third or fourth refresh, the quickest the PC holds with room, never fewer than 58 a second by choice. `onScreen` in the renderer asks it at every refresh; harnesses that call `animLoop` themselves never meet it.
- The player's choice: gear menu in the match, "Frame pacing", Steady (default) or Fastest, kept in `hockeyMatchFramePacing`, at once in the running game; clips and My Replays read it when they open. `?pace=0` turns it off in the harness.
- Quiet PC, 240 Hz, High: the length changes from one picture to the next in 2% of pictures instead of 52%, late ones 7 a minute instead of 20 to 85, at 70 to 74 pictures a second instead of 105 to 125 (`build/next-level/4/quiet-window-1225-0422`).

## The late picture at second 146.4 (25 December 2026; harness game, seed 3, fixture 3, broadcast camera)

- What it is: the bench cam card goes up. Chrome's drawing thread stops 149 ms compiling its drawing programs for the card, then 44 and 57 ms more blending it (Skia Graphite; trace `build/next-level/4/r12/hitch-card.json`), and the 3D shares that thread. The page's thread and the 3D's own draws are as always. Seen on the loaded PC as 160 to 270 ms; on the quiet one 71 to 117.
- Not it: a cut (declined), a texture, a buffer, a program of ours, the card's shadow or its fade. A look-alike painted beforehand did not help (one run). A second start on the same browser profile halves it.
- This is the installed Chrome (159). The game's Electron 42.4 has Chromium 148 with Graphite off. What cards cost there is open: 308 and 279 ms near the goal card in two runs on the loaded PC, camera and card not told apart.
- The same seed plays another game in Electron: the first goal is at 481.9, in Chrome at 950.5. A second found in one is not that second in the other.
- The late picture every 10.1 s in the quiet-window logs was `late-pictures.mjs` itself, reading its rows; about 6 a minute in every row there. It reads once now.
- Tools: `late-pictures.mjs`, `hitch-trace.mjs` (Chrome's trace round a second), `card-hitch.mjs` (every card that goes up and the longest picture after it; `--shell=electron`).


## One seed, two games: Chrome, Electron and Node (25 December 2026)

- `v8-parting.mjs`, seed 3, fixture 3: Node 24 (V8 13.6), Electron 42.4 (V8 14.8) and Chrome 159 make the same league and club and then three different games. They part at event 15 (second 3.5) or 81 (second 15.5).
- Cause: `Math.log`, `exp`, `atan2`, `acos`, `sin` and `cos` differ in the last digit between V8 versions (Electron to Chrome: atan2 in 15% of the calls asked, exp 7%, log 7%, acos 5%; Node to Electron: only sin and cos, 3%). `pow` and `hypot` did not differ. The first in the run is `Rng.gaussian` (src/engine/shared/rng.ts, line 60: log and cos), already while the league is made; rounding hides it there, the watched game does not.
- Not a sort, not a locale: with every Math answer cut to 24 bits the three play the same game, event for event (one seed tried).
- Safe: My Replays, they hold the stream itself (src/render2d/playback/clip.ts). Not safe across an Electron update: anything played again from its seed. A save's games not yet played get their seed from the career (`gameSeedFor`), so after an update the same save may play its next game differently; nothing breaks, but it is not the same result.
- For the team: a second found in Chrome's harness is another game's second in Electron, and a test in Node plays a third one. A saved game (`broadcast-film.mjs` save and game) is the same everywhere.
- If it should ever be fixed: our own log, exp, sin, cos, atan2 and acos for the engine, one file. It changes every seeded game once and the calibration would have to be run again. Nothing changed now.

## The repeated passes over a man's bones (25 December 2026)

`pass-count.mjs`, 480 pictures of seed 3: 493 walks over a whole man or arm a picture, 105 of them move nothing; 852 walks up to the root, 850 move nothing. But since the cheaper bones (99d85c80) a still walk costs 1.5 us and a still look up 0.6 us (the quickest of nine, so at least that): all of it together about 0.7 ms a picture. The whole-body ones that never moved anything: `AthleteRig.apply`'s first, `Swing.step`'s and `FootLock.step`'s (and `LastWord.step`'s first, 100% rounded), 26 a picture, about 0.04 ms. Not worth a change in code others are working on. What could still pay is asking less in `LastWord.step` (`lies`, `elbowOut`, `reach` ask for the same chest, upper arm and forearm several times), and only when that code is being rewritten anyway.

## The automatic quality coming back up (25 December 2026)

`autoQuality.ts`, off by default (`qualityClimbs`): down as before; up one step at a cut after 90 calm seconds, the loop under 9 ms, and three times as long a wait after a step that did not hold. Not yet seen working in a real match: the PC was too full for 57 pictures a second. `electron-quiet.mjs --parts=climb` tries it.

## The first goal's freeze in Electron, and its cure (25 December 2026)

- What it is: the first time a graphic of a new shape is drawn, Chromium's drawing thread waits for Windows' shader compiler (`D3DCompile`). 32 of Skia's programs at the first goal (66 compiler calls): 12 for the goal tag, 20 for the lower third, where 162 of a 260 ms picture is that wait (trace `build/next-level/4/r13/goalb-cards.json`). The page's own thread is free then: not the fonts, React, the portraits, the replay or the 3D.
- Electron keeps these programs in memory only (it makes no `GrShaderCache` folder), so the first goal after every start of the game pays, not only the first ever.
- The cure, off by default: `WarmCards.tsx` plays the real graphics one after another at a hundredth of their strength while the match opens (about 5 s). `localStorage hockeyMatchWarmCards = on`. All of them at once left 7 programs for the goal, one after another leaves 2.
- Loaded PC, longest picture just after the lower third: 267, 279 and 288 ms as the game is; 58 warmed one after another (one run); 125 without soft shadows (one run); 54 with the graphics hidden (one run). The quiet run decides.
- Not cured by it: the replay's start, 130 to 590 ms in our own loop, and the way back from it, about 200 ms (loaded PC); both under the wipe.
- `electron-quiet.mjs`: goal runs cards, warm, plain, hidden, then repeats if there is time; `--trace=` writes Chromium's trace of the goal.

### The warm cards are on (25 December 2026, after the quiet run)

- Quiet PC (`build/next-level/4/quiet-1225-0953.txt`), longest picture just after the first goal's lower third: 96 and 104 ms without them, 12.6 and 12.6 with, 58 without soft shadows, 12.6 with the graphics hidden. On by default; `localStorage hockeyMatchWarmCards = off` turns them off. Once a start of the game.
- They are drawn at 0.4%, not 1%: at 1% (3 steps of 255) the club names could just be made out over the dark stands. At 0.4% no pixel changes by more than 1 of 255 over black, grey, white or the paused picture, they catch no click and the screen reader is told nothing (`warm-cards-check.mjs --part=look`).
- 12 steps, about 6 s, the pregame's cards first. With a mode clicked at once they were through before the 3D was up. A goal forced into the middle of them: one lower third, one goal tag, one assist, nothing doubled.
- Steady costs no lag there: key to picture 11.3 ms against 13.0 to 13.3 for Fastest. The climbing quality saw no cut and did not rise: still off, still unproven.

## Opening a match, and Max's notes of 25 December (parts D and E)

- **Why the page froze.** The driver builds every program a second time at its first draw, and any question put to the card
  (an uploaded texture, a uniform's place) waits behind that. `warmDraw.ts` draws one kind of thing at a time into the frame
  buffer and then waits on a fence, so the page stays free. A new pass with materials of its own must be compiled in
  `prewarm` (rink3dRenderer.ts), or its programs land in one block again. Measure with `scripts/dev/open-freeze.mjs`.
- **The loading screen.** `MatchLoading.tsx`; its steps and their share of the bar are in `opening.ts`, measured times. The
  engine reports each period it has played (`onPeriod`, `watchOpening`); that part is `ENGINE_SHARE`.
- **The tribute.** `tributeBoard.ts` paints it, `tenure.ts` has the facts. A penalty's whistle does not start it, and the cut
  to the next draw waits for it (`tributeUp`). A jump by the viewer ends it.
- **Deadline day.** A room question carries `packages`; only the trade desk closes a deal. `phoneEnds` keeps the calls that ended.

## Opening a match, third pass (2026-12-25, evening)
- The 3D picture starts at the click, beside the engine: the worker's first `watchOpening` message names the clubs (`MatchClubs`), `App.watchNext` calls `beginPicture` (`src/renderer/lib/earlyPicture.ts`), the match screen takes it over with `takePicture` (the canvas moves, nothing is built twice) or makes its own when the clubs or the settings differ. `dropPicture` when there is no game or he leaves.
- How to watch is asked on the loading screen (`WATCH_MODES`); a pick starts the opening show by itself. No pick: the old picker over the ice.
- The match-day card reads the models (`readyModels`) unless he had his last game played (`hockeyWatchedLast`). About 4 s of the first opening of a session.
- Click to the show, real app on a loaded PC: before 40.8 and 33.0 s, after 23.6, 23.7 and 27.5 s (the last under more load). What is left: the engine (12 s, its own thread), the warm-up draws that outlast it (5 s), loading the game into the picture (4 s, four stretches of 1.4 s). Not yet measured on a quiet PC.
