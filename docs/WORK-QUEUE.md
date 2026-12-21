# Work queue (owner-approved, 2026-12-20)

Worked top-down without waiting for a nudge. When a job finishes: verify it, merge if green, tick it here, start the next.
Budget: at most 2 Claude agents + Astra at once, background work at idle/below-normal priority (the owner plays on this PC).
Taste calls (design docs, look of jerseys/crests, prose) go to Max before code ships; everything else proceeds.

## Running
- [ ] Arms and skates (Astra jank5, Max 2026-12-21: "the arms still look screwed up ... fix the skates"): pass 4 stopped and saved as K:/codex-lab/jank4-wip.patch
- [ ] NEXT for Astra: celebrations pass (Max 2026-12-21: "like 2 celebrations and they look robotic and bad"): brief K:/codex-lab/task-celly5.md. Bench close-ups removed (e37e4605).
- [ ] Watched-engine trap/shell balance 0b2 (agent)
- [ ] Feature gaps 0b (agent): GM retire action, World Juniors call-ups + loaning NHL teenagers, college seniors, point-shot clips

## Overnight 2026-12-21 (Max: "continue on that work and the 10 from the list overnight"), in this order as slots free
1. Faces: photoreal ageing (age2 run), then portraits in the CLUB'S JERSEY (Max: "dynamically get them wearing the jersey of the team they're playing for"): generate every portrait in one plain base shirt, keep a shirt mask per portrait from generation time, and recolour/pattern it at runtime from the club's colours (canvas, no model at runtime), so a trade changes the jersey at once. Faces + crests: Max called the sheets "perfect" (crest direction approved); colours D6 still his call: build from a palette file so it is one swap.
2. 84-game season (0c). 3. Coach-built lines reading "Poor chemistry: Nobody to finish". 4. Story: the other top repeaters, ~50 decision events, the world remembers. 5. Development audit vs real NHL careers, then fixes (dev too predictable from the hidden ceiling). 6. Jerseys and crests from each club's identity (palette file; D6 swap later). 7. Trading audit, then contracts audit. 8. First hour: hook ending, contextual hints. 9. Steam polish: chronicle and record chases, highlights in the Feed, Steam Deck, cloud saves, achievements, Workshop. 10. Later epics (world beyond the NHL, detective scouting, GM career weight, localization, QoL) as specs first.

## Done 2026-12-20
- [x] Jank pass 2 (a0ee605f) · yearly-update tooling and cap · no endless rebuilds (f1718245) · roles and duties (613f9a4b) + role learning (6677fd17)
- [x] Playoff bracket + playoff stats (2db09b1a) · value overhaul + shopping players (fe0c4911) · counters, system fit, truthful postgame (ffab44d4)
- [x] Watch international tournaments (70a8b677). Left: the GM in the stands improving his scouts' read; IIHF 10-min group OT (engine has 5)
- [x] Harder gem-hunting (ad91e7a9): ceiling reads are ranges, AI clubs scout; late regulars 70% -> ~30% (NHL 10-20%). Left: dev nearly predictable from hidden ceiling; profile shows a CHL-import 'Drafted 2024' line
- [x] Jank pass 3 (a0a30372)
- [x] Faces + crests pilot on the local GPU: sheets sent to Max; D2 style, D6 colours, D7 crests await him

