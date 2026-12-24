# Truth of play (job 7): handoff

Numbers, sources and before/after: `docs/SHOT-REALISM.md`. Ledger: `src/engine/audit/realism.measure.test.ts`.

## Backwards shot
- Cause: a man's facing in the sim turned at up to 515 deg/s and reversed in one step, so a man being checked was "open to the
  net" for an instant of a spin and shot in it. 16 shots a game left within a quarter second of a turn over 90 degrees; now 0.
- `TURN` (`src/engine/agent/physics.ts`): 230-315 deg/s by agility, 30% less at top speed, and a turn has to be started and
  stopped (`Body.w` is the turning speed). `turnRate(b)` gives his rate; pass and shot waits read it.
- `FACE_PLAY.spin` (`brain.ts`): the net must be open now and `spinS` 0.15 s on.
- 3D view (`rink3dRenderer.ts`, the shot turn in `updatePose`): when his set is nearly behind him he turns the way round the sim
  does (`pose.shotWay`). Before, the short arc could go round his back.
- `shot-facing.mjs` now measures against the net he shot at and leaves tips out (a tip is timed at the point man's release).
  `shot-trace.mjs <seed> <play clock>` prints one shot. The harness takes `?set=TURN.on=0,FACE_PLAY.spin=0` for before/after.

- Scan, seeds 3-7, tips apart: drawn over 100 degrees off the net at the release, 6 of 522 before, **0 of 466** after. Widest cases fixed on the way: seed 7 at 1497.5, seed 3 at 4258.25, seed 6 at 3714.

## Coach systems (60 games a pair, equal talent; +/- about 18 points, so direction only)
Points / shots against the two-way coach: trap -10 / 4.7 fewer (was -12.8), shell +15 / 4.7 fewer (was -7.3). Trap v run-and-gun -18.
The passive coaches still take the fewest shots and are still out-chanced. **The shell may have gained**: 22 points on a noise of
about 20. Re-run at 180 games before the next balance change.

## For the goalie job
- League numbers to hold: save % .913 +/-.005, goals 2.99, shots 32.3, second attempts within 3 s 2.7, freezes 20.5 a game.
- Rebounds are `SECOND_SHOTS` in `agentSim.ts`. `freezeFt`: he smothers when an attacker is within 16 ft of the net.
  `padDeg` / `padCtrlDeg` / `maxDeg`: how far a pad steers it. If saves move, retune `AGENT_TUNING.finishK`, not these.
- The goalie's own facing (`g.hx/hy` near the end of `agentSim.ts`) is set directly and does NOT go through `TURN`.

## Open
- Attempts 66 (NHL 61), blocks 18.5 (17.4), hits 26.6 (22.5). `ZONE_PLAY.holdFt` / `holdLane` / `holdBase` / `holdK` are the levers.
- Blind passes, the open point man, men skating in circles: `src/engine/analysis/oddPlay.ts`, run with `oddPlay.measure.test.ts`.
- A man down brakes at 10 ft/s2 (`SLIDE_DRAG`, physics.ts).
- Tests moved, bounds unchanged: VT15 systems 4 -> 12 games a pair; shotSpot leaves out a shootout winner; tripFall looks
  through up to eight games for a fall.
