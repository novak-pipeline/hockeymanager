# Steam Deck, cloud saves and achievements

Owner-approved item: "Steam Deck verified (1280x800, controller/keyboard), cloud saves, achievements."
Built 2026-12-20 on a branch off `improve-loop`. **Claude never touches the Steamworks account, partner site, app ID,
keys or forms; no Steamworks SDK or native module is installed.** Everything Steam-side is a list of steps for Max
below. The game side runs today with local implementations.

## 1. The 1280x800 screen

- **Deck mode** (`src/main/index.ts`, `deckMode()`): on when Steam sets `SteamDeck=1` (it does on the device), when
  `HOCKEY_DECK=1` (tests), or when the primary screen's work area is 1280x800 or smaller. In Deck mode the window
  opens fullscreen (Gamescope does this anyway), and Chromium's `minimumFontSize` is 12, so no label renders under
  12px on the 7-inch screen. On a desktop nothing changes.
- The window never opens larger than the screen's work area, and its minimum size shrinks to fit a small screen.
- Layout rules for widths up to 1366px are at the end of `src/renderer/index.css`: the Continue button wraps its
  label onto two lines instead of cutting it off, and the Tactics line board takes the full width with the depth
  chart below it.
- Measure: `npm run build && node scripts/dev/deck-1280.mjs` (Deck mode) or `--desktop` (the same window without
  Deck mode). It walks the title, settings, new career, club picker, contract, every sidebar destination and every
  page tab, plus the save manager, and reports page-level sideways scroll, controls cut off at the right edge, text
  clipped inside its box, text under 11.5px, and clickable things that Tab and the controller cannot reach.

Before / after, 57 screens at exactly 1280x800 (2026-12-20; "before" is the same build run with `--desktop`):

| measure | before (desktop look) | after (Deck mode) |
|---|---|---|
| screens that scroll sideways as a page | 0 | 0 |
| controls cut off at the window's right edge | 0 | 0 |
| text clipped inside its box (Tactics line names, a chemistry label) | 9 | 0 |
| Continue label cut to an ellipsis | 51 screens | 0 |
| text elements under 11.5px | 395 (smallest 8px) | 0 (smallest 12px) |
| tables that scroll sideways inside their panel | 2 (Statistics, both) | 2 (by design; right stick or D-pad) |
| clickable things Tab and the pad cannot reach | 134 | 2 (an empty filter chip; one scout link) |

The two stats tables carry 23 columns and scroll inside their panel; the right stick scrolls them sideways.

### Accessibility (Settings → Accessibility)

`src/renderer/lib/accessibility.ts`, app settings in localStorage (`hm.a11y`), applied to the whole window:

- **Colour-blind-safe colours**: `html.cb-safe` swaps good/bad from green/red to blue/orange (Okabe-Ito; every
  `--good`/`--bad`/`--green`/`--red` and the `--good-rgb`/`--bad-rgb` tints in `index.css`), the goal lamp to
  vermilion, and adds shapes so nothing rests on colour alone: last-five form dots are circles (W), squares (L) and
  diamonds (OT); success/danger chips and badges carry ▲/▼.
- **Text size 90–140%**: the window's zoom (`webFrame.setZoomFactor` through the preload), so every inline pixel size
  scales together and Chromium reflows the page. At 1280 wide, 120% and up lays the page out at 1067 CSS px or less,
  and the narrow-layout rules at the end of `index.css` (`max-width: 1150px`) take over: the sidebar becomes an icon
  rail (names stay as tooltips), the top bar wraps its buttons onto a second line, page tabs tighten, screen headers
  and tab rows wrap, a stack's column is the screen's width rather than its widest table's, and the club picker goes
  three to a row.
- **Reduce motion**: `html.reduce-motion` stops CSS animations and transitions, and framer-motion runs with
  `reducedMotion="always"`; the OS setting is honoured as before. Watched games still play.

Measured with `node scripts/dev/deck-1280.mjs --desktop --scale=1.4` (57 screens, 1280x800 window, page at 914x571
CSS px; 2026-12-20). The script now also counts buttons hidden past the edge of a box that clips (Continue pushed out
of the top bar), and names the widest element in each sideways scroller.

