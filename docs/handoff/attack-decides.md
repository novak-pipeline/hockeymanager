# What the attack decides (Max's reel, 25 December 2026, part A)

Max's notes: `docs/handoff/MAX-REEL-1225.md`. All of it is in the watched engine's carrier brain, `decideCarrier` in
`src/engine/agent/brain.ts`; each rule is one table with an `on` switch or an off value.

| Rule | Table | State |
|---|---|---|
| The point man stops walking the line: shoots with a clear lane, passes, or sends it deep | `POINT_DEEP` | on |
| A man in his way and nobody to give it to, or a change coming: dump it in | `DUMP_SENSE` | on |
| A winger now and then goes in a step early; a carrier at speed cannot always stop for him | `EARLY_RUN`, `EARLY_MATE` (agentSim.ts) | on |
| A pass over their line to a man in stride (all of them used to be banned) | `ENTRY_PASS` | on |
| Now and then a man caught in early does not tag up and goes after the puck | `NO_TAG` (agentSim.ts) | on, `p` sets the offsides |
| The puck stays in at their line: a man whose feet take him out digs in, or sends it deep (clip A6) | `LINE_HOLD` | on |
| A man in the slot with room does not pass it back out | `SLOT_BACK` | on, not on the power play |
| Open in Max's box he shoots (dots to above the circles) | `SLOT_LOOK.boxAdv`: 46 = on, 99 = off | on |
| The half wall looks for the slot and the far post before the point | `WALL_FEED` | on, even strength only |
| Feeds into a guarded slot get broken up; only good hands lift them over a stick | `HOUSE_STICK` (agentSim.ts) | on, even strength only |

## Counting

`src/engine/analysis/attackRead.ts` counts from the picture, not from the engine's rules; its rows are in the realism ledger
(`src/engine/audit/realism.measure.test.ts`). `src/engine/agent/attackRead.measure.test.ts` says why a look was not shot and which
feeds got through.

First = 30 games (seeds 900-929, before any of it). Second = the first part, together with job 11's `HOUSE`, 60 games (seeds 1000-1059).
Now = everything, on the base with real heights and the new goalie footwork, 60 games on seeds nothing was tuned on (2100-2159). League 99,
both teams a game unless "a team"; 95% interval in brackets. Different games, so compare the intervals.

| | first | second | now | NHL |
|---|---|---|---|---|
| goals a team | 3.08 (0.38) | 3.13 (0.33) | 3.02 (0.29) | |
| shots on goal a team | 30.1 (1.4) | 30.9 (0.9) | 32.1 (1.0) | 30.0 |
| save % | 90.4 (1.4) | 90.7 (1.1) | 91.1 (0.8) | |
| power play % | 20.9 (4.4) | 23.6 (3.2) | 24.4 (2.7) | |
| faceoffs | 54.7 (2.0) | 54.9 (1.6) | 56.1 (1.9) | |
| icings | 7.0 (1.0) | 7.4 (0.7) | 8.0 (0.7) | 7.8 |
| offsides | 3.3 (0.6) | 2.8 (0.4) | 4.5 (0.5) | 4.35 |
| hits a team | 26.3 (1.5) | 28.2 (1.1) | 28.7 (1.0) | |
| **slot shots a team, still too many** | 19.8 (1.2) | 18.5 (0.8) | 19.0 (1.0) | 12.3 |
| shots from 30-55 ft a team | 14.3 (0.9) | 17.5 (0.8) | 18.4 (0.8) | 16.1 |
| **open in the box, looks a game** | | 136 | 138 (3) | no number |
| **... of them shot** | | 49.9% | 50.4% (1.2) | no number |
| ... passed back / carried out | | 11-12% / 16.6% | 4.4% / 20.8% | no number |
| open in the box above 35 ft: shot | 19% | 37% (1.7) | 39% (1.5) | no number |
| half wall to the point / slot / back door | 70 / 15 / 0.1% | 60 / 27 / 0.8% | 61 / 25 / 1.9% | no number |
| carried back out over their line, mates in | | 20.2 | 1.9 (0.3) | no number |
| held 3 s or more at the line | 36.8 | 8.3 (0.7) | 7.8 (0.8) | no number |
| sent deep from the line | 2.5 | 18.1 (1.1) | 14.4 (1.0) | no number |
| held 3 s with a man on him | 18.8 | 9.9 (0.8) | 9.3 (0.8) | no number |
| passes to nobody | 16.3 | 12.1 (0.9) | 11.4 (1.0) | no number |
| dump-ins, share of entries | 35.5% | 39.4% (1.0) | 39.2% (1.0) | 50-60% from two teams, weak |

`NO_TAG.p` 0.8 gave 5.0 (0.55) offsides over 60 games (seeds 2000-2059); 0.65 is what stands.

The point man's part alone (30 games, seeds 900-929): goals 3.03, shots on goal 29.6, icings 7.5, offsides 2.9.

