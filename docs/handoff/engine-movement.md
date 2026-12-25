# How skaters move in the watched match: handoff

Job 10, started 2026-12-25. Task 1: the puck carrier rocks when a man is near. Task 2: breakouts (not started).

## Task 1: the carrier's rocking

Max: "undulate like they're trying to avoid the other player ... rocking back and forth in a pattern", then "its not the defenders that sway its the puck ccarrier".

**Cause (measured).** Not where he skates: the sim's own path and facing hardly rock. It was the drawing on top of it.
1. The body went with the stickhandling: every side-to-side of the puck turned the chest 24 deg each way and pushed the hips 0.36 ft, about every 0.8 s (`HANDLE_BODY`). Without it chest rocks fell from 9.6 to 1.6 a minute with a man near.
2. That went on when the puck was held still beside a man. `puckSway` was then cancelling the sim's own hand wobble, and the renderer read the cancelling as a swing.
3. The puck's swing and side followed the distance to the man every frame (6 to 8 ft), and so did how far he stands off the puck (6 to 9 ft): each small change in the gap moved both.

**What changed.**
- `src/engine/agent/puckSway.ts`: with a man inside 11 ft he picks one side, away from where that man is over the next 1.2 s, and holds the puck there with no swing until the man is past 14 ft (1 s at the least). He changes sides only if the man has stood on the puck's side for half a second. The hold lasts through a lean, a tie-up, a missed poke and a line. The frame says so in `puckHeld` (new, optional, 0..1).
- `src/render3d/puckPath.ts`, `stickhandle.ts`: held means no swing, no taps, nothing into the body. The tap no longer moves the body at all. In open ice the body goes 0.6 as far as it did (0.26 rad, 0.22 ft).
- `src/render3d/carryAside.ts` (taken out of `rink3dRenderer.ts`): he gives the wide stand up once as a man comes and takes it again only after 0.8 s with nobody inside 13 ft.

**Before and after**, rocks per minute of carrying (three or more turns back, a second apart at most), 12 games, seeds 5140-5151, not tuned on (tuning: 5000-5003). Near = opponent within 12 ft. In brackets: share of the carry spent rocking.

| | near, before | near, after | open, before | open, after |
|---|---|---|---|---|
| path | 1.3 (3%) | 0.8 (1%) | 2.7 (5%) | 2.3 (4%) |
| chest | 9.6 (29%) | 1.2 (3%) | 14.7 (54%) | 8.9 (26%) |
| hips | 7.8 (21%) | 0.0 (0%) | 11.7 (36%) | 4.3 (11%) |
| puck | 9.6 (28%) | 6.0 (15%) | 16.0 (56%) | 15.2 (46%) |

Outcomes are untouched: 12 games (seeds 7300-7311) before and after have the same results, events and skater positions, leaving out the carried puck's spot and where a shot is drawn from. So goals, shots and speeds cannot have moved, and the realism ledger was not run.

**On film** (seed 3, the same seconds before and after, close, broadcast and Director, 60 a second; near a man p15 2656.1, p2 3090.3, p42 2540.9; open p24 660.6, p31 3483.0). Near a man the puck no longer sweeps across him and his chest no longer goes with it: he takes one side and holds it. In p2's turn his chest went 3.2 ft from one side of his spot to the other before, 1.4 ft after. In the open the change is small, and p31 looks the same. Times are the browser's: the same seed is another game in Node (`carries.mjs` finds long carries in the page itself).