| measure | 100% | 140% before | 140% after |
|---|---|---|---|
| screens that scroll sideways as a page | 0 | 0 | 0 |
| controls cut off or clipped out of sight (Continue) | 0 | 52 screens | 0 |
| text clipped inside its box | 0 | 22 (club picker names) | 0 |
| boxes that scroll sideways | 2 (both Statistics tables) | 21 | 5 (Statistics x2, Roster and Development tables, the AGM depth chart) |
| clickable things Tab and the pad cannot reach | 1 | 1 | 1 |

The five that still scroll at 140% are wide tables and the five-column depth chart, inside their own panel.

## 2. Controls

`src/renderer/hooks/useGamepadNav.ts` (browser Gamepad API, standard mapping; the Deck under Steam Input presents an
Xbox-style pad) and the pure, unit-tested `src/renderer/lib/padNav.ts`.

| Deck | does |
|---|---|
| D-pad / left stick | moves focus to the nearest control that way (spatial navigation); a screen that already uses the arrow keys (menus, the inbox, the match viewer's skip) gets them first |
| A | presses the focused control (in a text field: Enter) |
| B | closes the open dialog; with none open, goes back a screen |
| LB / RB | previous / next page tab |
| LT / RT | previous / next sidebar destination |
| Start (≡) | Continue (in the match viewer: pause, as Space does) |
| Select (⧉) | the command palette (Ctrl+K) |
| right stick | scrolls the page, or a wide table sideways |

While the pad is in use the focused control wears a thick ring in the club colour, and the key legends on the front
end show pad buttons (A, B, D-pad) instead of keys. The mouse or trackpad clears both. Focus never leaves an open
dialog. Text entry uses Steam's own keyboard (Steam + X) until the SDK is in (see §5).

Keyboard: Tab reaches the sidebar, the topbar and the page; Enter presses; Escape closes dialogs and the palette;
Space continues; Ctrl+K opens the palette. `node scripts/dev/deck-pad.mjs` drives the built app with a scripted
gamepad and the keyboard and prints PASS/FAIL per step.

Shortcuts (`src/renderer/lib/shortcuts.ts` is the one table; `hooks/useShortcuts.ts` acts on it; **?** lists them,
with the pad button beside each key it matches, plus the keys of the screen you are on): F1 the GM Encyclopedia,
Ctrl+S save, Alt+Left back, **[ ]** previous/next page tab (the pad's LB/RB), **{ }** previous/next sidebar item
(LT/RT), and go-to letters H Home, I Inbox, R Roster, T Tactics, C Calendar, S Standings, X Trades, F Finances,
N The Feed (O the office, as before). They never take a key the pad sends into the page (Enter, Esc, Space, the
arrows, Ctrl+K) or Tab; they do nothing while typing, under an open dialog, in the office or while a game is watched
(there only **?** works, and lists the match keys); the scout report triage keeps its own S, L and P.
`shortcuts.test.ts` fails on a clash.

## 3. Cloud saves (Steam Auto-Cloud, no SDK)

The save folder is ready for Auto-Cloud:

- **One folder:** `%APPDATA%\hockey-manager\saves` (packaged builds pin userData to `%APPDATA%\hockey-manager`).
  Under Proton on the Deck this is inside the game's Proton prefix; Steam maps the Windows root for you.
- **One file per save**, `<slot>.json` (gzip inside). Nothing else in the folder ends in `.json`: a write in flight
  is `<slot>.json.<pid>-<n>.tmp`, and the header cache, the card binder and the achievement record live one folder
  up. Temp files older than an hour (a write killed mid-way) are cleared when the save list is read.
- **Atomic, durable writes:** compress, write the temp file, fsync it, rename over the save. A Deck put to sleep or a
  power cut mid-save leaves the previous save intact.
- **No absolute paths in a save** (`src/engine/career/savePortable.test.ts` checks a real career's snapshot), so a
  save made on the desktop opens on the Deck.
- **Conflict-safe names:** every new named save gets its own file (`leafs-2031-k3f9a2`: the typed name plus a time
  stamp), so two machines never write one file for two different saves. Overwriting a save from its row keeps its
  file. The autosave is one file, `autosave.json`; if both machines changed it between syncs, Steam asks which to
  keep, which is the right question.
- Old saves (plain JSON from before compression, and every save from before achievements) still load
  (`src/main/saves.test.ts`, `src/engine/career/achievements.career.test.ts`).
- **Autosave rotation** (`rotateAutosaves` in `src/main/saves.ts`): the game keeps the last N autosaves (Settings →
  Saves: 1, 3, 5, 10 or 20; default 5) as `autosave.json`, `autosave-1.json` … `autosave-(N-1).json`. Autosaves run
  every ~12 seconds of play, so a copy only moves down the line when the newest copy is at least five minutes older
  than it; five copies cover at least twenty minutes of play. A damaged autosave is never rotated in over a good one.
  Turning the number down deletes the copies past it. Every copy is its own `*.json`, so Auto-Cloud carries them.
- **Damaged saves** (cut off, garbled bytes, zeros after a power cut, not a career): the main process reports them
  with a `SAVE_DAMAGED:` message; the save list shows them with a DAMAGED tag instead of hiding them; Continue on the
  title skips them; loading one finds the newest autosave that opens (`src/renderer/lib/saveRecovery.ts`) and asks
  "Load the autosave?" with its club, season and time, instead of failing.
- **Tests** (`src/main/saveRecovery.test.ts`): rotation order, spacing, turning the count down, a damaged autosave
  kept out of the rotation; a file cut off halfway, garbled bytes, zeros, junk text and a non-career JSON all read as
  damaged, and recovery lands on the newest good copy and plays on; and real saves exported by the game's own code at
  four past commits (2026-06-19, 07-20, 10-04, 12-13; fictional league) in `src/main/__fixtures__/old-saves` list,
  load, play a week and save again.
- **Report a problem** (Settings → Accessibility tab, and the Settings page): writes
  `<userData>/reports/report-<date>-<time>/` with `career.json` (the open career, gzipped like any save, so it loads
  from the saves folder), `log.txt` (the last 400 lines of the session: the main process's console and every page
  console message, kept in memory only), `info.json` (game and runtime versions, OS, CPU model and threads, memory,
  the screen, language, accessibility settings and window size; no names, paths or accounts), `note.txt` and a
  README. Nothing is sent; "Open this report" opens the folder (`src/main/bugReport.ts`; tests in `bugReport.test.ts`).

## 4. Achievements

38 achievements, read from real career state (`src/engine/career/achievements.ts`): the Office ledgers (titles,
challenges, draft picks, season history), the chronicle (trades, captaincies) and the board. They are checked after
every calendar step and whenever the list is opened, and the same career always unlocks the same set. Unlocks are
stored in the career save (`CareerSnapshot.achievements`); an old save records what it had already earned the first
time it is opened, without a flood of toasts. A new unlock shows a toast and lands on GM Career → Achievements
(locked ones greyed; hidden ones stay hidden until earned).

Every unlock is also handed to the **AchievementSinks** (`src/renderer/lib/achievements.ts`): the local per-install
record in `%APPDATA%\hockey-manager\achievements.json` (`src/main/achievements.ts`; outside the saves folder, so the
cloud pattern does not carry it), and a Steam sink stubbed for later.

| API name | Name | Description | Hidden |
|---|---|---|---|
| ACH_FIRST_WIN | First W | Win your first game as GM. | |
| ACH_FIRST_TRADE | Phone's on | Make your first trade. | |
| ACH_FIRST_PICK | On the clock | Make your first draft pick. | |
| ACH_CAPTAIN_NAMED | Sew on the C | Name a captain. | |
| ACH_FIRST_SHUTOUT | Clean sheet | A goalie of yours posts a shutout. | |
| ACH_TEN_STRAIGHT | Ten straight | Win ten games in a row. | |
| ACH_HUNDRED_POINTS | Hundred-point club | Reach 100 points in the standings in one regular season. | |
| ACH_DIVISION_TITLE | Division champs | Win your division. | |
| ACH_BEST_RECORD | Best in the league | Finish the regular season with the league's best record. | |
| ACH_WORST_TO_FIRST | Worst to first | Make the playoffs the season after a bottom-five finish. | |
| ACH_REBUILD_DONE | Rebuild done right | Win the division within four seasons of a sub-.450 season. | |
| ACH_RIVALRY_OWNED | Rivalry owned | Win the season series against your top rival three years running. | |
| ACH_PLAYOFFS | Spring hockey | Make the playoffs. | |
| ACH_SERIES_WIN | Moving on | Win a playoff series. | |
| ACH_SWEEP | Brooms out | Sweep a playoff series 4–0. | |
| ACH_GAME_SEVEN | Game 7 | Win a Game 7. | |
| ACH_DOWN31 | Down 3–1 | Win a playoff series after trailing 3–1. | |
| ACH_ROAD_WARRIORS | Road warriors | Win a playoff series without home ice. | |
| ACH_CONFERENCE_TITLE | Conference champs | Win your conference and reach the final. | |
| ACH_CUP | Champions | Win the league championship. | |
| ACH_BACK_TO_BACK | Back-to-back | Win two championships in a row. | |
| ACH_DYNASTY | Dynasty | Win three championships in five seasons. | yes |
| ACH_FIRST_OVERALL | First overall | Make the first pick of a draft. | |
| ACH_DRAFTED_CAPTAIN | Drafted here, wears the C | A player you drafted is your captain. | |
| ACH_DRAFTED100 | Homegrown hundred | A player you drafted scores 100 points for you in one regular season. | |
| ACH_ROOKIE_OURS | Rookie of the year, ours | A player you drafted wins the rookie award. | |
| ACH_LATE_ROUND_FIND | Late-round find | A pick of yours from round 4 or later plays 200 games for the club. | |
| ACH_HOMEGROWN | Homegrown | Dress 8 or more of your own draft picks in a playoff game. | |
| ACH_ONE_CLUB_MAN | One club man | A player you drafted plays 1,000 games, every one of them for you. | yes |
| ACH_WON_THE_TRADE | Won the trade | A trade of yours, re-graded years later: what you got has given you far more than what you gave. | |
| ACH_DEADLINE_ACE | Deadline ace | A deadline pickup scores 10 or more playoff points that spring. | |
| ACH_GOALIE_WHISPERER | The goalie whisperer | A goalie you brought in posts a .915 save percentage over 50 or more starts in a season. | |
| ACH_FIFTY_GOALS | Fifty in a season | One of your players scores 50 goals for you in one regular season. | |
| ACH_AWARD_WINNER | Hardware | One of your players wins a league award. | |
| ACH_RECORD_BREAKER | Into the record book | One of your players breaks a league record. | |
| ACH_HOT_SEAT | Still in the chair | Land on the board's hot seat and keep the job into the next season. | |
| ACH_MAN_OF_HIS_WORD | Man of his word | Keep every board promise for three straight seasons. | |
| ACH_TEN_SEASONS | Ten years in the chair | Finish ten seasons as GM. | |

German names and descriptions are in `src/renderer/i18n/de.ts` (`ach.<id>.name` / `.desc`); Steamworks takes them
per language on the same page.

## 5. What Max does in Steamworks (Claude does none of this)

1. **Steam Cloud** (App Admin → Steam Cloud): set a byte quota of 1 GB and 500 files per user (a long career save is
   ~5 MB). Turn on **Auto-Cloud** and add one root:
   - Root: `WinAppDataRoaming` · Subdirectory: `hockey-manager/saves` · Pattern: `*.json` · OS: Windows ·
     Recursive: no.
   - Do not add a root for `hockey-manager` itself: the header cache, the card binder and the achievement record are
     per-machine on purpose.
   Publish, then test: save on the desktop, quit, open on the Deck, load.
2. **Achievements** (App Admin → Stats & Achievements → Achievements): add the 38 rows in §4 with exactly those API
   names (they never change once shipped), names and descriptions in English and German, hidden as marked. Each
   needs two 256x256 JPG icons, an unlocked one and a locked (grey) one; none are made yet. Publish.
3. **Steam Deck compatibility** (App Admin → Steam Deck): request a review once a build is uploaded. Set the default
   controller configuration to **Gamepad** (the game reads an Xbox-style pad) and mark the title as using the
   on-screen keyboard through Steam (Steam + X) for text.
4. **Later, needs Max's OK (a native module):** the Steamworks SDK through a reviewed binding, for (a) the Steam
   achievement sink (`steamAchievementSink` in `src/renderer/lib/achievements.ts` becomes SetAchievement +
   StoreStats from the main process), and (b) opening Steam's keyboard over a text field
   (ShowFloatingGamepadTextInput). Until then the local sink is the record and Steam + X is the keyboard.

## 6. What is left

- Achievement icons (76 JPGs).
- The Steam achievement sink and the floating keyboard (both need the SDK; §5.4).
- A real-device pass on a Deck: the scripted pad proves the mapping; Steam Input on the device should be checked once.
- The two 23-column stats tables still scroll sideways inside their panel at 1280.
