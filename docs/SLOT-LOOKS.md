# Good looks in the slot (2026-12-23)

Max, 14 and 22 December: "there's still so many times a player will get a great position in the slot and pass it backwards instead of
just shooting."

**A good look**, drawn from the picture and not from the engine's rules (`src/engine/analysis/slotLook.ts`): the man with the puck is
within 35 ft, between the dots, no sharper than 58 degrees, facing the net or side-on, nobody within 2.5 ft of the line to the net,
nobody within 5 ft of him. **Wasted**: the look was still on, no mate had a better one, and he passed back or carried it out.

## Before and after (agent engine, league 99, seeds 5000-5047, 48 games)

| | Before | After |
|---|---|---|
| Good looks a game (both teams) | 101.2 | 103.3 |
| Shot | 46.6% | 73.1% |
| Passed forward / across | 7.6 / 12.1% | 6.2 / 7.0% |
| **Passed back** | **15.0%** (15.2 a game) | **5.0%** (5.2 a game) |
| Carried out / behind the net | 11.6 / 1.9% | 1.9 / 0.5% |
| Lost (checked, bobbled, whistle) | 5.2% | 6.3% |
| **Wasted** | **10.0%** | **2.2%** |
| Held it for | 0.61 s | 0.50 s |
| Power play: shot / passed back | 37.2 / 38.7% | 64.1 / 6.8% |
| 28-35 ft: shot / back / carried out | 24.6 / 21.3 / 16.2% | 56.6 / 8.3 / 3.4% |
| Off a loose puck: shot / back | 21.4 / 32.0% | 58.4 / 12.4% |
| Passes back a viewer would disagree with | 56% of 15.2 | 41% of 5.2 |

Just outside the definition (after, before in brackets): 35-42 ft, passed back 15.7% (20.4%); a body in the lane, 16.7% (19.0%); a man
3-5 ft off him, 8.8% (15.6%). The first two are mostly left to the old rules on purpose.

## The cause

The two rules meant to make him shoot asked for a chance the slot does not have. `SLOT_SHOOT` needed an xG of 0.2, which the xG map
gives only inside about 8 ft: it was off for 99.9% of the passes back. `DANGER` needed 0.09; 78% of the passes back came from spots
below it (30-35 ft reads 0.04-0.06), 15% had a lane it called shut, 6% it saw something better ahead. The power play was exempt from
`SLOT_SHOOT`, and 27% of the passes back had no shot on offer at all (`PP_LANE`). With no rule on, a shot scored about 0.03 and keeping
the puck in the zone about 0.44 (`VAL.oz`), so he moved it.

## The fix (`SLOT_LOOK`, `src/engine/agent/brain.ts`)

It asks what a viewer sees, at every strength except breakaways and empty nets. He shoots unless something better is really there: a mate
as near the net, open, with a lane and a better chance after the pass; open ice to a better spot, for 1.5 s at most; or a playmaker's
odd extra pass, never back. Beyond 28 ft he may improve it first (a step closer, a mate across). A pass back is left for when his look has gone.

More good looks shot meant 8 more shots on goal a team-game, so the poor ones went:

| Constant | Was | Now | Why |
|---|---|---|---|
| `DANGER.lane` | 0.36 | 0.55 | A shot into two bodies is not the moment |
| `DANGER.roomFt` | 18 | 24 | Fewer pucks forced to a man about to be covered |
| `ZONE_PLAY.otDeg` | none | 50 | No even-strength one-timer from a sharp angle |
| `AGENT_TUNING.missPress` | 0.8 | 1.1 | He lets it go as the checker arrives, and misses more |
| `AGENT_TUNING.finishK` | 0.78 | 0.72 | The mix of chances is better |

## The real numbers

| Per team-game | Before | After | Band |
|---|---|---|---|
| Shots on goal, league 99 / import | 30.4 / 32.0 | 31.9 / 32.4 | 26.4-33.6 |
| Goals | 2.94 / 2.67 | 2.98 / 3.25 | 2.70-3.43 |
| Shooting %, import | 8.3% | 10.0% | 9.0-11.4% |
| Save %, league 99 | .906 | .910 | |
| Power play %, import | 13.5% | 16.7% | 17-24%, under in both |
| Passes, import | 404 | 379 | 150-400 |
| Blocked share of attempts, import (misses left out by mistake) | 39.5% | 45.4% | 23.4-33.4% |
| Missed the net, league 99 | 25.5 | 31.3 | NHL about 13 |
| Defencemen's share of shots, league 99 | 22.4% | 21.4% | |
| Shots on goal 0-15 / 15-25 / 25-35 / 35-45 / 45+ ft | 25 / 23 / 17 / 15 / 20% | 27 / 26 / 17 / 13 / 18% | |

