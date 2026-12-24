# Arms and hands (job 6): where it stands

Limits, as in people: the elbow bends one way, 0 to about 145 degrees; the wrist about 60 forward and back, 25 to the sides, less in a
glove; the forearm turns about 80. A clamp is the last safety net: a pose which needs it is rebuilt.

## Files
- `src/render3d/armTruth.ts`: measures the DRAWN arm against those limits. `scripts/dev/render3d-harness/arm-truth.mjs` prints the table.
- `src/render3d/benchArms.ts`: arms of the men on the bench and the coaches. Men at the boards lay their gloves on the ledge.
- `src/render3d/follow.ts`: the bought model's arms follow ours. `loneArm.ts` `swingFree`: a free arm after a goal swings.
- `src/render3d/athlete.ts` `CARRY`: the skating core's carry (see below). `src/render3d/motion/lastWord.ts`: the last pass over every arm.
- `scripts/dev/render3d-harness/arm-guard.mjs`: what a change to the hold may not break, two builds side by side.
- `scripts/dev/render3d-harness/arm-shots.mjs`: close pictures of named men at a goal or in calm play.

## The top wrist folded over 80 degrees (men without the puck)
Two causes, both proved by switching them off (seed 3, clocks 404 and 2036: 27% of samples with both, 13% without the first).
1. The core moved the whole hold across to the low arm to keep a bend in that elbow. The top glove ended up in the middle of his chest,
   where no elbow outside his body can stand behind it. Now the stick TURNS about the top glove (`CARRY.turn`), then slides a little along
   itself (`CARRY.back`).
2. `elbowOut` swung the elbow clear of the sweater with the glove fixed, so the wrist paid. For a hand that holds the stick it now goes where
   forearm, wrist, twist and chest together cost least (`armWants`).

And one the first fix brought out: when an arm falls short, the stick comes to it, and the other glove was left beside the shaft. It now
comes with the stick (each glove is eased once, toward its last place: two easers on one glove took its jerks from 30 to 48 on seed 3), but never so near its own shoulder that the elbow folds shut (`FOLD`).

What is left over 80 degrees is short: a good place for the elbow exists in each case looked at (wrist 11 to 51 degrees there), and the
elbow is still on its way, because its swing is capped (`LAST_WORD.elbow`) against jerks.

## Numbers (base a488aed4 against 028a2b26, fixed clock, four stretches of 8 s a seed; % of samples)
| men without the puck | base, seeds 3 / 5 / 7 | now |
|---|---|---|
| top wrist over 80 degrees | 40.3 / 41.1 / 34.2 | 3.0 / 2.8 / 3.7 |
| top wrist over 60 | 73.4 / 73.5 / 70.2 | 13.9 / 11.5 / 12.9 |
| top elbow over the shoulder | 10.9 / 2.6 / 6.4 | 0.4 / 0.6 / 1.4 |
| top glove .15 ft or more off the shaft | 3.8 / 3.1 / 3.3 | 0.9 / 1.2 / 1.7 |
| low glove .15 ft or more off the shaft | 6.9 / 4.5 / 6.9 | 7.6 / 4.5 / 6.3 |
| blade on the backhand side | 14.3 / 16.0 / 12.8 | 6.4 / 6.4 / 6.4 |
| blade over half a foot up | 11.6 / 10.3 / 9.7 | 14.2 / 10.1 / 10.1 |

`clip-through.mjs --at=...` runs on a fixed clock; without it two runs on a busy PC do not compare.
