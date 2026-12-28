# Arms and hands (job 6): where it stands

Limits, as in people: the elbow bends one way, 0 to about 145 degrees; the wrist about 60 forward and back, 25 to the sides, less in a
glove; the forearm turns about 80. A clamp is the last safety net: a pose which needs it is rebuilt.

## Files
- `src/render3d/armTruth.ts`: measures the DRAWN arm against those limits. `scripts/dev/render3d-harness/arm-truth.mjs` prints the table.
- `src/render3d/benchArms.ts`: arms of the men on the bench and the coaches. Men at the boards lay their gloves on the ledge.
- `src/render3d/follow.ts`: the bought model's arms follow ours. `loneArm.ts` `swingFree`: a free arm after a goal swings.
- `src/render3d/athlete.ts` `CARRY`: the skating core's carry (see below). `src/render3d/motion/lastWord.ts`: the last pass over every arm.
- `scripts/dev/render3d-harness/arm-guard.mjs`: what a change to the hold may not break, two builds side by side.
- `scripts/dev/render3d-harness/arm-shots.mjs`: close pictures of named men at a goal or in calm play.

## The top wrist folded over 80 degrees (men without the puck)
Two causes, both proved by switching them off (seed 3, clocks 404 and 2036: 27% of samples with both, 13% without the first).
1. The core moved the whole hold across to the low arm to keep a bend in that elbow. The top glove ended up in the middle of his chest,
   where no elbow outside his body can stand behind it. Now the stick TURNS about the top glove (`CARRY.turn`), then slides a little along
   itself (`CARRY.back`).
2. `elbowOut` swung the elbow clear of the sweater with the glove fixed, so the wrist paid. For a hand that holds the stick it now goes where
   forearm, wrist, twist and chest together cost least (`armWants`).

And one the first fix brought out: when an arm falls short, the stick comes to it, and the other glove was left beside the shaft. It now
comes with the stick (each glove is eased once, toward its last place: two easers on one glove took its jerks from 30 to 48 on seed 3), but never so near its own shoulder that the elbow folds shut (`FOLD`).

What is left over 80 degrees is short: a good place for the elbow exists in each case looked at (wrist 11 to 51 degrees there), and the
elbow is still on its way, because its swing is capped (`LAST_WORD.elbow`) against jerks.

## Numbers (base a488aed4 against 028a2b26, fixed clock, four stretches of 8 s a seed; % of samples)
| men without the puck | base, seeds 3 / 5 / 7 | now |
|---|---|---|
| top wrist over 80 degrees | 40.3 / 41.1 / 34.2 | 3.0 / 2.8 / 3.7 |
| top wrist over 60 | 73.4 / 73.5 / 70.2 | 13.9 / 11.5 / 12.9 |
| top elbow over the shoulder | 10.9 / 2.6 / 6.4 | 0.4 / 0.6 / 1.4 |
| top glove .15 ft or more off the shaft | 3.8 / 3.1 / 3.3 | 0.9 / 1.2 / 1.7 |
| low glove .15 ft or more off the shaft | 6.9 / 4.5 / 6.9 | 7.6 / 4.5 / 6.3 |
| blade on the backhand side | 14.3 / 16.0 / 12.8 | 6.4 / 6.4 / 6.4 |
| blade over half a foot up | 11.6 / 10.3 / 9.7 | 14.2 / 10.1 / 10.1 |

`clip-through.mjs --at=...` runs on a fixed clock; without it two runs on a busy PC do not compare.

## Men on the boards (`benchArms.ts`)
Joint table, seed 5: forearm through the trunk 44% (left) and 36% (right) before, 0 / 0 now in our solve. On the drawn body the right forearm
still touches in 11% of samples, by about .07 ft. The first test missed the fault because its ledge was so low that both arms merely hung.

