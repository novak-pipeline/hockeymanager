# The first hour (EXCELLENCE B1.1–B1.3)

Played 2026-12-20 in the built app, off-screen and muted, with a scratch
`HOCKEY_USER_DATA`, on both databases: the fictional 32-club world (seed 424242,
St. Louis Pilots, first club in the picker) and the nhl-ehm mod. Harness:
`scripts/dev/first-hour-snap.mjs` (`--db=mod`, `--dwell` to read like a new
player, `--board=sit` to sit the board meeting, `--tour` to look round the club).
It writes `timeline.json` plus one screenshot per distinct screen. B1.1 (the
front door) was already done; this pass is about where the first session ends
(B1.2) and what a new player is told along the way (B1.3).

## Timeline: New career to the first regular-season game

Both databases walk the same calendar; the mod run differs only in names and in
one dev-camp press that did not move the day. Presses are Continue presses (or
the gate button a player would press); minutes are a reading player's estimate,
not the harness's wall clock.

| ~min | Date | What the player sees | What he has to do |
|---|---|---|---|
| 0 | title | Title over the arena art: Continue / New career / Load / Settings | New career |
| 0.5 | — | Choose your world (fictional or mod tile); seed hidden | Build the world (a few seconds) |
| 1 | — | Club picker: projection order, brief on the right | Pick a club |
| 1.5 | — | Contract: mandate, mentor switch (default on) | Sign |
| 2 | 22 Jun | Dashboard. Mentor cards queue: First morning, The desk, What the board wants, The re-signing window (four in a row) | Read four notes |
| 5 | 22 Jun | Continue routes into development camp: testing day | Play the scrimmages or let the staff run it |
| 8 | 23–24 Jun | Scrimmages, then final reads and advice | Read, Continue |
| 10 | 24–30 Jun | Re-signing window, four days, dashboard each press | Offers on the offseason desk (or nothing) |
| 14 | 1 Jul | "Open free agency", then the noon market; processing overlay per day | Offers on the FA market |
| 16 | 3–4 Jul | Mentor: July 1 | Read |
| 20 | 7 Jul → 15 Sep | **One press jumps ten weeks** (FA day 8 to camp) | — |
| 20 | 15 Sep | "Name your captain to start the season": a dialog, with "Let the coach name him" | Pick the C or let the coach |
| 21 | 15 Sep | Training camp: the battles are named; mentor: Camp and cut day | Give looks, play the Blue-Red games |
| 25 | 17–22 Sep | Preseason games, then cut day: the calls are yours | Place every contested man, Break camp |
| 30 | 23 Sep | **Camp breaks: a list of 15–17 transaction lines** (tryouts released, sent down, claimed) and "To opening night" | — |
| 31 | 23 Sep | Dashboard, then Continue routes into the preseason board meeting | Three agenda items, or send the AGM |
| 35 | 1 Oct | The meeting's answer moves the calendar to game day. "Back to your office" | — |
| 36 | 1 Oct | Dashboard; Continue → pregame frame → Play the game | — |
| 37 | 1 Oct | Postgame receipt: score, turning point, three stars | The first game is in the books |

The opener is reached in about 35 presses and, for a player who reads, 35–40
minutes, so the "first hour" really is takeover summer plus camp.

## Where the session stops

Two natural stops, both after work is done and before the next thing starts:

1. **Camp breaks (23 Sep).** The GM has just made the big decision of the
   summer. What he got back was paperwork: a wall of "assigned to the farm",
   "tryout ends without a contract", one waiver claim. Then a small "To opening
   night" button. This is the moment B1.2 forbids: the session ends on a
   transaction log.
2. **After the board meeting (1 Oct).** The GM has just staked his word on the
   season ("Promise more — and ask for backing"). He goes back to the office and
   the desk looks like any other morning. Nothing reads his promise back to him
   or connects it to the game he is about to play.

## Problems, ranked

