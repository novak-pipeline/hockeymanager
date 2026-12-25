# Cameras, faceoffs, presentation (job 5): handoff

Branch `worktree-agent-a8e56128ed1aba6e9`, folder `K:/Hockey Game/.claude/worktrees/agent-a8e56128ed1aba6e9`. Nothing pushed.
What was built and its numbers: `docs/3D-EA-STUDY.md`, "Stage 2 is built". Pictures: `K:/Hockey Game/build/next-level/5/`.

## Round 1: done

- Seen on screen in the real match viewer: wipe, names plate, whole goal stoppage.
- Found there and fixed: the wipe came after two flashed shots; the names plate never came up after a goal replay.
- Helmet shot: `Director.crowded` does not plan one when anybody comes within 6 ft; `lensCovered` (his own hands count too)
  swaps it for the scorer from outside when one part still hides over a tenth.
- Bench ride on (`BENCH_RIDE`, harness `?benchride=0` = off).

## Round 2: the choices

**Wide camera.** EA and the real broadcasts shoot from about where ours stands, but their picture ends at the far boards:
men are 15-17% of the picture's height, the stands a thin band, the near boards run off the bottom. Ours aimed at the
middle of everybody and opened the lens (94-126 ft) until nine men were in: from 40 ft up a lens wider than about 82 ft
has nothing more to show than stands above and fans' backs below. Three ways: (a) move the stand closer (measured: 4 to
15 ft closer changes nothing but the speed of the pan, because the lens decides the size); (b) go back to a camera that
trucks along (the owner's still rink would be lost); (c) FIT THE ICE: same stand, tighter lens, and a tilt that stops at the
far glass, a pan that stops at the end boards, with play allowed to ride near the picture's edge there. (c), because it is
the only one that changes what the eye sees. `FIXED_STAND.farTopFt/puckTop/puckLow/puckOut/endPastFt`; farTopFt 0 = before.

**Replays.** The grey veil was one pane of glass: the camera behind the net stands a foot outside the end glass, and the
pane at the lens laid its haze over the whole picture. Panes within 5-14 ft of any lens now drop out (`arena.ts`,
openAtBenches), like the hole a real crew shoots through. The build-up is seen from the RAIL (over the side glass, 14 ft up,
looking down) instead of 36 ft over the end boards. Speed: 0.85 for the build-up, 0.34 through the shot (`replaySpeedAt`).

**Time (round 2; round 3 below replaces the 6.1 s).** One replay, two for `bigGoals`; the replay cuts in 6.1 s after a plain goal and 8.3 s after a big one (a bench
ride is always seen out); after it the picture opens on the cut to the draw. VT6's "replay not before" was lowered from the 11.7 s sequence to 6.1 s for this.

**Graphics.** One set, described at the top of `broadcast.css`: panel, slanted blade, light edge, condensed capitals,
all in picture units (`--u`).

## Round 2: status (2026-12-24, built, tests green)

Goal to drop on screen: 18.6 s plain, 23.7 s with the bench ride (was 32). Whole-game meter, 900 s of seeds 3/5/8: men
12% -> 14% of the picture's height, far stands 18-20% -> 6-7%, men in the picture 9.1 -> 8.3. The wipe starts at 5.85 s
(big: 8.05) so that it has shut when the director's shot ends; the cut itself is at 6.08 s.

THE METER FLATTERS: it counts near stands apart and misses part of the corner wedge. Dark surround counted on three filmed
corner-heavy clips: 32/43/40% -> 14/26/23% on average, worst frame 44%. Judge the corners on film, or fix the meter first.

## Round 3 (2026-12-24, built, tests green)

**Near corner.** The stand slides along a rail (up to 70 ft, 18 ft higher) as the look settles in a near corner, on its own slow axis;
anywhere else it stands still. `FIXED_STAND.slideFt/riseFt/cornerLens/endPastFt`. End glass clipped a little by the far edge: VT9 (carrier
in the middle third, 90%) is what limits it: `endPastFt` 3 to 1 or a shorter slide turns that test red. Full settings: 4 / 8 / 70 / 18.
Dark stands with the puck in a near corner, 900 s of seeds 3/5/8: mean 13/15/18%, p95 31/31/36% (round 2 on the same meter: about 26-30, p95 45).

**Operator.** `Director.press` (BUILD) closes the lens slowly from 5 s into a spell; it must go through `BroadcastInput.press`, not
`push`: a push keeps the lens still while the puck runs off the edge (cost 4% of VT9). `TURNOVER` 0.08 s late, caught up in 0.4 s.

**Clear lines** (`clearLine.ts`): the scorer's close-up, 'man' stands and the net replay choose a side nobody stands on and walk when somebody
comes. 'man' stands open on the side he faces (`faceSide`); by the near boards along the boards. The net replay stands just INSIDE the glass
(x 99.5): outside it, the seam the glass shader draws is a white bar down the picture.

**Whistles.** `whistleLook`: the wide camera stays with the men and goes with them to the dot (it cut to an empty circle). A face only if the
man moves under 16 ft during it (`faceFor`), else no cut. Low faceoff stand only where no winger's back fills the foreground (`clearSide`).

**Hit replay** (`planTight` in `replay.ts`): low, 27 ft off, from the side where no goalie, net or other man is in front from the run-up to the fall,
always inside the glass (`boardsRoom`, corners too). Story captions are hidden during replays. The referee's signal is filmed from outside (`REF_EYES` as a
'man'): his own raised arm covered the helmet lens. The bench ride has its slot first; the shot before it gives way (tested, it was lost once).

