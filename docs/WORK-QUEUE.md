# Work queue (owner-approved, 2026-12-20)

Worked top-down without waiting for a nudge. When a job finishes: verify it, merge if green, tick it here, start the next.
Budget: at most 2 Claude agents + Astra at once, background work at idle/below-normal priority (the owner plays on this PC).
Taste calls (design docs, look of jerseys/crests, prose) go to Max before code ships; everything else proceeds.

## Running
- [ ] 32-club fictional default league, 82 games, NHL parity + per-club identity data (agent)
- [ ] Localization slice 1: i18n foundation, UI chrome in German, overflow checker (agent)
- [ ] Skating posture from real footage (Astra): mocap7 + mocap8 committed on codex/mocap1 (push/recovery/glide/carry now match; pops 344->22); mocap9 (stop + crossover) BLOCKED on Codex usage limit until 06:18 local 2026-12-20: re-run `run-low.ps1 -Task K:\codex-lab\task-mocap9.md` after then; merge to improve-loop after it passes
- [ ] Development audit: real NHL curves done (K:\nhl-data\curves.md); our 6-season aging audit running (src/engine/audit/agingAudit.harness.test.ts)

## Next, in order
1. Story implementation (design doc approved 2026-12-20, "no need for my ok"): rumour mill + streaks done; next the other top repeaters, then ~50 decision events, then the world remembers (trade trees, history facts).
2. Development audit vs real NHL careers, then fixes (aging curves, minutes not games, injury wear, dev/skills/goalie coaches, rushed/buried prospects, sheltered minutes).
3. Jersey and crest rendering from the per-club identity specs (after the 32 clubs land); kit sheet to Max.
4. Trading audit vs NHL behaviour and FM/EHM, then fixes; market temperature + one-click counters (gap 8).
5. Contracts audit, then fixes.
6. First hour: hook ending (B1.2), contextual hints (B1.3).
7. Season chronicle + record chases; playoff presentation; Thanksgiving checkpoint.
8. Highlights in the Feed: league goals and big moments, junior prospects' clips before the draft, weekly Top 5; social clip export only if the 3D passes the jank rubric.
9. Steam Deck verified (1280x800, controller/keyboard), cloud saves, achievements.
10. Steam Workshop for mods (databases, face packs, jerseys, era databases).
11. Hockey world beyond the NHL (Europe, junior, college, Worlds, Olympics, player movement).
12. Detective-style scouting (tournaments, conflicting reports, board from scouts' views).
13. GM career weight (firing, interviews, reputation, legacy, GM Hall).
14. Localization slices 2+ (game prose with slots intact; French, Swedish, Finnish, Czech, Russian).
15. QoL rest: shortcuts on every screen; help (rating tooltips, GM encyclopedia); accessibility (colour-blind, text scaling); save safety (old-save tests, autosave rotation, corrupt-save recovery); local bug-report button; performance check on an average PC.
16. Yearly free content update plan.
17. Mocap/3D (when Astra's posture pass passes): crossovers/stops/backward source videos (ask Max before downloading).

Not now: online leagues. Not needed for Steam: code signing.

## Done
- 2026-12-20 Rumour mill: league clubs only + situation lines (f3befdfd); point streaks post at 7 games (a5d889f0); repetition 6.70 -> 5.87
- 2026-12-20 Milestone approach: stat/distance pool, singulars, no false "next few games"
- 2026-12-20 Story design doc (054bb606), approved
- 2026-12-20 Inbox: Remind me (80ddd401), Needs me filter (6a255772)
- 2026-12-19 Team cohesion reads the current lines (247d8804)
