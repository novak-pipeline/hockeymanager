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

Four commits on `chronicle-record-chases`, each measured with `chronicleAudit.harness.test.ts`
(CA_RUN=1, 4 seasons, seed 2029, Florida); reports in `docs/autopilot/chronicle-audit-{before,chases,build}.md`.

### 1. Record chases (`recordChase.ts`, `recordChaseWords.ts`; Career `emitRecordChases`)

- Books: league single-season (goals, assists, points, wins, shutouts; an established board only), the GM's club
  single-season and rookie marks (imported franchise book first, sim-era lines after three seasons), franchise
  career marks (with a still-active holder's live season added), and the point-streak book (runs of five or more,
  filed when they end and at the rollover).
- Stages: on pace (40% of the schedule, projection 3% and 2 clear of the mark), closing in, tied, broken; each fired
  once (`chase:` keys in the pace ledger, pruned at rollover). The GM's men get every stage; the league only pace
  and broken, as ambient news. Two a day, one per man. Paces use the club's real 82-game schedule.
- Dropped: a league rookie book (relocated clubs' imported marks name the wrong man) and save-percentage chases (no
  imported history: the season-end line now says "the best since 2026–27", never "all-time").
- Fixes: "closing in on 100 career goals" once per milestone (arcs `announced`), the season-end record line in plain
  English. 99 record lines in the first chase run, 35 after the schedule fix.

### 2. Trade trees (`tradeTree.ts`, `tradeTreeWords.ts`)

- Built from the chronicle on demand: player stays / traded on (the return branches off him) / left / retired;
  pick held / used (the man drafted is a branch) / traded on. Four flips deep at most.
- Counting: only seasons after the deal's year, because p.stats files a season under the club a man belongs to at
  the rollover (after the summer's moves). Lines say "No full season for X" rather than "no games".
- History → Trade Trees tab (your deals, then the league's that grew most); profile origin line; five- and ten-year
  looks back at the season review (two a summer). LW4's one-year re-grade removed (the cq ledger already does it).

### 3. History facts

- Clinch, elimination and first-round series win read the club's own season log: "first playoff spot since
  2027–28", "missed the playoffs in each of the last three seasons", "ends a run of four straight playoff seasons".
  Sim-era only, so never "in franchise history". The ten-game streak line no longer says "chasing history".

### 4. Season chronicle (`seasonChronicle.ts`)

- The season's facts (game log, top scorers and goalie, debutants) are captured as the offseason starts, before
  the summer moves anyone; at the rollover the story is closed with the final table and the chronicle's events and
  kept in the save for good (`seasonChronicle` in the snapshot, additive). The current season is told live.
- Beats: opener, longest win run and winless run, biggest win, best and worst month, trades, captaincy and trade
  requests, records and milestones (three first goals at most), injuries, staff changes, the playoff series, the
  Cup, the debut line, the finish, the summer's top-two-round picks and real-money signings.
- History → Chronicle tab, and a "Season chronicle" button on Club Info.

### Prose audit (4 seasons, `proseAudit.harness.test.ts`)

Repetition index 5.44 before, 5.41 after (5,826 → 5,744 beats; 3,901 → 3,886 distinct skeletons); the new chase,
tree and chronicle lines did not add repetition. Reports: `docs/autopilot/prose-audit-chronicle-{before,after}.md`.

### Not done

- Record holder in the building / a player facing his old club as copy facts (revenge games already exist).
- Club win-streak and goalie shutout-streak chases (the streak book holds team runs; nothing reads them yet).
- Per-club split of a mid-season acquisition's numbers: the chronicle leaves such a man out of "led the club".

