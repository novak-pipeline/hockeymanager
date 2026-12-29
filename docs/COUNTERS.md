# Counters, system fit and postgame truth

Owner, 2026-12-20: "how much does coach scheme and player type effect outcome outside of just player
ability. like can a team beat another just by countering it even if they're worse players on paper.
and if so can we make the interviews afterwards reflect what ACTUALLY went right or wrong not just
generic coach filler" and "the fun in football manager is having a 2 1/2 star player be a better fit
than 3+ star because they fit the style and may be good at one thing that is valuable to the team".

This note answers the first question with measurements, then records the three things built on it:
a counter layer both sims read, individual system fit, and a postgame read built from what happened.

Code: `src/engine/league/counters.ts` (rules, pregame scouting read, coach's reply),
`src/engine/league/systemFit.ts` (individual fit), `src/engine/story/gameWhy.ts` (postgame truth).
Harness: `src/engine/audit/counterAudit.harness.test.ts` + `counterLab.ts` (gated, `COUNTER_AUDIT=1`).

## 1. Method

Mirror rinks (the lever audit's method, `leverLab.mirrorRink`): one generated roster copied onto both
benches, so the only difference is what the test changes. Each cell is system X (side A) against
system Y (side B), home ice alternating, fixed seeds, result as goal difference turned into points
over 82 games (gd x 82 x 2 / 6). Two arms:

- **Equal talent.** Every pair. The matrix splits into a per-system *strength* (row mean: a system
  that beats everyone) and a *residual* (what is left: X beats Y more than X's and Y's strengths
  say). The residual is the counter.
- **Half-star gap.** Side B 6 raw points weaker on every attribute (about half a star). For each
  system the stronger side plays, the weaker side tries all seven; "share of gap closed" is how
  much of the talent gap its best reply takes back.

Quick sim: 2 rosters x 2000 games per cell (4000), 95% CI about ±2 points. Agent engine (watched
games): 1 roster x 60 games per cell, five systems, CI about ±18 points; it costs ~6 s a game.

## 2. Before: does any counter exist today?

**Quick sim (the Continue path, every AI game and most of yours): none.** The quick sim read no
system at all except the coach-fit edge and line matching. Trap against speed was byte-identical to
mirror against mirror (50-game probe; then the full matrix showed every cell equal to the null).
Systems were a label in the quick sim.

**Agent engine (watched games): big system strength, no measurable counter.** Equal talent, 60 games
a cell (points per 82 for the row system, 95% CI):

| A vs B | points | CI | shots A-B per game |
|---|---|---|---|
| null (mirror) | +13.7 | -5.1 .. 32.4 | |
| Trap vs Heavy Forecheck | -72.4 | -87.8 .. -57.1 | -23.9 |
| Trap vs Speed | -94.8 | -117.8 .. -71.7 | -34.8 |
| Trap vs Cycle | -70.2 | -88.8 .. -51.6 | -27.0 |
| Trap vs Shell | -8.2 | -27.0 .. 10.6 | +0.6 |
| Forecheck vs Speed | -28.7 | -45.7 .. -11.7 | -11.4 |
| Forecheck vs Cycle | +11.4 | -6.2 .. 29.0 | -0.8 |
| Forecheck vs Shell | +57.4 | 40.8 .. 74.0 | +20.5 |
| Speed vs Cycle | +30.1 | 12.1 .. 48.1 | +11.8 |
| Speed vs Shell | +80.6 | 65.8 .. 95.5 | +30.3 |
| Cycle vs Shell | +72.4 | 55.5 .. 89.3 | +23.2 |

Strength (row means): Speed +46.8, Forecheck +22.5, Cycle +20.2, Shell -40.4, Trap -49.1.
Residual RMS **5.7 points** against a cell RMS of 60.1, and every residual sits inside its CI. The
watched engine has a strong pecking order (the two passive systems are shot out of the building,
-24 to -35 shots a game) and no rock-paper-scissors. Which channel: shot *volume*. The passive
systems give up the puck and the zone; nothing about who they play changes that.

So: no, a worse team could not beat a better one by countering it. In the quick sim nothing moved; in
the agent engine the only lever was "do not play a passive system", whoever the opponent.

## 3. The counter layer

Seven readable rules (`counters.ts`), each a hockey truth with a winner, a channel and a size scaled
by the players on both benches:

| rule | fires when | what it moves |
|---|---|---|
| trapBluntsRush | defence plays a 1-3-1 / 1-4 and the attack is a rush team | rush chances down (one-timers half as much); stronger with good positioning |
| stretchBeatsPinch | rush team against a 2-1-2 that pinches hard | rush chances up; stronger with passers and speed |
| forecheckPunishesD | hard 2-1-2 forecheck against slow or poor-passing D, or a team that breaks out with control | loose-puck (scramble) chances up, cycle a little (quick sim only: the watched game plays the forecheck itself, `FORECHECK_ONCE`) |
| cycleBeatsMan | man-to-man D-zone against a cycle team | cycle chances up; stronger with puck protection |
| possessionBeatsTrap | trap against a possession team | cycle chances up |
| dumpChaseBeatsTrap | trap against a dump-and-chase forecheck | scramble chances up; stronger with work rate |
| collapseConcedesPoint | collapsing D-zone | point shots up if they have a shot from the point, the slot a little quieter |

The output is a multiplier per shot origin (rush, cycle, point, rebound, one-timer, scramble) on the
attacking side's chance quality, at even strength only (never the power play, the kill, 3-on-3 or an
empty net). Every origin stays inside 0.5–1.6 however many rules stack. Both sims read the same
multipliers: the agent engine on its own origin tags, the quick sim on an origin drawn from the
shooting side's system mix (`ORIGIN_MIX`, off a hash, so no Rng draw moves).

### After: quick sim, equal talent (4000 games a cell)

Null +0.5 (CI -1.5 .. 2.4). Residual RMS **4.1** (was 0), cell RMS 4.7. The biggest cells:

| A vs B | points | CI |
|---|---|---|
| Trap vs Speed | +7.6 | 5.7 .. 9.6 |
| Trap vs Run-and-Gun | +7.4 | 5.4 .. 9.4 |
| Speed vs Run-and-Gun | +6.6 | 4.5 .. 8.6 |
| Cycle vs Shell | +6.6 | 4.5 .. 8.6 |
| Forecheck vs Shell | +6.0 | 3.9 .. 8.0 |
| Forecheck vs Speed | -6.1 | -8.2 .. -4.1 |
| Speed vs Shell | -6.3 | -8.3 .. -4.3 |
| Trap vs Cycle | -6.1 | -8.1 .. -4.0 |
| Trap vs Forecheck | -5.2 | -7.2 .. -3.2 |

A loop, not a ladder: the trap beats the rush teams, the cycle and the forecheck beat the trap, the
rush teams beat the forecheck's pinch. Strength spread stays small (-2.9 .. +2.3): no system is
simply better in the quick sim.

### After: quick sim, half-star gap (4000 games a cell)

A 6-raw-point gap is worth about 32 points over 82 games when both play the same system.

| stronger side plays | best reply for the weaker side | gap left | share closed | worst reply |
|---|---|---|---|---|
| Run-and-Gun | Trap | 28.8 of 39.9 | 28% | Forecheck 42.4 |
| Speed | Trap | 24.7 of 31.8 | 22% | Run-and-Gun 40.1 |
| Shell | Cycle | 28.2 of 34.4 | 18% | Speed 37.8 |
| Trap | Forecheck | 27.7 of 31.8 | 13% | Run-and-Gun 39.9 |
| Forecheck | Speed | 32.8 of 36.0 | 9% | Shell 40.7 |
| Two-Way | Forecheck | 29.3 of 31.8 | 8% | Shell 34.2 |
| Cycle | Forecheck | 31.9 of 33.8 | 6% | Trap 41.2 |

A well-chosen reply takes back up to a quarter of a half-star gap; the wrong one hands back as much
again. The better team still wins the series of games: countering narrows a gap, it never erases it.

### After: agent engine (60 games a cell, same seeds as before)

| A vs B | before | after | change |
|---|---|---|---|
| Trap vs Speed | -94.8 | -78.4 | +16.4 (trap blunts the rush) |
| Trap vs Cycle | -70.2 | -83.8 | -13.6 (the cycle beats the trap) |
| Trap vs Forecheck | -72.4 | -81.1 | -8.7 (dump-and-chase beats the trap) |
| Forecheck vs Cycle | +11.4 | +26.4 | +15.0 (the forecheck hunts a controlled breakout) |
| Forecheck vs Speed | -28.7 | -28.2 | +0.5 |
| Speed vs Cycle | +30.1 | +33.3 | +3.2 |
| Forecheck vs Shell | +57.4 | +60.6 | +3.2 |
| Speed vs Shell | +80.6 | +73.3 | -7.3 |
| Cycle vs Shell | +72.4 | +72.0 | -0.4 |
| Trap vs Shell | -8.2 | -9.6 | -1.4 |

Residual RMS **11.5** (was 5.7); each cell's CI is still about ±18, so single cells are noisy, but every
cell a rule touches moved the way the rule says. The watched engine's pecking order is untouched
(strength: Speed +42.6, Forecheck +28.0, Cycle +19.2, Shell -39.3, Trap -50.6): the counters are a
real layer on top, not a cure for the passive systems being out-shot by 24–35 a game there. That
imbalance is the agent engine's own and is listed as open in §6.

### Watched-engine balance: the trap and the shell (2026-12-21, WORK-QUEUE 0b2)

The agent engine read the passive coaches' low tempo and low puck pressure as low effort, and their
1-3-1 / 1-4 as men standing still: the trap gave up more carried entries than a 1-2-2 (71 a game to
58) and the shell flipped 60% of its breakouts back to them unpressured. The fix is in
`src/engine/agent` only (quick sim, playbook data and counter rules untouched):

- `PASSIVE_PLAY` (brain.ts): tempo sets a carrier's speed only up the ice with time (40% of the
  slider's swing; under pressure or breaking out he skates at least at neutral pace); in our own end
  every coach closes the carrier at least at 0.5 pressure; the rim breakout is the chip under a
  forechecker, not the default with time.
- `TRAP_SPRING` + `TRAP_131` (brain.ts, systems.ts): the 1-3-1 is a real shape (three across the
  neutral zone, two D at our blue line); the nearest of the three jumps a carrier reaching them, the
  wide men take the outlet on their side, the D stands him up at the line, and a trap that has just
  lost it in their end hunts it for 1.5 s before falling back. The shell's 1-4 does the same from
  our side of centre.
- `TRAP_READ`: a carrier facing a set trap (three of theirs between him and their line) chips it in
  more and carries less.
- `SYSTEM_BLOCK`: at even strength the collapse (x1.3) and the trap (x1.2) get in front of more
  shots; the kill keeps its own.

Each system against the neutral two-way coach, agent engine, equal talent, 120 games (2 rosters x 60,
mirrored, paired seeds). Points are an 82-game pace from goal difference; the CI is 95%.

| system vs Two-Way | before pts | before CI | before shots for-against | after pts | after CI | after shots for-against |
|---|---|---|---|---|---|---|
| Trap | -61.5 | -73.8 .. -49.2 | 19.7-45.3 | **-28.7** | -40.0 .. -17.4 | 27.5-36.7 |
| Shell | -58.8 | -70.2 .. -47.4 | 18.3-42.3 | **-37.1** | -49.0 .. -25.3 | 22.9-37.3 |
| Forecheck | -2.5 | -16.6 .. 11.6 | 34.2-34.3 | +0.2 | -13.1 .. 13.5 | 34.1-34.3 |
| Speed | +25.3 | 11.1 .. 39.5 | 41.9-31.3 | +9.8 | -4.0 .. 23.6 | 36.6-33.3 |
| Cycle | +13.2 | 0.2 .. 26.2 | 33.7-33.7 | +8.9 | -3.5 .. 21.3 | 33.8-33.3 |
| Run-and-Gun | +18.9 | 6.7 .. 31.1 | 36.4-31.0 | +9.1 | -3.8 .. 22.0 | 36.9-29.0 |
| Two-Way (null) | -5.7 | -18.3 .. 6.9 | 34.4-34.5 | -0.2 | -12.7 .. 12.3 | - |

Before: the spread from best to worst was 87 points; after, 46. The gap is halved, not closed: the
trap is still out-shot by 9 a game and the shell by 14, and both still lose about 30 points a season
to everyone except each other. The identities hold: the trap and the shell still take the fewest shots of the seven, and the
shell's games stay the lowest-scoring (2.7-3.1 goals per team-game).

#### Second pass (2026-12-23): the counter-attack

Re-measured first, since the slot rule had moved the engine: trap -18.2 +/-12.6 and shell -23.2 +/-11.0 on the
old seeds. What was missing was the pay-off a passive team sits back for. Three changes, all in
`src/engine/agent/brain.ts`, even strength only:

- `PASSIVE_COUNTER`: for 12 s after a 1-3-1 or 1-4 side wins the puck, the carrier skates it or moves it
  instead of dumping it straight back, and the wingers take the stretch lanes. It ends the moment the play
  turns back: he then regroups through the D as his coach has it.
- `PASSIVE_PLAY.rimPressure` 0.2 -> 0.45: the shell rims it out only with a forechecker really on the man.
- `SYSTEM_BLOCK` 1.3 / 1.2 -> 1.6 / 1.5 (shell / trap).

Held-out seeds (league 77, rosters 2, 7 and 11, seeds 5200000+; 180 games a row, none used to choose a
setting), against the equal two-way club:

| | pts / 82 before | after | shots before | after | xG gap before | after |
|---|---|---|---|---|---|---|
| Trap | -26.0 +/-10.0 | **-13.1 +/-9.4** | 26.3-37.1 | 28.8-34.6 | -2.11 | -1.18 |
| Shell | -27.8 +/-9.4 | **-7.7 +/-9.8** | 23.9-36.8 | 25.6-33.7 | -1.98 | -1.07 |

The chance gap is nearly halved for both. **The trap is not level**; the shell's interval reaches zero, but it
is still out-chanced by a goal a game. The trap's points gain (13) is about the size of the noise in 180
games; its xG gain is well outside it. These seeds were read three times on the way (trap -24.9, then -16.7
with the block factor, then -13.1 with the regroup rule), so treat the points as good to about 10.

After the hard clear (4c2, docs/SLOT-LOOKS.md), same seeds: trap -12.8 +/-9.5, shell -7.3 +/-10.2.

Identity: against the same club and seeds (120 games each) the others take 33.0 (Forecheck), 33.3 (Cycle),
35.7 (Speed) and 36.7 (Run-and-Gun) shots, so the shell and the trap still take the fewest. Trap games
run 2.88 goals, 31.7 shots and .909 a team; shell games 2.72, 29.7 and .907. The trap still regroups through
its D (136 clips in 20 games, 169 before; a first version of the counter cut that to 27 and was fixed).

Tried and left out: hunting a lost puck for 2.5-3.5 s instead of 1.5 (`TRAP_SPRING.retrieveS`) read level on
points, but the trap then showed its 1-3-1 in only 25 of 56 forechecks and failed the VT15 legibility test:
it was winning by not being a trap. Waiting longer for a shot, more pressure in our own end and dropping
the dump-in habit did nothing.

The full matrix below predates this pass; only the two-way pairings were re-run.

Full matrix after (agent engine, equal talent, 120 games a cell, `COUNTER_AGENT_GAMES=60
COUNTER_ROSTERS=2`; null -0.2, CI -12.7 .. 12.3):

| A vs B | points | CI | shots A-B | xG A-B | goals / team game |
|---|---|---|---|---|---|
| Trap vs Forecheck | -27.6 | -40.4 .. -14.7 | 25.6-36.1 | -2.63 | 3.22 |
| Trap vs Speed | -19.8 | -32.1 .. -7.5 | 25.7-40.1 | -2.03 | 3.23 |
| Trap vs Cycle | -24.6 | -37.0 .. -12.2 | 25.8-36.5 | -2.69 | 3.22 |
| Trap vs Two-Way | -28.7 | -40.0 .. -17.4 | 27.5-36.7 | -1.72 | 3.28 |
| Trap vs Run-and-Gun | -34.2 | -46.7 .. -21.7 | 22.6-41.0 | -2.93 | 3.24 |
| Trap vs Shell | +7.7 | -4.5 .. 20.0 | 28.8-25.7 | +0.27 | 2.69 |
| Forecheck vs Speed | -3.0 | -15.9 .. 10.0 | 32.8-35.0 | -0.68 | 3.45 |
| Forecheck vs Cycle | +2.1 | -11.1 .. 15.2 | 33.6-32.9 | +0.17 | 3.31 |
| Forecheck vs Two-Way | +0.2 | -13.1 .. 13.5 | 34.1-34.3 | +0.36 | 3.50 |
| Forecheck vs Run-and-Gun | -15.5 | -30.8 .. -0.1 | 30.9-37.1 | -1.07 | 3.93 |
| Forecheck vs Shell | +41.2 | 29.0 .. 53.5 | 35.4-23.5 | +2.13 | 3.00 |
| Speed vs Cycle | +7.1 | -7.3 .. 21.4 | 36.6-33.2 | +0.40 | 3.47 |
| Speed vs Two-Way | +9.8 | -4.0 .. 23.6 | 36.6-33.3 | +0.65 | 3.64 |
| Speed vs Run-and-Gun | -6.1 | -19.5 .. 7.2 | 32.4-37.1 | -0.37 | 3.69 |
| Speed vs Shell | +40.3 | 29.2 .. 51.4 | 38.2-22.9 | +1.85 | 3.02 |
| Cycle vs Two-Way | +8.9 | -3.5 .. 21.3 | 33.8-33.3 | +0.50 | 3.20 |
| Cycle vs Run-and-Gun | -6.1 | -19.3 .. 7.0 | 30.9-36.1 | -0.70 | 3.62 |
| Cycle vs Shell | +40.3 | 28.1 .. 52.5 | 35.3-23.8 | +2.17 | 3.10 |
| Two-Way vs Run-and-Gun | -9.1 | -22.0 .. 3.8 | 29.0-36.9 | -1.49 | 3.43 |
| Two-Way vs Shell | +37.1 | 25.3 .. 49.0 | 37.3-22.9 | +1.95 | 2.95 |
| Run-and-Gun vs Shell | +50.3 | 39.1 .. 61.6 | 38.2-20.7 | +2.28 | 2.76 |

Strength (points vs the field): Run-and-Gun +17.3, Speed +10.6, Cycle +8.4, Forecheck +7.5, Two-Way
+5.4, Trap -18.2, Shell -31.0 (was Speed +42.6 ... Trap -50.6 on the 5-system table above). Residual
RMS 3.8. The counter rules still point the right way on top of that: the trap does best against
speed (+9 over what strength alone predicts), dump-and-chase still beats the trap (-2) and the
forecheck still edges the cycle (+3); trap vs cycle reads level (+2), within noise of 120 games.

Calibration: the agent band test's league (generated, default coach tactics) does not run a trap or
a shell, and its rates are unchanged to two decimals (goals 2.94, shots 31.2, hits 27.0, penalties
3.96, faceoffs 25.9, blocks 21.7 per team-game, all inside the unchanged bands). Across the matrix
(every system) goals average 3.28 and shots 32.1 per team-game.

### League totals

Every club on a system, two round robins (1984 games), quick sim:

| | goals / team game | shots / team game | home win % | past regulation |
|---|---|---|---|---|
| no systems | 3.06 | 30.76 | 53.8 | 22.6% |
| counters | 3.11 | 30.79 | 53.7 | 22.0% |
| counters + individual fit | 3.13 | 30.69 | 54.6 | 21.6% |

About +2% goals, shots flat: inside every calibration band (the calibration tests were rerun, §7).

### The GM's lever: a word with the coach

No sliders. The match-day frame shows "The matchup": their system and forecheck, ours, a lean (edge
us / even / edge them), one line per rule that fires ("Their trap clogs the neutral zone. Our rush
game will find less room."), and, when there is a real one, the coach's one-game reply ("Coach would
go 1-3-1 Neutral-Zone Trap. Sit in the neutral zone and their speed has nowhere to go." with an
**Ask the coach** button). It goes through `suggestToCoach('counter:<system>')`, which sets
`team.gamePlan = { vs, system }`. Both sims play that system for that game only (`systemTonight`);
the plan clears after the game. "Play our own game" drops it.

## 4. Individual system fit

Each system rewards a handful of skills, forwards and defence apart (`SYSTEM_SKILLS`): a heavy
forecheck wants speed, checking, work rate and stamina up front; a speed game wants legs, a first step,
hands and hockey sense, and D who hit the long outlet; a trap wants positioning, stick work, defensive
reads and discipline. A player's *specialty* is how far those skills sit above his own all-round
level. At 12 raw points over he is a full specialist. The sims read it as a multiplier on his skill
composites, composed in the career resolver after the role layer (both sims see it):

- Up to +5% (trap, shell) to +21% (speed) for a full specialist. The bonus is biggest where the
  system's skills are ones the composite ratings barely see (legs, a first step) and smallest where
  they are already priced in (a trap's skills ARE his defensive rating).
- Down to -5% for a man whose skills fight the system.
- Goalies and players with no system: untouched.

### A lineup built for the trap or the shell (2026-12-23)

Max: a small cost for playing the trap is fine for an ordinary team, but one built for it should do well. Bigger
individual bonuses would let a weak specialist pass a clearly better man, so this part belongs to the team
(`lineupBuilt`, `BUILT_BONUS` 0.06): when the dressed skaters suit the system on average, every one of them plays up.
Points over 82 games against the same club on the two-way system (`builtRoster.harness.test.ts`; same ratings, only the
kind of player differs):

| | Quick sim, built | Quick sim, ordinary | Watched engine, built | Watched engine, ordinary |
|---|---|---|---|---|
| Trap | +12 to +21 (3 clubs) | 0 to -2 | +1 | -9 |
| Shell | +10 to +17 | -1 to -5 | 0 | -4 |

The quick-sim ranges are the 0.05 runs; 0.07 gave about 4 more. The watched numbers are at 0.06, 120 games a cell, about
±12, so they show the direction, not the size. The Tactics bar says how built the lineup is.

### Proof (paired seeds, quick sim, fit applied, A's second-line left wing, 4000 games)

The 3-star generalist is 64, the 2.5-star specialist 60, the 2-star specialist 54 (displayed rating),
all built from the same generated forward. Goal difference per game for side A, specialist minus
generalist:

| system | 2.5★ specialist in his system | 2.5★ specialist in another | 2★ specialist in his system |
|---|---|---|---|
| Heavy Forecheck | +0.035 ± 0.012 | -0.027 ± 0.012 (trap) | -0.031 ± 0.015 |
| Speed & Transition | +0.031 ± 0.013 | -0.041 ± 0.016 (trap) | -0.056 ± 0.019 |
| Low-Event Trap | see §6 (rerun at the final bonus) | | |

He also out-scores the generalist in his system (forecheck 0.508 vs 0.486 points a game, speed 0.511
vs 0.487). `systemFit.test.ts` locks all of it on fixed seeds.

### Where the GM sees it

- **System Fit, one verdict** (2026-12-23, `systemFitVerdict`): the off-role cost the role layer
  charges him times this multiplier, the same two numbers both sims play, put in one word: Made for
  it (+6% or more), Good fit (+2%), Fits in, Awkward fit (-1.5%), Wrong fit (-4%). The line under it
  joins his job, his specialty and the system: "Natural Power Forward. Net-front finisher in the
  Cycle & Possession. Plays above his rating." On the profile card and, under the same label, on
  every skater of the lines board (the sentence in the tooltip); changing his role on the board
  changes it. Another club's player is read against OUR system ("Would play above his rating"), and
  only once we know what he is. No percentage or rating is printed. It replaced the card's 0-100
  number, which no sim read. `systemFitVerdict.test.ts` checks the words against the composites the
  sims get.
- Depth chart (Tactics): the specialty under his name in place of the archetype.
- Scouting Centre recommendations: "Rush threat for our system: he attacks with speed off the
  turnover. He'd play above his rating here."

## 5. Postgame truth

`gameWhy.ts` measures every user game, watched or simmed, from the event stream and the box score:
shots, expected goals and good chances (danger ≥ 0.62); special teams and the penalties behind them;
each goalie against the expected goals he faced; where the goals came from (rush, cycle, point,
loose pucks off the forecheck); and the system matchup (which rule fired and what it did on the
chances it touches: a rule that helped the attack only counts if those chances went in, one that
blunted it only if it held). Every factor is sized in goals and the biggest one that went the
winner's way is the decisive factor.

It feeds:

- **The coach's quote**: its second sentence is the decisive factor in his words (plus the system
  line when that pulled the same way), in place of the generic star/goalie tail.
- **The match report**: one sentence on what decided it after the write-up.
- **The assistant coach's read** on the postgame receipt ("What decided it"): up to three clipped,
  numbers-first lines, and both systems by name.

Three real examples and the prose-audit numbers: §6.

## 6. Results and what is left open

### Three real postgames (built app, scratch career seed 424242, St. Louis, quick sim)

| facts (box + stream) | coach (from the podium) | match report line / assistant read |
|---|---|---|
| COL 0 @ STL 7, shots 31-31. Their goalie: 7 on chances worth 3.0. Ours: 31 saves on 2.8. Our Heavy Forecheck (GM asked the coach for it, one night) vs their Cycle & Possession; forecheck-on-breakout rule fired: 19 chances, 6 goals. | "We made our chances count. Seven past Jakob Virtanen on 31 shots. Two men in on their D all night, and 6 goals came off the forecheck." | "Beat Jakob Virtanen 7 times on 31 shots, chances worth 3.0. / Gunnar Garrity: 31 saves on chances worth 2.8. / Our forecheck on their breakout: 19 chances, 6 goals." |
| EDM 4 @ STL 9, shots 35-31. Their goalie: 9 on chances worth 3.4. Cycle & Possession vs Structured Two-Way; forecheck rule: 17 chances, 6 goals. | "We made our chances count. Nine past Mason Murphy on 35 shots. We went after their breakout and it cracked. Six goals came off turnovers in their end." | "Beat Mason Murphy 9 times on 35 shots, chances worth 3.4. / Our forecheck on their breakout: 17 chances, 6 goals. / Gunnar Garrity: 4 against on chances worth 2.8." |
| VEG 2 @ STL 4, shots 35-37. Our goalie: 33 saves on chances worth 3.1. Penalties 5-7, PP goals 1-0. Forecheck rule: 17 chances, 2 goals. | "Start with Gunnar Garrity. Thirty-three saves on 35, and some of them were grade-A chances. Two men in on their D all night, and 2 goals came off the forecheck." | "Gunnar Garrity: 33 saves on chances worth 3.1. / Our forecheck on their breakout: 17 chances, 2 goals. / Penalties 5-7; power-play goals 1-0." |

(Quotes shown with the two fixes made after looking at these screens: no sentence opens on a
numeral, and the forecheck line no longer says "that's where the goals came from" when the forecheck
gave two of four.)

### Prose audit

`PA_RUN=1 PA_TAG=counters npx vitest run src/engine/story/proseAudit.harness.test.ts --no-file-parallelism -t "postgame truth"`
(82 user games, vanilla league, seed 2029), full report in `docs/autopilot/prose-audit-postgame-counters.md`:

- 386 lines, 1007 sentences, 307 distinct skeletons, repetition index 3.28.
- Every gate at zero: AI vocabulary, stock phrases, vague attribution, aphoristic closers, persona
  tics, hedges, negative parallelism, football voice, "quietly", unfilled slots, undefined/NaN, and
  "1 goals" plurals (this gate caught 33 "1 goals"-style lines in the assistant's read on the first
  run; fixed before the numbers above).
- The new pools carry no em dashes (unit test); the 47 em dashes in the run come from the existing
  match-report and turning-point lines around them.
- The most repeated skeletons are the assistant's clipped stat lines ("X: 30 saves on chances worth
  3.1."), which are meant to read like a stat sheet. The most repeated coach sentence ("We went after
  their breakout and it cracked.") shows 12 times in 82 games.

### Open

- **The watched engine's passive-system weakness: smaller, still not closed** (2026-12-23, "Second pass"
  in §3). Against the two-way coach the trap is at -13.1 and the shell at -7.7 points per 82, out-shot by 6
  and 8 a game. What is left is mostly their own attack once they have it (fewer cycle shots and point
  shots).
- **League goals +2%.** Counters and fit together move league goals per team-game from 3.06 to 3.13
  (inside the calibration band, which the gate tests hold). Worth a trim if another change pushes
  goals up.
- **Trap fit row.** The trap's fit bonus was cut to .05 after the 4000-game run showed the 2-star
  trap specialist tying the generalist; the suite test passes at 2000 paired games, but the 4000-game
  table row was not re-run at the final value.
- **Agent counter cells are noisy** at 60 games a cell (about ±18 points). A 240-game rerun would
  tighten them; it was not done to keep the PC free.
