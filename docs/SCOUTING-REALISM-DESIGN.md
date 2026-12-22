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
