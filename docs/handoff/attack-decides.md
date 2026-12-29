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

## Round 2, the slot (27 December): too many shots on its own; settled in round 3 below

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
| goals a team | 3.04 | 3.23 | 2.96 (our own level of 26 December: see "The yardstick, corrected") |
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

## Round 3, what goes in (27 December)

The gate, set by the coordinator: no more shots on goal than the base on the same seeds. The slot rules of round 2 stay on; `SLOT_SIDE` and
`HIGH_MAN` stay in the code, off. New:

- `FAR_SHOT`: at even strength a weak shot from 30-55 ft (a man on him or in the lane, no screen, nobody at the net) is mostly not taken. It pays
  for the extra shots from the slot.
- `SHOT_OFF`: a shot called off because he cannot turn to the net is not tried again for 0.8 s; in tight he passes first. Without it a man
  could stand in one spot trying it ("carrier makes plays", limit 0; it was not a holding rule). 40 games: none left.
- `SLOT_BACK.passK`: the pass back the way it came is priced lower.
- `LATE_MAN.shellEdge` / `SLOT_MAN.shellAdv`: a team told to collapse covers the slot deeper than the others. With one depth for all, VT15
  failed (0.118 against 0.12).

Same seeds, rules off and on; ± is the noise (95%) of the paired difference; * = outside it. The 60 games were played before `SHOT_OFF` and
`passK`, the 40 before the shell depths, the last 20 on the final code.

| | 60 games (3000-3059) off -> on | 40 games (3100-3139) off -> on |
|---|---|---|
| goals a team | 3.05 -> 2.87 (-0.18 ± 0.44) | 2.86 -> 2.64 (-0.22 ± 0.42) |
| **shots on goal a team (the gate)** | 31.9 -> 32.0 (+0.13 ± 1.59) | 31.7 -> 32.0 (+0.22 ± 1.48) |
| save % | 91.1 -> 91.6 | 91.6 -> 92.4 |
| faceoffs | 57.5 -> 54.2 (-3.3 ± 2.5 *) | 58.4 -> 54.6 (-3.8 ± 2.4 *) |
| goalie freezes | 18.4 -> 17.3 (-1.1 ± 1.6) | 19.1 -> 17.3 (-1.8 ± 1.6 *) |
| icings / offsides | 7.6 -> 7.4 / 4.57 -> 4.03 | 7.7 -> 7.2 / 4.67 -> 4.63 |
| hits a team | 28.4 -> 27.7 | 28.4 -> 28.3 |
| slot shots a team (NHL 12.3) | 19.1 -> 19.2 | 19.1 -> 19.9 (± 1.1) |
| open chances a game | 134 -> 127 * | 140 -> 125 * |
| ... shot | 51.7 -> 57.8% * | 50.8 -> 58.2% * |
| ... carried out | 20.3 -> 13.5% * | 21.2 -> 13.5% * |
| ... passed back | 4.1 -> 5.1% * | 4.5 -> 5.1% (6.4 -> 6.3 a game) |

The 20 games on the final code (3100-3119) came out identical to the same 20 before the shell depths: no club in the test league plays the
collapse, so none of these numbers cover a collapsing club.

Both clubs made to collapse, 20 games (3100-3119), final code, rules off -> on: shots on goal 28.1 -> 27.9 a team (-0.3 ± 2.2), goals 2.65 -> 2.50
(-0.15 ± 0.72), slot shots 15.7 -> 16.9 (+1.2 ± 1.8), draws 54.2 -> 54.1, open chances 144 -> 147 a game (not down, unlike the other systems), shot
49.6 -> 52.1%, carried out 33.3 -> 21.7 a game *, **passed back 5.7 -> 8.0 a game (+2.3 ± 1.6 *)**: against a shell some of the carries became
passes back. Cause and fix below.

#### Passed back against a shell: the cause, and the fix

Every pass back read one by one in 8 collapse games (3102, 3106, 3107, 3112-3114, 3117, 3119; partly picked because they had gone wrong): 82 with
the rules on, 39 with them off. Two causes, both from round 3's own rules:

- `FAR_SHOT` switched `SLOT_LOOK` off. A shell has bodies all round the lane, so the lane score was low with the line to the net clear and 10 ft of
  room. He skated about with it for a second, was closed down, and passed it back. 17 of the 82 (6 of them passed with the way still open).
  Fix: `FAR_SHOT.slotRoomFt`, a good look from the slot with 6 ft of room is never a weak far shot.
