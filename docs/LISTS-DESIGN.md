# Player lists: structure and auto-sort

Status: proposed 2026-12-21 (Max: "short lists as a whole ... more structure and organization the player can use,
or some auto sort feature to help them"). Not built. Ties into the draft-year list in `docs/DRAFT-PLAN-DESIGN.md`.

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

## Open calls for Max

1. One Lists hub in the sidebar, or lists kept on their own screens (scouting, free agency, draft) with the same
   structure?
2. Proposed: Watching uncapped; pins (scouts' time) stay capped as a separate step. OK?
3. The weekly inbox line about your list: on or off by default?