**Net replay on a cross-ice pass** (`netOff`): the planner stands where puck and net are in one line of sight, or cuts later; the look leans back to the
net and the lens opens. Before, it followed the puck over empty ice for two seconds (seed 3, goal at 541 s).

**Goal time.** VT6: no replay before 8.5 s (celebration and point to about 4 s, hug to 5.5, one more face). Goal to drop 21 s.

**Graphics.** Momentum box only when it moved (`momentumNews`), about 8 s at a time. Name plate: the carrier only (`LABELS_NEAR`).
Stoppage word under the scorebug. Lines strip three names a row.

**Crowd shot: judged on job 4's crowd, stays off.** Two seconds of nearly black picture and doll faces; the dark crowd is settled.

## Round 4 (2026-12-24)

**Captions** (`src/renderer/lib/captions.ts`, tested). The renderer says who is on screen (`shotNow()`: wide, a man, a replay, other). `CaptionDesk`
holds each caption until the shot is wide or on its own man, one at a time, and drops it when stale; the time it is up only counts while seen.
A penalty call also fits over the referee. None during a replay.

**Penalties.** Referee 2.1 s, then `boxDoor`: a long lens at the near boards past the box door, him skating to it, face to us, a cut to him seated,
then the draw. Uncut for `PENALTY_SHOWN_S` = `PENALTY_STOPPAGE_SHOWN_S` = 9 s (tested equal). `boxDoorStand` weighs the officials all the way in;
`seatedStand` rises to 11.5 ft to look over an official in front of him, and the lens never stands on his path to the door; with under 1.3 s left the open door is held instead of a flash of the box.

**Net replays.** `backInFront`: the opening half keeps off the goalie's back. `planOpening`: the build-up is seen from whichever rail (or the high end)
keeps the puck and the skater nearest it in the picture; when none can (men fifty feet behind a loose puck) the whole replay is from behind the net.
Goal and save replays never start before the drop that put the puck in play (`afterTheDrop`). In a replay the puck stays in focus in the net, there are
no name tags, and the lens leaves ride mode (replays after a bench ride were soft all through). The director is reset when a replay ends.

**Dropped shots.** No goalie's-eyes on a frozen puck (covered by the men skating up), no linesman after an icing or offside (he only stands there).