## Next, in order
- Playoffs screen (Max 2026-12-20): a real bracket, East on the left and West on the right, rounds stepping in to the Final in the middle (series score, seeds, crests, click a series for its games); plus a Playoff statistics tab (playoff-only skater and goalie tables, sortable, your players highlighted like League statistics). Queue after the value overhaul.
- Systems that counter, and postgame talk that tells the truth (Max 2026-12-20: 'can a team beat another just by countering it even if they're worse players on paper ... make the interviews afterwards reflect what ACTUALLY went right or wrong'). (1) MEASURE first: docs/LEVER-AUDIT.md priced each coach system against a fixed opponent (forecheck trap vs press ~12 pts, carry vs dump ~10, pass risk ~11, coach fit 2.5, PP/PK coach 3.4, line assembly 24) but never system A vs system B; run a matchup matrix (every 5v5 system pair, equal and unequal rosters, agent engine and quick sim) and report whether any counter exists today. (2) If counters are absent or tiny, add a small hockey-true counter layer both sims read (e.g. a trap blunts a speed/rush team, a hard forecheck punishes slow puck-moving D, a big gap invites dump-ins), bounded so a counter is worth roughly what real coaching is (a few points a season; an upset more often, never a lock), with the opponent's system readable in the pregame scouting. Never widen a calibration band. (3) Per-game 'why' facts from the event stream (shots and chance quality, special teams, goalie, discipline, where the system won or lost: forecheck turnovers forced, rush chances allowed, zone time), fed to the coach's postgame quote, the presser, the match report and the assistant's read; prose follows the game-writing skill and the prose-audit harness; no generic filler when a real reason exists. (4) Max, same day: 'the fun in FM is having a 2.5-star player be a better fit than a 3+ star because they fit the style and may be good at one thing that is valuable to the team'. Make individual system fit real: the coach's system and the line's roles reward specific skills (a hard forecheck wants speed and checking; a possession system wants passing and puck protection; a trap wants positioning and stick work), so a 2.5-star specialist who fits can out-produce a 3-star generalist in that slot, in both sims, measured (a test that shows it on generated rosters) and bounded (talent still wins most of the time). The profile's System Fit card and the depth chart say which one thing he brings the team, and the assistant/scouts point out such fits when shopping.
0. FIRST (Max 2026-12-20) Shopping players: today tradeStatus 'listed' only lets a call through the AGM filter; generateAiOffers (src/engine/league/trades.ts ~2530) targets the GM's best 1-3 NHL roster players at a need and never the block, the farm or held rights. Build: listed players (NHL, AHL, rights) are what needy clubs call about, rate rising to the deadline, realistic prices; a 'Shop him' action (AGM phones around, reports best offers and who passed, with reasons: cap, sellers, value); the trade block screen shows listed men, who called, best offer each. Trade realism rules hold. ALSO (Max, same day): (1) value ignores production: playerValue = ratings, age, contract only, so Podkolzin (32 pts in 46 GP, top six) shows 'Depth'; blend a sample-weighted production read (this season + last, points pace vs position, TOI role) into value, measured so stars aren't inflated by hot streaks; (2) AI offers 1sts that are lowballs for good players: price offers off the fixed value; (3) league deadline day is quiet: measure trades per day around the deadline vs the NHL (about 20+ deals on deadline day, mostly depth and rentals for picks) and make contenders buy depth and rentals from sellers; (4) calls about depth and rental players, not only the GM's top 1-3. (5) Max: 'value determination needs to be a lot better, as a whole for everything': ONE value used by tiers, market read, club books, offers, asks, contracts, AGM verdicts; they must agree (Deal Balance showed Ruzicka 'Fringe' and 'HOT, 13 clubs bid' at once; two 1sts read 'Roster player'); a positional or clause deal-breaker ('short in the crease') shows as a hard no with the reason, never as a value gap the bar says you can close.
0. (Max 2026-12-20, next free agent slot) Roles you can change + chemistry tuning: GM sets each skater's role (sniper, playmaker, two-way, power forward, grinder, enforcer, shutdown D, puck-mover...) and duty; the role changes what he does on the ice (shot vs pass choices, forecheck, hits, defensive position) in both sims, balanced by measurement (no role dominant, off-role costs); line chemistry reads the set roles and says why a line is poor and what would fix it; asking a player to change role can start a talk and he can refuse (personality, status, contract year). Design doc first, then build.
0. (Max 2026-12-20: are gems too easy to find?) Measure first on autopilot runs: share of the draft class at knowledge >= 95 on draft day (exact ceiling shown), hit rate by round for the GM's club vs AI clubs vs real NHL draft history (K:/nhl-data), how often late gems were flagged at >= 4 stars. If too easy: full knowledge still shows a range, combine boost only with a scout there, error tied to each scout's eye. Never widen a test bound.
0. (Max 2026-12-20) Watch international tournaments: World Juniors, Olympics / Nations Cup, Worlds; follow a nation; watch the games your players and prospects play in (and every medal game) in 2D/3D with national colours (flags only, no federation marks); sim the rest; a GM in the stands gives his scouts a better read on the kids there.
0a. (Max 2026-12-20, next free slot) Faces + logos study: AI-generated faces for fictional-DB players and staff and for newgens (local model vs an MCP generator Max connects), consistency, licence, cost, size, how they ship and how newgens get faces in a running career; better crests/logos for the 32 fictional clubs. Study first, sample sheet to Max, no paid generation or downloads without his yes.
0b. (Max 2026-12-20) Feature gaps: GM retire action (Hall after retiring); World Juniors pulls junior stars from their clubs + GM loans his NHL teenagers; college seniors by years of eligibility; defencemen's goals re-creatable as clips (point-shot option in re-creations).
0b2. (found 2026-12-20 by the counters work) Watched-engine balance: trap and shell lose 40-50 pts/82 to every system at equal talent because they are out-shot by 24-35 a game; fix in the agent engine, measured, quick sim untouched.
0c. 84-game season from 2026-27 after the rules-file agent (re-calibrate, season tests).
0. Decided 2026-12-20: price $19.99 one-time, no paid expansion in year one; 84-game season from 2026-27 (check the agreement; re-calibrate the engine and season tests); skating reference downloads yes (list each file, source, size first). Yearly-update details later (Max).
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
- [x] 2026-12-20 QoL rest (save recovery, encyclopedia, accessibility, shortcuts, bug report, perf); localization slice 2 (fr, sv, fi, cs, ru); yearly update plan (docs/YEARLY-UPDATES.md); 3D jank pass 1; first-hour pacing
- [x] 2026-12-20 Detective scouting: scout eyes and splits, scouting trips, board from the scouts, two-years-on verdicts (docs/SCOUTING-AUDIT.md)
- [x] 2026-12-20 World beyond the NHL: college free agency, Europeans going home, July 1 landing spots (docs/WORLD-AUDIT.md)
- [x] 2026-12-20 GM career weight: firing scene, interviews vs named rivals, reputation effects panel, legacy page, Hall letters (docs/GM-CAREER-AUDIT.md). Open: rebuild cost needs Max's yes
- [x] 2026-12-20 Skating from real footage merged (mocap7-10): stop leans 45 deg at the broadcast camera, pops 344 -> 22
- [x] 2026-12-20 Mods as packages: mod.json, Mods screen, Prepare for upload, data-only safety (owner's Workshop steps in docs/WORKSHOP.md)
- [x] 2026-12-20 Season chronicle, record chases, trade trees, history facts (597db785); past-tense pass (5c4c49b5)
- [x] 2026-12-20 Feed highlights: League Highlights clips re-created from the game sheet, weekly Top 5, draft class on tape (76d095c7). Export not built: 3D fails the jank rubric
- [x] 2026-12-20 Contracts pass 3: goalie price curve, arbitration ceiling + GM-filed hearings, AI owners clear room for the GM's offer sheets, LTIR for call-ups
- [x] 2026-12-20 Steam Deck: 1280x800, controller + keyboard, Cloud-ready saves, 38 achievements (owner's Steamworks steps in docs/STEAM-DECK.md)
- 2026-12-20 Contracts audit merged (91194287): AI keeps young RFAs (51 walked -> 13), give-ground talks, honest clauses, UFAs test July, offers seeded with the asked clause (18/28 -> 28/28), RFA discount, AI in-season extensions, 35+ term caps, offer-sheet matching, AI opens under the cap. docs/CONTRACTS-AUDIT.md
- 2026-12-20 First hour merged (8fba8398): opening-night hook from real save state, 10 first-encounter hints EN/DE. Open: one Continue skips 10 weeks, day-one season label mismatch (2025 vs 2026-27), captain dialog, board meeting skips camp week. docs/FIRST-HOUR.md
- 2026-12-20 Crests + sweaters merged (38e36d0c): original crest per club, home/away/alt in UI and 3D, kit sheet sent to Max for taste notes
- 2026-12-20 32-club fictional default league merged (1e0d34e6) + 6 engine/judge fixes it exposed (a4555601..67f48d4c): crease camping behind the line, replays over faceoffs, offside line edge, bounds unchanged
- 2026-12-20 Development vs 20 real NHL seasons: season read fixed (par line was 1.4-2.6x too high), prime years move, late decline softened, young in-season budget up (a923fc34, 2a46bdec). Points/82 from 20 to 25: +11.7 -> ~+14-16 (NHL +18.9); curve tracks NHL from 28 on.
- 2026-12-20 Trading audit, two passes (merged 6188c831, 4f8066a4): honest + near-miss counters, market temperature, deadline sellers, no flipping, no contender core sales, Ask his agent (NTC), why-the-price reads. Open: rental price gap, cap-dump giveaways.
- 2026-12-20 Localization slice 1 merged (bc26f001): 528 keys EN/DE.
- 2026-12-20 Scout-report openers (d59f5c76), milestone approach pool (66decf5a)
- 2026-12-20 Rumour mill: league clubs only + situation lines (f3befdfd); point streaks post at 7 games (a5d889f0); repetition 6.70 -> 5.87
- 2026-12-20 Milestone approach: stat/distance pool, singulars, no false "next few games"
- 2026-12-20 Story design doc (054bb606), approved
- 2026-12-20 Inbox: Remind me (80ddd401), Needs me filter (6a255772)
- 2026-12-19 Team cohesion reads the current lines (247d8804)