## After a jump in time (a seek, every replay)
The same moment must give the same bodies however you came to it. `seek-clean.mjs`, seed 3, at 300 / 2156 / 3066: men over .05 ft off were
4 / 7 / 6, now 0 / 0 / 0. What was history:
- A pass was aimed from `rig.root.position`, which still holds the old place when `passFor` runs. Use `pose.worldX` / `worldZ` there.
- Men were placed one at a time and looked at neighbours who were not there yet. `seatAll` places both teams first.
- Stick length hung on the figure; it is the man's now (`cutStick`). The shaft's colour still hangs on the figure (`stickBatch.ts` sorts by it).
- `twistAng` and `lockDelta` pick a side by what the last frame had: `forget()` clears them.

## A glove off the shaft
The meter counts every glove .3 ft off, also those meant to be: about half of its share is one-hand skating, and glove taps are in it too.
The fault in it: near the boards the stick is turned about the top glove (`stickOffBoards`) and the low arm could not follow. Now the places
of both gloves on the stick are noted before the turn (`keepHold`), and the last word brings the whole hold in to the arm that falls short.

## Thrown into a hard turn (mates skating in to the scorer)
The top glove lay folded across his chest, the hand bent back 90 to 125 degrees. The hold is eased from frame to frame, and it was eased as
seen from his SKATES, no faster than 9 ft/s, while his shoulders swung 4 ft in .4 s (11 ft/s): the gloves stayed behind and his chest left
them. Now the remembered hold goes with his shoulders (`CARRIED.share`, half: all of it made a few new extremes), and the top wrist is kept
.4 ft to its own side of his chest (`CARRIED.ownSide`; not on the puck, where the blade stays).

Drawn top wrist bent sideways, seed 3: over 80 degrees 1.37 -> .84% at goals (nine celebrations), .85 -> .46% in play; over 60, 3.07 -> 2.09 and
2.44 -> 1.57. arm-guard, seeds 3 / 5: over 60 8.3 / 7.9 -> 6.9 / 5.7; blade, elbows and shaft unchanged; the carrier unchanged.

## The scorer's empty arm
In the drag his trunk comes down over his empty arm and the forearm was .3 ft inside him for more than a second. `clearFree` (loneArm.ts) opens it
to its own side by the least that clears him: 1.17% of samples at goals -> 0.

## The glove beside the stick
Three causes, all in the last word. The whole stick was eased, and each wrist after it at half its push: a glove trailed a hard swing by up to a
foot. A glove only half on it had a speed along the shaft (beside a stick that swings round, its place there runs at any speed): as it took hold it
ran on past the knob and pulled the stick feet after it. And the top glove sat so close to its shoulder that the elbow stood up by the chin
(`HANGS`, athlete.ts). Now only the shift toward the short arm is eased, a glove goes along with the shaft (`Eased.carry`), and the whole of its
push has one limit (`LAST_WORD.glove`). The shaft's ROLL is not carried: it jumps where one clip takes over from another, and carried it threw
both wrists half a foot in one picture (hand jerks 0.2 -> 19 a minute: always run `jank-meter.mjs` after a change here, not only `stick-snap.mjs`).

**A bench man's arm on its way down from the boards** (`PASS` in benchArms.ts): turned to watch, his inner arm has no room on the boards and is drawn part of the way down to hanging. Only the two ends of that way were clear of him; half way his glove was in his belly (all five leaning men of a side at once). It now goes out to its own side until it is clear.
The bench man's arms were solved for boards BEHIND him: the renderer gave the way across them with the wrong sign (since 1634d4a2), and the tests, which make their own boards, had it right. The hand in his belly and the elbow like a wing both came from that. With the sign right the two forearms met on the ledge, one through the other, on men turned one way (in the game they always stand turned .65 to .82 to one side or the other). So the arm nearer the boards carries him and the other hangs behind the ledge (`ASIDE`, `BEHIND`), getting there on an arc round his shoulder.
And the drawn glove hung .1 to .4 ft over the ledge while our wrist was on it: a glove that holds nothing is drawn at the end of the drawn man's own arm. One that rests on something has to say so (`rig.place`), as the bottle and the shoulder pat do.