**Yellow rings** (`camera/markFade.ts`, tested). Full while a six-foot man fills up to 0.25 of the picture's height (the wide camera at the near side is 0.23),
gone from 0.37; none in a replay, a face shot, or the follow and helmet cameras. Measured in `onBeforeRender` from the camera that draws, so a harness's own sees it too.

**Bench** (`benchIdle.ts`, tested). While nothing happens most men follow the puck; now and then two neighbours talk, one drinks, one looks down, each on
his own clock from the game time. `aimFace` points the face itself: head turns added on top of the seated clip left every head hanging. `easeFace` limits the turn.

**Render slots.** Two: `render-lock` and `render-lock-2`, one per job; the film script takes whichever is free.

**Morning film**: `node scripts/dev/before-after-film.mjs --before b2161f61 --work <scratch dir> --out <film.mp4>`. Plays one game here, saves it, and both
versions draw that same game (so engine changes show in both, picture changes only in "now"). `--plan` prints the moments, `--moments file` takes them
back edited, a second run films only what is missing in the work dir. The work dir holds a copy of the old tree with a node_modules JUNCTION and the
owner models: remove the junction with `cmd /c rmdir` before deleting it.

## Round 5 (2026-12-24)

- Bench cost (`scripts/dev/render3d-harness/bench-cost.mjs`, both render slots; `?benchlife=0` = off): the bench's own life
  added 0 to 0.16 ms a frame, now 0 to 0.04. The whole bench at its worst (22 men in the picture) 1.20 -> 0.86 ms: men who fill
  under a fifth of the picture's height take a turn every tenth frame (`BENCH_TURNS_FAR`), near ones every fourth.
  Arms and hands on the bench and in celebrations are job 6's (`benchIdle.ts` included); heads, timing and cost are ours.
- Two men with one surname (Owen Jaatinen CLB, Finn Jaatinen NJE): `plateName` puts an initial on both, on the draw plate and the
  replay line. Nobody in the box was in a line-up in two saved games (20 penalties); a test in `director.test.ts` holds it.
- Save replays: angle 'save', `planSave` in `camera/replay.ts`: low, in front of the goalie to one side, men and nets weighed;
  behind the net only when no such place is clear. The clip starts 1.8 s before the shot (was 2.5).
- Behind the net and on a save the lens opens to 46 degrees at most (was 58) and tilts down: half the picture was dark roof.
  A little roof still shows when the shot comes from close in at the side.
- `broadcast-film.mjs`: the clock's pause is asked for again when a busy PC misses it (it stopped a film twice).
- The freeze on the release and its number card are gone: Max played with them and had them removed. The main goal replay runs
  through to the puck in the net; wipe, slow part, caption plate and angles stay.
- Behind the net: lens at 8 ft (6.5), top edge at most 0.11 rad over level (0.2), and `NET_TURN` stops the look on the net (it swung
  8 to 10 ft past it and back). Save replays: the side the fewest men cross in the second before and after, then the clearest.
- Save replays keep to the stretch nobody skates across him: `planSave` gives `before`/`after`, `setReplay` returns the stretch and
  the viewer cuts the clip to it (it used to be blind after the whistle, so a man crossed at the end).
- Behind the net the goalie is whole or not there: `creaseWants` tilts down to his crease and opens a little. Measured on the
  18 goals of two saved games: his head alone at the bottom in 11 of them before, in none now.
- Close shots at a whistle ('man') get the men's places off the tape (`Mover.later`, LATER_S, up to the shot's end) and open on
  the side nobody will cross; for a goalie a man over 1.5 ft away counts as in front of him (`withFt`).
- `pastLinesman`: at a dot under the near boards the side shot stands further round towards centre ice, because the linesman's
  back hid the draw.
