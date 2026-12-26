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

## Round 2 (engine half)

- **At the shot he is where he should be 87% of the time** (16 games on the final engine; tight in 82%, zone 85%, rush 77%, point 97%). Round 1
  read 74% over 24 games, before tips were left out of the count. He reads a pass to the man it is for (`GOALIE_READ.toMan`), leans while it is still on the passer's blade (`windK`), and
  pushes round the arc of his crease (`GOALIE_SPOT.round`). The judge now calls a shot a rush by the shooter's own speed, does not ask
  him to stand outside his posts to be deep enough, and leaves out tips (their `from` is the tip, the moment is the point man's release).
- **What beats a goalie in the right place: `goalieBeat.ts`.** The pass that just crossed him, his legs still pushing, bodies in front, a
  tip, tired legs, a shooter with room. They multiply the chance; a set goalie who sees it is as good as before (`GOALIE_PLAY.finishK`
  is .74 as it always was). The same for every goalie, so the spread by rating stays in the finish.
- **League, 240 games, league 99, `RL_FROM=900`, base 8c31d4d7:** goals 3.10 +/-.15 a team, save % .907 +/-.005, shots 31.6, PP 19.7%
  +/-1.6, second attempts 3.16 +/-.16, freezes 18.5. By goalie: worst third .898, middle .907, best .918. A man short, the pass across,
  the push and the screen count `shortK` more; that is what brought the PP up from 17.3%.
- **Dumped pucks: `goaliePuck.ts`.** One decision a puck (dump, or loose and going behind his net), by his puck handling; he stops it for
  his defenceman or sends it up the boards. He never falls on a puck he stopped himself (that alone was 5 freezes a game).
- `SECOND_SHOTS.freezeBase` .16 -> .175 (job 7's table) to keep freezes near 20.5.
- The "every goal says how" gate failed on two shootouts in 14 games; job 7 made it count them.
- `.cache/ledger3.sh`-style run: `RL=1 RL_FROM=900 RL_GAMES=40`; the ledger rows now carry each goalie's rating, shots and goals
  (`grH/saH/gaH`), `how:*` and `open:*`. `RL_SET=GOALIE_BEAT.on=0` switches the openings off.
- **The picture half, watched in play** (seed 3): after a goal he stays where he is and gets up slowly; the rim stop; saves close and wide.
  Fixed on the way: he skated out to a rim in his crouch (now `ROAM`, upright outside his posts); the puck vanished from his glove at the
  whistle and left its yellow ring on the ice (`goalieHas` / `gloveHolds` in the renderer); on a pad or chest save the puck now lies there until
  the glove comes down on it (`holds.seen`); the second save of a scramble takes hips and shoulders along.
- `goalie-cam.mjs --clip=three:494.4:2.5,wide:494.4:1.7,...` cuts cameras and moments into one silent video; `--acts=1` lists what he does.

- **Round 3** (game `--seed=11` has a stack at 3958.8 and scrambles at 1483.2 and 1567.2; jabs in game 9 at 2353.1 and 2618.2): the glove is open
  between knee and waist, elbow in (`SET`, `FLY`, `style.ts`); on a move he has read (`deke`, `success: false`) he jabs the stick at the puck, picture
  only; a stack is held for about a second, and he stays down if he is beaten in it.
- Find moments with `goalie-scan.mjs` (nothing drawn). It plays in Chrome on purpose: the same seed becomes another game under Node.
- `goalie-gym.mjs --try='{...}'` shows changed stances next to each other.

## Not done

- A read move ends with the man keeping the puck (the sim never knocks it off him in 14 games), so the jab always comes up short.
- Mask up at a whistle: the mask is part of the head mesh (job 1's `wholeGoalie.ts`).
- One-timers off passes of 30 ft and more are most of what is left of being late; some of that is right.
- No captured or hand-keyed detail: fingers, the give of the trunk after a hard shot, the breath after a long shift.

## The goalie's hands and his stiff pads

- The pads are slabs fixed to the shin, 1.24 ft above the knee (goaliePads.ts). The hands had been placed for pads that bent with the thigh, so a glove or blocker was in a pad in about 30% of a game (scripts/dev/render3d-harness/goalie-pads.mjs, over 5% of the hand's points inside); now 4%.
- `clearHands(shape)` (goalieRig.ts) moves a hand past the outer edge of its own pad. It runs once for every pose the night is planned from (`put` in night.ts) and for each goalie's own stance (style.ts), never on the moving man: done live it made the hands jerk four to five times as hard. A hand that meets the puck (`c` of 0.5 and more) is not moved.
- In the stance a hand goes out with its skate when he steps wider (`wider` in night.ts). It follows the step averaged over half a second (`DRIFT`): tied to the skate itself it took the kick of every push, his arm ran out of reach and his trunk and head jerked after it (jank meter 14.7 -> 33.5 on seed 3, in 32a104ab). Look at the HEAD too after a change to his hands.
- REST, COVER, PADDLE, POKE and the fold over a puck off his chest were posed again. In COVER and PADDLE his knees are drawn back so his arms go over the pads; the heel of the stick has to be about 2.6 ft from the hand or the paddle goes under the ice.
- goalie-gym.mjs shows the shapes as written, not cleared, and he looks lifted there: the shadow belongs to where he is in the game. In a game his skates are on the ice.

## A move that is cut short

`put()` in night.ts replaced a move cut short by another with a picture of the moment and gave it .001 s to get there, so the blocker turned over
in one frame (2465 ft/s2). The cut move now runs up to the cut (225). Test: "never turns his blocker over in one picture".

## Beaten (goalieReact.ts)

The Director shows him from 5.4 to 8.6 s or from 8.6 to 10.7 s after the goal. The reactions held one pose through the first and were over before
the second. Each is now a run of beats to 10.9 s (the net, the clock, the post, the bottle), with breath that calms and a slow shift of weight over
all of it. All of it is a function of the seconds since the goal, so it is the same after a seek.

## Two jumps after a goal (25 December)

- **The glove to the post.** The arm went from low on his pad straight to the bar behind him, nearly half a turn, and the short way round changed
  sides from one picture to the next while he turned (hand jerk 1787, and 1349 on uneven pictures). `goalieDejected` now takes the post hand by way
  of a hand held in front of his chest: 9. Only the post hand and only that reaction: used for every reach it made a new jump on the way to the net.
- **The stick as he stands up.** `blockTurn` keeps the blade on the ice; the nearer the hand's height comes to the paddle's length, the faster the
  blade has to come in under it, without end. It whipped in at 22 ft/s and stopped dead (seed 3, 2.73 s after the goal). `LIFTS` lets the blade come
  a little off the ice from 88% of the paddle's length: 10 ft/s.

## The water bottle (job 9)

**The thing** is `src/render3d/bottle.ts`: 10.5 in tall, 3.2 in across, turned from a half-profile in code; the paint (green plastic with
light through its edges, water that stays level however it is tipped, light band with a plain stripe, orange cap) is one shader,
`bottleMaterial`. No brand anywhere. One full bottle and a holder hung on the crossbar per net; the bench, the penalty boxes and the men
drinking on the bench share a 12-sided one (`lightBottleGeometry`), the shelf behind the boards has plain ones in `arenaFit.ts`.

**The drinking** is `src/render3d/goalie/drink.ts`, a function of the seconds since the goal (`DRINK_S`) and of where the bottle stands
from him. The mask stays down and he squirts through the cage: the mask is one mesh with the rest of his gear, and his skull is drawn in
to fit it. The bottle hand is the BLOCKER hand: the trapper is a stiff shell and cannot close round anything. So the stick goes over
into the glove first (`GoalieFrame.stick`: the stick stays where the blocker hand would have it) and the blocker hand is free
(`GoalieFrame.free`: wrist and whole turn). While he has the bottle, the bottle is planned and the hand follows it, never the other way.
The arms are solved from that by `poseGoalie`; any other solver can follow the same `free`.

**The fist** in the model is closed tight on a thin shaft. `fistOpens` moves its points out round the bottle's waist (vertex attribute
`fist`, uniform `uFist` on the goalie's gear material; the shadow does not follow it).

**Where he stands** comes from his plan (`night.ts` `AfterGoal.at`), so his skates step there; `Track.exact` makes them arrive. By the
right net he stands side on, so the broadcast side sees his face. By the left net he faces it to take the bottle, and the picture is
taken from behind his blocker: so he turns out to the ice to drink and back to put it away (`DRINK_OUT`, `AfterGoal.out`).

**From the stick to the bottle** his hand goes over by half a turn (thumb down on the paddle, thumb up on the bottle). `rollOver` takes it
through a pose in line with the forearm; straight from one to the other the wrist folded to 2.7 rad. The stick meanwhile follows its own
path in the glove (`MEET`, `ASIDE`, blade just off the ice, `GoalieFrame.flat`), out to his left, clear of his face.

**Measured in the game** (seed 3, both nets, 2026-12-25): the picture after a jump equals the one played to (seven moments, 0.0000 ft); the
bottle never goes faster than 11.5 ft/s, the hand 10 ft/s, at 60 a second and at 18 to 70 ms a picture alike; at 40 s after the goal the
bottle is in its holder and no water shows. Weak: the thin water shows only from close by, his fingers hide it in the Director's shot. Film:
`scripts/dev/render3d-harness/goalie-drink.mjs`.

At the last horn nothing is planned after the play, so that beaten goalie never gets the bottle (he looks into his net).

## Coming round on his knees
A step of his feet turned him at the pace of a standing man though he was down: knees and pads went round as one piece, up to 643 degrees a
second (31 turns over 60 degrees while down in three games: seeds 3, 12, 27; `goalie-knees.mjs` counts them). Now his feet are planned a second
time knowing when he is down (`lowOf`, `planSteps(tr, low)`): a turn that starts there goes a push at a time, at most 66 degrees each and no
quicker than `FOOTWORK.knees`. `kneeTurn` draws the push: the far skate comes up under him and stands still on the ice, he goes round the
other knee, head and shoulders ahead. Left as it was: a hard push begun standing that drops into the butterfly half way round (12 of them in
three games go over 60 degrees after he is down, at most 292 a second): that push was made off a planted skate.

**Do goalies hover?** No. pregame-feet.mjs took a pad for 0.35 ft under the knee bone and read 0.28 to 0.30 ft "up" when he was on his pads. It now measures the drawn legs of a goalie. Measured so (match screen, fixture 3 with the rookie, 60 a second): at most 0.12 ft in the warm-up (p21 22.9, on his pads, not seen in the picture), 0.09 ft in play (seed 12, 60-160 s). On his knees he rests 0.07 ft over the ice, which the half-inch line still counts. Under the ice: 0.27 ft for a moment as he goes down (p21 11.97 in the warm-up), 0.14 ft in play.

**How deep he crouches** (`Track.deep`, `CROUCH` in night.ts) is its own thing beside `ready` (how promptly his feet answer): all the way down with the puck within 28 ft of his net, nearly up (`WATCH`) from 60 ft on, and all the way down from 0.75 s before any shot at his end. Before, any puck within 72 ft had him all the way down, and he spent 89% of live play at one height. Over four games all 272 shots and goals found him down (0.99 or more).

**Nearly straight with the puck at the other end** (`FAR` in night.ts, `STAND` in shapes.ts, `Track.tall`): from 72 ft away on, whole at 114 (the far blue line), never with a shot or the puck on its way. The blocker hand slides up the shaft for it (`Shape.grip`): held at the top of the paddle, the blade on the ice, the hand is out of a standing man's reach and the rig pulls his hips down after it. That is also why WATCH asks for hips at 3.02 ft and gets about 2.6. His hips come down as far as his feet are apart (`LEGS`). Now and then he looks over a shoulder; that is his head only, his place is the engine's.

**What he looks at (`goalie/eyes.ts`).** Between a whistle and the drop the sim's puck lies where play was stopped, and both goalies looked there while the linesman held the drawn one; at every drop both heads changed over in one picture. They now look at the puck as it is drawn. That one is suddenly in the linesman's hand too, so when it jumps further than a puck in play can, the head goes round to it over about .2 to .6 s. The whole spot is blended (round, how far, how high): with the way alone, a puck that lay by his pads still gave a step. A puck that goes by his mask turns the way to it at 30 rad/s: his head follows at 8 at most and catches up.

**Skating home (`heading` in footwork.ts).** His heading was read off the path picture by picture: where the path turned back he spun round at 30 to 110 rad/s, and going home straight backwards he changed from the left way round to the right in one picture (seed 21, 300.9: half a foot in one picture for everything on him). It is planned once per step now, as a body turns: by the short way, 7 rad/s at most. And a step no longer runs over the change of ends (he crossed the rink in two pictures).