**An elbow over the shoulder in a pass (seed 12, p42 21.9 to 22.3, p18 33.4 to 34.1): the glove's place, not the elbow.** `elbowOut` has the last
word there and takes the least bad place: at its high elbow the wrist is bent 66 to 82 degrees, and at the best one below the shoulder mostly 95 to 120. So a
dearer shoulder in `armWants` only moves the fault into the wrist. The pass holds the top glove in front of the middle of his chest (0 to 0.2 ft from the
middle on p18, 0.4 to 0.7 on p42, 0.5 to 0.8 over the chest bone; about 0.9 to the side in a carry). Rolling the glove 40 degrees round the shaft helps by
half or more in most pictures and not enough on p18. Looked at and left: in `followArm` the elbow eases the short way through his chest and stands at the
limit's edge for as long as it wants across. True, but sending it round the open side changed neither moment.

**One-picture jumps of the drawn glove and elbow (`follow.ts`, `tick`).** The drawn man was worked out from each pose by itself. Whether a glove is on the
stick was read off its distance to the shaft (`SEAT`), and between held and free lies the way to the end of his own, shorter arm: up to a foot, crossed in one
picture, both ways. And of two places for his elbow that cost about the same, now one was a little better, now the other. He has a clock now (`rig.tick`, once
a picture, every man on the ice): letting go and taking hold take `GRASP_S`, the glove goes and turns to the shaft no quicker than `PULL_FTS` and `LAY_RADS`,
and the elbow goes over on a spring (`SWING_W`). A man nobody ticks (the bench) and a new man in the same rig are taken as they stand.
A man put down somewhere else gets `afresh()`. Not `forget()`: his cloth calls that in every picture he is out of frame, and at any quick arm.
**Measuring the drawn arm:** call `skeleton.update()` first, then `armBones(h, true)` times `mesh.matrixWorld`. Without the update a page that does not draw reads
old bones and then a leap: 8000 ft/s2 that was not there.

## Arms and the bench boards (Max on the trailer, 0:29)
Measured on the drawn man (gloves, hung sleeves), posed by `poseBench` at his real place, five sizes, three men, both benches; the boards
as arena.ts draws them (top at 3.62 ft, z 42.42 to 43.25). `benchRail.test.ts` holds it.

| in the boards at the deepest (ft; middle / worst) | before | now |
|---|---|---|
| leaning, calm | .16 / .26 | 0 / .06 |
| leaning, head down | .33 / .36 | 0 / .01 |
| up off the boards, arms hanging | .24 / .41 | 0 / 0 |
| cheers: stick up, fist pump, banging the boards | .17 to .27 / .41 | 0 / .06 |
| glove out for the scorer (the other arm) | .09 / .34 | 0 / 0 |

Causes, each by itself: (1) the top was taken .16 ft too high and the wrist laid .04 over it, a glove is .3 thick; (2) nothing kept an elbow
up, in our pose or in the drawn man's own choice of elbow (`FollowSkeleton.rail`); (3) hanging arms and cheers did not know of the boards;
(4) short men, and any man hanging his head, bent until their shoulders lay on the rail, where no arm has room (`leanOver`).
And (5), older: a man at the boards turned 75 degrees in one picture, both arms with him, whenever the puck went past. He takes about three
seconds now (`turnAtBoards`), one glove sliding along the rail and down behind it: at most .08 ft in the boards on the way.

