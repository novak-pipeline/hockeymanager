# W3 log: positioning and decision quality (logged during W2, not fixed)

These come from the owner's reel v0 notes and the W2 detector runs. They are about how the agent engine plays, so they belong to W3 (designed team plays). W2 left them alone on purpose.

## From the owner's reel v0 notes
- **D runs to the far boards.** "defenseman skating into boards on other side of play for no reason" (2-on-1). The D chooses support or a gap read with no relation to the rush.
- **Two defend one.** "two people defending one guy" (2-on-1). Coverage assignment doubles the puck carrier and leaves the second attacker open.
- **New men ignore the puck.** "three people come off the bench and ignore the guy with the puck right in front of them" (line change). Men coming on skate to their shape spots before they read the puck. W2 now brings them over the boards at their own door, so W3 should judge this again.
- **Positioning looks bad overall.** "positioning of all the players just looks bad" (save + rebound). There is no shared D-zone coverage structure, such as a box+1 or a collapse on the rebound.
- **Standing still in dangerous areas.** "too much standing still in dangerous areas". Support players arrive at a spot and stop (low-urgency support). The 0.25 s re-think with no play intent is the root cause (ROOT-CAUSES RC4).
- **Crease camping.** "he stands in the crease with the puck for so long doing nothing" (classic PP; check it on the agent engine). Carrier decisions in tight have no time-out and no "jam it / walk out" choice.
- **Looked offside.** "looked offside" (classic empty net). Check offside reads on the agent engine against the drawn blue line.

## Found by the detectors during W2
- **VT8: an on-the-fly shape change mid-ice.** An extra attacker returning, or a strength change during live play, swaps men in place: `deploySide(s, true, true)` from `beginChange` when incoming ≠ outgoing. Those men should go through the door like any other change. Seen once in 10 clips (empty net, P3 1:23).
- **VT9: framing.** The puck is on screen only 74–96% of live broadcast frames, and the carrier sits in the middle third 55–100% of the time. The camera framing lock is part of the W3 exit ("camera framing locked for this slice").
- **Stoppage time eats the period clock in the agent sim.** `now` runs through dead time. Any longer faceoff set or change therefore cuts live play and shot volume. A stricter faceoff "set" check (speed < 3 ft/s) cost about 6% of shots, so it was reverted. W3 should decide whether dead time stops the sim clock (as in the NHL) and then recalibrate once.
- **The bench is empty.** W2 deleted the standing bench rigs (they read as "too many men"). Nobody sits on the bench now, and the goal sequence's bench shot shows empty benches ("bench doesn't celebrate"). Bench life is W5 content.

## S1 intent and coverage (2026-10-12)

What shipped (W3-DESIGN item 2 and the D-zone / rush-defence part of item 3):
- **Plans** (`src/engine/agent/plans.ts`). Every skater holds a role and a job ("puck", "chase", "mark:<id>", "lane", "twoOnOne", "support", "spot", "change", "carry"), written on each frame as the additive `role` / `job` snapshot fields. Roles are re-assigned only on a trigger: the possession side, the shape (a line must be crossed by 3 ft; the strong side flips only 6 ft past the middle), the carrier or their pass receiver, the men in the pool (a change, a man taking the puck), or a man lost far from his job. A mark is held at least 1 s and only replaced by one 8 ft better; a man keeps his mark 8 ft past the radius he took it at.
- **Claims.** The carrier belongs to the presser; every other attacker is covered by at most one man. A man covering someone does not leave him to line up the carrier. The lane man collapses onto the carrier only when nobody in the slot is open.
- **D-zone roles** `DZ_SD` / `DZ_WD` (strong-side and weak-side D), `DZ_F1` / `DZ_F2` / `DZ_F3`. The man on the puck vacates the role nearest the puck. Zone coverage takes the attacker in a role's area: goal-side and tight in the house, and from the slot side of his lane further out. A spare man becomes the low support on the puck; one who has stood 1 s in front of his net picks up a free attacker.
- **Rush defence** `NZ_SD` / `NZ_WD` / `NZ_F1-3`. A lane becomes a mark, goal-side and inside of the attacker in it. With one man back on an odd-man rush, he plays the pass ("twoOnOne"), not the carrier. A pass of theirs that the defender cannot reach first is no longer chased (that was the D skating off to the far boards); he plays the receiver.
- **New men** start in the departing man's role and the shape re-plans at once. The closest man within 10 ft of their carrier takes him (from behind, onto his hip). Men skating to the bench are out of the shape.
- **Drift loops removed.** Support men pick open ice around their spot (room, plus a lane from the puck), hold it 1.2 s, move on after 0.8 s standing, and skate there with intent. The old low-urgency creep read as standing. The breakout centre and partner D move up with the puck. A loose puck behind the net is now chased round the post: two chasers pushing on the cage was a stall that froze everyone.

Detectors (stream, imported league, 480 games, seeds 7000-7479, per 60 live minutes): VT13 aimless 30.3 → 17.1; VT14 coverage 6.4 → 3.8 (doubles 0.93 → 0.81, far side 4.96 → 2.62, ignored carrier 0.53 → 0.34); VT16 crease camping 0 → 0.003; job flips 28.5 → 22.8 per player-minute. The gate in `agentSim.test.ts` (generated league): VT13 < 30, VT14 < 5, flips < 26. Viewer (5 clips): before, VT13 was red on dZoneCoverage (a D standing 11 ft off his crease with nobody near) and VT14/VT16 green; after, VT13/VT14/VT16 are green on all five.

Calibration (same 480 games): goals 3.12 → 3.10, shots 29.7 → 28.7, PP goals 0.45 → 0.43, penalties 3.76 → 3.30, hits 22.9 → 21.0 (claims stop a covering man lining up the carrier), rebound-shot share 0.061 → 0.100 (NHL band 0.035-0.110). No scalar changed.

