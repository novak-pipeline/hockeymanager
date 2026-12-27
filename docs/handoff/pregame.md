# The pregame show (job 8)

## The choice, before building (2026-12-24)

**What EA and a real broadcast do.** The house is black. The whole sheet is one projected picture in the home club's
colours, and the men skate over it as dark shapes with a lit edge. The camera starts high in the bowl, then drops to
ice level among them. One card at a time comes up over the action (a goalie's season, a scorer). The lights come up on
men who are already at the dot. Before that, a real building has twenty minutes of warm-up: laps, shooting lines,
three-man rushes, pairs passing, somebody stretching on the red line, a rookie sent out alone for his first lap.

**What ours lacks.** Everything behind the cards. The cues are good (title, banner, rookie lap, stories, line-ups,
anthem) but in 3D the opening is a frozen faceoff and a few camera spots. The rookie lap is a crowd shot.

**Ways to build it**

1. *A second scene* with its own men, played before the match. Clean, but it doubles the rigs and shaders, hitches at
   the change and jumps at the faceoff.
2. *Keyed clips on paths*, played on the match rigs. Cheap to stage, but it is not our skating: men slide, everyone
   moves alike, and every fix the skating and arm jobs make is missed.
3. *Time before zero.* The match clock runs from minus T to 0. A planner writes the show as the same kind of data the
   engine writes (places, passes, shots, saves), and the renderer draws it with everything it uses in play: skating
   core, stick holds, shot and pass moves, the goalie's planned night. At 0 the real game is simply next.

**The pick: 3.** The men, the arms and the goalies are the ones from the game and get better as the other jobs do. No
new meshes (each club already has 16 skater bodies), and no jump into the faceoff, because the last moment of the show
is the first moment of the game. The price: the planner has to keep a dozen men a side apart by itself, and the
renderer knows one puck, so the show draws its own.

**Light.** Warm-up in house light a little down, because it is where the numbers are read and sticks and hands have to
be seen. The dark and the light show belong to the entrance and the introductions, which is where a real building
spends them; coming after the bright warm-up it also reads much darker.

## What is built (round 1, 24 December 2026)

**Running order** (`src/render2d/broadcast/pregameScript.ts`, seconds): full 59.7 = warm-up 24, light show 10, ceremony 25.7
(introductions 14.2, anthem line-up 5.5, to the dot 6). With a debut also 59.7 = rookie lap 10, warm-up 14, the rest the same (round 5: always under a minute).
Short modes 9 to 12.5, key moments 3.5. Skip = the clock goes to 0, one clean cut.

| File | What it does |
|---|---|
| `src/render3d/pregame/show.ts` | the whole show from a seed: parts, camera shots, lamps |
| `mover.ts`, `warmup.ts` | men steered at 20 Hz who keep clear of each other; laps, shooting lines, horseshoe, rushes, a loose glide, the rookie's lap |
| `ceremony.ts` | introductions, blue lines, then every man onto the exact place and heading of the game's first frame |
| `stage.ts` | the show as time before 0 on the match clock, in the shape the renderer already draws |
| `lightShow.ts` | the four real lamps as moving spots, beams, the picture on the ice (three patterns, crest, name) |
| `bodies.ts`, `pucks.ts`, `shots.ts` | stretching, leaning, standing at rest; a puck for every man; camera moves |

**Hooks in other jobs' files.** `rink3dRenderer.ts`: `startPregame`, `planPregame`, `endPregame` and the `pre*` methods; every
one does nothing when there is no show. `arena.ts` (job 4): `showDim` puts the club's colour round the stands; the dark itself
goes through `setHouse`. Cameras (job 5): the show moves the camera itself in `preCam`, nothing in `camera/*` changed.
`director.ts`: only `staged: true` (the 3D view) gives the new plan; the 2D viewer keeps the old one.

**Do not:** add a light to the scene (every program builds again), or move an arena mesh without updating its matrix yourself.
Any new drill must pass `pregame.test.ts`: no two men nearer than 3.4 ft, no push above 42 ft/s².

**To see it:** `R3D_PORT=5208 node scripts/dev/render3d-harness/pregame-film.mjs out.mp4 --q="pregame=all&debut=1&logo=1" --secs=62`,
or `--at=12,20,38` for stills. With the graphics: `scripts/dev/broadcast-film.mjs`, job option `"drop": "full"`.

**The dark.** `preHouse` in the renderer sets it all: `setHouse`, the lamps behind the men (they go down less, or a black
kit is a hole in black ice), and the crowd (`setCrowdPregame`: dimmed, phones, the club's colour on heads and shoulders).
`crowdUp` in `stage.ts` says how loud the building is: up for the introductions, still for the anthem, settled at the drop.
`endPregame` gives everything back; skip and seek both go through it.

**Two things that fooled me.** After a merge, start the page's server again: it keeps `people.bin` from before and the crowd
turns into simple figures without phones. And nothing may let go in the frame the game starts: the standing rest did, and ten
sticks moved at once (`restUntil` in `bodies.ts` now lets each man go down in his own time before the drop).

## Round 2 (24 December 2026)

- **The cameras are found, not placed** (`scout.ts`). Every man's track is known before the show, so some hundreds of low places
  (the glass, the blue line, behind the net, in the pack, job 5's `overTheShooters`) are tried against the real tracks. A picture
  of a club needs five men of a fifth of the picture's height or more, together over a third of it; a picture of one man
  needs him 0.4 of the height, nobody across him and nobody large in front. `scout.test.ts` holds that over 30 nights.
- **Cards and cameras are planned together.** `showGraphics` runs first; `show.cards` says when each card is up and whom it is
  about (`aboutWhom`), and `planShow` puts the camera on him, or on both men one after the other.
- **Fourteen men a side**, two pairs passing in the middle, laps in a bunch with a tail instead of a ring.
- **The dark** follows job 4's lit stands: stands 0.03, signs 0.28, and only a breath of club colour. In the warm-up the ice is
  lit and the seats are half down (`LightState.bowl`). The seats come back in four steps in a second and a half after the anthem.
- **The lit ice lights the men** (`manLight` in `preHouse`): without it they were black cut-outs on gold.
- **The lamps take the club's own colours** (`planPregame({ club })`), not the sweater's: a black kit gave a grey show.
- **Two clubs in one colour:** the visitors' graphics take their second colour (`awayInk` in `BroadcastOverlays.tsx`).
- The cameras have dice of their own, so a change of camera never changes what the men do. Before, it did, and one ceremony in a
  hundred ended with a man still drifting; who has further to go now leaves sooner (0 of 800 above 0.5 ft/s).

## Round 3 (24 December 2026)

- **The three stutters** were no shaders. At the cut into the warm-up a dozen sweaters were painted in one frame (over twelve, and
  the whole sheet goes to the graphics card again): `dressAhead` now paints the next part's men on idle rigs, one every third
  frame, and `assignRigs(..., worn)` gives each man the rig that wears his sweater. At -4.3 s the broadcast camera counted the
  game's turnovers, at the drop the goalies' night was planned: both, and the show itself (`planShowSteps`), are done a piece a
  frame while the viewer chooses how to watch (`foreseePregame`, `chores`). What is not done when he clicks is done at the click.
- **One clock.** The cards ran on `setTimeout`, the picture on its own time, which a slow frame holds up: seconds later a card
  stood over another man, or over the next card. `ShowDesk` (render2d/broadcast) runs cards and the start of play by
  `Rink3dRenderer.showClock`. `cards.test.ts`: 30 nights, a stuttering picture, one card at a time, each over its own man.
- **A man near the lens has light on him** (`lensLight` in `show.ts`): in the low light-show shot one of the four lamps works from
  behind the camera.
- **Passers-by:** the scout prefers places nobody skates past (`Take.pass`); within 13 ft of the lens 15.3 -> 4.3% of the warm-up.
- **Job 5's moves, on film:** `roundTheBowl`, `aheadOfHim` and `lowByTheGate` are used (the last when the lens stays clear, three
  nights in four). `overTheShooters` alone is wide and empty, so it is only one of the places the scout tries.

**Ideas, nothing built:** the scoreboard's own show; banner raising and jersey retirement as real scenes (now only a card); the
rookie's plate when his draft facts are not known.

## Round 4 (24 December 2026)

Looked at for this round (looking only): the opening of an EA NHL 27 match and its trailer. What it does that ours did not: it films a
goalie from over his own net, out onto his team-mates on the projected picture, so there are always men at three distances; and it goes
from the bowl down among the men instead of from one wide shot to another.

- **A goalie's picture** (`goalieShot` in `scout.ts`): the camera is behind or beside his net and looks out. He is near the lens, one of
  his men comes in on him, the rest stand behind. The shot is made for it (`forGoalie` in `warmup.ts`): nobody else sets off just before,
  one man lets it go about 1.15 s into the picture, at the glove, and the puck stays in the drawn glove for 1.5 s (`held`). While his card
  is up his club is in a shooting drill, never on laps. His skates are above the card.
- **The light show is three pictures** (`BOWL_AT`): the bowl with the two clubs' names (4 s), over the home goalie onto the ice (3 s,
  `netShot`), low with one man and a beam behind him (3 s). From the second on the projection is another one: a crest at each end, the
  right way up for whoever stands behind that net (`LightState.scene`). `iceShot` and `lensLight` are gone, `lamps` does the lighting.
- **Upside down since round 1:** the crest and the club's name on the ice were turned 180 degrees for the camera. Fixed.
- **Through the goalie since round 1:** two of the three lap lanes led through the crease and the net (79 times in 16 test halves). The outer lane
  now goes behind the net, the inner ones turn in front of the crease, and `mover.ts` keeps everybody off the two
  and sends a man round when they are in his way (`roundNet`). Tests in `pregame.test.ts`: nobody through them, nobody stuck at them.
- A camera that follows a man is kept inside the round corners of the boards (`inside`); it used to look through them.
- The lens is sharp on the man a picture is about (`PregameStage.about`), wherever in the picture he is.
- Starters' names are up for 2.05 s each (were 1.5): the introductions are 2.2 s longer.
- A cut posed all men twice in one frame; now once.

## Round 5 (24 December 2026)

- **The scoreboard is part of the show** (`boardShow.ts`: what it looks like; `board` in `show.ts`: when). The warm-up clock, running to the
  lights; 3, 2, 1; the home crest; each home starter with his portrait, number and name from his call to the next; the crest through the
  anthem; then the game's own score. Job 4 owns the object (`scoreboard.ts`, `arena.setBoardGuest`): it paints only when the key changes,
  at most about once a second, and paints its own picture again on null (the end, a skip, a seek: `endPregame`). A missing portrait is the
  crest, a missing number is left out. The viewer paints the portraits off the page (`portraitCanvas`), the same as on the cards.
- **The light show starts on the board** (`COUNT_S`, `BOWL_TO`; `countThenBowl` in `camera/showMoves.ts`): close on the count, a pair of beams
  more with every second, then the picture falls away onto the bowl as all of it comes on. One move, no cut. The names of the clubs come after.
- **The first starter is seen on the board as well** (`board-intro`, `underTheBoard`): his face over the ice, him in the spot below.
- **Nobody between the lens and a goalie while his card is up** (`crossed` in `scout.ts`, ten looks a second). Cameras nobody ever crosses come
  first; when there is none, his club's warm-up is skated again (`plan` in `show.ts`). His pads stay above the widest card (`CARD_TOP`).
- **The crest, not a letter:** the projection took the crest once, when the show began, and an imported club's was still loading. It is
  taken as soon as it is there (`LightShow.setCrest`); the letter is only for a club that has none.

## Round 6 (25 December 2026)

Max: "in the pre game vid some people are floating". Two causes, both ours:

1. **Back in the picture.** The show does not pose men nobody will see in the next second (`PregameStage.seen`). It moved them
   along but kept their old place, so on the first frame back they "skated" from there at 100 to 680 ft/s. That threw hips and
   skates up to 2.5 ft off the ice; at the film's pace two of them never came down before the cut (seed 3 with the rookie
   story, 20.6 to 22.5 s). Now such a man starts afresh, as after a seek: `forgetBody`, `putDown`, the sim's facing.
