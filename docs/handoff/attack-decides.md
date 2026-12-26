# What the attack decides (Max's reel, 25 December 2026, part A)

Max's notes: `docs/handoff/MAX-REEL-1225.md`. All of it is in the watched engine's carrier brain, `decideCarrier` in
`src/engine/agent/brain.ts`; each rule is one table with an `on` switch or an off value.

| Rule | Table | State |
|---|---|---|
| The point man stops walking the line: shoots with a clear lane, passes, or sends it deep | `POINT_DEEP` | on |
| A man in his way and nobody to give it to, or a change coming: dump it in | `DUMP_SENSE` | on |
| A winger now and then goes in a step early; a carrier at speed cannot always stop for him | `EARLY_RUN`, `EARLY_MATE` (agentSim.ts) | on, small effect |
| Open in Max's box he shoots (dots to above the circles) | `SLOT_LOOK.boxAdv`: 46 = on, 99 = off | off, waits for slot coverage |
| The half wall looks for the slot and the far post before the point | `WALL_FEED` | off, waits for slot coverage |
| Feeds into a guarded slot get broken up; only good hands lift them over a stick | `HOUSE_STICK` (agentSim.ts) | off, goes with `WALL_FEED` |

## Counting

`src/engine/analysis/attackRead.ts` counts from the picture, not from the engine's rules; its rows are in the realism ledger
(`src/engine/audit/realism.measure.test.ts`). `src/engine/agent/attackRead.measure.test.ts` says why a look was not shot and which
feeds got through.

30 games, league 99, seeds 900-929, both teams a game unless "a team". 95% interval of the paired difference in brackets.

| | before | with the rules that are on | NHL |
|---|---|---|---|
| goals a team | 3.08 | 3.03 (0.60) | |
| shots on goal a team | 30.1 | 29.6 (2.2) | 30 |
| attempts a team | 64.2 | 60.7 (3.2) | 61.5 |
| icings | 7.0 | 7.5 (1.2) | 7.8 |
| offsides | 3.3 | 2.9 (0.8) | 4.35 |
| hits a team | 26.3 | 28.6 (2.0) | |
| held 3 s or more at the line | 36.8 | 8.9 (2.2) | no number |
| sent deep from the line | 2.5 | 16.0 (1.6) | no number |
| held 3 s with a man on him | 18.8 | 10.8 (2.0) | no number |
| passes to nobody | 16.3 | 12.8 (1.9) | no number |
| dump-ins, share of entries | 35.5% | 38.6% (2.1) | 50-60% from two teams, weak |

## Lessons

- More pucks sent deep means more icings by the OTHER team, clearing under a forecheck (6.6 a game against 4.6), not by the dump-ins:
  those already need the red line. `HOUSE_CLEAR.speed` 58 -> 55 took it back.
- Without "a clear lane is shot first", the point man's rule cost 2.4 shots on goal a team.
- With the slot rules on and everything else in: goals 3.38, shots on goal 34.2 a team. More than half the half-wall feeds go down an open
  lane to a man with 9 ft or more around him (3 games). That is coverage, not passing.
- A carrier was stopped dead on the blue line 98.5% of the time with a mate offside, at any speed.
