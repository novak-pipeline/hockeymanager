# Scouting fun layer (queue item 9, plan A.5), built 2026-12-23

The loop: a scout sees something, you send somebody again, you make a call that has your name on it, and years later it
comes back. Everything sits on what was already there: scout credit (`scoutFinds.ts`), the scouts' eyes (`scoutEye.ts`),
the Watching list, the war room's plan line, the draft calls log. Nothing here changes a rating, and nothing asks a
delegating GM a question.

## 1. Clues, not verdicts (`src/engine/career/scoutClues.ts`)

- **The viewing log.** Each working scout goes to one real junior game a night: the one with the kids he most wants to
  see, pinned and backed kids first. The score, the kid's points and his ice time go on file. It uses no random
  numbers and moves no rating. Serialized as `scoutNights`; dropped at the rollover once a kid is drafted or past 20.
- **The clue.** On a draft kid's Scout Report tab, "What our scouts saw": the nights, two things the man noticed, one
  public fact about the kid's circumstances, and the hole in the file (one look, only home games, never a good
  opponent, only wins, not since November). What he noticed goes through his own eye, so two scouts can send back
  opposite notes and either can be wrong. Everything counted is true.
- For a kid with clues the tab no longer shows the elevator pitch, the projection tile, the write-up, the tier chips or
  "your scouts would let him slide". The star range, the grades, the analysts and the pre-draft report stay. Reports on the
  desk carry the clue as their note.

## 2. My guy (`src/engine/career/myGuy.ts`)

- "Back him" on a draft kid's profile, two a class, can be taken back until his name is called. The scouts answer from
  their own ranks: with you, against you, or in the middle. He goes on the Watching list and scouts go to his games.
- "Your man" shows on his profile, the draft rankings and the draft screen. If he is there within ten places of where either
  board has him, the plan line and the auto-pick take him.
- Somebody else takes him: one mail. We take him: one sentence in the pick mail.

## 3. Rivals on draft night

- "Who else wants him" on the draft screen, for the backed kids and the next name on the plan (three at most): clubs
  picking before our next turn, one round ahead at most.
- A need is a head count of that club and its farm. How the club rates him comes from the board it will really pick
  from, as one named scout hears it, with noise: a club's first choice is heard as high about 98% of the time, its fifth
  about one time in six. A club can take him without a word reaching us.
- When the pick chart covers it, a button opens the trade builder on the pick that gets us in front.

## 4. The payoff

Weekly check, regular season. A kid we backed (made it or didn't), one a scout pushed and we passed on, or a scout's
later-round find that we drafted: one mail from the scout who was in it. At most two a season, 45 days apart, once per
kid. Only a verdict that turned while he was on file counts, so an old save does not empty its history into the inbox.

## 5. The numbers

Fictional world, AI clubs' picks, as regular / top-six, top-four or starter / star. Real: NHL drafts 2005-13.

**Drafts played, kids developed to 26 offline** (`draftHitRate.harness.test.ts`, seeds 2029, 4242, 77; 7 classes each side;
the GM is let go in 2026 on seed 77, so that seed gives one class). "Regular" here is a softer bar than 200 games.

| Picks | Real | Before | After |
|---|---|---|---|
| 1-3 | 100 / 96 / 59 | 93 / 75 / 33 | 100 / 88 / 33 |
| 4-10 | 89 / 73 / 22 | 94 / 69 / 27 | 89 / 57 / 21 |
| 1-10 | 92 / 80 / 33 | 94 / 71 / 29 | 93 / 67 / 24 |
| 11-20 | 67 / 52 / 11 | 84 / 37 / 10 | 74 / 38 / 11 |
| 21-32 | 40 / 34 / 6 | 67 / 24 / 7 | 62 / 24 / 6 |
| 1-32 | 65 / 54 / 16 | 80 / 43 / 15 | 75 / 41 / 13 |
| 33-64 | 32 / 19 / 3 | 40 / 12 / 3 | 34 / 8 / 1 |
| 65-96 | 22 / 15 / 3 | 29 / 6 / 1 | 33 / 9 / 1 |
| 97-224 | 12 / 6 / 1 | 15 / 2 / 1 | 13 / 2 / 1 |

**Real careers inside the game, 14 seasons** (`devAudit.harness.test.ts`, 200 real games for a regular; drafts with 8+ years behind them):

Seeds 2029 and 4242 pooled, six drafts each, about 2,460 picks a side:

| Picks | Real | Before | After |
|---|---|---|---|
| 1-3 (35 picks) | 100 / 96 / 59 | 86 / 69 / 31 | 89 / 77 / 20 |
| 4-10 | 89 / 73 / 22 | 83 / 60 / 13 | 75 / 62 / 14 |
| 1-10 (112 picks) | 92 / 80 / 33 | 84 / 63 / 19 | 79 / 67 / 16 |
| 11-20 | 67 / 52 / 11 | 68 / 49 / 9 | 61 / 46 / 6 |
| 21-32 | 40 / 34 / 6 | 52 / 41 / 7 | 48 / 37 / 10 |
| 1-32 | 65 / 54 / 16 | 68 / 50 / 12 | 63 / 49 / 11 |
| 33-64 | 32 / 19 / 3 | 29 / 23 / 3 | 32 / 21 / 3 |
| 65-96 | 22 / 15 / 3 | 22 / 15 / 4 | 23 / 17 / 3 |
| 97-224 | 12 / 6 / 1 | 8 / 5 / 1 | 8 / 5 / 0 |

With 35 and 112 picks a side, the star columns at the top move by several points on luck alone.

**Who gets the best kids.** Share of picks that turn out to be one of their class's eight best careers (this does not move with
how strong a class is; 16 classes each side, the two draft harnesses together): picks 1-3 33% before, 54% after (real stars
59%); picks 1-10 30% before, 32% after (real 33%).

