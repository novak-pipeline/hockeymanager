# Shot height (WORK-QUEUE W, 2026-12-22)

Max: shots on goal all travelled flat on the ice. He wants top shelf, blocker side, low glove and flat along the
ice. Built in the agent engine (full fidelity); the quick sim emits no shot events, so it needs no change.

## What it does

- **A spot on the net for every shot on goal** (`ShotSpot` in `src/domain/events.ts`, named from the goalie's side,
  the catching glove on his left as the 3D rig wears it): `topGlove`, `topBlocker`, `midGlove`, `midBlocker`,
  `lowGlove`, `fiveHole`, `lowPad` (low, blocker side), `ice` (flat along the ice).
- **How it is picked** (`src/engine/agent/shotSpot.ts`). The goal-or-save call is still the calibrated finish model's,
  made at the release. Each spot has a prior share for this shot and a relative scoring weight (`beat`): a goal draws
  its spot in proportion to share x beat, a save in proportion to share x (1 - p x beat / mean). That gives every spot
  its own save % while league goals, shots and save % are untouched. The prior moves with:
  - the shooter's hands (wrist/slap shot rating): a sniper picks the top corners, a grinder hits the logo;
  - range: in tight it goes up or five-hole, from distance it stays down;
  - shot type: the slot snapshot or wrister goes upstairs, a slapper and a point shot stay low (for tips and
    rebounds), a backhand is roofed from the doorstep and low from further out, a tip goes low or five-hole;
  - screens: through traffic it stays low;
  - the goalie: down from the first save on a rebound, it goes over him; after a deke, tucked round the pad or
    through the legs; and the side of him it goes by (the existing open-net geometry) picks glove or blocker side.
- **The flight**: a real arc under gravity from the blade to the spot's height at the goalie or the goal line
  (`arcZ`), written to the frame stream's existing `puckZ`; a tip climbs off the tipper's stick. Misses get a height
  too (wide at any height, off the crossbar at the bar, over the net into the glass), and a blocked shot meets the
  blocker between his shins and his chest.
- **The save follows the height** (`SaveWith`: glove, blocker, chest, pad, stick) and feeds the rebound model: a glove
  or chest save he does not hold drops in front (the `chest` surface), a blocker steers it wide, a pad or the stick
  kicks it out. A glove save is held more often and a pad save kicked out more often (`SHOT_SPOT.freeze`, normalised
  so the league freeze rate stays where it was).
- **The stream** (additive, optional): `shot.spot`, `shot.spotZ`, `goal.spot`, `goal.spotZ`, `save.spot`,
  `save.saveWith`.
- **Words**: the commentary ticker says where it went in ("GOAL. Top shelf, glove side.") and names the save by what
  made it, held or loose; the play-by-play list tags it; the booth analyst has top-shelf, five-hole and low-shot
  lines over the replay (`src/render2d/shotSpotWords.ts`, `commentaryLibrary.ts`).
- **3D**: the puck rises (the timeline keeps it on the blade until the release, then climbs to the spot); the goalie's
  save clip is picked from the engine's save (glove save, blocker save, butterfly for chest and stick, pad save)
  instead of a hash of the shooter's distance.

## Sources (numbers only)

| Fact | Number | Source |
|---|---|---|
| 5v5 goals scored above the pads | 67% | NHL data via Dom Luszczyszyn, cited in T. Chatel, "Do goalies have a weaker side", Nov 2023, https://thibaudchatel.substack.com/p/do-goalies-have-a-weaker-side |
| 5v5 goals top glove side | 21% | same |
| 5v5 goals top blocker side | 15% | same |
| Power-play goals top glove side | 23% | same |
| Goals high and mid glove (tracked, 6,695 goals since 2017) | 23.6% | NHL.com goalie matchup series, e.g. https://www.nhl.com/news/jake-oettinger-vs-adin-hill-goalie-matchup-in-stanley-cup-3rd-round-344435308 |
| Five-hole goals mostly from shots taken straight on, rarer than in past decades | (qualitative) | same two sources |
| League shooting % / save % / shots / goals per team-game | 10.2% / .898 / 30.0 / 3.07 | `src/calibrate/targets.json` (NHL public API aggregates) |
| Rebound-shot share (shot on goal within 3 s of the previous one) | 0.067, band 0.035-0.11 | `src/calibrate/matchTargets.json` `shots.reboundShareProxy` |

No public source gives the share of SHOTS by net height or a save % by height (NHL EDGE splits save % by shot
distance, not height), so the per-spot priors and save % are our design, set so the GOAL mix lands on the public
numbers above while the league save % stays on target.

## Measured (2026-12-22)

`SPOT_MEASURE=1 SPOT_GAMES=96 npx vitest run src/engine/agent/shotSpot.measure.test.ts` (the same league, seed 99, and
game seeds 5000+ as the agentSim NHL-band gate; `SPOT_OFF=1` runs the engine as it was before: flat shots, the old
save surfaces and freeze rate, bit-for-bit the pre-change numbers).

