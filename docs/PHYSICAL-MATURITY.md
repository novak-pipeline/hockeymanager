# Growing into his body: physical maturity (work queue item I)

Max, 2026-12-21: "realistic chance of growth spurt or putting on muscle / weight for young kids over time as
they grow into NHL-ready form". Before this, height and weight were set once and never changed.

Code: `src/engine/league/frame.ts` (the model), `applyFrameSummer` in `src/engine/league/offseason.ts` (the
summer pass), `frameModLookup` in `src/engine/career/career.ts` (training and staff), `sharedMisread` in
`src/engine/league/ceilingRead.ts` and the frame clauses in `src/engine/career/scoutReport.ts` (the scouts'
read), `PlayerBioView.sinceDraft` and `BodyLine` on the profile.

## The model

Three hidden traits per player, pure functions of his id, his development pace and the first listing the model
saw (nothing about them is stored):

| Trait | What | Shape |
|---|---|---|
| Timing | When his body comes (years, + = late filler) | 0.6 x development pace + 0.8 SD of its own; clamp -1.5..+2.5 |
| Fill | Kg he adds from 18 until filled out | mean 5.0, SD 2.6, clamp -1.5..15. 0.4 of it is predicted by a projectable frame (tall and light for his age), 0.3 by being a late filler, the rest is his own |
| Grow | Cm he grows after 17 | most 0-1.5 cm (0.7 + 0.6 SD, floor 0); 3% have a late spurt of a further 2-4.5 cm |

Each summer adds that summer's share of the fill (a logistic curve centred at 20.6 + timing, summers after
ages 18-26) plus a 0.6 kg wobble; kids of 15-17 add 3 / 2.5 / 1.5 kg and 1.5 / 1 / 0.5 cm on top. Training and
staff multiply what is scheduled (they speed a body that is coming, they do not invent one): a conditioning or
nutrition specialist on the club's medical staff +8% to +18% by his skill (every NHL club and its farm, one rule),
the GM's physical practice focus up to +15%, a long injury -15% / -30%.

Ratings (skaters): every kg he adds beyond what a typical kid adds that summer moves strength +1.1, checking
+0.7, balance +0.5, speed -0.2, acceleration -0.15 on both his ceiling and (when he gained more than most) his
current game. Mean-neutral across the league: a man who fills out more than most is stronger than most, one who
never fills out falls short of his strength ceiling. A quarter of every kg also shows in his strength the summer
it arrives, up to his ceiling. Each whole cm grown adds 1.4 to the height rating.

Old saves: a player gets his frame state the first time the model sees him (on load, `fromSnapshot`), from the
listing he carries, so nobody's listed size moves on load. A drafted man of 25 or younger gets his draft-day
listing reconstructed from his own traits for the profile line; anyone drafted from now on has it noted at the
pick (`markDraftListing`).

## Calibration

No longitudinal public source pairs a draft-day weigh-in with the same player's weight at 23-25 (searched
2026-12-22; The Hockey Writers publish combine-vs-listed tables, one day apart; the University of Guelph combine
study covers fitness tests, not weight change). K:/nhl-data holds one listing per player (the same weight in
every season file: 0 of 14,567 repeats differ), so it cannot give draft-year vs later either. Calibrated on
cross-sections instead, all read-only, numbers only:

- NHL skaters 2024-25 (K:/nhl-data skater bios): mean listed weight 86.8 kg at 19, 88.5-89.5 at 20-22,
  91.3-92.0 at 23-26. NHL men under 23 are about 3-5 kg lighter than NHL men of 24-26, and these are kids
  already strong enough to play in the NHL.
- The imported database (EHM, real players at every level): skaters average 80.0 kg at 18, 83.7 at 24 and
  85-87 kg at 26-28; heights 182.6 cm at 18 and 183.1-183.4 at 22-26 (+0.5-0.8 cm, every one of those a
  cross-section of different men). Weight for height runs about 0.97 kg per cm over 100 at 18.
- Height after 18: the CDC 2000 stature-for-age charts put the boys' median at about 176 cm at 18 and about
  177 cm at 20 (under a centimetre); a real spurt past 18 is uncommon.

