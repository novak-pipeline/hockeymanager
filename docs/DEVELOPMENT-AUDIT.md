# Development audit: is a player's future too easy to read?

Measured 2026-12-21 on `improve-loop` (1fc95095), the owner's complaint: *development is too
predictable from the hidden ceiling. A high-ceiling prospect almost always gets there; a low one
never surprises.* Real hockey has late bloomers, busts among top picks, players who plateau at
22, and slow-burn defencemen and goalies who arrive at 26.

**Verdict: partly.** The draft-slot table was already close to the NHL's (the scouting pass
fixed most of that), but once a player was in the league his path was close to fixed: nobody
under 29 ever lost a point in a summer, every skater from 26 to 28 changed by almost exactly
zero, everyone peaked at 25-26 whatever his position, and a man's league rank at 22 named his
rank at 27 (0.92). Development now has a per-player pace, a hidden drift, breakout and stalled
summers that lean on real levers, and prime years that move.

---

## Method

**Real NHL** (`K:/nhl-data/careers.mjs`, NHL stats API, 2005-06 to 2024-25, measurement only, no
data in the repo). Drafts 2005-2013, so every career has 12+ seasons observed. Every slot is one
pick per draft; a pick missing from the data never played and counts as a bust.
- *Regular*: 200+ NHL games. *Bust*: under 100.
- *Top*: 2+ seasons among a club's 6 forwards / 4 defencemen by ice time per game, or its
  starting goalie by games (40+ GP). *Star*: 2+ seasons as a top-32 scorer (F), top-16 ice time
  (D) or top-10 save percentage (G, 45+ GP).
- Peak age: the best two-season window (F points per game, D ice time, G save percentage) for
  careers seen at 23 or younger (G 25) and 31 or older.
- Persistence: rank correlation of a skater's ice-time percentile at 22 and at 27.

**Ours** (`src/engine/audit/devAudit.harness.test.ts`, gated `DEV_RUN=1`). The autopilot plays
14 seasons of the imported 32-club league (seed 2029, quick sim) and the fictional 16-club
league; every in-game draft is followed for 8+ seasons. Same definitions, with *ratings* in
place of ice time: top = 2+ seasons among the league's 6F/4D/1G-a-club best by overall, star =
the 1F / ½D / ⅓G-a-club best. Ice time carries coaching and injury noise that ratings don't, so
the real persistence and volatility figures are a ceiling on what ratings should show, not a
target.

`src/engine/audit/devCohort.harness.test.ts` (gated `DEVC_RUN=1`) is the seconds-long offline
companion: generated classes run through the real summer and in-season passes from 18 to 33.

Re-run:
```
DEV_RUN=1 DEV_SEASONS=14 DEV_TAG=<tag> DEV_MOD=<path to mods/nhl-ehm/database.json> \
  nice -n 15 npx vitest run src/engine/audit/devAudit.harness.test.ts --no-file-parallelism
DEV_RUN=1 DEV_VANILLA=1 ...   # the fictional league
node K:/nhl-data/careers.mjs  # the real table (outside the repo)
```
Reports: `docs/autopilot/dev-audit-{before,after}-{mod,vanilla}.md`.

## Before and after (imported league, 14 seasons) against the NHL

Draft outcomes by pick (share of picks):

| pick | regular: NHL / before / after | top-6F, top-4D, starter G | star | bust |
|---|---|---|---|---|
| 1-3 | 100 / 100 / 94% | 96 / 83 / 78% | 59 / 28 / 39% | 0 / 0 / 6% |
| 4-10 | 89 / 90 / 90% | 73 / 69 / 83% | 22 / 12 / 13% | 10 / 5 / 10% |
| 11-20 | 67 / 84 / 75% | 52 / 47 / 37% | 11 / 5 / 7% | 26 / 10 / 16% |
| 21-32 | 40 / 50 / 59% | 34 / 33 / 31% | 6 / 3 / 1% | 45 / 36 / 32% |
| 33-64 | 32 / 43 / 42% | 19 / 20 / 16% | 3 / 1 / 1% | 59 / 53 / 55% |
| 65-96 | 22 / 18 / 20% | 15 / 7 / 11% | 3 / 2 / 1% | 71 / 78 / 77% |
| 97+ | 12 / 9 / 10% | 6 / 3 / 5% | 1 / 0 / 0% | 83 / 88 / 88% |

