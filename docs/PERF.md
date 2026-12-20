# Performance on an average PC

How fast the game feels where players feel it: a simulated day, a screen switch, opening a career, and how much
memory the game holds. Measured on the **built app** with `scripts/dev/perf-check.mjs`, first measured 2026-12-20.

## How it is measured

```
npx electron-vite build
node scripts/dev/perf-check.mjs --save=<mid-season autosave.json> --out=<dir> [--avg] [--days=12] [--rounds=3]
```

- **The save**: a new 32-team career (seed 424242, the default generated world with its farm and other leagues),
  advanced by the engine to 10 Nov 2025, regular season. 5.9 MB of save text (0.7 MB gzipped). It goes into a
  scratch `HOCKEY_USER_DATA` as the autosave, and the script presses Continue on the title.
- **Sim day**: from the click on *Sim day* (on Home) until the button is enabled again, so the day is simulated and
  the screen shows the new data. 12 days in a row, then two *+7d*.
- **Screen switch**: every sidebar destination, three rounds. *First paint* is two frames after the click;
  *settled* is when the screen stops changing for 300 ms (its data has come back from the sim worker and drawn).
  The first visit builds the screen; the later visits are what you feel day to day.
- **Memory**: Electron's per-process working set (`app.getAppMetrics()`), summed, and again after a full garbage
  collection, plus the page's own JS heap through the DevTools protocol.
- **`--avg`** runs it as an average PC: every game process pinned to 4 logical CPUs at below-normal priority, and
  the page's CPU slowed 2x through the DevTools protocol. The sim runs in a Web Worker, which the 2x throttle does
  not reach, so the sim-day numbers in this mode are a floor, not a ceiling (see "What a slower CPU means" below).
- This PC: Intel i9-12900K (24 threads), 64 GB, Windows 11, Electron 42.4. Window 1600x900, off-screen, muted.
- Safety: scratch profile only, real saves fingerprinted before and checked after (unchanged on every run).

## Numbers (2026-12-20, after the fixes below)

| measure | this PC | average-PC run |
|---|---|---|
| Continue on the title → career open | 0.95 s | 0.98 s |
| Sim day, median of 12 (in season, 10–21 Nov) | 81 ms | 105 ms |
| Sim day, slowest 10% / slowest | 132 / 189 ms | 221 / 286 ms |
| +7d (a full week; the first stopped at your game day) | 319 ms | 320 ms |
| Slowest screen, first visit (Data Hub) | 108 ms | 206 ms |
| Slowest screen, coming back (The Feed) | 40 ms | 116 ms |
| Every other screen, first visit | under 100 ms | under 180 ms |
| Memory, title screen | 537 MB | 538 MB |
| Memory, career open | 646 MB (609 after GC) | 644 MB (608 after GC) |
| Memory, after every screen + 12 days + 2 weeks | 925 MB (836 after GC) | 919 MB (828 after GC) |

Memory by process, career open: main 160 MB, GPU 160–180 MB, utility 50 MB, the page (with the sim worker) 257 MB.
The page's own JS heap is 11–16 MB after GC: the career lives in the sim worker, in the same process.

The engine alone (no UI, Node, this PC) runs a mid-season day in 31 ms median (50 ms at the 90th percentile, 106 ms
at worst); opening the save in the engine takes 16 ms and exporting it 28 ms.

## Worst offenders, and what was done

| offender | before | after | fix |
|---|---|---|---|
| **The Feed**: drew every post on the timeline (up to 400 cards) on open | 124 ms first / 73 ms again (avg run: 293 / 208) | 60 / 40 ms (avg run: 129 / 116) | The newest 40 posts draw at once; the next 40 come in as you scroll near the end, or with "Show 40 older posts" (keyboard and pad reach it). `FeedScreen.tsx` |
| **Data Hub**: re-ran 600 simulated seasons for the playoff odds on every visit (~60 ms in the worker) | 112 ms first / 106 ms again (avg run: 202 / 135) | 108 / 28 ms (avg run: 206 / 58) | `Career.getPlayoffOdds()` remembers its answer until a day is played, a roster changes or the standings move (the draw is seeded by the day, so the answer is the same). Not saved; tested in `playoffOdds.test.ts`. |

Nothing else crossed 100 ms on this PC or 200 ms in the average-PC run, and a simulated day stays well under the
quarter second where a click starts to feel slow.

## What a slower CPU means

The 2x page throttle does not reach the sim worker, so for a genuinely slower machine scale the sim by its
single-thread speed. A mid-range laptop CPU from 2019–2020 runs single-threaded code at roughly a third to half the
speed of this i9, so expect a sim day of about 200–300 ms in season, and about a second for +7d. Screen switches
are mostly page work and are already covered by the 2x run.

## Open

- The page process grows from 257 MB to about 480 MB over a session of every screen, 12 days and 2 weeks; after GC
  the whole game sits near 830 MB. The page's JS heap stays small, so the growth is in the worker (the career's
  history, the inbox and feed) and Chromium's caches. Next: measure the worker's heap through its own DevTools
  target across a full season, to tell growth that is the season's record from growth that is a leak.
- A run on a real low-end PC (4 cores, integrated graphics, 8 GB) to replace the estimate above.
- The first visit to Data Hub still computes the odds once a day (about 60 ms in the worker); computing them in the
  background after a day is simulated would hide it, if it ever matters.