Import: `SCORECARD_ENGINE=agent SCORECARD_GAMES=48`. No band was moved.

**Still open then**: about 90 attempts a team-game where the NHL makes about 60. Taken up below (4c2). The blocked share in this table is
wrong: see "The 45% was a counting mistake".

## Too many attempts (4c2, 2026-12-23)

**The 45% was a counting mistake.** The scorecard never counted missed shots, so it divided blocks by blocks plus shots on goal and held
that against an NHL figure that has the misses in it. Counted the NHL's way the old share is about 30%, in the band all along. The misses
and the number of attempts were real.

NHL column: 64 games of 2023-24 play-by-play, shootouts out. Before and after on seeds not used to choose any setting, +/- 95%:

| Per team-game | NHL | Before, league 7 | **After** | Before, import | **After** |
|---|---|---|---|---|---|
| Attempts | 61 | 86.6 +/-2.0 | **74.2 +/-1.6** | 87.3 +/-1.8 | **72.8 +/-1.6** |
| Shots on goal (goals in) | 29.6 | 31.9 +/-1.0 | **33.3 +/-1.2** | 32.1 +/-1.0 | **32.5 +/-1.2** |
| Missed | 13.8 | 29.8 +/-1.0 | **19.9 +/-0.8** | 29.2 +/-1.1 | **20.1 +/-0.7** |
| Blocked | 17.4 | 24.8 +/-1.0 | **21.0 +/-1.0** | 26.0 +/-1.0 | **20.2 +/-0.9** |
| Blocked share of attempts | 28.6% | 28.7% | **28.3%** | 29.8% | **27.8%** |
| Unblocked that miss | 32% | 48.3% | **37.4%** | 47.6% | **38.2%** |
| Goals | 2.9 | 2.80 +/-0.31 | **3.23 +/-0.35** | 2.87 +/-0.27 | **3.10 +/-0.26** |
| Save % | | .916 | **.909** | .915 | **.908** |
| Icings a game | 7.8 | 2.1 +/-0.4 | **8.5 +/-0.9** | 1.8 +/-0.3 | **7.7 +/-0.6** |
| Faceoffs a game | 54.9 | 54.3 +/-1.9 | **59.5 +/-1.9** | 52.6 +/-1.5 | **58.0 +/-1.7** |
| Good looks a game | | 99.0 | **83.6** | 104.3 | **85.2** |
| Shot / passed back | | 73.1 / 4.9% | **73.5 / 4.8%** | 71.4 / 4.7% | **71.1 / 4.3%** |
| Wasted / lost | | 2.1 / 6.4% | **2.1 / 6.8%** | 1.8 / 7.0% | **2.0 / 8.1%** |

League 7: seeds 60000+, 48 games. Import: seeds 70000+, 64 games.

**The cause.** 22 attempts a team-game came within 4 s of the one before (NHL 5.9). The defence won 85% of the pucks it blocked, then the
man under pressure chipped it out at 30 ft/s and it dropped on their sticks 15-25 ft away.

**The fix** (`HOUSE_CLEAR`, `src/engine/agent/brain.ts`): that man now clears it hard and high off the glass, on the side with fewer of them
in the way. With fewer attempts the shooters no longer have to miss so many to keep shots on goal in the band, so they got aim back:
`AGENT_TUNING.missPress` 1.1 -> 0.5, `missBase` 0.36 -> 0.34. Shots after a block fell from about 9 a team-game to 3 (NHL 1.9).

**The speed matters.** At 70 ft/s it iced the puck 12 times a game and put faceoffs (65) and shots on goal (34.5) over their bands on the
import scorecard; at 50 it iced it 4 times and more came back. 58 gives the NHL's icings.

Import scorecard (48 games, before -> after; its seeds helped choose the speed): shots on goal 32.4 -> 32.2, goals 3.25 -> 3.16, shooting 10.0 ->
9.8%, power play 16.7 -> 22.4%, blocked share 30.7 -> 29.2%, faceoffs 53 -> 58, all in band now. **Out of band now: zone entries 78 -> 91 a
team-60 (35-80, an estimated band)**, because a puck cleared out has to be brought back in, and **hits 26.1 -> 27.8 (19.4-26.2)**.

