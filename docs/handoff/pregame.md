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

**Running order** (`src/render2d/broadcast/pregameScript.ts`, seconds): full 57.5 = warm-up 24, light show 10, ceremony 23.5
(introductions 12, anthem line-up 5.5, to the dot 6). With a debut 60.5 = rookie lap 11, warm-up 16, the rest the same.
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

**Still to do:** passing pairs, the scoreboard's own show, banner raising and jersey retirement as real scenes (now only a
card), a tighter wide shot in the warm-up (too much empty ice), the rookie's plate when his draft facts are not known.
