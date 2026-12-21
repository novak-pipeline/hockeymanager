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
   beat, no look at the roster the GM built before camp opens. *Fixed (second
   pass, below):* the late summer stops on the market's last day, on August 15
   when he has college kids on that clock, and on the eve of camp.
5. **Season labels disagree on day one.** The top bar says 2026–27 season; the
   inbox says "Owner sets the 2025–26 mandate" and "2025–26 season begins"; the
   dashboard band reads "Development camp · 2025". A new player can't tell which
   season he's in. Open (engine mail and band labels, outside this pass).
6. **Captain gate is unexplained.** "Name your captain to start the season"
   arrives as a blocking dialog with no word on what the C does. The coach
   option keeps it forgiving. *Fixed (second pass):* asked on the eve of camp,
   with what the C does in the sim.
7. **The board meeting moves the calendar.** Answering the last item takes the
   date from 23 Sep to 1 Oct (game day) while the GM is still in the boardroom;
   the week between camp and the opener is never seen. *Fixed (second pass):*
   the date holds on 23 Sep until he presses on to opening night.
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

## Second pass (2026-12-20): every summer stop, the captain, the boardroom

Re-run of the harness before and after, fictional (seed 424242, St. Louis) and
the nhl-ehm mod (Colorado), the walk acting like a veteran (no `--dwell`).

| Press from | Before | After |
|---|---|---|
| FA day 7 (7 Jul) | → **15 Sep**, captain dialog, still offseason | → **8 Jul**, the market's last day; label "Continue — September 14, the eve of camp" |
| 8 Jul | — | → **15 Aug** only if he holds college rights that run out that day ("Continue — August 15: college rights on N unsigned prospects"); otherwise → **14 Sep** |
| 15 Aug | — | → 14 Sep; the college deadline runs on this press, so 15 Aug is still his day to sign them |
| 14 Sep | — | "Name your captain before camp opens", the AGM's "Camp opens tomorrow" mail (the summer's signings off the July wire, NHL roster count, the cap, the C); then "Continue — training camp opens" → 15 Sep |
| Blue-Red done (17 Sep) | → 22 Sep, both preseason games and cut day in one press | → **19 Sep**, the first preseason game; a look still counts for the second |
| 19 Sep | — | → 22 Sep, the second game, then cut day |
| Board meeting answered (23 Sep) | date flips to **1 Oct** in the boardroom | stays **23 Sep**; "Continue to Oct 1" goes to the opener's match-day frame |

Steps from career start to the first game: 36 before, 38 after, on both
databases. The two extra presses are the eve of camp and the second preseason
game; the 8 Jul stop replaces the 15 Sep landing. The longest single press is
now 8 Jul → 14 Sep, and its label names the date it goes to.

The captain dialog now reads "Name a captain before camp": camp opens tomorrow,
the room has no captain, and the C's mood goes through the whole room after
every game (the dynamics model's room-morale engine), with "Let the coach name
him" / "Pick the C myself". It no longer arrives on the press that ends free
agency.

Still open: #5 (season labels on day one). Seen on this pass and left: the
Summer U18 Cup (Aug 4–9) is played and mailed on the press that leaves 8 Jul,
so its draft-board pieces land in the 14 Sep pile (a stop for it is only worth
it when the GM sent a scout there); the inbox list does not put the newest mail
on top; the press from dev camp's final reads lands on 28 Jun (re-signing day
1), so 25–27 Jun are never seen. (The inbox order, #5 and the 27 Jun landing are
fixed in the third pass.)

## Third pass (2026-12-21): nothing on screen contradicts what he was told

Same harness and seed (`--every-date --dwell --board=sit --tour`, St. Louis).
41 harness steps from the signed contract to the first game before, 37 after.
Tests: `src/engine/career/firstHour.test.ts`.

| What he saw | Cause | Now |
|---|---|---|
| "2025–26 Power Rankings" on day one; no mandate mail though the contract says one is waiting | the takeover's mail was written for the season that had ended | one mandate mail, named 2026–27; the rankings wait for September |
| The owner's bar in June replaced by another in September | the rollover drew a second mandate | June's bar stands for the first season |
| A new GM's rebuild opened as "Season 2 of the 3-year plan" | the plan started the year before he was hired | Season 1 |
| Media picks far from the rosters (the 31st-best picked 12th) | the unplayed 0-0-0 table (alphabetical) counted as last year's finish | rosters only |
| "#28 in league" beside an opponent before any game | the same alphabetical table | hidden until he has played |
| July calendar, camp schedule and the games named different preseason opponents | the draw changed with the year and with roster size | one draw per season |
| Four empty presses in a re-signing window with nobody to re-sign | a press per day whatever the desk held | 27 Jun → 1 Jul in one press when nothing is on the desk; a day at a time otherwise |
| "Re-signing window, day 1" landing on day 2; "Free agency — day 4" on 3 Jul | labels counted from the day he was standing on | labels name the day they land on |
| $16M of cap space appearing overnight on 1 Jul | the new year's cap went in without a word | a mail that morning |
| 2 Jul mail on top of September's | sorted by match-day number (0 all summer) and by id as text | newest date first |
| "Regular season" chip in camp; "finish 1st or better" | — | "Preseason"; "first overall" |

Still a single long press: 8 Jul → 14 Sep (68 days), with nothing to decide in
between unless college rights run out on 15 Aug.
