# The shootout, played out (Max said yes, 2026-12-29)

Max: "also do we have shootouts in the 3d engine?", then "yes" to building one. Not started; begins when the dekes on exposed
defenders are in (it shares their moves).

## Today
`shootout()` in `src/engine/full/fullSim.ts` (both watched engines) and in `quickSim.ts` rolls each try with
`shootoutGoalChance` (`src/engine/shared/shootout.ts`) and emits one nominal goal at the exact centre of the ice;
`isShootoutDecider` keeps it off everybody's line. No try is in the stream, so nothing can be shown.

## To build
1. **Same odds.** The chance of a try stays `shootoutGoalChance`; the roll comes first and the picture plays it out. Wins must not move
   (compare the winners over many seeds before and after). The quick sim stays as it is.
2. **Engine (watched games).** One man alone from the centre dot, the other side's goalie on his line then out to meet him. Shot or deke by
   the man's own tools and side; goalie bites, holds or pokes by his. Frames plus additive events (a try: shooter, goalie, round, made, how).
   The nominal decider goal stays last, so every reader of old streams keeps working.
3. **Rules.** Three rounds, stop as soon as it cannot be caught up, then sudden death by rounds. No man twice until all have shot. The goalie who is in
   the net at the end of overtime. No rebound, no goal from a second touch. IIHF games: five rounds (open point in WORK-QUEUE).
   No playoff game ever has one. League rules that switch the shootout off are respected.
4. **Who shoots.** The GM may set his order before the first try; the coach's order (best first) is the default and delegated
   GMs never see a gate. Ask once, not per round.
5. **Picture.** Teams on the bench, on their feet; the crowd up; score bug with a row of made and missed for each club; name plate with his season;
   cameras: behind the shooter, his eyes, from behind the net, one replay of the decider; the winners off the bench to their goalie.
   Must run in highlights without giving the result away, and be skippable.
6. **Stats.** Tries and goals of shooters, saves of goalies kept apart from season goals; box score and recap say who won it.

Checks: tries scored near a third, winners unchanged, no man twice, nothing after it is decided, 2D shows the same, saves and old replays
still open, frame time, muted film for Max.

## State, 29 December 15:10
Engine half done by Astra, read by Claude, on branch `astra-shootout` (not merged: its tests are still to be run again by us). Report and event
format: `K:/codex-lab/report-shootout.md`. `shootoutStart`, frames with `frame.shootout`, `shootoutEnd`, then the old nominal goal.
300 of 300 winners as before; tries scored 27% with made-up teams, 33% at the calibration ratings.
Left: use `moveOnGoalie` (src/engine/agent/deke.ts, the deke agent's) if it looks better than the staged moves; the GM's page for his order
(`Team.shootoutOrder` exists); tries and saves as own totals; the whole 3D picture; made and missed row on the score bug; five rounds for the IIHF.