- `SHOT_OFF`: his shot called off because he could not turn, he passed first, 10-40 ft away from the net, the lane often open. 9 of the 82.
  Fix: `SHOT_OFF.turnS`, with room in the slot he turns to the net instead, once, in the first 1.5 s of his touch.

What is left is mostly sensible: the lane shut, or a man on him. Not touched: about one a game from just outside the slot area with the way open (at
22-24 ft wide, or a sharp angle), the same with the rules off.

The same 20 collapse games (3100-3119), rules off -> round 3 -> with the fix:

| | off | round 3 | fixed |
|---|---|---|---|
| passed back a game | 5.7 | 8.0 | **5.7** (-2.3 ± 1.3 * on round 3) |
| ... lane clear when he got it | 2.3 | 3.8 | 1.95 |
| chances shot a game | 71.3 | 76.7 | 80.8 (+9.5 ± 6.0 * on off) |
| shots on goal a team | 28.1 | 27.9 | 27.9 (-0.2 ± 2.3 on off) |
| slot shots a team | 15.7 | 16.9 | **18.2** (+2.5 ± 2.3 * on off) |
| goals a team | 2.65 | 2.50 | 2.73 |

That first version cost 1.5 shots on goal a team on the ordinary systems (31.6 -> 33.0, 60 games) and did not pass the gate. See round 4.

### Round 4, what stands (27 December, evening)

The slot looks are paid for by the weaker shots from distance (`FAR_SHOT`: `roomFt` 8, `lane` 0.7, `screenFt` 36, `k` 0). At `slotRoomFt` 10 he passed
it back against a shell again (8.6 a game); at 3.5 it cost 1.3 shots on goal a team. `WALL_FEED.seeBase` -0.1 -> 0: the tighter cover had taken
half-wall feeds to the slot from 24.6 to 22.8%, and `attackDecides.test.ts` (22%) failed on it.

Final code, rules off -> on, same seeds:

| | ordinary, 160 games (3100-3139, 3300-3359, 3400-3459) | both collapse, 40 games (3200-3239) |
|---|---|---|
| **open with a clear lane: shot** | 66.7 -> **72.7%** (± 0.8 each) | 67.2 -> **71.5%** (± 1.4) |
| ... passed back | 3.1 -> 2.9% | 2.4 -> 2.6% |
| all open chances: shot | 51.4 -> 60.2% | 49.0 -> 57.5% |
| carried out of the slot a game | 28.6 -> 16.2 * | 34.9 -> 20.2 * |
| passed back a game | 5.8 -> 5.9 (± 0.6) | 5.5 -> 6.2 (± 1.1) |
| **shots on goal a team** | **31.6 -> 31.7 (+0.05 ± 1.0)** | 27.4 -> 29.2 (+1.8 ± 1.5 *) |
| goals a team | 2.84 -> 2.90 (± 0.22) | 2.59 -> 3.05 (+0.46 ± 0.38 *) |
| slot shots a team (NHL 12.3) | 18.5 -> 20.2 * | 15.2 -> 18.6 * |
| 30-55 ft a team (NHL 16.1) | 18.1 -> 17.1 * | 16.4 -> 16.4 |
| draws / freezes | 56.5 -> 56.6 / 18.3 -> 17.6 | 54.6 -> 56.9 / 16.1 -> 16.9 |
| half wall to the slot | 24.6 -> 24.1% | 29.2 -> 28.6% |

- The setting was picked on 100 of the 160 seeds. On the 60 others (3400-3459) alone: shots on goal 31.6 -> 31.9
  (+0.3 ± 1.7), goals 2.98 -> 2.95 (± 0.41).
- The fewer draws and goals of round 3 are gone with this version.
- Passes back are no fewer than with the rules off; what rose is the share that is shot, mostly out of what he used to skate out of the slot.
- Short of the NHL: slot shots are further off (20.2 against 12.3), and the shell gives up more than it did (still 2.4 shots on goal fewer than
  the others). Both belong to the separate job on slot shots.

### Round 3 again: its pooled numbers (superseded by round 4)

Pooled 100 games (the 60 and the 40): goals 2.98 -> 2.78 a team (-0.20 ± 0.31), shots on goal 31.8 -> 32.0 (+0.17 ± 1.1), draws 57.9 -> 54.4
(-3.5 ± 1.8 *), penalties 8.9 -> 8.0 a game (-0.9 ± 0.85 *), freezes 18.7 -> 17.3 (-1.4 ± 1.2 *).

### Where the goals and the draws went in round 3

- Draws, measured: freezes -1.4 a game, penalties -0.9, goals -0.4, offsides -0.3, icings -0.3. That adds up to -3.3 of the -3.5. Only the freezes and the
  penalties are outside noise by themselves.
