# QA bots — automated players for the real app

Owner-approved 2026-12-14. Bots that play the **built** Electron app the way a person does — title
screen, new career, Continue through every gate, every sidebar screen and tab — every night, and
write a report of what broke, with screenshots and steps to reproduce.

They complement, not replace, the other harnesses:

| harness | drives | catches |
|---|---|---|
| `npm run ui:snap` / `ui:audit` | real app, one fixed walk | dead nav, inert view controls, screenshots to read |
| AP_RUN autopilot, LA_RUN logic audit, SP_RUN screen probe | engine in vitest, no UI | sim/logic/view-model bugs over many seasons |
| **`npm run qa:bots`** | **real app, three bots, a full year, new seed nightly** | crashes, console/worker errors, dead ends, buttons that do nothing, clipped/overlapping/off-window text, empty screens, bad text, slow screens, save/load drift |

## Run it

```
npm run qa:bots                                   # build, then all three bots in parallel, today's seed
npm run qa:bots -- --seed 1234                    # a chosen world
npm run qa:bots -- --bots saver --budget-min 40   # one bot, shorter
npm run qa:bots -- --days 30 --budget-min 20      # smoke run (first month only)
node scripts/dev/qa-bots/run.mjs ...              # same, without rebuilding
```

Options (`scripts/dev/qa-bots/run.mjs`): `--seed N` (default: from today's date, so every night is
a different league and each bot a different club), `--bots newPlayer,clicker,saver`, `--serial`,
`--budget-min M` (per bot, default 150; the saver gets two thirds), `--days D` (default 372 = a full
year), `--out DIR` (default `build/qa`), `--keep-userdata` (keep each bot's scratch saves).

Output (git-ignored, `build/qa/`):

- `build/qa/<date>_s<seed>/report.html` — open this. Issues sorted by severity, NEW first, each
  with screenshot, steps to reproduce and console excerpt; filter buttons at the top.
- `report.md`, `issues.json` — the same, for reading in a session / diffing.
- `<bot>.log`, `<bot>-steps.log` — the bot's console and every step it took.
- `build/qa/known-issues.json` — the cross-night ledger. An issue's id is a hash of kind + screen +
  a normalised title (numbers, dates, money and names folded away), so tonight's "$64.2M clipped" is
  the same issue as last night's "$71.9M clipped". The report marks each **NEW** or known and lists
  known issues not seen tonight (fixed, or not reached).
- `build/qa/latest.txt` — path of the newest report; `build/qa/nightly.log` — scheduled runs.

Run time (2026-12-14, three bots in parallel, full year each): **~40–56 min** for the whole
night (build ~40 s on top). Per bot: saver 7–14 min (10 save/quit/reload round trips), new player
20–40 min, clicker 39–55 min (≈500–750 button presses). The fictional league's year is short
(opening night Oct 1, deadline late Dec, playoffs from late Jan, draft ~Jun 20), so a "full year"
is Jun 22 → Jun 29 of the next summer, including the draft and the re-signing window.

## Reading the report — known limits

- **Slow screens / long tasks** are wall-clock measurements of an off-screen window on a shared
  machine. Runs with several Electron instances at once (or other heavy work) inflate them; treat
  a single slow reading as a lead, a screen that is slow every night as a bug.
- **"Does nothing"** compares the DOM before and after a click. Canvas-only changes (the scout
  globe, the rink) and filters that happen to return the same rows read as "nothing"; a button
  that opens nothing, changes no markup and shows no toast is still worth a look.
- **"Cannot be clicked"** means Playwright's real click was intercepted by another element at the
  button's centre — usually a genuine overlap (a card's face avatar over the card button, a filter
  row under a sticky panel), sometimes a transient (a dialog that arrived mid-sweep).
- Issue ids are stable across nights and seeds; the ledger is what makes "NEW" meaningful, so keep
  `build/qa/known-issues.json` (delete it to start the ledger over).

## Isolation (never touches the owner's game)

Every bot launches `out/main/index.js` through Playwright's Electron driver with
`HOCKEY_USER_DATA=build/qa/<run>/userdata-<bot>` (a fresh scratch profile per bot per night),
`HOCKEY_OFFSCREEN=1` (window parked off every display, transparent, click-through, never focused),
`HOCKEY_MUTE=1` and `--mute-audio`. `--user-data-dir` does **not** isolate this app (main pins
userData), so the env var is the only safe route; the scratch profile is deleted after the run.
Window: 1366×768 (layout is re-checked at 1920×1080 on every screen by the new-player first tour
and on every screen in every clicker sweep).

## The bots

