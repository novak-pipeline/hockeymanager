# Defending and delayed calls (job 11): handoff

Branch `job11-defence`. From Max's recorded notes of 2026-12-25, part B of `MAX-REEL-1225.md`, plus the delayed call. Nothing pushed.
Counts: 30 games, generated league 99, seeds 810000-810029, both teams a game unless it says a team. "Before" is `ad18fa65`.

## What changed
| | Rule now | Where | Before | After |
|---|---|---|---|---|
| B4 | Nobody carries the puck into his own crease or goal mouth. His line goes round the front of the paint; a man who picks a puck up in there comes straight out. Behind his own net stays legal. | `rink.ts` `creasePush`, `routeRoundCrease`; `agentSim.ts` `OWN_CREASE` | 7.5 carried in, 1.9 in the goal mouth | 0 and 0 (1.4 pucks found in the crease and brought out) |
| B2 | Own-zone draw as Max drew it: one D behind the centre, the other on their inside winger, a forward in the slot beside him who goes to the point, nobody at the far post. Mirrored at the other dot; each winger and D on his own side of the ice. | `faceoff.ts` `faceoffLineup`, `agentSim.ts` `faceoffSpots` | D at the far post | tested at both dots, both sides, 2F2D, 1F2D, 3F1D, 3F2D |
| B1 | The man on the carrier uses his stick: poke, lift or whack (`PokeCheckEvent.move`). A miss is now and then a trip, a hook or a slash. | `agentSim.ts` `STICKS` | 153 tries, 37 won | 295 tries, 32 won |
| B3 | One man goes. On a rush the D beside the carrier takes him and the backchecker goes to the middle; spare men stay 13 ft off, a D without a man holds the near post. | `brain.ts` `ONE_GOES` | see below | see below |
| Calls | Play goes on until the offenders control the puck; a loose puck stops nothing. The other goalie leaves for a sixth skater. A goal meanwhile wipes out the minor; on a power play it ends the one being served and the new one is called. | `agentSim.ts` `DELAYED_CALL`, `callPenalty`, `updatePull`, `resolveShot` | (same build, `DELAYED_CALL.on = false`) 4.4 delayed, 2.7 of 6.6 fouls on a man whistled at once | 6.0 delayed, 1.0 of 6.3 at once, about 4 goalies pulled, 0.10 goals |

B3, against the same build with `ONE_GOES.on = false`: a second man within 10 ft of the carrier in our end with nobody of his own there 38.3 s a game -> 30.5 s;
carriers with two men along with them for 1.25 s or more 12.7 -> 11.6 (that last one is inside the spread).

Calibration set, a team-game, before -> after: goals 3.02 -> 3.12, shots on goal 31.9 -> 32.3, attempts 65.6 -> 66.1, hits 26.4 -> 26.5, penalties 3.78 -> 3.72,
PP% 19.2 -> 20.5; slot looks 68.9 -> 72.1 and takeaways 20.7 -> 19.4 a game. All inside the spread of 30 games (goals +/-0.4).
Trips 0.52, slashes 0.27, hooks 0.25 a team-game (NHL 0.70, 0.31, 0.42).

## Good to know
- Switches for a before/after: `OWN_CREASE.on`, `STICKS.on`, `ONE_GOES.on`, `DELAYED_CALL.on` / `.pull`. The faceoff has none.
- Measure: `defending.measure.test.ts` (`DF=1`, `DF_SET=TABLE.key=v`, `DF_LIST` writes each case with its time). Rows for sticks and delayed calls are the last ones of `realism.measure.test.ts`.
- The picture has no line-up of its own: it takes the engine's spots and calls a man a wing when he is within 22 ft of the dot and 6 ft of its line (`rink3dRenderer.ts`).
  The slot forward stands 6.5 ft off that line on purpose, so he is drawn as a man behind, not pulled onto the hash marks.
- After a lost draw in his own end a forward is the nearest man to their point men in all but about 1 in 80 cases, on average about 30 ft off 2.5 s after the drop: he goes, he is not there yet.
- No public NHL number exists for pokes or stick checks a game. The success share is ours.

## Open
- Boarding is 1.6 a game here, more than any other call; it comes from the hits, not from the sticks.
- Lift and whack are drawn as a poke until job 3 has clips for them.

# Men left alone in front of our net

Branch `job11-house`, on job 10's `e05f0a36` (its attack work, not for merging on its own) plus `job11-defence`. Same 30 games.
Table `HOUSE` in `brain.ts`; `HOUSE.on = false` is the before.

At even strength, puck in our end: their men in the house, or on their way there, worst chance first, each get the nearest man of ours who sees it. A man
who has the point lets him go for it: most in the collapse, less in the zone, least man-to-man. (Any readier in the zone, or the
collapse reaching out for the high man, and the systems read alike: VT15 failed on it.) Behind his man he turns and skates instead of backing in.
After we win it in our own end the defenceman stays with his man for 1.6 s. Who sees it, and when, goes by anticipation, positioning, defensive sense and tired legs.

| a team-game unless said | before | after | NHL |
|---|---|---|---|
| their men in the box, puck in our end: share of the time nobody is within 9 ft | 42% | 20% | |
| shots from the slot, not blocked | 26.6 | 21.4 | 12.3 |
| in close but wide / 30-55 ft / 55 ft and out | 6.9 / 17.1 / 4.7 | 5.4 / 16.0 / 5.4 | 8.3 / 16.1 / 7.4 |
| open in the box with the puck, a game | 181 | 145 | |
| goals / shots on goal / attempts | 4.0 / 36.6 / 76.9 | 3.7 / 32.7 / 67.9 | 3.07 / 30.0 / |
| offsides / faceoffs, a game | 2.9 / 60.2 | 2.8 / 58.1 | 4.35 / 55 |
| penalties | 4.30 | 3.67 | 3.70 |
| power play | 26.8% | 28.7% | |

The slot shots do NOT reach the NHL's number, and marking will not take them there:
- Everybody noticing at once, from anywhere, and staying tighter: 24.0. No better. (This and the next line with slightly different house settings.)
- The same coverage with job 10's new attack switched off: 17.8.
- A half-wall feed is aimed at open ice the receiver is skating to: he covers 24 ft (median, 135 of them) before he shoots, and half of them start above the circles.
  That is why feeds to a man with 9 ft around the aim point only went from 84% to 81% although the men themselves are covered.
- The power play has 5.4 of the 21.4. The kill's coverage is not touched.
- 5.8 come within 4 s of the puck crossing our line, 6.4 within 4 s of a puck won or won back in our end.
- A stick lift on the man who gets it in front of the net was tried and taken out: no clear gain at a believable rate.

Where slot shots come from: `slotShots.measure.test.ts` (`SS=1`), by strength, time since the line, source and the nearest defender.