2. **Up on the toes.** The idle clip stands on its toes. Standing men get their skates laid flat by `keyRig`; those who
   stretch or lean had the clip's: toes 2 in into the ice, heels 2 in up. `bodyPose` now asks `braceRig` for `flat`.

`scripts/dev/render3d-harness/pregame-feet.mjs` measures everybody in every frame (lowest steel, tipped skates, slides, the
boots as drawn, bench people over their floor, contact shadows), on the test page or, with `--viewer=1`, in the real match
screen; `--trace` names the step that lifts a man, `--shots` takes the picture. `bodies.test.ts` fails without either fix.

Max: "i want pre game vid even if we select condensed highlights". In 3D the show is now the same in every watch mode
(`openForWatchMode`); the presentation setting still decides how long it is and whether there is one. When it has run out, the
usual spinning clock takes the men at the opening faceoff to the first highlight (`startPlay(mode, true)`); skipping it cuts
straight there. The 2D view keeps its short open.

## Round 7: men through men (from the hunter's list)

Counted with the hunter's `men-through.mjs`, 240 s each of seeds 12, 7 and 23 (23 was looked at only at the end), trunk lines
closer than 0.7 ft, before and after: a man coming on 5 -> 0, a man leaving 27 -> 5, a player and an official 19 -> 6. At a choppy
20 pictures a second (seed 12, after only): 0, 4 and 1.