**newPlayer** — title → New career → seed → Build the world → a club → Sign. Tours every sidebar
screen and every tab at both sizes, opens player profiles (and their tabs), reads the inbox, opens
Settings. Then plays the year with Continue, answering every gate *by hand* where a person would:
names the captain by clicking **C** on the Leadership screen, drafts with **Draft him**, answers
dialogs. When the season enters a new period (draft & re-sign window, free agency, preseason, camp,
early/mid season, deadline stretch, season's end, playoffs) it tours every screen again, and does
the GM actions: re-sign a player (Offseason desk → Sit down → Table the offer), sign a free agent
(Table offer / Open talks), set lines (Ask the coach, then drag a man between slots), build and send
a trade offer (Build a Trade → partner → one asset each side → Send official offer). Every 15 days
it wanders to two random screens and the inbox. An action it cannot finish is a LOW issue with a
screenshot, so a moved or broken flow shows up.

**clicker** — its own career (another club). In every period of the year: every screen, every
tab, and every enabled button once (per screen, per label). A dialog it opens is checked and then
backed out of (Close / Cancel / Esc); a dialog that cannot be closed is HIGH. A button that changes
nothing — no screen change, no dialog, no toast — is a "does nothing" issue; a button that cannot be
clicked (covered by something) is reported with the element that intercepts the click. It answers
gates the delegate way (let the coach name the captain, sim the draft). It never presses
save/load/delete/quit/new career, the calendar buttons, or world-changing actions (release, waive,
buy out, trade, sign, accept, hire/fire, …) — those are listed in `bots/clicker.mjs` CLICKER_SKIP.

**saver** — its own career. Once per period: saves to a named slot through the Saves manager,
**quits the app**, relaunches it on the same scratch profile, loads (alternating the title screen's
one-click Continue and Load career → slot → Load), and compares what the GM sees before and after:
topbar (date, phase, season, record, Continue label), sidebar badges, the roster table, the
standings table, the finances figures and the Tactics line board. Any difference is a save/load
mismatch with BEFORE/AFTER. Then it presses Continue once to prove the loaded career moves. Slow
saves (>10 s) and loads (>20 s) are reported.

## What every bot checks, everywhere it goes

| check | how | severity |
|---|---|---|
| crash | renderer `crash`, render-process-gone / renderer-failed-to-load from main, window gone, error-boundary text | critical |
| worker error | uncaught error / messageerror on the sim Worker (init-script hook) | critical |
| uncaught error | `pageerror`, unhandled promise rejection | high |
| worker error reply | `{type:'error'}` reply from the worker (timeouts / TypeErrors high, validation messages low) | high/low |
| console error | `console.error` from the page | medium |
| dead end | Continue cannot move the date after advance buttons, gate fixes, answering/closing modals, Home and Esc (8 tries), then recovery (close, Home, Sim day) | critical |
| button does nothing / cannot be clicked / tab changes nothing | view fingerprint before/after (main pane text, open dialogs, active/selected/pressed state, input values, date, toasts) | medium |
| bad text | visible text containing `undefined`, `NaN`, `[object Object]`, `{slot}`, `${…}`, `Infinity` (the word `null` is low) | high |
| clipped text | a text element whose content is wider/taller than its box with overflow hidden (ellipsis truncation is counted separately, low) | medium |
| outside the window | a button/link/input past the right/bottom edge and not inside anything scrollable; text running off the right edge; the page scrolling sideways | high/medium |
| overlapping text | two text boxes overlapping ≥35% of the smaller, confirmed by hit-testing the overlap | medium |
| empty screen / empty card | main pane under 25 characters; a panel/card with a title and nothing else | high/medium |
| warning notice | a visible `.notice-warn`/`.notice-danger` (how worker errors surface in screens) | medium |
| slow screen | opening a screen/tab takes > 2.5 s to settle; main thread blocked ≥ 1.5 s (Long Tasks API); one Continue > 20 s | medium/high |
| save/load mismatch | saver bot, above | high/medium |

Every issue carries: severity, screen, phase, steps to reproduce (world seed, club, then the bot's
last steps with Continue presses folded, e.g. "Press Continue ×37 (from 22 Jun 2026 to 14 Oct
2026)"), a screenshot taken the first time it was seen, and the console excerpt around it.

## Nightly schedule (Windows Task Scheduler)

The bots do **not** register anything. To run them every night at 03:00, the owner runs this once in
a terminal (it runs as him, only while he is logged on — Electron needs a desktop session):

```
schtasks /Create /TN "The Show QA bots" /SC DAILY /ST 03:00 /TR "\"K:\Hockey Game\scripts\dev\qa-bots\nightly.cmd\"" /F
```

`nightly.cmd` builds and runs `npm run qa:bots` in the checkout it lives in (`K:\Hockey Game`, on
whatever branch is checked out there) and appends to `build\qa\nightly.log`. Remove with
`schtasks /Delete /TN "The Show QA bots" /F`; run once now with `schtasks /Run /TN "The Show QA bots"`.

## Code

`scripts/dev/qa-bots/` — `run.mjs` (orchestrator + report), `bot.mjs` (one bot per process),
`nightly.cmd`, `lib/app.mjs` (isolated launch, event capture, init-script hooks), `lib/detect.mjs`
(DOM checks, modal/topbar readers, view fingerprint), `lib/drive.mjs` (title→career, advance through
gates, sidebar/tab navigation, checks), `lib/year.mjs` (the calendar walk, periods, dead ends),
`lib/issues.mjs` (fingerprints, screenshots, repro steps), `lib/report.mjs` (md/html + ledger),
`bots/newPlayer.mjs`, `bots/clicker.mjs`, `bots/saver.mjs`, `bots/common.mjs`.

When the UI changes a gate or a button label the bots rely on (ADVANCE_SELECTORS and
`resolveGate` in `lib/drive.mjs`, the action helpers in `bots/newPlayer.mjs`), the bots report it as
a dead end or a failed action rather than passing silently — update the selector there.
