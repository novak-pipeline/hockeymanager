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

- Gap 6, the endless rebuild. *Owner's yes 2026-12-20 ("no endless
  rebuilds"); designed and built in §7.*
- Gap 8, a season away from the game.
- Retirement: *built 2026-12-20 (gmRetire.ts, Career.retireGM).* In the
  offseason the GM can retire from the GM Career screen's Job security panel.
  A confirm, then the farewell (seasons, clubs, record, playoffs, Cups, the
  trade that aged best, his pick with the most NHL games) and the Hall's
  verdict on the builders' bar: already in, first ballot (clears the bar and
  fewer than two builders waiting have more), waits his turn, or short (with
  how many more seasons or Cups it would have taken). He goes on file with the
  departed builders. The career ends there: the save keeps the farewell and
  the calendar no longer moves (Continue and the offseason refuse), the
  simplest honest option, since the game has no spectator mode.

## 7. The rebuild plan: a promise with a clock (gap 6)

Owner decision 2026-12-20: "no endless rebuilds". Real owners sign off on a
rebuild for a few years and then want to see the climb (Buffalo, Chicago,
Columbus, Ottawa: three to five years, then a change if the club is still at
the bottom). Run A shows the game today: six bottom-six finishes, mandates
lowered every September, no warning, three budget raises.

### Design

**Agreeing a plan.** A rebuild becomes a plan the moment the owner signs off
on one: a rebuild or develop-the-youth mandate in September (drawn by the
owner, or pitched by the GM at his interview), the board meeting's
"ask for patience" or "put the rebuild on the table", or Rebuild on the Club
direction panel. The owner writes a letter naming the length, the four marks
and the climb. A club that finished last season at or above where the climb
would take it gets no plan: a youth mandate there is patience with a young
roster, not a teardown.

- **Length.** Three seasons for a roster the GM inherited (his first season
  with the club) or a club in the bottom five; two otherwise, and two for a
  second plan by the same GM at the same club.
