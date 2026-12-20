# GM career audit (2026-12-20)

The owner's item: "GM career weight (firing, interviews, reputation, legacy,
GM Hall)". This is a feature-freeze job (docs/EXCELLENCE.md, B4.4 and the
"career worth retelling" bar): deepen what exists. This audit covers how a
GM's career runs today from start to finish, measures it on autopilot, and
compares it with how the job goes for real NHL GMs. Gaps are ranked by what
the player feels.

Code read: `src/engine/league/{gmCareer,gmContract,board,gmCarousel}.ts`,
`src/engine/career/{consequences,boardMeeting,career}.ts` (season review, job
market, interview, approaches, Hall builders), `src/engine/story/hall.ts`,
`src/renderer/screens/GMCareerScreen.tsx`, `src/renderer/components/GMCareerPanels.tsx`.
Earlier design notes: docs/PRESSURE-AND-FIRINGS.md and docs/CONSEQUENCES.md.

## 1. How it works today

| Stage | What exists | Where |
|---|---|---|
| Mandate | Each September the owner sets a mandate from the roster's league rank (cupOrBust, contend, makePlayoffs, competeRespectably, rebuild, developYouth) with a target rank. The preseason board meeting lets the GM promise more or ask for patience. | board.ts `setSeasonMandate`, boardMeeting.ts |
| Hot seat | Every ten match days, confidence moves with rank against target and recent form. Below 35 the board escalates: concern, then a warning, then an ultimatum (three a season at most). Angry fans cost patience. The media "hot seat" belongs to the coach, not the GM. | board.ts, pressure.ts, mediaState.ts |
| Verdict | Season review: exceeded, met, missed or failed against the mandate. A sanctioned rebuild softens a miss to met. In year 5+, still bottom three on a rebuild counts as a miss. | board.ts `seasonReview` |
| Firing | Never in a first season. It needs a trend: a failed season after a prior miss or two warnings, with patience at 20 or below or a warning on file; or three straight misses on an exhausted board. A toggle turns firing off (the board still judges and trims the budget). | board.ts, consequences |
| The scene | The end-of-season review in the boardroom. When fired, the owner adds one fixed line ("You know how this ends...") and the GM chooses "Own it" or "Defend the process". A news item records the dismissal. | boardMeeting.ts `buildSeasonReviewScene` |
| After a firing | Continue is held (hard gate) until he takes a job. The market lists the AI clubs that dismissed their GM that night. If none did, the hottest seat goes. If every seat is a long shot, the worst club takes a flier. A club that fired him in the last five years will not hire him back. The contract is paid out. | career.ts `buildGMOpenings`, beatGates.ts |
| Offers | Interest per club from reputation and club stature: courting, open or long shot. Any courting or open club can be taken with "Take as offered", with no interview. | gmCareer.ts `buildGMJobMarket` |
| Interview | The owner asks for a plan (win now, rebuild, youth, balanced) and up to two follow-ups from the club's situation (tight cap, old core, young roster). The plan becomes next season's mandate. Answers that fit the club move starting board confidence by up to 9. Then a contract talk: salary, term and three clauses, priced against an allowance set by reputation and legacy. **The interview cannot be failed**: every answer gets the job. | career.ts `getGMInterview`, `acceptGMJob`, gmContract.ts |
| Moving while employed | At the review, a GM with reputation 60+ (or 50+ with a playoff season) gets up to one approach (two at 75+) from open seats, until the draft. Leaving mid-contract forfeits the deal and costs 3 reputation. | gmContract.ts `approachesFor` |
| Reputation | 0–100. Cup +14, top 10% +7, playoffs +4, Presidents' +3, missed playoffs −4, bottom 20% −4, a 5% pull toward 50, fired −6. It decides job interest, approaches, salary, the contract allowance and up to +5 on coach candidates. A second, separate number ("standing", the anti-cheese meter) tilts every trade table. | gmCareer.ts, gmReputation.ts |
| Identity | Labels from habits (Wheeler-dealer, Drafter, Cap wizard, Players' GM, Patient builder, Win-now gambler, Promise-breaker, Hard bargainer). Agents read Players' GM and Promise-breaker; rival GMs read Hard bargainer. | consequences.ts |
| Legacy | One score: Cups ×30, conference finals ×8, playoffs ×3, turnarounds ×15, finished rebuilds ×10, draft wins ×4, +1 a season. Shown with a label and a journeyman checklist. | gmContract.ts |
| Hall | The Hall votes builders (coaches and GMs) each June. The user GM is in the pool once he has 6+ seasons (score = seasons ×3 + Cups ×12, bar 55). The plaque names only his current club; nothing marks his induction differently from an AI GM's. There is no retirement. | hall.ts, career.ts `hallBuilderPool` |

## 2. Measured on autopilot

Imported 32-club league, `AP_RUN=1 AP_SEASONS=6`, output in scratch folders.
The autopilot is a bot GM trying to win; it does not use any exploit.

**Run A, Florida (seed 2029), the bad run.** Finishes 27th, 31st, 31st,
32nd, 32nd, 26th. Six seasons out of the playoffs, record 165-327.

- Mandates: competeRespectably (#22), then rebuild, rebuild, rebuild,
  developYouth, developYouth (targets #26–#32). The owner lowered the bar
  every September to wherever the roster already was.
- Board warnings: **0** in six seasons. Firings: **0**. Patience never under 53.
- The owner raised the budget three times (the "met mandate" reward) and wrote a
  season letter each year.
- Reputation fell from 45 to **8**, which the game calls "Unproven", for a man
  six years in the chair.
- Legacy 10, "Just getting started". Labels: Drafter and Patient builder. He
  drafted Landon Dupont first overall (407 NHL games by 2030).

**Run B, San Jose (seed 777), the turnaround.** 27th, 20th, 18th, 10th, 7th,
1st (125 points). Two conference finals, no Cup.

- Mandates went from developYouth/rebuild to makePlayoffs and then contend. No
  warnings, no firing.
- Reputation 64 ("Respected"), legacy 96 ("Proven builder"), one turnaround,
  Drafter and Cap wizard labels.
- Approaches: **one** in six seasons (2030, after the 125-point year).
- Trade books: 13 significant trades; the Forsberg and Willander trades re-grade
  as clear wins, the Smith and Misa trades as clear losses.

**Firings in earlier calibration** (docs/PRESSURE-AND-FIRINGS.md, 10-season
runs): 1–3 user firings per run, always after a sustained slide against a
playoff or respectability mandate. The firing path works; it fires when the
owner asked for results and did not get them.

**League churn** (both runs): 5.2–6.2 head-coach changes and 1.0–1.5 GM
dismissals per season. The carousel is in band.

## 3. Against the real job

| | Real NHL GMs | The game today |
|---|---|---|
| Tenure | Average around five seasons; a few run decades (Poile in Nashville, Lamoriello in New Jersey, Holland in Detroit). | Unlimited if the owner keeps lowering the bar (run A). Firings in calibration came after 2–5 seasons. |
| What gets a GM fired | Repeated playoff misses; a rebuild that shows no progress after 3–4 years; a new owner or president; rarely one bad season. | Repeated misses against a playoff or respectability mandate. A rebuild that never progresses is never judged until year 5, and even then one decent year clears it. |
| How it is done | Owner or president tells him in person; a press conference follows; the GM usually speaks within days. Contracts are paid out. | One fixed line in the review, a news item, the contract paid out. |
| What a fired GM does | Many work again: Chiarelli (Boston to Edmonton within weeks), Hextall (Philadelphia to Pittsburgh), Dubas (Toronto to Pittsburgh within a month), Holland (Detroit to Edmonton), Waddell (Carolina to Columbus). Others never do. | Always rehired at once; a takeable seat is guaranteed. Good for fun; it needs to feel earned. |
| Interviews | A search with several candidates: assistant GMs, former GMs, player-personnel directors. Finalists meet the owner, present an assessment of the organisation and a plan, and answer for their record. Many interviews end without an offer. | One owner, a plan question and two club questions. No rival candidates, no questions about the record, no way to fail. |
| Reputation | Reputation is what other people say: owners hire it, agents steer clients by it, other GMs take or skip calls. | A number that changes offers and salary. The player is never told what it does. |
| Legacy and Hall | Builders go into the Hockey Hall of Fame for Cups and decades of work (Lamoriello 2009, Rutherford 2019, Holland 2020, Poile 2024). Their careers are remembered by the clubs they built and the players they found. | One score and a label. A Hall induction is possible and unmarked. |

## 4. Gaps, ranked by what the player feels

1. **The firing is a news item, not a scene.** The worst moment of a career is a
   stock line. Nothing in it is about his own record: not the finishes, not the
   warnings, not the promises, not what he built. *Fixed, commit 1.*
2. **Interviews decide nothing.** Every non-long-shot seat hires him, and "Take
   as offered" skips the interview. The questions never mention his record, there
   is no other candidate, and no answer loses the job. A job search has no
   tension. *Fixed, commit 2.*
3. **Reputation is invisible.** It changes offers, salary and contract leverage,
   but the GM Career screen shows only a number and a tier. It does nothing for
   owner patience, agents or rival GMs, the things a real GM's name buys. The
   tier names also misread long careers: run A's six-year GM reads as
   "Unproven". *Fixed, commit 3.*
4. **There is no legacy to look at.** The game keeps everything needed (stints,
   draft provenance, re-graded trades, playoff seasons, Hall votes) and shows one
   number. *Fixed, commit 4.*
5. **The Hall does not know the user.** He can be voted in as a builder, but the
   plaque names only his last club and the night is an ordinary news item.
   *Fixed, commit 4.*
6. **A losing run without end costs nothing** (run A: six bottom-six finishes,
   zero warnings, three budget raises). The September mandate always follows
   the roster down. Left open; see §6.
7. **Approaches are rare** (one in six seasons for a 27th-to-1st turnaround).
   This is close to real (successful GMs seldom leave mid-contract), so it is
   left alone.
8. **No time away.** A fired GM cannot sit out a season as an adviser and come
   back. Left open.

## 5. What changed

Each fix is its own commit on this branch. Checked with targeted vitest, the
fresh-cache tsc counts (175 web / 155 node, at the ceiling and not above it)
and screenshots of the built app (scripts/dev/gm-career-snap.mjs, isolated
user data, off-screen, muted).

| Gap | What the player sees now | Code |
|---|---|---|
| 1. Firing is a stock line | The owner tells you in order: the decision, the reason your record supports (a run of finishes, the letters he wrote, a single bad year), September's promises read back, the pick or trade you leave behind, the payout, then the AGM on how many chairs are open. Last word: shake hands (+2 reputation) or say what you think (free). | gmFiring.ts, boardMeeting.ts |
| 2. Interviews decide nothing | Owners ask about your own record (the firing and your real finishes, a contract you walked out of, broken promises, a Cup, rebuilds, trading, drafting) as well as their club. You see who else is in the room (their assistant GM, a GM let go elsewhere this summer) and where your name puts you. An open seat goes to the better case; lose it and the other man gets the chair, by name. Courting, approaching and the one "Will hire you" club always offer, so a firing never dead-ends. Autopilot interviews too (checked on a forced firing: took the Florida job, no softlock). | gmInterview.ts, career.ts interviewGMJob |
| 3. Reputation invisible | "What your name does" panel: interview starting score, board patience each September, free-agent pull, trade-table trust, coach pull, contract ask points. Above 50 these buy room (max +10 patience, +1% offer weight, +4 trust); under 50 nothing is taken away beyond jobs and contract room. A low name after 3+ seasons reads "Out of favour", not "Unproven" (run A: rep 8 after six seasons). | gmCareer.ts reputationEffects |
| 4. No legacy page | "Your legacy" panel: the Hall's builder bar (3 a season, 12 a Cup, bar 55) and how far off you are, your picks who have played NHL games (run A: Dupont #1, 407 GP; Schultz #4, 321 GP), trades graded with hindsight (run A: 5 judged, 0 won, 5 lost, the worst named). Career history gains each club's best finish and playoff runs. | career.ts getGMLegacy, gmLegacy.ts |
| 5. Hall doesn't know you | When the vote includes you: a June letter and a November night letter written from your record (seasons, every club, Cups, your best pick in the third row), a chronicle line, and a plaque that names every club you ran (it named only the last one). | gmLegacy.ts, hall.ts builderLine |

## 6. Left open

- Gap 6, the endless rebuild. A fix would cap how many sanctioned rebuild
  seasons an owner gives (real owners give 3–4) and then ask for progress
  (a target some places above last season). It changes board calibration
  (docs/PRESSURE-AND-FIRINGS.md), so it needs its own measured pass and the
  owner's yes, given the fun-over-realism rule.
- Gap 8, a season away from the game.
- Retirement: there is no "retire" action, so the Hall can only come while the
  GM is active (real builders can go in while active).