- Goals, measured but inside noise: -0.40 a game for both teams, of which -0.14 on the power play (0.85 fewer power plays a game *). Shots on goal are
  level, so the rest is a higher save %.
- Goals, a guess and not tested: he shoots from where he gets it instead of skating nearer, with tighter cover in front. Fewer passes across
  before the shot would also do it.

### Still open, a separate job

- The base itself is about 1 shot on goal a team over our own 30.9 of 26 December (NHL 28.3 in 2024-25; 30.0 in 60 games of 2023-24), and slot shots are far over: 19 against 12.3.
  These rules do not change that.

## The empty net (Max, 2026-12-27)

"Whenever there's an empty net, they're like cycling the puck ... if there's an empty net they just shoot it."

Cause: the engine priced holding their zone above the goal. With the net empty and a clear lane the leaders skated on nine looks in ten, on
the power play too. The rule is `EN_PLAY` in `brain.ts` (its comment says what each number does); the reader is `src/engine/analysis/emptyNet.ts`.

Same 200 games, generated league, before -> after (only the 149 with a pulled goalie can differ; ± is 95%):

| | before | after | NHL |
|---|---|---|---|
| got into their zone: tried the net | 27% | 76% | |
| seconds there with the puck | 10.2 | 1.8 | |
| of those with a clear lane | 2.1 | 0.4 | |
| seconds from winning it to the try | 7.3 | 2.3 | |
| seconds of puck a try takes, all wins counted | 41 | 20 | |
| empty-net goals a game | 0.42 | 0.41 (± 0.09) | 0.39 |
| tries a game: their zone / centre / own end | 0.38 / 0.59 / 0.04 | 0.57 / 0.11 / 0.29 | 0.52 / 0.22 / 0.29 (corrected 28 December) |
| goals by the side with its goalie out, a game | 0.14 | 0.14 | 0.17 |
| its attempts a game | 2.8 | 3.3 (± 0.4) | 3.1 |
| tied in the last two minutes, a game | 0.06 | 0.04 (± 0.06) | |
| past regulation | 22% | 19% (± 7) | |
| shots on goal a team | 31.70 | 31.85 (± 0.27) | 28.3 |
| goals a team | 2.96 | 2.94 (± 0.08) | 3.01 |
| icings a game | 7.8 | 7.9 | 7.8 |

- The settings were picked on those 200 games. On 100 unseen ones (5000-5099): tried the net 21 -> 78% of the times in the zone, there 10.4 -> 2.4 s,
  empty-net goals 0.36 -> 0.35 (± 0.17), tries 0.81 -> 1.02 (± 0.29), attempts by the side with its goalie out 3.0 -> 3.8 (± 0.6 *),
  shots on goal a team +0.13 (± 0.28), goals -0.04 (± 0.08), past regulation 16 -> 14%.
- Off: goals in the last minute into the empty net fall from 0.29 to 0.14 a game, which is where the NHL is (about 0.15): they come earlier now.
- Still over the NHL: the trailing side's attempts (3.3 to 3.8 a game against 3.1). The leaders clear it and it comes back.

- NHL: counted from the league's own play-by-play (api-web.nhle.com), regular season 2024-25, aggregates only: 729 games for the leaders, 254 for the
  side with its goalie out. Daily Faceoff's figure for the same season is 0.40 empty-net goals a game.
- Shooting alone put the goals at 0.7 to 0.9 a game. What brought them back is off the puck: the leaders do not chase their own clear up
  the ice, and the trailing side's defence steps up for it.
- The switch works only late in the third for the side that leads: a goalie off for a delayed call changes nothing.
- On the power play the proof is thin. The reader's `pp` flag also counted the seconds before the extra man was on (fixed 2026-12-28: it needs a live
  penalty). Read again, the 16 before and 18 now games saved for the film hold a real one in few games: 4 times in the zone before, 29 s with the puck,
  2 tries; 2 times now, 1.4 s, 1 try. The table above never used the flag.

### The last man back (`EN_LAST`, 28 December): built, off, waits for a decision

The goal-side man who is quickest there gets onto the line from the puck to the net and comes up it at the shooter. 600 games (4000-4599), off -> on:

| | off | on | NHL (204 games of 2024-25) |
|---|---|---|---|
| a man in the lane while they carry it past centre | 47% | 66% | |
| tries a game | 1.02 | 0.99 | 1.02 (0.82 on the 416 games above) |
| tries from their zone: in / wide / blocked | 66 / 20 / 14% | 51 / 18 / 31% | 50 / 22 / 28% |
| tries from the shooter's own end: in | 9% | 11% | 32% |
| tries from the neutral zone, a game: in | 0.11: 25% | 0.09: 15% | 0.22: 27% |
| **empty-net goals a game** | 0.42 | **0.31** (-0.11 ± 0.06) | 0.40 |
| shots on goal a team, goals a game | 32.0, 6.02 | 32.0, 5.96 | |