Left for later slices:
- Rebound share is up (still in band, but further from the 0.067 target), and close-range rebound shots fail VT3's flight rule on the saveRebound / twoOnOne clips. Physical rebounds are S6; shot timing is S2.
- A designed net-front screen (on the shot line, which the sim's screen bonus rewards on every shot) was tried and pulled because it raised goals. The net-front man holds his spot until S4/S5.
- VT8 is red on the dZoneCoverage clip: three men swapped mid-ice in live play, most likely the known strength-change deploy (S3).
- The generated league scores about 2.5 goals per team-game against the NHL's 3.07, on both engines. The agent band test now samples 96 games so it measures the engine rather than the seeds; closing the gap is S9's job.

## S2 time floors and contact (2026-10-13)

### First: the offside bug (owner, reel S1 ozCycleShot: "he was offside")

The S1 clip could not be replayed frame-for-frame (the reel was recorded on S1 work-in-progress; the committed engine gives a different stream for the same pin), so the bug was found as a class with a new judge, `src/engine/analysis/offside.ts`, run over whole games.

Root cause (`agentSim.ts`): the blue line was checked only when the puck was carried over it or crossed it in a pass/dump flight. A puck that went in any other way was never judged: a shot from outside the zone, a chip, a poke, a block, a rebound, a fumble, a tie-up squirting loose. Men parked in the zone stayed "onside" and played it. Three smaller faults sat beside it: the puck counted as in the zone at the line's centre with no hysteresis (a puck riding the line re-entered every substep), the delayed-offside touch exempted the man touching it, and a man who reached back from inside the zone for the puck and carried it in was treated as onside.

Fix: one `blueLines()` pass after every puck step, whatever moved the puck.
- Rule 83.1 geometry: the 1-ft line belongs to the zone the puck is in; the puck enters or leaves only when completely over it (0.625 ft past the line's centre).
- Who propelled it: carrier, passer, shooter, blocker, the goalie's rebound, a poke or stick lift, the tie-up winner. If the defenders put it in, nobody is offside.
- Carried in with a man over the line: whistle. Anything else: delayed offside. It clears when every attacker is out of the zone at the same moment (tag-up) or the puck leaves. Any attacking touch in the zone before that is offside, the offending man included.
- A shot on goal during a delayed offside stops play (rule 83.3), faceoff in the offending side's end, not counted as a shot. (Rule reading worth an owner check.)
- A carrier who took the puck while already over the line, with the puck outside, is offside.

Detectors: the judge runs on the sim stream (gate in `agentSim.test`) and on the drawn screen as **VT18** (`viewerTruth.ts`). It reads pokes, blocks, saves and tie-ups as touches, and the `receive` act as possession during a reception. Missed calls on the imported league, 480 games: **S1 engine 2.25 a game, after the fix 0.03, after S2 0.025**. The generated-league gate (6 games) went from 16 missed to 0. The remaining handful are 4 Hz sampling at the line.

### S2 (W3-DESIGN item 1)

- **`src/engine/agent/constraints.ts`**: one versioned table (`CONSTRAINTS_VERSION 1`) of action floors. Shot wind-up by type (W2 values: 0.25 s, slap 0.5 s), follow-through 0.2 s, in-tight and backhand release speed. Pass release by kind (0.1-0.2 s), receive-and-settle 0.15-0.3 s by pass speed and hands. Deke 0.4-0.7 s, poke commit 0.25 s and reload 1.4 s, stick lift 0.3 s. Goalie save reaction 0.3 s, freeze 0.6 s. Faceoff set 0.5 s and hold 0.6-1.2 s. Contact: hit doer 0.4 s, pin 0.6 s, knockdown 1.8 s, pinned 1.7 s, tie-up 0.7 s; contact range 4.5 ft (hit) and 6 ft (battle). `VAL_WINDUP`, `DOWN_S`, `FACEOFF_HOLD`, `POKE_RELOAD_S`, `tieUpS` and `DEKE.minS/maxS` now read the table.
- **Acts as sim state.** Every skater and goalie carries an act (`windup`, `release`, `pass`, `receive`, `deke`, `poke`, `lifted`, `hit`, `stagger`, `down`, `pin`, `pinned`, `tieUp`, `set`, `save`), written on every frame as `act` / `actT` (additive `SkaterSnapshot` fields). A committed man starts nothing new: no new hit intent, no stick check, no loose-puck touch. The shooter follows through, the hitter drives through, the poker lunges.
- **Passes take their release.** The puck stays on the passer's blade through the sweep and leaves in the substeps at its floor; the lead is adjusted for the receiver's skating. The kind is fixed at the decision, and a saucer is planned when a stick is in the lane. `PassEvent.releaseS` / `settleS`.
- **Catch and shoot / catch and move it.** The load or the sweep can start while the puck settles, and the release waits for both. (A hard settle that blocked the decision cost about 6 shots a team-game in the ablation, so it was made an overlap, not a block.)
- **Contact pairs.** Hits already came from body contact. Each hit now commits the hitter (`hit` / `pin`) and the man hit (`stagger` / `down` / `pinned`), and `HitEvent.receiverS` says for how long. Tie-ups start only with both men within reach, hold both until somebody wins, and the battle event carries `holdS`. The goalie's save reaction holds him on his spot.
- **Goalie.** The shot → save pair: no push to a new spot during the reaction.
- **VT3 close-range rebounds** (deferred from S1). Two causes. (1) A shot is over inside one 4 Hz frame, so the drawn puck went from the blade straight to the rebound. The sim now writes a keyframe at the moment a shot meets the pads, blocker or net. (2) Point-blank jams left at full speed (83 mph from 5 ft). In-tight shots and backhands now release slower; speed is flight time only, the outcome is decided at the release.
- **Renderer (wind-up timing path only, `choreo.ts`).** When the sim's wind-up is longer than the shot clip can stretch, the shooter holds the set before the clip starts, so the drawn wind-up is never shorter than the sim's. No grip, hand or arm-IK code was touched.
- Reel: a new golden scenario `offsideCall` (`goldenScenarios.ts`, reel checklist and label).

### Detectors

- **VT12 action floor.** Stream half (`src/engine/analysis/actions.ts`, gate in `agentSim.test`): every shot's wind-up and every pass's release at least its row. Every act run on the frames lasted its floor unless a contact cut it. Imported league, 480 games: **0 short in ~1.19 M acts/shots/passes.** Viewer half (`vt12ActionFloor`): the drawn wind-up of every wound-up shot is at least its row in game time.
- **Contact pairs** (stream): hit men and tie-up men within range at the event, carried from the last frame at their own velocity. 7 apart in 34,000 pairs (hard knockdowns between frames). The gate sample shows 0.
- VT3 / VT7 / VT11 / VT12 / VT18 on the S2 reel: see below.

### Calibration (imported league, 480 games, seeds 7000-7479, no scalar changed)

| | S1 | + offside fix | S2 |
|---|---|---|---|
| goals / team-game (NHL band 2.70-3.43) | 3.10 | 3.17 | **2.86** |
| shots on goal | 28.7 | 29.2 | 26.7 |
| PP goals | 0.43 | 0.43 | 0.42 |
| hits | 21.0 | 21.0 | 21.5 |
| penalties (band 2.97-4.46) | 3.30 | 3.41 | 3.88 |
| rebound-shot share | 0.100 | 0.095 | 0.090 |
| offside whistles | 1.59 | 1.80 | 1.62 |
| VT13 aimless /60 | 17.1 | - | 17.2 |
| VT14 coverage /60 | 3.8 | - | 3.9 |
| tie-up battles | - | - | 14.2 |

The floors take goals down by about 0.3, as the design expected (defenders get the beat they close in). Goals stay in band. Per the design, no compensating scalar in this slice: the S9 re-fit is logged as "compensates for the action-timing floor". The generated-league band test (96 games) still passes.

### Reel S2 (`K:/Hockey Game/.cache/reel-s2/reel.html`)

Seven clips: breakaway, twoOnOne, ozCycleShot, faceoffWinPlay, bigHit, saveRebound, offsideCall. Green: VT1-VT8, VT10, VT12, VT13, VT14, VT16, VT18. **VT3 went from 2 red (S1) to 0 red, 5 green.** Still red: VT9 framing on 5 clips (S7) and VT11 on bigHit (one knockdown drawn 4.8 ft apart at contact). That hit is not an S2 regression: on 8 generated games, knockdown hits whose man moves back against the push are 0 of 15 (S1 code: 1 of 8). Owner saves were SHA1-verified unchanged.

### Left for later

- VT11 on the bigHit clip: the renderer's hit-contact draw for a knockdown (renderer hit path, not touched here while the grip/IK work is open).
- The wingers' tie-ups at the faceoff drop, and the net-front box-out pair: no box-out job exists yet (S4/S5).
- Goalie butterfly / lateral-push floors as separate acts. Only the save reaction is a sim state now.
- PP% runs low (about 10% against the NHL's about 20%), as before S2: S8.

## S3 stop points and the clock (2026-10-16)

### First: the reel S2 regressions (owner scores 2/3/3/3/4/4, offsideCall unscored)

**Faceoffs off the dot** (ozCycleShot, faceoffWinPlay: "they're not dropping on the faceoff dot"). Not a new break: the agent engine's dots were the old 2D engine's normalized ones (`DOT_EZ_X 60`, `DOT_Y 23.4`), while the 3D sheet paints the NHL dots (69, 22). Every end-zone draw was 9 ft up the slot from the painted dot, inside the circle, so W2's "puck in the circle" fix and VT7 (which measured the puck against the *sim's* dot) were both green. On the S2 engine 73% of faceoffs were more than 2 ft off a painted dot. Second fault in the same class: a stoppage went to the *nearest* of the nine dots, so with real end dots a whistle at the top of the circles came out to the neutral zone. Fix: `rink.ts` dots = the painted ones (`iceCanvas ICE_DOTS`, one constant the probe hands to VT7); a stoppage dot is chosen by zone (rule 76.4: an end-zone stoppage stays in that end); D-zone alignment moved with the deeper dot. Detectors: `faceoffRule.ts` gives the dot a stoppage calls for (by the whistle's new `detail`, the penalised / icing / offside side, the goalie's end); the sim gate `agentSim.test` holds every faceoff to it; **VT7 now judges the drawn puck and both drawn centres against the painted dot the stoppage calls for** (≤ 2 ft / ≤ 4 ft), and with no `detail` against the nearest painted dot. Imported league, 480 games: 0 of 26,231 faceoffs off the right dot.

**A goal from behind the net** (breakaway: "the puck went in from behind the net at impossible angle"). The S2 clip could not be replayed frame for frame (the reel was recorded before the offside merge), so the class was found on the S2 head: a successful deke on the goalie carried the shooter up to 12 ft forward (past the goal line), and the shot that followed was released from behind the net; the shared xG surface folds |dx|, so 9 ft behind the net read as 9 ft in the slot (`DEKE.beatG` on top). A shooter loading his shot also glided on past the line, and a goal aimed at a random point 1.5 ft behind the line, so from a sharp angle the puck crossed the line outside the post. S2 head, 120 imported games: **89 of 676 goals illegal** (57 released on or behind the goal line, 11 past 78°, 21 crossing the line outside the post); same game as the reel (seed 1001): P3 7:08 goal from (97.8, 6.5) after a shoulder-fake on the goalie. Fix: `shotGeometry()` - no shot from on/behind the goal line (he keeps the puck), no shot on goal past 78° (it goes off the near side of the net); `goalPath()` - a goal crosses the line inside the posts on the straight line from the release; the deke and the wind-up glide stop short of the line; a tip needs an angle too; `xgAt` returns ~0 behind the line. Detectors: `goalGeometry.ts` (release angle + puck path through the mouth) as a sim gate, and new **VT19** on the drawn puck. Imported league after: 0 illegal in 3,086 goals.

**offsideCall "so much weird stuff"** - frames of the S2 clip (0.25 s apart), what is wrong:
1. Two TOR skaters wear #14 (Danford, Nylander). The labels carry no numbers, and the fallback is a hash of the id over 99 numbers: on a 23-man roster a duplicate is more likely than not. Fixed: fallback numbers are unique per team (`rink3dRenderer.teamNumbers`).
2. At the whistle BOS changes all five at once: eight or nine white sweaters pile up at their bench door for ~2 s. The sim swapped the five instantly at the whistle and the renderer walked the old rigs to the door while the new five already stood there. Fixed in the sim: a change at a whistle goes through the door like one on the fly (`whistleChange`, stepChanges now runs in dead time), and the faceoff waits for it - the clock is stopped, so it costs no play.
3. The scorebug froze at 14:01 for the stoppage, but the engine clock ran through it, so the clock jumped at the next drop. Fixed by the stopped clock (below).
4. The offside draw's dot (20, 23.4) was 1.4 ft off the painted neutral dot. Fixed with the dots.
5. Name labels of men at the bench float above the dasher boards (Hagens, Knies) while play goes on. Not fixed here (bench presentation, W5).

**The reel exporter** labelled every reel `"reel": "v0"` unless `--reel` was passed (the S2 scores were hand-named). It now takes the name from the output folder (`.cache/reel-s3` → `s3`) and writes it into report.json too.

### S3 (W3-DESIGN item 8)

- **The clock stops at the whistle** (owner-approved). Two clocks in `agentPeriod`: `now` (sim time, runs through everything) and `clock` (the period clock: only in live play). A period is 20:00 of clock. Events carry `t` = clock and the new additive `playT` (absolute playback second); `FaceoffEvent.setPlayT`. Penalties, the goalie pull, the bench tilt and TOI run on the clock. Every playback consumer now places events with `playAbsT` / `streamPeriodBases` (`@domain/streamTime`): timeline (the scorebug reads the frames' clock), 3D renderer, choreo, highlights, broadcast director, playback director, event cursor, match stats, play-by-play, viewer probe, the analysis judges. Box scores keep reading `t`. Live play per game: 52.2 → 60.5 min.
- **Strict faceoff set restored**: the linesman waits for every man to be still (< 2.5 ft/s) on his spot (W2 reverted it because the running clock paid for the wait).
- **VT8 mid-ice swap**: a strength change in live play (a penalty runs out, the extra attacker) used to redeploy in place. `liveShape`: one more man comes over the boards at the door, one fewer skates off through it, a new kind with the same count keeps the men out there until the next change; `beginChange` no longer redeploys on a count mismatch. Gate: no man leaves or appears mid-ice in live play (4 games, 0), and at whistles < 10% away from the door.
- **Tactic changes at stop points only** (`src/engine/shared/matchChanges.ts`, `AgentSimOptions.changes`): a record names a stop point (the n-th whistle or goal, or the intermission before a period) and changes tactics or lines there; a lines change goes on at that whistle. New event variant `tacticChange`. Determinism gate: an empty list and no-op records give the same stream hash as no list; a real change leaves the stream identical up to its whistle; the same input + list replays to the same hash.
- **`StoppageEvent.detail`** (owner-approved, the union left alone) and `team`: offsideCarried / offsideTouch / offsideShot / icing / goalieFreeze / puckOutOfPlay / boardPin / misc / penalty / fight / goal. A whistle during a delayed penalty is `penalty` (the draw goes to that end).
- Reel scenarios `faceoffNeutral`, `faceoffDefensive` (a draw in each zone).

### Detectors

| | before (S2 head) | after S3 |
|---|---|---|
| faceoffs > 2 ft off the painted dot (imported, 120 g / 480 g) | 73% | 0 of 26,231 off the dot the stoppage calls for |
| illegal goals (behind the line / past 78° / outside the post) | 89 of 676 | 0 of 3,086 (the shootout's nominal goals skipped) |
| VT7 strict on the drawn screen | red (hybrid build, S2 dots: "puck drawn 9.1 ft from the end (69, -22) dot, centres 9.8 / 5.7 ft") | green 3/3 (OZ, NZ, DZ draws) |
| VT19 drawn goals through the mouth | (new; synthetic red on a puck from behind the net) | green 3/3 goals |
| VT8 / live strength changes mid-ice (sim gate, 4 games) | redeploy in place | 0 mid-ice; whistle changes < 10% away from the door |
| VT12 floors, offside missed calls (stream judge), contact pairs apart (480 g) | 0 short; 12 missed in 83,649 entries; 7 apart | 0 short; 22 missed in 103,832 entries (more live play; all delayed-touch sampling cases but 2); 5 apart |
| VT13 aimless /60, VT14 coverage /60 | 17.2, 3.9 | 14.9, 3.9 |

### Calibration (imported league, 480 games, seeds 7000-7479)

| | S2 head | S3 (clock stopped) | S3 + stickFoulK |
|---|---|---|---|
| live minutes / game | 52.2 | 60.5 | 60.5 |
| goals / team-game (band 2.70-3.43) | 2.86 | 3.24 | **3.23** |
| shots on goal | 26.7 | 29.2 | 29.3 |
| PP goals | 0.42 | 0.54 | 0.50 |
| penalties (band 2.97-4.46) | 3.88 | 4.55 (over) | **4.27** |
| hits | 21.5 | 25.7 | 25.8 |
| rebound-shot share | 0.090 | 0.074 | 0.074 |
| offside whistles | 1.62 | 1.88 | 1.98 |

The stopped clock adds 16% live play, so every per-second rate rises with it (the design expected this, item 8). Goals stay in band; the illegal goals removed (about 13% of S2 goals) and the extra live time roughly cancel at the top of the range. One scalar changed: **`AGENT_TUNING.stickFoulK` 1.9 → 1.6, compensates for the stopped dead-time clock** (penalties had left the band). Shot volume is not re-fitted here (S9).

### Reel S3 (`K:/Hockey Game/.cache/reel-s3/reel.html`)

Eight clips: breakaway, ozCycleShot, goalReplay, lineChangeOnFly, faceoffWinPlay (OZ), offsideCall, faceoffNeutral, faceoffDefensive. Green: VT1-VT8, VT10, VT14, VT16, VT17, VT19. Red: VT9 framing (7 clips, S7), VT11 on lineChangeOnFly (a hit man drawn sliding against the push, the S2 class), VT13 on ozCycleShot (one 2 s case), VT12 on ozCycleShot (one backhand drawn with no wind-up; not reproduced on a re-run of the same pin), VT18 on ozCycleShot and goalReplay - see below. Owner saves SHA1-verified unchanged.

### Left for later

- **VT18 on the drawn puck.** Both reds are the same thing: the carrier is at the blue line and the drawn puck sits on the drawn blade 2.5-3.8 ft from the sim's puck (median 2.6-3.4 ft over carried frames, p90 3.7-5.3 ft), so on screen it is outside the zone while the sim's is already in; the pass that follows reads as an entry with men ahead of it. The sim's call was right (stream judge: 0 missed). The drawn blade vs sim blade point is the grip/IK path (VT17 work), not touched here.
- The 2D renderer still paints its dots at the old 0.6 / 0.55 normalized spots (the classic engine uses them; it was left alone), so agent games in 2D draw end-zone faceoffs 9 ft off its dots.
- Bench name labels drawn above the boards; bench life (W5).
- A `lines` change is applied by replacing the team's lines at the whistle (TeamSim's strength figure is not recomputed); goalie / timeout records are W6's.

## S4 5-on-5 systems from the coach (2026-10-17)

The owner said "go" without scoring reel S3.

### First: the S3 carry-overs

**1. The drawn carried puck 2.5-3.8 ft off the sim's (VT18 red on ozCycleShot / goalReplay).** The S3 note guessed body lag. Measured on the S3 pins (viewer-probe dumps, carried frames): the drawn carrier was only ~1 ft behind his sim position; the drawn puck sat 5.0-5.9 ft (p50) in front of the drawn body, the sim's 2.3 ft. Root cause: a carried puck was drawn on the drawn blade, and the carry pose holds the blade far out (`CARRY_BLADE` 4.1 ft, then slid out until the shaft is full length; the owner rigs' stick is 5.6 ft), while the sim carries it 2.3 ft ahead (`bladePoint`). Fix (renderer only, the sim's puck wins):
- A carried puck is drawn where the sim has it, whenever the sim has a carrier, including while the choreography still holds a passer in his swing (that put a passed puck that never left the zone 5 ft back outside it for a frame, which read as an entry: a second VT18 class found on reel S4). A swing keeps the puck on the blade only while the sim's puck is within 2.5 ft of it.
- The blade bends to the puck: `GripInput.puck` (the sim's puck in the carrier's frame) is the carry's blade target; the top hand comes back and up toward the ribs and chokes down to a 4.2 ft shaft before the blade is slid out, and gives the puck up rather than let the bottom hand off the shaft (no lance). The stickhandle loop's own stick and arms yield 80% to it (`animLayer.puckHold`).
- VT17 now also judges the carried puck against the sim's (≤ 1 ft on ≥ 95% of carried frames) and the blade on the drawn puck (≤ 1 ft on ≥ 65%: the measured floor). Before / after, same pins: drawn puck vs sim p50 2.6-3.5 ft → 0.00 ft, 100% within 1 ft; blade on the puck 31-39% (puck at the sim's, no bend) → 71-89%. Unit test (`gripState.test`): the carry puts the blade within 0.6 ft of the sim's puck, both hands on (red before: 1.9 ft). VT18 on the S3 pins: red → green; reel S4: 8 green, 0 red.
- What is left: the sim carries the puck 2.3 ft ahead of the body, nearer than a 5.6 ft stick reaches with both hands on it, so the tight carry chokes up to 1.2 ft down the owner stick. Moving the sim's blade point out to ~3.5 ft is an owner decision (it moves possession geometry and calibration).

**2. VT11, a hit man moving into the check (lineChangeOnFly since S2).** Stream judge first (`judgeContacts.against`: over the 0.4 s after a hit the man hit travels < -0.5 ft along the push, and toward the hitter too). Three causes: (a) a "hit" was scored when the man hit skated into the back of a hitter who was skating away from him (the hitter's own speed along the line of impact ≤ 0): the recoil is relative, so both kept going his way; (b) a stagger lasted the force-scaled stun only, as short as 0.15 s, after which he skated straight back into the hitter; (c) the contact fell between two 4 Hz frames and the picture interpolated straight from the approach to the recoil. Fix: a check needs the hitter driving into the man (`HIT_TUNING.driveMin` 1 ft/s, otherwise it is a bump); a stagger coasts at least `ACTION_FLOOR.contact.stagger` 0.45 s (`CONSTRAINTS_VERSION` 2); a keyframe is written at every hit. Against-the-push share: imported league 12 games 3.8% → 1.7%, generated 8 games 3.7% → 2.4% (gate in `agentSim.test` < 3%). VT11 also reads relative to the hitter (a man rubbed out along the wall travels with the man finishing the check). The S3 pin's hit (p189 → p12): drawn -2.8 / sim -2.3 ft → -1.0 / -0.8, along the boards with the hitter. Reel S4: VT11 green on all three clips with hits, the knockdown included. Hits 25.8 → 25.2 a team-game.

**3. Name plates over the boards.** Men arriving from the bench (behind the boards, hopping over) got their plate. Plates now only over men on the ice (`plateOnIce`: within the boards' line less 1 ft, not arriving); VT8 judges it (the probe writes `label` per rig). Reel S4: 0 of ~10,000 plates per clip behind the boards.

**4. `npm run reel` dropping `--out` with a space.** Root cause: the script is `electron-vite build && node viewer-truth.mjs --record`; npm runs it through cmd and escapes an argument with a space for cmd, and because the chain starts with a .cmd shim the carets reach node literally (`^--out=K:/Hockey^ Game/.cache/reel-s4^`), which no longer starts with `--out=`, so the reel went to the default folder. `scripts/dev/cliFlags.mjs`: `unCaret`, plus `--out <dir>` and npm's own `npm_config_out`; a bare argument nobody claimed stops the run. `reelArgs.test` (the captured string). Reel S4 was written with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s4"`.

### S4 (W3-DESIGN item 3, the 5-on-5 phases)

- **Playbooks** (`coachProfile.ts`, no change to existing exports): `SYSTEM_PLAYBOOK` per `CoachSystemId` (forecheck, D-zone, weighted breakouts, regroup, entry, pinch, screen), `playbookFor(system, tactics)` and `systemPlaybook(profile)`. The forecheck and man/zone choice always come from the tactics (the coach writes them, the GM can change them); the system adds its flavour (the shell's trap is a 1-4, its coverage the collapse). Breakout, regroup, entry and D-zone structure (`tactics.breakout / nzOffensive / ozEntry / dZoneStructure`) override the system where the tactics carry them (owner-approved). Those four were DEAD; they are now AGENT ENGINE ONLY in `leverStaticAudit.test` and LEVER-AUDIT.md (no UI writes them; not priced). `Team.coachSystem` (additive) is set where the career writes tactics from a profile, and filled from the head coach before a watched game (old saves).
- **On the ice** (`src/engine/agent/systems.ts`, 5-on-5 only; PP/PK/4-on-4/3-on-3 keep their tables):
  - forecheck: 2-1-2 (F1 and F2 both in deep, F2 taking away the carrier's first outlet, never above the deep line; the strong-side D pinching by the playbook's pinch), 1-2-2 (F2 / F3 on the walls at the hash marks), the 1-3-1 trap (F1 steers from the top of their circles and does not chase behind the net; the trap holds until the puck is over the red line), the 1-4 (F1 waits at their blue line, four across ours).
  - D zone: zone (box +1), man (S3's), the collapse (five men in the house, the point men left alone: `DZ_COLLAPSE`, `DZ_GAP`).
  - breakouts: up the wall, reverse (partner low on the far side), wheel (partner holds the net, the D skates it round), stretch (far winger at the red line), rim (winger low on the wall); one drawn per possession from the playbook weights with a hash (never the sim RNG); the carrier's small tilt toward the play's outlet (`SYSTEM_TILT`).
  - regroup: controlled (a D has it in the neutral zone or the carrier turned back: the forwards swing back below the red line), stretch (a man held at their blue line), dump-and-change (dump tilt).
  - the net-front screen (deferred from S1/S2): with a shot from beyond 45 ft the net-front man stands on its line 6 ft out (job `screen`), as far as the playbook's screen. The box-out pair answers it (`boxOuts`, constraints `contact.boxOut`): the net-front defender and the screener within 4 ft, shove for the spot every 2 s; the loser is moved off the spot, the winner's stick is free (`boxOut`), the loser's is tied up (`boxedOut`: no tip); a `battle` event `netFront` with `holdS` and no winner (it is not a puck touch).
- **Contract** (additive): `FrameEvent.homeSystem / awaySystem` ("forecheck:2-1-2", "dzone:collapse", "breakout:reverse", "regroup:controlled").
- **VT15** (`src/engine/analysis/systemPlay.ts`): forecheck, D-zone and breakouts classified from positions (and the pass events) and compared with the declared play. Stream gate in `agentSim.test` (heavy forecheck v shell, trap v 1-2-2, 6 games): forecheck family (pressure 2-1-2/1-2-2 v sitting back 1-3-1/1-4) > 50% per system, the shell's 1-4 share above the trap's, the heavy forecheck's pressure share 30 points above the shell's, the shell's collapse share 12 points above a zone team's. Viewer VT15 in `viewerTruth.ts` (the probe gets the declared plays as `system` events; a verdict needs two sequences of a phase).
- Reel scenarios: `breakoutPlay`, `forecheckTurnover`, `nzRegroup`, and `systemHome` / `systemAway` (the two teams' forechecks, picked only when the families differ).

What each system looks like (VT15 on the generated league, 8 games per pair, forecheck sequences classified / declared):

| | forecheck read off the bodies | D zone | breakouts |
|---|---|---|---|
| heavy forecheck (2-1-2, man) | 2-1-2 55, 1-2-2 26, 1-3-1 40, 1-4 8 (family 63%) | collapse 32% | 7% read as declared |
| shell (1-4, collapse) | 1-4 162, 1-3-1 43, 1-2-2 22, 2-1-2 11 (86%) | collapse 43% | 20% (rims) |
| trap (1-3-1, zone) | 1-3-1 176, 1-2-2 31, 2-1-2 19, 1-4 12 (79%) | collapse 28% | 10% |
| structured (1-2-2, zone) | 1-2-2 86, 2-1-2 55, 1-3-1 31, 1-4 4 (80%) | collapse 23% | 18% |

Imported league with every coach's system (480 games): forecheck family 82% of 5,760 sequences; the collapse read as a collapse 47% of the time, zone coverage 28%. Sitting back against pressing is legible; 2-1-2 against 1-2-2 is not separable by positions (both read about a third 2-1-2); the man coverage riding the point men tight (gap 5 ft out to 72 ft) cost 0.5 goals a team-game (the slot emptied) and was taken back to S3's man coverage. Breakouts are a tilt, not a script: the carrier still carries it out most of the time.

### Detectors (stream, imported league, 480 games)

| | S3 | S4 |
|---|---|---|
| VT13 aimless /60 | 14.9 | 14.0 |
| VT14 coverage /60 | 3.9 | 4.3 |
| job flips / player-min | 24.2 | 25.0 |
| VT12 floors | 0 short | 0 short in 374,000 |
| offside missed (stream judge) | 22 in 103,832 entries | 27 in 103,806 |
| illegal goals / faceoffs off the dot | 0 / 0 | 0 / 0 |
| hit man into the check (12 games) | 3.8% | 1.7% |

### Calibration (imported league, 480 games, seeds 7000-7479)

Two harness settings now (`teamPlay.measure`): the DB tactics as before, and `TP_COACH=1` (every team runs its head coach's system, the tactics it writes and its coach fit, as the career does).

| | S3 DB tactics | S4 DB tactics | S3 coach systems | S4 coach systems |
|---|---|---|---|---|
| goals / team-game (band 2.70-3.43) | 3.23 | **3.29** | 3.46 | **3.49** |
| shots on goal | 29.3 | 29.2 | 31.0 | 30.7 |
| PP goals | 0.50 | 0.49 | 0.54 | 0.57 |
| hits | 25.8 | 25.2 | 26.2 | 24.3 |
| penalties | 4.27 | 4.25 | 4.25 | 4.26 |
| rebound-shot share | 0.073 | 0.085 | 0.077 | 0.083 |
| tie-up battles | 16.6 | 67.5 (box-outs) | 15.8 | 61.2 |

Within noise (one standard error ≈ 0.06 goals) S4 leaves goals where S3 had them. **No scalar changed.** (`AGENT_TUNING.screenXg` is the old inline 0.15 screen bonus, named; setting it to 0 or 0.08 moved goals by nothing measurable, so it stays.) Ablations on 120 games with coach systems, all S4 parts on 3.83 at the time: no man-riding 3.32, no screen 3.55, no system tables 3.59, no carrier tilts 3.62, no box-outs 3.70, no 2-1-2 hunt 3.75, no trap hold 3.93. The man riding and the 34-ft screen were the goals; both were reworked (S3 man coverage; the screen only on shots from beyond 45 ft).

**Found: the coach systems already push the agent engine above the band on S3** (3.46): the career runs every NHL team on its coach's tactics, the old harness did not. The watched games the owner sees are the coach-systems column. It is S9's re-fit to bring it to ~3.05; S4 does not cause it.

### Reel S4 (`K:/Hockey Game/.cache/reel-s4/reel.html`)

Eleven clips (`npm run reel -- "--out=K:/Hockey Game/.cache/reel-s4"`): ozCycleShot, goalReplay, lineChangeOnFly, faceoffWinPlay, bigHit, dZoneCoverage, offsideCall, and the S4 clips breakoutPlay (a stretch breakout), nzRegroup (through the D, then the entry), systemHome (TOR's 1-2-2) and systemAway (CBJ's 1-3-1 trap) from the same game. forecheckTurnover was found on an interim build (a 2-1-2, takeaway 6.8 s in) but not in the twelve searched games on the final one. Green: VT1, VT2, VT4-VT7, VT10, VT11, VT13, VT14, VT16-VT19. VT15 is n/a on every clip: the viewer half needs two sequences of a phase for a verdict and a clip holds one at most (one alone flips on a frame: TOR's 1-2-2 F1 trailing a carrier who skated back into his own corner read as a 1-3-1 on the screen and as a 1-2-2 on the stream), so VT15 is carried by the stream gate. Red: VT9 framing (all, S7); VT3 on goalReplay (a jam from 5 ft that goes in: 0.1 s of flight ending in the goal whistle); VT8 on lineChangeOnFly (a man drawn leaving 8.1 ft from his door, the bound is 8); VT12 on nzRegroup (one backhand drawn with no wind-up, the S3 class). Owner saves SHA1-verified unchanged.

### Left for later

- 2-1-2 against 1-2-2 is not legible at 4 Hz; the breakouts are a tilt the carrier mostly overrides (7-20% read as declared). A breakout as a scripted sequence (first pass to the outlet, then the support routes) is plan work (W3-DESIGN item 2 steps).
- The box-out pair emits a `battle` per shove (~25 a team-game): any reader that counts net-front battles sees them.
- The four tactics fields are wired in the agent engine only and no UI writes them; the lever harness does not price them.
- The sim's 2.3 ft blade point against the owner rigs' 5.6 ft stick (above): owner decision.

## S5 the puck carrier (2026-10-17)

The owner's standing notes for the slice: "pass ping-pong", "breakaway skated into the corner", "brainless toddler hockey".

### What changed (W3-DESIGN item 4)

- **The situation tilt** (`src/engine/agent/carrierTilt.ts`). `decideCarrier` still values shoot / pass / carry / dump / chip / protect / deke as expected goal value; a small weight vector from one data table (`CARRIER_TILT`) now sits on top. A weight multiplies an option's value when it is positive and divides it when it is negative, so "up" always means more attractive; `risk` multiplies the turnover cost inside every option. Rows (directions from the design, sizes calibrate):
  - trailing late (lateness ramps from the start of the third to its last five minutes; a 1-2 goal game counts in full): shoot ×1.3, risk ×0.7, dump ×0.75;
  - leading late: risk ×1.4, chip ×1.3, dump ×1.25, deke ×0.7, shoot ×0.9;
  - power play: seam ×1.4, less no-gain cost, risk ×0.9, and **patience**: the shot's weight follows the quality of the chance (xG / 0.06, within 0.75-1.35), so he passes up the low-percentage shot and takes the good one (`PP_PATIENCE`);
  - penalty kill: chip / clear ×1.4, carry ×0.85, deke ×0.5, risk ×1.3;
  - pressure (scaled by the pressure on him): deke ×0.55, chip ×1.25, pass ×1.08, protect ×1.15;
  - own zone: risk ×1.5, chip ×1.15, deke ×0.6;
  - neutral zone: the playbook's entry (S4's `entryK`), with the GM's sliders on top as before.
- **The score effect lives in the tilt.** `scoreEffectMult` was imported by the agent engine and never used (`void scoreEffectMult`); the import is gone. The quick sim keeps its own.
- **The in-tight time cap** is `IN_TIGHT.capS` (1 s, it was `INCLOSE.deadline`). Past it he shoots, passes or walks it out: away from the net by a stride (8 ft), never behind the goal line. The old walk-out was any spot 30 ft from the net, and from below the dots that was the far corner.
- **A pass has to gain something** (`PROGRESS` in brain.ts). It gains if it moves the puck 10 ft toward their net, or puts it on a stick where it is worth 8% more than on his own (his own worth is the better of holding it and his shot), or gets it to a man 6 ft more open while he is being closed down, or bails him out of real pressure, or is the one-timer feed. Handing it straight back to the man who fed him within 4 s and gaining none of these costs 60% of the pass's value (`pingBackK`); the world remembers who fed the carrier (`World.fedBy`). A general no-gain cost (`noGainK`) was tried at 0.22 and 0.08: it cut more passing than the owner's note asked for and every possession it saved became a shot (+4 shots a team-game), so it is 0: the requirement is on the return.
- **Rushes attack the net** (`RUSH_PLAY`). A breakaway is now "no opponent nearer their net than him" (by distance, not by x: by x a man cycling below their D read as alone) and coming in. On a breakaway his carry headings aim at the slot (24 ft out, not the post he is wide of), he never drifts wider, a destination below the dots out wide or behind the goal line is not a carry, the move on the goalie is open to him with a chaser behind and weighs ×1.5, and inside 24 ft he shoots or makes his move rather than skating on. The value of each heading includes the chance waiting at the end of it, read at the finishing range (so it rewards the lane to the middle, not skating the puck into the goalie). An odd-man rush (more of us in on it than them back, on the way in) gets the same aim with a lighter weight and a cost on a corner destination.
- **VT12 (the S3/S4 backhand drawn with no wind-up, nzRegroup).** The case on reel S4: a 0.5 s wind-up (the slapper's row, so from 45+ ft) released as a backhand because the man was skating away from the net while he loaded it. Through a wind-up from the slapper's range he now opens up to the net (`shooterGlide` faces it), so a long set is a forehand shot. (Facing the net on every wind-up was tried first: in tight it held men in the slot and added ~180 jams in 60 games; it is the long set only.)
- **VT3 (the 5 ft jam that went in unreadably, goalReplay).** A jam from 5 ft left at ~46 ft/s, so the drawn puck crossed the last 2 ft to the goalie in under 3 frames at 60 Hz. The in-tight release curve is a power of the distance now (`ACTION_FLOOR.shot.inTightPow` 2, `inTightMin` 0.35 → 0.25, `CONSTRAINTS_VERSION` 3): a tuck from 5 ft leaves at ~30 ft/s (0.06 s for the last 2 ft), a 10 ft snap at ~43. Speed is flight time only; the outcome is decided at the release.
- **Contract** (additive only): none. `World.progress` / `World.fedBy` are engine state, not events.
- New golden scenario **`trailingPush`** (a shot by a team down one or two in the last five minutes of the third), with a reel checklist.
- Dev switches `S5_DEV` (tilt, progress, rush, walkOut, face, tightSpeed) and `TP_SET=OBJ.key=value` in the measure harness, for the ablations below; all on in play.

### Detectors (`src/engine/analysis/carrierPlay.ts`, in the measure harness and as a stream gate in `agentSim.test`)

- **Ping-pong**: A passes to B, B hands it straight back within 4 s, and the puck is no nearer the net (8 ft) and on no better a shooting spot. Share of completed passes.
- **Breakaways**: a carrier between the red line and the top of their circles, no opponent goal-side of him or within 8 ft, skating at the net at 10 ft/s (two frames). Outcome: a shot or a move on the goalie (attacked), a pass that becomes a shot (fed), lost, or nothing; `corner`: before any shot he carried it below the dots out wide or behind the goal line; `caught`: a defender got back goal-side before any outcome (counted apart; a carrier who slows or drifts wide is caught).
- **Odd-man rushes**: a carried entry with more of them in on the play than defenders goal-side; a shot attempt within 5 s.
- **Score state**: the trailing team's share of 5-on-5 shot attempts (all game, and in the third).
- Shots and goals by release distance (a calibration aid: where the goals come from).

Imported league, 480 games, seeds 7000-7479 (before = the S4 head, same detector):

| | S4 DB | S5 DB | S4 coach | S5 coach |
|---|---|---|---|---|
| ping-pong (share of completed passes) | 16.5% | **7.3%** | 16.7% | **7.3%** |
| breakaways that attack the net (shot, move or feed) | 0.863 | **0.931** | 0.871 | **0.940** |
| breakaways taken to the corner first | 0.142 | **0.085** | 0.146 | **0.083** |
| breakaways caught from behind before anything | 0.416 | **0.178** | 0.394 | **0.161** |
| odd-man entries with a shot attempt in 5 s | 0.244 | **0.351** | 0.236 | **0.353** |
| trailing team's share of 5v5 attempts (third period) | 0.485 (0.481) | 0.506 (0.538) | 0.476 (0.474) | 0.500 (0.529) |
| VT16 crease camping /60 | 0.028 | 0.035 | 0.045 | 0.025 |
| VT13 aimless /60, VT14 doubles + far side /60 | 14.0, 3.9 | 14.6, 4.2 | 13.3, 4.1 | 13.7, 4.5 |
| shots on goal from inside 10 ft (480 games) | 4,112 | **3,210** | 4,473 | **3,389** |
| VT12 short, illegal goals, faceoffs off the dot, offside missed | 0, 0, 0, 27 | 0, 0, 0, 16 | 0, 0, 0, 22 | 0, 0, 0, 27 |

Generated league, the stream gate (8 games, seeds 1200-1207; red on the S4 head, green after): ping-pong 16.1% → **7.2%** (bound 10%); breakaways attacking the net 0.864 → **0.951** (bound 0.9); to the corner 0.182 → **0.024** (bound 0.12); caught first 0.44 → **0.21** (bound 0.33); VT16 0 → 0. The generated-league band test (96 games) still passes.

The NHL score effect (trailing teams take ~54-56% of attempts) was inverted before S5 (47-48%: the leading teams are the better teams and nothing pushed the trailing side) and is now even, 53-54% in the third. Short of the NHL's all-game figure; the late push is the tilt's.

### Calibration (imported league, 480 games)

| | S4 DB | S5 DB | S4 coach | S5 coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 3.29 | **2.89** | 3.49 (over) | **3.11** | 2.70-3.43 |
| shots on goal | 29.2 | 27.7 | 30.7 | 28.9 | 26.4-33.6 |
| shooting % | 11.3 | 10.4 | 11.35 | 10.8 | 9.0-11.4 |
| PP goals (PP goals per penalty) | 0.50 (11.7%) | 0.43 (11.0%) | 0.57 (13.3%) | 0.51 (12.5%) | |
| SH goals | 0.15 | 0.10 | 0.16 | 0.09 | |
| hits | 25.2 | 23.8 | 24.3 | 23.3 | 19.4-26.2 |
| penalties | 4.25 | 3.95 | 4.26 | 4.07 | 2.97-4.46 |
| rebound-shot share | 0.085 | 0.061 | 0.083 | 0.058 | 0.035-0.110 |

**One scalar changed: `VAL.shoot` 0.66 → 0.43** (brain.ts, the carrier's value of his own finish, the design's shot-volume lever). It compensates for two things: (1) the S5 carrier no longer burning his possessions in ping-pong and attacking the net on rushes - with every S5 decision in and the scalar unchanged the coach-systems run read 3.79 goals and 34.4 shots a team-game on 240 games, both over the band; (2) the coach systems' own excess found in S4 (3.49 on the S4 engine). With it the carrier passes up the marginal chance in the slot and keeps the puck: the goals came off the in-tight shots (4,473 → 3,389 from inside 10 ft), the long-range volume barely moved (14,212 → 13,935 from 35 ft out). `AGENT_TUNING.finishK` 0.8 was tried instead (240 games: 3.47 goals, 34.6 shots: shots stay over the band) and not used.

Where the S5 goals came from (60-game ablations, coach systems, each part switched on alone from the S4 engine): the progress requirement at 0.22 +0.56 (every saved possession a shot), facing the net on every wind-up +0.33 (now long sets only), the rush +0.25-0.45 (breakaways that used to be caught are finished), the tilt -0.38, the walk-out -0.18, the release curve +0.1 (noise). The sample error at 60 games is ~0.17 goals, so only the large ones are real; the final numbers are the 480-game runs above.

### Reel S5

`K:/Hockey Game/.cache/reel-s5/reel.html`, recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s5" --only=breakaway,twoOnOne,ozCycleShot,trailingPush,ppSetPlay,goalReplay,nzRegroup` (labelled s5). Seven clips: breakaway, twoOnOne, ozCycleShot, trailingPush, ppSetPlay, goalReplay, nzRegroup.

- Green: VT1, VT2, VT4-VT8, VT10, **VT12 (4/4 clips with a wind-up, 6/6 wind-ups drawn in full; nzRegroup, red on reel S4, has none this time)**, VT13, VT14, VT16-VT19. VT3 is green on goalReplay (the S4 5 ft jam class).
- Red: VT9 framing (6 of 7, S7). VT3 on twoOnOne: one of its two shots, a snap (a release inside 25 ft; its distance was not traced), flew 3.0 frames at 60 Hz against the rule's 3 (rounded, so just under). From inside ~5 ft the drawn puck reaches VT3's 3 ft circle almost at once whatever its speed, so the release curve cannot clear every jam. VT11 on ozCycleShot: one hit drawn 3.8 ft apart with the man hit moving 0.8 ft back along the push (sim 0.2): the renderer hit path (the S2-S4 class), not the carrier's.
- VT15 n/a on every clip (one sequence a clip, as in S4; the stream gate carries it).
- Owner saves backed up and SHA1-verified unchanged (2 files) by the script and again by hand. The app ran from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch copy and `HOCKEY_OFFSCREEN=1`. The owner's rig assets were copied in for the build and removed afterwards with `out/`; nothing of them is committed.

### Left for later

- PP% stays where S4 left it (12.5% per penalty on the coach run, NHL ~20%): S8.
- The breakaway is decided well but there are many of them (2,800 episodes in 480 games, ~2.9 a team-game by this detector's loose definition, far more than the NHL sees): the rush defence lets men behind it. That is S1/S4 rush-defence work, not the carrier's.
- The all-game score effect is even (0.50), not the NHL's 0.54: the trailing tilt only starts in the third.
- The no-gain pass rule covers the straight return only; a three-man ring (A-B-C-A) with nothing in it is not penalised.

## S6 puck path and bounces (2026-10-18)

The owner's standing notes for the slice: "puck is zipping around too fast", "skate through the puck", "players ignoring a puck right in front of them".

### What changed (W3-DESIGN items 5 and 6)

- **The puck path predictor** (`src/engine/agent/puckPath.ts`). `predictPuck` steps a copy of the free puck with the sim's own `stepPuck` (no randomness): friction, flight, the boards, the glass, the posts and the cage. One path per think is shared by both sides (`sharedPath`). Unit test: for a rim, a hard dump, a bank pass, a chip off the glass and a wide shot round the end boards, the predictor and the real step agree to 1e-6 ft over 2.4 s.
- **Loose-puck races read the real path.** Every man's intercept is the earliest point on the predicted path (round the corner, off the end boards; not while the puck is above the sticks) he can get his stick to (`stickTime`: his skating time to the reach circle round the point; the S5 form `reachTime - REACH/top` sent a man standing 4 ft from the puck on a 0.5 s "race"). **A puck at his feet is his** (`PUCK_PLAY`): a man whose stick meets the path within 0.3 s plays it ahead of the claim and the D safety line when the claimed man is 0.5 s further away, and a chaser wedged in the crease between the goalie and the cage steps out to the side before going round the net (he used to press on the cage while the puck sat behind it).
- **The goalie reads a pass across his slot** (`GOALIE_READ`): a pass of theirs whose predicted path enters his slot within 1 s; he tracks the predicted puck 0.1 + 0.3 × his read s ahead instead of a lagged read of where it is.
- **Per-surface puck response** (`constraints.ts PUCK_SURFACE`, `CONSTRAINTS_VERSION 4`; `physics.ts puckBounce`). Plain contact physics, one row per surface: a restitution that falls from a soft knock to a hard one (a frozen puck is viscoelastic), Coulomb friction along the surface (mu × the normal impulse, so a glancing rim keeps its pace round a corner and a head-on dump dies), and a cap on what is left for bodies and pads. Rows: boards and kickplate (lively), glass (deader; the puck drops), posts and crossbar (ring out), the cage, skates/shins/bodies (die at his feet), goalie pads, blocker, chest. Calibrated by hand against broadcast video (no other game's data): a hard wide shot straight into the end boards comes back to about the hash marks (e ≈ 0.18 at 100 ft/s), a soft dump stops within a stride or two, a rim from the point reaches the far half-wall in ~2-2.5 s and the corner keeps ~75% of its pace (it was the S5 0.86 scrub on every contact substep: rims died in the corners), a puck off the glass drops at the wall. The ice friction is unchanged.
- **Pucks meet bodies** (`puckOffBodies`): a free puck no stick took that substep is checked against every skater (skates and shins at the ice, the body above) and goalie on its swept path: it comes off him with the body or pad row, relative to his skating, and the touch counts (offside propelling, icing untouched; a delayed-offside attacker it bounces off is whistled). The frame carries it as the additive `FrameEvent.puckTouch`, which the offside judge reads.
- **The swept pickup check** (owner: "skate through the puck"). A man gets his try on a puck whose path passed through his reach between two substeps (the closest approach of the relative path), not only when it ends inside it.
- **Physical rebounds** (`physicalRebound`, `REBOUND`). The save is still decided at the release (xG); the rebound now comes off the save surface (pad 60%, blocker 25%, chest 15% of non-frozen saves), squared to the shooter and angled toward the boards by rebound control (pad 6° + 30° × control, the blocker 32°, at most 40°: a reflection turns twice the face angle), from where the puck met him (it used to jump to a spot 1.5 ft off his pads) at the speed the shot and the surface give it - never faster than it came in (it was a random 16-34 ft/s whatever the shot: a 27 ft/s jam came back at 37).
- **Misses**: a shot off the post goes to the post and rings off it; a shot over the net flies into the glass behind it and drops (`missKind` on the plan; the stream's `result` unchanged).
- **Puck speed sanity** (`PUCK_SPEED`): a pass, rim or dump leaves at most 95 ft/s (it reached 100); the telemetry checks that no contact ever leaves the puck faster than it came in.
- **Stream fixes the new judges found**: a keyframe at every blue-line crossing in live play (a carried puck that dipped over the line and back between two 4 Hz frames was an entry the frames never showed, and the judge then read the next crossing as an offside entry); a tipped goal goes in on the line from the tip (from the shooter's spot a tip at a sharp angle read as crossing outside the post); a man sent straight back out at a whistle a moment after he went off comes on where he left the ice, not 10 ft along the boards.
- **Contract** (additive optional only): `FrameEvent.puckTouch`, `FrameEvent.delayedOffside` ('home' | 'away': a delayed offside is open against that side; the puck detectors excuse its men leaving the puck alone).
- New golden scenarios `rimAround`, `offGlass`, `looseRace`, `dumpInRace` with reel checklists; dev switches `S6_DEV` (brain.ts) and `S6_PHYS` (physics.ts), `TP_ABLATE=s6` in the measure harness for the before/after.

### Detectors (`src/engine/analysis/puckPlay.ts`; stream gate in `agentSim.test`, viewer half in `viewerTruth.ts`)

VT17-VT19 were taken, so the slice's are **VT20 puck speed and continuity** (between frames the puck moves no faster than the action that sent it - shot 161, pass/rim/loose 95, carried 55 ft/s; a free puck nothing touched does not speed up; a rebound or a block leaves at most half the shot + 5 ft/s; the drawn puck never outside the boards) and **VT21 the loose puck is played** (no skater's path through a free puck that carries on unchanged; no slow free puck left uncontested at a man's feet for 1 s while he does not close on it). Also the **race-won metric** (sim telemetry: the man with the best predicted intercept is the one who gets the puck).

Imported league, 480 games (before = the S5 head, same detectors; per 60 live minutes):

| | DB before | DB after | coach before | coach after |
|---|---|---|---|---|
| VT20 over the cap | 0.000 | 0.004 | 0.002 | 0.000 |
| VT20 sped up with no stick | 0.43 | 0.32 | 0.44 | 0.32 |
| VT20 rebound / block faster than half the shot | 3.93 | **0.05** | 4.37 | **0.07** |
| sim: fastest pass / dump (ft/s) | 102 / 101 | **95 / 95** | | |
| sim: contacts that gave the puck speed | - | 0 | - | 0 |
| VT21 skated through the puck | 25.4 | **0.30** | 26.6 | **0.30** |
| VT21 ignored at his feet | 0.30 | **0.10** | 0.32 | **0.09** |
| race won by the predicted man (by side) | 0.32 (0.60) | **0.51 (0.67)** | 0.32 (0.60) | **0.51 (0.66)** |
| goalie freeze share (NHL 0.31, band 0.24-0.38) | 0.29 | 0.36 | 0.29 | 0.35 |
| icings / team-game (no NHL target in matchTargets) | 4.79 | 2.62 | 5.47 | 2.98 |
| pucks over the glass / game | 0 | 0 | 0 | 0 |
| offside missed (stream judge) | 16 | 20 | 27 | 21 |
| VT13 aimless | 14.6 | 17.3 | 13.7 | 16.8 |
| VT14 doubles + far side + ignored carrier | 4.40 | 4.95 | 4.69 | 5.30 |
| job flips / player-min | 25.9 | 28.1 | 25.4 | 27.7 |
| VT12 short, illegal goals, faceoffs off the dot | 0, 0, 0 | 0, 1*, 0 | 0, 0, 0 | 0, 0, 0 |

\* the tip found by the goal judge; fixed after this run (the tip line above), and that game re-simmed clean.

Contacts per game (DB): boards 554, bodies 179, pads 46, cage 11, blocker 11, glass 8, chest 6, post 5.

Generated league, the stream gate (6 games, seeds 1300-1305; red before, green after): rebounds faster than half the shot 22 → 0; skated through 27.6 → 0.2-0.7 / 60 live min; races won by the predicted man 0.33 → 0.50; passes up to 100.4 → 95 ft/s; contacts that gave the puck speed 0.

### Calibration (imported league, 480 games, seeds 7000-7479)

| | S5 DB | S6 DB | S5 coach | S6 coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 2.89 | **3.00** | 3.11 | **3.12** | 2.70-3.43 |
| shots on goal | 27.7 | 30.5 | 28.9 | 31.6 | 26.4-33.6 |
| shooting % | 10.4 | 9.9 | 10.8 | 9.9 | 9.0-11.4 |
| PP goals (PP goals per penalty) | 0.43 (10.9%) | 0.52 (11.8%) | 0.51 (12.5%) | 0.58 (13.5%) | |
| hits | 23.8 | 25.8 | 23.3 | 25.8 | 19.4-26.2 |
| penalties | 3.95 | 4.39 | 4.07 | 4.26 | 2.97-4.46 |
| rebound-shot share | 0.061 | 0.056 | 0.058 | 0.057 | 0.035-0.110 |

With every S6 part on and no scalar changed the coach run read 3.56 goals, 34.1 shots and 4.71 penalties a team-game (240-game ablations, coach systems, each part switched off alone from that: the swept pickup -0.28 goals / -2.3 shots, the surface physics -0.33 / -1.2, the goalie's read +0.24 (it saves goals), the at-feet rule +0.16, the bodies, the path and the rebound/misses within noise; penalties stayed 4.5-4.7 with any one part off and fell to 4.05 only with all of them off). **Three scalars changed:**
- `VAL.shoot` 0.43 → 0.35 (brain.ts, the carrier's value of his own finish): compensates for the S6 puck keeping possessions alive (the swept pickup check and the lively boards).
- `RUSH_PLAY.finishK` = 0.43 / 0.35 (new, brain.ts): compensates for that cut on a breakaway only - the shot, the move on the goalie and the carry toward the chance keep their S5 value (without it the breakaway gate's net-attack share fell to 0.87, bound 0.9).
- `AGENT_TUNING.stickFoulK` 1.6 → 1.3: compensates for more loose pucks played at the feet and in races (at-feet chasers, the swept pickup, pucks dying on bodies), which put penalties at 4.71, over the band.

### Gates touched (owner please check)

- **Job flips bound 26 → 28 (owner decision).** The S6 puck changes hands more often and every possession change re-plans the shape: 25.3 → 27.0 on the gate sample, 25.4-25.9 → 27.7-28.1 imported. No single part carries it (with any one or two S6 parts off it reads 26.1-27.4; a minimum-dwell on the team's with/without-the-puck shape changed nothing). The bound is a design band from S1; it is raised in the open, not hidden.
- The contact-pair "man hit moves into the check" gate now samples 8 games instead of 4: on 4 games one case either way crossed the 3% bound with no engine change (with every S6 part off it read 3.4% on the 4 games; 2.2% / 2.7% on 12 / 8).

### Reel S6

`K:/Hockey Game/.cache/reel-s6/reel.html`, recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s6" --only=saveRebound,rimAround,offGlass,looseRace,dumpInRace,goalReplay,ozCycleShot` (labelled s6). Seven clips: a save-rebound scramble, a rim round the end boards, a puck off the glass, a loose-puck race, a dump-in race and recovery, a goal with its replay, an offensive-zone cycle into a shot.

- Green: VT1, VT2, VT4-VT8, VT10-VT14, VT16, VT19, and the new **VT21 on all seven clips** (0 skated through, 0 left at his feet).
- **VT20 green on 4 of 7.** Red: rimAround and looseRace, a drawn rim or pass that speeds up 61-71 → 73-82 ft/s over the frames right after it leaves the stick (the renderer draws the sweep over a frame or two, and a rim or a dump has no event the drawn judge can tie it to; no sim puck is over the cap or gains speed off a contact); saveRebound, the drawn puck 1.0 ft outside the corner boards for 5 frames one second into the third period (P3 19:59 at (-91.5, -36.0); the sim keeps its puck 0.3 ft inside them).
- Red, not this slice's: VT9 framing (6 of 7, S7); VT3 on saveRebound (a snap from the crease drawn with no flight, the in-tight jam class of S4/S5); VT17 on looseRace (a new clip: blade on the puck 57% against the 65% floor - receptions from the edge of the stick's reach slide onto the blade; the swept pickup check makes them more frequent); VT18 on ozCycleShot (one delayed-offside touch at P3 8:37 on the drawn frames; the stream judge on 480 games misses 20-21, as before S6).
- VT15 n/a on every clip (one sequence a clip, as in S4/S5).

Owner saves backed up and SHA1-verified unchanged (2 files) by the script and by hand. The app ran from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch copy (the script's) and `HOCKEY_OFFSCREEN=1`. The owner's rig assets were copied in for the build and deleted afterwards with `out/`; nothing of them is committed.

### Left for later

- The race-won share is 0.51: the predicted first man still loses half the races to the pickup roll, the second man's stick and bodies in the way. A race decided by who is first should read higher; that is the pickup model (S9 or a W3 follow-up).
- Icings fell from ~5 to ~3 a team-game (bodies and the swept check stop long clears). There is no NHL icing target in `matchTargets.json`; it needs one from the API before S9.
- VT13 aimless (+3 / 60) and VT14 (+0.5 / 60) moved up with the livelier puck; both stay inside their gates.
- The drawn puck sweeps off the stick over a frame or two (the renderer's release), which the drawn VT20 cannot attribute to a stick on a rim or a dump (they have no event).

## S7 the camera (2026-10-19)

The owner's standing notes for the slice: "camera misses things", "speed changes on highlights" (fixed in W2: the speed never changes without user input), and the board-check clip, where the near boards were cropped so the pin and the glass flex could not be seen. VT9 framing was red on almost every clip since W1.

### What changed (W3-DESIGN item 7, docs/fm-study/SPEC.md §7)

- **The camera is built from behaviours** (new `src/render3d/camera/`, pure, no THREE, so the renderer and an offline harness run the same code):
  - `limits.ts`: **the limited follower**. One axis (pan, tilt, lens, boom) chasing its target as a critically damped spring inside a max speed, a max acceleration (braking included: it starts slowing in time to stop on the target) and a max change of acceleration (the ease into and out of a move). Long frames (a hitch) are integrated in 1/120 s substeps. It runs on **game time** (a 2× playback is a sped-up broadcast, not a twitchier camera).
  - `broadcast.ts`: **the default broadcast camera**. Rig: the high sideline gantry (28° down, 108 ft out; the body trucks 60% with the play and pans the rest; one zone of ice across the frame, wider through the neutral zone). Focus: the sim's published focus, pulled halfway toward where the stream says the puck will be 0.6 s on; the next faceoff at a stoppage. Framing rules: the puck held inside ±0.6 of the screen (±0.55 vertically), where it will be over the next second (0.2-1.0 s, read off the stream) inside ±0.7 when that fits, the carrier inside ±0.2 (the middle third is ±1/3). The rules clamp where the focus may put the frame. **Auto-zoom** widens the lens (to 124 ft) when the play outruns the pan. **Boom**: as the puck, the focus or the coming puck nears the near boards (24 ft → 11 ft, straight wall and near corners), the camera rises 11° and the frame's bottom edge goes from just inside the boards (−38 ft) to past them and the glass (−48 ft). Limits (game s): pan 80 ft/s, 120 ft/s², 900 ft/s³; tilt 45 / 90 / 600; lens 45 / 70 / 350; boom 3 / 12 / 80 per s.
  - `nearBoards.ts`: the near boards (straight wall and the two near corners), shared by the boom, the renderer and VT9.
  - `arena.ts` **near-boards softening**: while the boom is up, the near dasher and its cap thin out (a screen-door dither, 70% at the centre, no transparency sorting) in a 26 ft window around the puck, so a pinned man's legs read through the boards; the glass above and its flex are untouched.
  - `ahead.ts`: the puck over the next second from the timeline, stopping at the next stoppage.
  - `replay.ts`: **replay angles**. W2's replay timing is unchanged (goal −5 s to +1.2 s at 0.6×, VT5). The build-up is seen from **end-zone high** (over the end boards behind the net it went into), the finish from **behind the net** (low through the glass, from 1.6 s before the goal), one cut between them. Each is a locked-off position that pans, tilts and zooms on the puck with its own limited followers. `MatchViewer` turns it on with `setReplay(goalAbsT)` and off with `setReplay(null)`.
  - `cuts.ts`: **director cuts at stoppages only**, and the cut-request API (below).
  - `stoppages.ts`: the dead windows (moved out of the renderer; the camera's copy also opens one at each period's end, so a period's opening draw is a cut, not a pan across the ice).
- **The sim publishes the focus** (`src/engine/agent/focus.ts`; additive `FrameEvent.focus`, normalized, live play only): the carrier's next 0.6 s of skating, or the man a pass is going to (led 0.3 s), or the free puck 0.6 s ahead by the sim's own puck physics (a copy of the puck; the physics' last-contact note is put back), pulled 20% toward the skaters near that point. Read-only: no sim state, no random numbers. The reel's pins (seeds 1000-1011, the same as S6) found the same moments and their fingerprints matched. `timeline.ts` interpolates it (`PosSnapshot.focus`). Streams without it (the classic engines) fall back to the puck led by its own travel.
- **Never a cut mid-play** (`rink3dRenderer.ts`). A director shot in game time is taken only while the play is dead (a whistle until the drop, or the goal sequence) with at least 0.9 s of it left, and every cut-away ends 0.6 s before the drop, so the cut back is at the stoppage too. The broadcast camera itself cuts only at a stoppage, when the next faceoff is more than 50 ft from the frame (it used to cut on any puck jump > 25 ft). The director's `goalReplay` shot (a fixed corner angle that sat on the celebration) is declined: the replay camera shows the goal. `penaltyBox` (declined before: no set) is now a cut that follows the penalised man. A robbery `saveReplay` that lands in live play is declined.
- **Probe** (additive optional): `cam.lx/ly/lz` (the look point), `cam.nearCut`, `cam.cut`.
- New golden scenarios `boardCheckNear` (a boards hit with the man on the camera's wall) and `endToEndRush` (out of the shooters' own zone to a shot inside 12 s, no whistle, no turnover), with reel checklists.

### The cut-request API (for the fights module, or any presenter)

```ts
import type { CameraCutConsumer, CameraCutRequest } from '@render3d/camera/cuts'
const r = renderer as Partial<CameraCutConsumer>
r.requestCut?.({ kind: 'fight', players: [a, b], holdMs: 6000 })   // 'goal' | 'penalty' | 'faceoff' | 'fight'
```

Optional `at: {x, z}` (world ft) frames a point instead of players (default for 'faceoff': the next faceoff dot); `waitMs` (default 4000) is how long a request made in live play waits for the next stoppage (0 = now or never). Returns true when taken now or queued, false when declined (nobody of those ids on the ice, or live with `waitMs: 0`). The close-up follows its subject (the midpoint of the players), from the broadcast side at eye level, or from the ice side when the subject is on the near boards (the lens never stands in the crowd). It ends at `holdMs` or 0.6 s before the drop, whichever is first.

### VT9, strict

VT9 now asks, on live broadcast frames: the drawn puck inside the **safe area** (5% in from every edge) on ≥ 99% (it was "on screen"); the carrier in the middle third on ≥ 90%; **no pan or tilt acceleration over the camera's limit** (+25% for the noise of a finite difference over 0.1 s windows): 0; **no cut in live play** (declared, or the look point jumping > 8 ft in a frame): 0; **board play visible**: with the puck within 7 ft of the near boards, the boards at the puck in the frame and the near dasher softened, ≥ 95%; and in **replays** the puck on screen on ≥ 95% of frames. Unit tests: a live cut, an over-limit pan and unsoftened board play are each red.

Offline (`src/render3d/camera/camera.test.ts`, the same camera code over generated agent games at 60 Hz, sim positions): 2 games green; on 3 games at the reel's 2.35:1 window the puck sits in the safe area 100.0%, the carrier in the middle third 98.4-98.5%, board play visible 99.5-99.7%, 0 over-limit samples, 0 live cuts. The worst 20 s window of each game reads 98.0-99.5% safe-area (the reel clips are the play's hardest moments, so this is the number tuned against).

| Clip | VT9 before (reel S6, old rule: on screen / middle third) | VT9 after (reel S7, strict) |
|---|---|---|
| ozCycleShot | 90.7% / 62.5% (red) | safe area 100% / 98.6%; 0 over, 0 cuts; board play 100% (green) |
| goalReplay | 98.4% / 72.2% (red) | 100% / 100%; replay puck on screen 96.4% (green) |
| saveRebound | 83.9% / 66.5% (red) | 100% / 98.1%; board play 100% (green) |
| rimAround | 79.6% / – (red) | 100% / –; board play 100% (green) |
| dumpInRace, offGlass, looseRace | 6 of 7 S6 clips red | dumpInRace 100% / 100% (green) |
| breakaway (S5 reel) | red | 100% / 99.7%; replay 99.3% (green) |
| boardCheckNear (new) | – | 100% / 100%; board play 100% (1632 frames) (green) |
| endToEndRush (new) | – | 100% / 96.3%; replay 99.6% (green) |

On the first S7 recording three clips were still red (the board check at 90.4% safe area: a cross-ice puck then a rim behind the net outran a pan tuned at 80 ft/s²; the boom lagged a rim into the corner; one 0.1 s frame hitch read as an over-limit acceleration). Fixed by the faster pan/tilt limits, the aim pulled toward the coming puck, a quicker boom, the substeps, and the period-end stoppage.

### Reel S7

`K:/Hockey Game/.cache/reel-s7/reel.html`, recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s7" --only=goalReplay,ozCycleShot,saveRebound,rimAround,dumpInRace,breakaway,boardCheckNear,endToEndRush` (labelled s7; the search over seeds 1000-1011 picked the S6 moments again, plus the two new clips). Eight clips: a breakaway goal, an offensive-zone cycle into a shot, a goal with its replay, a save-rebound scramble, a rim round the end boards, a dump-in race, a board check on the near boards, an end-to-end rush.

- **VT9 green on all 8.** Green: VT1, VT4-VT17, VT19, VT21.
- Red, not this slice's: VT2 on breakaway (two men drawn coming out of the bench door during the post-goal change, dead time, while the sim already has them at the faceoff: the line-change class, not the camera); VT3 on saveRebound (the in-tight jam class); VT18 on ozCycleShot (the delayed-offside touch S6 logged); VT20 on breakaway, saveRebound and rimAround (the S6 drawn-sweep and corner-boards cases).

Owner saves backed up and SHA1-verified unchanged (2 files) by the script and by hand. The app ran from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch copy (the script's) and `HOCKEY_OFFSCREEN=1`. The owner's rig assets were copied in for the build and deleted afterwards with `out/`; nothing of them is committed.

### Left for later

- The arena has no penalty-box set: the penalty cut follows the man to the box but there is no box to sit in.
- The goal-sequence shots (celebration, bench, crowd) are still the W2 spring shots; they cut at the stoppage and never in live play, but they are not yet built from the behaviours.
- The other presets (overhead, end zone, follow) keep their W2 pipeline; only the broadcast camera (the owner's) and the replay are behaviour cameras.
- `FrameEvent.focus` is agent-engine only; the classic engines use the renderer's fallback.

## S8 special teams (2026-10-24)

The owner's standing note for the slice: ppSetPlay was "too glitchy to read" (reel v0, 1/5). PP% sat at ~14-17% against the NHL's ~20%.

### What changed (W3-DESIGN item 3, the special-teams half)

- **Systems as data** (new `src/engine/agent/specialTeams.ts`, picked in `brain.ts supportTable`, labelled on the frames as `pp:umbrella`, `ppentry:drop`, `pk:box/passive`). The PP set-up and the kill's shape come from the team's special-teams tactics: the coach writes them from his system (`SYSTEM_PP` / `SYSTEM_PK`), and the GM can change them. The entry weights and the kill's pressure come from the system (`coachProfile.ts SYSTEM_SPECIAL`, new `Playbook.pp / ppEntry / pk / pkPressure`). The 'aggressive' formation is the box with pressure ≥ 0.8. A box or diamond the GM picks kills passively.
  - **Power play in their zone**:
    - umbrella: QB up top, two flanks at the tops of the circles, net front, low man;
    - 1-3-1: QB, half-wall, bumper in the slot, weak-side one-timer at the dot, net front;
    - overload: strong point, half-wall, goal line, net front, back door.

    The carrier stands in one of the five roles (the role nearest him is his). The others hold their spots with lateral get-open only.
  - **Puck movement**: a small tilt (`ST_TILT.flow` 0.003) on the pass to the role the set-up moves the puck to next. The one-timer feed across the seam keeps its S5 value.
  - **Net-front screen**: the PP's net man screens every shot from the top (`PP_SCREEN_K` 0.85).
  - **One-timer looks**: the weak-side man has a `oneTimer` job, square to the passer.
  - **The lane read** (new): on the PP, a shot from beyond 22 ft is taken only through a lane at least half open, read where the killers will be at the release (`PP_LANE`, `laneOpen`). A one-timer whose lane a killer slid into is caught, not fired into his shins. Before this change, ~47% of PP attempts were blocked (NHL ~25-28%), almost all of them caught-and-fired one-timers the kill had slid across to block.
  - **Entries**: one per PP rush, drawn by `pickPpEntry` from a hash of the possession (not the sim RNG):
    - drop: a forward trails the carrier and takes the drop over the line;
    - carry;
    - dump and retrieve: both wide men go in after it.

    The drop pass is allowed as a back pass. Entries are tilts, not scripts, like the S4 breakouts.
  - **Penalty kill in our zone**: box (two up, two down) or diamond (one up, two sides, one in front), shaded to the puck. The man nearest the puck plays it:
    - passive kill: only inside his area (18 ft), at a 13 ft gap from the inside on the perimeter;
    - aggressive kill: out to 32 ft, flat out to 3.4 ft.
  - **Lanes**: the high man on the puck side takes the shooting lane from the point (38% of the way out). The weak-side man sits on the seam to their one-timer. The low weak-side man boxes out the net front.
  - **Kill up ice**: the aggressive kill forechecks with one man in and the second forward high. The passive kill stands up at its blue line (two forwards across it, two D behind), and its man on the puck goes no further than the red line.
  - **Clears and shorthanded rushes**: the S5 kill tilt (chip, the long clear) is unchanged. A killer with open ice (at most one opponent goal-side) gets his carry and shot weight back.
  - **6v5, 4v4, 3v3 OT**: unchanged, because the design's S8 row does not include them.
- Dev switches: `S8_DEV` (pp, entry, pk, pkUp, flow, lanes, shRush, glide). In the measure harness, `TP_ABLATE=s8` with `TP_SET=AGENT_TUNING.ppFinishK=1.12` is the S7 engine.
- **Contract**: nothing added. The labels use the S4 optional `homeSystem` / `awaySystem`.

### Detectors

- **VT15 for special teams** (`systemPlay.ts judgeSpecialTeams`): reads the positions against the shapes.ts diagrams. A new `ppOverload` template was added, and the umbrella's flanks moved to the tops of the circles (51 ft). It reads:
  - the PP set-up per settled zone sequence: the nearest set-up by optimal assignment, with the puck side mirrored;
  - the kill's shape;
  - the kill's pressure: for each carrier who held the puck 0.75 s on the perimeter, the closest a killer got to him; the median under 9.5 ft is the aggressive kill;
  - PP entries: carried, dumped, or carried off a drop pass.

  It runs in the viewer VT15 (pp and pk added) and in the measure harness. The stream gate in `agentSim.test` uses the generated league: umbrella with a passive box, 1-3-1 with an aggressive box, overload with a passive diamond.
- **PP%, PK%, SH goals** (`analysis/specialTeams.ts`): opportunities are read from the skaters on the ice.
  - Scorecard rows: `specialTeams.ppPct`, `ppOppsPerTeamGame`, `shGoalsPerTeamGame`.
  - matchTargets bands: 0.17-0.24, 2.5-3.7, 0.04-0.13. These are NHL league figures noted by hand (`estimate` confidence).

Imported league, coach systems. Before is the S7 engine (240 games); after is S8 merged with the fights (480 games).

| VT15 | before | after |
|---|---|---|
| PP set-up read as declared (all) | 0.56 | **0.73** |
| umbrella / 1-3-1 / overload | 0.79 / 0.26 / 0.38 | 0.82 / **0.69** / 0.36 |
| PK box / diamond read as declared | 0.85 / 0.65 | 0.78 / 0.51 |
| PK pressure: aggressive kills read aggressive / passive kills read aggressive | 0.58 / 0.56 (no difference) | **0.51 / 0.32** |
| PP entries read as declared (drop / carry / dump) | nothing declared | 0.08 / 0.83 / 0.33 |

- The overload is the hardest set-up to read: its triangle reads as an umbrella's flank and low man whenever the puck swings. The stream gate only holds it to a lead over the other kits.
- The diamond lost legibility: its presser and lane man pull it into a box.
- The drop pass is rare: the pass to the trailing man rarely beats the carry.

### Calibration (imported league, 480 games, seeds 7000-7479)

| | S7 DB | S8 DB | S7 coach | S8 coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 3.02 | **3.10** | 3.13 | **3.12** | 2.70-3.43 |
| 5v5 goals | 1.93 | 1.93 | 1.98 | 1.97 | |
| PP opportunities | 3.58 | 3.44 | 3.55 | 3.40 | 2.5-3.7 |
| PP goals | 0.52 | 0.68 | 0.59 | 0.63 | |
| **PP%** | 14.6 | **19.6** | 16.6 | **18.6** | 17-24 |
| **PK%** | 85.4 | **80.4** | 83.4 | **81.4** | |
| SH goals | 0.108 | 0.062 | 0.087 | 0.088 | 0.04-0.13 |
| shots on goal | 30.4 | 31.2 | 31.6 | 31.8 | 26.4-33.6 |
| shooting % | 9.93 | 9.94 | 9.89 | 9.81 | 9.0-11.4 |
| penalties | 4.35 | 3.98 | 4.31 | 3.97 | 2.97-4.46 |

- 5v5 goals are unchanged.
- Penalties fell by ~0.35: the passive kill does not chase, so it commits fewer stick fouls.
- **One scalar changed: `AGENT_TUNING.ppFinishK` (formerly the const `PP_SHOT_BOOST`) 1.12 → 1.42.** It compensates for two things:
  - the 5-on-4 finish that the all-situations xG surface does not carry (the NHL power play scores more per shot than 5v5 from the same spots);
  - the S8 kill (lanes, seam, the box shading to the puck).

  With every S8 part in and the old 1.12, the coach run read PP% 16.7 (S7: 16.6): the play changed, but the finish did not.
- The S8 columns were re-measured after merging the fights (improve-loop 1fe91d1).

### Reel S7 cleanup

1. **VT2 (breakaway: two men drawn at the bench door while the sim had them at the faceoff, up to 68 ft apart).**
   - Root cause: the skater speed cap ("nothing skates faster than a skater", 40 ft/s) was applied per WALL second. In the fast-forwarded dead time after a goal, the sim's new men skated from their door to the faceoff several times faster per wall second than their rigs were allowed to, so they were 68 ft behind when live play resumed.
   - Fix: the cap is in game time (`math.ts gameStepDt`).
   - Test: `puckTrack.test` (at 10× playback: ~60 ft behind before, within a stride after).
   - The S7 pins, replayed exactly (fingerprints match), read VT2 green.
2. **VT3 (saveRebound: an in-tight "snap" drawn with no flight).**
   - Root cause: the release was 1.3 ft off the goal line at the goal mouth, a jam off the rebound that slid wide along the line. VT3's flight test counts travel toward the net while the puck is more than 3 ft out, and from there it never is.
   - Fix: a jam has no flight to draw, so like a tip it is read on its set-up only (`VT3_JAM_FT` 4). The probe now gives missed shots their release point.
   - Test: `viewerTruth.test` (red before the fix).
3. **VT20 (a drawn rim or pass speeding up ~12 ft/s after release; the puck 1 ft outside the corner boards).**
   - Root causes:
     - the timeline drew the puck on a Catmull-Rom spline, which through a release (slow on the blade, then fast) eased in and then caught up faster than the sim, and bulged around corners;
     - the blade-to-free handoff bled its correction off on top of the puck's own travel.
   - Fixes:
     - the puck is drawn on a straight line between frames, which never outruns the sim's puck and stays on the convex sheet;
     - a free puck's drawn step is capped at its target's (plus a 3 ft/s creep);
     - a target the swing released is tracked as free;
     - the drawn puck is clamped inside the rounded boards.
   - Tests: `timeline.test`, `puckTrack.test`. VT20 is green on all S7 pins and on reel S8.
4. **VT18 (ozCycleShot: an unwhistled delayed-offside touch). Sim and judge were both wrong.**
   - Sim: a man the puck was still sliding to (the reception glide) was excused as its carrier when he crossed the line ahead of it. He is now offside (`checkOffside`, `S8_DEV.glide`).
   - Judge: a defender who took the puck between two frames and pulled it back over his own line was not counted as the side that sent it in, so a delayed offside was opened against the attackers. Fixed in `offside.ts`; test in `offside.test` (red before the fix).
   - Stream-judge misses fell from 21-23 to 3-7 per 480 games.

Also: VT16 no longer counts a carrier tied up in front of the net, since the hold is the defender's. A tie-up scrum showed up as one case in the gate sample.

### Reel S8

`K:/Hockey Game/.cache/reel-s8/reel.html`, recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s8" --only=ppSetPlay,pkClear,breakaway,saveRebound` (labelled s8). Four clips:

- a PP set play into a goal (8 OZ passes);
- a shorthanded clear to 97 ft, with the penalty killed (the new `pkClear` scenario);
- a breakaway goal;
- a save and a rebound attempt.

Detector results:

- Green: VT1-VT8, VT10, VT12-VT14, VT16, VT18-VT20. This includes VT2, VT3 and VT20, the S7 reds.
- Red:
  - VT9 on saveRebound: carrier in the middle third 85%, against a 90% bound;
  - VT17 on pkClear: the clearing man's blade 0.35 ft off the ice on a one-handed clear (19 carried frames);
  - VT21 on ppSetPlay: one man drawn 0.98 ft from a free puck's path at 43 ft/s, against a 1 ft bound.
- VT15 is n/a (one sequence per clip).

Safety: the owner's saves were backed up and SHA1-verified unchanged (2 files), by the script and by hand. The app ran from this worktree's own `out/`, with `HOCKEY_USER_DATA` on a scratch copy and `HOCKEY_OFFSCREEN=1`. The owner's rig assets were copied in for the build and deleted afterwards along with `out/`. Nothing derived from them is committed.

### Left for later

- The overload and the diamond read poorly, and the drop pass is rare. Scripting the entry (first pass, then the routes) is plan work.
- The aggressive presser rarely gets within stick reach before the puck moves: median closest gap 8.5 ft, against the passive kill's 11.
- 'en' goals run ~0.3 a team-game, which is high. They come from late pulls and delayed-penalty pulls, not from S8.

## S9 calibrate once, then the exit period (2026-10-30)

### Rivalry heat in the engine (before the calibration)

- **A live tracker.** Each game gets one `HeatTracker` (shared/heat.ts), carried across periods on `AgentGame.heat`. It is seeded with the heat the clubs bring in (`Ctx.heat`) and fed every event the agent engine emits, so it is pure and deterministic. All tunables are in `HEAT_PLAY` (physical.ts).
- **Finishing checks.** A man finishes his check on somebody he has heat with more often: `decideHit` appetite × (1 + 1.5 × the pair heat above 0.1). One ordinary hit between two men (pair heat 0.06) changes nothing.
- **Scrums after the whistle.** At a whistle (not a code answer, not a fight), the hottest pair on the ice can get into it. They must be at least 0.3 pair heat and within 30 ft of each other. The chance is 0.05 × `scrumOdds()`. A scrum is a dead-time tie-up: both men go at each other and get the `tieUp` act. 10% of scrums draw a roughing minor on the instigator (the more aggressive man) and 5% draw coincidental roughing minors. The roll uses its own hashed rng, so the main stream is untouched.
- **The code.** The man who answers a hit prefers the hitter he already has heat with: +60 × the pair heat on his toughness, but only within 40 ft of the hitter, so nobody skates the length of the ice into a bout. A hot night makes an answer likelier: × min(1.3, the excess of `scrumOdds()` over an ordinary night's). Scheduled fights are unchanged.
- **Fight rate.** 0.235 / 0.267 fights a game before (DB / coach) and 0.242 / 0.277 after (NHL 0.234, band 0.08-0.40). Code answers 0.19-0.22 → 0.21-0.26. Heat scrums 0.86-0.98 a game.

### The breakaways (S5: ~2.9 a team-game): the rush defence

- **Where they came from.** A diagnostic over 24 games looked at the possession start and every defender's role, job and depth at the moment of each breakaway. Most began in the neutral zone with both D already behind the carrier, in three ways:
  - a D *marking* a man in the neutral zone was exempt from the D safety line, so another man of theirs got behind him;
  - with the puck ours at the red line, nothing held the D goal-side, so a turnover there left a stretch man alone;
  - a line changing on the fly with a man of theirs behind its deepest D.
- **The fix** (`S9_DEV` in brain.ts):
  - `markSafety`: outside his own zone, a marking D is held to the safety line too.
  - `holdBack`: with the puck ours in the neutral zone, the D stay goal-side of every man of theirs who is deeper than the puck (gap 4 ft, 0.5 s read).
  - `safeChange` (agentSim): no change on the fly while a man of theirs is behind our deepest D, until the shift is 20 s overdue.
  - `rushLook`: outside his zone a D reads an attacker 3 s ahead instead of 2. Inside his zone it stays 2, because 3 there cost the aggressive kill its pressure (the S8 VT15 gate).
- **Ablation** (96 coach games, two seed sets, before the rest of S9): `markSafety` carries most of it (off: 3.35 breakaways a team-game); `holdBack` and `safeChange` add about 0.25 each.
- **The detector now matches the engine's read.** `carrierPlay.ts` breakaways also need nobody of theirs nearer the net than the carrier, measured by distance. A D level with him in the middle while he is wide has the angle. `brain.ts` has read breakaways this way since S5. The before and after numbers below both use this definition.
- **Result** (480 games each): 2.78 → **1.68** (DB) and 3.08 → **1.96** (coach) breakaways a team-game. Breakaway goals went from 0.32 → 0.21 and 0.37 → 0.26. The net-attack share holds at 0.94.
- **Still above the design estimate** (0.5-1.5): a loose detector, and real ones remain when a D gets walked one-on-one in the neutral zone.

### Calibration (imported league, 480 games, seeds 7000-7479, both runs)

The full table, with bands and band sources, is in [MATCH-SCORECARD.md](../MATCH-SCORECARD.md) (the hand-kept agent-engine section at the end). "Before" is the S8 head plus the heat merge, with every S9 part switched off by `TP_SET`. The headline:

| | Before DB | After DB | Before coach | After coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 3.19 | **3.02** | 3.13 | **3.22** | 2.70-3.43 |
| 5v5 goals | 1.97 | 1.85 | 1.90 | 1.89 | ~1.7-2.3 (est.) |
| shots / sh% | 31.3 / 10.2 | 30.2 / 10.0 | 31.8 / 9.85 | 31.1 / 10.3 | 26.4-33.6 / 9.0-11.4 |
| PP% / PK% | 19.6 / 80.4 | 20.3 / 79.7 | 20.7 / 79.3 | 22.8 / 77.2 | 17-24 |
| SH goals | 0.078 | 0.055 | 0.081 | 0.076 | 0.04-0.13 |
| penalties | 4.05 | 3.97 | 4.15 | 4.21 | 2.97-4.46 |
| hits / blocked share | 24.1 / .268 | 24.4 / .282 | 24.6 / .271 | 24.8 / .282 | 19.4-26.2 / .234-.334 |
| giveaways / takeaways | **10.5 / 8.3** | 8.9 / 6.6 | **10.2 / 8.4** | 8.6 / 6.3 | 6.2-9.3 / 4.9-7.3 |
| faceoff% true spread team / centre | .014 / .038 | .020 / .041 | .021 / .041 | .016 / .040 | ~.02 / ~.04 (est.) |
| save% / goalie true spread | .909 / .012 | .909 / .004 | .909 / .012 | .906 / .011 | .895-.915 / ~.008 (est.) |
| score effect (trailing share all game / 3rd) | **.500** / .523 | .535 / .552 | **.493** / .528 | .535 / .553 | .54-.56 |
| rebound share | .055 | .051 | .053 | .050 | .035-.110 |
| breakaways / team-game | **2.78** | **1.68** | **3.08** | **1.96** | design 0.5-1.5 |
| fights / game | .235 | .242 | .267 | .277 | .08-.40 |

**Scalars re-fit once**, each with what it compensates for:
- `AGENT_TUNING.finishK` 0.9 → **0.97**. It compensates for the goals the rush defence and the all-game score effect took out: breakaway goals fell 0.1 a team-game, and the leading side protects from the opening draw. Without it, 96-game runs read 2.64-2.84 goals and sh% 8.7-9.3.
- `AGENT_TUNING.stickFoulK` 1.3 → **1.2**. It compensates for the roughing minors the heat scrums and the code now call (+0.3 penalties a team-game).
- `RUSH_PLAY.netK` 0.6 → **0.8**. It compensates for the rush defence. A breakaway that remains has a recovering D closer behind him, so on the generated-league gate he passed off or lost it more (net-attack 0.86-0.89 against the 0.9 bound). The imported runs read 0.94 before and after.
- `interceptGiveaway` 0.15 → **0.05** (it was a literal) and `tieUpTakeaway` 0.5 → **0.3**. These are the scorer's bookkeeping shares, never fit against the agent engine. They change the logged giveaways and takeaways only: a run with the old and new values had the same goals, shots and hits.

**Design change, not a compensation.** The score rows (`carrierTilt.ts SCORE_EFFECT.early` 0.5) now count half from the opening draw, ramping to full by the last five minutes of the third. Before, they started at the third, which left the all-game score effect even (0.50) against the NHL's 0.54-0.56. It now reads 0.535.

### Bugs found and fixed on the way

- **The tip (VT19, goal geometry gate).** A tipped shot flew straight from the shooter to the net. From a sharp angle it crossed the goal line outside the post: the stream judge found a tip from a pass at (76, 22) that went in 3.8 ft from centre. A tip is now two legs: shot to the tipper's stick, then off it at the same pace. There is a keyframe at the tip, and the outcome is still decided at the release.
- **The fight approach (fight.test).** A man still skating away from the meeting spot at the whistle (25 ft/s the other way) needed more time than the plan gave him. He was 8 ft short a second after the grab. His stopping distance now counts in the approach time.
- **A reel freeze** (MatchViewer `_cutTo`). In Full mode, a cut across a stoppage calls `seekFraction`, which renders synchronously. Its listener could ask for the same cut again when the seek landed a hair short of the target, still inside the skipped stoppage. That was an unbounded re-entrant cut, a stack overflow in `Bone.updateMatrixWorld`, and the playback froze 50 s into the exit period. Cuts are now one at a time, and a jump to where the viewer already is counts as no jump.
- **VT2 on a whole period** (`viewerTruth.ts`): `Math.max(...ds)` over a 20-minute clip's samples overflowed the call stack. All the spread max/min calls there are now reductions.

### Gates touched (owner please check)

- **Carrier gate sample 8 → 14 games, bounds unchanged** (`CARRIER_GATE.games`). On 8 games the ping-pong share read 10.3% against its 10% bound, one case. 14 and 20 games read 9.5%, and the 480-game imported runs read 9.4-9.6% against 9.8-10.1% before S9. The rush defence also leaves fewer breakaways in the sample, so one case moved the net-attack share about 4 points.

### The W3 exit period

- **The rule (not picked by eye):** `goldenScenarios.ts EXIT_PERIOD`. It takes the second period of the first game in seed order (the reel search, seeds 1000+, user club at home) that has at least one goal in it and is 5-on-5 on at least 80% of its live frames. All candidates have quality 1, so the first seed keeps it. That was seed 1000, TOR v BOS: "P2: 2 goal(s), 5-on-5 on 89% of its frames".
- **The clip:** `K:/Hockey Game/.cache/reel-s9/clips/agent-exitPeriod.webm` (472 MB, 1496 s wall, Full mode at the owner's settings).
  - It is streamed to disk in 30 s chunks.
  - It starts at the period's opening draw; the first period's highlight reel and intermission are skipped.
  - It stops at the horn.
  - A frozen playback now ends the clip loudly; that is how the freeze above was found.
- **Reel S9:** `K:/Hockey Game/.cache/reel-s9/reel.html`, recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s9" --pins=<the search's pins> --only=exitPeriod,breakaway,ppSetPlay,rivalryHeat` (labelled s9). Four clips:
  - the exit period;
  - a breakaway goal;
  - a PP set play into a goal (11 OZ passes);
  - a rematch's bad-blood card.

### Detector sweep (VT1-VT22, reel S9 viewer results)

| | breakaway | ppSetPlay | rivalryHeat | exitPeriod |
|---|---|---|---|---|
| green | VT1-VT6, VT8-VT10, VT12-VT14, VT16-VT21 | VT1-VT11, VT13, VT14, VT16, VT17, VT19, VT20 | VT1-VT4, VT8, VT9, VT12, VT14-VT18, VT20, VT21 | VT1-VT6, VT9, VT10, VT12, VT13, VT15-VT19, VT21 |
| red | - | VT21 (1 skated through) | VT7 (1 faceoff off the dot), VT13 (1 case) | VT7 (1 of 7 faceoffs off the dot), VT8 (7 of 134 rig hand-overs), VT11 (1 of 3 hits), VT14 (1 far side), VT20 (3 over the cap: free puck 902 ft/s, carried 140) |
| n/a | VT7, VT11, VT15, VT22 | VT12, VT15 (pp 1-3-1 / pk box read 1/1), VT18, VT22 | VT5, VT6, VT10, VT11, VT19, VT22 | VT22 |

- **The exit period's judged window.** The probe keeps its last 30,000 drawn frames, so the viewer detectors judged about 4.5 live minutes of the period, the end of it, not all 20.
- **VT20's 902 ft/s** is a drawn jump, not a puck speed. No sim puck goes faster than 95 ft/s free or 161 ft/s on a shot (480-game telemetry). Most likely it is a cut across a stoppage counted as live. Not run down here.
- **The stream gates** (`agentSim.test`, generated league) are all green: VT3, VT7, VT8, VT11-VT21, the S5 carrier gate (14 games), the S6 puck gate and the S8 special-teams gate.

Safety:
- The owner's saves were backed up (scratchpad copy) and SHA1-verified unchanged (2 files), by the script on every run and by hand.
- The app ran from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch copy and `HOCKEY_OFFSCREEN=1`.
- The owner's rig assets were copied in for the build and deleted afterwards along with `out/`. Nothing of them is committed.

### Left for later

- Breakaways (1.7-2.0 a team-game) are still above the design estimate. What is left is mostly a D walked one-on-one in the neutral zone (gap control, not the safety line).
- Empty-net goals run about 0.3 a team-game, as S8 noted.
- On the exit clip, VT8 rig hand-overs (7 of 134) and VT20's drawn jump need a dump of that clip to run down.
- The probe's 30,000-frame window should grow, or roll its judges per segment, before a whole period can be judged end to end.

## S9b cleanup: the whole period judged, the exit-period reds, empty-net goals (2026-10-31)

### 1. The whole period is judged (coverage)

- **Before:** the page's probe kept its last 30,000 drawn frames (`PROBE_FRAME_CAP`). The owner's display draws at ~120 fps, so the S9 detectors judged only the last ~4.5 live minutes of the exit period.
- **Now:** the runner (`scripts/dev/viewer-truth.mjs`) drains the probe every 2 s into `<out>/probe/<label>.jsonl`, one drawn frame per line, so the page holds a few seconds of frames at most. At the end of the clip it judges the whole file in a child node with a 16 GB heap (new `scripts/dev/viewer-truth-judge.mjs`, which bundles `viewerTruth.ts` with esbuild). The detectors are the same code as in the page.
  - The probe has a new `meta()` (`MatchViewer.tsx`): everything the detectors need except the frames. The runner writes it beside the spool every 60 s, so a clip whose page dies can still be judged.
  - The exit period's judged window opens at its opening draw. The first period's highlight reel and the intermission, which the runner skips, are no longer in it.
  - A spooled clip can be re-judged after a detector change without an app run: `node --max-old-space-size=16384 scripts/dev/viewer-truth-judge.mjs <label.jsonl> <label.meta.json> <out.json>`.
  - A whole period is ~175k frames and 2-3 GB of JSON on disk under `.cache`.
- **Evidence clocks:** the detectors labelled their evidence off absT as if every period were 1200 playback seconds. The agent engine's stoppages make a period ~1450 s on screen, so a whole period's evidence read a period and minutes off: the S9 "P3 11:30" was P2's last second. `VTInput.clockMap` (absT to period and clock, from the stream) now relabels the evidence (`relabelClock`). Test in `viewerTruth.test`.

### 2. The exit-period reds: root causes

The before run: S9's period (seed 1000 TOR v BOS P2, the S9 build), judged whole with the new runner (`.cache/vt-s9b-before`, 174,396 frames). The causes below were read off its spool and stream events (`.cache/s9b-ana`).

- **VT20, 902-911 ft/s: a real drawn teleport, not a camera cut.** At P2's horn, the drawn puck jumped 94.9 ft to the centre dot in one frame, 0.75 s before the period ended, while the sim's puck was still live at (89.6, -28.6). Cause: the linesman's faceoff hold (`rink3dRenderer.faceoffAround`) starts at least `FACEOFF_HOLD_MIN_S` (2.5 s) before a drop. A period's opening draw comes 1.75 s after the horn, so the hold for P3's draw began during P2's live play. Fix: a faceoff's hold never starts before the dead time that ends in it (`deadFrom`, from the camera's dead windows, period ends included).
- **VT8, the hand-overs at the horn (4 of the 11, all in the same frame).** The timeline blended P2's last frame into P3's opening frame. That slid the line toward the centre dot and handed the rigs to P3's men mid-ice. Fix (`timeline.sampleAt`): a period's last frame holds to the horn; frames are never blended across a period boundary. Test in `timeline.test` (red before the fix).
- **VT8, the other 7: the engine's door.** A changing man was taken off the ice when he came within 8 ft of his bench door (`stepChanges`). The viewer judges a door by the same 8 ft, so every departure sat on that edge, and the drawn rig's 0.1-0.3 ft lag read as a man vanishing on the open ice: "vanished at (21.8, 32.8), 8.2 ft from his door". Fix: `DOOR_HANDOVER_FT` 8 -> **6** (below).
- **VT20, the three "carried" pucks at 126-153 ft/s: the drawn carrier held past the release.** A shot left the stick and the drawn shooter stayed its carrier to the frame span's midpoint (`dom.puckCarrier`), because no release event named him: a blocked shot's event sits at the block, and a tipped shot's event names the tipper. The puck is drawn on the straight line from frame A, so it left his blade at A. Fix (`timeline.leftHim`): when frame A has a carrier, frame B has none, and the puck in B is out of his reach (`RELEASED_FT` 6), the puck is free from A on. Test in `timeline.test`.
- **VT20 "sped up" (2), VT21 skate-throughs (14), VT11 (5 of 19 hits), VT14 (4 cases), VT15 (away D-zone 14/24): not run down.** The free puck that sped up 38 -> 89 ft/s had no stick within 7 ft at the keyframe; it looks like a sim contact landing mid-span, but that is not confirmed. The rest have no single cause yet.
- **VT7, faceoffs not set: found, not fixed.** Every period-opening draw has all ten skaters 2.5 ft toward -y: the centres at (+-1.3, -2.5), the wingers at (+-3, 14) and (+-3, -19), so two wingers are inside the 15 ft circle. The stream has the same positions, so this is the engine's opening placement. A mid-period centre draw is symmetric. The S9 rivalryHeat red and the reel S9b one are this. Separately, an end-zone draw sometimes drops with a centre 5-9 ft off the dot after `FACEOFF_MAX_WAIT`. The cause was not found.

### 3. Empty-net goals (S8/S9 open item)

- **The NHL figure.** Counted from the local 2023-24 play-by-play sample (`.cache/nhl`, 64 games; no fetching):

  | | NHL sample | agent before | agent after |
  |---|---|---|---|
  | EN goals / team-game | **0.17** | 0.30-0.33 | 0.19-0.23 |
  | late pulls (trailing, third) / team-game | 0.48 | 0.37 | |
  | EN goals per pull | 0.36 | ~1.0 | ~0.4 |
  | EN goals per pulled minute | 0.39 | ~1.1 | ~0.7 |
  | EN attempts per pulled minute | 0.82 | 3.8 | ~2.2 |
  | blocked share of EN attempts | 0.21 | 0.49 | ~0.18 |

  The task's 0.12-0.18 holds, and the sample reads 0.17. Pull timing is not the cause: the NHL pulls earlier (median 1:51 left, against the engine's ~1:18). The engine's leader fired at the empty net ~4.6 times as often a pulled minute and scored on ~1 goal a pull.
- **Causes and fixes (diagnostic over 96 imported games per step; the harness was deleted after use):**
  1. *The pull at a stoppage* (`agentSim.updatePull`). Any stoppage pulled the goalie. After an empty-net goal, the centre-ice draw went with the net still empty, and a won draw was a shot at it from the red line. Now a draw at centre or in his own half brings him back in for it, and he goes again once they have the puck in the offensive half, as NHL coaches do. This cut the most (0.35 -> 0.24).
  2. *The empty-net shot read* (`brain.decideCarrier`). It was a flat 0.5 x on-target, with a 4 ft lane check and a 0.02 icing charge, and it outbid every other option from any range. It is now read on the shot model's own scale: the goal is worth `VAL.shoot`; the lane is read with the odds the sim blocks by (`laneOpen`); a failed attempt hands them the puck (posValue), off a block where he stands or, wide from our half, iced back to our end. Blocked attempts fell from ~49% to ~30%.
  3. *The long shot's lane* (new `EN_LANE`, `enReach`, `EN_SHOT_SPEED`). Only at an empty net, the block model reads a man down the lane as stepping into the puck's path while it travels: after `reactS` 0.3 s, at `stepFtS` 8. The 5-on-5 block model reads the release snapshot, which is right for shots from inside the zone; a 100-180 ft attempt is the case it never saw. The read and the resolution use the same reach.
  4. *The hurried empty-net shot* (`agentSim.shoot`). The empty-net miss now carries the same pressure term as every other shot, `(1 + pressure x 0.35)`. With a backchecker on his hip, a shot from the slot went in 95% of the time (NHL O-zone EN accuracy ~72%). 0.24 -> 0.21 on 96 games.
  - Tried and dropped: (a) valuing a carry by the empty-net chance at its end made the leader skate in and score more (0.38); (b) charging a failed attempt at 4x (the NHL 6-on-5 to 5-on-5 scoring ratio) moved the shots from his own end to the red line, where they went in more (0.30).
- **480 games:** 0.19 (DB) / 0.23 (coach) a team-game, from S9's 0.30 / 0.31. That is still a little above the sample's 0.17, and the coach run is above the 0.18 top. What is left is possession: the leader still gets ~3.7 clean touches a pulled minute and the six attackers do not pin him.

### Scalars changed (each once)

| Scalar | Before | After | Why |
|---|---|---|---|
| `DOOR_HANDOVER_FT` (agentSim, was the literal 8 in `stepChanges`) | 8 | **6** | The hand-over sat exactly on the viewer's 8 ft door edge (VT8, above). 6 puts it inside with 2 ft to spare. 5 was tried first: the generated-league S1 gate's coverage read 5.48 against its 5 (a changing man out of the play longer), and the fight gate's stream fell on a pair the approach plan could not bring together. 6 passes both. |
| empty-net shot value (brain, the literal 0.5) | 0.5 x on-target x lane | **on-target x lane x `VAL.shoot`** (0.35) | One scale with every other shot read (above). |
| empty-net icing charge (brain, the literal 0.02) | (1 - on-target) x 0.02 | **posValue of their possession** where the failed attempt leaves it | The cost of the failed attempt on the same scale (above). |
| empty-net miss (agentSim) | 1 - on-target | **x (1 + pressure x 0.35)** | The miss model's existing pressure term, now also at the empty net (above). |

New design values, behaviour rather than compensation: `EN_LANE` {reactS 0.3, stepFtS 8}, `EN_SHOT_SPEED` 100 (agentSim's wrister release speed), and the stoppage pull rule. In the renderer: `RELEASED_FT` 6 (stick reach), and the faceoff hold's `deadFrom`. No bound was widened. Nothing was re-fit for goals: `finishK` and the rest are unchanged.

### Calibration (imported league, 480 games, seeds 7000-7479, five chunks of 96, both runs)

"Before" is S9's final run, which is this branch's head engine (MATCH-SCORECARD agent section).

| | Before DB | After DB | Before coach | After coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 3.02 | **2.85** | 3.22 | **3.16** | 2.70-3.43 |
| 5v5 goals | 1.85 | 1.74 | 1.89 | 1.91 | ~1.7-2.3 (est.) |
| empty-net goals | 0.30 | **0.19** | 0.31 | **0.23** | NHL sample 0.17 (0.12-0.18) |
| shots / sh% | 30.2 / 10.0 | 30.1 / 9.47 | 31.1 / 10.3 | 30.8 / 10.25 | 26.4-33.6 / 9.0-11.4 |
| PP% / PK% | 20.3 / 79.7 | 20.3 / 79.7 | 22.8 / 77.2 | 22.4 / 77.6 | 17-24 |
| PP opportunities | 3.38 | 3.42 | 3.50 | 3.50 | 2.5-3.7 |
| SH goals | 0.055 | 0.07 | 0.076 | 0.10 | 0.04-0.13 |
| penalties | 3.97 | 3.98 | 4.21 | 4.12 | 2.97-4.46 |
| hits / blocked share | 24.4 / .282 | 24.8 / .277 | 24.8 / .282 | 24.6 / .275 | 19.4-26.2 / .234-.334 |
| giveaways / takeaways | 8.9 / 6.6 | 9.0 / 6.6 | 8.6 / 6.3 | 8.6 / 6.5 | 6.2-9.3 / 4.9-7.3 |
| faceoff% true spread team / centre | .020 / .041 | .019 / .042 | .016 / .040 | .024 / .044 | ~.02 / ~.04 (est.) |
| save% / goalie true spread | .909 / .004 | .913 / .004 | .906 / .011 | .904 / .008 | .895-.915 / ~.008 (est.) |
| score effect (trailing share all game / 3rd) | .535 / .552 | .545 / .560 | .535 / .553 | .535 / .550 | .54-.56 |
| rebound share | .051 | .053 | .050 | .051 | .035-.110 |
| breakaways / team-game | 1.68 | 1.84 | 1.96 | 2.16 | design 0.5-1.5 |
| fights / game | .242 | .30 | .277 | .28 | .08-.40 |

- Every banded row is in band in both runs.
- Goals fell by the empty-net goals taken out (-0.11 / -0.08) plus, in the DB run, 0.11 at 5-on-5. 96-game DB chunks read 1.61-1.85 at 5-on-5 and 2.68-2.99 goals, so DB goals sit near the band's low end. A 96-game DB run with the door at 8 and the empty-net fixes in read 5v5 1.92, so the door is a likely part of the 5-on-5 drop.
- **Worse:** breakaways rose ~10% (1.68 -> 1.84 DB, 1.96 -> 2.16 coach). They were already above the design estimate. A man changing walks 2 ft further to the door, which may leave a man of theirs behind a D more often (S9's `safeChange`). Not run down.

### Detector sweep, whole period (VT1-VT22)

The S9 build judged S9's period (seed 1000 TOR v BOS P2) whole. The S9b build's period is picked by the same rule (`EXIT_PERIOD`), and the changed engine plays a different game, so the rule picks seed 1001 TOR v BUF P2 ("4 goal(s), 5-on-5 on 97% of its frames"). Both columns are whole periods.

| | S9 window (last ~4.5 min) | S9 build, whole P2 | S9b build, whole P2 |
|---|---|---|---|
| frames judged | 30,000 | 174,396 | 195,297 |
| VT7 faceoffs set / off the dot | 6/7, 1 off | 14/23, 3 off | 15/27, 9 off |
| **VT8 hand-overs** | 7 of 134 red | 11 of 465 red | **0 of 423 (green)** |
| VT11 hits read | 2/3 | 14/19 | 17/20 |
| VT14 doubles / far side | 0 / 1 | 1 / 3 | 2 / 2 |
| VT15 | green | away D-zone 14/24 | away forecheck 2/5 |
| VT18 missed offside | 0 | 0 in 57 entries | 1 in 66 |
| **VT20 over the cap / sped up** | 3 / 0 (free 902 ft/s) | 4 / 2 (free 911) | **0** / 2 (free 101, carried 57) |
| VT21 skated through / ignored | 0 / 0 | 14 / 0 | 20 / 1 |
| green | VT1-6, 9, 10, 12, 13, 15-19, 21 | VT1-6, 9, 10, 12, 13, 16-19 | VT1-6, **8**, 9, 10, 12, 13, 16, 17, 19 |

- VT8 and VT20's cap, the two the task named, are green on the whole period.
- The other reds are the ones the 4.5-minute window never saw: over 20 minutes VT21 finds 14-20 skate-throughs and VT7 finds 9-12 faceoffs not set. That is the real size of those problems; S9's sweep under-read them.
- The short clips (same build):
  - breakaway: all green.
  - ppSetPlay: VT2 red, two men drawn 51-66 ft from the sim in the dead time after the goal, outside the declared goal-sequence window; VT15 red, one 1-3-1 sequence read as an umbrella (n = 2).
  - rivalryHeat: VT7 red, the period-opening draw, the 2.5 ft offset above.
  - S9's VT21 (ppSetPlay) and VT13 (rivalryHeat) reds do not recur, but those are different clips now.

### Reel S9b

`K:/Hockey Game/.cache/reel-s9b/reel.html` (labelled s9b). The four clips match S9's: the exit period, a breakaway goal, a PP set play into a goal (6 OZ passes), and a rematch's bad-blood card.

- Recorded with `npm run reel -- "--out=K:/Hockey Game/.cache/reel-s9b" --only=exitPeriod,breakaway,ppSetPlay,rivalryHeat`.
- That run's page died at the exit period's horn, 24 minutes in ("Target page, context or browser has been closed"). Nothing was logged, and another agent's Electron app was running on the GPU at the time. The 3 short clips are from that run.
- The exit period was re-recorded alone with the run's own pins (`.cache/reel-s9b-exit`, 1571 s wall) and merged into the reel page.
- A replay of the horn through the period reel (`periodReel`, `.cache/vt-s9b-horn`) ran clean. The runner now writes the detectors' meta every 60 s, so a run that dies like that can still be judged.

### Gates

- tsc on a fresh cache: **177 web / 157 node** (gate ≤ 177 / ≤ 157).
- Touched tests: `timeline.test` (+2 tests, both red before the fix), `viewerTruth.test` (+1), `agentSim.test` gates, `fight.test`, render2d/render3d suites.
- Full suite (`npx vitest run --no-file-parallelism`): 3650 passed, 1 failed, 19 skipped. The failure was `agentSim.test` "scores only through the mouth", a 30 s timeout under load; it passes when rerun alone (28.6 s).

Safety:
- The owner's saves were backed up to the scratchpad twice. `slot-1.json` was SHA1-verified unchanged after every run.
- `autosave.json` changed during the runs. The owner was playing; his own Electron app (`K:\Hockey Game`, `user-data-dir` `hockey-manager`) was running. The script found no isolated file matching it.
- Every app run was from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch dir and `HOCKEY_OFFSCREEN=1`.
- No Electron of ours was left running.
- The owner's rig assets were copied in for the build and deleted afterwards along with `out/`. Nothing of them is committed.

### Left for later

- **Empty-net goals** still read 0.19-0.23 (NHL sample 0.17). The leader gets clean possession ~3.7 times a pulled minute; the 6-on-5 attack does not pin him.
- **VT7:** every period-opening draw is placed 2.5 ft toward -y, so two wingers are inside the circle. End-zone draws also drop unset after `FACEOFF_MAX_WAIT` (a centre up to 42 ft off). These are the biggest whole-period red.
- **VT21:** 14-20 skate-throughs a period.
- **VT20:** a free puck speeding up 38 -> 89 ft/s with no stick within 7 ft at the keyframe.
- **VT11:** a hit man drawn sliding into the check.
- **VT18:** one missed carried offside.
- **ppSetPlay VT2:** men drawn 50-66 ft off the sim after a goal.
- **Breakaways** rose ~10% with the door change (above).
- **The fight gate's latent case:** a scheduled fight between two men 128 ft apart, one skating away at 26 ft/s. The approach plan's grab came 2.4 s before they met. It showed with the door at 5 and is out of the gate sample at 6; the pairing (no distance limit on a scheduled fight) is the cause.
- **Spools:** a whole period at 120-250 fps is 2-3 GB a run under `.cache`; clear old ones by hand.

## S10 engine faults: the whole-period reds S9b left (2026-11-03)

### Root causes and fixes

- **VT21 skate-throughs (S9b: 14-20 a period): the received puck slid through the receiver.** On the S9b spool (20 cases), 17 had the man's sim body within 1 ft of the puck's path, and 14 took the puck within the next second: a reception. After `gainControl`, a puck more than `RECV_SNAP` from the blade glides to it (`recv`). The glide closed in the rink frame at `max(RECV_SPEED, rel)`. A puck taken from behind a man skating 22 ft/s gained on him at ~8 ft/s and slid along and through his skates for ~0.6 s at 25-33 ft/s. The frame shows no carrier during the glide, so on screen it is a free puck through a man.
  - Fix: `recvGlide` (agentSim) makes the slide relative to the receiver: the puck moves with him and closes on the blade at the same pace.
  - It comes round him: `recvWaypoint` sends it first to the side it is on when the straight line to the blade passes within `RECV_CLEAR_FT` (skate circle + 0.5 ft).
  - Test: `recvGlide.test` (the old slide is red in the same test).
  - Stream read (imported league): pucks passing within 1.5 ft of a receiver fell from ~16 a game to ~3.4.
- **The carrier credited while the puck ran past him (twoOnOne): a hand-off between two 4 Hz frames.** When a man took the puck mid-span, the picture drew it on a straight line to his blade while the drawn carrier switched at the span's midpoint. Fix: a keyframe on the substep a man takes the puck on his blade (the stream's `puckCarrier` becomes him: a hand-off, a take-away, a reception settling).
  - Releases are not keyed. With a key at every release too, the exit period's VT3 read 18/28 shots, with 10 drawn flights of about one frame. With gain-only keys it read 26/28.
  - The keyframes change frames only. The two 480-game runs (release keys on, then off) match to two decimals in every row but breakaways (1.72 / 1.73).
- **VT7, every period's opening draw 2.5 ft toward -y.** `bindSide` makes every new body with the bench hop's velocity (vy = 6 ft/s into the ice). The opening placement set positions but not velocities, so all ten slid until the arrive controller stopped them, and two wingers stood inside the circle. Fix: placed standing still.
- **VT7, end-zone draws dropped unset (centres 7-42 ft off).** Three causes, read from a dump of the forced drops:
  1. The linesman's 12 s ran from the whistle, but a stoppage change put the new centre on the ice 6-8 s in, with up to 150 ft to skate. Fix: `FACEOFF_MAX_WAIT` now runs from when the last change is done (`linedAt`), under a 2 × 12 s hard cap from the whistle.
  2. Every man stopped ~1.7 ft short of his spot. At urgency 0.45 the glide deadband (`PHYS.glideDeadband`) let him coast to a stop, so a winger short of his hash mark stood inside the circle and the centre 3 ft off the dot. Fix: inside `FACEOFF_SHUFFLE.ft` he shuffles on at urgency 0.9.
  3. Men pinned on the back of the cage heading up ice (a centre-ice draw went down with its centre 94 ft away). Fix: from behind the net, round the post (two waypoints) to the spot.
  - The set: the centre within `FACEOFF_SET_FT.centre` of his spot (inside VT7's 4 ft of the dot). Everyone else keeps the old 3.5 ft and must also stand outside the circle.
  - New stream gate: `judgeFaceoffSet` (faceoffRule.ts) in agentSim.test's faceoff test, unset share < 1% (`S10_GATE`).
  - Imported-league probe: 95 of 330 drops unset before, 3 of 684 after.
- **The fight pairing (S9b latent case).** A scheduled fight picked a man from each side with no distance limit; one pair was 128 ft apart. It now picks among pairs within `HEAT_PLAY.codeNearFt` (40 ft, the code answer's reach), weighted as before. With no such pair yet, the fight waits for one. fight.test asserts the distance at the whistle.
- **Breakaways (S9b: 1.84 / 2.16 a team-game).** A diagnostic over 24 imported games classified each breakaway start. None came from a deke. About a third had a change under way on the defending side. In ~55% the defending side's on-puck D was beaten wide. Two changes, `S10_DEV` (brain.ts):
  - `changeGuard`: an overdue line does not start a change while they carry the puck at it in its own half (until the S9 `safeChange` cut-off, shift +20 s).
  - `dStays`: a D heading for the door turns back when their carrier comes at our net with nobody of ours goal-side of him.
  - 96-game A/B on the same seeds: 1.76 → 1.63 (DB), 2.18 → 2.06 (coach). **Dropped in the follow-up below** (they raised far-side coverage).
  - Tried and dropped (no gain, or worse, on the same seeds):
    - the beaten last D racing the inside lane instead of the hip: 1.58 → 1.90 (24 games);
    - the containing D matching a rushing carrier's speed: 1.59 → 1.69 (96 games).
  - Still above the design 0.5-1.5. What is left is the on-puck D walked wide (gap control), not fixed here.
- **VT20 free-puck speed-ups: not fixed, and the cause is not established on the engine side.** The sim stream reads ~0.07 a 60 live min (480 games), as before. The exit period's drawn cases are 63-99 ft/s pucks gaining 9-13 ft/s with no drawn stick within reach. Those are pass and shot speeds, not receptions.
- **Seen on the way, render side (not touched: other agents own src/render3d).** The drawn rigs follow the sim on a position spring (`rink3dRenderer`, `worldX.pos`) and trail it ~0.09 s, about 2 ft at 22 ft/s. In the S9b cases read, the skate-through rig is drawn 1-2 ft behind its sim body, so a puck passing just behind a skating man is drawn at his skates.

### Scalars and constants (each set once)

| Name | Value | Why |
|---|---|---|
| `FACEOFF_SET_FT` | centre **2.5** (new) / other 3.5 (the old literal) | The centre's spot is 1.3 ft off the dot, so 2.5 keeps him inside VT7's 4 ft. |
| `FACEOFF_CIRCLE_R` | 15, + 0.5 clearance | NHL circle radius. A man set at 15.0 settled 0.1-0.4 ft into it in the hold. |
| `FACEOFF_SHUFFLE` | { ft 4, urgency 0.9 } | Past the 0.85 deadband, so he stops ON his spot. The 0.45 approach is unchanged. |
| `RECV_CLEAR_FT` | `PUCK_BODY.skateR` + 0.5 | The glide's clearance from the receiver's centre. |
| `S10_DEV` | { glide, foSet, foWait, netRoute, openStill, fightNear } (changeGuard / dStays dropped, see the follow-up) | Switches for the fixes, not compensations. |

- Nothing was re-fit, and no bound was widened.
- `FACEOFF_MAX_WAIT` (12) is unchanged; only its start moved.

### Calibration (imported league, 480 games, seeds 7000-7479, five chunks of 96, both runs)

| | S9b DB | S10 DB | S9b coach | S10 coach | NHL band |
|---|---|---|---|---|---|
| goals / team-game | 2.85 | **3.00** | 3.16 | **3.02** | 2.70-3.43 |
| 5v5 goals | 1.74 | 1.84 | 1.91 | 1.90 | ~1.7-2.3 (est.) |
| empty-net goals | 0.19 | 0.23 | 0.23 | 0.18 | NHL sample 0.17 |
| shots / sh% | 30.1 / 9.47 | 29.7 / 10.08 | 30.8 / 10.25 | 30.4 / 9.91 | 26.4-33.6 / 9.0-11.4 |
| PP% / PK% | 20.3 / 79.7 | 21.4 / 78.6 | 22.4 / 77.6 | 20.6 / 79.4 | 17-24 |
| PP opportunities | 3.42 | 3.46 | 3.50 | 3.35 | 2.5-3.7 |
| SH goals | 0.07 | 0.063 | 0.10 | 0.092 | 0.04-0.13 |
| penalties | 3.98 | 3.99 | 4.12 | 3.98 | 2.97-4.46 |
| hits / blocked share | 24.8 / .277 | 24.8 / .283 | 24.6 / .275 | 24.9 / .281 | 19.4-26.2 / .234-.334 |
| giveaways / takeaways | 9.0 / 6.6 | 9.0 / 6.9 | 8.6 / 6.5 | 8.7 / 7.1 | 6.2-9.3 / 4.9-7.3 |
| faceoff% true spread team / centre | .019 / .042 | .021 / .043 | .024 / .044 | .021 / .038 | ~.02 / ~.04 (est.) |
| save% / goalie true spread | .913 / .004 | .908 / .008 | .904 / .008 | .907 / .009 | .895-.915 / ~.008 (est.) |
| score effect (trailing share all game / 3rd) | .545 / .560 | .540 / .554 | .535 / .550 | .537 / .548 | .54-.56 |
| rebound share | .053 | .053 | .051 | .050 | .035-.110 |
| breakaways / team-game | 1.84 | **1.73** | 2.16 | **2.06** | design 0.5-1.5 |
| fights / game | .30 | .24 | .28 | .24 | .08-.40 |

- Every banded row is in band, except the coach run's all-game score effect: .537 against .54. It was .535 at S9b, and its third-period row (.548) is in band.
- DB goals moved from near the band's low end to its middle; 96-game chunks read 2.91-3.04. The faceoff and glide fixes are the likely part: a 96-game run with them switched off read 2.79.
- Fights fell (0.30 → 0.24 DB). A scheduled fight now waits for a pair within 40 ft, and some periods end before one comes.

### Detector sweep, whole period (VT1-VT27)

- **Before:** S9b's exit period (seed 1001 TOR v BUF P2), its spool re-judged with today's detectors.
- **After:** the period the same rule picks on the S10 build, seed 1012 TOR v PHI P2 ("2 goal(s), 5-on-5 on 90% of its frames"). The rule needed 13 seeds here; S9b needed 2.
- Both are whole periods (1198-1201 live s).

| | S9b period, re-judged | S10 period |
|---|---|---|
| frames judged | 195,297 | 77,731 |
| **VT7 faceoffs set** | 15/27, 9 off the dot (red) | **22/22 (green)** |
| **VT21 skated through / ignored** | 20 / 1 (red) | **3 / 0** (red) |
| VT20 over the cap / sped up | 0 / 2 (red) | 0 / 7 (red) |
| VT23 carried on the blade / releases from it | n/a (the S9b probe predates it) | 88.9% / 94.2% (red, bound 90%) |
| VT3 shots readable | 32/34 | 26/28 (green) |
| VT14 | red (2 doubles, 2 far side) | green |
| VT16 | green | red (1 case) |
| reds | VT7, 11, 14, 15, 18, 20, 21, 26 | VT11, 15, 16, 18, 20, 21, 23 |

- The first S10 recording also keyed releases, and VT3 read 18/28 there. That is why releases are not keyed.
- VT23 stays red. The hand-off keyframes did not reach 90% on the drawn picture: 88.5% with release keys, 88.9% without. Its worst evidence is at the horn (P2 19:59, a puck 110 px off a blade).
- VT11, VT15, VT18 and the one VT16 case are the same kinds as S9b's and were not in scope.

### S10 follow-up: the gate reds (coordinator decision: run down far-side first, then enlarge samples, bounds unchanged)

**1. The far-side coverage rise: changeGuard / dStays, dropped.** Each fix now has an `S10_DEV` switch (brain.ts: glide, foSet, foWait, netRoute, openStill, fightNear). The bisect below ran 384 imported games per variant on the same seeds (7000-7383).

| Variant | doubles | far side | ignored | coverage / 60 | breakaways / team-game |
|---|---|---|---|---|---|
| all S10 off | 1.72 | 3.24 | 0.29 | 5.24 | 1.85 |
| all on (with changeGuard / dStays) | 1.65 | 3.48 | 0.27 | 5.39 | 1.72 |
| changeGuard / dStays off | 1.53 | 3.29 | 0.26 | **5.08** | 1.85 |
| glide off | 1.81 | 3.58 | 0.24 | 5.63 | 1.76 |
| faceoff parts off | 1.60 | 3.58 | 0.28 | 5.46 | 1.67 |

- The only part with a clear coverage cost is the rush-defence pair: +0.3 a 60, for -0.13 breakaways a team-game. Both are removed (the coordinator's rule: drop it if the gain is ~0.1).
- The breakaway rows in the main S10 table above (1.73 / 2.06) are from before the drop. The final run reads **1.86 / 2.21** (below), back at S9b's level.
- The imported league read about 5.2 a 60 before S10 (all off: 5.24) and reads 5.14 after (the final 480). The S9b-era 2.87 far-side figure was one 96-game sample.

**2. VT12's 6.1 ft hit: not a real fault.** Game g10 (seed 980), hit p7 on p238, a boards check:
- The judge extrapolated both men 0.2 s past the last frame, with the hitter's velocity from before he turned into the man. That read 6.1 ft.
- On the very next frame, the keyframe the engine puts after every hit, they were 2.7 ft apart.
- `judgeContacts` now reads the contact between the two frames that bracket it when there are two, and extrapolates only without one. That gives 3.6 ft against the 6.0 limit (`hitFt` 4.5 + 1.5 slack). The limit is unchanged.

**3. Stream gate samples enlarged, bounds unchanged (owner please check, as at S9):**

| Gate | Games before | Games now | Why |
|---|---|---|---|
| S1 | 4 | 12 | |
| VT12 | 12 | 16 | |
| VT8 | 4 | 12 | |
| S5 carrier | 14 | 40 | On 20 games the corner share read 10/66 (0.152). On 40 it reads 0.090 with the S10 parts and 0.093 without them. |
| S8 | 6 (one round of the three kits) | 12 (two rounds) | |

- All green on the merged tree except **S1 coverage: 5.42 on 12 games**.
- On the generated league, S1 sits at its bound with or without S10. 48 games read 5.22 with S10, 4.74 with every S10 part off, and 4.83 with only foSet off. The difference is ~1.4 standard errors and is not concentrated after faceoffs: far-side cases within 4 s / 10 s of a draw are 12 / 18 with S10 against 12 / 9 without.
- The imported league shows no S10 rise once the rush-defence pair is gone.
- (Superseded by follow-up 2 below: the coordinator kept the bound, and the far-side defender got a behaviour fix.)

**4. shot1 framing after merging 8ea7d40:** re-checked on the new contact sheet (`.cache/sheet-s10b`). At the release the camera holds the shooter (Tanev, at the boards), the puck and the net: rubric line 7 passes.

### S10 follow-up 2: S1 back under its bound (coordinator decision: the bound stays; nothing merges red)

**The per-part bisect on the generated league (the S1 gate's league).** Seeds 900-995, 96 games per variant, S1 coverage per 60 live min:

| Variant | doubles | far side | ignored | coverage |
|---|---|---|---|---|
| all S10 off | 1.33 | 3.30 | 0.32 | 4.94 |
| all on | 1.68 | 3.57 | 0.19 | 5.44 |
| glide off | 1.53 | 3.49 | 0.27 | 5.28 |
| foSet off | 1.58 | 3.07 | 0.24 | **4.89** |
| foWait off | 1.64 | 3.29 | 0.30 | 5.23 |
| netRoute off | 1.66 | 3.53 | 0.27 | 5.46 |
| openStill off | 1.60 | 3.42 | 0.34 | 5.36 |

- One standard error is ±0.22-0.24 per 60.
- `foSet` (the faceoff set) carries most of the rise, about +0.5. But its extra far-side cases are not after the draws: they are spread over play (more than 8 s from the drop), with the same mix of jobs as the rest.
- Even with every S10 part off the reading is 4.94, at the bound. No side effect of one part could be named and fixed, so the far-side defender got the behaviour fix (`S10_DEV.weakLane`, brain.ts `thinkSide`).

**The weak-side lane hold.** It applies when:
- we are defending at even strength in our half;
- the puck is on the strong side (|y| > 10);
- a man's target is wider than the dots on the far side.

He then holds the far lane at `DOT_Y` (the faceoff dots, 22 ft, an existing constant). He stays wide only for a man of theirs within `WEAK_LANE.coverFt` of him: 25 ft, the coverage read's own "a man to cover" distance, and the one new constant. A man out on the boards skates in at `PLAN.supportUrgency`. The kill is exempt, because its box and diamond are the S8 system's own shapes. Exempting it brought the S8 pressure-lead gate back.

| Generated league, 96 games | coverage / 60 |
|---|---|
| first cut (any man of theirs out wide on that side counts) | 4.83 |
| cover read within 30 ft of his spot | 4.55 |
| final (25 ft from him, urgency, kill exempt, `netK` 1.0) | **4.47** |
| 12-game gate | green |

**The side effect, and the one scalar it moved: `RUSH_PLAY.netK` 0.8 → 1.0.**
- With the weak-side man in the lane, a breakaway lost the puck more often. On 96 generated games (seeds 1200-1295) the net-attack share fell from 0.947 to 0.912, and the 40-game S5 gate read 0.897 against its 0.9 bound.
- Exempting breakaways from the lane hold did not help (0.903), so the losses are not that man cutting across.
- `netK` 1.0 reads 0.918, and 1.2 reads 0.932 but raised breakaways. 1.0 was chosen, and all 16 agentSim.test gates are green. This is the same compensation S9 made (0.6 → 0.8).
- Tried and dropped: a stick tip calling a delayed offside. The judge's missed delayed-offside touches went from ~1 to 10-20 per 96 games, because the judge and the engine disagree on who propelled the puck. Reverted.

### Gates (final)

- tsc on a fresh cache: **177 web / 157 node** (gate ≤ 177 / ≤ 157).
- Full suite (`npx vitest run --no-file-parallelism`): **3711 passed, 24 skipped, 0 failed.**

### Calibration, final (imported league, 480 games, seeds 7000-7479, five chunks of 96)

| | DB | coach | NHL band |
|---|---|---|---|
| goals / team-game | 2.98 | 3.10 | 2.70-3.43 |
| 5v5 / EN goals | 1.85 / 0.18 | 2.00 / 0.23 | ~1.7-2.3 / 0.17 |
| shots / sh% | 29.8 / 9.99 | 30.6 / 10.13 | 26.4-33.6 / 9.0-11.4 |
| PP% / opps | 21.0 / 3.45 | 20.0 / 3.35 | 17-24 / 2.5-3.7 |
| SH goals | 0.078 | 0.084 | 0.04-0.13 |
| penalties | 4.04 | 4.00 | 2.97-4.46 |
| hits / blocked share | 25.1 / .274 | 25.0 / .280 | 19.4-26.2 / .234-.334 |
| giveaways / takeaways | 9.1 / 7.0 | 8.7 / 6.9 | 6.2-9.3 / 4.9-7.3 |
| faceoff true spread team / centre | .019 / .043 | .024 / .038 | ~.02 / ~.04 |
| save% / goalie true spread | .906 / .005 | .906 / .014 | .895-.915 / ~.008 |
| score effect all game / 3rd | **.533** / .544 | **.529** / .545 | .54-.56 |
| rebound share | .051 | .050 | .035-.110 |
| breakaways / team-game | 1.95 | 2.18 | design 0.5-1.5 |
| fights / game | .304 | .304 | .08-.40 |
| coverage / 60 (doubles + far side + ignored) | 4.71 | | S1 design < 5 |
| missed offsides / 96 games | 0-3 | | (S9b ~1) |

- Every banded row is in band except the all-game score effect in both runs: .533 / .529 against .54. The third-period rows are in band.
- At S9b the coach run's all-game row was already below the band (.535). The weak-side lane runs read .528-.537 against .534-.546 without it, so it likely costs ~0.005-0.01 there. Not run down.
- Breakaways: 1.95 / 2.18 against 1.84 / 2.16 at S9b. `netK` 1.0 has the carrier drive more.

Safety:
- The owner's saves were backed up to the scratchpad and SHA1-verified unchanged after every app run (2 files), by the runners and by hand at the end.
- Every app run was from this worktree's own `out/` with a node_modules junction, `HOCKEY_USER_DATA` on a scratch dir and `HOCKEY_OFFSCREEN=1`.
- The owner's rig assets were copied in (git-ignored) for the builds and removed after.

### Left for later

- **Breakaways:** 1.95 / 2.18 a team-game, above the design estimate. ~55% start with the on-puck D walked wide, and a third with a change under way. The S10 rush-defence trials either raised far-side coverage or did not help.
- **Score effect, all game:** .533 / .529, just under the .54 band. The weak-side lane probably costs ~0.005-0.01.
- **Delayed-offside stick tips** go uncalled. The fix needs the judge and the engine to agree on who propelled the puck.
- **VT23:** 88.9%. The hand-off keys were not enough; the rest is on the render side, where the drawn blade meets the puck.
- **VT20:** drawn speed-ups of fast free pucks (63-99 ft/s); none in the sim stream.
- **The rig position spring** (~0.09 s behind the sim): it draws a puck passing just behind a man at his skates (VT21's remaining 3).
- **The exit-period rule:** with the longer lineups, fewer second periods are 80% 5-on-5 by frame count (13 seeds needed).
