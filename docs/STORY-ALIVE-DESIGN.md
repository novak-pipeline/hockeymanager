# Keeping a long career alive: design for Max's approval (2026-12-20)

Serves EXCELLENCE gaps 9 to 11 and 17 (B4.2, B4.3, B4.5, B5.1, B5.2, B5.5). Story is the #1 priority.
Nothing here changes sim values: it is how the world talks about what the sim already did, plus new choices
(decision events) whose effects are real and small.

## What the measurement says

Prose audit, 4 seasons, seed 2029, real-roster league (`docs/autopilot/prose-audit-stale-2026-12-20.md`):

- 7,717 beats written, 26,782 sentences, only 3,995 distinct shapes: **each sentence shape is reused 6.7 times on average.**
- The worst is the **trade rumour mill**: 2,817 beats in 4 seasons, and its top sentences are each reused
  **200 to 280 times** ("Nobody involved is saying much in public" 277, "The calls are getting serious" 277,
  "Pro scouts from several clubs were in to watch..." 259). A player sees each of them about 70 times a season.
- Next: scouting mail ("scouts have filed a full report on..." 110), standings and score lines (fine as data,
  not prose), waiver notices (64 + 64), "flagged prospects await your call" (79).
- Quality gates are clean: no AI tells, no unfilled slots, em-dashes 0.21 per 100 words. **The problem is depth,
  not writing quality.**

## Pillar 1: depth where it repeats

