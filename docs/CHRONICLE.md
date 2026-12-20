# The season chronicle and record chases

Serves STORY-ALIVE-DESIGN pillar 3 ("the world remembers") and EXCELLENCE B4.2/B4.3/B5.x. Nothing here touches
sim values: it is how the save talks about what the sim already did.

## Phase 1: what a long save remembers today (measured 2026-12-20)

Harness: `src/engine/story/chronicleAudit.harness.test.ts` (`CA_RUN=1 CA_SEASONS=4 CA_TAG=x`), real-roster league,
seed 2029, user club Florida, 4 autopilot seasons, 217 s. Report: `docs/autopilot/chronicle-audit-before.md`.

### What it keeps

| memory | where | size after 4 seasons |
|---|---|---|
| World chronicle (trades with asset lists, draft picks with the trade that moved them, series, Cups, awards, retirements, coach/GM changes, storylines, promises) | `story/chronicle.ts`, snapshot `chronicle` | 1,600 events; 265 trades, 672 picks |
| Player provenance (drafted by, every change of club) | chronicle | 1,089 players |
| All-time head to head per pair, series included | chronicle | 496 pairs |
| League record book: single-season top 10 (G, A, P, W, SV%, SO), career top 10, season archives, awards, legends, Hall | `story/records.ts` | real imported marks (Gretzky 92/163/215) |
| Club record book (career, single season incl. PIM, longest serving), honours, captains, club seasons, legends wall | `career/clubPages.ts`, `story/clubStatus.ts` | built on demand from archived lines + the imported franchise book |
| User trade books with 1- and 3-year re-grades, profile hindsight lines | `cq.trades` in career.ts | 5 books, 4 re-graded |
| Draft classes with 3- and 5-year re-grades | `draftGrades` | |
| Career milestones (100/200... goals, 500/1000 points, games, shutouts) | career.ts `emitCareerMilestones` + arcs `milestoneWatch` | |
| Season Wrapped + Yearbook (user-centred cards) | `story/wrapped.ts` | |

### What it says about it (5,826 beats; 579 cite history)

- **Record chases do not exist.** In 4 seasons: no club record chase, no franchise career chase, no rookie chase,
  no streak against a book. The league pace watch (all-time #1 only, two thirds of the season gone) fired **0**
  times. Records appear only at season end, in the archive: "Jakub Dobes breaks the all-time league record for
  single-season wins with 51" arrives after the season, never as a chase during it.
- **A false record.** Save percentage has no imported mark, so the board is the save's own seasons only; still,
  ".925" (2027) and ".932" (2028) were announced as "the all-time league record", and in broken English
  ("recorded .925 save-percentages").
- **Milestone approach spam.** "Zemgus Girgensons closing in on 100 career goals" ran 4 times at 91 goals in 9 days;
  Ian Cole's 1,000th game 4 times. The approach arc is evicted by the arc cap and re-created; nothing remembers it
  was told.
- **The same trade re-graded twice.** The LW4 one-year re-grade ("FLA trade 2029 R1 (FLA), 2027 R2 (FLA)... to SJS
  for W Igor Chernyshov") and the consequences re-grade ("How the Chernyshov trade has aged") both ran for the
  same deal in the same week. The first reads like a ledger dump.
- **No trade trees.** The chronicle links a pick to the last trade that moved it, but nothing follows a deal past
  one hop: a player flipped again, a pick used and the man it became, what each branch produced. Only the user's
  own "significant" deals (`cq.trades`, capped at 80) are re-graded, at 1 and 3 years, never later.
- **History facts are nearly absent from copy.** Three "since" lines in 4 seasons, all a tenure year on a status
  card. No "first playoff spot since", no "first series win since", no Cup drought, no record holder named when
  a mark falls. The win-streak line at 10 says "chasing history" without checking any book.
- **No season story.** Past seasons survive as one archive row (champion, Presidents', the user's rank, three
  leaders). The user's own season (the streaks, the trades, the debuts, the records, the run) is not kept as a
  story anywhere; Wrapped is a one-off card deck, not a page you can go back to.

### What a long-save player expects and doesn't get (ranked)

1. A record chase as it happens: "on pace for the club record", "two away", "ties it", "breaks it", for the GM's
   own men first and the big league marks for anyone, true to the books.
2. The season told as a story, kept for every season: the run, the trades, the debuts, the records, the injuries,
   the playoff exit or the Cup.
3. Trade trees: what every asset became, years later, and a verdict that moves.
4. History in the copy where it fits: droughts ended, the last time, the record holder.
5. Milestone and record lines that are told once, in good English, and are true.

## Phase 2: what was built

See the commits on the branch; each section below is filled in as it lands.
