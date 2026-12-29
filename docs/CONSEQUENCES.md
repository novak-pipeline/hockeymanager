# Consequences — the world answering the GM's choices

Status 2026-12-13. Code: `src/engine/career/consequences.ts` (rules + saved
state), `src/engine/career/consequenceWords.ts` (every pool),
`src/engine/league/gmContract.ts` (the GM's contract, money, legacy,
journeyman track, approaches), wired into `career.ts` in the section
`CONSEQUENCES (docs/CONSEQUENCES.md)`. UI: `src/renderer/components/GMCareerPanels.tsx`
on the GM Career screen; the firing toggle also sits on the new-career contract
step (`ClubPickerScreen.tsx`). Measured with `consequences.harness.test.ts`.

Rules held throughout: fun over realism; normal play and autopilot are never
penalised; only exploit patterns cost anything and they fade; the GM signs
contracts himself; prose from facts, pools with equal-specificity siblings and
the save's no-repeat ledger (`pickSeasonal`) or `renderStable`.

## What changed

### 1. Rival GMs remember fleecings
Before: every done deal gave the partner +6 relationship and +1 league standing,
whatever its value. Now (`cqTradeDone`):
- The deal's edge is measured by the shared market currency (`playerValue` +
  `pickValue`, the same `packageValue` the trade desk uses):
  `margin = (got − gave) / max(15, mean size)`.
- Trust: fair deals and overpays still build +6 (+8 for a clear overpay); past
  a 0.15 edge it falls linearly to −14 (`trustDelta`). League standing +1 for a
  fair deal, 0 for a first fleecing, −1 for a repeat.
- A fleecing is `margin ≥ 0.4` (about 1.5x by market value). One is fine. Two
  inside three seasons with the same club make his GM set a higher bar
  (+0.08 on his acceptance threshold, +0.15 from three) through a new optional
  `grudge` arg on `evaluateProposal` (absent = byte-identical behaviour).
