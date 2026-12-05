# Physics hits, falls and fights (3D)

State as of 2026-12-05 (stopped early on a usage limit; see "Not verified" and "Next").

## Approach

Rapier (`@dimforge/rapier3d-compat` 0.12.0, Apache-2.0, WASM inlined, no native or postinstall
code) was already a dependency and already ran a "powered" ragdoll that only bent the bones of the
hit clip by at most a foot. The fall itself was still the `hit_fall` clip (a stiff V-sit: the
owner's "too cartoony"). The change: on a knockdown the ragdoll now owns the WHOLE body (an active
ragdoll in free fall), and hands it back to the `getup` clip. No new dependency.

Code: `src/render3d/hitPhysics.ts` (the ragdoll), `src/render3d/fightPhysics.ts` (fight blows to
impacts), `src/render3d/fightChoreo.ts` (`FightStager.onBlow`), tests in `hitPhysics.test.ts`.

## How a knockdown works

- 12 rigid bodies (capsules) on the 22-bone skeleton; knees and elbows are hinge joints with limits
  (they only fold the natural way), every other joint is a ball joint with a soft cone limit from
  the pose he was hit in, a little muscle tone, and joint damping. Shins meet the torso and each
  other; arms meet the environment only.
- The impact kicks the torso along the sim's push (feet barely), turned and lifted a little by a
  seed hashed from who was hit and where: every hit falls differently, one hit always the same.
- The body lives in the sim man's frame: the rig root is never moved, the bodies are carried by the
  root's own motion (he slides where the sim slides him), and a 3 ft tether keeps the hips near the
  animation's hips.
- For the last 0.5 s before the get-up, motors pull him toward the clip's pose (he gathers
  himself), then a 0.3 s blend hands back to the clip exactly.
- The stick leaves his hands as its own rigid body and slides on the ice; it blends back to his
  hands with the get-up.
- A slab stands in for the boards for any hit within 8 ft of them; the hitter is a moving pillar
  the body cannot fall through. A last guard lifts the drawn hips if any joint is under the ice
  and pushes them in if any joint is past the boards line.
- Fixed 60 Hz physics step on game time, drawn by interpolating the last two steps; a fresh world
  per ragdoll; at most 2 ragdolls. A seek, a rig handed to another player, or a hidden rig drops it.

Stays-up hits, stumbles and pins keep the old powered mode (unchanged behaviour, same code path
with the new joints).

## Fights

`FightStager.onBlow` fires when a landed punch's `fight_hit_react` or the `hit_fall` of the man who
goes down is played. A punch is a powered impact on the head (head 1.0, chest 0.4, spine 0.15 of the
kick, 0.38 s); the knockdown is the same free fall as a hit. A man already falling ignores punches.
Dropped gloves and sticks in a fight are still the static props of `fightProps`.

## Measured (harness, owner model, fixed 60 fps clock, `hit-probe.mjs`)

Knockdown hits, seeds 5 and 4 (7 events: battle, open ice, boards):

| | before (clip + 1 ft wobble) | now |
|---|---|---|
| frames with a joint under the ice while the ragdoll runs | 19 to 44 per hit | 0 (worst -0.02 ft) |
| frames with a joint past the boards line | 0 to 58 per hit | 0 |
| rig root off the sim's man when the reaction ends | 0 to 0.06 ft | 0 to 0.06 ft |
| same hit twice, fresh page, fixed clock: worst joint difference | n/a | 0.0000 ft |
| same hit with +-4 ms frame-time noise | n/a | 0.28 ft (the pose BEFORE the hit already differs 0.2 ft) |

Cost, in the page, two bodies simulating at once, 2400 frames: two knockdowns 0.24 to 0.33 ms a
frame, two powered 0.17 ms a frame (budget: 1 ms). Starting a ragdoll: 0.2 to 1 ms once.
`motion-probe` frame p95 was NOT re-run.

Gates: fresh-cache tsc 177 web / 157 node (at the ceilings, none in these files);
`vitest run --no-file-parallelism src/render3d`: 362 pass, 1 skipped (6 new tests: lands on the ice
and hands back exactly, hinges, determinism incl. 30 fps vs 60 fps, rides with the sim, stays
inside the boards, punch / already falling).

## Looked at (film strips, close camera)

- Open-ice and battle knockdowns (seed 5 #0, #1, #3; seed 4): reads as a real fall: buckles, goes
  over onto his back, an arm flung out, lies, sits up into the get-up. Stick lies on the ice.
- Knockdown on the boards (seed 5 #2): goes down face first at the foot of the wall, inside it.
  The hitter stands over him and their legs overlap for about half a second (rubric 9: a soft fail).
- Fight knockdown (seed 7): thrown onto his back, spread out.
- Fight punch (seed 7, heavy, 14.46 s in): the torso rocks back and recovers.
- Default (Blender) skater: works; lies flatter and stiffer than the owner model.

## Not verified

- The head snap on a punch (the camera framed the torso only).
- Anything at the default broadcast camera beyond "a man is down": the players are too small on the
  sheet to judge the fall there.
- `motion-probe` (pops, frame p95), `arm-probe`, `clip-through` were not re-run after the change.
  The probe's own core-bone speed peaked 14 to 18 rad/s around knockdowns (it was 13 to 24 before).
- Pins and stays-up hits: two strips looked unchanged; no numbers beyond no boards penetration.
- No video was recorded (`record.mjs`); only stepped frames.
- Displays above 60 Hz (the 60 Hz step is interpolated; not looked at).
- The classic (non-agent) engine's hits.

## Hooks in shared files (all marked `PHYSICS-HITS hook`)

`src/render3d/rink3dRenderer.ts`, three lines:
1. import: `import { applyFightBlow } from './fightPhysics'`
2. in `hitLanded`, inside the `phys.begin(...)` object: `other: (h.hitter as unknown as PlayerPose | null)?.rig ?? null,`
3. after `new FightStager(...)`: `this.fightStager.onBlow = (b) => void applyFightBlow(this.hitPhys, ..., b)`

Nothing else in the shared list was touched.

## Tool

`R3D_PORT=<port> node scripts/dev/render3d-harness/hit-probe.mjs <outDir> --seed=5 --kind=knockdown|pinned|boards|open|fight`
(`--repeat=2` reloads the page and compares joints; `--jitter=4` adds frame-time noise;
`--tau=<s>` films a moment of a fight; `--shots=0` numbers only). Tile with `strip-tile.py <outDir> ev=<kind>`.
Seed 3 has no knockdowns; seed 5 has 4 and a fight, seed 7 a fight that ends in a knockdown.

## Next

1. Record the reel on the owner model and judge at the broadcast camera; re-run motion-probe,
   arm-probe and clip-through.
2. The hitter standing in the fallen man on board knockdowns: give the hitter's follow-through a
   step back, or let the fallen body's tether lean away from him.
3. Fight polish: verify the head snap, make dropped gloves and sticks rigid bodies, and a
   two-man tangle (both ragdolls in one world) for the fall at the end.