| | NHL | before | after |
|---|---|---|---|
| Late bloomers: picks 97+ who became top-six F / top-four D / starter G | 7.1% | 2.6% | 4.8% |
| Rank corr., draft slot vs career value (picks 1-64) | 0.50 | 0.55 | 0.52 |
| Rank corr., hidden ceiling at the draft vs peak | (not observable) | 0.75 | 0.65 |
| Top-decile ceilings that fell 8+ short of it | | 43% | 48% |
| Bottom-half ceilings that beat it by 3+ | | 33% | 36% |
| Peak age F: median, IQR, share at 28+ | 26.5, 25.5-29.5, 38% | 25.5, 24.5-26.5, 1% | 26.5, 25.5-28.5, 26% |
| Peak age D | 26.5, 24.5-28.5, 35% | 25.5, 24.5-26.5, 0% | 26.5, 25.5-28.5, 32% |
| Peak age G (small samples: 15 / 23 / 27) | 28, 26-30.5, 53% | 27.5, 27.5-28.5, 43% | 28.5, 28.5-29.5, 89% |
| Rank persistence, 22 to 27 (real: ice time) | 0.56 | 0.92 | 0.86 |
| Year to year: mean move in league percentile, 21-30 | 0.123 | 0.031 | 0.041 |
| Overall change at 26 / 27 / 28: SD across players | | 0.19 / 0.19 / 0.29 | 0.84 / 0.75 / 0.74 |
| Summers with a 3+ point drop before 29 | | 0% | under 1% |
| Peak inside the own-player range (ages 17-25) | | 43-77% | 69-78% |
| NHL mean overall, 40+ GP skaters, final season | | 73.67 | 73.85 |
| Mean overall of the league's top-six forwards, final season | | 79.30 | 79.37 |
| NHL mean overall at its highest (after: 2032 and 2034; before: 2039) | | 73.67 | 74.48 |
| League scoring, goals per team-game, range over the 14 seasons | | 2.97-3.34 | 2.99-3.32 |

The fictional 16-club league (`dev-audit-{before,after}-vanilla.md`) moves the same way: ceiling
vs peak 0.71 to 0.63, persistence 0.89 to 0.84, forwards peaking at 28+ 0% to 31%, defencemen
0% to 32%, late bloomers 8.1% to 9.7%, own-player range coverage 44-74% to 69-88%; final-season
NHL mean overall 77.33 to 77.53 and top-six forwards 83.44 to 82.77. Its draft is 224 picks for
16 clubs, so its per-pick rates sit far above the NHL's in both runs.

### The same check on a seed that was not tuned against

The numbers above are the fifth calibration pass, and every pass was read on seed 2029. Seed 4711
was run once, before and after, with the settings already final
(`dev-audit-holdout-{before,after}-mod.md`):

| | NHL | 2029 before / after | 4711 before / after | holds? |
|---|---|---|---|---|
| Ceiling at the draft vs peak | | 0.75 / 0.65 | 0.75 / 0.67 | yes |
| Peak at 28+, F | 38% | 1 / 26% | 0 / 28% | yes |
| Peak at 28+, D | 35% | 0 / 32% | 0 / 32% | yes |
| Rank persistence, 22 to 27 | 0.56 | 0.92 / 0.86 | 0.91 / 0.85 | yes, small |
| Year-to-year percentile move | 0.123 | 0.031 / 0.041 | 0.033 / 0.040 | yes, small |
| Late bloomers, 97+ | 7.1% | 2.6 / 4.8% | 3.3 / 4.8% | yes, about 750 picks a run |
| Bust, picks 11-20 | 26% | 10 / 16% | 18 / 11% | **no**, opposite directions |
| Star, picks 1-3 (18 picks) | 59% | 28 / 39% | 61 / 67% | **no**, seed noise dominates |
| Slot vs career value | 0.50 | 0.55 / 0.52 | 0.54 / 0.56 | **no** change shown |
| NHL mean overall, final season | | 73.67 / 73.85 | 73.33 / 74.12 | **no**, +0.2 and +0.8 |
| Top-six forwards, final season | | 79.30 / 79.37 | 78.28 / 79.65 | **no**, +0.1 and +1.4 |

So: development is less tied to the ceiling and peaks are spread out properly. The draft-slot
table did not measurably move; read its per-band differences as noise.

## What changed

`src/engine/league/devPath.ts` (new), wired into `developPlayers` (offseason.ts) and
`tickInSeasonDevelopment` (inSeasonDevelopment.ts). One rule for every club: nothing reads who
owns a player; every input is something the player did or a lever every club has.