- **The climb.** Six places above where the plan started (the worse of the
  roster read and last season's finish), and at least out of the bottom
  quarter; never better than the playoff line is asked. The playoffs always
  count as the climb. From 27th the climb is 21st; from 32nd, 24th.
- **The four marks**, judged at each season review and shown live:
  1. the young core plays: three or more men 23 and under play 40+ games;
  2. the picks stay ours: four or more first- and second-round picks in the
     next two drafts (a club's own is four, so selling the future misses it);
  3. cap room for later: next season's committed payroll at or under 80% of
     the cap;
  4. points rising: five or more points up on last season.
  No mark counts draft position, so a lucky lottery pick buys nothing on its
  own.

**The clock.**

| When | What happens |
|---|---|
| Any season review with a climb | The plan ends as a success. The owner's letter says so, confidence +10, and the budget raise is paid. |
| Inside the agreed length | On plan. The season letter carries one line: season k of n, marks met. The sanctioned-rebuild shield applies as before. A budget raise needs two marks met. |
| End of the last agreed season, no climb | Points rising plus two more marks buy one more season (once), for a club within four places of the climb: last place never buys time (a first autopilot pass extended a 32nd-place club whose points went from 54 to 59). Otherwise the warning: an owner's letter ("We agreed three seasons in 2026..."), a warning on the board's record, patience down to 25. |
| September after the warning | The mandate can no longer be a rebuild: Compete respectably, target = the climb, the text names the plan. No rebuild can be sanctioned (direction panel, board meeting). Budget raises stop. |
| That season, past halfway and more than two places off the climb | The hot seat: an owner's letter, patience to 15, and the job-security line on the board screen says it. |
| Its review, no climb | Real progress (four places or ten points up on last season) holds the clock once. Otherwise: from the hot seat, the firing (the boardroom scene, reason "We agreed three seasons for the rebuild in 2026..."); if the club was on pace at halfway and faded, it starts the next season on the hot seat, in writing, and that review decides. |

**Forgiving.** Never a firing in a GM's first season with a club (the existing
tenure rule). A climb is always rewarded, even from the hot seat. The marks
only ever buy time; missing one never costs anything on its own. Job security
off: the board spares him, says so, and the plan stays. The autopilot is a GM
trying to win: nothing in the plan reads how a season was played, only the
record (finish, points, who played, picks held, cap), so if it is fired the
record earned it, and the harness already takes the next job (interview,
offer).

**Shown plainly.** Club Vision gains a "The rebuild plan" panel: the clock
(one block per season, red past the length), the stage (On plan, Extended,
Overdue, Hot seat) with one line on what it means, the climb against today's
rank, the four marks with today's numbers, the seasons judged under the plan
and earlier plans at the club. The long-term plan card uses the plan's own
years. The owner's letters are variant pools in the game's voice
(rebuildPlan.ts), checked for unfilled slots and banned words.

Code: `src/engine/league/rebuildPlan.ts` (pure), `board.ts` (BoardState.plan,
the review's plan say), `career.ts` (agree, September, hot seat, review,
budget, view), `boardMeeting.ts` (no softer bar once overdue), `gmFiring.ts`
(the plan reason), `BoardScreen.tsx` (the panel).

If September's drawn mandate after the warning is already more ambitious than
the climb (say "finish 8th"), the owner keeps it and adds "The rebuild seasons
are spent." instead of lowering the bar to the climb.

### Measured (autopilot, imported league, six seasons each)

Same seeds before (9e69c9b5) and after. Ranks are final standings out of 32;
"bottom six" is 27th or worse.

| Run | Before | After |
|---|---|---|
| Florida s2029 (run A) | 27, 26, 32, 31, 31, 30. No warning, no firing. | Plan 2026 (3 seasons, climb 22nd). On plan 2026-27; overdue letter after 2028 (31st); hot seat in 2029; fired after 2029 (31st, fourth bottom-six finish in five). Took the open Anaheim job: 12th, playoffs. |
| Florida s2031 | 30, 28, 31, 32, 32, 26. One warning, no firing. | Plan 2026 (3, climb 24th). Overdue after 2028 (32nd), hot seat 2029, fired after 2029 (32nd, fifth bottom-six in a row). Took Tampa Bay, agreed a new plan there. |
| Florida s2033 | 22, 26, 32, 17, 32, 21. No warnings. | Plan 2026 (2, climb 20th). Overdue after 2027 (32nd); 17th in 2028, "the rebuild is over". No firing. |
| Florida s2035 (climber) | 21, 22, 27, 10, 15, 19. | Plan 2026 (2, climb 19th). Overdue after 2027; 10th and the playoffs in 2028 end it. No firing. |
| Florida s2037 | 21, 13, 32, 19, 29, 32. One warning. | Plan 2025 climbed in 2026 (13th); plan 2028 climbed the same year (19th); third plan agreed for 2031. No firing. |
| San Jose s777 (climber) | 27, 15, 10, 8, 5 (Cup), 5. | Plan 2025 climbed in 2026 (15th, conference final). No warning. |
| Anaheim s2029 | 25, 28: fired 2026 by the ordinary rule; Calgary 28, 30, 32, 27. | Same firing; Calgary plan 2027 (3, climb 24th), overdue after 2029 (32nd), 2030 27th with 16 more points: the owner holds the clock. |
| Minnesota s2029 (middling contender) | 1, 8, 7, 11, 9, 10. Two warnings. | Identical: no plan, no effect. |
| Buffalo s2029 (contender) | 5, 3, 15, 2, 8, 11. Two warnings. | Identical. |

Across the nine runs: **bottom-six GM-seasons 22 before / 21 after; firings 1
before (4.5%) / 3 after (14%).** The two new firings both came after four or
five bottom-six finishes and a plan that had run out, warned a season ahead
and put on the hot seat mid-season. No firing after one bad year; no climber,
contender or middling club touched. The longest unpunished run before was five
bottom-six seasons in a row (s2031); after, nobody passes a plan's length plus
two seasons at the bottom. Real NHL GMs at the bottom are let go at roughly
that pace (a rebuild of three to five years, then a change). Both fired
autopilot GMs found an open job in the same offseason; no softlock.

One quirk in s2033's later seasons ran on code before the "no plan above the
climb" rule (a second plan after a 17th-place finish); the current code would
not have agreed it.

### Left open

- The prose-audit harness was not run on the eight letter pools; they pass the
  unit check (no unfilled slots, no banned words, at least three siblings).
- News is capped at 600 items, so the first plan letters drop out of a
  six-season save's inbox; the plan panel keeps the history.
- The cap-room mark can read over 100% for a capped-out roster; it is honest,
  but a bar would read better.
- No screenshot yet of the in-season hot-seat state (the overdue state is
  checked).

## His own contract is his to sign (2026-12-27)

The board used to extend the GM by itself at the season review. Now it makes an offer (`gmContract.ts`
`extensionTerms`, `Career.openExtensionTalks`), and the GM answers it on the GM Career screen until the draft opens.

- **A year left**: an early offer that replaces the last year. After a failed season there is none, and a mail says why.
- **Deal run out**: an offer for the job. Turning it down is leaving on an expired contract: nothing forfeited, the job market opens.
- **Bargaining** uses the interview's rules (`negotiateContract`), three asks, then the offer is final. Clauses he
  already has are free to keep and worth room when he gives one back.
- **Turning down the early offer**: patience -8, confidence -4, clubs with an empty chair call more easily. The next
  summer pays 10% more after a good year, or one take-it-or-leave-it year at up to 20% less after a bad one.
- **No answer by the draft**: the early offer comes down; an expired deal runs one more year at the old salary. A mail
  says which. Continue stops once on the press before the draft. Runs without a GM at the desk end the same way.
