# Legs and stride (job 11): NHL film beside our game, for the fuller stride

25 December 2026. Study only, no code changed. Our side is `dc14e5ac` (job 2's leg work, job 10's even speed, the leg-throw fix).

## The three differences a viewer would see first, in order

The gaps are measured; the order is my judgement of what shows at the broadcast camera.

1. **Our arms are still.** While he skates, a well-seen NHL hand travels 1.0 to 1.3 ft forward and back against the neck within 0.6 s. Ours travels about 0.4 ft, at every speed. Sure of the direction and that it is large (about three times); not of the exact figure.
2. **Our legs rest too often, and he rests sitting down.** NHL men are in a push 38% of the time at 8-20 ft/s and 55% above 20; ours 25% and 37-38%. Between pushes an NHL man stands up (more bent knee 60 degrees of bend); ours stays down (78). Fairly sure of both.
3. **At top speed we are too upright and the trunk is too quiet.** Lean 47 degrees in the NHL, 38 in ours. When speeding up the lean is about equal (39 and 38). Sure of the lean. The trunk's nod is less certain, see below.

**What already matches:** how far the skate goes back at the push, how the pushing knee straightens, and the lean when speeding up. Do not make the push longer along the ice to get a "fuller" stride: that is not where the gap is.

## Side by side

Middle value, with the middle half of all values in brackets. NHL and ours went through the same broadcast camera, smoothing and rules (`gait.py`). Coasting = no push within 0.4 s. Cruising = pushing, speed steady within 4 ft/s². Speeding up = pushing, gaining 4 ft/s² or more. Top speed = pushing at 25 ft/s or more. Men without the puck. NHL: 44 stretches; ours: seeds 58, 113, 137, 120 s each from 900 s.

| | Coasting NHL / ours | Cruising NHL / ours | Speeding up NHL / ours | Top speed NHL / ours | How sure |
|---|---|---|---|---|---|
| Film used, s | 62 / 445 | 23 / 78 | 14 / 67 | 12 / 41 | |
| Speed, ft/s | 19.5 / 19.9 | 21.2 / 21.8 | 18.8 / 18.8 | 26.8 / 26.3 | good |
| Lean, degrees | 31 (18-41) / 26 (14-35) | 42 (31-51) / 39 (32-45) | 39 (32-51) / 38 (33-44) | 47 (38-55) / 38 (32-47) | good: typical miss 4 degrees, checked blind |
| Trunk nod in 0.6 s, degrees | 12 / 6 | 17 / 6 | 18 / 7 | 18 / 4 | low: error adds to the NHL figure |
| Hips up and down in 0.6 s, in | 4 / 2 | 9 / 5 | 10 / 5 | 11 / 5 | low: measured from the lower skate, so a lifted skate counts too |
| More bent knee, degrees of bend | 60 (43-78) / 78 (60-91) | 84 / 96 | 92 / 99 | 93 / 97 | fair: knees not checked blind |
| Straighter knee at the push | - | 39 / 35 | 34 / 30 | 46 / 34 | fair, 19-37 NHL pushes |
| Feet apart along his path at the push, ft | - | 2.0 / 2.0 | 2.0 / 1.8 | 2.0 / 2.3 | fair |
| Hand forward and back in 0.6 s, ft | 0.7 / 0.3 | 1.0 / 0.4 | 1.3 / 0.4 | 1.3 / 0.4 | direction good, size fair |
| Hand up and down in 0.6 s, ft | 0.3 / 0.1 | 0.7 / 0.2 | 0.7 / 0.2 | 0.6 / 0.2 | direction good, size fair |

Pushes, all side-on time, no puck:

| Speed, ft/s | In a push NHL / ours | Pushes a minute NHL / ours | To the next push, s, NHL / ours |
|---|---|---|---|
| 8-20 | 38% / 25% | 33 / 18 | 0.67 / 0.77 |
| 20-25 | 55% / 38% | 47 / 33 | 0.60 / 0.63 |
| 25+ | 55% / 37% | 52 / 30 | 0.67 / 0.68 |

Fair. Side-on film misses some pushes in both columns, so the comparison is worth more than the counts. **Our lower count is not only the skating's doing:** the engine decides how often a man speeds up. Check what it asks for before adding pushes, or the legs will show effort that is not there.

## The movement that belongs to the push

Everything above mixes real movement with tracking error. Lining every push up on its widest moment and averaging cancels error that is random. "Chance" is the same sum at random moments. Ours here: seeds 113 and 137.

| Swing through the push | NHL (chance) | Ours (chance) |
|---|---|---|
| Lean, 8-20 ft/s, degrees | 7.0 (5.0) | 2.5 (2.0) |
| Lean, 20-25 | 10.3 (4.3) | 1.5 (1.9) |
| Lean, 25+ | 8.6 (6.7) | 2.4 (1.7) |
| Hand on the pushing side, forward and back, 20-25, ft | 1.0 (0.5) | 0.11 (0.08) |
| Pushing skate behind the hips, 20-25, ft | 1.8 (1.0) | 1.7 (0.8) |
| Pushing knee, 20-25, degrees | 57 (25) | 58 (16) |