- It shows: his phone tone (the talk layer already reads the relationship),
  a line before every non-yes answer ("After the Smith trade last year, you'll
  pay full price"), a "Last deal" line in the GM relationships table, and the
  AGM's warning in the inbox after a lopsided deal (first vs repeat pools).
- A GM labelled Hard bargainer (2+ fleecings in three seasons) pays +0.03
  everywhere: word gets around.

### 2. Revenge games
A player traded between the user's club and tonight's opponent within two
seasons carries +2 form into the first meeting (`applyRevengeForm` →
`condition.ts` reads form at 1% a point, so ×1.02 on his composites for one
game), restored straight after the sim. Nothing in `src/engine/agent` changed.
If he stars (goal, two points, or a 30-save win) the Feed gets a callback
("Moved in February, two goals tonight against the club that traded him"),
both directions (`side: against | for`).

### 3. Trade hindsight
Every significant user trade (either side worth ≥ 20 market points) goes on the
books with both sides' values and the players' production with their new clubs
(banked each season review). At 1 and 3 seasons it is re-graded
(`regradeVerdict` on value now + production) with no cap on how many trades:
a beat-writer piece on the Feed, a staff-meeting line from the AGM at the next
meeting (new `tradeHindsightInfo` finding), and "Acquired from X: … One year on:
a win for us" on both players' profiles.

### 4. Coach hires
`coachHired` is now written to the chronicle for every bench change (user hires
and the AI carousel), so Wrapped's coaching-carousel card sees hires. A coach the
user hired is graded at the season review against the roster rank he inherited
(`coachLetter`): a Feed piece in his first year, a small board-confidence nudge
(+3 for A/B, −3 for F), and a line in the owner's season letter.

### 5. GM identity (B4.4)
`deriveIdentity` reads the last three seasons of habits: Wheeler-dealer (8+
trades, 5+/season), Drafter (own draft classes re-graded B+ or better beat the
C-or-worse ones), Cap wizard (top-third finish on a bottom-half payroll),
Players' GM (3+ kept promises, ≤1 broken, room morale ≥ 60), Patient builder
(3+ seasons, ≤3 trades/season, ≤1 top pick out), Win-now gambler (3+ first/
second-round picks out and 2+ veterans in), Promise-breaker (2+ broken and more
broken than kept), Hard bargainer (2+ fleecings). Shown with the reason in
numbers on the GM Career screen; a columnist names a new label once per club;
agents read them (Players' GM: +0.01 free-agent pull and −3% asks;
Promise-breaker: +6% asks and the agent says he wants it guaranteed); rival GMs
read Hard bargainer.

### 6–11 (additions)
- 6 The one that got away: a skater you traded away or let walk in the last
  three seasons scoring 60+ elsewhere, or the man taken one pick after yours
  out-scoring him by 40%+; and the brag when your pick out-scores the next three.
  At most two a season, once per player.
- 7 Fans: trading the captain or a four-season top-three player costs 4 fan
  interest and a Feed piece; trading for a man who becomes your best player
  (75+) adds 3. Fan interest already drives attendance and the owner budget.
  The 3D crowd does NOT read attendance today (no attendance input in
  `src/render3d`); that link belongs to the 3D agent.
- 8 The room: a captain/alternate or 80+ leadership man traded away costs 4 room
  morale, a 30+ veteran leader in adds 3, each with a named teammate's quote.
- 9 Loyalty: a player you kept a promise to asks 5% less on his own extension
  or re-sign and his agent says why; when you change clubs, a former player you
  kept your word to speaks for you (not if you are a Promise-breaker).
- 10 The owner's season letter: best and worst trade of the year by market
  edge, the hired coach's grade, the first pick of the class, your pay and
  bonuses, and a sign-off by verdict.
- 11 Rewards: a met mandate raises next year's owner budget 2%, an exceeded one
  5% (three times a stint at most); men on the staff market ask up to 5% less of a GM with a name
  above 50. How good they are is the same for every club.

Also fixed in passing: the Living Ledger's grudge lines were pushed into the
negotiation's numeric hint list and never reached the screen; they now show
with the opening lines (`tableNotes`).

## Phase 2: playstyles and the journeyman career

- A. GM contract and earnings (`gmContract.ts`): salary $0.9M–$4.5M from
  reputation, the owner's budget rank and legacy; 2–4 years; bonuses scale with
  salary (playoffs, per round won, Cup, mandate exceeded); fired with years left
  = paid out in full; resigning or leaving for another job forfeits the rest.
  Paid at each season review; extended automatically when it runs out while he
  still has the job. GM Career shows the deal, the clauses, the last earnings
  lines, the career total and earnings per stint.
- B. Career metrics: total earnings, clubs managed, legacy score (Cups ×30,
  conference-final runs ×8, playoff seasons ×3, turnarounds ×15 — a club whose
  roster ranked bottom five when he took over reaching the playoffs — rebuilds
  that reach the playoffs within three seasons ×10, a winning draft record ×4,
  +1 a season) and the identity labels. The journeyman track: managed 2/3/5
  clubs, turned 1/2/3 around, winning seasons with 2/3 clubs, Cups with 2.
- C. Voluntary moves: at the season review an employed GM with reputation 60+
  (or 50+ with a playoff season) gets up to one approach (two at 75+) from the
  open seats; the seats wait for him until the draft opens. Taking one forfeits
  the rest of his deal, costs 3 reputation if mid-contract (+4 after a
  top-third finish), and the old club's press reacts.
- D. Firing toggle: "Board can fire you: On/Off" on the new-career contract step
  and on GM Career (Job security panel). Off: the board still judges, warns,
  loses patience and trims the base budget 5% in a season it would have fired
  you, and says so in the review; it never dismisses. Saved in
  `CareerSnapshot.consequences.boardCanFire`; old saves default to On.
- E. Resign: on GM Career in the offseason, with a confirmation stating years
  left and the money forfeited; the job market always has at least one
  non-long-shot seat (the existing `buildGMOpenings` guarantee).
- F. Job interview: the owner asks your plan (win now / rebuild / develop youth /
  balanced) and up to two follow-ups chosen from the club's real situation
  (cap space under 4%, a top six averaging 28.5+, a young or bottom-five
  roster). The plan becomes the board's mandate for the season (a pitched
  rebuild is sanctioned); answers that fit the club's facts start the board up
  to +9 confidence.
