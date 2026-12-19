# HOCKEY GAME
## Claude Code Project Context

A single-player hockey management simulation in the spirit of **Football Manager** and **Eastside Hockey Manager (EHM)** — built to eventually surpass EHM and ship on Steam. Shipping title: **Dynasty Hockey Manager** (decided 2026-12-19; "The Show" is the old working name). Competition is thin but real: Franchise Hockey Manager (OOTP) is still yearly (FHM 13, Nov 2026), plus Hockey Legacy Manager; EHM is abandoned. Never use "Franchise Hockey Manager" or "The Show" as the title.

**Start here:** read `docs/ARCHITECTURE.md` (full system design) and `docs/DATA-SOURCES.md` (hockey data plan) before doing anything. They contain the agreed design and decisions.

**Current phase (2026-07-22): FEATURE FREEZE — the 1.0 excellence campaign.** `docs/EXCELLENCE.md` is the bar and the ranked Gap List; all improvement work (including the `/improve` loop) closes gaps against it top-down. No new systems until the bars are met.

---

**Finding code:** grep `docs/CODE-MAP.md` (one line per source file, from each file's header comment) before exploring the tree; run `npm run code-map` after adding, moving or re-headering files. Multi-session work carries a short handoff note in `docs/` (example: `docs/3D-ANIM-HANDOFF.md`) so the next session starts from it instead of re-reading code.

**Writing game text:** any player-facing prose (inbox, news, scenes, reports, commentary, UI copy, variant pools) follows the `game-writing` skill (`.claude/skills/game-writing/SKILL.md`). In short: true to the sim facts, specific, in a hockey voice, no AI tells. Measure with the prose-audit harness, never assert.

## CORE ARCHITECTURE PRINCIPLES (do not violate)

1. **Sim engine is fully decoupled from visuals.** The engine emits a positional **event stream**; 2D and 3D are just renderers reading the same stream. (This is how FM works — visuals "sit on top of what the players already do.") The event-stream contract is the keystone — get it right, never rewrite it.
2. **Two fidelity modes** (EHM's model): a full per-tick engine for watched games, a fast quick-sim for the rest of the league world. Both share the attribute model and emit the same event-stream type at different resolution.
3. **Clean-room — no ZenGM code.** ZenGM's license forbids commercial/competing use. We studied its hockey engine for design (ratings, weighted selection, fatigue patterns) but write everything ourselves. ZenGM legacy repo is Apache 2.0 if any old code helps.
4. **Calibrated against real NHL data**, not tuned by feel. Build a calibration harness early.
5. **Moddable, fictional-by-default DB.** Cannot ship real NHL names/logos (NHL/NHLPA own them). Ship fictional/editable DB; community supplies real rosters as separate downloads (EHM's legal model).

---

## TECH STACK

Electron + TypeScript + React (matches existing skill). Sim runs in a Web Worker. Storage SQLite (better-sqlite3). 2D renderer = PixiJS (ships first). 3D renderer = three.js + glTF models authored in Blender (later, OOTP-quality bar — readable not flashy). One stack, two renderers, no engine rewrite to add 3D.

---

## BUILD ORDER (each gates the next)

1. `domain/` + `GameEvent` event-stream contract — the keystone.
2. `engine/quick` + league generation → sim a season, produce standings.
3. `engine/full` → dense positional stream for one watched game.
4. `render2d/` (PixiJS) → watch a game. **This proves it's fun.**
5. `calibrate/` → make the numbers match real NHL.
6. UI depth: tactics, trades, draft, contracts, development/aging, multi-season, save/load.
7. `render3d/` (three.js + Blender) → the Steam differentiator.

Timeline estimate (focused sessions): watchable v1 prototype ~1–2 weeks; deep game that beats EHM ~6–8 weeks; 3D after that (gated on Blender assets).

---

## STATUS

Playable v1 (June 2026). Build order #1–#7 all have first implementations:
- Engines: calibrated full-fidelity tick engine (real 5v4 PP, 3v3 OT, goalie pulls, playoff multi-OT) + quick-sim; shared GameEvent stream.
- Career: full year cycle — regular season → best-of-7 playoffs → offseason (awards, development/aging, retirements, 2-round entry draft, re-signing, free agency) → season rollover. Injuries/fatigue/morale/form, salary cap, AI trades with pick assets.
- UI: FM-style dark shell (sidebar + topbar + continue), 14 screens (dashboard, squad, player profile, tactics/line editor, schedule, standings, stats, trades, draft, offseason, finances, inbox, playoffs, match center). Worker protocol v2 in `src/worker/protocol.ts`.
- Renderers: 2D PixiJS and 3D three.js (procedural rink/players, broadcast cameras, event cues) behind one `MatchRenderer` contract; toggle in MatchViewer.
- Save/load: JSON snapshots via Electron IPC (`src/main/saves.ts`, versioned `CareerSnapshot`). SQLite dropped in favor of JSON saves (supply-chain: no native postinstall deps).
- 261 vitest tests. `npm run typecheck && npm test` must stay green. Frozen contracts: `src/domain/events.ts`, `src/engine/career/views.ts`, `src/worker/protocol.ts`, `src/render2d/rendererContract.ts`.

Special teams (#175) are now real: the GM edits his own PP1/PP2 + PK1/PK2 units on the Tactics screen (the sim reads `lines.powerPlayUnits`/`penaltyKillUnits`); shorthanded **scoring** is credited (`strength:'sh'` → shGoals/shAssists, real pk points); and both sims deploy the real PP/PK units on special teams — the full sim always did; the quick sim now sends PP1/PK1 out during power plays/kills (so PP1 collects the power-play goals, not a random line) and credits PP/PK **time-on-ice** literally (SH/SHP + PP-TOI/PK-TOI columns on the stats table). Plus/minus tracked by both engines. 3D uses procedural primitives pending Blender glTF assets. (Cap credibility fixed #176 — generated rosters now run a realistic ~78–99% of the cap with a top-heavy salary shape; no more over-cap or ~40% skeleton payrolls.)
