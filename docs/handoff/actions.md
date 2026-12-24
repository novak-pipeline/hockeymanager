# Handoff: puck actions and celebrations (team job 3)

Files: `src/render3d/pointCelly.ts`, `goalGather.ts`, `swingPose.ts` / `swingRig.ts`, `animCatalog.ts`, `choreo.ts`.

## The choice

**What EA and the NHL show.** A shot is one whole-body shape after another: weight on the back skate with the hands behind the
hip, then the whole man over the front skate with the stick held out at the target. The held finish is what reads at 120 px.
A carried puck crosses the body, and the hands, the head and the shoulders go with it.

**Why ours cannot.** A shot is an upper-body clip over skating legs, then blended, leaned, gripped and foot-locked by later
layers. Every layer pulls toward the mean, so load and finish both shrink. Two men with the same clip look the same.

**Three ways to rebuild.**
1. More Blender clips on the old layers: the same averaging, and every clip means a glb rebuild.
2. Bought or captured clips: none for sale that fit, ours looked bad on the rig (20 Dec).
3. **Keyed whole-body poses in TypeScript, written last (chosen).** `swingPose.ts` already does this for the slap shot: a table of
   what the hips, trunk, head, skates and stick do, timed from the release, solved onto the rig after everything else. The blade
   is pinned to the sim's puck at contact, sizes and aim are parameters, and a variant is another table.

Agreed with job 2 (skating core): `pose.swingW` counts as a full-body clip. The core's share is `1 - swingW`, `keyRig` stays the
last writer, and `swingW` must be continuous. Their `BodyAsk` gets `hips`, a signed `kick`, and `args { strength, variant, aim }`.

## The point (done, back in the pool for assisted goals only)

- The scorer looks at the passer, his chest follows, then a gloved index finger with two short jabs. The passer skates round in
  front of him, answers with his stick up or a finger back, and comes in.
- Never a salute: the upper arm hangs at the ribs, only the forearm points. `POINT.open` caps the elbow and `POINT.under` keeps the
  glove below the shoulder. `pointCelly.test.ts` holds both. The old clip's free arm is held down at load (`tamePoint`).
- If the passer is far round, the man turns skates and all (`POINT.round`, `POINT.spin`).
- The finger is `FollowSkeleton.finger`, so it only shows on the bought man.
- Check: `R3D_PORT=5203 node scripts/dev/render3d-harness/point-shots.mjs <dir> --goal=0`, then `tile.py`. It also prints the numbers.

He also jabs the finger three times, nods, and drops the arm as the passer gets there. There is no shout: no jaw work was done.

## Stickhandling (first step)

`stickhandle.ts`: the blade is told 0.13 s early (`HANDLE.leadS`, the lag measured in the arms), each player has wide, plain or quick
hands (`handsOf`), and the puck rides the blade while he handles it. `handle-probe.mjs` measures it. Weak: he handles it in under half
of his carry time, and the blade is still up to 2.6 ft off the puck (p95). At the wide camera it hardly
reads (looked at 24 Dec): the sweep is held inside VT17's 1 ft of the sim's puck, so a wider one needs the engine to move the puck, not tuning here.

## Shots (on: wrist, snap, one-timer; off: backhand)

- `shotMoves.ts`: one table per move, same format as the slap shot, plus `at` (the blade's path on the ice, off the release spot).
  Three wrist, three snap, two one-timers. A man has a favourite (55%) and the pick is the same on every replay.
- The blade stays on the ice and the puck on the blade through the load. That took four things in `swingRig.ts`, all under `level`: his
  own blade and top hand are moved onto the keyed ones (`from`), never two stick angles averaged; the draw-back swings wide of the
  skates (`WIDE_FT`); the top hand keeps its height; and the last word is the ice, not the low hand (`shaftThroughPalms` `down`).
- A shot with a planned move gets no last-inches nudge and one lead rule from the start (`swingOf`). With both rules he jumped
  a third of a foot in one frame as the move began.
- Compare: `?shots=0` is the old way, `?move=snap_kick` forces one move on every shot (not slap or the knee one-timer).
- Weak: the forearm still cuts the trunk just before a snap's release (up to 12% of frames, old way 0).
- Backhands (`back_sweep`, `back_roof`) are written but off: the stick changes sides in the load and the roof's gloves cover his
  face. Seed 3 has no backhand to judge them on; find a seed that has.
- To do: tips and jams still play the old clips.