- `wayRound.ts`: `doorSpot` (where he climbs over, `PASS_FT` from anybody who is or will be there) and `wayRound` (the smallest
  swerve clear of everybody, 1.3 s ahead). The renderer gives it the players' real way from the play (`withPath`): they curl, and a
  straight guess put an official in front of a man rounding the net.
- Left over: single meetings of a tenth of a second or less in the crowd at the door; two officials can still cover each other
  (seed 12, 48.2). Men who are both in play are the engine's spots and their lean, not touched here.
- The linesman at the dot stands as he should. In real broadcast pictures he works with his back to the nearer boards: facing the
  camera at a far dot, his back to it at a near one, then backs off to those boards. So he does hide a near dot from the main camera;
  the show's own shot (`pastLinesman`) looks round him. No real picture of the drop itself at a near dot was found, only just after.

## Round 8: over the boards

A man coming on or going off used to be lifted over the boards whole, in his skating pose, in a quarter of a second. Now he climbs
(`climb.ts`): a glove on the rail and the stick in the other hand, then either one leg up and over, his seat on the rail and the other
leg after it, or both legs at once (about one in three). Coming on takes 0.8 s, going off 1 s.

- **Who is on the ice when stays the engine's.** The new man starts 0.75 s before the play has him on (`comingOver` looks ahead in the
  timeline) and lands as it does; the relieved man finishes behind the boards, after the play has let him go.
