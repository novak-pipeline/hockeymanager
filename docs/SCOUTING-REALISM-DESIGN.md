# Scouting realism: the design

Status: proposed 2026-12-21. Owner's rule: **realism in scouting above all.** Builds on
`docs/SCOUTING-ACCURACY.md` (2026-12-20, ranges instead of exact ceilings; AI clubs scout) and
`docs/SCOUTING-AUDIT.md` (the scout's eye, trips, splits, the reveal). No new screens; this changes what the
existing reads mean and how staff size, scout quality and AI clubs feed them.

**The feel to keep (Max, 2026-12-21):** "it's OK for scouts to find gems like this, that's fun, I just don't want
it to be too easy." Finding a late gem stays one of the best moments in the game. It should be rare, take real
scouting work, and come with doubt, so that when one hits, the GM earned it.

## Why it is still too easy

Measured 2026-12-20, after the first realism pass:

| | Game | Real NHL |
|---|---|---|
| GM's round 3–7 picks who become regulars (drafting by his scouts' stars) | 26–31% | 10–20%; the best real departments beat the league by a few points, not double |
| AI clubs, same rounds | 12–13% | 10–20% |
| A 4★+ pre-draft flag that busts | 14–20% | far more: about half of real first-rounders never become top-six or top-four players |
| How well a kid's hidden ceiling at 18 predicts his peak (rank correlation) | 0.88 | much lower: real development is a coin with weights, not a payout |

And the case Max found: a 19-year-old junior-A re-entry the public has ~300th, shown as **5★ · Strong read,
"franchise upside"**.

Three causes:

1. **The future is already decided.** A kid's hidden ceiling at 18 almost fixes his peak. A good enough read of
   the ceiling is therefore a near-perfect pick list, however the read is fogged.
2. **Scouts read the truth plus noise.** Every miss is a fresh random draw around the hidden truth, so more looks
   always converge on it. Real scouts share blind spots, carry their own biases, and watch the same games as each
   other. Twenty looks are not twenty independent opinions.
3. **More scouts buy certainty, not coverage.** With a big staff the top of the class gets watched to death,
   while the depth of the class goes unseen.

## The model

### 1. A ceiling is a forecast, not a fact

A kid at 17–19 has a **projection**, a distribution of where he could peak. It stays partly unknowable,
because it is not decided yet. Development draws his actual path from it over the years (the development audit
already made late bloomers and stalls real; this ties scouting to that). Even a perfect scout can only see the
distribution, never the draw.

- Hidden: `projection` = centre + spread (spread wide for a raw 17-year-old, narrow for a polished 19-year-old).
- What happens: his actual peak is drawn year by year (work ethic, minutes, coaching, luck), as today's
  development model does.
- Target: the projection centre at 18 predicts the peak at about the real rate, not 0.88.

### 2. Scouts see signals, not the truth

A scout's report is built from what can be watched: skating, hands, shot, hockey sense, compete level, size,
production and league strength. Each scout reads each signal through his **eye**:

- **Personal lens, consistent across years.** One overrates size, one falls for scorers, one discounts small
  leagues, one is sharp on goalies. A lens is a fixed bias on a signal, not random noise, so the same scout
  misjudges the same kind of kid the same way. Today's `scoutEye.ts` lenses become the main source of error.
- **Judgment sets the noise.** A weak judge is noisy on everything. A sharp judge still has his lens.
- **Shared blind spots.** Every scout in the league, the public included, slightly overrates some traits (size,
  a big draft-year scoring season, a famous junior program) and misses others (late physical growth, a kid
  buried on a deep team). These errors are common to everyone, so no amount of watching removes them, and they
  are where both real busts and real steals come from.

**Both directions are wrong sometimes:** a big, fast scorer in a weak league can read 5★ to everyone and be a
3★; a small kid on a deep team can read 3★ and be a 5★. The screen never says which.

### 3. More looks: diminishing returns

- One scout's repeat looks at one kid narrow his own noise quickly, then stop. Extra looks never remove his lens.
- Two scouts with different lenses who agree are worth much more than one scout watching twice.
- The department read weights each scout by **track record** (the reveal already scores scouts two years after
  a draft). Over seasons the GM learns whom to trust; that becomes a real skill.
- The confidence word follows how much the department's scouts agree, not how many viewings there were.
  "Strong read" means several sharp, different eyes agree. A kid one scout loves reads "one scout's guy".

### 4. A big staff buys coverage

Max can run a large department, so staff size has to matter in a realistic way:

| Staff | What it buys |
|---|---|
| More scouts | More of the class seen at all: more leagues, more depth, more late-round names with a real read. Not certainty on the top 30. |
| Better scouts (judgment) | Less noise on everyone they see. |
| Varied lenses | Errors that cancel. A staff of twelve scouts who all love size is twelve copies of one opinion. |
| A good head scout | Weighs the room well: leans on the scouts whose record is good for that kind of kid. |
| Assignments | Where the coverage goes: a region, a league, the top of the class, the depth. |

The question for the GM becomes where to spend the eyes, not how to get to 100% on a name.

### 5. AI clubs scout with the same model

Each of the other 31 clubs has a real scouting staff: a size, scouts with judgment and lenses, and a head scout.
Their boards come from the same reads. So:

- Some clubs are good at it, and they take the sleepers you wanted. Some are bad, and they reach.
- A rival with a sharp Swedish scout steals the Swede the public missed. Your edge depends on your staff against
  theirs, not you against a dumb league.
- Club scouting quality is visible on the club page ("known for finding late-round Swedes") and in the draft
  recap, so the competition is something you can see and plan around.

**Cost guard (Max: "unless that becomes problematic").** Scouting has slowed the game before (2026-06-30: the
rankings had to be memoised). AI clubs therefore use the same read math at a coarse grain: each club's read of
the class is computed once per checkpoint (preliminary, midseason and final rankings), from its staff's size,
judgment and lenses. No daily viewings or trips for AI clubs. Budget: a season's sim time may not rise more than
5%, measured before and after; if it does, coarsen further before shipping.

### 6. What the GM sees

- **Stars come as a range with a confidence word**, as today: "3–5★ · a gamble". There is never a certain 5★ on
  a kid the public has undrafted unless several sharp scouts with different lenses agree.
- **Who says it:** "Kowalski and Lind both had him top 20. Novak thinks he is soft." The split is the
  information.
- **Each scout's record** on his profile: hits and misses from past drafts, by the kind of kid he tends to get
  wrong ("tends to overrate big scorers").
- **The reveal** two years on shows who was right, which feeds trust.

### 7. Making it fun (Max: "how can we keep the realism but make the system fun")

The odds stay real. The fun comes from decisions, clues, rivals and stories, never from certainty.

1. **Where to spend the eyes.** Realistic coverage means you cannot see everyone, so assignments are the choice:
   a region, a league, the top of the class or its depth.
2. **Clues, not verdicts.** Reports carry tells the GM can reason about: a late birthday and still growing, buried
   on a deep team, half his points on the power play, a broken season. Spotting the tell is the hunt.
3. **Whom to trust.** Scouts disagree and carry records. Learning whose eye is good for which kind of kid is a skill
   only the GM builds.
4. **A scout's "my guy".** Once a draft, each scout may stake his name on one kid. If the kid hits, the scout's
   trust and reputation rise; if he busts, they fall.
5. **Rivals on draft night.** Clubs' scouting strengths are known, so the draft becomes a read on them: "Boston's
   Swedish scout saw him at the U18s. Take him at 54, or gamble he lasts to 118?"
6. **Spread the risk.** Two gambles beat one. Gems come from a portfolio of bets, as in real drafting.
7. **Your part after the pick.** Where he plays, his minutes and his mentor push the development draw, so a gem is
   found by scouting and finished by the GM.
8. **The payoff story.** A late pick who makes it becomes a story: "Lind's find", the news, the first NHL goal, the
   reveal of who was right. A bust gets an honest post-mortem in the same place.

## Targets (measured against real NHL draft history; `K:/nhl-data` numbers only)

| Measure | Target |
|---|---|
| Regulars by round, the league average | R1 ~65–75%, R2 ~25–35%, R3–7 ~10–15% |
| The best department in the league vs the average, late rounds | a few points better, not double |
| GM with a typical staff vs AI average, late rounds | within the spread of real clubs |
| 4★+ flags that bust | ~35–50% |
| Real late gems flagged 4★+ before the draft | a minority (~25–35%) |
| Shown range contains the real peak | ~80% (honest ranges) |
| A 5★ "strong read" on a kid outside the public top 100 | rare, and wrong about as often as right |

## Build order

1. **Measure** (running now, agent): today's accuracy against these targets, including the Ogilvie case and
   false positives.
2. **Projection, not destiny:** the hidden ceiling becomes a projection; development draws from it. Coordinate
   with the development audit's merge.
3. **Signal-based reads:** scout lenses and shared blind spots as fixed biases; diminishing returns on repeat
   looks; confidence from agreement.
4. **Staff as coverage:** knowledge of a kid saturates; staff size spreads across the class; assignments matter.
5. **AI clubs on the same model:** real staffs per club, and their boards from it.
6. **Show it:** scouts' records and lenses on their profiles, "who says it" on the board, club scouting
   reputations.