**Still weak.**
- The table above is a 60-a-second copy of the renderer's sums. The drawn bones were counted after the fix only (`carrier-rock.mjs`, seed 5, 97 s of carrying: chest turns 3.9 rocks a minute near, 18.6 open; this counts smaller turns and the stride too, so it does not compare with the table). The same count before the fix ran out of time, and the choppy pace was not measured.
- In the open he still moves with the puck: less than before, not gone.
- The hips can drop and spring back in a turn (seed 3, 3091.2 s, p2: 0.75 ft down and up in half a second, with the turn's pull already small, no stand-off under way). In that turn it is there after the fix and not before it. The hunter counts the same kind of dip on the base without this fix, 5.9 a minute (seed 12), so the fix does not invent it, but whether it makes it more frequent is not measured. Cause not known.
- The puck still goes to and fro 6 times a minute near a man: mostly the moments where it must be on the sim's spot (just caught, about to pass or shoot, a deke), where the sim's own wobble (`bladePoint`, +-0.7 ft) shows.
- His decisions are as they were. He still thinks again every 0.25 s, and his speed goes up and down (14.8 speed rocks a game near a man, 9.6 open, seeds 5000-5019). Making him commit to one move there changes results, so it needs the realism ledger.

**Measure it again.**
- `CR=1 CR_GAMES=12 CR_FROM=140 [CR_SPLIT=1] npx vitest run src/render3d/carrierRock.measure.test.ts` (what is drawn; CR_SPLIT leaves each part out in turn)
- `CS=1 CS_GAMES=20 npx vitest run src/engine/agent/carrierSway.measure.test.ts` (the engine's path, speed and facing)
- `R3D_PORT=5210 node scripts/dev/render3d-harness/carrier-rock.mjs --seed=5 [--chop=1]` (the drawn bones)
- Guards: `src/render3d/carryAside.test.ts`, `src/engine/agent/puckSway.test.ts`

## The lurch (Max, 25 December: "the lurching forward movement")

**Cause.** The renderer, not the engine. `carryStand` stands the carrier back from his puck by what his blade overshoots. The blade goes out
and in with every stride, so he was slid to and fro at up to 3 ft/s; with a man coming up behind, up to 2 ft was given back in 0.2 s. Seed 3,
2541.4 to 2541.7, p42: the engine held 10 to 11 ft/s, the drawn man went 10 to 20 and back to 14. With `?stand=0` most of it was gone.

**Fix.** `backStep` (carryAside.ts): he follows what the blade needs averaged over 1 s, at 0.5 ft/s at most, and starts and stops gently. For a
man or the boards behind him he looks 1.2 s ahead and gives way at up to 1.5 ft/s. The step back before a catch is as it was.

**Measured** with `surge.mjs`, 3 x 45 s of each seed. A surge is a gain of 3 ft/s or more, faster than skates push; a lurch is 2 ft/s up and
down again within 1.25 s. Tuned on seed 3 and, for the giving way, on seed 5.

| With the puck, a minute | seed 3 | seed 5 | seed 12 |
|---|---|---|---|
| seconds counted | 55 | 62 | 41 |
| surges, drawn: before, after (the engine's own line) | 61, 39 (24) | 60, 36 (22) | 77, 38 (23) |
| lurches, drawn: before, after (the engine's own line) | 31, 7 (12) | 39, 7 (4) | 47, 3 (3) |
| blade over 0.6 ft off the puck: before, after | 6%, 7% | 8%, 7% | 7%, 6% |
| another man within 2.5 ft: before, after (engine) | 3.4%, 2.8% (1.9%) | 1.1%, 1.3% (1.1%) | 1.3%, 1.4% (1.0%) |

Men without the puck are unchanged.

**Still weak.** Surges with the puck are still above the engine's own. Those listed on seed 5 are the way out of a tie-up (0 to 11 ft/s in one
step, the engine's) and the moment he gets the puck. How far off the engine's path he is after he lets the puck go was not measured.

**Measure it again.** `R3D_PORT=5210 node scripts/dev/render3d-harness/surge.mjs --seed=3 --men=p42:2539.4:2543.9 --spots=300,900,1500 --secs=45 --list=1`

## Every man slowed and rushed at the engine's extra frames (25 December)

**Cause.** `splineXY` (src/render2d/timeline.ts), which draws every skater and goalie between the engine's frames, took the frames as evenly spaced.
The watched engine adds one at a catch, a contact and a release, as little as 0.05 s from the next (about 3,000 a game), so all men on the ice
were drawn slow on one side of it and fast on the other: a man at a steady 20 ft/s went 10 to 21 in 0.13 s.

**Fix.** The same curve on the frames' real times (`Gaps`). With even spacing it is the old curve. The puck, its height and the facings were
already straight lines in real time, and are untouched.

**Checked** over whole games (Node, seeds 3 and 5), old curve, then new. His speed's jump at a frame: 95% under 13 ft/s, then 0.3; 99% under 26,
then 2. Past the ends of a step: the same (99.9% under 0.04 ft; the two steps over 0.5 ft in each game are there in both). Never further outside the
boards than the engine's own frames. His distance to his puck in a catch strays 0.10 ft at the median, then 0.03. The fast full engine's
stream (even frames): identical; the quick sim has no frames. `sampleAt` keeps no state, so seeking and slow replays read the same
curve; a saved replay holds its frames with their times and gets the new one. Cost: 1 microsecond more a picture.

**Drawn, a minute** (`surge.mjs`, 3 x 45 s, browser), 16a247fd, then this:

| | seed 5 | seed 12 |
|---|---|---|
| surges, men without the puck (engine's line now) | 13.4, 6.1 (2.5) | 14.8, 8.4 (3.3) |
| lurches, men without the puck | 6.1, 3.0 (1.8) | 5.1, 2.4 (2.3) |
| surges, the carrier | 22, 18 (4) | 28, 27 (0) |
| lurches, the carrier | 6.8, 5.8 (1.0) | 3.0, 1.5 (0) |

**Still weak.** The carrier's surges hardly move: what is left there is mostly the drawing (his offset from the puck swings with the way he faces).

**The measure was wrong until now.** `surge.mjs` cut a man's track where he got the puck and counted a false surge there. The surges in the table
under "The lurch" are too high in every column, the engine's own too; its "engine's own line" is also the old curve. Seed 5 recounted, with
the puck: before `backStep` 54 surges and 41 lurches a minute, with it 22 and 7.

## The carrier swung round his puck in a turn (25 December)

**Cause.** The renderer. How far he is drawn off the engine's spot (back from the puck, `carryStand`, and to its side, `carryAside`) is measured
from the way he faces. In a turn those two feet were swung round with him, on top of his own speed. Seed 12, 934.6, p0: engine 7 to 15 ft/s, drawn 1 to 15.

**Fix.** `carryOff` (rink3dRenderer.ts) keeps the offset on the ice, not in his frame; `offStep` (carryAside.ts, `CARRY_OFF`) lets it move at 2 ft/s at
most, speeding up at 8 ft/s2. `offRoom` cuts it at up to 4 ft/s where it would stand him in another man or the boards, looking along the offset
itself. Without that another man was within 2.5 ft for 2.1 to 3.0% of the time.

**Measured** with `surge.mjs`, 3 x 45 s of each seed, 1b5bd75c, then this (the engine's own line). Tuned on seed 12; `offRoom` came from seed 5 and 12.

| With the puck | seed 3 | seed 5 | seed 12 |
|---|---|---|---|
| surges a minute | 17.7, 12.2 (7.8) | 18.5, 6.8 (3.9) | 26.7, 10.4 (0) |
| lurches a minute | 4.4, 2.2 (1.1) | 5.8, 1.9 (1.0) | 1.5, 0 (0) |
| blade over 0.6 ft off the puck | 6%, 6% | 7%, 7% | 6%, 7% |
| another man within 2.5 ft | 2.8%, 2.8% (1.9%) | 1.3%, 1.4% (1.1%) | 1.5%, 1.8% (1.0%) |

**Still weak.** With a man closing from behind he is still pushed forward (seed 5, p12, 924.4 and 928.1). The rest are mostly the engine's own
gains in speed, out of a tie-up or from a stand. A puck taken close to the feet reaches the blade about 0.1 s later
than before (seed 12, 938, p38).

## Task 2: breakouts

Not started. Read `docs/NHL-PLAY-STUDY.md` first (job 11, commit b8362f69, branch worktree-agent-a1cbb7f3f5a9397be). Its findings, not checked here: 9-10% of our passes start in the passer's own end (NHL 49%), over half our exits are cleared, and raising `DANGER_PLAY.clearPressure` alone makes him hold it and get hit rather than pass. It suggests pricing the clear as kept 25-30% (now 40%), then making the partner, wall winger and low centre passes worth it, and only then raising clearPressure.