- **Placed from the boards, not from him.** Skates and glove are keyed from the face of the boards and handed over relative to where his
  hips really are, so his speed never drags a hand along the rail. `keyDown` puts the palm on the rail (`rail`), and if his arm is short
  his back bends to it (`leanTo`). `climb.test.ts` checks both ways, both variants, both hands: no skate, shin, knee or seat more than
  0.08 ft into the boards, the palm on the rail while it holds him.
- **A place each.** A man gets his spot along the boards as he gets up from the bench (`goSpot`, 3.4 ft apart); men going off keep clear
  of it. The bench has him back where he came down (`cameDown`).
- Meters: `climb-time.mjs` (time, height, jolt), `in-the-air.mjs` (whole body off the ice, away from the boards).
- The time is the coordinator's "better part of a second", not measured: in the 2 of our 22 real clips I stepped through, and the
  stills of 8, no whole climb is in the picture.
- Left over: the engine can stop a man dead at the door (seed 58, p32, 53.3 s: 24 ft/s to 0 in 0.1 s) before his climb begins.

### After the first look: hands and knees thrown during the climb (2026-12-25)
Job 6's jerk meter found it (seed 3, `jank-meter.mjs --seed=3 --windows=3 --secs=30`). The switch from the climb to play was not the cause; six things were:
- The top glove was turned about the shaft up to a limit; asked for half a turn it went from one limit to the other in one picture. On the boards it is no longer turned (`solveArm` `round`).
- That arm's elbow was told to hang down, which up on the rail is the line from shoulder to glove: no side to go to. It points out.
- Knees were keyed as directions, and a leg that swung through its own direction swapped the knee over. They are keyed as a turn about the leg now (`turns` in climb.ts); the skates' paths were searched again, clear of the boards and away from his own hip.
- `skatesDown` and `stickOffBoards` still worked on a man on the boards. They leave him alone.
- `stickInGlove` kept the blade low as for a man lying on the ice. Not on the boards.
- The hand went from the rail to the shaft in 0.14 s; it takes 0.4 s now.
Test: nothing of his thrown harder than 150 m/s² over the whole climb (climb.test.ts). A man standing by the boards far from his bench skates to it first (`CLIMB_NEAR_FT`; seed 42, 447.5 s).
Left: a man who leaves in the middle of a pass or a shot drops that pose in one picture (seed 3, 2157.0 s p29); the first picture of climbing off still moves an elbow up to 15 cm.