7. **Re-measure** on fresh seeds against the targets. Never widen a test bound.

Each step is measured before the next. Steps 2 and 5 move calibration, so they run on autopilot seasons, not
only unit tests.

## Open calls for Max

1. Should each AI club's scouting quality be visible (club page, draft recap), or discovered over time?
2. Should a scout's lens be shown plainly on his profile ("overrates size"), or learned from his record?

## Step 1 measured (2026-12-21, harness draftHitRate.harness.test.ts, commit ac74ad12 in worktree agent-a77d5bcf8d1a3514d)

| Measure | Game | Target / real |
|---|---|---|
| Regulars R1 / R2 / R3-7 (AI clubs) | 94 / 59 / 17% | real 65 / 32 / ~12-22% |
| Top-six/top-four R1 / R2 / R3 / R4-7 | 46 / 5 / 4 / 1% | real 52 / 19 / 15 / 6% |
| Best AI club vs median, late regulars | 37% vs 17% | a few points |
| 4-star+ flags that never become top-six/four | 54% | 35-50% (close) |
| Late top-six/four who showed 4-star+ before the draft | 93% | 25-35% |
| Strong reads a star or more wrong, either way | 1% | clearly more |
| Hidden ceiling at 18 vs peak (rank corr.) | 0.92 | real draft slot vs value 0.50 |
| Range contains the real peak | 85% | ~80% (fine) |
| Scout reports claiming 4-star+ | 85% | far fewer |
| Kids at knowledge 90+ seen by one scout only | 83% | knowledge should need several eyes |

Verdict: too easy, mostly because development is too predictable (ceiling at 18 decides the career) and confident reads
are nearly never wrong. Fix order: (a) development spread so late picks fan out (ties to the development audit);
(b) shared blind spots and a floor on confident-read error; (c) knowledge needs different scouts, not repeat looks;
(d) fewer 4-star+ reports. Re-measure with the harness after each.

## Re-measured, steps 1-4 (2026-12-22, worktree agent-a970131537425c1ef)

Same harness, 4 seeds (1234, 2029, 4711, 7001) x 4 seasons = 12 classes, each developed to 26 with 3 lucks. The
baseline was re-run on `improve-loop` 51ebb7cd (development audit merged), so its numbers differ from the step-1
table above (different seeds and harness revision). Each column adds one step to the one before.

| Measure | base | dev | +blind/lens | +eyes | +lean | final | Target / real |
|---|---|---|---|---|---|---|---|
| Late top-six/four who showed 4★+ before the draft | 41% | 35% | 34% | 35% | 23% | **25%** | 25-35% |
| ...of them on a "strong" read | 13% | 9% | 0% | 0% | 1% | **0%** | rare |
| Late gems per luck (picks 65+ who became top-six/four) | 46 | 95 | 101 | 97 | 90 | 89 | more breakouts |
| 4★+ flags that never become top-six/four | 52% | 49% | 53% | 52% | 44% | **46%** | 35-50% |
| 4★+ reads whose truth is a star+ lower / ≤3★ reads a star+ higher | 16 / 7% | 15 / 8% | 27 / 13% | 25 / 13% | 7 / 6% | **14 / 7%** | clearly both ways |
| Strong reads a star+ wrong (down / up) | 4 / 1% | 2 / 0% | (2 kids) / 4% | (4) / 4% | (2) / 2% | (3) / 4% | more than ~1% |
| Hidden truth vs peak (rank corr.) | 0.88 | 0.85 | 0.84 | 0.85 | 0.84 | 0.85 | real slot vs value 0.50 |
| Our shown mid vs peak / public rank vs peak | 0.78 / 0.39 | 0.76 / 0.32 | 0.66 / 0.33 | 0.68 / 0.36 | 0.77 / 0.33 | **0.75 / 0.34** | see owner call 2 |
| Shown range contains the peak | 87% | 84% | 84% | 86% | 95% | **93%** | ~80% |
| Regulars AI R1 / R2 / R3-7 | 92 / 55 / 19% | 92 / 60 / 26% | 88 / 52 / 25% | 90 / 53 / 26% | 92 / 58 / 27% | 87 / 58 / 26% | 65-75 / 25-35 / 10-15% |
| Top-six/four AI R1 / R2 / R3-7 | 45 / 12 / 2% | 50 / 16 / 5% | 50 / 15 / 5% | 50 / 14 / 5% | 50 / 15 / 5% | 48 / 14 / 5% | 52 / 19 / 6-15% |
| AI late regulars: worst / median / best club | 9 / 19 / 34% | 13 / 24 / 35% | 15 / 24 / 34% | 16 / 24 / 37% | 10 / 28 / 36% | 18 / 24 / 38% | a few points |
| GM R3-7 slots picked by our stars: regulars | 51% | 57% | 46% | 47% | 58% | 59% | (public rank: 18%) |
| Scout reports per season / claiming 4★+ / 4½★+ | 47.9 / 42.8 / 27.0 | 48.0 / 42.7 / 25.9 | 44.5 / 42.6 / 29.9 | 45.6 / 44.4 / 31.6 | 51.1 / 36.7 / 11.3 | **52.2 / 38.4 / 12.4** | far fewer 4★+ |
| Kids at knowledge 90+ seen by only one scout | 76% | 75% | 75% | 0% | 0% | **0%** | needs several eyes |
| Kids at knowledge 95+ on draft day (public top 224) | 54% | 52% | 52% | 11% | 9% | 9% | |

