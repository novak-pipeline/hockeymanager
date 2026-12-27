# What the attack decides (Max's reel, 25 December 2026, part A)

Max's notes: `docs/handoff/MAX-REEL-1225.md`. All of it is in the watched engine's carrier brain, `decideCarrier` in
`src/engine/agent/brain.ts`; each rule is one table with an `on` switch or an off value.

| Rule | Table | State |
|---|---|---|
| The point man stops walking the line: shoots with a clear lane, passes, or sends it deep | `POINT_DEEP` | on |
| A man in his way and nobody to give it to, or a change coming: dump it in | `DUMP_SENSE` | on |
| A winger now and then goes in a step early; a carrier at speed cannot always stop for him | `EARLY_RUN`, `EARLY_MATE` (agentSim.ts) | on, small effect |
| Open in Max's box he shoots (dots to above the circles) | `SLOT_LOOK.boxAdv`: 46 = on, 99 = off | on |
| The half wall looks for the slot and the far post before the point | `WALL_FEED` | on, even strength only |
| Feeds into a guarded slot get broken up; only good hands lift them over a stick | `HOUSE_STICK` (agentSim.ts) | on, even strength only |

## Counting

`src/engine/analysis/attackRead.ts` counts from the picture, not from the engine's rules; its rows are in the realism ledger
(`src/engine/audit/realism.measure.test.ts`). `src/engine/agent/attackRead.measure.test.ts` says why a look was not shot and which
feeds got through.

Before = 30 games (seeds 900-929, before any of it). After = everything on together with job 11's `HOUSE`, 60 games on seeds nothing was
tuned on (1000-1059). League 99, both teams a game unless "a team"; 95% interval in brackets. Different games, so compare the intervals.

| | before | after | NHL |
|---|---|---|---|
| goals a team | 3.08 (0.38) | 3.13 (0.33) | |
| shots on goal a team | 30.1 (1.4) | 30.9 (0.9) | 30.0 |
| save % | 90.4 (1.4) | 90.7 (1.1) | |
| power play % | 20.9 (4.4) | 23.6 (3.2) | |
| faceoffs | 54.7 (2.0) | 54.9 (1.6) | |
| icings | 7.0 (1.0) | 7.4 (0.7) | 7.8 |
| **offsides, still too few** | 3.3 (0.6) | 2.8 (0.4) | 4.35 |
| hits a team | 26.3 (1.5) | 28.2 (1.1) | |
| slot shots a team, still too many | 19.8 (1.2) | 18.5 (0.8) | 12.3 |
| shots from 30-55 ft a team | 14.3 (0.9) | 17.5 (0.8) | 16.1 |
| open in the box above 35 ft: shot | 19% | 37% (1.7) | no number |
| half wall to the point / slot / back door | 70 / 15 / 0.1% | 60 / 27 / 0.8% | no number |
| held 3 s or more at the line | 36.8 | 8.3 (0.7) | no number |
| sent deep from the line | 2.5 | 18.1 (1.1) | no number |
| held 3 s with a man on him | 18.8 | 9.9 (0.8) | no number |
| passes to nobody | 16.3 | 12.1 (0.9) | no number |
| dump-ins, share of entries | 35.5% | 39.4% (1.0) | 50-60% from two teams, weak |

The point man's part alone (30 games, seeds 900-929): goals 3.03, shots on goal 29.6, icings 7.5, offsides 2.9.

## Lessons

- More pucks sent deep means more icings by the OTHER team, clearing under a forecheck (6.6 a game against 4.6), not by the dump-ins:
  those already need the red line. `HOUSE_CLEAR.speed` 58 -> 55 took it back.
- Without "a clear lane is shot first", the point man's rule cost 2.4 shots on goal a team.
- With the slot rules on but without job 11's coverage (`HOUSE`): goals 3.38, shots on goal 34.2 a team. More than half the half-wall feeds go down an open
  lane to a man with 9 ft or more around him (3 games). That is coverage, not passing.
- A carrier was stopped dead on the blue line 98.5% of the time with a mate offside, at any speed.
- A feed judged by where the defenders stand NOW calls a covered man free. `WALL_FEED` asks who can be there when he shoots.
- Batches at idle priority can get no processor time at all; use below normal.

## Open

- Offsides: 2.8 against 4.35. `EARLY_RUN` and `EARLY_MATE` send men in early and it is not enough. Next: how often a man goes early (`p`)
  against how often the carrier sees him (`see`, `seeK`).
- Slot shots 18.5 against 12.3, back-door passes under 1%.
- Max's own clip of a puck carried offside has not been looked at, nor the misses across the rink one by one.