- **Trunk nod: clear of chance only at 20-25 ft/s.** There, up to about 10 degrees through a push; ours does not nod with the push at all. My earlier "13 against 2 degrees" was too strong: part of the 13 was tracking error.
- **Hands:** beyond chance at 20-25 on the pushing side; at 25+ too few well-seen hands to say.
- 16 to 28 NHL pushes a row.

## How deep he sits (asked by job 2)

Inside angle of the knee he stands on; hips above the low ankle as a share of the leg. NHL from film, ours true 3D, so gaps under about 5 degrees mean nothing.

| | Knee | Under 90 degrees | Hip share | Film |
|---|---|---|---|---|
| NHL with the puck | 92 | 46% | 0.64 | 4 stretches, 7 s: weak |
| NHL striding hard, no puck | 92 | 46% | 0.66 | 27 stretches, 30 s |
| NHL gliding, no puck | 132 | 12% | 0.80 | 42 stretches, 61 s |
| Ours with the puck | 99 | 32% | 0.73 | 115 s |
| Ours pushing hard, no puck | 96 | 42% | 0.73 | 603 s |

A knee under 90 is normal. The deepest tenth of NHL time is about 70 degrees.

## Not measured in the NHL

- **How wide the leg goes, and the trunk's sway from side to side.** Side-on film cannot show them. I found 331 stretches of men skating toward or away from the camera, but the joints are not read: the machine was full and the job was stopped twice. `segs_end.json`, `cut_end.py` and `gpu_end.py` are ready; `gait.py` and `locked.py` then take `end`. `gpu_end.py` has never been run.
- **The stick's swing.** The tracker finds bodies, not sticks. One hand or two on the stick: not counted.
- **Pushes in a row.** Too few NHL runs are seen from start to end.

Ours in true 3D, to set beside them later (middle values, puck carriers and stops left out, turns included):

| | Coasting | Cruising | Speeding up | Top speed |
|---|---|---|---|---|
| Feet apart sideways at the widest, ft | 1.1 | 1.6 | 1.5 | 1.7 |
| Trunk side to side in 0.6 s, degrees | 8 | 14 | 15 | 13 |
| Hands sideways in 0.6 s, ft | 0.24 | 0.36 | 0.41 | 0.34 |
| Blade sideways in 0.6 s, ft | 0.6 | 0.9 | 1.0 | 0.8 |
| Hips up and down in 0.6 s, in | 0.8 | 1.9 | 2.1 | 1.7 |

Our pushes in a row, seeds 113 and 137 (runs of 1 / 2 / 3 / 4 or more): 58/88/60/98 and 44/120/84/101.

## What others have measured or teach

- Greer and Dillman, 80 elite Americans, first 20 ft from a stop: 4.0 to 4.3 strides a second; trunk 53 to 66 degrees above the ice, a lean of 24 to 37; pushing leg 53 to 54 degrees above the ice; skate set down 0.09 to 0.14 m from under the hip. https://ojs.ub.uni-konstanz.de/cpa/article/view/1412/1170
- Marino's review: at full speed one skate is on the ice 75 to 85% of the stride, both 15 to 25%. More speed comes from more strides, not longer ones. https://ojs.ub.uni-konstanz.de/cpa/article/view/2985/2830
- Buckeridge and others, 18 players: starts push more backward, steady skating more sideways. This backs widening the push at speed rather than lengthening it. https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0127324
- Bracko, a skating researcher, in The Hockey News: fast skaters spread their legs several inches wider and lean about 10 degrees more than slow ones; arms should go side to side. No study is named there. https://thehockeynews.com/news/all-access/a-harmony-of-motion-what-sets-the-worlds-best-skaters-apart
- **Arms are disputed:** a USA Hockey coach (read only in a search summary) teaches against side-to-side swing. My film shows forward-and-back travel and cannot see sideways.

No new film was added. One article site asked for a robot check and three pages were behind a paywall; I left them there.

## If it were mine to build, after noon

1. Hands: let them travel with the push, about 1 ft forward and back, both staying on the stick as Max wants. Measure stick-to-hands and clip-through before and after: both can get worse.
2. Stand up in the glide: ease the seat when no push is due.
3. More lean at 25 ft/s and above only, by up to 9 degrees.
4. Read the end-on film before touching width.

## Repeating it

Film tools are in `K:/rink-lab/out/posture/` (`gait.py`, `locked.py`, `shares.py`, `sit.py`), run with `K:/rink-lab/.venv/Scripts/python.exe -I`. The recorder is `.cache/legs/body-rec.mjs` in this worktree (not in git); it draws nothing. No footage or pictures are in the repo.
