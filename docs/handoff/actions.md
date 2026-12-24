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