**The coach systems** against the equal two-way club, points per 82 (league 77, rosters 2, 7, 11, the held-out seeds of docs/COUNTERS.md; 180 games,
60 for Speed and Cycle):

| | Before | After | Shots for-against, after |
|---|---|---|---|
| Trap | -13.1 +/-9.4 | **-12.8 +/-9.5** | 30.2-34.8 |
| Shell | -7.7 +/-9.8 | **-7.3 +/-10.2** | 25.9-32.4 |
| Forecheck | -1.1 +/-10.2 | **-9.7 +/-10.9** | 33.0-33.9 |
| Run-and-Gun | +12.3 +/-9.2 | **+10.9 +/-11.0** | 37.0-29.8 |
| Speed / Cycle (60 games) | not re-run | +8.2 +/-19 / +9.1 +/-19 | 35.1-35.0 / 34.3-33.8 |

The trap and the shell hold and still take the fewest shots. The Forecheck's drop is inside the noise (its chances are still level, +0.13 xG a game),
but a clear off the glass is what beats a forecheck, so watch it.

**Tried and left out:** refusing shots into a shut lane (attempts 66, but only 55% of looks shot and 12% passed back); tighter marking and
quicker coverage (looks unchanged); more room before a look counts (back 8.6%); a second man on the loose puck in front (one attempt fewer,
and it moved a coverage test).

**Still open.** Misses are 20, not 14: more aim would put shots on goal over 33.6. What is left over is second shots after a save (about 8 a team-game
against 3.5) and shots straight off an end-zone draw (about 5 within 4 s against 2.7).

## Re-run

`SLOT_MEASURE=1 SLOT_GAMES=48 SLOT_TAG=x npx vitest run src/engine/agent/slotLook.measure.test.ts` (add `SLOT_SET=SLOT_LOOK.on=0` for the
rule off) writes `.cache/slot-x.txt` with the split, the reasons and the moments. The gate is `src/engine/agent/slotLook.test.ts`.

`ATTEMPTS=1 ATT_GAMES=48 ATT_SEED=60000 ATT_LEAGUE=7 ATT_TAG=x npx vitest run src/engine/agent/attempts.measure.test.ts` writes
`.cache/attempts-x.txt` (`ATT_DB=<database.json>` for the import; `ATT_SET=HOUSE_CLEAR.on=0,AGENT_TUNING.missPress=1.1,AGENT_TUNING.missBase=0.36` for before).

## Moments to film (agent engine, `generateLeague({ seed: 99 })`, home = team `seed - 5000`, away = the next one)

Shot now: 5000 P1 498.8 s (25 ft), 5001 P2 636.1 (15 ft), 5002 P1 329.1 (31 ft), 5003 P2 1085.3 (15 ft), 5004 P2 690.6 (27 ft),
5005 P3 576.1 (27 ft), 5007 P3 324.6 (33 ft), 5009 P1 869.2 (25 ft). Still passed back: 5016 P1 1020.2 (32 ft, off a loose puck),
5047 P3 766.3 (34 ft). The same seeds with `SLOT_LOOK.on = false` and the old constants: 5016 P2 1020.6, 5010 P3 482.6, 5022 P2 787.3 (carried out).

## The slip, and past the old level (2026-12-24)

320 games each (160 fictional, 160 import, same seeds), +/- 95%:

| Both teams, a game | Before | After |
|---|---|---|
| Good looks | 77.8 | 77.4 |
| **Shot** | 70.6% +/-0.5 | **76.3% +/-0.5** |
| **Passed back** | 5.4% +/-0.2 | **3.9% +/-0.3** |
| Wasted | 2.5% | 1.7% |
| Goals a team | 2.99 | 3.01 |
| Shots on goal a team | 32.3 | 32.8 |
| Attempts a team | 67.8 +/-0.6 | 69.9 +/-0.9 |

**The cause.** More than half of the looks are from 28-35 ft, and there he shot only 55%. `SLOT_LOOK.ringK` 0.6 cut the bar for a mate or a
carry to a chance 0.81 times his own, so he gave up a shot for a worse one. It is 1 now: the other play has to be 1.35 times as good, as it is closer in.
And the rule let go with a man 4.5 ft off him, now 3.5 (`roomFt`).

**Tried, no use:** pulling back a pass he had begun before the look opened (76.5 / 4.1% with, 76.7 / 4.2% without).

**Left:** most of the passes back that remain are chosen before the look opens, a third of them on the power play. Attempts rose by 2 a team (NHL 61).