1. **Rumour mill:** cut the volume first (a rumour about a fringe player at a club you don't follow doesn't need
   a post every few days), then rebuild the pools around the facts each rumour carries: who is calling (named
   clubs when the sim knows them), why (cap, contract year, slump, role, a coach who doesn't play him), the asking
   price in the sim's own currency, the player's own reaction by personality. Target: no sentence shape seen more
   than 8 times a season.
2. **The 30 most-seen lines in the inbox and Feed** get 8+ variants each, chosen by personality, stakes and
   history (a veteran's third trade request doesn't read like a rookie's first), with the shared no-repeat ledger.
3. **Gate:** the prose-audit repetition index drops from 6.7 to under 3.5, no sentence in the top list above
   8 a season, all writing gates stay at 0. Measured, never asserted.

## Pillar 2: decision events (about 50, data-driven)

Moments that ask the GM to choose, each with real and modest effects through existing levers (morale, locker
room, board confidence, media standing, a contract or a trade offer) and remembered later. Examples:
- a player asks to be traded; a veteran wants to be told the truth about his role
- the owner wants a big name signed before the season-ticket drive (limited by the GM contract's clause)
- a dressing-room incident goes public; a player's family wants him closer to home
- a rival GM calls about your best prospect on deadline eve
- a local kid in junior wants a tryout; a retired legend wants a front-office job
- a star asks for his linemate to be kept together, or a goalie asks for more starts
Rules: never more than one a week, never during a beat gate, always with a "let the AGM handle it" escape;
choices come back later as callbacks.

## Pillar 3: the world remembers (Max, 2026-12-20)

Built on records the save already keeps (transactions ledger, Living Ledger, heat ledger, records, history):
1. **Trade trees.** Open any trade and see its ripple: what each player became, where the picks went and who
   was drafted with them, the trades that grew out of it, Cups, records and careers on each branch, and a
   verdict that changes with time ("won by Harbor Point, seven seasons later").
2. **History facts from your own save,** surfacing in match intros, the Feed, the inbox and loading screens:
   "10 years ago tonight, Lindqvist scored four in this building", "teams down 3-1 have come back twice in
   this league's history; you did it in 2031", "the pick you traded for a rental in 2029 is now a 40-goal
   scorer". True to the sim's records, never invented; rare enough to stay a treat (a few a week).
3. **Callbacks:** the rookie who becomes captain, old rivals meeting in a series again, a veteran returning to
   the club that traded him, "where are they now" for men you let go, anniversaries of a Cup.

## Order of work

1. Rumour mill volume and depth (biggest measured win).
2. History facts + callbacks (cheap, uses existing records, big feel).
3. Trade trees (a new view over the ledger).
4. Top-30 line variants.
5. Decision events, in batches of 10, each batch played through with autopilot before the next.

## Needs your OK

- The three pillars and the order above.
- The decision-event list: I write all ~50 as a one-line list first for you to strike or add to, before any
  is built.

## Status 2026-12-21, repeat-shape pass (reports `docs/autopilot/prose-audit-story4-{before,b1,after}.md`)

Same league, seed and four seasons. Before was rerun on the fresh base (other merges had landed).

| | before | after |
|---|---:|---:|
| repetition index | 3.28 | 3.17 |
| prose only | 2.92 | 2.81 |
| prose shapes above 8 in a season | 22 (19 with the harness fixes below) | 0 |
| worst prose shape, per season | 16 (15) | 8 |
| em-dashes per 100 words | 0.24 | 0.24 |
| beats written | 3,410 | 3,408 |

- Free-agent receipts: the loss, leverage and "his number was" lines and the tabled-offer answer line are pools now
  (`contractProse.ts` FA_LOSS_HEAD, FA_LEVERAGE_HEAD, FA_LOSS_PRICE), picked fresh against the season ledger. Each
  receipt names a different man and a different offer, so they stay separate mails; nothing was folded.
- Hot rumours: six more generic lines (`RUMOR_HOT_POOL` rum.hot.k–p). Slow starts: four more generic leads and four
  more cold facts.
- Tournament nights are headed by the man of yours who scored; world-league champions, playoff MVPs and records
  read from small pools (`inboxBeats.ts`). ELC receipts vary the "he reports to" line.
- Columns: two pieces on one day no longer print the same storyline sentence (the pick is salted with the piece
  counter), and the quarter-pole report no longer prints its top story twice.
- Harness: "St. Louis 3" no longer splits into two sentences, and a lower-case "OT loss" result headline counts as
  data, like "OT Loss" did.
- Doubled retirement posts: none in the after run (Jordan Staal's is posted once; 04445f72 fixed it).

## Status 2026-12-21, volume pass (reports `docs/autopilot/prose-audit-story3-*.md`)

Same league, seed and four seasons as the pass below. The rule was volume before words: a post the GM doesn't
need is dropped or folded, and only what is left gets more to say.

| | before | b1 | b2 | b3 | b5 | final |
|---|---:|---:|---:|---:|---:|---:|
| repetition index | 5.01 | 4.14 | 3.60 | 3.38 | 3.33 | 3.34 |
| prose only | 4.69 | 3.75 | 3.22 | 2.99 | 2.96 | 2.96 |
| data only | 10.77 | 10.63 | 9.68 | 9.81 | 9.69 | 9.73 |
| beats written | 5,958 | 4,130 | 3,630 | 3,412 | 3,400 | 3,396 |
| inbox items | 3,356 | 2,749 | 2,693 | 2,689 | 2,676 | 2,675 |
| prose shapes above 8 a season (old rule) | 179 | 97 | 42 | 15 | 15 | 16 |
| same, stricter rule | 227 | 130 | 58 | 21 | 20 | 21 |
| worst prose shape, per season | 38 | 30 | 33 | 18 | 24 | 24 |

The index gate (under 3.5) is met. "Nothing above 8 a season" is **not**. Data is now named by explicit layouts in
the harness (`DATA_LAYOUTS`: score lines, standings and roster rows, ledger lines) instead of "under three words";
the stricter rule counts more prose, and both numbers are printed. Two layouts (national-team roster rows, draft
rows) were added during the pass; without them the final reads 24 shapes, worst 25, instead of 21 and 24. The table
scores every column with the final rule (the early report files used the one before). What still repeats is mostly receipts for the
GM's own free-agent offers ("You lose X to PIT"), and the autopilot bids on far more men than a person would.

Scene gap: feuds and storyline knocks did not share the scene clock, so a rematch could land the day after one.
They do now (`sceneWeekOwed`). Shortest gap between raised scenes over three seasons: 3, 1 and 1 days before, 8, 7
and 7 after. Fewer scenes are raised in a run (69 to 61).

Arcs keep their own no-repeat ledger (`state.used`): their volume would push everything else out of the shared one.
New English lines from this pass are not translated; these pools never were.

## Status 2026-12-21 (branch worktree-agent-a78afa545f01e763b)

Prose audit, 4 seasons, seed 2029, real-roster league (`docs/autopilot/prose-audit-story2-{before,b1,b2,b3}.md`):

| | before | batch 1 | batch 2 | batch 3 |
|---|---:|---:|---:|---:|
| repetition index | 5.61 | 5.52 | 5.40 | 5.13 |
| beats | 6,237 | 6,278 | 6,277 | 5,979 |
| worst prose shape, per season | 80 | 58 | 58 | 34 |
| prose shapes above 8 in a season | 134 | 198 | 193 | 171 |
| writing gates | 0 | 0 | 0 | 0 |

"Above 8" rises at first because a 60-a-season line split into several deep pools is several shapes at 10–25.
The gate (index under 3.5, nothing above 8 a season) is **not met**. What is left: the slump, breakout and
bust-watch lines for the GM's own and division clubs (the "projected for N points" family), free-agent
"N clubs bid for him" and the FA decision line, the scoring-race lines, pace lines.

Decision events: 50 scanned (`decisionEvents.ts`) plus the club scenes. Rules in code: at most one scene a week
(scanned ones ten days apart, two a season per man), none during a beat gate, every scene has "Let the
assistant GM handle it" and an unanswered one goes to him after eight days, effects bounded by
`DECISION_EFFECT_BOUNDS`, answers kept in `decisionMemory` and quoted back by the `ev.callback.*` scenes.
Autopilot: 14 scenes a season, 26 distinct events in four seasons, shortest gap 4 days before the week rule
covered club scenes (fixed after the measure).

History facts added: the homegrown captain line, a yearly "where are they now" for men who left. Series rematch
history, revenge games and Cup anniversaries already existed.