What each step is (all in `src/engine/league/devPath.ts`, `ceilingRead.ts`, `scouting.ts`):

1. **dev** (committed 4b516721): yearly drift on a kid's path doubled (2.0), so a third-rounder can climb past his
   draft read and a first-rounder can stall; skaters' prime odds moved later (up 0.11, stall 0.17; goalies keep
   0.09 / 0.26). Late gems per luck doubled (46 -> 95). devLevel harness: F/D peaking at 28+ rose from 22-32% to
   28-35% (real ~37%); the mean level rose about +0.3 for forwards, which offsets the audit's known -0.27 forward gap.
2. **blind/lens**: every read = truth + this scout's judgment noise (floor 2.2 even at full knowledge) + each
   scout's fixed lens on that kid (sd 4.5, averaged over the distinct scouts who saw him) + a **shared blind spot**
   that the public, every AI club and the GM all carry (sd 6.5 at 18, fading to 0 by 26; size flatters, late
   physical development reads low). The public board and AI boards carry the same blind spot.
3. **eyes**: for kids 21 and under, knowledge caps at 75 with one scout, 90 with two, 100 with three or more
   distinct scouts. Repeat looks by one scout stop paying; trips respect the cap too. AI club reads use 2-4 synthetic
   scouts by department quality, so they ride the same model.
4. **lean**: a thin file leans toward the typical ceiling for a kid of that age and position (Bayesian shrink), so
   one scout's long look no longer produces a 4½★ claim. Confidence words come from the scout's own error, and the
   shown range is honest about the blind spot.

Cost guard: draftCalibration (3 full seasons with scouting and drafts, every club) timed 3x each, alternating, at
idle priority: 51ebb7cd 44.5 s mean, final 45.3 s (+1.8%, inside run-to-run noise of ±4 s). Under the 5% guard.

Other gates: fresh-cache typecheck 175 web / 156 node (at the ceilings). Full suite: the only real failures are
`deadlineDay` (shopped value -8.6), `firings` (a GM chair left open) and `phase0` (Apr-Jun labels); all three fail
identically on 51ebb7cd. `draftCalibration` top10Bust still fails (0 busts in the top 10, as on HEAD; bound untouched);
its top-10 star rate moved 50% to 30%.

### What still misses, and why

- **Regulars by round** stay high (R1 ~87-92%, R3-7 ~26%). The harness counts a "regular" as a skater whose offline
  peak (to 27, a flat 60 GP a year) clears the 18th-skater bar; that is far more generous than real 200 NHL games,
  and the development audit (real usage, autopilot) already shows ~75% for picks 1-32. This is a measuring gap, not a
  scouting one: changing it means either a stricter harness bar or slower development for everyone. Owner call 3.
- **Our stars are still a strong pick list** (shown mid vs peak 0.75 against the public's 0.34; the GM who drafts R3-7
  by our stars gets 59% regulars). Gems are now rarely flagged in advance, but the overall order is still much better
  than the public's. More blind spot would close it but would push "range contains the peak" further from 80% only
  if the range is not widened to match. Owner call 2.
- **Range coverage 93%** vs the ~80% target: ranges are a bit too cautious. Narrowing them makes "strong" reads
  look surer than they are; left wide on purpose for now.
- Not measured here (heavy autopilot run): late bloomers and the top-3 star rate from the development audit.

### Open calls added for Max

3. The "regular" bar in the hit-rate harness is softer than real 200 GP. Measure against real usage (autopilot
   devAudit) instead, and accept R1 ~75%? Or tighten development?
4. How good should a well-staffed department be? Today our board's order is about twice as predictive as the
   public's. Real clubs are only a little better than consensus. Closing that gap means bigger shared blind spots
   (more misses that everyone shares) and more humility in the GM's own reads.