### League totals, before / after

| | before (flat) | after | NHL target / band |
|---|---|---|---|
| goals per team-game | 2.94 | 2.99 | 3.07 (gate band +-25%) |
| shots on goal per team-game | 31.2 | 30.7 | 30.0 (gate band +-20%) |
| shooting % | 9.4% | 9.7% | 10.2% |
| save % (no empty net) | .910 | .906 | .898 |
| missed per team-game | 25.3 | 25.7 | gate: > 6 |
| blocked per team-game | 21.7 | 20.5 | gate: > half of target |
| rebound-shot share (shot within 3 s of the last) | 0.091 | 0.084 | 0.067, band 0.035-0.11 |
| freeze share of saves | 0.281 | 0.285 | (held, by design) |
| rebound surfaces pad / blocker / chest | 2402 / 919 / 582 | 2421 / 721 / 660 | (shares held) |
| frames with the puck off the ice | 55,512 | 77,187 | |

Goals and shots move a little because a save now ends differently (a glove save held more, a pad save kicked out
more), which changes the play after it; across the tuning runs goals read 2.99-3.13 per team-game, all inside the
gate. The goal-or-save call itself is unchanged.

### Shot spots (after)

| spot | share of shots on goal | share of goals | save % | held (frozen) share of its saves |
|---|---|---|---|---|
| top shelf, glove | 10.6% | 17.7% | .836 | 0.59 |
| top shelf, blocker | 8.0% | 15.8% | .807 | 0.12 |
| mid, glove | 11.5% | 11.8% | .899 | 0.51 |
| mid, blocker | 13.6% | 17.4% | .876 | 0.23 |
| low, glove | 8.7% | 8.7% | .903 | 0.21 |
| five-hole | 12.9% | 9.9% | .925 | 0.20 |
| low pad (blocker side) | 15.1% | 9.4% | .939 | 0.24 |
| along the ice | 19.2% | 5.4% | .973 | 0.22 |
| empty net (no spot) | 0.4% | 3.8% | - | - |

Even-strength goals above the pads: **65.9%** (NHL 5v5: 67%). Top glove **17.7%** (NHL 21%), top blocker **17.4%**
(NHL 15%). Save types: pad 52%, glove 21%, blocker 16%, stick 6%, chest 5%.

By shot type: the snapshot (inside 25 ft) goes top shelf 24% of the time, the slapper 2% (47% along the ice); a tip
goes five-hole 28%; a backhand in tight goes upstairs 27%.

### 3D (harness, `scripts/dev/render3d-harness/shot-height.mjs`, seed 7, owner models)

The drawn puck climbs from the blade to the spot: three top-shelf-glove goals reached 2.97 / 3.44 / 3.54 ft against
engine heights 3.21 (a tip: flat to the tipper's stick, then up) / 3.39 / 3.53; it leaves the ice at the release, not
before. Saves play the clip the engine names: every `topGlove` save played `g_glove_save`, `lowPad` saves the pad
save (L/R) or the butterfly; a flat `ice` shot stays on the ice (0.04 ft, the puck's half height).

### Gate samples

The VT15 special-teams gate (agentSim.test.ts, `S10_GATE.s8Rounds`) went from 12 to 36 games, bounds unchanged
(owner please check). The new save endings move the random path; on 12 games the box kill's pressure share read
0.63 (0.45 before) and the PK pressure lead 0.08 against 0.15. On 36 games: lead 0.21 with the change, 0.28 without,
both well clear, the other VT15 bounds clear too. The NHL-band gate (96 games) passed unchanged.

### Known gaps (follow-ups)

- **The glove-side lean.** Real goals go top glove more than top blocker (21% vs 15%). Here the side a goal goes by is
  the existing open-net geometry, which is close to 50/50, so the two top corners come out level (17.7 / 17.4).
  Letting shooters pick the glove side when both are open would close it; it touches the goal geometry, so it is
  left for a separate change.
- **Glove hand.** Every goalie catches left, as the 3D rig wears the glove on the left hand. Right-catching goalies
  (player handedness) would need a mirrored rig first.
- **Tactic `shotTargeting`** (`src/domain/tactics.ts`: corners / high-glove / blocker / five-hole) exists in the
  domain but nothing reads it. It could bend `spotWeights` once the UI exposes it.
- **Quick sim** emits sparse shot events with no spot; nothing shows its shots spot by spot, so it was left alone.
- **A held glove save drops the puck.** On a caught glove save the drawn puck falls from the glove to the ice over
  the next quarter second (the stream has no "in the glove" state); it should ride the glove until the whistle.
- **Goalie save animation** reaches by clip (glove save, blocker save, butterfly, pad save), not by IK to the exact
  height; a reach to the puck's spot would need an arm IK on the goalie rig.
