# Physics hits, falls and fights (3D)

State as of 2026-12-05. Branch `worktree-agent-a7fe81d009abf0710` (not merged).

## Approach

Rapier (`@dimforge/rapier3d-compat` 0.12.0, Apache-2.0, WASM inlined, no native or postinstall
code) was already a dependency and already ran a "powered" ragdoll that only bent the bones of the
hit clip by at most a foot. The fall itself was still the `hit_fall` clip (a stiff V-sit: the
owner's "too cartoony"). The change: on a knockdown the ragdoll now owns the WHOLE body (an active
ragdoll in free fall), and hands it back to the `getup` clip. No new dependency.

Code: `src/render3d/hitPhysics.ts` (the ragdoll), `src/render3d/fightPhysics.ts` (fight blows to
impacts), `src/render3d/fightChoreo.ts` (`FightStager.onBlow`), `src/render3d/choreo.ts`
(`HitLanded.face`), tests in `hitPhysics.test.ts` and `fightPhysics.test.ts`.

## How a knockdown works

- 12 rigid bodies (capsules) on the 22-bone skeleton; knees and elbows are hinge joints with limits
  (they only fold the natural way), every other joint is a ball joint with a soft cone limit from
  the pose he was hit in, a little muscle tone, and joint damping. Shins meet the torso and each
  other; arms meet the environment only (the hands start on the stick, inside the body's capsules).
- The impact kicks the torso along the sim's push (feet barely), turned and lifted a little by a
  seed hashed from who was hit and where: every hit falls differently.
- The body lives in the sim man's frame: the rig root is never moved, the bodies are carried by the
  root's own motion (he slides where the sim slides him), and a 3 ft tether keeps the hips near the
  animation's hips.
- Once he is down the physics tells the choreographer which way his head lies and the get-up is
  turned to it through the renderer's facing spring (no spin on the ice at the hand-back); the
  sim's facing takes him back once he is up.
- For the last 0.5 s before the get-up, motors pull him toward the clip's pose (he gathers
  himself; the legs follow at a third of the strength), then a 0.3 s blend hands back exactly.
- The stick leaves his hands as its own rigid body and slides on the ice; it blends back to his
  hands with the get-up (visible as the stick sliding back to him over about 0.3 s).
- A slab stands in for the boards for any hit within 8 ft of them; the hitter is a moving pillar
  the body cannot fall through (sized so it never starts inside him). A last guard lifts the drawn
  hips if any joint is under the ice and pushes them in if any joint is past the boards line.
- Fixed 60 Hz physics step on game time, drawn by interpolating the last two steps; a fresh world
  per ragdoll; at most 2 ragdolls. A seek, a rig handed to another player, or a hidden rig drops it.