## Lessons

- More pucks sent deep means more icings by the OTHER team, clearing under a forecheck (6.6 a game against 4.6), not by the dump-ins:
  those already need the red line. `HOUSE_CLEAR.speed` 58 -> 55 took it back.
- Without "a clear lane is shot first", the point man's rule cost 2.4 shots on goal a team.
- With the slot rules on but without job 11's coverage (`HOUSE`): goals 3.38, shots on goal 34.2 a team. More than half the half-wall feeds go down an open
  lane to a man with 9 ft or more around him (3 games). That is coverage, not passing.
- A carrier was stopped dead on the blue line 98.5% of the time with a mate offside, at any speed.
- Offsides fell to about 1.5 once the puck stopped going back out over the line: a third of them had come from that.
- A feed judged by where the defenders stand NOW calls a covered man free. `WALL_FEED` asks who can be there when he shoots.
- Batches at idle priority can get no processor time at all; use below normal.

## Open

- The slot (Max: "pass it backwards instead of just shooting"): he no longer passes it back, but he skates it out more often instead. The
  share that is shot and how often a man gets there free have not moved. Next: the carry out of the slot, and who covers the man there.
- Slot shots 19.0 against 12.3, for the same reason: too many men get there free.
- Shots on goal crept up to 32.1 (seeds 2000-2059: 31.1); watch it with the next change.
- Back-door passes 1.9%: the far-post man is rarely there.
- About 40% of the offsides are still the carrier skating in with a man ahead of him.
- The misses across the rink have not been looked at one by one.

## Round 2, the slot (27 December): NOT ready, misses its targets

New rules: `SLOT_STEP` (one step or a pull, then the shot), `SLOT_LOOK.carryK` 2.2, `LATE_MAN` and `SLOT_MAN` (somebody has the late man, and
somebody holds the middle), `HOUSE` tighter, `FAR_POST`, `ZONE_PLAY.farK` 0.22. 60 games, seeds 2500-2559, each played with the rules off and on
(before the base's puck-slide and scrum fixes); * = outside noise.

| | off | on | wanted |
|---|---|---|---|
| open chances in the box, shot | 51.3% | 62.2% * | clearly up |
| carried out | 20.6% | 11.5% * | down |
| open chances a game | 136 | 129 * | down |
| slot shots a team | 18.9 | **20.7 *** | toward 12.3 |
| shots on goal a team | 30.7 | **34.3 *** | 31.5 at most |
| goals a team | 3.04 | 3.23 | 2.96 |
| save % | 91.0 | 91.1 | hold |
| back door, share of half-wall passes | 1.7% | 2.7% * | up |

- Chances shot rose by 11 points, but only 5% fewer chances come: 80 of them a game end in a shot instead of 70. By that arithmetic, 31.5 shots
  on goal at 62% shot needs about 115 chances a game, and slot shots near 12.3 far fewer still.
- Sweeps of 12-18 games that did not bring slot shots under 19: markers noticing sooner, staying longer with a man after winning it, a wider
  reach for the middle man, more room asked of a half-wall feed, heavier sticks in the lane. Batches of 12 swing by 2 slot shots a team: the
  sweep that showed 115 chances a game did not hold up over 60.
- `attackDecides.test.ts` fails on it: half wall to the slot 21.7% against its limit of 22%, and in the rules-off arm high looks shot 30.6%
  against 28% (`carryK` stays on there). Limits left alone.

### The defender on the puck: two rounds, not enough (both switched off)

Where 122 open chances a game came from (12 games, seeds 2600-2611): even strength by a pass 37, walked in from the point or high 22, from the
half wall 10, corner 2, over the line 2, loose puck or turnover there 13, rebound 4; power play 32, of them 18 by a pass. Passes give 17 of the
31 slot shots. Of 54 even-strength pass chances (a wider count: also a pass up to 2.5 s before; 8 games) 22 go to a man still above the box
when it is sent, 16 of those with nobody within 15 ft.

18 games a version, seeds 2600-2617, against the same games without them (`*` = outside noise):

| | without | `SLOT_SIDE` | no `deny` | tighter | + `HIGH_MAN` | no `meet` | 5 ft |
|---|---|---|---|---|---|---|---|
| open chances a game | 126 | 120 | 125 | 118 * | 125 | 127 | 121 |
| slot shots a team | 21.5 | 19.9 | 19.0 * | 21.1 | 19.9 | 21.4 | 19.6 |
| shots on goal a team | 33.1 | 32.9 | 33.3 | 35.3 | 33.2 | 33.8 | 33.4 |
| goals a team | 3.31 | 3.11 | 2.94 | 3.17 | 2.56 * | 3.36 | 2.86 |

Six versions were compared, so one or two stars are expected by chance. Shots on goal did not move in any. Not looked at: whether the
carrier rocks or a man chases out of position with these rules on (no version was good enough to film).