- G. Negotiate your contract: salary (0.9–1.4x the offer), term (1–5) and three
  clauses — final say on the head-coach hire, a budget floor (95% of base),
  no meddling. Each costs ask points; reputation and legacy decide the
  allowance (`askAllowance`). Enforced now: the budget floor at the rollover,
  no-meddling blocks owner directives.

### Hook for meddling owners (another agent)
`Career.ownerMayMeddle(kind)` with kind `'directive' | 'roster' | 'coach' |
'budget'` returns false when the GM's clauses forbid it ('coach' →
coachFinalSay, 'budget' → a budget floor exists, 'directive'/'roster' →
noMeddling). Every owner intrusion should ask it first. `Career.gmClauses()`
returns the clauses. Read-only data for achievements / Hall of Fame / career
options: `Career.consequences` (earnings, stints' money, legacy inputs, identity
labels, trade books, journeyman tallies) and `getGMProfile()`.

## Measurements (2026-12-13/14)

Autopilot, imported 32-club league (nhl-ehm), seed 2029, 5 seasons per club,
`CQ_RUN=1 CQ_SEASONS=5 CQ_TEAMS=top,mid,bottom CQ_FIRE=on|off`. Top = CAR,
mid = MTL, bottom = CGY (by roster strength). Before this work every one of
these callbacks fired 0 times (they did not exist); the only "before" rule was
+6 relationship / +1 standing on every done deal.

### Fires per season (mean of 5 seasons)

| callback | top (CAR) | mid (MTL) | bottom (CGY) |
|---|---:|---:|---:|
| user trades (context) | 1.8 | 1.8 | 0.4 |
| fleecing (trust hit) | 0 | 0 | 0 |
| grudge line on the phone | 0 | 0 | 0 |
| revenge game (form bump) | 2.8 | 2.4 | 1.2 |
| revenge callback (he starred) | 0.6 | 1.2 | 0.4 |
| trade re-grade (books) | 2.8 | 2.2 | 0.4 |
| trade re-grade staff-meeting line | 1.8 | 1.0 | 0.4 |
| coach graded | 0 | 0 | 0 (autopilot never hired a coach) |
| identity label announced | 0.6 | 0.4 | 0.6 |
| one that got away / brag | 0.6 | 0.4 | 0.6 |
| room reaction (leader in/out) | 0.2 | 0.2 | 0 |
| fan reaction | 0 | 0 | 0 |
| owner's season letter | 1 | 1 | 1 |
| budget raise (reward) | 0.4 | 0.4 | 0.6 |
| approaches (offers) | 1.2 | 0.4 | 0 |

The Feed carries at most three re-grades a season (the biggest deals; added
after the first run showed up to six in a busy year); the rest reach profiles
and the staff room. Autopilot never fleeced anyone: by the market currency its
deals stayed inside the fair band, so normal play pays no penalty. The exploit
path is measured separately:

- Grudge probe (`grudgeProbe.test.ts`, 150 one-for-one offers across a league,
  same seeds, only the grudge changes): partners accept **42.7%** with no
  grudge, **33.3%** after two fleecings, **28.7%** after three.
- Career test: one robbery costs trust (relationship below the fair-deal level),
  the second puts a premium on the club and "full price" in the relationship
  view and on the phone.

