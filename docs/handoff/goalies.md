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