### The stick's lift and the reach for the rail (2026-12-25)
Going off, the stick went from the ice to behind him in 0.1 s. He begins 5 ft from the boards now, 0.3 s before the climb's own clock (`CLIMB.fromS`), and blends in over 0.45 s. The keys had been searched on the bare test rig, whose arms and shins are longer than the drawn man's; stick, skates and knees were searched again with the drawn man's lengths, and climb.test.ts checks both bodies.
`LastWord` works on a climbing man too now (it only watched before), so part of the gain is its limit on the hand and not the keys.
Seed 23, hands: 547 to 186 m/s² (right, stepping off), 660 and 591 to under 165 (left); 3.37 to 2.75 a minute over the 3 x 20 s. Left: forearms up to 205.
Coming on, the pair of 197 and 192 at the landing was `LastWord` cutting into a hand that was smooth already: it only watches a man coming on now, and limits one going off (seed 23: under 130 with both legs at once, 132 stepping over).

### Two officials as one striped shape (2026-12-25)
An official skating past another only leaned off him when already near. Now each goes round the rest of the crew as he goes round players, 4.5 ft wide (`CREW_PASS_FT`, `OnIce.room`), except round one who stands where he is going himself. Seeds 12, 7 and 23, 20 to 140 s: closer than 3 ft 14 times (8.3 s) before, once right through each other; 3 times (2.5 s) after, never nearer than 2.3 ft. Left: two who come to stand side by side (seed 23, 115 to 118 s).

### Officials against players: they see it coming (2026-12-25)
The hunter's first fault: an official inside or on top of a player. He asked for 2.8 ft between middles, looked along one straight line, and did not know the boards: he dodged into them and was skated through. `crewWay.ts`: once a picture everybody's place over the next 1.5 s is worked out (`lookAhead`; a man on his way to the bench or over its boards from `benchWay`), and each official tries 65 ways to skate, no harder than he can push and with the boards where they are, and takes the one nearest to what he wanted that leaves 5 ft to a player and 7 to the puck. Clear way: nothing changes. On the last 14 ft to the dot the linesman asks for 2.8 ft only (the centres wait there; with 5 he stood off until the drop).
Meters in the round's scratch: contacts = chest to chest under 2.5 ft; drops = how long before the drop he is at the dot.
Seeds 83, 104, 117, 12, 58, 31, 205 and 9, 10.25 minutes, same starts: 44 contacts (13.3 s) before, 8 (2.1 s) after; on the last four, not tuned on, 17 to 4. Within 6 ft of the puck 8% of live play before, 2.4% after. At the dot 2.1 to 5 s before the drop (2.0 to 6.4 before). Left: seed 31, 1860.5 s (0.2 ft, p43) and seed 58, 666.9 s (0.3 ft, p34).

### Going off, each man his own few feet of boards (2026-12-25)
A man going off took one of three places 3 ft apart by his turn number and knew nothing of the others going off. Now he claims the nearest free place as he leaves (`offX`, `PASS_FT` apart, no further than `BENCH_HALF_FT` from the door) and keeps it; two who come the other way round swap; if somebody is coming over just there he waits a stride back; men coming on keep clear of the claims.
Seeds 64, 42, 23 and 5, one change each: two men climbing off closer than 2.2 ft 5 times before, none after; any pair at the boards under 1 ft 4 times before, once after; a trip off takes about as long. Left: seed 64, 2222.3 s (p34 passes p36 landing, 0.6 ft); three pairs still in the air over the rail coming on (seed 42, 447.9 s, 1.3 ft); the play itself has several men on one spot at the rail before they leave (seed 64, 2220 s).