### GM earnings by club tier (5 seasons, salary + bonuses)

| tier | club | per season | 5-season total |
|---|---|---:|---:|
| top | CAR | $3.9M–$4.8M | $21.4M |
| mid | MTL | $3.0M–$5.1M | $17.9M |
| bottom | CGY | $1.75M flat | $8.8M |

GM pay is the GM's own ledger; it does not touch the club's budget or cap, so
economy anchors are unaffected. League-wide AI-AI trade volume is unchanged by
construction: the grudge applies only to offers the user's club makes, and
`evaluateProposal` is byte-identical when `grudge` is absent.

### Offers and firings

- Offers over 5 autopilot seasons: good GM (top) 6, average (mid) 2, poor
  (bottom) 0.
- Firings over 15 autopilot seasons: 0 with job security on, 0 with it off (the
  autopilot never runs a board to the edge; both runs were identical, so the
  toggle costs autopilot nothing). With a board armed to fire (two failed
  seasons, warnings, no patience; `consequences.career.test.ts`), On dismisses
  the GM and pays out the deal; Off keeps him, says so in the review, takes
  10 more patience and trims the base budget 5%.

### Prose

Prose audit, 2 seasons (`PA_TAG=consequences`, report
`docs/autopilot/prose-audit-consequences.md`): repetition index 4.12, every AI
tell at 0, none of the new lines in the most-repeated tables. The first harness
pass found and fixed: "Vancouver Canucks's" (now `possessive()`), lowercase
sentence starts ("a year on,"), deals named "the a 2026 3rd deal" (now named
for the biggest player: "the Chmelar trade"), pick lists repeated three times
(now "Three picks went to Los Angeles Kings"), a brag and a "got away" for the
same traded player, the owner promising a budget rise past the cap on raises,
and credit for draft classes made before the GM arrived.

Samples (autopilot, after fixes where noted):
- Revenge: "Seth Jarvis makes Carolina Hurricanes pay — Traded in February.
  Back in the building tonight with Vancouver Canucks, and two assists on the
  scoresheet."
- Revenge (for): "Jack Hughes against his old club: a goal and two assists —
  The February trade looks good for Montreal Canadiens tonight."
- Room: "Ryan O'Reilly brings a voice to Carolina Hurricanes — Jordan Staal:
  'We needed someone who's been there. He talked for two minutes after practice
  and everybody listened.'"
- Re-grade (post-fix run): "The Lardis trade, a year later: a robbery — In
  January 2026, the deal with Chicago Blackhawks looked close. It doesn't now.
  Nick Lardis: 49 points in 82 games since the trade. Two picks went to Chicago
  Blackhawks."
- Owner letter: "The one I'd take back: the Lafrenière trade with New York
  Rangers. / The draft: Landon Dupont at 2nd overall leads the class. / You
  earned $2.9 million plus $1.9 million in bonuses."
- Identity: "Anton Hollis gets more per dollar than anyone — Carolina
  Hurricanes finished 8th in 2026 with the 17th-highest payroll."
- Approach: "Columbus Blue Jackets come calling — 2 years at $4.1 million.
  Their roster projects 15th. Answer on the GM Career screen before the draft."
- Got away: "Cole Caufield, the one we let go — You traded him to Calgary
  Flames in 2027. This season with Calgary Flames: 38 goals and 73 points in 78
  games."

## What's left

- Coach grades, fan reactions and fleecing never fire on autopilot (it neither
  hires coaches nor exploits trades); they are covered by tests, not measured
  in play.
- The 3D crowd does not read attendance; fan mood reaches attendance and the
  budget only.
- Rival-initiated offers to the user don't yet read the grudge (only the
  user's own offers and the asks do).
- In-career toggle lives on GM Career, not the Settings screen (another agent
  was rewriting Settings).
- Not verified in the running app (no ui:snap pass over GM Career); the screens
  typecheck and the engine paths are tested.
