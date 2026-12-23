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
| Blocked share of attempts, import | 39.5% | 45.4% | 23.4-33.4%, over in both |
| Missed the net, league 99 | 25.5 | 31.3 | NHL about 13 |
| Defencemen's share of shots, league 99 | 22.4% | 21.4% | |
| Shots on goal 0-15 / 15-25 / 25-35 / 35-45 / 45+ ft | 25 / 23 / 17 / 15 / 20% | 27 / 26 / 17 / 13 / 18% | |

Import: `SCORECARD_ENGINE=agent SCORECARD_GAMES=48`. No band was moved.

**Still open.** Too many attempts are blocked or miss. It was so before and is worse now: the engine makes about 90 attempts a team-game
where the NHL makes about 60. Bringing that down means fewer looks (coverage in the slot), not a different shooter.

## Re-run

`SLOT_MEASURE=1 SLOT_GAMES=48 SLOT_TAG=x npx vitest run src/engine/agent/slotLook.measure.test.ts` (add `SLOT_SET=SLOT_LOOK.on=0` for the
rule off) writes `.cache/slot-x.txt` with the split, the reasons and the moments. The gate is `src/engine/agent/slotLook.test.ts`.

## Moments to film (agent engine, `generateLeague({ seed: 99 })`, home = team `seed - 5000`, away = the next one)

Shot now: 5000 P1 498.8 s (25 ft), 5001 P2 636.1 (15 ft), 5002 P1 329.1 (31 ft), 5003 P2 1085.3 (15 ft), 5004 P2 690.6 (27 ft),
5005 P3 576.1 (27 ft), 5007 P3 324.6 (33 ft), 5009 P1 869.2 (25 ft). Still passed back: 5016 P1 1020.2 (32 ft, off a loose puck),
5047 P3 766.3 (34 ft). The same seeds with `SLOT_LOOK.on = false` and the old constants: 5016 P2 1020.6, 5010 P3 482.6, 5022 P2 787.3 (carried out).
