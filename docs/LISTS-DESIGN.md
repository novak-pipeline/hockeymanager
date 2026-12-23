# Player lists: structure and auto-sort

Status: proposed 2026-12-21 (Max: "short lists as a whole ... more structure and organization the player can use,
or some auto sort feature to help them"). Ties into the draft-year list in `docs/DRAFT-PLAN-DESIGN.md`.
Step 1 (stash-and-check) BUILT 2026-12-22 ("Built so far"); purpose lists, tiers, notes, tags, auto-sort and the
spreadsheet tools BUILT 2026-12-23 ("As built").

## Today

Four separate things that all mean "players I care about", each on its own screen with its own rules:
- the scouting watch list ("Priority pins", capped, scouts prioritise them), `ScoutingScreen.tsx`;
- "tracked" scout recommendations (the shortlisted flag);
- the free-agent shortlist (`faShortlist` in career.ts; losses mention a tracked name);
- the PTO/camp shortlist (the AGM's default until the GM edits it).

No folders, no tags, no sort beyond the table, no idea what each list is for.

## Proposal: one Lists hub, many lists

- **One place, "Lists"**, reachable from the sidebar and from any player's right-click ("Add to list ▸").
- **Lists have a purpose**, chosen when made, which decides how they sort and what they show:
  - Draft class (one per year): sorted by the pick he should last to; shows our read, public rank, who's seen him.
  - Trade targets: sorted by fit and cost; shows contract, the owning club's stance, our asset match.
  - Free agents (this summer): sorted by priority; shows ask, interest in us, rivals in.
  - Watch (pinned): the existing scout-priority pins, capped as now.
  - Custom: any name, plain sort.
  The existing four become these lists, so nothing is lost and saves migrate.
- **Structure the GM can use:** tiers inside a list (drag a name into Tier 1 / Tier 2 / Maybe), his own note per
  name, colour tags, and a "why he's here" line (yours, or which staff member added him).
- **Auto-sort, never auto-decide:** a "Sort for me" button per list that orders by the list's purpose and splits
  into suggested tiers, with a one-line reason per move ("down: two scouts now doubt his skating"). The GM accepts
  all, accepts some, or undoes. Staff can also propose adds ("Lind wants Sorensen on it"), shown as suggestions,
  never added silently.
- **Keeps itself tidy:** signed, drafted, traded-away or retired names grey out with what happened, and fold into
  a "Gone" strip; the draft list for a past year becomes a record ("your 2029 list: 3 of your Tier 1 went before
  your pick").
- **Delegators lose nothing:** a GM who never opens Lists gets staff-built lists where the game needs them (the
  draft board, the PTO camp list, deadline targets), as today.
- **Motion:** drag between tiers with cards sliding, auto-sort animates each card to its new place with its reason
  briefly shown, greyed-out names sweep into the Gone strip (same motion rules as the draft screens).

## The stash-and-check player (Max, 2026-12-21: "I just stash a ton of people on my watch list then check it every now and then")

This is the main way the lists get used, so it is the first thing to build:
- **Stashing is free and uncapped.** "Watch" from anywhere adds him in one click, no list to choose; he lands in
  "Watching". Pinning (directing scouts' time, capped) is a separate, deliberate step.
- **Opening the list starts with what changed since you last looked**, at the top, sorted by how much it matters:
  "Sorensen: 9 points in his last 5, two scouts moved him up"; "Kask: injured, out 6 weeks"; "Moreau: his club
  just put him on the trade block"; "Lind: contract runs out in July". Quiet names sit below, unchanged.
- **Gone names fold away** with what happened (signed, traded, drafted).
- **Auto-sort here is a triage, not a ranking:** "Worth a look now" (something changed in our favour, or he's
  gettable), "Keep watching", "Probably drop" (stale, regressed, or out of reach), each with its reason. One click
  clears the "Probably drop" pile.
- Optional: a weekly inbox line, only when something big changed on the list ("3 names on your watch list moved
  this week").

## For the spreadsheet player (Max, 2026-12-21)

The digger gets the tools of a real pro scouting database, all reading only what the GM's scouts actually know
(fog of war stays: estimates and ranges, never hidden numbers):
- **Custom columns:** pick any attribute, stat, contract or scouting field as a column; save column sets as views
  ("Draft: skaters", "Deadline: rentals").
- **Saved searches that refresh themselves:** a filter ("LHD, 18-20, our read 3★+, seen by 2+ scouts, under
  $1M") saved as a live list; new matches are flagged on the next visit ("2 new since last week").
- **Compare:** tick 2-4 names, side-by-side columns with each one's best value highlighted, our scouts' ranges
  drawn as bars, not dots.
- **Trend columns:** form and our read over time as small sparklines (last 10 games, last 3 scout reports).
- **Rank columns per list:** our board rank, public rank, each scout's rank, and the spread between them.
- **Bulk actions:** select many, then tag, move tier, pin, remove, or send to the scouts as a batch ("cover these").
- **Notes and tags searchable:** filter by your own tags and notes ("note contains 'skating'").
- **Export:** copy a list to the clipboard or a CSV file in the saves folder (only what the GM knows; never real
  names unless a mod supplied them).
- **History:** each list keeps a log (added, moved, why), and a past draft list can be scored against what
  happened.

## Built so far (2026-12-22): stash-and-check

- **Watching** (`scouting.watching`, engine `src/engine/career/watching.ts`, UI `src/renderer/screens/WatchingPanel.tsx`
  at the top of Recruitment > Shortlist): uncapped, free. "Watch him" on the right-click menu, the profile's Watch
  button and the search table's eye all stash here. Pins stay capped (40) and separate: "Pin for the scouts" on the
  right-click menu and a Pin button on the profile. Every pin is on Watching; scout-tracked and FA-shortlisted
  names are added too; passing on a report takes him off.
- **What changed since you looked:** each name stores what the GM saw at his last look (public facts plus our own
  read). Opening the list leads with a "What changed" box (the biggest news, one line each), then every row with
  its changes in colour, changed names first. Counted as news: moved clubs / called up / sent down / released,
  hurt 3+ games / back / setback, a heater or a long dry spell since the look (ordinary production is not news),
  a new deal or the last year of one, put on or taken off the block, a new scout report, our scouts moving his
  ceiling by a full star, his play moving a level, first eyes on him, market value tier. No hidden numbers.
  "Mark all seen" (or a row's tick) makes today the baseline; "last looked" is saved per save.
- **Gone** (retired, signed with or drafted by another club out of the free pool, now ours) leaves the live list
  for a collapsed Gone strip with what happened; it folds for good once seen; "Keep watching" brings one back.
- **Triage sort** is the default (Worth a look: something moved in our favour or he is gettable; Keep watching;
  Probably drop: scouts lowered his ceiling, or locked up long term), with "Clear the probably-drop pile" (asks
  first) and the usual column sorts.
- **Saves:** additive fields; an old save folds its pins and shortlists in on first open, with no fake news.
- **Weekly inbox line:** OFF by default, a checkbox on the list turns it on; one line a week, only for big news
  not reported yet.
- Speed: a 500-name list builds in well under 150 ms (test); the built app opens a 270-name list in ~0.4 s.

## As built (2026-12-23): the Lists hub

Recruitment > **Lists** replaces the Shortlist tab (`src/renderer/screens/lists/ListsHub.tsx`; `WatchingPanel.tsx` is
gone, its content is the hub's first list). A rail of lists on the left, the open one filling the rest.

- **It still opens on Watching with what changed.** Nothing else has to be touched. "Watch him" stays one click. When
  the pile holds enough draft kids, block names or free agents, one line offers to make the list ("100 of these are in
  the 2026 draft"); "No thanks" is remembered.
- **Lists:** Watching, Draft class (one per June), Trade targets, Free agents (the same names as the star on the free
  agent screen, kept in step both ways), your own, live searches, and the scouts' capped pins. Right-click > Add to
  list works on any player, own men included. An old save's free agent shortlist becomes the Free agents list.
- **Structure:** Tier 1 / Tier 2 / Maybe by drag or by the bar for ticked names (with Up and Down), your own order,
  notes and tags that belong to the player (so they show on every list), and who put him there. Reading the news on
  one list marks it read on the others.
- **Sort for me** only proposes: every move with its reason, untick what you do not want, Undo afterwards. Draft goes
  by which of our picks he should last to, trade by fit and whether he can be had, free agents by fit and how his camp
  feels, the rest by triage. Staff suggest one name at a time; waving him off sticks.
- **Spreadsheet tools:** about 80 columns (every attribute, stats, contract, ranks per scout with the spread, trade,
  market, note, tags, form and read sparklines), column choice per list, named column sets for every career, sort on
  any column, filter rules on any column plus names, notes and tags, compare 2 to 4 with range bars, bulk actions,
  copy to the clipboard or a CSV in `saves/lists/`, history per list. Search has "Keep as a live list" (up to 1,000
  matches, first 300 shown, new matches flagged).
- **A past draft list** turns into its record: who went where, how many of Tier 1 went before our first pick.
- **Fog:** a column's sort value may only know what its cell prints, a man with no read prints nothing and sinks both
  ways, and rules skip him (`listColumns.test.ts` checks every column). Fixed on the way, because they showed or
  sorted by the true rating: today's stars and the value sort in Search, today's stars on the pins and on Reports,
  and market value in the news. "Our scouts think more of him today" now needs a full star of movement in the read.
- **Where:** rules `src/engine/career/playerLists.ts`, columns, filters and CSV `src/renderer/lib/listColumns.ts`,
  windows `listDialogs.tsx`, export `src/main/listExport.ts`. Saves: `scouting.lists` and `scouting.marks`, additive.
  Column sets and waved offers live on the machine, not in the save.
- **Speed** (270 names): engine 48 ms plain and 97 ms with every column on the fictional league, 73 and 206 ms on the
  imported one; the built app opens the list in 0.3 to 0.4 s. Rows are added as you scroll.
- **Photos:** `scripts/dev/lists-snap.mjs` (also walks the screen and fails when a step breaks), save from
  `listsSnapSave.harness.test.ts`.

Not built: "cover these" as its own bulk order to a scout (the bulk Pin does that job), and the AGM's camp tryout
shortlist stays on its own screen.

## Open calls for Max

1. One Lists hub in the sidebar, or lists kept on their own screens (scouting, free agency, draft) with the same
   structure? (Built under Recruitment, with
   no new sidebar entry.)
2. Proposed: Watching uncapped; pins (scouts' time) stay capped as a separate step. OK? (Built that way.)
3. The weekly inbox line about your list: on or off by default? (Built OFF, with a checkbox on the list.)