1. **The session ends on paperwork, not a hook (B1.2).** Camp-break screen is a
   log; the dashboard before the opener has no reason to come back. The
   board-room promise, the kid who made the team, the man facing his old club,
   the injured star: the save knows all of it, the screen says none of it.
   *Fixed:* opening-night hook (below).
2. **No help at the first encounter of a screen (B1.3).** The mentor's notes are
   calendar-driven and arrive in batches (four on the first morning, camp and
   lines together on camp day one). Nothing points at the actual control: the
   inbox's Needs me filter, the line editor's drag-to-swap, the cut-day
   resolver, the "send the AGM" exit in the boardroom, the trade builder.
   *Fixed:* first-encounter hint lines (below).
3. **The lines note came 16 days early.** "Lines before opening night" fired on
   camp day one, stacked under the camp note, before the 23 existed.
   *Fixed:* it now waits for camp to break.
4. **Ten weeks vanish in one press** (FA day 8 → 15 Sep). No "summer's over"
   beat, no look at the roster the GM built before camp opens. Open.
5. **Season labels disagree on day one.** The top bar says 2026–27 season; the
   inbox says "Owner sets the 2025–26 mandate" and "2025–26 season begins"; the
   dashboard band reads "Development camp · 2025". A new player can't tell which
   season he's in. Open (engine mail and band labels, outside this pass).
6. **Captain gate is unexplained.** "Name your captain to start the season"
   arrives as a blocking dialog with no word on what the C does. The coach
   option keeps it forgiving. Open.
7. **The board meeting moves the calendar.** Answering the last item takes the
   date from 23 Sep to 1 Oct (game day) while the GM is still in the boardroom;
   the week between camp and the opener is never seen. Open.
8. **Inbox piles up unread** (9+ by camp) because the first summer generates a
   lot of mail with no Needs me nudge. Partly addressed by the Needs me hint.

## What was built

### B1.2 — the opening-night hook

`src/engine/career/openingNight.ts` (pure) + `Career.getOpeningNight()` →
`DashboardView.openingNight` (additive). Live from the moment camp breaks until
the first game is played, every season. It picks, in order of claim:

1. **A promise** in the GM's own words: the board-room promise from the
   preseason meeting (chronicle `promise` events due this year), or an open
   promise to a player, with its due date.
2. **A crisis**: one of the club's best six hurt for the opener, several men
   hurt, a trade request, an unhappy man waiting on an answer.
3. **The game's own story**: one of ours facing the club he left, one of theirs
   who left us, a debut in the dressed lineup (career-known, no games), a
   rivalry or grudge match.
4. **The owner's bar** as plain stakes, with the opener's date and venue.

The headline is the top claim; up to three threads add one of each other kind.
Every line names a real player, club, date or quote; deep links open the man.
It shows full-size above the camp-break log (the first stop) and as the lead
banner on the dashboard (the second stop), with "Set the lines".

### B1.3 — first-encounter hints

`src/renderer/lib/hints.ts` (registry + store) and `components/HintLine.tsx`
(mounted once in the shell). One line, pinned under the real control
(`data-hint` anchors) with the control outlined. Rules:

- **Silent for a player who acts**: a hint waits 2.6 s on a new screen; any
  click or key in that time files it as seen without showing it.
- **Never repeats**: shown, dismissed or acted-on, it is filed for good
  (localStorage, an app setting like the language: a player who learned a screen
  in one career knows it in the next).
- **Never blocks**: only its own two buttons take clicks; the next click
  anywhere removes it.
- **Off with one setting**: "Hints off" on the line itself, or Settings →
  Contextual hints, with "Show hints again".
- **Doesn't double the mentor**: the Continue hint holds while a mentor note is
  up (the first-morning note already teaches it).

Hints: Continue, Needs me, development camp, re-signing, the FA market, cut
day, lines, the board meeting, trades, the roster's right-click menu. English
and German.

## Measured

See the hook and hint screenshots listed in the commit messages; the harness
reproduces them: `node scripts/dev/first-hour-snap.mjs --dwell --board=sit --tour`.
