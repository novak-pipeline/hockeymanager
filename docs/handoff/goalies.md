# Goalies (job 6)

## What is wrong (measured 24 December, 8 games, `goalie.measure.test.ts`; judge in `goalieJudge.ts`)

- **He stands outside his own posts.** Puck at a sharp angle: right place 21% of the time, outside the posts 82%. Puck behind the
  net: right place 42%. The engine puts him 5 ft out along the puck's line whatever the angle, so at a sharp angle that is 5 ft sideways.
- **He creeps.** 59% of the time he drifts at 0.4-3 ft/s with his skates still. Nothing on him explains the movement.
- **One pose.** A stance clip, a butterfly and one clip per limb, cross-faded over a root that slides. The save is played beside
  the puck, not at it; he is up again in half a second; between whistles he stands.

## Options

1. More clips on the same layers. A goalie clip carries its own footwork, and the sim's path never matches it: the slide stays.
2. Motion matching from footage: licence and patent trouble. Out.
3. **Chosen: a planner.** The whole stream is known before the picture starts, so his night is planned like a shot list. The sim's
   path is cut into *holds* (both skates planted in the world) and *pushes* (shuffle, T-push, C-cut, pivot, skating), each with a
   push foot that stays planted while the leg straightens. On top: a library of authored body shapes (stance, butterfly, pad kick,
   slide, post seal, half-up, cover, stretch) with the hand, pad or stick sent to the puck's real point at the real time. Limbs are
   solved from there. The pose is a pure function of the clock: no state, no pops, a seek or a replay gives the same frame.

EA does it with captured moves warped to a contact point; ours is the same idea with shapes we author ourselves.

Files: `src/render3d/goalie/` (`shapes.ts` the poses, `footwork.ts` holds and pushes, `night.ts` the plan, `goalieRig.ts` onto the bones).
Look at him: `scripts/dev/render3d-harness/goalie-cam.mjs` (`--list=1` for every save). `&goaliemotion=0` = the old goalie.

## Where it stands (round 1)

- **On the ice (`engine/agent/goalieSpot.ts`, `GOALIE_SPOT`)**: on the puck's line but never outside his posts; on the post from a
  sharp angle or with the puck behind him; further out on a rush; holds until the play has left his spot, then goes there in one push.
  The save happens a foot in front of him, across the shot's line, and the pad squares to the puck that arrives (without that, close
  shots glanced off too fast and the VT20 gate went red). `GOALIE_SPOT.on = false` = the old spots, for a comparison
  (`G_OLD=1` in the measure).
- **The picture (`render3d/goalie/`)**: see the files above. Hooks in `rink3dRenderer.ts`: `nightOf`, `poseNight`, `gloveHolds`, and the
  turn after a goal is now part of the plan (`reactTurnFrom`), so he steps round instead of spinning.
- **Authoring**: `goalie-gym.mjs` draws every shape from any side and says what a limb cannot reach. `NIGHT_LOG=<file>` with
  `night.test.ts` writes down everything he does in a game.

## Not done

- **Second attempts within 3 s are too high: 3.20 +/-0.19 a team against 2.67 +/-0.24 with the old spots; the number to hold is 2.7.**
  Realism ledger, 120 games each, same seeds, league 99 (`RL_SET=GOALIE_SPOT.on=0` = old spots). Save % .919 +/-.006 against
  .916 +/-.007, goals 2.82 against 2.92, shots 32.4 against 31.9: no clear change. Cause not found; steeper pads and more cover did
  not lower it on an earlier engine. First job of round 2.
- At the moment of the shot he is where he should be 75% of the time (70% with the old spots, 24 games each); the goal is 9 in 10.
  Tight in (58%) and zone play (69%) are the weak ones. Passes across are part of it, some of them rightly.
- After a goal he can glide about 4 ft back across on his knees with no push (seed 3, 1590.95 to 1591.35).
- Rush reads 86% against 98% with the old spots: he now comes further out, and the judge's band may be too narrow. Not looked into.
- VT12 went red once on an earlier engine: a failed deke starts a defender's poke without asking if he is in a tie-up
  (`agentSim.ts`, the `setAct(d.on, 'poke', ...)` after a read deke). Green now, but only because the games changed.
- He does not come out for a dumped puck or stop a rim. The poke check and the paddle down are not there.
- No captured or hand-keyed detail: fingers, the give of the trunk after a hard shot, the breath after a long shift.