- With the rule the tries from close end as the NHL's do. The goals that go missing are the long ones: ours go in a third as often as the NHL's from the
  shooter's own end, and half as often are tried from the neutral zone. The soft defending hid that.
- The NHL writes a blocked shot's zone from the blocker's side. The zone row in the table above read it from the shooter's and was wrong.

## The slot count and the draw (28 December)

- The pile of shots from 29 ft (3.5 a team, about 1 at every other foot) was not `FAR_SHOT`. The end-zone dot is 29.7 ft from the net: on a
  tied-up draw the centre who dug the puck out shot it 0.75 s after the drop. `OFF_DRAW`: for 1.6 s the two who took the draw move it instead,
  unless the coach called the quick strike, or one time in eight. There is no step left at 30 ft, so `FAR_SHOT` is unchanged.
- 300 games (3000-3299), off -> on, a team: 29 ft 3.49 -> 1.29, slot 20.6 -> 18.6, 20-30 ft 12.4 -> 10.2 (NHL 4.2), shots on goal 32.4 -> 31.4,
  goals 2.95 -> 3.02 (noise). The puck goes back out of the box 8.7 times a game instead of 6.1: some of it is the draw going to the point.
- `CARRY_TURN` (the carrier pays for turning round): built, OFF. 240 games, 0 / 0.25 / 0.5: slot shots 18.7 / 19.1 / 20.5, shots on goal
  31.4 / 31.7 / 32.7, goals 2.97 / 3.05 / 3.13, offsides 4.4 / 3.8 / 3.6, takeaways 21.4 / 19.7 / 18.0.
- Defending the slot against 0.5 with what is there does not work: `HOUSE` quicker and tighter (180 games), `SLOT_SIDE`, `HIGH_MAN` with a
  higher box, all together (100 games each): slot shots 20.2 to 21.1 against 20.6, all noise. It needs something new.
- Known: the `EN_LAST` test in `emptyNet.test.ts` fails since `OFF_DRAW` (its rule-off half reads 0.75 on eight games, limit 0.63: other games
  come out of the same seeds). Limit left alone; it is settled with the empty net.

## A strong club flattens its opponents (28 December)

Max: a good club should win a lot, but not every game by 40 shots to 10. Equal rosters, one difference, made-up leagues; noise in brackets.
All tables below were built OFF and went on together on 29 December ("The final set", at the end).

- Roster gap: shot share for ten more rating points, watched (quick sim): skating +4.9 (0), passing +2.3 (+1.5), hands +1.8 (+0.2), defensive
  sense 0 (+1.5), sticks +0.1 (+1.9); +-0.6, 1500 games. `SKATE_EDGE` (skating differences count half) with `LANE_READ` (reading the play picks
  passes off) and `GAP_PLAY.read` 10: skating +3.5, defensive sense +0.8, sticks +0.7; goals, shots and save share stay within noise.
- Tactics: `passRisk` was not read by the watched game and `defensivePinch` was rounded away. `STYLE_PRICE` reads both. Three choices are simply
  better than their opposites (+-0.7): not dumping it in, risky passes, the aggressive kill. Pinch, pace and shot eagerness do little.
- Dumping .25 over .75: 2.8 points with `LINE_STAND` (the defender standing a carrier up at the line gets a real chance at the puck), 1.4 with
  `CAUGHT` as well (after a pick-off or a strip a man going up ice turns 0.6 s late): better, but the two are only just outside noise of each other.
- Risky passes .75 over .25: 2.4 without `CAUGHT`, 2.5 with it. The late turn does not price them. Next: `STYLE_PRICE.passMid`, so that the middle
  setting is the best one and both ends cost.
- The aggressive kill over the box: +1.5 either way. A tighter box (`PK_PLAY.gapPassive` 9) does not help. Next: a shorter chase.
- `BENCH_PLANS` (league/counters.ts): other coaches use the one-game counter plan by the user's rules. Not played through a career yet.
- `standingsSpread.harness.test.ts`: `SS_PARITY`, `SS_BEST`, `SS_WATCH`. Not run yet.

## Where the shots come from (28 December; on since the final set)

