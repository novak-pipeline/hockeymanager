# The draft, made simple: one plan, pick by pick

Status: proposed 2026-12-21; BUILT 2026-12-22 (see "Built 2026-12-22" at the end). Replaces the war room's agenda of
separate items.

## The problem

Max, 2026-12-21: "we're trying to make things too specific. We simply need clear information passed to the user on
how to approach the draft based on scout recommendations."

Today the war room is a 20-row board, then up to eight agenda items (locks, scout pitches, splits, sleepers, red
flags, the plan, the trade chart). It is built around the first pick only. The Draft screen adds three tabs, one of
them combine numbers that rarely change a pick. A player with a 54th pick and three later ones has to work out for
himself what his scouts actually want him to do.

## The goal

When the war room opens, the player reads in ten seconds what his scouts want to do with every pick he holds and why,
agrees in one click, or changes it. Everything else is detail behind a button.

## What the player sees

### 1. The war room: the scouts' plan

One card, spoken by the head scout, one line per pick held:

> **Final board for 2029. Here's how we'd play it.**
>
> **54th (round 2):** One of MacEwan, Svensson or Prilkin should be there. MacEwan's our guy: 34 goals in the NAHL.
> **118th (round 4):** Ogilvie. The lists have him 300th, we have him 22nd. We wait for him.
> **127th (round 4):** Best player left on our list.
> **182nd (round 6):** Best player left on our list.
>
> *If you want Ostrovsky, moving up costs the 54th and the 118th. Say the word and I'll make the call.*

Below the card, two buttons:

- **Go with the scouts' plan** (yellow, the default)
- **Adjust the plan**

At most one extra line, and only when it is real:
- a red flag on a named target ("MacEwan's interview worried us"), or
- a need ("we're thin in goal, so I'd lean goalie at 118th").

### 2. Adjust the plan

The same card with each pick line editable:

- each pick: choose a target from the 3–5 names the scouts give for that slot, or "best available";
- strike a name ("not on our list");
- the trade-up line becomes a button that opens the trade builder with the picks already loaded;
- "See the full board" opens the scouts' board (below). That is the only place the long table lives.

### 3. The scouts' board (the Draft screen)

One table, two tabs only: **Our board** and **Best available**.

- First two columns: **Our scouts #** and **Analysts #**, side by side, with ▲/▼ where they disagree.
- Third column: **At our pick**: "Gone", "Coin flip", "There at 54th", "There at 118th".
- The combine stops being a tab. On the row: an interview chip (Impressive / Concerning) and a ▲/▼ "combine riser" or
  "faller" mark where testing moved a kid. Raw sprint and strength numbers go to the player profile.
- Our scouts' top names that will be gone stay on the board, greyed and marked "Gone"; nothing vanishes.

### 4. Cadence

- Awards night: the Continue button reads **Continue to the pre-draft war room** and stops there (a hard gate,
  built 2026-12-21).
- In the room, Continue asks: **Let the head scout run it** / **Stay in the room**.
- Draft day: when a pick comes up, the plan's line for that pick is shown above the board ("Plan: MacEwan, else
  Svensson, else best available"), and the auto-pick follows it.

## The rules behind the card

All from data the game already has; no new system.