- `before-after-film.mjs` takes a render slot for one moment at a time (ten minutes at most, coordinator's rule).
- `callerCost` (signalMotion.ts): a penalty is not called by the referee at the benches (the change came over the boards onto him).
- `clearSide` looks at three moments of the shot and keeps a defenceman's back out of the low faceoff picture: at the drop 29 of
  37 real low shots had one, now none (it usually stands 4 ft nearer the side boards).
- `crewGoal` (renderer) and `onHisWay` (clearLine.ts): a close shot now knows where each official is being sent, so it opens on
  the side a linesman will not cross on his way to the next dot.
- An official on the near boards is shown from the ice he looks out at (`StandInput.subject.apart`, `outward`): from the broadcast
  side there was only a linesman crossing, or his back. Players keep to the broadcast side. Filmed on one penalty (seed 5, 2829).
- `offBenches`: a man's close-up stays 14 ft off the bench boards (the lens stood among the men reaching over to the scorer).
- `lowDotPose` stands in the corner (x 90, 9 ft outside the dot): somebody nearer the lens than the centres in 7 of 88 low draws,
  17 from behind the goal line with the last fix, 70 before it; those few get the shot from above (`clearSide` cost over 0.7).
- `penaltySignalS` (replayPackage.ts) is one rule for the referee's signal, his close-up and the replay's start: 3.4 s, or 2.45 s
  without the point to the box when the drop is under 11 s away. The close-up holds 0.4 s more under a replay's wipe.
- `signFacing`: by the near boards the referee signs to the ice, not to the boxes in the boards behind the lens.
- `boxDoorStand` keeps everybody within 28 ft of the lens off the man's whole way to the door, whenever he skates it.
- `showMoves.ts`: four moves for the pregame (job 8): `roundTheBowl`, `lowByTheGate`, `aheadOfHim`, `overTheShooters`. Not
  filmed by job 5; job 8 films them and decides.
- Fans and signs: `showMoves.test.ts` proves no standing fan with a sign up is between a high end view and the play; every other
  lens of mine stands on the ice side of the glass, and the wide camera's own section stays seated (crowdImpostor.ts).
- The morning film waits for the coordinator's word that the base is final. Both sides of it replay the same saved game, so
  changes in how the men play do not show in it: say so in its notes.

## Round 9 (2026-12-24)

**Referee's signal** (`camera/refereeRoom.ts`, used in `updateOfficials`). He glides to a stop and signals there (`signalStop`; he skated on 25 ft
along the boards, everybody and the lens with him), off the two box doors. The other officials go to a place at least 15 ft off and out of what the lens
sees (`roomForReferee`), chosen once, in the call's first frame, before the lens picks its side (`crewRoom`, cleared on a new call and in
`forgetBodies`). A scrum and a fight come first; the one dropping the puck waits only while he still has 5 s and time to skate there.
**Man in the box.** `SEATED`: 2 s (all of it when 2.6 s or less are left), a 2.6 ft push in, then the wide camera. He steps in, sits down and looks up
at the clock (`boxPose(..., since)`, `BenchFig.boxAt`: only when he was seen coming in). No drink: both hands are on his stick.
**Nobody near the lens** (`nearLens`): in `ClearLine` a man within 12 ft of the lens anywhere in the picture counts, not only one on the line.
Same-start moments: game seed 5 fixture 21 team 9, goal 2281, penalties 315.3 / 2829.15 / 3712.75 / 4225.1.

## Round 10 (2026-12-24)

**Officials.** An official in the referee's picture is `aside: true`: the lens opens on a side without one behind him too (`behindHim`). They leave at a
stride (`ROOM_IN_S` 2.6). One who starts within a few feet of the referee still needs about 3 s to be out of the picture (game above, 4225.1).
Blades sliding over 1 ft/s, officials, 7 penalties a game, before the referee's room and now: seed 5 14.4 / 14.0 %, seed 3 8.7 / 8.0 %.
**A period watched** (seed 3 fixture 3, period 1). The five shots least like television, worst first:
1. The scorer after the hug, from behind, opponents in the lens, and two or three pictures of the wide camera before it. Rebuilt: `camera/comingHome.ts`, a
   long lens by his bench, his face to us; in the middle of them (`packAt`) a wider picture of all of them. `GOAL_SHOTS.first` must not pass `GOAL_SEQ.bench`.