1. **Pace** (`Player.devPace`, years, -1.5 to +2.5): when he develops. An early developer takes
   more of his growth in his teens and stops at 24-25; a late one is raw at 20 and still growing
   at 27-28. Defencemen run 0.6 years later on average, goalies 0.8 (on a base peak of 28). The
   in-season budget, the youth ceiling drift and the shown ceiling (`agedPotential`) all read his
   development age (age minus pace), so a 25-year-old late bloomer still shows upside and still
   has it. Integrated over a career every pace lands within a few points of the same share of his
   ceiling: pace is timing, not destiny.
2. **Drift** (`Player.devDrift`, SDs): which way his ceiling heads while he is young, 1.2 points a
   year per SD through the existing yearly drift, alongside work ethic, production and luck. It is
   what lets a third-rounder keep climbing past what anyone saw at 18, and a can't-miss kid stall.
3. **The development year**: each summer in his growth window, a breakout (growth x1.4 and a
   higher ceiling) or a stall (growth x0.3 and a lower ceiling), 10% and 14% at the heart of the
   window, leaning on: games played (all tiers), his season against par, the locker room / mentor
   / coaching multiplier, morale, a long injury carried into the summer, and work ethic.
4. **Prime years**: from his own peak to 30 (goalies to 33), a career year (a few points found)
   or a lost step (a point or two off most attributes), 12% / 16% at par, the levers counting
   60% as much as for a kid and the odds tilting toward the lost step from 28.
5. **Elite ceilings rise slowly**: above 78 any rise in a ceiling shrinks (half at 85, a fifth
   from 89). Without it the extra variance piled onto the top of the league.
6. A ceiling never falls below what he already is (it could before, per attribute).
7. **The range tells the truth**: `developmentSpread` (ceilingRead.ts) now carries the measured
   spread of the peak around the hidden ceiling (9 at 17, 8 at 18, 6.5 at 19 ... 3.5 at 23-25,
   2 in the prime). The old values were narrower than development already was.
8. **The profile says why**: for his own players the GM sees the last summer that was not a
   steady one under the potential stars, with the lever behind it ("Breakout summer, 2028 · A
   full season of games brought him on." / "Lost year, 2028 · Too many nights in the press
   box."), in all seven languages. Breakouts name the strongest lever that pushed up, stalls the
   strongest that pushed down, or nothing when no lever leaned.

Determinism: pace and drift are drawn once from the career's seeded stream (off the main stream,
per player) and stored, so they differ between careers on the same database; each summer's roll
comes from a per-player stream derived from one draw of the summer Rng. Old saves: both fields
are optional and filled the first time a development pass sees the player.

## Gates

- League scoring stays in the same range on both seeds (2.97-3.32 goals per team-game after,
  2.97-3.34 before).
- League talent is somewhat higher: up to 1.2 points of NHL mean overall in the middle seasons,
  ending +0.2 (seed 2029) and +0.8 (4711); top-six forwards end +0.1 and +1.4. No written band
  covers this, so it is reported, not passed.
- `seasonSanity.test.ts` passes, no issues flagged.
- Tests: `devPath.test.ts` (pace bounded, stored once, deterministic; D later than F, G latest;
  the levers move the odds; odds and moves bounded; one ceiling spreads into busts, arrivals and
  a few who beat it; games beat the press box; the recorded reason is true).
- Changed tests, no bound widened: lever twins in `offseason.test.ts` now share an id so pace,
  drift and the summer roll are the same man's (the established practice there); "holds ratings
  flat through the plateau" and "leaves established ceilings untouched" now assert the new truth
  (most of the prime holds, a move is always a recorded summer; a 26+ ceiling moves only with a
  career year); "never past potential" checks the ceiling after the summer, since the ceiling
  itself moves; the boom/bust drift test now plays 45 games a season instead of 0: with 0 it failed its
  40% bust limit (45%), because zero games is now a lever that stalls a kid.

## Open

- **Talent level creep** (see Gates): `DRIFT_OFFSET` is the knob; tune it on several seeds, not one.
- **Persistence is still high** (0.86 against 0.56 on ice time). Some of the real gap is usage
  noise ratings don't have; how much is unknown. More prime volatility moved the league level.
- **Late bloomers 4.8% against 7.1%**, and top-3 star rates swing too much by seed to judge (39% and 67%, NHL 59%).
  The first leans on how draft classes are generated (the ceiling distribution of a class), not on
  development.
- **The shown ceiling is optimistic at 22-25**: the peak lands 2-4 points under `agedPotential`
  on average (the youth upside bonus and the 25-30 fade). The range now covers it; the mid (the
  stars) still reads high. Fixing it moves every valuation in the game; left for a valuation pass.
- **Ice time in minutes**: development reads games, not minutes (audit memo, 2026-12-20).