### Over the boards, his arms and stick stay out of his own body (2026-12-25)
The climb's keys had been tuned against the boards only, so the free arm and the stick went through his legs, trunk and head. All four sets of keys (`climb.ts` OFF/ON, step/both) were searched again with the clip-through meter's own body in the way, the boards and palm limits of `climb.test.ts` unchanged. Stepping over coming on, the rail hand was left behind and whipped past him as he landed; its last three keys bring it round evenly.
Seed 58 (60, 404, 1386, 2036, 15 s each): 74 of 869 pictures of climbing men, mostly single ones of a forearm grazing a thigh or shin; the stick through him in 4 of all 1,234 pictures counted. Before, on job 2's count: 329 of 1,598, the stick 33 to 60 for each part of him.
Left: seed 58, 62.3 s p41 (off, both legs), the rail arm's elbow jerks (205 m/s2).

### The hands' jump as the climb lets go (2026-12-25)
Seed 64, p6 and p18: both hands jumped 0.4 ft (592 m/s2) about 1.18 s after they started over. While the skating core comes back his arms go through `LiveBlend`, which lags; at a core share of 1 the blend was deleted with that lag. On a man still in his climb it is now let go over `blendOutS` (0.15 s). Everybody else drops it as before: done for all skaters it was not clearly better.
Measuring arm jerks: the first pass after the page loads differs from all later ones. Run one pass for nothing first; after that the same setting repeats to the digit.

### Where the officials stand and skate (2026-12-25, `officials.ts`, `crewWay.ts`)
- A bench that is changing: nobody off the puck within 10 ft of its boards (`offBench`), until 1 s after the last man. A player coming at him still goes first: he may be driven there.
- Side by side: no official's spot within 9 ft of another's (`apart`: the nearest free place along the rink). Their ways may still cross. `crewSpot` weighs a changing bench, a man on his way to the box and the colleagues at once.
- The referees go past the benches in a lane of their own, 24 ft from the middle, between the blue lines only (`refWay`), 16 ft past a bench that is changing: up the boards the trailing one skated through the change, shoulder to shoulder with the linesman. In the end zones the lane would run through the circles.
- A linesman lets the carrier by: running ahead of him the length of the boards, faster than he, had been a clear way to `crewWay`. Still being in front of a man at the last moment now costs.
- After a goal (14 s, `afterGoal`) the two on the benches' side cross to the far boards, and the dropper does not wait at the centre dot: they stood in the lens of the scorer coming home. Nobody fetches the puck from the net yet.
- Measure: seconds near a changing bench, seconds two officials are within 6 ft, seconds within 1.5 ft of the line from the lens to the carrier (seen from above: from the high camera most of those hide nothing).

### The opening draw (2026-12-26)
The linesman who drops the puck stands at centre ice from the start of the ceremony. He used to set off 9 s before the draw, as both teams broke from their lines: he gave way to all of them, circled outside and raced in with both centres already bent (job 12, seed 311). Before a drop nobody keeps off the puck. He still steps up to 5 ft aside as the teams come in, and is back 2 s before the clock starts (seeds 311, 207).

### Left on the list (stopped here to save usage; seed, game second)
1. Linesman hides the dot: 42, 43.3 (also 132.1). At the near dots he stands on the boards side, his back to the camera. Tell job 5 (`pastLinesman` counts on that side).
2. Linesman hides p42 at a fight, Director's picture: 140, 191.2-197.2 (`linesmenSpots`, `updateFight`). 66, 684-694 is the same kind of place beside the fight and does no harm.
3. A stick blade through the seat of the linesman's trousers before a draw: 104, 1560.9-1562.0.
4. p26 starts to climb off with his back to the boards: 42, 567.0, x 12 (178 degrees off; again at 568.2).
5. Film the landing on both legs alone: 58, p1, 65.2 (or p4, p6 on 64). Measured, not yet seen.
6. Wrists at the opening draw, up to 153 degrees (job 12): 207, 60.9-61.5, p10 seen on film, p11 the next to look at. Owner of the wrists is job 6.
7. Two shows have the same part times and nearly the same shots at the same seconds (207, 311).
8. Smaller: officials pass within 5 to 6 ft for a moment about once in 20 s; nobody fetches the puck from the net after a goal; p41's rail arm, 58, 62.3 (205 m/s2); men coming on together 1.3 ft apart, 42, 447.9.

### Banner night, and the same stage after the game (2026-12-27)
`runningOrder` has a part `banner` after the lights when the home club won last spring (`pregame/bannerNight.ts`; 15, 9 and 8 s). A `Show` with
`after` runs when the game is over (`src/render3d/cup/`, docs/PLAYOFFS.md, section 6); its parts carry an `act` that poses the men.