2. The low faceoff with a referee's helmet under the lens (2 of 5). Fixed: `clearOfOfficials`, at the shot's first picture (the plan has no officials).
3. The period ends with no ending: at the horn a straight cut to the highlights; nobody leaves the ice, no last look. Open. (The still rink after them is the film page only: the game has its intermission screen.)
4. The beaten goalie holds one pose for about 3 s. Open (goalies).
5. The goal replay opens loose: small men, no puck to follow. Open (`camera/replay.ts`, `rail`).
Moments: goals 483.8, 941.7, 989.4 (home), 84 and 1316 (road); low draws 211, 656. A dashed dark line round men who move fast in the soft shots is the
lens and motion blur together (post, job 4).

## Round 11 (2026-12-24)

**The replay opens close on the man with the puck** (`camera/replay.ts`, `planClose`, mode `close`): by the glass at 10 ft, about 25 ft of ice wide,
the lens as long as it needs (`closeMinFov`). 16 places tried with the camera itself; the best has him and the puck in the picture, nobody in front,
his face, not his back. The bench side is left out near the benches. The tape has no officials: `officialSpots` says where they will be. Under
`CLOSE_SEEN` (0.78 of the time), or with less than 0.8 s to the cut, it is the old rail or end view. The highlights use the same.
**The horn** (`hornLook.ts`): the tape goes from the horn straight to the next period's draw. `MatchViewer` asks `hornLook(horn)` each frame from 0.5 s
before it; from the horn the timeline answers with the men worked out here (`setAfter`): they glide, then turn for their benches. 1.15 s of the wide camera, then
one of them coming home (`comingHome`; a scorer first), wipe at 3.8 s, highlights. The view's clock stands at the horn. `endHornLook` (any seek does it too)
puts the tape back. Only for a period played up to its horn; not in the middle of a goal's celebration; not at the end of the game.
**Up into the crowd** (`BOWL`, `BOWL_SHOT` 3.6 to 5.35 s after a home goal): job 4's place, standing still. It carries the scorer as `who`, so his card stays up.
A jump into the last 3 s of any director's shot stays on the wide camera (old rule); a rewind to before the goal gives the same picture.

## Round 12 (2026-12-25)