### From one look to the next (`benchMoves.ts`)
A goal changed the whole bench in one picture: an elbow or glove went 2.9 ft (worst 4.5). Now each man starts at a moment of his own (up
within .45 s, down over 1.6 s) from however he was last drawn: body first, then the arms, .7 s up and 1.4 s down, longer from his seat.
Each glove's way is looked for once, as he starts: 1300 curves for the wrist, then the best few with the whole arm, the elbow's side chosen
for the entire way at once (picking the nearest clear side in each picture made it flip over). If no way is clear he pushes himself up off
the rail to change arms. Every picture of 240 moves (five sizes, both ways between calm, cheers, heads down and a glove out): at most .09 ft
in the boards, .33 ft for an elbow or glove, no joint past its limit; the same on 320 moves of other men and sizes, and when called off half
way. While he turns after the play: .32 -> .26 ft a picture (he turns slower), a glove on the rail throughout.

What was tried and left out: the shortest way turned out of the boards picture by picture (the elbow jumped 1.5 ft); letting each arm lag
behind the turn (.21 ft, but short men folded up: 1.1 ft).

Cost (node): looking for a way about 4 ms an arm, two arms in a picture at most for both benches; .03 ms a picture after that.
Seen in stills on 2026-12-28 (light show, calm, a goal), and put right there:
- sticks parked in front of seated men had their blades in men's faces. Now nobody at a seat lets go of his stick: he has it in his right glove or
  only in his left (`stickHand`), stood on the floor between his feet with the blade beside his shoulder, up in the air for a goal, or upright by
  his shoulder while he reaches over the boards (`withStick`, `KEPT`). On its way between two of those it goes with the glove (`carry`), and turns
  in it a little toward the short way: led by the glove alone it swung through the man beside him.
- the men who lean on the boards have theirs laid down behind them, all of it below the top (`layStick`); a man who walks to the door carries his.
- the blade hung over its shaft: `syncStick` seats it, and was only called for the men on the ice.
- coaches: hair in layers (`coachHair`), hands in the tone of the painted head, folded arms with one hand on the forearm and one behind it.
- a seated man banged his fists on the back of the man in front. Now fists on the boards are for the men who stand there, a stick up is for the
  men in their seats (`benchCellys`).
- a glove lay in a water bottle: the bottles stand at the ends of the bench now (`BENCH_BOTTLES`).

Still in one picture: coaches, the backup goalie.

**The stick that seems to snap out of a hand and back: the glove turned over (`Hold.face` in lastWord.ts).** Stick and wrist moved as before; the glove
turned 85 to 160 degrees in one picture, so its palm was on the far side of the shaft, .6 to .9 ft off, and the drawn glove let go. The shaft rolls that far
where one clip takes over from another, a hand's own turn flips in the layers above, or a kept hold ends. The turn as drawn is eased now, over the shaft's
swing but not its roll. The BLADE still rolls at once at those hand-overs: not looked at.
In a hit nothing after the physics eases him, and `turnStick` asked yes or no whether the low glove was on the shaft (0.45 ft): one that hung just there was
pulled onto a stick turned off the boards for a picture and let go again (12395 ft/s2). It goes along by how much it is on it.
A free glove on its way back to the shaft starts and stops with a push now (`PULL_FTS2`), not at full speed at once.

### Going on, and what the bench costs

- A man walks to the boards or to his seat at 8 ft/s at most (`benchWalkS`, `benchWalkAt`), gets up 1.4 s before he climbs (2.3 s with a long way) and climbs over within 5 ft of the door. The moment he climbs is the engine's and did not change.
- His body follows the walk itself; only where he started from fades out. Held back while his arms' way was looked for, he ran after his own walk at up to 17 ft/s.
- The arms' ways are looked for in steps after the posing (`seek`), 1 to 4 to a picture; whoever waits is not posed. Men who go on come first, with a short search, and the full one only if that finds nothing clear.
- Left: about one man in ten climbs over 3 to 7 ft from where he waited, because somebody is at the boards there by then (the base did it too, up to 6 ft). Coaches start to cheer in one picture (a hand 2 ft). Coming off the rail into the walk a hand goes about 0.5 ft in a picture at 60, 1.4 at worst, and the forearm up to 0.3 ft into the boards on big men; the full search does no better.