480 games against 204 NHL games, unblocked attempts a team a game. "Before" is the full new set (tactics priced, `CARRY_TURN` 0.5, `BOX_MATCH`,
`STAY_ON`); "with" adds `FAR_LANE`, `TIP_PLAY` and `HIGH_BLOCK`.

| | before | with | NHL |
|---|---|---|---|
| 30-60 ft | 15.0 | 19.1 | 17.9 |
| 40-50 ft | 2.8 | 4.8 | 5.6 |
| outside the dots | 7.7 | 11.4 | 12.2 |
| tips | 1.1 | 4.3 | 4.5 |
| blocks, blocker over 30 ft from the net | 1.3 | 6.5 | 6.3 |
| blocks, blocker within 20 ft | 11.7 | 10.0 | 5.3 |
| slot | 20.3 | 22.1 | 12.7 |
| shots on goal | 30.4 | 33.8 | 28.4 in these games |

- `FAR_LANE`: a man outside the slot with a mate at the net, some lane and 4 ft of room shoots for the tip. `FAR_SHOT` stays for the rest.
- `TIP_PLAY`: the net-front man gets on the line of a shot from 30 ft out, not 45, and reaches further. `HIGH_BLOCK`: a free man steps into a point
  man's lane, and the shooter thinks he gets it past him. Tried and dropped: a long reach (3.5 ft); 42% of those blocks were by a man over 6 ft off the line.
- The slot does not empty by itself: outside shots come on top. Perfect marking (`BOX_MATCH.lateS` and `missK` 0) takes off only 0.5.

## The yardstick, corrected (29 December)

"NHL 2.96 goals, 30.9 shots, .912" was never the NHL. It is our own engine on 60 games on 26 December (seeds 1100-1159, `MAX-REEL-1225.md`), and
later notes and orders took it for the target. The rows above that said so are corrected. From here, a team a game:

| | goals | empty net | shots on goal | goalie saves | PP goals |
|---|---|---|---|---|---|
| NHL 2024-25, the whole season (2624 team-games) | **3.01** | 0.20 | **28.3** | **.900** | 0.59 |
| NHL 2023-24, the whole season | 3.08 | 0.17 | 30.3 | .904 | 0.63 |
| NHL 2022-23, the whole season | 3.14 | 0.17 | 31.2 | .904 | 0.65 |
| our sample, 204 games of 2024-25 | 3.08 (± 0.17) | 0.21 | 28.4 | .898 | 0.66 man up |
| `calibrate/targets.json`, 60 games of 2023-24 | 3.07 | | 30.0 | .898 with the empty net in | |

- The sample is every sixth game by number from the first week to the last. Twelve did not load, in three runs of four (numbers 319-337, 655-673,
  991-1009). By thirds of the season it has 3.19, 2.81 and 3.25 goals: noise. It keeps no club names, so a lean to some clubs cannot be ruled out; the season
  totals have none and agree with it. Goals, shots and saves are held to the season; the map of where shots come from can only be the sample.
- **Decided (coordinator, 29 December): the 2024-25 season totals are the target: goals 3.01, shots on goal 28.3, goalie saves .900, empty net 0.20. The 204
  games serve only for where shots come from, counter-attacks and shape. Every other note points here.** `targets.json` moves its goals and shots to
  them in the commit of the final set, the bounds as wide as before; penalties stay 3.72.
- Count the same way: overtime in, the shootout winner out, the empty net apart from the goalie's saves. PP% near 21, penalties 3.70, offsides 4.35 a game
  are from `targets.json` and `matchTargets.json`. The slot is 12.7 in the sample; the older 12.3 was another count.
- `judgeSpecialTeams` counted the dead time after every power-play goal as one more power play. Counted right (checked against the penalties called,
  30 games: 3.57 against 3.58), PP% was 28 to 33, not 26: too many goals there and too few at even strength.
- Two equal clubs with one system are not a schedule. Levels are read off `sched` (any club against any other, as they are) from here.

### What the NHL sample says about the fun

- One-timers and rushes are not marked in it. What it can count: a try within 3 to 9 s of a try at the other end, 1.16 a team (0.54 of
  them inside 30 ft). Ours has 0.55 with the rules off and 0.49 with them on: half the NHL's.
- Rebounds (a try within 3 s of a shot on goal): NHL 2.54, ours 1.79 off, 2.02 on.

### New since the shot map (on since the final set)