**Finds per scout** (seven classes): before, `15/1, 17/2, 23, 14, 15, 12, 13`: one man had nearly all of them. After, `4/4/3/3/3/2/2/2/1/1,
7/5/5/4/2/1/1, 6/5/5/4/2/2/1/1/1, 5/2/2/1/1/1, 6/3/3/2/2/1/1, 3/3/2/1/1/1, 4/3/2/2/2/1/1` across departments of 8 to 10.

**Late rounds** (`scoutingAccuracy.harness.test.ts`, 12 classes, the same three seeds on both sides, rounds 3 to 7): AI clubs 18% [16-20]
before, 16% [16-18] after. GM by stars 41% [39-42] before, 36% [31-41] after. Not reopened; both sit about a point under the target (17-20%, 37-42%).

What was wrong, and what changed:

- **Flat top.** A club's misses, taste and needs moved every kid the same number of places, at first overall and at sixtieth. Kids
  the book had 57th and 106th went in the first six. `boardNoiseScale` (`offseason.ts`) shrinks that at the top, and a club no
  longer reaches far past a clear first name. `plainToSee` (`ceilingRead.ts`) makes the market hard to fool about a kid with a very high ceiling.
- **Finds on one man.** Every report was credited to the first scout whose assignment covered the kid, which was mostly one man. It
  now goes to the scout who filed it; failing that, to the one who watched him and leans his way most (`scoutBehind`).

What did not move, said plainly:

- **The top ten's star rate.** Not fixed. In real careers it went from 19% to 16% (real 33%), which is no change within the noise. Picks 1-3 now
  get better kids by hidden ceiling (mean 84.0 before, 88.9 after), but the top ten as a whole does not make more stars. It already caught about its real share of a class's best. The rate is low because fewer kids grow into stars here at all (6 to 7 a class against about 7.5), and the best
  ceilings often fall well short of themselves. That is the development model (queue item 10), not scouting.
- **Late first-round regulars** (21-32) still come out a little too often (52% before, 48% after, real 40%).

## 6. The GM in the stands (`src/engine/career/gmVisits.ts`)

On a draft kid's page: **Go see him**. The GM goes to his next game with one of his own free scouts, picked for him: one who has
never seen the kid if there is one, the best judge of those. Eight nights a season, booked or gone. A booking can be called off.

- **What it does.** The scout files like on any trip (`applyTripLook`) and the file fills by up to 20 points, never past what that
  many different eyes can fill. The scout writes that night, and the Scout Report tab keeps "Nights you were there".
- **What it doesn't.** No special seat for the GM: the shared blind spot, the scout's own bias and the years ahead all stay.
- **Measured** (fictional world, seeds 2029 and 77, day 95, 401 draft kids with thin files, one visit each): the average miss on
  the ceiling went from 6.5 to 6.1 and from 6.5 to 5.9 points. The read got nearer for 205 and further off for 145. On the top 64 kids,
  whose files are fuller, an earlier 10-point version of the night moved nothing on average.
- With nothing booked, scouts go where they went before. No game, no scout free, or a hurt kid: the booking waits for the next one.

## Checks

- `scoutingFun.test.ts` (pure), `scoutingFun.career.test.ts` (one career on the fictional world, read in order).
- Pools are in the prose audit ("meeting takes").
- Photos: `scoutingFunSnapSave.harness.test.ts` makes the saves, `scripts/dev/scouting-fun-snap.mjs` walks the built app.

## Open for Max

- Two backed kids a class: right number?
- Eight nights a season in the stands: right number?
- The Scout Report tab keeps the star range and grades beside the clues. Taking them off would push harder on "clues, not
  verdicts", at the cost of a number people like.
- A GM who drafts by stars late does a little worse than before (36% against 41%).