| Pick line | Rule |
|---|---|
| Who is "there" at a pick | Public rank later than the pick minus 2 (today's `availabilityAt`). |
| The names for a pick | The 3 highest on our board who are "there" at that pick and not already named for an earlier pick. |
| "Our guy" | The first of those three. One clause of why: production, a tool, or "the room agrees". |
| A sleeper line | A kid we rate 12+ places above the public, seen by our scouts, "there" at a later pick. Named on that pick's line instead of the top three. At most two sleeper lines in a draft. |
| "Best player left on our list" | Late picks (round 4+) where no name stands out. |
| Trade-up line | The best kid on our board who will be gone, that our other picks can pay for on the trade chart. Shown only when affordable. |
| Red flag line | A named target with a concerning interview or medical. |
| Need line | Only when the system is really short at a position (today's deficit). |

The plan the card shows is exactly the plan the draft runs: one source, so what the scouts said and what happened
on draft day always match.

## What goes away or moves

| Today | After |
|---|---|
| "The top of our board" lock item | Folded into the 54th line ("our guy", then the next two). |
| Area scouts' pitches, splits | Reasons on a line ("Vaysfeld saw him six times"), or in Adjust. |
| Sleepers item | A pick line. |
| Red flags item | One line, only for a named target. |
| "How we pick" (BPA vs need) | The need line, only when real. |
| "If we move" trade chart | The trade-up line, only when affordable. |
| 20-row board in the room | Behind "See the full board". |
| Combine tab | Interview chip and riser/faller mark on the board rows. |

## Build order (about one session each)

1. **Engine:** `planByPick(input)` in `preDraftMeeting.ts` returns one line per pick, plus the optional trade-up,
   flag and need lines. The draft-day auto-pick reads the same plan. Tests: a 54th pick with three later ones; no
   first-rounder; a single pick; a sleeper; an affordable and an unaffordable trade-up.
2. **War room screen:** the card, the two buttons, Adjust mode. Text through the game-writing skill: a variant pool
   per line type, measured with the prose-audit harness.
3. **Draft screen:** two tabs, the Our scouts # / Analysts # columns, "At our pick", the combine chips, and the plan
   line above the board on draft day.
4. **Check in a real career:** an autopilot run with a late pick, screenshots of the war room and draft day, and a
   check that the auto-pick took the planned names.

## Already fixed today (stays)

- The scouts' board no longer fills with goalies (production read against the position, like the analysts).
- "Seen by 27 of our scouts" counts each scout once.
- The war room is a stop, not a scene Continue walks past.
- Combine interviews read professionalism on the right scale.
- An unanswered war room in a save is rebuilt on load.
- Saves show the in-game date.

## Open calls for Max

1. Do late picks (round 4+) say "Best player left on our list", or still name a kid each?
2. Keep the combine as an event (interviews and riser/faller marks) with no tab? (Recommended: yes.)

## Draft-year list, prepped by the staff (Max, 2026-12-21)

"The game can help the player sort their watch lists / saved lists ... help prep one just for this draft year
(assuming the player even uses it; some will go super in depth, others will delegate)."

- **One list per draft class.** Before the war room the head scout builds "Our 2029 class": the GM's own shortlisted
  draft-eligible kids first (marked as his), then the staff's adds, each with one line on why it's there.
- **Sorted for this draft, not in general:** grouped by the pick the kid should be there at (our 1st, our 2nd,
  later), with gone-before-our-pick kids folded away. Re-sorts live when a pick is traded.
- **Three depths of player:**
  - the digger: his own lists stay his; the staff only suggest adds ("Lind wants Sorensen on it") he can take or
    leave, and flag kids on his list nobody has seen;
  - the middle: accepts the staff's list, drags a few names;
  - the delegator: never opens it; the staff's list is the war room's board.
- **Into the war room:** the list IS the board the room argues over; whose list a kid came from is shown (yours,
  Lind's, the public's), and payoffs credit it ("your list had him in March").

## Motion and interactivity (Max, 2026-12-21: "nice motion graphics / interactivity")

The draft screens are the showpiece; they should move like a broadcast package, not a spreadsheet:
- **The board is physical:** cards you drag; neighbours slide aside with a short ease; a moved card leaves a ghost
  of where the staff had it.
- **Reactions animate in:** a staff member's face pops beside the card he cares about, with his line, when you move
  it ("Good. You won't regret it.").
- **Availability as a tide:** as you scroll the picks, a band shows which kids the public expects gone, sliding
  with each pick; on draft night picks fall off the board with a strike-through sweep and the band moves.
- **Disagreement as a spread:** each kid's card shows where each scout ranks him as dots on a short line; a wide
  spread visibly reads "we're split".
- **Payoff reveals:** draft night and the reveal two years on play a short sequence (card flips to the outcome,
  the scout's face and his line).
- Rules: everything under 300 ms except reveals; respects reduced-motion; no audio; works on keyboard.

## Built 2026-12-22

- Engine: `planByPick` in `preDraftMeeting.ts` (rules as the table above), the card on the scene (`pickPlan`:
  headline, one line per pick, trade-up, at most one flag line, the need line), `classListOf` for the draft-year
  list. The plan stores `byPick`; draft day (`planPickAt` in career.ts) takes a kid who fell to us from above the
  line's names, else the line's first name still there, else the board. Adjust rides on the existing
  `submitPreDraftMeeting` choices (`pick:<overall>` = a name or `bpa`, `strike:<playerId>`), so the worker
  protocol is unchanged. Tests: `preDraftPlan.test.ts`.
- War room: the card first ("Go with the scouts' plan" / "Adjust the plan"); Adjust re-cuts the lines live with the
  engine's own `planByPick`; the board, "Our {year} class" and the room's discussion (pitches, splits, sleepers,
  flags, how we pick) sit behind buttons. The top-of-board lock item is the card's first line.
- Draft screen: tabs Our board / Best available (Expected and Our board columns kept side by side), "At our pick",
  interview chip and combine ▲/▼ on rows, whose list a kid is on, the scouts' spread dots, the plan's line above the
  board with "Take X" on the clock, gone kids greyed on Our board with who took them. The round-by-round order is a
  toggle. A pick that lands flips in.
- Draft-year list: the GM's Watching names, pins and shortlist first (marked "Your list"; unseen ones flagged),
  the staff's names from the plan with the scout who put each there, grouped by the last of our picks that should
  get him, gone kids folded away, staff suggestions with "Add to Watching".

Defaults taken on the open calls (for Max): (1) late picks (round 4+) say "best player left on our list" and name
the current top three; (2) the Combine tab STAYS for now, alongside the interview chip and riser/faller marks on
rows; keep or cut is Max's call. Not built: the draggable board (Adjust is click-to-put-first), staff face
reactions on a move, the availability tide band, the two-years-on reveal sequence.

### QA seed 61222 fix (2026-12-22)

- Cause: on May 5 (lottery just drawn) the Draft tab's "Sim entire draft" ran all seven rounds; on June 18 the war
  room met over the 30 kids nobody took, so the public's 208th-238th sat at our 1st-15th. Picks now wait for draft
  day (`Career.draftOpen()`: stage `draft`); before it the Draft tab says when it opens and shows no sim buttons.
  A war room never convenes over a draft already under way, and a save carrying one drops it on load.
- The room keeps the public's top 10 (and ours) in view, marked gone; it used to keep only our top 3.
- Open, not fixed: in a fictional world there are no feeder leagues and the class is generated at the offseason,
  so all season the scouts' draft-class brief has nobody to watch (scoutHistory empty, 0 of 254 class kids seen
  at the war room, seed 61222). getDraftRankings is empty there too, so "Our board" is empty and the war room
  works off the class order.