`SLOT_FORCE` (the passer has to see the open man), `CLOSE_OUT` (the nearest man steps up on a carrier in front of the net and stops at his gap), `PK_TIGHT` (a
killer on each man in front), `HIT_CALLS` (boarding, charging and elbowing 1.28 a team to 0.33, NHL about 0.1; roughing, slashing and high sticks up
to the NHL's), `EN_LONG` (long tries at the empty net: own end in 30%, centre 33%, NHL 32 and 27%), and in `HIGH_BLOCK` the men who skate onto the
line while he loads it, tips and blocks within 3 ft. Each has its reason in the comment above it.

### 29 December, night: counters, passes back, men swapped

- Counters: a quick one that got into the zone was mostly turned back or dumped. `RUSH_SHOT` lets the carrier shoot in stride: 0.43 to about 0.8 a team (NHL 1.16).
- Shots 32.7 to 29.6 (NHL 28.3). A third of the surplus was one-timers from 30 to 50 ft on the power play: `VAL.otMaxFt` 40, `SLOT_LOOK.ppFt` 30. Man up now 4.55 (NHL 4.5).
- The box coverage changed its men back and forth: it asked who had whom from the zone's choice of this tick, not from a moment ago (`BOX_MATCH.held`, `edgeKeep`). Changes of job a man-minute, 12 games: 29.2 to 28.3, 27.5 with every rule off.
- Passes back: a man above the slot with room does not give it back (`HIGH_KEEP`). The turn cost stays at 0.35: at 0.5 the share of passes back is over its bound.
- Rebounds: 1.6 to 2.06 a team (NHL 2.54), the rebound drops nearer and the tie-ups are fewer (`SECOND_SHOTS` in the set).
- `VAL.shoot` lower, more men for high blocks: no effect on shots, dropped.
- The man on the carrier, within 10 ft of a moving one: behind him 69% of the time with the rules off, 62% on; the carrier's body between him and the puck 53 and 47%; gap opening faster than 3 ft/s 17 and 16%, two thirds of it because he is
  slower and chases from behind. `STAY_ON.sideFt` 3, `aheadFt` 2, `ft` 10 (off) brings him up beside: 43% and 25% on the good side (17% off). First step after the final set.

## What counts as a takeaway (29 December, CLEAR_STEAL)

A watched game had 12.7 takeaways a team (20 games; NHL 6.1). 4.9 of them were passes a man had forced without touching the puck, or pucks his side came
to within 2.5 s. Now his own stick or body takes it and his side has it within 0.6 s: 7.8. Within 0.3 s it is 7.4, so the counting is not what is left.
Of the 7.8, 4.3 are a stick that has the puck itself at once. Giveaways 9.0 (NHL 7.8), as before. The quick sim deals out 6.1 and 7.8 and plays none of
it. The play is the same, event for event. What is left is play: the stick on the carrier is credited with about a quarter more than in the NHL.

## The man on the carrier (29 December, STAY_ON.beatenFt)

Every moment with a defender within 10 ft of a carrier who is moving (engine positions, 16 games): he is behind him 63 %. Of these 63 points, 28.5 he is
goal side (the carrier skates away from the net: right), 26 beaten, 9 level. 41 fall in the first 0.7 s of a meeting, 5 after more than 1.5 s.

| | before | all come up beside him | only the beaten man (ON) |
| --- | --- | --- | --- |
| behind him | 63.4 % | 59.9 % | 62.1 % |
| neither beside him, nor closing, nor any act | 38.9 % | 36.3 % | 37.5 % |
| tries from the slot a team (480 games, +-0.14) | 17.1 | 17.8 | 17.1 |
| goals / penalties / takeaways a team | 3.07 / 3.64 / 12.2 | 3.12 / 3.61 / 12.4 | 2.96 / 3.58 / 12.2 |
| he turns his body, a minute (16 games) | 18.5 | 17.7 | 18.2 |

- Beside the carrier, the goal-side man gave up the inside: 0.7 more tries a team from the slot. He stays inside now.
- His stick sooner (`playS` .8 to .2 s): nothing changes near the carrier (he is within 5 ft in a quarter of all moments), penalties 4.1 a team (160 games). Left at .8.
  A try is a real one: won, missed or a foul, by his stick against the carrier's hands.
- 16 games of positions carry about a point of noise, so the gain is small and not certain; it costs nothing.

## The coach plays the score (29 December, EASE_OFF)

Question: when do the goals of a 6-1 game come? Tries an hour, leader v trailer, up three in the third: NHL 32 v 48 (204 games), ours, run-and-gun
best v worst, 46 v 35. Nobody eased off: tactics and playbook stood still all night, only the carrier leaned a little.

`carrierTilt.ts` EASE_OFF (easeOff, planAt; set at every whistle in agentSim `playTheScore`): the leader's plan slides towards no pinch, a calm pace,
the puck deep, one man in; his top line gives shifts to the depth. The club behind, up to two down, plays quicker and shoots sooner. The rule is
the same for both benches, and it never changes the saved tactics, only tonight's plan.

| | before | after |
| --- | --- | --- |
| run-and-gun, best v worst: won by five or more (320 games) | 16.2 to 17.7 % | 11.9 % |
| best v worst, own systems (160) | 11.7 % | 9.4 % |
| schedule (320): leader's share of the tries in the third, +1 / +2 / +3 | 45.9 / 46.5 / 46.3 % | 44.5 / 39.0 / 40.7 % (NHL 43.1 / 40.6 / 43.9) |
| schedule: goals a team | 3.02 | 3.09 |

Tried and left out: the club behind sending its defence too (pinch .6 down to three back). It only fed the leader: 16 % again.
The quick sim has no such rule: a lead only damps its leader's shots a little (`scoreEffectMult`), its tactics stand still. Won by five or more there,
run-and-gun best v worst: 10.9 %, own systems 9.0 %, so the two engines are now a point apart.
For the empty-net step: empty-net goals went from .22 to .16 a team on the schedule (NHL .20), on 320 games.
Not there: neither engine changes a beaten goalie. It touches who gets the win, the box score and the drawn goalie, so it is a piece of its own.

## The final set, everything on (29 December)

Every table above is on but `EN_LAST`, `SLOT_SIDE` and `HIGH_MAN`; watched and simulated games play by one rule (`LEAGUE_PARITY` 0), and `targets.json` holds shots and goals to the 2024-25 season totals.

A schedule, any club against any other as they are (480 games), a team a game:

| | ours | NHL |
|---|---|---|
| goals | 3.02 | 3.01 |
| of them into the empty net | 0.22 | 0.20 |
| shots on goal | 30.9 | 28.3 |
| goalie saves | .909 | .900 |
| power play | 17.9% | about 21% |
| penalties | 3.50 | 3.72 |
| tries from the slot | 17.0 | 12.7 |
| rebounds | 2.10 | 2.54 |
| counters (a try within 9 s of one at the other end) | 0.82 | 1.16 |
| tries blocked | 17.1 | 16.7 |
| won by five or more | 3.3% | 5.9% |
| 40 shots to under 20 | 0.2% | |

The club with the best skaters, 300 games a pair; "run-and-gun" is Max's kind of set-up. In brackets the same with everything on but the three rules below.
Quick sim: 3000 games.

| | shots | wins | by five or more | quick sim: shots, wins, by five |
|---|---|---|---|---|
| v an average club | 53.1% | 66% (61) | 5.7% (5.7) | 52.7%, 61%, 4.9% |
| v the worst | 56.9% | 73% (74) | 11.7% (9.3) | 55.8%, 75%, 9.0% |
| run-and-gun v average | 55.8% | 68% (74) | 9.7% (11.7) | 52.6%, 64%, 6.0% |
| run-and-gun v the worst | 59.2% | 80% (88) | 17.7% (24) | 55.7%, 77%, 10.9% |

Wins are good to 5 points, five or more to 4. Power play against each kill, 160 games each: passive box 23.4%, diamond 22.6%, aggressive 26.1% (± 2.6; about 1050 power plays each)

Simulated seasons without parity (6 seasons, two leagues): spread of points 16.4 (13.2 to 18.5; with parity 14.9), NHL 15.5 (12.6 to 20.0); goals 3.10, shots 31.6.

### Why a good club ran over people

- **The same edge paid twice.** The matchup table (docs/COUNTERS.md, `forecheckPunishesD`) made every cycle chance of a club that sends two men in up to
  25% better, against any ordinary defence, on top of the pucks those two men win on the ice here. `FORECHECK_ONCE`: the watched game keeps the
  loose-puck part and drops the cycle part. Of best against worst with run-and-gun, wins by five or more fell from 25 to 18% by that alone.
- **A breakaway was worth nothing** (7% scored). `ALONE`: a man really alone finishes as such, less with a man on his back; for both clubs, times his
  own finish and the goalie's. Now about 14% of all breakaways (1.16 a game, both clubs); the clean ones are not counted apart yet. No source for the target: neither the season files nor the 204 games mark breakaways or
  penalty shots. `finishK` went from 1.0 to 0.89 to pay for it.
- **Attacking with everybody costs something.** `ALL_IN`: a coach who pinches hard has his defence deeper and slower back. Run-and-gun gives about 2
  breakaways a game (both clubs), an ordinary pair 1.1. The system and the slider together count for `max` at most. `lateS` 1.8 is the
  limit: with every slider at full both clubs score 4.31 (limit 4.5).

### System matchups still count, once

Equal clubs, the first one's shot share and wins. Watched with the table, watched without it (300 games each, ± 6 on the wins), quick sim (3000, ± 2).

| | watched | watched, table off | quick sim |
|---|---|---|---|
| speed v hard forecheck (should suit) | 55.1%, 67% | 55.8%, 61% | 49.9%, 53% |
| speed v trap (should not) | 56.3%, 55% | 55.2%, 58% | 50.3%, 46% |
| possession v trap (should suit) | 52.3%, 61% | 51.4%, 50% | 49.9%, 54% |
| hard forecheck v possession | 48.9%, 41% | | 50.0%, 52% |

The table moves all three the right way; only possession v trap is outside the noise by itself. (Watched: one build before the last, finish 0.92.) But speed-transition beats even the trap in a watched game and loses to it in the quick sim: on the ice the
speed game itself is too good (and the hard forecheck too weak). Known, not changed here.


### Bounds whose centre moved (width as before)

`targets.json` shots 30.025 to 28.3 and goals 3.067 to 3.01 a team: `agentSim.test.ts` (shots 20%, goals 25%), `flow.measure.test.ts`,
`full/calibration.test.ts` (20%), the watched half of `full/tacticsRobust.test.ts`. The old director engine is built on the 60 sampled games (its blocks
and shots must come from the same games), so it reads `SAMPLE_RATES`, and its half of `tacticsRobust` keeps the bound it had. `leagueParity.test.ts` tests the option
at 0.3 explicitly. 

Bounds unchanged, more games: `foulCost.test.ts` 24 for 6 (13 fouls were the whole sample; 0.94 over 60 games) and the watched half of `tacticsRobust` 64 for 16.
`slotLook.test.ts`: its old-play half also turns `HIGH_KEEP` off. `emptyNet.test.ts`: the games are 4600-4623, the lane test is out until a few hundred games decide it (`EN_LAST` off).

### Known gaps

- Shots 30 a team (28.3); the surplus is from 20 to 40 ft. Few blocks 30 to 45 ft out (1.6, NHL 4.2). Counters 0.8 (1.16). Power play 18% (21).
- Best against worst with run-and-gun: five or more in 17.7% (16.2 in another 480 games); the aim is 12.
- First after this set: the power play (18% on a schedule, 23 to 26% with the systems of the kill test; why they differ is not known), and speed v trap (watched 55%
  wins, quick 46%: a trap should slow a rush team, so probably the watched game is wrong).
- The defender on the carrier sits behind him: `STAY_ON.sideFt` is the next step.

## Nobody in the box is on the ice (29 December)

The engine changed the men at a whistle only when their NUMBER changed. A third penalty at three against five, and any penalty in three-on-three
overtime, takes nobody off by count, so the man just called stayed out for the draw (seen on film: he won it). At a stoppage a side with a boxed man
still out there now changes (agentSim `boxedOut`, `syncStrength`, `deploySide`). In the code since the first agent engine (27 September). `box.test.ts`
plays the two known games and 40 more; 600 games by hand gave none. Open: a third minor still runs at once beside the other two (in the real rule it
waits until the first is over).

## Dekes go at a man who is open to one (29 December)

Max: "for players trying to deke defenseman they should try to deke when defender is exposed". `deke.ts`: `openingOf` reads from the bodies alone how
open a defender is and to which side (his stick just missed: `jab`; flat-footed; skating across; turned; on the wrong side; too close), `OPEN_DEKE` holds the
rule, `moveOnMan` and `moveOnGoalie` (for anyone alone against a goalie, a shootout too) choose the move. The carrier notices with vision and offensive
sense, a defender with positioning and sense is less open than he looks, a second man behind him cuts the wish, and he waits until the man is about half a
second away. A set man is tried only by the best hands now and then. A beaten man loses his backward speed (`bite`); a lost move always catches
the mates going the other way (`lostS`), whoever gets the steal. The power play's set-up stays out of it. Signals on the `deke` event: `open`, `exit`, `durS`.

Before: about 72 dekes a game, 28% at an open man, 57% won there and 58% against a set one. Removing dekes on skaters altogether gave as many goals
as the new rule (6.17 against 6.1 a game, old 5.44; 100 games): the old rule threw pucks away. Schedule, 240 games, old then new: goals a team 2.92, 3.06
(+-0.08; target 3.01), power play 21.2%, 21.1%, five goals or more 2.1%, 0.8%. Best with run-and-gun against worst: wins 83%, 80%, five or more
11.7%, 12.5%.