Targets: a typical draftee adds about 4-6 kg from draft day to 23, most add 3+, a tenth or so add 9+, a small
share add nothing; most grow under a centimetre after 18, a few grow 2-4 cm.

## Scouts read it with doubt

The frame is a tell everyone sees: a tall, light 18-year-old reads as "he'll fill out". `sharedMisread` gives
every eye (the public, every club, the GM's staff) +1.0 overall point per SD of projectable frame through 21, a
shared bias like the size hype. It is half right by construction: the projectable frame predicts 0.4 of the real
fill, so plenty of "he'll fill out" kids never do, and the kid who arrives grown reads a little low and is often
done. The scout report says it in words (six lines each way, for kids of 20 and under, at knowledge 30+, a scout's
voice picks the line), always with the doubt: "has the frame to carry another ten pounds, if it ever comes".

The future fill is not in the hidden ceiling a read aims at on draft day; it moves the ceiling over the summers
it arrives. So the board gets no easier: the frame adds a little more of "the future" that no amount of scouting
removes.

## Measured

Draft hit-rate harness (`src/engine/career/draftHitRate.harness.test.ts`), imported database, seed 2029, four
seasons (three scouted classes, three lucks each), before (improve-loop 68b3f757) and after, same run settings:

    DH_RUN=1 DH_SEED=2029 DH_SEASONS=4 DH_MOD_DB=<mods/nhl-ehm/database.json> DH_TAG=<tag> npx vitest run src/engine/career/draftHitRate.harness.test.ts --no-file-parallelism --testTimeout=7200000

| Measure | Before | After | Target (SCOUTING-REALISM-DESIGN.md) |
|---|---|---|---|
| Late gems per luck (picks 65+ who became top-six/four) | 20.7 | 22.7 | more breakouts |
| ...shown 4★+ before the draft / on a strong read | 24% / 0% | 16% / 0% | rare |
| 4★+ flags that never become top-six/four | 46% | 50% | 35-50% |
| 4★+ reads a star+ high / ≤3★ reads a star+ low | 12 / 8% | 11 / 8% | clearly both ways |
| Strong ≤3★ reads a star+ low | 0% (of 17) | 6% (of 31) | more than ~1% |
| Hidden truth vs peak (rank corr.) | 0.86 | 0.87 | |
| Our shown mid vs peak / public rank vs peak | 0.74 / 0.38 | 0.72 / 0.36 | board not easier |
| Shown range contains the peak | 92% | 90% | ~80% |
| Regulars AI R1 / R2 / R3-7 | 92 / 56 / 25% | 90 / 54 / 24% | 65-75 / 25-35 / 10-15% |
| Top-six/four AI R1 / R2 / R3-7 | 50 / 17 / 4% | 46 / 16 / 5% | 52 / 19 / 6-15% |
| GM R3-7 slots picked by our stars: regulars | 49% | 51% | (n=15, noise) |
| Scout reports per season / claiming 4★+ / 4½★+ | 53.3 / 42.5 / 16.0 | 52.3 / 41.8 / 13.8 | far fewer 4★+ |
| Kids at knowledge 90+ seen by only one scout | 0% | 0% | needs several eyes |

Nothing the scouting realism pass moved went backwards: the shown read is slightly less predictive (0.74 to 0.72),
strong reads are now wrong upward sometimes, and the late-round gems rose.

Growing into his body (new section (d) of the harness, drafted kids of 19 or under, offline development to 23):

| Measure | After | Target |
|---|---|---|
| Mean weight gained, draft day to 23 | +4.9 kg (median +5) | 4-6 kg |
| Gained 3+ / 5+ / 9+ kg | 83% / 55% / 8% | most / about half / a tenth or so |
| Gained nothing or lost weight | 2% | a small share |
| Picks 65+ who became top-six/four: late fillers (timing 1+) vs the rest | 8% vs 4% (regulars 29% vs 23%) | late fillers over-represented |
| Late-round breakouts that were late fillers | 25% (late fillers are 15% of those picks) | some of them |

Unit tests: `src/engine/league/frame.test.ts` (traits stable and spread, shares sum to one, late fillers gain
after 21, training and a conditioning coach speed it and move strength, determinism, no listing moves on load,
the since-draft line).