**The end of the game** (`hornLook.ts` `FINAL`, `Won`; `rink3dRenderer.hornLook(duration)`): the tape stops at the last horn, so the clock runs on past it
(`tail`, 14 s) with the men worked out here. 1.15 s of the still wide camera, the beaten goalie (`goalieReact.ts`, job 6's; from the horn), then the winners round
theirs (`together`, `togetherPose`, seen from the side with fewer men in the way) for 3.6 s. The final score comes up along the bottom
for the last 2.6 s of it (`FINAL_CARD_S`; scorers by club and period), then `overAfterHorn()` makes the view `ended` and the final screen follows.
Their goalie is drawn by `goalie/night.ts` and keeps his place, so the men gather 3 ft out from it. A beaten goalie on his bench: a beaten skater instead.
Won by a goal in the last seconds: its hug, its beaten goalie, its replay, then straight to the final screen under the wipe. Level at the end: nothing new.
**The horn**: the wide camera comes to rest in about a third of a second (`holdWide`); it does not follow the dead puck.
**Back from the intermission**: Continue seeks 0.3 s past the horn, everybody set for the draw; `DeadWindow.horn` sends the wide camera to the dot.
The "End of period" card no longer comes up over the opening draw.
**Full view** hid the intermission and the final screen behind the match picture; both now come up over the page.
**Idea, not built: the handshake line** after a playoff series. Two lines passing at centre ice, right gloves off, heads up, a word here and there; needs hands
from job 6 and a slow walk on skates from job 2. One low camera along the line, 8 s, only when a series is over.

## The near boards from the wide camera (the hunter, seed 12, 27.8 to 33.1 and 1190.8 to 1196)

- A grey slab lay over men and puck where the near boards open: face, rail and back skin each kept 30%, one over the other. Now `NEAR_KEPT` (arena.ts): the face
  12%, neutral and without its paint (the blue line on it coloured an official's legs), the thin top of the rail 50%, the back and the rail's outer side nothing.
- The puck's and the carrier's rings were drawn after the boards and cut off at their foot: they are drawn before them now (1.6).
- The box walls, the scorer's table and the wall behind it never opened: `openNearWall`, with the same window, and only as far as a wall stands before the ice
  (where the line of sight comes down), so the seated men's legs stay hidden.
- From straight above the glass mirrored the ice as a grey band: that part of the mirror is gone above about 60 degrees.
- Checked on the card: no shader is built when the window opens (4 more at the start); with the window closed the boards, glass and ice are the same picture.
- Filmed: seed 12, 29.5 s and 1190.8 s, High and Low. The timekeepers and the box attendants themselves still stand before the ice.

## The Overhead preset (Max, 25 December 2026: it "doesnt show the player properly now")

**Found by reading, then filmed on 25 December (play, a goal with its replay and draw, the pregame): it holds. The men are whole from above; a stick is gone only
when it is under its man.** With the play at one end the net at the other end leaves the picture; the end the play is in is always whole.
- The preset stood at 110 ft for a 2.35 : 1 picture, which had the whole rink. `55bd1269` (15 December) let the 3D picture grow to 16 : 9 and the lens
  is measured up and down, so 19 ft at each end fell out: the nets and the men round them. The first `overheadFraming(focus, aspect)` went up as far as both nets need
  (127 ft at 16 : 9): the men were an eighth smaller. **Second version, 25 December:** 110 ft again, and it goes up to 23 ft with
  the play, so from the blue line in the net at that end is in the picture; the far net may be out. It aims 1.5 s ahead of the puck, off the tape (`OVERHEAD_FOLLOW`): trailing it, a
  hard clear left the picture 312 times in three games (5% of live play); now 0.07%, 30 ft/s at most.
- A cutaway in this preset kept the overhead camera's "up" and had no roof: on its side or upside down. A replay and the pregame show had no roof.
  `fromAbove()` is now the only place that says so, on every picture.
- The carrier's name plate lay over him: 16 px clear now.
- `camera/overhead.test.ts`: nets in the picture in every shape; nothing of the building between the camera and the men (the arena built without a card).
- Read and cleared: the roof steel, scoreboard, drapes and lamps are all in `ceiling`; the roof plane faces down; the banners hang over the far stand;
  the near rows, glass, rings, fog and focus have no part in it. To see on film: the lightest body (he is about 60 px) from above, men and hands at the pace of the picture.
- Follow: its camera was kept in a square, up to 11 ft behind the glass in the round corners; now one foot over the boards all the way round.
Filmed with the first version: the switches from every preset and back; seed 27, 301.7 s on (the hunter's moment), net and goalie whole.
The black strip under the picture in the films from the match screen is the playback bar's row, hidden by the film script; it is there in every preset.

## The high end view in the Director (Max, 25 December 2026: "doesnt use it that much")

Counted over three full games (seeds 5, 11, 23), looks a game in live play, before -> after: normal 0 -> 15 to 17 (5 or 6 a period, 3.5 to 3.8% of
live play), calm 0 -> 6 to 10, lively 22 or 23 -> 16 to 20. In replays 4 of 15 goals and 1 of 18 big saves and hits; before, none.
- Why it was missing: at the calm and normal paces `plan()` took no live cutaway at all (`liveCuts: false`), so it was on 0 times in live play. At lively
  it shared its places with the goalie's eyes. No replay clip ever asked for it; it was only the last way out of `planOpening`.
- Now `endLooks()` in `director.ts`, after the stoppages so that nothing there changes: a clear rush, a power play set up, a point shot with three
  men in front, a spell of 10 s, a draw in the zone (straight on from its close shot, through the drop). 5 or 6 a period at normal, 2 or 3 at calm,
  3 to 8 at lively (there it takes the place of another live cut near it); at most 7% of live play (4% at calm). 6 s or more on screen, 5 for a rush or a draw, up to 14 for a power play.
- In on a man who keeps the puck; out before the puck leaves the zone, or 1 s after the other side has it. Between two: 45 s of play or more, another
  kind of cut, another reason. The numbers are `PACE.ends`, `END_LOOK`, `END_WANT`.
- Known lean: a look is only taken when the play stays long enough, so a draw seen from the end is more often one that stays in the zone.
- Replays: about a third of the goals and big saves (`endAngles`, never two running): the build-up of a goal, the save itself. It is the live end view's camera (net at the bottom), not the old aim of `endZoneHigh`, which could lose the net.
- Its framing (`directorCams.ts`, `endzone`): a lens turned aside sees the net steeper and is aimed at a point farther off; both are in the sum now
  (the net's foot was under the bottom edge with the puck at a point by the boards).
- It adds 0.1 to 0.35 s of work when a match opens.

## The goal show, a shot for it (from job 4, 24 December 2026)

After a home goal the building goes to the club's colour (`goalShow.ts`: full from 0.5 s to 5.7 s after the goal, gone at 7.5 s).
From the wide camera only the ribbon shows it; it needs a low look up into the bowl.

- Place `[0, 7, -30]`, looking at `[62, 30, 46]`, vertical field 62 degrees (a wide lens): the ice and the men along the bottom,
  the whole far bowl, the ribbon and the scoreboard's edge above. Still, or drifting no more than 2 ft over the shot.
- For a goal at the other end mirror x: look at `[-62, 30, 46]`. Always toward the bench side (+z): the far bowl is the full one.
- From 1.2 s after the goal, for 2 s: most fans are up by then (the slowest at 2.5 s) and the beams are crossing.
  Not before the scorer has been seen; not in the last 2 s of the show (it is fading).
- Home goals only: nothing happens in the stands for the visitors. No depth blur (the subject is the far stand).
- Seen on film: `K:/Hockey Game/build/next-level/4/round3-goal-bowl.mp4`.
- Any camera may look at any stand: since round 4 the fans and the near boards follow the camera that draws, not the last live one.

## Tools

- `scripts/dev/broadcast-film.mjs`: the real viewer filmed frame by frame, graphics included. Server:
  `node ../../../node_modules/vite/bin/vite.js --config scripts/dev/vite.renderer-dev.config.mjs --port 5215`.
- `scripts/dev/render3d-harness/faceoff-probe.mjs`: line-ups measured. My harness port is 5205.
- `broadcast-film.mjs` with `"every": 6, "w": 1280, "h": 720` films five minutes in about ten: the review film. `list` also prints the whistle replays.
- In `K:/rink-lab/out/ea-study/wip/`: `tmp-look.mjs` (3D clips, copy into the harness folder), `tmp-draws.mjs` (before/after
  stills of draws), `mkv6.py` (video), `newspot.patch` (second defenceman by the slot, left out: one director test fails, see below).

## Left out on purpose

Second defenceman beside the inside hash mark in his own end. 112 games each way: shots 65.4 / 65.2, goals 6.20 / 6.02, home draw
wins 49.6 / 50.0%. It changes every game, and `director.test.ts` "a live cutaway holds the puck" then fails (goalie, no pose).

Editing a source file reloads the page under a running probe: do not edit while one runs.

## After a fight (2026-12-25)
`ledToTheBox` (rink3dRenderer) keeps the wide camera on the two men from the moment they are parted until both are gone
or the draw is 4 s off; the match screen plays that walk (`FIGHT_TAIL_S` in playbackDirector, counted from `boxAt`).
When filming, ask the port which tree it serves first (`curl :PORT/main.ts`): the jobs share the machine.