- The drawn core bones (hips, spine, chest, head) never turn faster than 11.5 rad/s while a
  ragdoll owns them (the motion probe's pop line is 12).

Stays-up hits, stumbles and pins keep the old powered mode (same behaviour, on the new joints).

## Fights

`FightStager.onBlow` fires when a landed punch's `fight_hit_react` or the `hit_fall` of the man who
goes down is played. A punch is a powered impact on the head (head 1.0, chest 0.4, spine 0.15 of the
kick, 0.38 s); the knockdown is the same free fall as a hit, with the same turned get-up. A man
already falling ignores punches. Dropped gloves and sticks in a fight are still the static props of
`fightProps`.

## Measured (harness, owner model, fixed 60 fps clock, `hit-probe.mjs`)

Knockdown hits, seeds 5 and 4 (7 events: battle, open ice, boards):

| | before (clip + 1 ft wobble) | now |
|---|---|---|
| frames with a joint under the ice while the ragdoll runs | 19 to 44 per hit | 0 (worst -0.02 ft) |
| frames with a joint past the boards line | 0 to 58 per hit | 0 |
| rig root off the sim's man when the reaction ends | 0 to 0.06 ft | 0 to 0.08 ft |
| same hit twice, fresh page, identical frames: worst joint difference | n/a | 0.0000 ft (all 4 of seed 5) |
| same hit with +-4 ms frame-time noise (seed 5, 2 hits) | n/a | 0.28 ft (the pose BEFORE the hit already differs 0.2 ft) |
| same, seed 4 (3 hits) | n/a | 0.28 ft, 0.83 ft, 4.9 ft (a boards knockdown fell another way) |

Determinism, plainly: the physics is exact for identical input (unit test: bit-equal; 30 fps vs
60 fps within 0.05 ft). In the live renderer the pose a hit starts from depends on frame timing
(springs, stride phase; a seek does not reset them), so a replay usually falls the same way to
within a foot, but a chaotic one (a fall against the boards and the hitter) can come out
different. Not solved.

Pins (6 of seed 5): no joint past the boards.

Cost, in the page, two bodies simulating at once, 2400 frames: two knockdowns 0.24 to 0.33 ms a
frame, two powered 0.17 ms a frame (budget: 1 ms). Starting a ragdoll: 0.2 to 1 ms once.
`motion-probe` over a 14 s window holding a knockdown (seed 5, 603 s): frame p95 12.6 ms (the
page's usual figure), core-bone pops 14 before the drawn-rate cap, 4 to 11 after it (0.023 to
0.065 a rig-second; gate 0.05), yaw twitch 0.014 to 0.063 (gate 0.1), no root speed spike. Later
runs read p95 16.5 to 20.8 ms, but so did a window with no hit in it: the machine was busy, so
those say nothing about the physics.

Gates: fresh-cache tsc 177 web / 157 node (at the ceilings, none in these files);
`vitest run --no-file-parallelism src/render3d`: 365 pass, 1 skipped (9 new tests).

## Looked at (film strips, close camera, owner model unless said)

- Open-ice and battle knockdowns (seed 5 #0, #1, #3; seed 4): reads as a real fall: buckles or is
  spun, goes over onto his back, an arm flung out, lies about 0.7 s, sits up into the get-up. The
  stick lies on the ice beside him.
- Knockdown on the boards (seed 5 #2): goes down face first at the foot of the wall, inside it.
  The hitter stands over him and their legs overlap for about half a second (rubric 9: soft fail).
- Fight (seed 7): a heavy punch rocks the head and torso back and they recover in about 0.3 s; the
  last punch puts him on his back, arms out; he sits up the way he lies. The linesmen and the
  other fighter then stand on his legs (the fight's own staging; rubric 9: soft fail).
- Default (Blender) skater: works; lies flatter and stiffer than the owner model.
- Rubric lines this touches: 8 (teleport or snap) pass on the strips; 9 (clipping) pass for ice and
  boards, soft fail for the other man as above; 14 (bent limbs) pass on the strips looked at.

Where to look in the viewer (seed 5): `?viewer=1&model=owner&engine=agent&seed=5&t=0.144`
(also 0.334, 0.910 on the boards, 0.984); the fight that ends in a knockdown is seed 7, about
735 s in.

## Not verified

- Anything at the default broadcast camera beyond "a man is down": the players are too small on
  the sheet to judge the fall there.
- No video was recorded (`record.mjs`); every judgement is from stepped frames, so timing and
  weight in motion are unseen.
- `arm-probe` and `clip-through` were not re-run.
- Pins and stays-up hits: two strips looked unchanged; no numbers beyond no boards penetration.
- Displays above 60 Hz (the 60 Hz step is interpolated; not looked at).
- The classic (non-agent) engine's hits, and a rewind in the middle of a fall in the live viewer
  (the unit test covers the reset; the viewer was not driven).

## Hooks in shared files (all marked `PHYSICS-HITS hook`)

`src/render3d/rink3dRenderer.ts`, three lines:
1. import: `import { applyFightBlow } from './fightPhysics'`
2. in `hitLanded`, inside the `phys.begin(...)` object:
   `other: (h.hitter as unknown as PlayerPose | null)?.rig ?? null, onGather: h.face,`
3. after `new FightStager(...)`:
   `this.fightStager.onBlow = (b) => void applyFightBlow(this.hitPhys, (id) => ..., b, this.choreo?.clock ?? 0)`

Nothing else in the shared list was touched. (`faceOverride` on the pose is read by the renderer's
existing facing code; no change there.)

## Tool

`R3D_PORT=<port> node scripts/dev/render3d-harness/hit-probe.mjs <outDir> --seed=5 --kind=knockdown|pinned|boards|open|fight`
(`--repeat=2` reloads the page and compares joints; `--jitter=4` adds frame-time noise;
`--tau=<s>` films a moment of a fight; `--shots=0` numbers only; `--pre` may be negative to start
late). Tile with `strip-tile.py <outDir> ev=<kind>`. Seed 3 has no knockdowns; seed 5 has 4 and a
fight, seed 4 has 3, seed 7 a fight that ends in a knockdown.

## Next

1. Record the reel on the owner model and judge it in motion and at the broadcast camera; re-run
   arm-probe and clip-through.
2. The other man standing in the fallen one (hitter on board knockdowns, linesmen in fights): step
   the hitter back in his follow-through, and hold the linesmen off until he is up.
3. Replays that always match: start the ragdoll from a pose sampled at the event's own time
   (not the frame's), and make dropped gloves and sticks in a fight rigid bodies.

## Reading from the broadcast camera (2026-12-14)

`src/render3d/hitBody.ts`, switch `Rink3dRenderer.hitBody` (harness `?hits=old` = the checks before). What was weak, measured on 89 hits
(seeds 3 and 5, owner model, `hit-meter.mjs`: each hit played against the same seconds with no reaction at all): the ~70% of men who stay on
their feet. Their head went 104-122 degrees off the push (chance is 90), because the reaction clip rocks one way whatever side the hit is from
and the push was read off two drawn men turning round each other in that frame; and the hitter's trunk was through his man's.

- `HitEvent.push` (additive, agent engine): the engine's own contact line, hitter to man hit. The ragdoll, the clip choice and the bend use it.
- The man hit is drawn where the engine has him, the hitter `apartFt` behind him along the push (he was drawn on "his own side" of the
  victim's own position, i.e. anywhere), and the hitter's hips see to the last of the gap (`meetShift`, chest to chest 1.2 ft).
- The hitter sinks before contact and comes up through it; the man hit who stays up is thrown along the push by the force, over planted
  skates (`bendRig` on `braceRig`), less what the glass leaves and never folded past `foldMax`. His reaction clip plays at 0.4-0.5 weight
  (its arms and feet). Knockdowns are still the ragdoll's.

| all 89 hits, p50 | old | new |
|---|---|---|
| hitter's hips down before contact | 0.32 ft | 0.71 ft |
| chest to chest at contact | 0.59 ft (inside each other) | 1.23 ft |
| frames with trunks > 0.15 ft into each other | 5.7 a hit | 3.4 |
| root speed step, p50 / p90 | 6.9 / 9.4 ft/s | 4.7 / 6.7 ft/s |
| stays up: head off the push's line | 122 deg | 27 deg |
| stays up: head along the push (force > 0.3) | -0.49 ft (0.38) | 0.78 ft (1.50) |

Still weak: pins (60 deg off the push: the clip turns him to the glass, and one man still hangs over the dasher line in a corner); knockdown
trunks overlap as often as before (5.5 frames); force barely separates hits under 0.3.

Tools: `hit-meter.mjs` (numbers, `--modes=old,new`; `--strip` for frames, `--ev=scrum` for scrums), `hit-strip.py` (tiles them).

## A man hurt (2026-12-15)

The agent engine's `injury` event (`src/engine/agent/injury.ts`, `InjuryEvent` in events.ts), drawn by `src/render3d/injuryScene.ts`.

- **Engine.** The plan is unchanged (`shared/inGameInjury.ts`: about 1 game in 5, which bench, from which second). From that second the first
  fitting thing that happens to a man of that side on the ice hurts him: a hit, a blocked shot, a lost tangle, weighted by fragility. After
  600 s without one he pulls up on his own. He stays down (`act: 'down'`), the whistle goes when his side has the puck, after 2.5 s when
  serious, at 14 s at the latest, and the draw waits until he is through the bench door. Serious: two team-mates at his sides. Draws come from the
  plan's own rng, so a game without an injury is byte-identical. Skaters only: there is no backup goalie path in the agent engine.
- **Fights.** `FightEvent.injured` also emits an `injury` (cause `fight`): he is taken to his bench, not the box.
- **Drawn.** Ragdoll fall held until `riseS` (`ActionLayer.play` takes `hold` and `nextSpeed`), slow get-up, then bent over (`braceRig`). The man
  nearest leans over him; helpers are drawn in under his arms with a glove on his back. The broadcast stays on him, no cuts, no replay. No
  trainer figure: the team-mate stands in. A seek into the scene shows the fall clip's last pose, not the ragdoll's.
- **Falls near the boards.** The wall now stands for any knockdown within 16 ft (it was 8: a man hit 9 ft off came to rest in the seats), and
  a man who stays down goes slack.
- **Elsewhere.** Lower-third, booth lines and feed line from `engine/story/injuryWords.ts`; the career's injury reads the event (`injureNow(...,
  cause)`: same games-out draw, a diagnosis that fits what was seen) and the mail says how it happened.

Tools: `injury.measure.test.ts` (rate, causes, timing), `injury-strip.mjs`.

## Impact by speed (2026-12-22, owner: "ya i want the hits to really look like a true impact")

- `speedHits()` reads each man's own speed along the push, 0.55 to 0.15 s before contact, onto the `HitBeat` (`vBy`, `vOn`). `closingOf` = the two
  together: head on adds, chasing a man down takes off.
- The hitter feels it (`joltOf`): hips stopped, trunk whips on, then knocked back off his man. Nothing for a glide or a battle. His old drive on through fades with it.
- The man hit: reacts sooner the harder the hit; a man hit from behind is already bent, so what his trunk cannot take becomes a lurch (hips on, knees
  giving). A knockdown is thrown by the closing speed (`throwOf`, 0.7 to 1.35 of the old fall).
- `check_boards`, `hit_stumble*` and `pinned_boards` are body only: with the clip's own arms the stick stood up beside the man, held by nobody.
- Snow off the skates by the same numbers. No camera shake.
- `hit-meter.mjs` "force against the head's travel" is NOT to be trusted for men who stay up: its no-reaction control run drifts (3 ft on a 0.07 hit). Use tiltDeg and the film.

Seed 5, before / after: jank 11.77 / 11.56, forearm through torso 0.34% / 0.17%, stick through torso 0.72% / 0.84%.

## The moment of contact, and fouls (2026-12-25)

- **The man hit flashed into another pose for one picture.** The physics started from the clip's pose, not from the one he was drawn in. The bodies, the hips, the
  hands and the stick now start from the drawn pose (`rd.from`) and go over to the clip while the blow has him.
- **The hitter was shot at his man (40 ft/s).** The contact pull (`contactAt`) starts earlier and is held to a skater's speed, about 30 ft/s.
- **The stick whipped round him in mid stagger.** It turned with the nearest glove, then was refitted to the line between two gloves that had come together. It now
  hangs from the top glove and points the way he held it; `fitHeldStick` counts for nothing while the physics has his arms (`HitPhysics.share`).
- **A badly hurt man's stick** falls from where he held it, in its own colour.
- **Fouls.** `PenaltyEvent.fouled` = when and where the foul was (the call comes later). `FOUL_LOOK` (choreo.ts) makes a push on the man fouled by kind: hauled back by a
  hook or a hold, knocked on by a cross-check, head back from a high stick. No contact pull: the offender only pokes.

All hits of two games, before / now:

| | seed 21 | seed 58 |
|---|---|---|
| hits with a one-picture pose (a joint .5 ft away and back within 4 pictures) | 3 of 26 / 0 of 31 | 8 of 41 / 2 of 41 |
| the largest of them | 3.27 / .48 ft | 1.80 / .69 ft |
| the hitter's top speed, half of the hits above | 40.0 / 28.8 ft/s | 40.0 / 30.3 ft/s |

- **A foul costs him something in the play too** (`FOUL_COST`, constraints.ts; `pays` in agentSim.ts): held up for .4 to .8 s with no say in where he goes, and off the
  puck when a stick took it (not for a hook or a hold). Only on a delayed call and never on top of a hit; no random draws; `FOUL_COST.on` turns it off.
- **A touch is not control** (`DELAYED_CALL.controlS`, 0.35 s). A foul was sometimes whistled in the same instant (2 in 32 games, with the cost off too): the hitter had picked the
  loose puck up 0 to 0.05 s before, on his way into the hit. And after a foul his side often had it a quarter second later. Now it is whistled at once only if they had the puck that
  long before the foul, and not sooner than that after it.
- 60 games on new seeds (810030 to 810089), neither / both: goals a team 2.98 / 2.93 (+/-.3), shots 31.8 / 31.5, save % .913 / .912, penalties 4.21 / 4.22, delayed calls a game
  6.73 / 6.82: inside the noise.
- **Tall on short** (2026-12-27): six hits looked at close, up to 16 cm apart (179 and 195 cm): shoulder meets shoulder or chest, nobody goes through anybody. Nothing changed. Not seen:
  the very ends, 173 against 206.

Still weak: a few hitters come in at 35 to 44 ft/s (the play has them far apart a moment before). From the main camera a high stick or a hook is small.

Tool: `hit-hand.mjs` (these numbers; `--at=<s> --film=<prefix>` for stills, `--fouls=1` for stick fouls, `--trace=a,b` for what each drawing step does to the stick). A
man who drops his stick reads as a jump there: the held one is hidden.
