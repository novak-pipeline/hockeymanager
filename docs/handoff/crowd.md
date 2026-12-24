# The crowd (job 9)

## What EA and the NHL do, why ours cannot, what I chose (24 December 2026)

**What they do.** In EA's wide picture the stands are not dark and not bright: a dense, mid-dim mass where you pick out faces,
hands and sweaters, seven in ten in the club's colour. A visitors' block is a patch of the other colour. Low cameras show real
modelled people behind the glass, each doing something else: filming, clapping over their heads, leaning on the glass, arms
crossed, talking to the man beside them. On a goal they do not rise together; it goes through the building. On real
television you also see faces turn with the puck, people in the aisles with cups, gaps where somebody went for a beer.

**Why ours cannot.** The figures are good (modelled by us, clothes hung by a real cloth solver) but there are only eight, all
grown-up, in five kinds of top, and only the two rows at the glass are bodies. Everybody else is a card with one straight-ahead face, so
nobody up the bowl ever looks at the puck. Visitors are sprinkled one here, one there. Between goals and big hits nothing
in the building knows what is happening on the ice. And the light leaves a fifth at the lap, on purpose, to hide all that.

**Ways to rebuild it.**
1. *Better cards only.* Cheap, but a low camera ten rows from a card always shows it is flat.
2. *Bodies for everybody.* Ten thousand people of a few hundred triangles: honest, but several milliseconds on a modest card.
3. **Chosen: bodies follow the camera.** One cast (fourteen people, 27 poses, with cups, phones, scarves and signs in their
   hands), drawn three ways from the same tables: full bodies for whoever is close to the lens, light bodies (a third of the
   triangles) out to where a man is about 17 pixels a foot, cards beyond that. Who is a body is picked again as the camera moves, for ANY
   seat, so a replay from the corner or a crowd shot up in row 12 gets real people. The cards carry the same light, and
   faces turned left, ahead and right, so the whole bowl follows the puck.
   What the crowd feels comes from the game's own events (`crowdMood.ts`), worked out from the clock alone, so a jump or a replay
   always finds it in the right mood.

**The riskiest part:** that a body and its card look the same when they swap.

## What is built (round 1)

| File | What it does |
|---|---|
| `scripts/blender/arena/people.py`, `people.sh`, `people_pack.py` | The cast: 14 people, 27 poses, cups, phones, signs, scarves. `POSES=cross,xstand people.sh <out> <parts>` remakes a few poses in minutes; the whole cast takes about 25. Keep the parts directory. |
| `src/render3d/people.ts` | Reads the file (PPL2), paint, light (`FAN_LIGHT`), the card sheet, the light bodies' triangle lists. |
| `src/render3d/crowdImpostor.ts` | Who sits where (`castCrowd`, `visitorsAt`, `emptySeats`), what each does (`FAN_GLSL`), the cards, `setPregame`. |
| `src/render3d/crowdBodies.ts` | Whoever is near the lens as a body, for any camera; crests, sign lettering, mouths. |
| `src/render3d/crowdMood.ts` | What the building feels, from the event stream and the clock. |
| `scripts/dev/render3d-harness/crowd-film.mjs` | The crowd through a goal, the visitors' goal, a hit, the dark house, as a silent film. |

**For the pregame show (job 8):** `arena.setCrowdPregame({ dim, phones, rim, rimLevel })`, every frame while it runs, `null` to give the
house back. `dim` 1 = the stands' own light is gone; `phones` = the share of people holding a phone up with its light on;
`rim` = a colour along heads and shoulders. It touches the people only: seats, stairs and ribbons are the house's.

**For the light (job 4):** the values stay in `artStyle.ts` `crowd`. With the people as they are now, the picture I judged by is
`dimCrowd(0.55, 0xffffff, 0.5, 0.35)`: brighter, white, far less light from the ice alone, laps open.

**Rules worth keeping.** A pose returned by `fanGoal` must stay in step with `fanAfterGoal` (tested). A body and a card share
`FAN_GLSL`, `PAINT` and `FAN_LIGHT`: change what a fan does there, never in one of the two. Between the wide camera and the
ice nobody stands (`sits`).

**Cost of the whole crowd on the graphics card** (switched on and off every 12 frames, median, both render slots, 1920 wide):

| ms | wide | net | closeglass | crowd (long lens) |
|---|---|---|---|---|
| high, before | 0.17 | 0.74 | 0.21 | 0.29 |
| high, now | 0.06 | 0.25 | 0.33 | 0.42 |
| low, before | 0.20 | 0.65 | 0.20 | 0.29 |
| low, now | 0.10 | 0.06 | 0.03 | 0.06 |

(The wide numbers are within the noise. Low was timed before the reach of the bodies was trimmed; it draws no bodies.) Processor: 0.04 ms a frame.

**Next:** faces (more than one mould, hair that goes with the skin), a second set of clapping and talking hands, steps on the
stairs that meet the treads, mouths and phones on the cards, the hit at the glass seen in a real replay.

**From job 4 (24 December 2026):** the violet in dark clothes was a blue rim light that never went out: `uPre` started as `new THREE.Vector4()`,
which ends in 1. It starts at 0 now (tested). The light is `crowd` 0.85, white, 0.5, 0.25, and cards and bodies no longer take the scene's haze (`arena.ts`).
