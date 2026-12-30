# Work queue (owner-approved, 2026-12-20)

Worked top-down without waiting for a nudge. When a job finishes: verify it, merge if green, tick it here, start the next.
Budget: at most 2 Claude agents + Astra at once, background work at idle/below-normal priority (the owner plays on this PC).
Taste calls (design docs, look of jerseys/crests, prose) go to Max before code ships; everything else proceeds.

## In the normal game since 2026-12-26 evening (Max: "ok can you put all the new stuff into the normal build")
- [x] (in the base, goes to the normal game at the next update) Max 2026-12-27: "i'm getting calls from players i already traded away a week ago". A shopped man's delayed reaction never checked he was still at the club. Now visits, leaks and agent calls about him stop when he leaves, and a talk already open ends at no cost, also in old saves.
- [x] (in the base, goes to the normal game at the next update) Max 2026-12-27: "its still doing that thing where it stacks all playoff games one day after the other". The games were two days apart, but the home screen, the calendar and the match keys always named the next one for tomorrow. All now ask the same clock.
- [x] (in the base, goes to the normal game at the next update) Max 2026-12-27: "the powerplay / pk is bugged as well i just saw a defensman taking a faceoff on powerplay". Units were the five best scorers and the four best defenders whatever their position. Now four forwards and a defenceman (three and two when the second D is plainly better), two and two on the kill, always a centre; a hurt man is replaced like for like; no defenceman takes a draw while a forward is on the ice; units the game itself drew up badly in an old save are built again once (`specialUnits.ts`). Checked over 60 games: power play 25% (21% with the old units, 23% with the starting ones), goals 2.99 a team.
- [x] (in the base, goes to the normal game at the next update) Max 2026-12-27: "i'm also seeing some shots go thorugh the net but only in overtime". The goal counted; the seconds drawn after the last goal let the puck slide on through the back of the net (`hornLook.ts`). It stays in the net now.
- [x] (in the base, goes to the normal game at the next update) Max 2026-12-27: "achievements pop up before the game is played out basically spoiling things". The game is decided before the first faceoff and the toast came at once; it now waits until the GM is back from the match (the Steam record too).
- [ ] RUNNING OVERNIGHT, Max 2026-12-27: fifteen-odd new ideas and reports, all in Max's words in docs/handoff/MAX-IDEAS-1227.md. Reports first.
- [x] (28 December, docs/PLAYOFFS.md section 7) Playoff nights: every series of a round still plays on the same nights (eight games, then none). The NHL splits them, about four a night. Engine change, wants its own test pass.
- [x] (in the base, goes to the normal game at the next update; both AI deals and the GM's own) Max 2026-12-27, on PHI-BUF and DAL-SJS at the deadline: "trade value on stuff like this seems iffy". Found: a 22-year-old top-four shutdown defenceman (75) signed five more years is worth 14.7, less than his club's own first-round pick (18.3), and went WITH that first for a rental. Kaiser for Bolduc is even (7.1 / 6.3).
- [x] (in the base 8d059460, film sent to Max; fans still have no throwing motion) Max 2026-12-26: "also add if someone gets a hat trick they throw a bunch of hats on the ice, and ensure if a hat trick is posted on the feed it shows a cut of all 3 goals and then the hats".
- [x] Skaters at their own height in 3D, 5 ft 8 to 6 ft 9 (5206e4c2; check with scripts/dev/render3d-harness/heights.mjs). Max: goalies stay one size; height does not go into hits, only weight does.
`improve-loop` = the team base at 0ef05c04 (branch `before-new-3d-1226` is the version before it; saves backed up in K:\hockey-saves-backup).
In: the new 3D (first and second pass, anti-jank so far), Max's recorded notes of 25 December except what is open below, the shooting and defending
decisions, sleeve creases, a fast save list. Goalies: no slide in from mid-rink at a new period, no slipping knee push (both found by the full test set).
Open, first: the "Open" line in docs/handoff/MAX-REEL-1225.md. The agents are stopped (Max, 26 December: "stop") until Max says to carry on.

## Now (Max, 2026-12-23): 3D graphics and the new player model first
- [x] Face light in the arena: light back up off the ice, no bloom (Max: "looks much better", "remove that glow").
- [ ] New model: skaters, officials, benches and goalies MERGED 2026-12-24 (289a4c9e, off by default; stick through body 0 in 5,945, today's 10; about 1 to 2 ms slower). RUNNING, FIRST: sleeves (Max 2026-12-24: "the new models arms / sleeves still look weird": ball shoulders, skin-tight forearms; now real cloth folds per pose). Then on by default, packed for the licence, coaches, goalie arms, lighter mesh at distance.
- [ ] EA plan (docs/3D-EA-STUDY.md): stage 1 MERGED 2026-12-24. RUNNING: faceoff build-up, beaten goalie, crowd shot, net in push-ins, smoother turns; and Max's answers 2026-12-24: (crowd stays dark and freeze with a stat were both REVERSED by Max the same day: brighter crowd, no freeze); wipe YES; bench ride only if it does not look really bad; ice slightly darker with stronger lines YES.
- [ ] Officials' skating (Max 2026-12-24: "the ref/ linesman skate kind of weird"): frozen upright torso on a running stride. RUNNING.
- [x] (in the team base 2026-12-24) Faceoff line-ups (Max 2026-12-24, marked picture): wingers side by side on the circle facing the dot, not face to face with sticks crossed. With the EA camera agent.
- [ ] Picture closer to the EA footage (Max 2026-12-24: "i was mainly interested in how we can get the graphics of our engine to look more like the EA footage"): contact shading, ice reflections, lamp shine, stronger lines, neutral colour, glass, crowd texture. RUNNING (coordinator).
- [ ] Longer, fuller skating stride like EA's (Max 2026-12-24: "in ea the skatesrs definitely have more of a stride, maybe we see if we can tweak animations"): next free agent, once officials' skating is in.
- [ ] New model: heads a bit too big for the body; cuffs loose, never tight at the wrist (Max 2026-12-24). With the model agent.
- [x] (in the team base 2026-12-24) Point celebration: a real pointing finger at the man who assisted, never a straight-arm salute; backwards shot at seed 3 144 s (both in docs/3D-NEXT-LEVEL.md).
- [x] TV Broadcast is the default AND ONLY look (Max, 2026-12-24): take the other looks out of settings, old settings and saves fall back to it, harness default too. Coordinator does it first after the restart.
- [ ] MAX'S RECORDED NOTES, 25 December, FIRST PRIORITY: docs/handoff/MAX-REEL-1225.md. A attack decisions: job 10. B defending, own-zone draw, puck past own goal line: job 11. C celebration arms, facing the shot: job 3; stance of carriers: job 2; near fans' black faces, fouls that show: job 9; camera stays on the foul: job 5. D loading screen, feed that follows, empty tribute board, E deadline day suggests and never closes: job 4. Max: "all in all MUCH better as a whole".
- [ ] 3D team, SECOND PASS, RUNNING since 2026-12-24 14:35 (plan: top of docs/3D-NEXT-LEVEL.md). Max: new jank on arms and hands (job 6, everywhere, first); pregame with dark house, light show, warmups, stats, rookie lap (job 8, new); heavy shadow off the crowd, love for crowd (job 9, new) and arena (job 4); freeze and stat out of goal replays (job 5); jobs 1, 2, 3 carry on. This replaces "crowd stays dark" and "freeze with a stat YES" below. State 2026-12-25 01:10: Max's copy is 575f911e (tag stops), 0 errors. New since 23:30: side step, jams, tips with wrists better than the old clip, scoreboard show, club logos on sweaters, near rows and thin posts, centre logo clear, soft reflections, replay opening and horn, first steps, stops and pivots per type, goalie shake fixed (32a104ab had caused it; 6c94cb52). JOB 8, 9 DONE. QUIET WINDOW 00:51 at dd01b44b: 8.3 to 9.2 ms a picture (109 to 120 fps), level with 174a0749; quality step longest 15.4 ms, three runs; at 4x slower processor wide High 44 ms, Low 31 ms: the PROCESSOR is the limit, no setting helps. Gliding: engine stays (37% vs 54%; the best small change cost 5% speed). OPEN: less processor work, target Low under 16.7 ms at 2x (job 4); full view covers intermission and final screens, FIXED in 036a70cd, not merged; Final card off the faces (job 5); post reaction, winning goalie stands up, celebration arms (job 6); backhands stay off unless clearly better, puck takes (job 3); heavy stop, knee jerks (job 2); band edges, sleeve cone (job 1). Then: second quiet window, critic round, before/after film with an honest shortfall list, full suite, save backup, into improve-loop. **ANTI-JANK SWARM since 2026-12-25 02:27 on Max's order (plan, his eight faults, owners: docs/handoff/ANTI-JANK.md); new features wait.** State 06:10. Max's copy: tag rocking, f2c9e4da (floating men, sleeves, rocking carrier, pregame before condensed highlights; 0 errors); next copy, tag steady, being built from ca5caa0f. MERGED AND GREEN since: stick snap on passes fdd7b87f, head step 9d7fadf6 (p36's turn cured, seen on the real model at 60; choppy pace not filmed), near boards and bigger men from overhead 35100171, even pace with a "Frame pacing" choice in the gear menu 5df93501 (Steady is the default). THE LURCH (Max 04:29, first priority), two causes: carryStand slides the carrier with his blade (job 10, being fixed), and trunk and hips follow each push at once (job 2, fix written, films and meters open; must not flatten the stride: job 11 measures ours against the NHL's lean and swing). WAITING: bottle 764d1caf, which goes in together with job 6's goalie fix; letters 086baaa1 and cloth fe3739e5 (job 1); men through men (job 8); chicken wing (6). NEXT: fuller stride (lean and swing as in the NHL), fight's gloves and fists (9), linesman at the dot (8), endzone view (5), top glove trailing the stick (3 and 6), hitch at match second 146.4 (4; points to something the match screen puts up). Before Max records (about noon): a tested copy with the lurch fixed if it holds. AFTER THE JANK: breakouts, defender-to-defender passes and a quicker puck (job 10). NHL play study in docs/NHL-PLAY-STUDY.md on job 11's branch (fast carries built, switched off; YouTube asked for a sign-in, stopped). State 25 Dec 10:30: base e30a2f5c green, Max's copy is f99fa363 (tag morning). IN: all three parts of the lurch (carrier 41 to about 2 a minute; back and hips; lone leg throw), even speed between frames, foot snap, skates stay down, letters C/A, cuffs and bench bellies, bare fists, dropped gloves, walk to the box, climb over the boards, stick clear of the trunk on passes, goalie on his knees, endzone view about 5 a period, no freeze at the first goal (95.9 to 12.6 ms, quiet run 09:52), gloves on the stick. OPEN: trunk nod (job 2), last beats of the climb (job 8), low glove (6), tips' wrists (3), endzone corner swing (5), carrier pushed from behind and team-mates' look-ahead, engine, after recalibration (10), fuller stride (11 + 2), automatic quality does not climb back (4).
- [ ] 3D team first pass, started 2026-12-24 04:00, seven jobs (agents: 1 acbe7cf5 body, 2 a17ed569 skating, 3 a0707e84 actions, 4 ad564dde arena, 5 a8e56128 cameras, 6 ad36620e goalies, 7 a7e0d5da truth of play). Coordinator merges each green round into worktree-agent-a59abcc051ee061f3. At 0654df32 (12:40, engine and 3D tests green): cameras r3, skating core r3 on, arena r3 with full stands in every camera, faceoffs, passes, stickhandling, board battles, backhand puck, goalies r3, bodies r2b, scoring 3.10 goals, .907, PP 19.7%. Job 7 (truth of play) DONE; coach matrix on this engine: Shell weakest (-17), Trap close (-4), Forecheck level (+1), +/-8 a system. Max, 24 Dec 13:20, on the broadcast film: "this looks so much better, my only note is i'm still seeing some weird bending arms / hands particularly in celebrations and people on the bench" (job 6 has it). Blocks Max's version: slow men's feet slide (26% on seed 5 against 18.9%), processor time against b2161f61. Then: full suite, before/after film, his saves backed up, whole_* files copied. Plan and owners: docs/3D-NEXT-LEVEL.md. Goalie positioning and animations have their own agent (Max, 2026-12-24). Limit is the PC (82% processor, 12 GB memory left, a dead process holding 31 GB until a restart). After the restart, six agents, each owning its own files: 1 player model; 2 cameras, replays, faceoffs; 3 skating stride and officials; 4 arena: crowd, glass, boards, benches; 5 cloth, skin and gear materials under the new light; 6 frame rate and a critic that judges every build against the EA footage. Coordinator: light, ice, merging. First come, first served as today's four finish. IN THE BASE so far: job 1 round 1 (loose sleeves, 90% head), job 3 round 1 (point, 8 shots), job 4 round 1 (arena, crowd, glass), job 5 rounds 1 and 2 (faceoffs, replays, wide camera, graphics), job 7 steps 1 and 2 (backwards shot 6 of 522 to 0 of 466, missed shots, rebounds, late goals). Since then also: job 1 round 2a (sleeves on the glove, black folds, visor, gloves), job 3 round 2 (passes, receptions, idle life), job 4 round 2 (worn ice, scoreboard, light on men), job 6 round 1 (goalies), job 7's slot fix (76.3% shot, 3.9% passed back). OPEN: tripFall test red until a fallen man slows down (job 7); frame cost of the new man +1.3 ms and arena up to +4.5 ms over the net must come down before Max gets it. Job 2's skating core is reviewed but stays behind ?core=1 until jerks and forearms are fixed.
- [ ] TV Broadcast look round 1 IN (fb434bb2); close cameras no longer crash with motion blur on the new model, carrier ring fades up close, near boards fade evenly. Asked Max: make it the default? Next: crowd readable in club colours but still dark, glass panes, boards' gloss, dark kits that keep their shape, clean skate marks in the centre logo.

## THE ONE LIST (2026-12-22). Work top-down; sections below hold the detail behind each letter.
Max, 2026-12-22: "continue with the list, with list updated based on recommendations from 5.6"; then, on new leagues for
the fictional world: "yes but we have an entire list before that i think included world expansion, ensure you dont neglect
things on the previous to do lists". So: earlier asks first, world expansion in its place, nothing dropped. An item leaves
this list only when it is merged AND looked at in the app, or Max cuts it.

**Now**
1. [x] 3D skating and animation study (docs/3D-STUDY-2026-12.md). Test fix is in, OFF by default (it did not clearly win).
   Max 2026-12-22: no animator ("i am one person making this game"); "i dont think the skating looks bad, it just lacks
   polish". Direction: a POLISH PASS on what exists, judged as whole pictures at the game camera, not on the jank meter.
1b. [ ] (ROUND 1 MERGED 2026-12-22, clip with Max; round 2 (RUNNING, Max 2026-12-22): "the one arm sticking out looks akward. just make them more relaxed but two hands on the stick"; one hand only in a full sprint or a poke check, and the free arm must not look awkward. ALSO (Max, same day) stickhandling: "right now the stick basically sits on top of the puck when they move they dont actually move it from their forehand to their backhand when they move". The speed surge per stride is only in the drawn body, not the sim's speed) 3D movement from real NHL footage. Max 2026-12-22: NOT the ice or the lighting ("i dont mean that i
   Also (Max, same day): "if a player like a defender open at the point is uncovered and calling for a pass they shouldnt be fully relaxed, its more so if they're for sure out of the play".
   **1c. (DONE 2026-12-22: board battles 96c5d301, net-front shoving after it) Board battles and net-front scuffles (Max 2026-12-22):** "with boards is it possible to actually make the boards a collider, and if a player hits into another player on the boards they'll react realistically, even if its just a board battle tie up between two players. anyway to pull that off?" Check what exists first (hits, netTie, brace), then boards as a solid wall for the body, a real two-man tie-up on the wall, and net-front shoving.
   Max on the 1d reel, 2026-12-23: "they all look better except for the one time on one knee i think the old one looks better with less windup". So the OLD
   knee one-timer comes back, short windup kept; do not lengthen it again.
   **1d. (DONE 2026-12-23, reel with Max: shots and passes, celebrations, starts, no more hovering, stickhandling body, and now the slap shot, the knee one-timer, falls and getting up. A tripping call now puts the tripped man on the ice and the puck loose, which changes games: re-check calibration, switch `TRIP_FALL.on`) Keyframed animations again (Max 2026-12-22):** "now that we have opus 5.6 i want to take a look at our keyframed animations again, can we make better celebrations, can we make more and or better animations for skating, shooting, stickhandling things etc". Start with a sheet of every clip we have, ranked worst first; no captured takes on the rig.
   **1e. DONE 2026-12-22 (fa051132, clip with Max; left: ~16 knockdowns a game looks high, check against real games). Hits that look like a true impact (Max 2026-12-22: "ya i want the hits to really look like a true impact"; next after 1c):** "will hit intensity be reflective of the velocity of each person involved in the collision". The engine already does it (closing speed, weights, strength: force 0.11 under 8 ft/s to 0.91 over 28; hitSpeed.measure.test.ts); the 3D view only gets the one force number, so the hitter barely reacts. Give both men their own share by speed and weight, and lighter bumps a reaction too. To check: about 16 knockdowns a game in that sample looks high against real games.
   **1f. (MERGED 2026-12-22; clip with Max. DONE 2026-12-23: stick shaft wear, softer light shadows, snow off hard stops and sharp turns, scoreboard, and one quality ladder for every effect (3D-ANIM-HANDOFF.md "3D leftovers"), reel with Max. Left: overall exposure. Board tint in the ice is OFF until Max says) Ice and the whole 3D picture (Max 2026-12-22):** "make the ice look better, like that real NHL footage clip you sent, and let it handle any other graphics improvements". RUNNING as its own agent (a third one, at Max's ask).
   mean the little intricacies of how hockey looks"); "pull actual NHL footage, analyze the speed of the plays / pace ...
   make our players look like players from that footage in terms of how they move, or even just little things"; "mainly in
   terms of animation"; "entertaining to watch but still grounded in simulated realism".
   How: follow single players through the 22 NHL broadcast clips in K:\rink-lab, next to ours at the same size; list the
   habits real players show and ours don't, how often and how long; build them in small rounds, each with a real / before
   / after clip. Every habit is triggered by something the sim is really doing. Our own animation: no captured takes
   played on the rig. Footage stays out of the repo.
   First look (2026-12-22, strips of 36 tracks from 6 games, by eye; the largest men in frame, so mostly the near side and
   off the puck): real men glide TALL with nearly straight legs; the stick is carried waist high off the ice, often in one
   hand, the other arm loose; they rise and drop within a second or two; the head and chest turn away from the way the skates
   point. Ours: deep crouch, two hands, blade down, whatever they are doing.
   Round 1 = tall glide + loose stick carry + rise and drop, driven by speed change and distance to the puck.
   SPEED FROM THE SKATING (Max 2026-12-22: "changes in speed based on momentum from skating"). physics.ts already has thrust,
   ice friction and turn grip fitted to real footage, but thrust is one smooth push. Round 1 makes each stride a push he can be
   seen making: speed rises on the push, holds on the glide, bleeds off when he stops working or carves. Average speeds and
   the calibration bands stay where they are; if the surge goes in the sim, re-run pace and calibration.
   Before building: count posture and hands-on-stick by speed and puck distance, far-side men and carriers included.
2. [x] (MERGED 2026-12-22) B draft plan, J re-sign day count. Staff advice on the clock now reads the same list as the plan.
   Picks wait for draft day (the Draft tab could run all seven rounds on May 5).
(LIMIT since 2026-12-23: up to 4 Claude agents plus Astra. Max: "you can do 4 agents now i have more usage".)
3. [ ] (RUNNING 2026-12-23: full-year playthrough of both worlds, fixing as it goes) Playthrough and review of everything merged 2026-12-22: full suite DONE at de83f4f9 (5,535 passed, 2 known failures: phase0
   expected the draft before the war room stop, test corrected; deadlineDay 'opens a live hub' lists a man worth -2.5 as
   shopped, for the deadline rebuild). Still to do: unseen screens (scout Finds, Dynamics
   ledger, the Wire, saved clips), old save loaded, BOTH worlds (fictional and real-roster).
   Look-around 2026-12-22 (scripts/dev/qa-bots/look-around.mjs, fictional, seed 424242, to Dec 20, no crashes). FIXED: every
   prospect was marked down the maximum for character (1-20 traits read as 0-100); locker-room feuds picked the calmest men;
   Trade Centre said the deadline had passed during the holiday freeze; free agents read HOT with 15 clubs in December;
   whole staffs were "Calm"; a phone call sat on top of the assistant GM's note.
   OPEN: about 30% of players are Volatile, up to 61% of one club (flat 1-20 trait rolls, generate.ts, offseason.ts,
   youthIntake.ts), do it with item 5; hidden consistency reads determination on the wrong scale (consistency.ts, about one
   point low for everyone), needs a sim calibration check.
   Old save (July 2026) loads, no errors; real-roster world played to Dec 15 2026 as Dallas, no errors. FIXED there: AI clubs
   never signed anyone after the summer (51 NHL-calibre men unsigned in December, real rosters; 4 fictional), now weekly, open seats
   only, same ask as the GM (seasonSignings.ts); the public ranking's column was headed "Our board".
   OPEN from it: a free agent's ask never falls in season (GM and rivals alike: Strome $2.4M in December), do with contracts;
   every scout starts on the whole draft class (24 of 24, each league "+21 more"); "Best player on the ice most nights for
   Winnipeg" about an 18-year-old; "close to done physically" at 18; Buffalo sent Helenius to Montreal for a package with
   Wotherspoon, check the return with the trading audit; most scouts and coaches read Motivator. Look-around 2026-12-23 (Dec 20,
   fictional, no errors): Dynamics, the Wire, saved posts with their clip, Recruitment all seen. FIXED: a clip that cannot be
   re-created no longer leaves an empty player on the post; the scouting desk said "no one has been there" of leagues eight
   scouts work, and that nobody had seen your pick because 5% of 4,836 eligibles were filed. For 4d: "Nobody in this building is
   hiding from 8 straight... knows what happens if that changes", "a skid is a stretch of bad luck until it is a pattern".
   Not yet seen: scout Finds with a find on it, the promise ledger with a promise in it, the toast fix.

**Next, from the evening plan and Max's notes**
4. [ ] (DEADLINE DAY MERGED 2026-12-22 with shared parts in src/renderer/components/meeting/; REGULAR STAFF MEETING MERGED 2026-12-22 (4,172 tests passed), see MEETINGS-DESIGN.md "As built"; SCOUTING, WAR ROOM AND BOARD MERGED 2026-12-22 (96c5a260, 5,658 tests passed); PLAYOFF STAFF MEETING MERGED 2026-12-23 (5,701 tests passed), picture with Max. Every meeting is rebuilt; left: Max's answers on the top-scorer question, sore losers and a studio picture) C meetings: Read, Bet, Payoff, Learn; war room pilot, then staff, scout, board. A meeting convenes only when a
   choice in it would change something. Season thread (bet, ten-game check, April settle): proposed in the design
   review, Max hasn't answered. INCLUDES deadline day as a TV broadcast (ticker, insider panel, breaking interruptions):
   Max 2026-12-22, "it can be included in our meetings fix since we're revamping the entire way we're doing these
   meetings to make them more interactive, better visuals, and more deep and engaging".
1g. [ ] **Look like real hockey footage (Max 2026-12-22, evening: "any way to make it look more like real life hockey footage?" and "celebrations still look goofy and bad").**
   Real frames beside ours, celebrations first, then the whole picture (camera, lens, exposure, colour, blur, ice). Same evening: hits "look better";
   ice: "maybe try some reflections for ice? Just no overly distracting shadows?" (this replaces the 14 December "off"): try soft ones, no hard shadows.
   Max, same evening: "like real hockey footage" means "photoreal footage like frome a graphics perspective"; for celebrations "we might need vid
   references of hockey celebrations ... and either mocap or just study it". Real sheets are in K:/mocap-lab/work/nhl-ref/celly (hi_20, hi_21 best):
   tall and gliding, arms fully out, stick UPRIGHT in one hand with the blade up. Ours crouch with bent arms and a low stick.
   Max's pick (22 December, from the celebration reel youtube Ic3lI2frm7k): "swipe , drag, snipe are the one knee sliding celebrations i like",
   "the rest can be more simple, like the fist pump point", "or a stick raise"; also "get outta here and cant stop me good as well" and "swipe and pump" (reel at 402, 416, 438 s). Our own versions of those moves, never EA's motion traced or captured.
   Photoreal plan (mock-up build/3d-look/tv-mockup.jpg), in order: 1. TV colour, softness, light pan and player blur, as a new look "TV Broadcast" beside
   Arena Lights; 2. crowd DONE 2026-12-22 (lit from above and unevenly, dim seats, a few phones; tv-crowd.jpg), KEPT DARK (Max, 22 December: "I liked the darkened crowd though"); 3. near glass, posts and heads in the
   foreground DONE 2026-12-23 (glass and posts were in; two rows of fans now fill the empty ring on the camera's side, low enough to hide no ice; tv-near-side.jpg); 4. cloth folds DONE 2026-12-23 (tv-cloth.jpg), skin DONE (the visor no longer greys the face, every look), pads fine as they are (puck marks tried, too small to see); 5. soft ice reflections, centre-ice art. Zoom settled (Max, 22 December: "we have the director camera preset now which changes angles for us"): the wide camera keeps its distance. Step 1 is in as the "TV Broadcast" look (no pan blur: Max found it smeared the rink, 15 December).
   Depth of field is in for TV Broadcast (Max: "closer cameras could have lower aperature"): lensBlur.ts, off through a helmet and once quality drops.
   Ice toned down (Max: "the ice looks a bit overly bright"): whites held by the lens knee, 223 to about 207 of 255; soft board and player reflections on. No hard shadows DONE 2026-12-23 (softShadow.ts).
   Max, 23 December: celebrations "are starting to look better but still issues with where the stick is during celebration for some of them": FIXED 23 December, Max to judge build/3d-look/celebrations-sticks.mp4: raised sticks were forced to the butt end (now held partway down the shaft, as authored), came down 70 to 130 degrees in one frame (now about half a second), and low ones sank into the ice.
   Max, 23 December, other calls: playoff staff meeting asks about their top scorer ONLY when he is a true star, and rarely (Max does not much like that question); sore-loser staff are my call: a few, by personality (BOTH BUILT 23 December: only one of the league's five best scorers, then not again for up to three springs; most fiery staff and a few others make excuses for a miss);
   deadline day keeps the press-room picture; Lists stays under Recruitment. Jersey cloth motion (springs on hem, back and sleeves, one skater first) offered, no answer yet.
   Celebrations DONE 2026-12-22 (Max judges the reel): swipe, drag, snipe, both arms up, pump and point, stick raise, glove to the ear, get outta here; in both models.
   Owner meeting DONE 2026-12-22: no time without evidence he listens to (one reason if patient, two if not). Time plus a playoff promise in one meeting: Max doesn't know, so it stays.
   Morale: "make it a factor to consider but not something super annoying": a badly run room should cost something you notice, without nagging. DONE 2026-12-23 (roomTrust.ts): seven or more men sore about how you handled them and the whole room cools; one warning a season; a well-run club's season is unchanged, a wrecked one's mood goes 59 -> 56 and 55 -> 49 on two seeds.
4b. [x] (MERGED 2026-12-22; career tests 1,799 passed; ask Max about a studio picture of its own) Deadline day, round 2 (Max 2026-12-22): "make it more entertaining and easy information displayed + feel like the world is
   alive and deals are actually being made around the league - and same with other teams inquiring about your players and NOT
   just your really good players". Calls on depth men, prospects and spare parts too; deals around the league visible as they
   happen; information readable at a glance. Studio still photo, rival trades below a full takeover, about two questions a day: yes.
   Staff meetings: 6-7 a season, ten-game verdicts, delegated staff may move men up and down without waivers: yes. Thin out the
   clipped openers ("Hm.", "For what it's worth.").
4c. [x] **Shoot from the slot** (done 2026-12-23, `docs/SLOT-LOOKS.md`: passed back 15% to 5%, wasted 10% to 2%) (Max 2026-12-22): "there's still so many times a player will get a great position in the slot and pass it backwards
   instead of just shooting". A repeat (14 December: "they'll get into the slot, but wont shoot"), so the SLOT_SHOOT and DANGER rules in
   src/engine/agent/brain.ts are not enough. First count, over many games, every open look in the slot that ends in a pass going away from the net,
   and why each was chosen; then fix. Keep shots, goals and save % on the real numbers.
4c2. [x] Slot shooting follow-up, too many attempts never reach the net (2026-12-23, docs/SLOT-LOOKS.md). Attempts 87 -> 73 a team-game (NHL 61), misses
   29 -> 20 (NHL 14), shots on goal, goals and save % in band. The "45% blocked" was a counting mistake (misses left out): it was 30%, now 28%.
   Cause: soft chips out of our own slot landing on their sticks; the man under pressure now clears it off the glass.
   Open: misses still 20 (more aim breaks shots on goal), second shots after a save 8 (NHL 3.5), zone entries 91 per team-60 (estimated band to 80), hits 27.8 (to 26.2).
(3D LEFTOVERS MERGED 2026-12-23, 6906549e: falls, old knee one-timer, snow, soft shadows, stick wear, scoreboard, quality steps. MERGED b22f8992: the meter rose because the simulated games changed, not the 3D; snaps cut by about 40% (17.99 to 11.2, 13.73 to 8.0); 3D quality setting Auto/High/Medium/Low.
    To do: Settings still offers "Mocap animations (experimental)", which Max found horrible 2026-12-20; take the switch out before release.)
4d. [x] (MERGED 2026-12-23 e.v. into the session branch; round 2 RUNNING: days read as games, goals bunched at 19:59, Wrapped, camp and league talks. MAX TO SAY: real LTIR rule, longer injuries) (FIRST ROUND BUILT 2026-12-23) **Nonsensical prose, a full read-through** (Max 2026-12-22, for later): "we need to address a lot of the nonsensical sounding prose". Example (home
   card, build/prose-crosby-hughes.png): "Sidney Crosby brings up Jack Hughes. The move to the second line has him down. He won't make a thing of it.
   He'd like to know what gets him back up." (moodReactions.ts rw.md.3). Wrong with it: the headline says nothing and "brings up" reads like a call-up;
   "him" could be either man; "has him down ... back up" is a riddle; nobody says it; the card is tagged CONTRACT though it is about ice time; the chips
   under it are cut off mid-word. Do: read real generated text from a season on both leagues out loud, source by source (mood, feed, inbox, meetings,
   scenes), list every line a hockey person would not say or cannot follow without context, fix by pool; each item must make sense on its own card.
   FIRST ROUND BUILT 2026-12-23 (merged). Injuries are told in time, not games: the clock drops one a
   league day (measured, both leagues: a man shown as out 8 to 14 misses about five club games), so every screen says day-to-day, about ten days, three to
   four weeks, and a count of club games comes from the schedule. Also fixed at the generator: the 8-straight lines, big-league praise and "close to done" on
   an 18-year-old, "nobody of ours has seen him", ratings in offer sheet advice, "Strong read" with no scouts, the First morning note in December, the
   Crosby/Hughes card. Read-through of a season on both leagues: coach quotes, match reports, scouting reports and summaries, Home's week, analyst lines and
   the most seen Feed lines rewritten; plainWords.test.ts guards the classes. The quick sim stamped the late empty-net goal with the game clock ("58:24 of
   the third"); it now keeps the period clock.
   SECOND ROUND BUILT 2026-12-23 (same branch, waiting for merge). Quick-sim goals in a period now fall in order, with time for the
   faceoff; scores and player stats are identical (goalClock.measure.test.ts). Days are no longer read as games: match rust, the trade discount for a hurt
   man, who is out of a club's depth chart, the summer's injury and retirement effects and the development outlook all count club games off the schedule
   (daysAsGames.measure.test.ts). Scouting write-ups are full sentences, the notes on a find card stay clipped. League trade reasons, development camp and
   Season Wrapped rewritten. LEFT: prospect tournament notes and the World pages were read, not rewritten; German and the other languages have no pools for
   most of these lines yet. BUILT (Max said yes 2026-12-23): LTIR needs 10 games and 24 days; injuries take real recovery times, 40% fewer of them, about 101 games lost a club as before (100); 51 absences of 25+ days a season against 7 (one fictional season). Tests finishing. FOUND:
   about 22 of 4,000 quick-sim games are won in overtime by two goals, because both shots of one shift can score after the winner.
5. [x] (MERGED 2026-12-22, fb7fd81d) U morale and dynamics depth. Open with Max: should a badly run room hurt more (default: stays forgiving). Found on the way: offerSheetAdvice prints raw ratings ("He is a 82 in his prime"), fix with the next text pass.
6. [ ] X 3D frame time, profile first. PART 1 DONE 2026-12-23 (7a533de0): JavaScript sets the pace, not the graphics card (about 18 ms a frame at 1080p on the busy PC, 6 of it drawing). Fixed: the first body check of a match froze the picture 43 ms (physics waking up); shadow pass looked its shaders up 57 times a frame; hands solved under clips that replace them (updates 10.8 to 9.8 ms). LEFT: read it on a quiet PC, the hand-seat search (seatTop), shadow draws (about 200 a frame for two lights). Quality steps for the newer effects DONE 2026-12-23 (qualityLadder.ts; also fixed: the big shadow maps never shrank on a slow machine). Players can now pick it: Settings, "3D quality" Auto / High / Medium / Low (2026-12-23).
7. [x] D lists: purpose lists, tiers, notes, tags, auto-sort, spreadsheet tools. BUILT 2026-12-23 (LISTS-DESIGN "As built").
8. [x] (2026-12-23: first round built, docs/STORIES-IN-NUMBERS-DESIGN.md "As built"; still open: findings in meetings, trades, contracts; odds, race and rerun shapes) E stories in the numbers: private analytics staffer, public writer, better Data Hub, Wrapped.
9. [x] A.5 scouting fun layer + scouting numbers. BUILT 2026-12-23 (docs/SCOUTING-FUN.md): clues on the Scout Report tab, "Back him", who else wants him on
   draft night, one payoff mail years later; finds now spread over the department; first-round regulars 68% to 63% (real 65%). STILL OPEN: the top ten's star rate did not move (19% to 16%, real 33%), it makes no more
   stars than before (kids fall short of their ceilings: item 10's development pass), and picks 21-32 become regulars too often.
10. [x] MERGED 2026-12-23. G design gaps: System Fit line, development outlook and second development pass done; trap and shell nearer level but NOT level (-26 -> -13, -28 -> -8 pts a season). Details in the "Design gaps" line below.
11. [x] F staff contracts. MERGED 2026-12-23, full suite 5,919 passed (docs/STAFF-CONTRACTS.md): Staff > Staff Deals, pay and terms for everybody, a May and June window with haggling, rival clubs, a staff budget, the assistant GM on a switch, other clubs' staff moving 9-18% a summer. NOT DONE: no multi-year read on scouts with real finds asking for more (finds take 4+ seasons to be judged; unit tested only); pay is judged, no source.
11b. [x] BUILT 2026-12-23 (docs/STAFF-CONTRACTS.md, "The Job Market"). **Staff job market like the Free Agents page** (Max 2026-12-23): "1-20 and ensure there is a job market for finding staff similar to how our free agents
    page looks". One full list of everybody looking for work, front and center (head coaches, assistants, scouts, assistant GMs, physios, analysts, former
    players), a tag per job, filters (job, stars, price, nation, specialty, 1-20 attributes), sorting, the men we have on the side, a click through to the
    profile, offer and haggle from there. Today it is three separate panels. The 1-20 attribute sheets on staff profiles STAY.
    Pay: scouts $85K-205K by EXPERIENCE ("scouts should be in that range depending on experience"), not only by quality; head coaches may vary widely.
11f. [x] **BUILT 2026-12-23** (FARM-SYSTEM.md "Where they play next"; full suite pending). **Prospects choose where they play next** (Max 2026-12-23, fix later): "i want prospects who are in the system to make informed decisions in the
    offseason on where they will go play, and maybe can be some point where you get to give some input on what you think but its still their decision".
    Seen: Teddy Halvorsen, D, 19, three stars now and a top-pair ceiling, drafted, still in the NAHL; Sean Hewdale, C, 18, top-six ceiling, 50 points in
    48 NAHL games, same. Wanted: a prospect who pops off moves to a better programme for his development (NAHL to USHL, CHL or NCAA), and the real routes
    exist, CHL to NCAA included (allowed since 2025-26). Each summer he weighs level, ice time, school, home and how near he is to the pros, and says why.
    The GM can give his view (a talk or a call); it counts for something, more if he trusts the club, but the choice is the player's. Check the real
    age and eligibility rules first, and how often real draftees move, so the leagues do not empty out. Goes with the In the System panel.
11e. [x] (2026-12-23: fairer contract pricing plus salary kept in trades, docs/VALUE.md "Bad contracts and kept salary") **A good player on a "bad contract" can hardly be traded** (Max 2026-12-23, fix later): "its nearly impossible to get rid of a player deemed 'bad
    contract' even if they're a good player". Seen: Pavel Dorofeyev (about $11M, PIT) for Boston's 2032 7th, Boston with $22.3M of room: rejected, "nobody bids".
    A club with room should take a good player at a price, more so with some salary kept or a sweetener; only a truly dead deal should be this cold.
    Same screen contradicts itself: "young top-six winger" is on Boston's needs and he "does not touch their need"; "we win this on paper" beside
    "well short"; check what retained salary does to the answer. Measure against real trades of expensive good players (no deal a real GM wouldn't make).
11d. [ ] **Player models to a polished indie standard** (Max 2026-12-23: "i think that would give us the biggest boost to 3d"). Keep the bought model.
    **MAX REJECTED THE NEW SKATER (2026-12-23): "the new player models look awful, they have weird toad like necks...".** Do not merge f79c3518 as it is.
    Seen in proofs 1, 5 and 10: the jaw is too wide, the chin sits below a high closed collar, no neck shows, pale flat skin. Today's head is better.
    NEW COURSE, next free agent slot (continue acbe7cf56be7d4d4a): keep TODAY'S head, neck, face and helmet; drop the MakeHuman head and its six faces.
    Put only the parts that beat today's on him: gloves, skates, jersey cloth, with an open collar that sits low on the neck as today's does. Each new
    part must win a side-by-side at the close camera and the game camera, or today's part stays. First picture to Max: head, neck and collar only.
    MAX'S TARGET LOOK (2026-12-23, "this model is a good ref for what i want"): cgtrader.com/3d-models/character/man/ice-hockey-player-with-equipment-rigged.
    What it does right: long neck out of a low V collar, broad padded shoulders, boxy sweater hanging straight to a clean hem, wide short pants, round
    shins, a calm realistic face with a readable jaw. It is $14.99, 11,717 polygons (ours 45,542), rigged, head/helmet/gloves/sweater/pants/socks/
    skates as separate parts, FBX + BLEND. Weak: flat thin gloves (ours are better), one face, one skin tone, kit like a real club's (repaint in ours).
    Licence (Royalty Free, no AI): fine inside a sold game if players can't get at the files, so they must ship packed, not as loose .glb (asar is off
    today); never in the public repo, never to an image or 3D generator. MAX BOUGHT IT 2026-12-23.
    Zip in '3D assets/', unpacked in assets/3d/incoming/cgt-skater/ (both git-ignored). Being fitted to our rig by the model agent; first picture = head, neck, collar.
    Checked: 7 separate parts, own textures, 61-bone rig, no animations. To fix: blotchy pants paint, plain gloves, possible maker's mark on the helmet.
    FIRST PICTURES WITH MAX 2026-12-23 (branch worktree-agent-acbe7cf56be7d4d4a, 268fc91e, off by default, not merged): head, neck, collar good; asked: right head, and which
    helmet (I'd keep today's). BODY FIXED 6ec15b99, sheets and clip with Max: arms, bands, collar, 34,670 triangles, same speed.
    RUNNING: pants (read as basketball shorts), waist and hem, stick through body 6 against 4, then a sheet of eight different men.
    HEAD APPROVED (Max 2026-12-23: "yes right head, is it possible to use qwen to get variations of the face"). Route: Qwen invents faces from TEXT ONLY,
    our own scripts fit them to the head. The bought model is licensed "No AI": its face, textures and renders never go into any generator, local ones
    included. Goal: the man in 3D is the man on his portrait (item 20). MAX WANTS IT (2026-12-23: "making the portrait match the face in game would be really cool"): the full face pool waits until this is proven. Helmet: today's, unless Max says otherwise.
    BODY BEFORE FACES (Max 2026-12-23: "the body definitely doesnt match the face rn though", "looks kind of like old playstation graphics"). Missing: folds (cloth
    simulated in the hockey stance and baked, wrinkles that follow the joints), fine knit, dyed-cloth colours, stitching, panelled pants, contact shading. RUNNING: one
    sweater in one stance first, white and dark; pants, gloves, socks after that; then the pilot of eight faces. Up to about 55,000 triangles close up.
    More from Max, same evening: "the light also looks baked into the texture"; "remove the toon shader on the stick"; "the new skates dont look as good", "cant we use the
    skates from the model i bought"; and, with a close front view of the untouched bought model in Blender (its helmet on, one side lit, one in shadow): "face should look like
    this in game". Done: the stick's dark outline is gone and its edges are rounded; players now receive shadows (small gain by itself). NEXT, mine: arena light with far less
    fill and stronger banks (player-light.mjs, ambient x0.25, surroundings x0.4, banks x1.9, back lights x1.5 looked best), plus why today's own model looks better in Blender
    than in the game. RUNNING, model agent: the WHOLE bought model, untouched, on its own 61
    bones, which follow ours (scripts/blender/skater/drive_whole.py); Max wants its helmet and its body look too. The arms are not right yet in the first poses (Max: "the
    arms already look messed up"): a sleeve through the belly, bent gloves, jagged stripes; they need our stick grip solved on his arm lengths and a finer sleeve mesh.
    ENGINE (Max: "can we make htem look as good as the model looks in cycles?"): yes. Same model, lamps and camera in three.js, Eevee and Cycles are near twins
    (build/player-model/match/three-vs-blender.jpg, scripts/dev/render3d-harness/lab.html). So no path tracing; the gap is our arena light, tone curve (ACES, not AgX), the
    painted glow on skin (ownerKit.ts ~740) and plain reflections. First light try (banks x1.9) washed out the ice: taken back. LIGHT DONE, sheet with Max (`build/player-model/light7`), ice 221 to 212. AFTER THE PC RESTART: rerun the full suite (`suite-next.sh`) on the newest head, then ship; FACES PARKED (Max 2026-12-23: "dont worry about faces right now, i want to focus 3d graphics and getting the new player model first"); scars RARE when they resume. Built as: AgX curve, strong banks, little fill, a third of the
    painted skin glow; crowd still dark. RUNNING: a study of a full EA NHL 27 AI v AI game against ours with a ranked plan (docs/3D-EA-STUDY.md), Max's target "as close as we
    can". UNREAL: dropped (Max 2026-12-23: "lets forget unreal engine then , maybe in the future").
    PLAYTHROUGH MERGED (item 3). Left from it, worst first: "NHL" in fictional text (captions.ts, prospectMoves.ts, gmLegacy.ts, gmRetire.ts); top forwards at 25 to 31
    minutes; 18 to 30 clubs bidding on nearly every 1 July free agent; incoming-call cards over the lower-right buttons; press on an April elimination on 29 May; season-start
    and spring years mixed in history; a 35-20-5 club called mid-pack; empty areas in season review and war room plan; Market column cramped at 1280; six odd lines (4d).
    From 4d round 2: 22 of 4,000 quick-sim games are won in overtime by two goals; third-period last-minute goals still low (2.08x, real 3.69x).
   Stage 1 MERGED 2026-12-23: jersey, pants and socks reshaped (stage1-*.jpg). Max on it: "looks like small changes i mean full on rework but keeping same rig".
   Full rework, first skater built 2026-12-23 and sent back (face, shins, gloves, forearm gap, sleeve number, broadcast silhouette). Max the same day: "it should be using references to make the assets"; "the helmets should be modern , the old helmets we had were fine i think" (today's helmet stays).
   So: a NEW skater head to skates (face, helmet, pads, sweater, pants, socks, gloves, skates, stick) on the same skeleton and clips. One finished home skater first, behind a switch, for Max to approve; then away, goalies, officials, bench. This replaces "keep the bought model".
    Found: his whole outfit is painted at 512 px (source art is 4096), and the sweater has 835 points. Proof in build/player-model/before-after.png.
    DONE 2026-12-23: glow removed (Max's pick), (a) sharp kits, (b) rounding on the ice. A DEDICATED AGENT has the rest (Max: "all aspects of the player + equipment");
    Tripo Studio connected (200 free credits), commercial use confirmed by Max 2026-12-23.
    (a) sharp kits: one team sheet at 2048+ shared by the club, plus a small sheet per man for number, name and crest (not one big sheet each:
    memory); clean stripe edges; normals 2048, gear 4096, with a lower setting for weak cards. (b) roundCloth.ts on (off today), same for gear edges if it shows.
    (c) a real hem and cuffs, folds that follow the pose. (d) heads: skin, eyes, several faces and hair. (e) gloves, helmet, skates, stick materials.
    Qwen: plain repeating cloth, leather and tape pictures from our own prompts only; never the bought model or its textures or renders.
11c. [x] ON FOR EVERYONE 2026-12-23 (checked on a knockdown, a pin on the boards, an open-ice hit and the wide camera). Checked on the new jersey shape in stills (11d); clip-through meter still to run. Jersey cloth motion (Max 2026-12-23: "yes") APPROVED for everyone 2026-12-23; check big hits and the wide camera, then turn on: hem, back and sleeves on one skater first, side by side; drop it if it isn't clearly better.
    Settled the same day: stars and grades stay under the scouts' clues; PuckModel's teasing tone stays; the analyst's lean stays spelled out.
    Two backed kids a class: yes (Max 2026-12-23). Celebrations "look better" (Max 2026-12-23).

**World expansion (Max's yes 2026-12-22)**
12. [ ] **MERGED 2026-12-22 (6ae3d76c); full suite on the merged game running. Late picks MERGED 2026-12-23 (49f935d8, full suite running): R3-7 picks who become regulars, AI clubs 20% import / 17% fictional (was 59%), GM by stars 37% / 42%; fictional league opens at the import's level. Trades fixed 2026-12-23: 105-132 a year, 20-26 on deadline day (veterans got real no-trade clauses, the day got a ceiling; WORLD-AUDIT.md). Late goalies and elite scouts DONE 2026-12-23 (docs/SCOUTING-ACCURACY.md, last section): goalies 45% to 30% of star-led late picks, 12 elite scouts 39% against 36% for 9 typical (skaters only 29% against 22%). OPEN: a 3-man staff still reads stars about as well late (38%), because the shared blind spot is most of the miss.** Junior, college and European leagues for the FICTIONAL world. The 2026-12-20 world work ticked under Done only
    covers the real-roster import; the shipped league has none (docs/DESIGN-REVIEW-2026-12.md). Fictional names only.
    WORSE THAN THOUGHT (2026-12-22, seed 61222): there is no draft class to watch until the summer, so a club's scouts see NOBODY
    all season: 0 of 254 kids at the war room. Scout finds, spreads, splits and Our board are empty in the shipped game.
    Asked Max whether this moves to the next slot.
    Done when: under-20s on opening night back near the 2025 level, AI clubs above the floor, free agent class steady,
    and In the system, regional scouting, call-ups and World Juniors all work in a new fictional career.
13. [x] World leftovers, BUILT 2026-12-23: college class years (right on day one, four seasons, shown on lists); a page per Settled 2026-12-23 (Max left both to Claude): eight Go see him trips a season stays; a bigger scouting budget does NOT get extra late-round help, so gems stay hard to find.
    country (World > International, and wherever a national team is named); Go see him (eight trips a season, docs/SCOUTING-FUN.md
    section 6); standings spread over six seasons each, import 19.6 to 16.1, fictional 17.6 to 15.5 (ten real seasons: 15.5).
    International overtime is by round. The queue said 10 minutes in the group; the real rule is 5 in the group, 10 in the
    knockouts and 3-on-3 to a goal in the final, so that is what was built. ASK MAX if he wants 10 in the group anyway.
    NOT DONE: the shootout is still best of three (the IIHF shoots five).

**Approved earlier and NOT found in the code on 2026-12-22 (they had fallen off this list)**
14. [x] Ironman mode toggle, BUILT 2026-12-23: chosen at signing; one save file, written within seconds of any change and when the window closes; can be left once, for good (lib/ironman.ts, ironman-snap.mjs). APPROVED 2026-12-22 ("Yes to Ironman mode toggle"). Difficulty options, starting scenarios
    and clubs changing owners: CUT by Max 2026-12-22.
15. [x] Rival GM nemesis: CUT by Max 2026-12-22.
16. [x] Deadline-day TV feel: moved into item 4 (Max 2026-12-22).
17. [x] One screen for everything delegated, as a tab under STAFF, plus sim speed controls, BUILT 2026-12-23: Staff > Delegation (DelegationScreen, engine getDelegation); pace and stops for +7d and To game behind the button by the sim controls (simStops.ts, simDay; delegation-snap.mjs). APPROVED 2026-12-22.
18. [x] In-game roster editor and custom league rules, BUILT 2026-12-23: title menu or New Career > Roster editor (saved as a mod folder of your own, export/import as one file); New Career > League rules (season length, overtime, cap growth, longest contract, draft rounds). How it works: docs/WORKSHOP.md §7 and §8; roster-editor-snap.mjs. APPROVED 2026-12-22.
    Possible later step: editing inside a running career (it would undo Ironman and the scouting fog).
19. [x] Hockey soul leftovers (2026-09-26), four of five BUILT 2026-12-23: outdoor games, goalie confidence, lasting marks
    EXPANSION DRAFT: AFTER RELEASE (Max 2026-12-23: "wait on expansion plans"). The plan stays in docs/HOCKEY-SOUL.md; build nothing of it before 1.0.
     OWN MATH FUNCTIONS IN THE ENGINE: LATER (found 2026-12-25 by job 4): log, exp, sin, cos, atan2 and acos differ in the last digit between V8 versions, so after an Electron update the same save may play its NEXT game differently (saved replays hold the play itself and are safe; nothing breaks). Our own versions would cure it, but every seeded game changes once and calibration must be rerun. Until then: do not update Electron close to the release without a full calibration run.
    from events, old players on staff. Audit table, how each works and how often it happens: docs/HOCKEY-SOUL.md.
    [ ] The expansion draft is a one-page plan there: it needs a 33rd club. Max to say whether it is for 1.0 or after release.
    Found on the way, not touched: an injury heals by the league day, so a man listed as out 27 games misses about 13.
20. [ ] (PARKED by Max 2026-12-23, plumbing waits on worktree-agent-aabfd989c0e5c2f08) Faces: a portrait pack for the fictional players and newgens; Utah colours unsourced.

**Release must-haves (docs/RELEASE-PLAN.md; content lock 2027-03-01). Slot these in alongside, they can't slide**
    Before release: assets/scenes/title.png (Max's arena at night, on no screen today) still reads THE SHOW on the sign; new
    sign or leave it out of the package. The four fe-*.png menu backdrops were retaken 2026-12-23 with the DYNASTY ice.
21. [x] Type errors to 0 MERGED 2026-12-24 (2da7151c); the ceiling is now 0 web / 0 node. 23 and the crash log of 24 came with it; unused mocap code is still in src/render3d. Shot and rebound realism ON ITS BRANCH 2026-12-24 (docs/SHOT-REALISM.md): missed 19.4 -> 15.0, second shots within 3 s 5.2 -> 2.7 (NHL 3.0), last minute in the quick sim 2.1x -> 3.1-3.4x; entries needed no change; attempts (68 v 61) and hits (27.4 v 22.5) open. 22. [~] Licence audit and third-party notices (notes below). 23. [ ] AI and press-key
    settings hidden in the build: verify. 24. [ ] Clean-machine Steam install and crash log. 25. [ ] Localization: prose slices.
26. [ ] Teenagers' work ethic of 1 in the mod. 27. [ ] First-hour calls still open with Max.
    22, done 2026-12-23: every npm package, font, sound and office model that ships is cleared; scripts/release/notices.mjs
    writes THIRD-PARTY-NOTICES.txt (stops on a licence nobody has read); only files named in electron-builder.yml ship (before,
    the raw bought 3D packs, seed images and agent settings would have); the office, arena and sound art now goes in (an
    installed game had none of it); `npm run dist` ends in scripts/release/check-package.mjs. A real package passed: 504 MB.
    MAX, 2026-12-23: "we need to focus on getting the game ready to ship in terms of quality first". Quality items before paperwork; do not ask about the song again until
    the release checklist (made 2026-12-06 per the file tag; fine if Max was on a paid Suno plan that day).
    22, left: (Suno check done, Max 2026-12-27) source of each assets/scenes picture;
    the CC BY names on a credits page in the game: DONE 2026-12-29 (Settings, Credits tab; credits.test.ts holds it to the notices). The Fab packs are fine to ship while yearly revenue is under $100k.
    24, found: the .exe still says Electron, because electron-builder cannot unpack its Windows tools without the right to make
    symbolic links (try rcedit in an afterPack hook); the game has no icon; assets/music holds only the title track. Never start
    a packaged build on Max's account: it ignores HOCKEY_USER_DATA and opens the real saves.

**Last, as Max ordered**
28. [ ] P card system polish (design doc and mock reel first).  29. [ ] Q sound effects.

## Running
- [x] (MERGED 2026-12-22) A. Scouting realism fixes 1-4: wider dev spread, shared blind spots, certainty needs several scouts, fewer 4-star reports; late gems flagged beforehand 41%->25%, 4-star+ reports 89%->74%, one-scout certainty 76%->0%. Open for Max (SCOUTING-REALISM-DESIGN.md): regulars by round still high (R1 87%), our board 2x better than public (0.75 vs 0.34), top-10 star rate fell 50%->30% (real ~59%), autopilot dev audit to confirm
- [x] (MERGED 2026-12-22, 1c102934) C first step: meeting voice sheets (docs/MEETINGS-VOICES.md), take model (meetingTakes.ts), 22-exchange sample sent to Max (docs/autopilot/meetings-sample.md). Open for Max: splits all one scout pair; most kids seen by one scout (ties to scouting realism step 3); late-season slump takes harsh. Pre-existing failures on 51ebb7cd too: deadlineDay 'opens a live hub', firings 'new GM different operator', phase0 'Apr->Jun gap staged'
- [x] (MERGED 2026-12-21 into improve-loop; 1367 tests green, tsc 175/156) Development audit (built on worktree-agent-a6f3bb1c03d7a257a 7d502033): ceiling vs peak 0.75 to ~0.66, F/D peaking at 28+ 0% to ~30%. Held: average rating runs up to 1.2 high mid-career; agent levelling it on fresh seeds, checking goalies and non-NHL games
- [ ] Kit leftovers: Utah hex unsourced; no portrait pack ships yet (faces for database + newgens)
- [ ] Development leftover: mod gives most teenagers work ethic 1 (unrated?) and the older growth formula reads it as lazy; own calibration pass
- [x] Free agency 'Skip to July 8' (Max's yes 2026-12-21): plays the market days in one press, stops early for an office scene, a new trade offer or a counter-offer waiting on him
- [x] (2026-12-21: no AI club over on opening night, floor 24 > 5 imported / 14 > 10 fictional; docs/CONTRACTS-AUDIT.md "Leftovers pass") Rules leftovers: 2026-27 opening night has more AI clubs over the cap (2 -> 4 of 96, worst 102.8%; 1.5% of club-days), 24 of 96 clubs open 2027-28 under the floor; 7/6 start date (Sep 16, 2026) is reported, not read in the agreement; 2027-28 cap is a projection
- [ ] First hour, Max's calls (docs/FIRST-HOUR.md third pass): a stop between Jul 8 and Sep 14 (Summer U18 Cup Aug 4-9 is natural)? Sep 23 -> Oct 1 in one press? free agency as eight single days? 'Promise more' when the target is already first? camp's 'VEG would claim him' — Max 2026-12-21: NO summer stop; YES 'Skip to July 8' (done, see below)
- [x] (2026-12-21: all five closed or measured; hot backup left as is with numbers; docs/CONTRACTS-AUDIT.md + docs/TRADING-AUDIT.md "Leftovers pass") Trade/contract leftovers (both audits merged 2026-12-20): rental price gap, cap-dump giveaways, AI clubs never file arbitration, capped-out AI club over the ceiling while a call-up sits on waivers, hot backup priced by share
- [x] (2026-12-21 celly7, docs/3D-ANIM-HANDOFF.md: group framed 11% -> 100% of wide frames, far men set off at once and skate their own line (no 47 ft jump at 6.6 s), stick-through-body frames 432 -> 288 (lift blade-up), endings huddle/pair/bench by reaction) Celebration leftovers: wide camera after 5.4 s sits on the net with the huddle out of frame; far teammates arrive late; sticks brush teammates; all eight end in the same huddle
- [x] (2026-12-21, 1585b8b5; docs/STORY-ALIVE-DESIGN.md) Story leftovers: 21 prose shapes still above 8 a season (mostly receipts for the autopilot's own FA offers; trade-watch lines ~9); 'Stock rising: now a farm forward' reads oddly
- [x] (MERGED 2026-12-21, e749f916) Skate ankle fold and roll jitter: fold p90 47 -> ~10 deg, boot-roll flips 27 -> 7, glide boots now line up with travel, jank meters hold. OPEN (Max's call): max fold still 64-69 deg; SKATE_TURN_RATE cap at 12 rad/s gets it to ~31 deg for ~1 point more skid; proper fix is an ankle path in footLock.step that never bends in one frame
- [x] (de2048d1) Draft plan and combine aim at reachable kids + combine interview scale bug (professionalism 1-20 read as 0-100: 90% concerning): built, testing; keep or cut the combine is Max's call
- [x] (2026-12-23; held-out seeds. System Fit: one verdict on the profile and the lines board, docs/COUNTERS.md §4. Outlook: "stalls" kids grew less than "on track" at every age 17-23 over three summers, two seeds. Development, shipped league: peaks at 28+ 19/22% -> 37-39% F, 36-39% D, talent level holds; on the import forwards read about 0.2 HIGH on one seed, docs/DEVELOPMENT-AUDIT.md "Second pass". Watched games vs equal two-way: trap -26.0 -> -13.1, shell -27.8 -> -7.7 a season (+/-10); OPEN: the trap is still below level and both are still out-chanced, docs/COUNTERS.md §3 "Second pass") Design gaps from the 2026-12-21 review, in order (Max reviewing): 1. level trap and shell in watched games (still -29 / -37 pts a season vs equal two-way); 2. forward-looking development line on the Development page ('needs games or he stalls'), from the same factors the summer uses; 3. one combined line on the existing SYSTEM FIT card (Max's name, 2026-12-21: 'instead of fit for us maybe System Fit'), role fit + specialty + system fit, same label on the lines board; 4. second development tuning pass (F -0.27, late peaks 18% vs 36%)

## Overnight 2026-12-21 (Max: "continue on that work and the 10 from the list overnight"), in this order as slots free
STATUS 2026-12-21 midday: 1-4, 6, 7 and most of 9 are merged; 5 is held for talent level; what is left of each is under Running.
1. Faces: photoreal ageing (age2 run), then portraits in the CLUB'S JERSEY (Max: "dynamically get them wearing the jersey of the team they're playing for"): generate every portrait in one plain base shirt, keep a shirt mask per portrait from generation time, and recolour/pattern it at runtime from the club's colours (canvas, no model at runtime), so a trade changes the jersey at once. Faces + crests: Max called the sheets "perfect" (crest direction approved). D6 DECIDED 2026-12-21: exact NHL colours. Max, same day: "ensure the teams are all interesting named with cool unique logos for each" -> a naming pass over all 32 clubs + farm clubs in src/data/clubs.ts (keep strong names, replace bland ones like Empire/Groves/Palms/Gales; never a real NHL/AHL/WHA or famous historic name; city-true, distinct from each other, good in a chant) and one unique crest per club generated locally (Qwen, exact NHL colours, the approved emblem-with-name direction, readable at 24 px; fall back to crest.ts procedural art only for size variants). Max: no questions overnight, decide and show the sheet.
2. 84-game season (0c). 3. Coach-built lines reading "Poor chemistry: Nobody to finish". 4. Story: the other top repeaters, ~50 decision events, the world remembers. 5. Development audit vs real NHL careers, then fixes (dev too predictable from the hidden ceiling). 6. Jerseys and crests from each club's identity (palette file; D6 swap later). 7. Trading audit, then contracts audit. 8. First hour: hook ending, contextual hints. 9. Steam polish: chronicle and record chases, highlights in the Feed, Steam Deck, cloud saves, achievements, Workshop. 10. Later epics (world beyond the NHL, detective scouting, GM career weight, localization, QoL) as specs first.

## Done 2026-12-20
- [x] Story repeaters (09f1b0ab): repetition index 5.01 -> 3.34 (target 3.5), prose shapes above 8 a season 227 -> 21 by the stricter rule, posts written 5,958 -> 3,396, false lines fixed, scenes at least 7 days apart
- [x] Goalie masks, pads and blockers in club colours with a steel cage; road gloves keep the club colour instead of turning white
- [x] Max: "an imprint of a number on the back of the jerseys": the bought model's embossed 23 / 82, name bar, arm numbers, crest and patches are smoothed out of the relief; 3D goalies wear the club sweater; old stripe stitching and leg marks gone
- [x] 3D helmets in club colours (white on the road, decals gone); no patch behind the back number; kept replays store the club look, so new clips wear the real sweater and logo (older clips keep plain colours)
- [x] Jank pass 2 (a0ee605f) · yearly-update tooling and cap · no endless rebuilds (f1718245) · roles and duties (613f9a4b) + role learning (6677fd17)
- [x] Playoff bracket + playoff stats (2db09b1a) · value overhaul + shopping players (fe0c4911) · counters, system fit, truthful postgame (ffab44d4)
- [x] Watch international tournaments (70a8b677). Left: the GM in the stands improving his scouts' read; IIHF 10-min group OT (engine has 5)
- [x] Harder gem-hunting (ad91e7a9): ceiling reads are ranges, AI clubs scout; late regulars 70% -> ~30% (NHL 10-20%). Left: dev nearly predictable from hidden ceiling; profile shows a CHL-import 'Drafted 2024' line
- [x] Jank pass 3 (a0a30372) · bench close-ups removed (e37e4605) · feature gaps 0b (5d00e8f2) · club identity: 12 renames, exact NHL colours, 32 generated crests, jersey-tinted portraits (5e72c903)
- [x] Real league rules by season (86d12c94): $95.5M opening cap, 7/6 terms from 2026-27, minimum $775k -> $1.0M by 2029-30, one June mail, old saves keep their season; no-scoop rule now tested on 8 deadline days
- [x] First hour third pass (5f511e3e): season label, mandate mail and owner target right from day one, no unplayed table read as last season, preseason opponents agree, June 27 stop, cap mail; 41 -> 37 steps to the first game
- [x] Club sweaters (93860bf9): 32 distinct designs in 2D, 3D and on portraits; portrait follows the current club; 32 farm crests · phone lines (fb514207) · save race on Windows fixed (swapIn.ts)
- [x] Celebration contact celly6 (707d28c9): teammates touch the scorer 7/29 to 32/32 (check seed 5/26 to 24/32), camera holds on the group to 5.4 s, no repeat reaction for a scorer
- [x] Coach-built lines (7fdc4f9c): finisher on every top-9 line when the roster has one; 'Nobody to finish' false-alarm 58-61% to 0; GM's coach-run lines rebuilt weekly; short-handed trades fall through at closing; deadline caches refresh per trade. Open: generator/importer buildLines still sort by overall (farm/junior only)
- [x] Skating pass 6 (cherry-picked after 94083813^): stance 1.3 to 1.7 hip widths, turns no longer pinch, foot roughness 5.7% to 2.5%; side-on look only slightly changed
- [x] Celebrations celly5 (cb0ac175): 8 scorer reactions, staggered teammates · Story depth (5b54efab, ee1cf0f4): 50 decision events, AGM escape, 10-day spacing, where-are-they-now, captain callback; breakout once per season
- [x] 84-game season from 2026-27 (rules-file data; old saves finish at 82; calibration per-game unchanged). Left: verify 84 against the published CBA text; no preseason modelled
- [x] Arms and skates jank5 (f0e81fd9): bent bottom elbow, glove near the knob, true-size skates, inside-edge push · trap/shell balance halved (f6ab143e; still out-shot 9-14 a game: their attack)
- [x] Photoreal ageing works in steps (build/faces-study/qwen-ageing-photo.png); left: the chained 55 edit speckles the background (paste the original background back by mask), the face pack itself + pickFace, Vaqueros crest weakest, Utah hex unverified (no source in the repo), goalies' 3D sweater pattern, MyReplays still draws the procedural logo
- [x] A distinct sweater pattern per club in 2D, 3D and portraits; portraits wear the player's current club's sweater (mask lookup, follows a trade); 32 farm-club crests and sweaters
- [x] Faces + crests pilot on the local GPU: sheets sent to Max; D2 style, D6 colours, D7 crests await him

## Plan from the 2026-12-21 evening talk (Max: "save the plan for all of that, and ensure everything we talked about before is planned as well")

Built and committed tonight (de2048d1): war room as a hard stop with a delegate ask; per-pick plan, reachable locks,
gone-top-3 shown, trade-up to an affordable kid, sleepers; names link to profiles; goalie-heavy board fixed; seen-by
dedupe; combine interview scale; war room rebuilt on load; System Fit decides dressing and depth; playoffs every
other night (2 days between rounds); saves show the in-game date; Trigger man hint. Development audit merged.

Designs (each doc is the plan; build in this order unless Max reorders):
A. Scouting realism, measured (docs/SCOUTING-REALISM-DESIGN.md, "Step 1 measured"): too easy. Fix order:
   1. development spread so late picks break out and early ones bust (dev audit merged: re-measure with
      draftHitRate.harness first; harness is on worktree-agent-a77d5bcf8d1a3514d ac74ad12, merge it);
   2. confident reads can be wrong both ways, shared blind spots, per-scout lens;
   3. certainty needs different scouts, not repeat looks;
   4. fewer 4-star+ reports; AI clubs on the same model within the cost guard;
   5. fun layer §7 (clues not verdicts; "my guy"; whom to trust; rivals on draft night; payoff story);
   6. [DONE 2026-12-22, afb9e16f] scout credit for finds: Finds tab on the scout profile, 'Found by' on players, record line on staff/scouting screens, war-room callbacks. Note: most finds land on one scout (how weekly filing assigns reports).
   Open calls: AI clubs' scouting quality visible? scout lens shown plainly?
B. [BUILT 2026-12-22 on its branch: plan card Go with plan / Adjust, Our board / Best available tabs, At our pick, interview + combine marks on rows, spread dots, draft-day plan line the auto-pick follows, draft-year class list from Watching + the scouts; defaults taken: late picks say best available with the top three, Combine tab kept for Max's call; not built: draggable board, face reactions, availability tide, two-years-on reveal; docs/DRAFT-PLAN-DESIGN.md 'Built 2026-12-22'] Draft plan (docs/DRAFT-PLAN-DESIGN.md): per-pick plan card (Go with plan / Adjust), two-tab draft screen,
   board columns Our scouts # vs Analysts # side by side, combine tab removed (interview chip + riser/faller on
   rows), draft-year list prepped by the staff, motion (draggable board, availability tide, scout-spread dots,
   reveals). Open calls: late picks say "best available"? combine as an event with no tab?
C. Meetings (docs/MEETINGS-DESIGN.md, direction APPROVED): Read, Bet, Payoff, Learn; three questions; staked
   calls; delayed named payoffs; staff biases learned and recorded under Notes on each staff profile (coach and
   AGM need profile screens); roster decisions argued as takes; weekly huddle (payoff, handled line, one dilemma
   only when staff split); motion (room with faces, lines at talking pace, question cards, face-offs).
   FIRST STEP: voice sheets + a sample sheet of 20 generated exchanges for Max ("they need to speak like actual
   humans": talk to each other, history, unfinished lines, one reason, feeling, no report voice). Pilot on the
   war room, then staff, scout, board meetings.
D. Lists (docs/LISTS-DESIGN.md): stash-and-check first (uncapped Watching, "what changed since you looked" on
   open, gone names fold, triage sort) BUILT 2026-12-22 (unmerged branch; LISTS-DESIGN "Built so far"); then purpose lists, tiers, notes, tags, auto-sort with reasons; spreadsheet
   tools (custom columns, saved live searches, compare, sparklines, rank columns, bulk actions, export, history).
   Open calls: one Lists hub in the sidebar? Watching uncapped, pins capped? weekly inbox line on or off?
E. Stories in the numbers (docs/STORIES-IN-NUMBERS-DESIGN.md): models built the channel's way (versions that
   reshuffle, expected vs actual, repeat test, backtest, 10,000 reruns, counterfactual sims); our analytics staffer
   PRIVATE to the club (requested reports on teams, players, two-player comparisons; feeds meetings, trades,
   contracts, scouting, draft, Data Hub); a PUBLIC league analytics writer in The Feed for the most interesting
   findings; better Data Hub; all of it feeds Season Wrapped. Open: chart style needs stills or a wider pane.
F. Staff contracts (new system; needs Max's yes under the freeze): terms, renewals, raises for proven staff,
   the GM signs, AGM helps when asked; staff Notes and records inform keep/replace.
G. Design gaps (Max reviewing): trap and shell balance; forward-looking development line; one combined line on
   the System Fit card; second development tuning pass.
I. (BUILT 2026-12-22 on its branch, docs/PHYSICAL-MATURITY.md: hidden fill/timing/growth per player tied to dev pace; draftees add +4.9 kg by 23 on average, 8% add 9+; strength/checking/balance move with the frame, a little speed the other way; conditioning/nutrition physio and the physical focus speed it; profile 'Up 6 kg since his draft year'; scouts' 'he'll fill out' is a shared half-right read; late fillers are 15% of picks 65+ and 25% of their breakouts; hit-rate harness before/after in the doc, no regression) Growing into his body (Max 2026-12-21: "realistic chance of growth spurt or putting on muscle / weight for young
   kids over time as they grow into NHL-ready form"). Today height and weight are set once and never change.
   Plan: a physical-maturity timing per player, tied to the merged development timing (early and late bloomers);
   weight gain from 18 to ~24 (typically several kg, more for a late filler, measured against real draft-year vs
   prime listings if K:/nhl-data has both, else published ranges), small height gains after 17-18 with a rare late
   spurt; strength, balance and checking grow with the frame (and can cost a little speed); training and the
   strength coach shift it; the profile shows the change ("up 6 kg since his draft year"); scouts read it with
   doubt ("he'll fill out" can be wrong), which feeds scouting realism. Measure: share of draftees who gain X kg by
   23, and that late fillers produce some of the late-round breakouts.
J. [DONE 2026-12-22, 33a61832: one clock (resignWindowClock) for Continue, chip, header, panel and presses line; camp shown day fixed; resignWindowClock.test.ts] (Max 2026-12-21, screenshot, "not adding up and confusing, don't fix right now, add to list") Re-sign window
   day counts disagree on one screen, 27 Jun: Continue reads "re-signing window, day 2" while the stage chip, the
   "Waiting on your decision" header and the panel title all read "window day 0 of 4", and the panel says "July 1
   arrives after 4 more presses". One day count for the window, from one source (the Continue label's), used by
   the chip, header, panel and the presses-left line; check the dev-camp days (camp runs before the window) aren't
   being counted in one place and not another; a test that the labels agree on every window day.
K. (BUILT 2026-12-22 on its branch: one market list with UFAs + tagged RFAs, standing-offers/tryout strip with 'Back to the table', quick filters incl. role tier, player type and our read, attribute filter through the fog-aware search, saved searches per save, needs side panel + 'Fill my needs', type chip on every row, 'Invite to camp (tryout)' on profile Actions + right-click for any unsigned FA nobody holds (PTO or amateur tryout; ELC if an amateur earns a deal; refused while he holds July offers); market stars/types/tier now read through our scouts; the old tryout lock that never reopened after the first camp is fixed) (Max 2026-12-21, fix later) Free agent screen redesign. The open market (every available player) is THE main
   view, always shown, never collapsible. Nice quick filters (position, age, ask, term, shoots, role, our scouts'
   read) plus an advanced attribute filter for deep searches (any attribute range, saved like the Lists design's
   live searches). RFAs on the same list, tagged RFA, with the offer-sheet route (compensation shown) since a sheet
   is how you get them. Keep "What you need" and its suggestions, but as a compact side panel or a one-click
   filter preset ("Fill my needs") instead of a section that takes the whole screen. Ties to docs/LISTS-DESIGN.md
   (stash, compare, columns) and the per-scout reads.
   Player type on the market (Max, same day, screenshot of The Open Market): every row shows the player type chip
   (Sniper, Playmaker, Power forward, Two-way, Shutdown D, Puck mover, Positional goalie...) next to the name, as the
   roster does, and it is a filter.
   Camp invites from the market (Max, same day: "if I find a free agent I like do I have the ability to invite him to
   camp?"): today pro tryouts exist only in a panel below the market during free agency, for unsigned veterans 28+
   rated in a narrow band. Add "Invite to camp (tryout)" on the player's profile and the right-click (Max: NOT on every market row)
   menu; widen eligibility to any unsigned free agent (check the real rules: PTOs for pros, amateur tryouts for
   juniors/college); the invited list shows at the top with the standing offers; the tryout still has to earn a deal.
   Standing offers (Max, same day): when the GM has offers out, a compact "Your standing offers" strip sits at the
   very top, above the market (player, your offer, his ask, Leading/Trailing, decides in, the read), each row with
   a button straight back into the talks ("Back to the table"); hidden when there are none.
L. [DONE 2026-12-22, 17313008: In the system tab, real CHL/NCAA/Europe call-up rules, late-season call-ups, Next season lineup board, type chips] (BUILT 2026-12-22 on worktree-agent-a33d887ab52acbc67: Roster > In the system, rules-checked call-ups, Roster Planner > Next season board, type chips; rules and sources in docs/FARM-SYSTEM.md "In the system") (Max 2026-12-21, for later) "In the system" players visible on the roster. Today juniors (OHL etc.) and other
   unsigned or loaned prospects only show on their junior clubs, so the GM can't preplan lineups. Build: a third
   roster tab "In the system" (Big Club / Farm / In the system) listing every prospect we hold (signed juniors,
   unsigned draft rights, college, Europe) with his league, stats and contract status; in the offseason the GM can
   pencil any of them into a planned NHL lineup (Roster Planner / lines board, planning only, nothing signed).
   Real rules (looked up 2026-12-21; the NHL-CHL transfer agreement is private, so these come from reporting):
   - A drafted CHL junior (OHL, WHL, QMJHL) can't be assigned to the AHL/ECHL until he is 20 in the calendar year
     the AHL season starts, or has played 4 full CHL seasons. Below that: NHL roster or back to his junior club.
   - He can play up to 9 NHL games as a trial; returned before game 10, that season doesn't burn a year of his
     entry-level deal (the "slide", for 18- and 19-year-olds).
   - Once returned, he can't come back up until his junior team's season (playoffs included) is over; then he can
     join the NHL club or its AHL club for the stretch.
   - From 2026-27 (reported, agreed in the 2025 CBA memorandum; final CHL terms not confirmed): each NHL club may
     place ONE 19-year-old CHL player in the AHL per season; 18-year-olds never. Our seasons start 2026-27, so model
     this as a rules-file toggle defaulting ON with the source noted.
   - Unsigned draft rights can attend camp but can't play NHL games; no routine in-season junior call-ups.
   - College (NCAA) and European prospects follow their own rules (signing ends college eligibility; European
     loans); check these too when building.
   Late-season call-ups (Max, same day: "if their season ends before ours does we should have the ability to call
   them up"): when a prospect's junior or college season ends (team eliminated, playoffs included), he shows as
   "season over, available" on the In-the-system tab and in an inbox line; the GM can call a signed one up to the
   NHL roster or send him to the farm club for its stretch and playoffs; an unsigned pick can be signed (entry-level
   deal, or an amateur tryout with the farm club) and then join. Check the slide and the ELC year this burns, and
   that the cap/roster limits and playoff-roster rules apply.
   Player type on every prospect row (Max, same day): the In-the-system tab (and the farm tab if missing) shows each
   prospect's player type (Sniper, Playmaker, Power forward, Shutdown D, Puck mover...) the same chip the Big Club
   roster shows, as our scouts read it for kids we can't see often.
   The game explains a blocked move in a tooltip ("He's 18: NHL or back to Owen Sound, not the AHL").
M. [DONE 2026-12-22, abb9233a] (Max 2026-12-21, fix later) Off-wing reads as a fault. Tactics warns "Off-wing (R shot preferred)" for a left
   shot on the right wing (src/renderer/screens/TacticsScreen.tsx ~177). In real hockey many forwards prefer the off
   wing (stick to the middle: one-timers, shooting angle, cutting to the net), while on-wing helps on the boards and
   breakouts. Fix: forwards on the off wing get a neutral or positive note ("Off wing: one-timer side"), not
   "preferred"; keep the warning only for defencemen off-side, and only as a trade-off. Check whether either sim
   penalises off-wing forwards and, if so, make it hockey-true (small, both ways), measured.
N. [DONE 2026-12-22, 0219b4d9] (Max 2026-12-21, for later) Save a Feed post: a bookmark on every post (next to like/repost), a "Saved" tab in
   The Feed, saved posts kept in the save file (with the clip, if any, still watchable), unsave from either place.
   Same screenshot, prose bug to fix with it: the beat writer's grades post repeats the score ("everyone eats in a
   6-2 rout of Boston Bruins. Win 6-2 over Boston Bruins. Best: ...") and drops "the" before the club name.
O. [BUILT 2026-12-22, worktree-agent-a802a0ad511f61029: src/engine/story/wire.ts reads the league market (talks, block + ask, AI calls, cap squeeze, extension blockers, standings + posture); two named insiders with seeded hit rates and a public record, follow-ups when talks close or die, Cap Sheet account, chasing/stall/board posts, deadline GM quotes only from real buy/sell facts; harness docs/autopilot/prose-audit-wire-wire4.md: 5.2 posts/week, 69% of rumour calls true, all gates 0, repetition 1.87. Open: chasing fires rarely (2/season), no UI change to the Wire tab itself] (Max 2026-12-21, for later) The Wire tab in The Feed is generic GM quotes ("We're in win-now mode", "This
   deadline is about the next three years") that could come from any club. Make it real insight into what the AI GMs
   are doing or trying to do, read from their actual state and plans: who's shopping whom (their trade-block and
   ask), who's chasing a need ("Detroit has called on three right-shot D this week"), cap trouble and who must shed
   salary, contract talks stalling with their own stars, buyers vs sellers by standings and the club's stated
   direction, rumours that can be wrong (sourced, reliability shown), and follow-ups when a rumour turns into a deal
   or dies. Every line traces to sim facts (game-writing skill); GM quotes only when they say something specific to
   that club's situation. Ties to the rumour mill already built and the trade AI's plans.
R. [BUILT 2026-12-22, worktree-agent-a7cc052ce17b8c568: milestone mails carry the clip (first goal, hat trick, shutout, Nth goal/point; pinned while the mail lives); camera switch on every highlight player (2D, all match cameras, replay angles; remembered, hockeyHighlightCamera); inline Feed video through one shared renderer with cached posters, 3D holds its frame while scrolling, posters-only switch hockeyFeedInline=posters; measured with scripts/dev/feed-inline-snap.mjs. Open: Steam Deck not measured; match centre box score has no highlight player; clips have no sound at all; ~200-400 ms main-thread hitch when a 3D clip starts after a scroll (renderer load)] (Max 2026-12-21, for later) Milestone mails carry the clip: when a milestone (first goal, 100th point, 500th
   goal, first shutout...) has a highlight in The Feed, the inbox message embeds the same clip with a Watch button,
   not only the Feed post. Same screenshot: the mail says "scored against San Jose Sharks" (missing "the"); fix the
   club-name article in that template.
   Highlight cameras (Max, same day): every highlight player (Feed, inbox, match centre) has a camera switch, the same
   cameras the match viewer offers (broadcast, Action, Helmet, overhead...), remembered as the GM's default; since
   clips are re-rendered from the event stream, any camera works on any clip. Check first whether highlights already
   render live (they should) or are baked videos.
   Inline Feed video (Max, same day: "the video will be in the feed scrollable like actual social media"): clips play
   inline as you scroll, no pop-up. Because clips are live 3D renders, only ONE plays at a time (the post most in
   view), through one shared renderer moved between posts; every other clip shows a still poster frame (rendered
   once and cached); plays muted inline, sound on tap; pauses off-screen; a tap opens the full player with cameras.
   Measure: smooth scrolling on an average PC and a Steam Deck, no second WebGL context.
S. [DONE 2026-12-22, d9d4838d: Hart goalie share 70% -> 10% over 20 seasons; .922 can't win] (Max 2026-12-21, fix) A goalie wins MVP every year (2026 Wallstedt .925, 2027 Greaves .925, 2028 Gibson .922).
   Real Hart history: a goalie wins about once a decade (Price 2015, Hasek 1997/98, Theodore 2002, Shesterkin 2026?
   check), skaters with big point totals the rest. Fix the MVP score so goalies compete on value above replacement
   on the same scale as skaters, and a .922 is not an MVP season; measure the winner's position mix over 20 simmed
   seasons vs the NHL (goalie share ~5-10%), and check the other awards for the same bias (Vezina, Norris, Hart
   finalists).
T. [BUILT 2026-12-22, worktree-agent-a0d3814b8999cdb78: hard stop after camp + boardroom, Roster Planner > Roles, Continue asks then starts the season; New / 'was X' flags; autopilot + batch sims fill from suggestions; beat-gate audit escape; scripts/dev/roles-gate-snap.mjs] (Max 2026-12-21, for later) Squad roles gate before the season: after camp/preseason and before opening night,
   Continue reads "Continue to set squad roles" and stops on Roster Planner > Roles (like the war room gate: a
   yellow Continue, not skippable by accident). In the room, Continue asks "Use the staff's suggested roles for the
   ones you haven't set?" (Auto-assign unset) so a GM who doesn't care is one click away; roles set become the
   season's promises (morale tracks them). Show what changed since last season (new signings with no role,
   suggestions that moved). Add the escape to the beat-gate audit test.
U. [BUGS DONE 2026-12-22: cohesion is a blend of ice time together, tenure, results, leaders and bonds/feuds (league median ~14-37 'Very poor/Poor' -> ~49-60 'Average', cohesion.harness.test.ts); promise ledger rows carry subject, calendar due date, keep rule and outcome, farm trip due when the AHL playoffs end, non-promises retired, old saves repaired (promiseLedger.ts). Depth part still open.] (Max 2026-12-22) Dynamics and morale, deeper and fixed.
   Bugs: (1) team cohesion always reads "very poor": measure what feeds it, over a season, for the GM's club and AI
   clubs; it must move with real things (time together, wins, a settled lineup, leaders, trades breaking groups) and
   a normal club should sit mid-range. (2) Promise ledger: a promise to "go watch the AHL playoff run" shows as lasting
   into 2030 (wrong deadline: it should end with the AHL playoffs), and another entry just says "hear me out fully
   this time" with no subject, deadline or way to keep it. Every promise needs a clear subject, a deadline from the
   calendar, how it is kept or broken, and what happened.
   Depth (Max: "players reacting to everything affecting them, but always balanced enough to manage without becoming
   annoying"): players react to ice time vs role, promises, contract talks, trades of friends, a new coach or system,
   line changes, being scratched, winning and losing, the captaincy, family/hometown, the media; reactions surface as
   specific, timely moments (a word in the room, a request to talk, a dip in form) with a clear way to answer;
   cliques, mentors and leaders spread mood; bounded so a well-run club is mostly content, and a GM on autopilot is
   never punished (feedback: fun over realism). Measure: mood distribution over seasons for well-run, neglectful and
   chaotic clubs; how many talks a week reach the GM (cap the nagging).
V. [DONE 2026-12-22, d9d4838d: per-type graded ranges, return dates in the briefing; league man-games ~140 -> ~136; follow-up: 'helped off' should lean longer] (Max 2026-12-22, fix) Injuries: the length doesn't match the injury. "Sprained MCL (out ~1 week)", "charley horse
   (out ~2 weeks)". Cause: src/engine/league/condition.ts rolls the games out (rollGamesOut, one exponential per
   kind) separately from the description, which is picked at random from the kind's list. Fix: each injury type has
   its own realistic range and severity grades (e.g. MCL sprain grade 1 ~1-3 weeks, grade 2 ~3-6, grade 3 longer;
   charley horse days to ~1 week; separated shoulder weeks; broken finger ~3-6 weeks; concussions unpredictable),
   the description names the grade when it matters, and the length is drawn from that range (physio still shifts it);
   re-injury risk and playing hurt where real. Calibrate man-games lost per club and the type mix against real NHL
   injury data (public sources; numbers only), keep the league totals already tuned. Also: the briefing could say
   when each man is expected back by date, and "day-to-day" only for truly short ones.
W. (Max 2026-12-22) [BUILT 2026-12-22, awaiting merge: docs/SHOT-HEIGHT.md has the spot shares, save % by spot and before/after totals] Shot height: shots on goal are always flat on the ice (agentSim shoot() never sets puck.vz;
   only saucers, chips, clears and high misses leave the ice). Max wants top shelf, blocker side, low glove, and flat
   along the ice. Each shot picks a spot on the net (top shelf glove/blocker, mid blocker, mid/low glove, five-hole,
   low pad, along the ice) weighted by shooter skill, shot type, range, the goalie's position and screens (a slot
   snapshot goes high more often, a point shot stays low for tips); the puck flies a real arc to it (puckZ in the
   frame stream, already additive); the save type follows the height (glove/blocker high, pads/stick low) and feeds
   the rebound model; add the spot to the shot/goal events additively so commentary ("top shelf", "five-hole"),
   replays and stats can use it; goalie saves animate to the spot in 3D. Recalibrate shooting %, save % by height
   and rebound rates against real NHL numbers (public sources, numbers only); keep league totals in bounds.
X. (Max 2026-12-22) 3D frame time: Max sees frame drops; the GPU idles (~9%) while the CPU sets the pace (procedural
   pose solving for 12 skaters, foot lock, stick/puck, camera director, on the main thread). Target a steady 60 fps
   on an average PC and a Steam Deck, even with background work running. Steps, measured each time: (1) profile a
   real watched match (per-system ms per frame, worst frames, GC pauses) and fix the top offenders (per-frame
   allocations, work that can be cached or run at a lower rate, off-screen skaters); (2) if still short, move pose
   solving to a worker (main thread only uploads finished bone matrices); (3) only then GPU compute for per-bone
   maths. Add a frame-time gate to the 3D harness (p50/p99 ms, dropped frames) so it never regresses; visuals must
   not change (judge with the existing jank rubric and reels).
   Also for agents: test runs use --maxWorkers=2 so the owner can play while work runs.
P. (Max 2026-12-21, end of the list) Card system polish pass, visuals AND design ("10x minimum more dopamine and
   polish"): rethink how cards are earned, opened and collected (pack/reveal moment, rarity tells, anticipation
   before the flip, sets and completion, duplicates with a use, showing them off in the Office/Card Binder), and a
   visual pass (foil/holo, motion, reveal sequence, typography); study what makes pack openings land (rarity
   pacing, near-misses, escalation) without pay-to-win or real-money anything. Design doc and a mock reel to Max
   first.
Q. (Max 2026-12-21, end of the list) Much better sound effects. Some are OK, but the goal "woooo" and the crowd
   ambience aren't good. Audit every sound (inventory, where it plays, what's weak), then replace with better
   sourced or generated audio (licence recorded; owner OKs any download or paid source): a layered arena bed that
   reacts to the game (shots, chances, hits, the score, period), real goal horns and crowd roars that build and
   decay, stick, skate and boards foley. NOTE for agents: the no-audio rule still holds for test runs and
   videos; sound work is judged by Max listening, never played by an agent.
   STATUS 2026-12-27: first pass built (docs/SOUNDS.md: every sound, what was wrong, the shopping list). Waiting on
   Max: listen (build/next-level/sounds/listen.html), and a yes or no to the downloads.
H. Writing: every new line above follows the game-writing skill and the prose audit; sample sheets before screens.

## Next, in order
- (Max 2026-12-21, DIRECTION APPROVED; docs/MEETINGS-DESIGN.md) Meetings redesign: 'the whole meetings pick one button or the other ... i dont really like at all. it doesnt feel engaging'. Direction: ask before you decide (why him, who disagrees), decide on the real thing (the board, the lines) not a card, consequences come back (overruled scouts remember, the reveal brings it up), fewer sharper meetings. Pilot on the war room with docs/DRAFT-PLAN-DESIGN.md, then staff, scout and board meetings. Write docs/MEETINGS-DESIGN.md for Max's yes.
- (Max 2026-12-21) Scout credit for finds: each prospect remembers which scout found and pushed him; the scout's profile lists finds and misses; feeds keep/replace (docs/SCOUTING-REALISM-DESIGN.md §7.8).
- (Max 2026-12-21, new system: needs Max's yes under the freeze) Staff contracts: terms that run out, renewal talks, raises for proven scouts; the GM signs, the AGM helps only when asked (feedback: GM signs contracts).
- Pre-existing: draftCalibration.test.ts 'top10Bust > 0' fails on HEAD (every top-10 pick becomes an NHLer); fails the same with tonight's draft changes reverted. Do not loosen; look at with the development audit.
- Playoffs screen (Max 2026-12-20): a real bracket, East on the left and West on the right, rounds stepping in to the Final in the middle (series score, seeds, crests, click a series for its games); plus a Playoff statistics tab (playoff-only skater and goalie tables, sortable, your players highlighted like League statistics). Queue after the value overhaul.
- Systems that counter, and postgame talk that tells the truth (Max 2026-12-20: 'can a team beat another just by countering it even if they're worse players on paper ... make the interviews afterwards reflect what ACTUALLY went right or wrong'). (1) MEASURE first: docs/LEVER-AUDIT.md priced each coach system against a fixed opponent (forecheck trap vs press ~12 pts, carry vs dump ~10, pass risk ~11, coach fit 2.5, PP/PK coach 3.4, line assembly 24) but never system A vs system B; run a matchup matrix (every 5v5 system pair, equal and unequal rosters, agent engine and quick sim) and report whether any counter exists today. (2) If counters are absent or tiny, add a small hockey-true counter layer both sims read (e.g. a trap blunts a speed/rush team, a hard forecheck punishes slow puck-moving D, a big gap invites dump-ins), bounded so a counter is worth roughly what real coaching is (a few points a season; an upset more often, never a lock), with the opponent's system readable in the pregame scouting. Never widen a calibration band. (3) Per-game 'why' facts from the event stream (shots and chance quality, special teams, goalie, discipline, where the system won or lost: forecheck turnovers forced, rush chances allowed, zone time), fed to the coach's postgame quote, the presser, the match report and the assistant's read; prose follows the game-writing skill and the prose-audit harness; no generic filler when a real reason exists. (4) Max, same day: 'the fun in FM is having a 2.5-star player be a better fit than a 3+ star because they fit the style and may be good at one thing that is valuable to the team'. Make individual system fit real: the coach's system and the line's roles reward specific skills (a hard forecheck wants speed and checking; a possession system wants passing and puck protection; a trap wants positioning and stick work), so a 2.5-star specialist who fits can out-produce a 3-star generalist in that slot, in both sims, measured (a test that shows it on generated rosters) and bounded (talent still wins most of the time). The profile's System Fit card and the depth chart say which one thing he brings the team, and the assistant/scouts point out such fits when shopping.
0. FIRST (Max 2026-12-20) Shopping players: today tradeStatus 'listed' only lets a call through the AGM filter; generateAiOffers (src/engine/league/trades.ts ~2530) targets the GM's best 1-3 NHL roster players at a need and never the block, the farm or held rights. Build: listed players (NHL, AHL, rights) are what needy clubs call about, rate rising to the deadline, realistic prices; a 'Shop him' action (AGM phones around, reports best offers and who passed, with reasons: cap, sellers, value); the trade block screen shows listed men, who called, best offer each. Trade realism rules hold. ALSO (Max, same day): (1) value ignores production: playerValue = ratings, age, contract only, so Podkolzin (32 pts in 46 GP, top six) shows 'Depth'; blend a sample-weighted production read (this season + last, points pace vs position, TOI role) into value, measured so stars aren't inflated by hot streaks; (2) AI offers 1sts that are lowballs for good players: price offers off the fixed value; (3) league deadline day is quiet: measure trades per day around the deadline vs the NHL (about 20+ deals on deadline day, mostly depth and rentals for picks) and make contenders buy depth and rentals from sellers; (4) calls about depth and rental players, not only the GM's top 1-3. (5) Max: 'value determination needs to be a lot better, as a whole for everything': ONE value used by tiers, market read, club books, offers, asks, contracts, AGM verdicts; they must agree (Deal Balance showed Ruzicka 'Fringe' and 'HOT, 13 clubs bid' at once; two 1sts read 'Roster player'); a positional or clause deal-breaker ('short in the crease') shows as a hard no with the reason, never as a value gap the bar says you can close.
0. (Max 2026-12-20, next free agent slot) Roles you can change + chemistry tuning: GM sets each skater's role (sniper, playmaker, two-way, power forward, grinder, enforcer, shutdown D, puck-mover...) and duty; the role changes what he does on the ice (shot vs pass choices, forecheck, hits, defensive position) in both sims, balanced by measurement (no role dominant, off-role costs); line chemistry reads the set roles and says why a line is poor and what would fix it; asking a player to change role can start a talk and he can refuse (personality, status, contract year). Design doc first, then build.
0. (Max 2026-12-20: are gems too easy to find?) Measure first on autopilot runs: share of the draft class at knowledge >= 95 on draft day (exact ceiling shown), hit rate by round for the GM's club vs AI clubs vs real NHL draft history (K:/nhl-data), how often late gems were flagged at >= 4 stars. If too easy: full knowledge still shows a range, combine boost only with a scout there, error tied to each scout's eye. Never widen a test bound.
0. (Max 2026-12-20) Watch international tournaments: World Juniors, Olympics / Nations Cup, Worlds; follow a nation; watch the games your players and prospects play in (and every medal game) in 2D/3D with national colours (flags only, no federation marks); sim the rest; a GM in the stands gives his scouts a better read on the kids there.
0a. (Max 2026-12-20, next free slot) Faces + logos study: AI-generated faces for fictional-DB players and staff and for newgens (local model vs an MCP generator Max connects), consistency, licence, cost, size, how they ship and how newgens get faces in a running career; better crests/logos for the 32 fictional clubs. Study first, sample sheet to Max, no paid generation or downloads without his yes.
0b. (Max 2026-12-20) Feature gaps: GM retire action (Hall after retiring); World Juniors pulls junior stars from their clubs + GM loans his NHL teenagers; college seniors by years of eligibility; defencemen's goals re-creatable as clips (point-shot option in re-creations).
0b2. (found 2026-12-20 by the counters work) Watched-engine balance: trap and shell lose 40-50 pts/82 to every system at equal talent because they are out-shot by 24-35 a game; fix in the agent engine, measured, quick sim untouched. HALVED 2026-12-21 (trap -61.5 -> -28.7, shell -58.8 -> -37.1 pts/82 vs two-way; docs/COUNTERS.md "Watched-engine balance"); still open: their attack once they have it.
0c. 84-game season from 2026-27 after the rules-file agent (re-calibrate, season tests).
0. Decided 2026-12-20: price $19.99 one-time, no paid expansion in year one; 84-game season from 2026-27 (check the agreement; re-calibrate the engine and season tests); skating reference downloads yes (list each file, source, size first). Yearly-update details later (Max).
1. Story implementation (design doc approved 2026-12-20, "no need for my ok"): rumour mill + streaks done; 50 decision events, cadence and AGM escape, callbacks, homegrown captain, where are they now done 2026-12-21 (branch worktree-agent-a78afa545f01e763b). Open: top repeaters to the 3.5 gate (index 5.13 now; see STORY-ALIVE-DESIGN status).
2. Development audit vs real NHL careers, then fixes (aging curves, minutes not games, injury wear, dev/skills/goalie coaches, rushed/buried prospects, sheltered minutes).
3. Jersey and crest rendering from the per-club identity specs (after the 32 clubs land); kit sheet to Max.
4. Trading audit vs NHL behaviour and FM/EHM, then fixes; market temperature + one-click counters (gap 8).
5. Contracts audit, then fixes.
6. First hour: hook ending (B1.2), contextual hints (B1.3).
7. Season chronicle + record chases; playoff presentation; Thanksgiving checkpoint.
8. Highlights in the Feed: league goals and big moments, junior prospects' clips before the draft, weekly Top 5; social clip export only if the 3D passes the jank rubric.
9. Steam Deck verified (1280x800, controller/keyboard), cloud saves, achievements.
10. Steam Workshop for mods (databases, face packs, jerseys, era databases).
11. Hockey world beyond the NHL (Europe, junior, college, Worlds, Olympics, player movement).
12. Detective-style scouting (tournaments, conflicting reports, board from scouts' views).
13. GM career weight (firing, interviews, reputation, legacy, GM Hall).
14. Localization slices 2+ (game prose with slots intact; French, Swedish, Finnish, Czech, Russian).
15. QoL rest: shortcuts on every screen; help (rating tooltips, GM encyclopedia); accessibility (colour-blind, text scaling); save safety (old-save tests, autosave rotation, corrupt-save recovery); local bug-report button; performance check on an average PC.
16. Yearly free content update plan.
17. Mocap/3D (when Astra's posture pass passes): crossovers/stops/backward source videos (ask Max before downloading).

Not now: online leagues. Not needed for Steam: code signing.

## Done
- [x] 2026-12-20 QoL rest (save recovery, encyclopedia, accessibility, shortcuts, bug report, perf); localization slice 2 (fr, sv, fi, cs, ru); yearly update plan (docs/YEARLY-UPDATES.md); 3D jank pass 1; first-hour pacing
- [x] 2026-12-20 Detective scouting: scout eyes and splits, scouting trips, board from the scouts, two-years-on verdicts (docs/SCOUTING-AUDIT.md)
- [x] 2026-12-20 World beyond the NHL: college free agency, Europeans going home, July 1 landing spots (docs/WORLD-AUDIT.md)
- [x] 2026-12-20 GM career weight: firing scene, interviews vs named rivals, reputation effects panel, legacy page, Hall letters (docs/GM-CAREER-AUDIT.md). Open: rebuild cost needs Max's yes
- [x] 2026-12-20 Skating from real footage merged (mocap7-10): stop leans 45 deg at the broadcast camera, pops 344 -> 22
- [x] 2026-12-20 Mods as packages: mod.json, Mods screen, Prepare for upload, data-only safety (owner's Workshop steps in docs/WORKSHOP.md)
- [x] 2026-12-20 Season chronicle, record chases, trade trees, history facts (597db785); past-tense pass (5c4c49b5)
- [x] 2026-12-20 Feed highlights: League Highlights clips re-created from the game sheet, weekly Top 5, draft class on tape (76d095c7). Export not built: 3D fails the jank rubric
- [x] 2026-12-20 Contracts pass 3: goalie price curve, arbitration ceiling + GM-filed hearings, AI owners clear room for the GM's offer sheets, LTIR for call-ups
- [x] 2026-12-20 Steam Deck: 1280x800, controller + keyboard, Cloud-ready saves, 38 achievements (owner's Steamworks steps in docs/STEAM-DECK.md)
- 2026-12-20 Contracts audit merged (91194287): AI keeps young RFAs (51 walked -> 13), give-ground talks, honest clauses, UFAs test July, offers seeded with the asked clause (18/28 -> 28/28), RFA discount, AI in-season extensions, 35+ term caps, offer-sheet matching, AI opens under the cap. docs/CONTRACTS-AUDIT.md
- 2026-12-20 First hour merged (8fba8398): opening-night hook from real save state, 10 first-encounter hints EN/DE. Open: one Continue skips 10 weeks, day-one season label mismatch (2025 vs 2026-27), captain dialog, board meeting skips camp week. docs/FIRST-HOUR.md
- 2026-12-20 Crests + sweaters merged (38e36d0c): original crest per club, home/away/alt in UI and 3D, kit sheet sent to Max for taste notes
- 2026-12-20 32-club fictional default league merged (1e0d34e6) + 6 engine/judge fixes it exposed (a4555601..67f48d4c): crease camping behind the line, replays over faceoffs, offside line edge, bounds unchanged
- 2026-12-20 Development vs 20 real NHL seasons: season read fixed (par line was 1.4-2.6x too high), prime years move, late decline softened, young in-season budget up (a923fc34, 2a46bdec). Points/82 from 20 to 25: +11.7 -> ~+14-16 (NHL +18.9); curve tracks NHL from 28 on.
- 2026-12-20 Trading audit, two passes (merged 6188c831, 4f8066a4): honest + near-miss counters, market temperature, deadline sellers, no flipping, no contender core sales, Ask his agent (NTC), why-the-price reads. Open: rental price gap, cap-dump giveaways.
- 2026-12-20 Localization slice 1 merged (bc26f001): 528 keys EN/DE.
- 2026-12-20 Scout-report openers (d59f5c76), milestone approach pool (66decf5a)
- 2026-12-20 Rumour mill: league clubs only + situation lines (f3befdfd); point streaks post at 7 games (a5d889f0); repetition 6.70 -> 5.87
- 2026-12-20 Milestone approach: stat/distance pool, singulars, no false "next few games"
- 2026-12-20 Story design doc (054bb606), approved
- 2026-12-20 Inbox: Remind me (80ddd401), Needs me filter (6a255772)
- 2026-12-19 Team cohesion reads the current lines (247d8804)

## Status 27 Dec, evening
- [x] Jersey patterns in the editor; retired players on the staff; no family on the phone; second affiliates off; farm lineups weekly (installed at 6e05df03)
- [x] Handshakes and hands in the Cup scenes (merged at cd5cab20, full tests on the mini PC, to install)
- [ ] Faces: code in the team base since 2026-12-28 (78f621f4: portraits, 3D heads, always a face, sealed files). Portraits of 2,000 men run at night until about 2027-01-04, then side views for the 3D heads, then the pack. 2026-12-29 08:27: 261 of 372 heads made, one held back (0176, throat); 126 KB a man; heads load one per picture (67c50df4). Then pack, check in the app, merge.
- [x] Phone: calls on the phone, short and lively (Max: trades unchanged, no extra complexity) DONE: in the normal game.
- [ ] Club legend as adviser; Steam page pictures (due 31 Dec) Adviser DONE; Steam pictures made and approved, only the upload by Max is left.
- [x] In the normal game since 2026-12-28 02:18 (859fcd4b, 7,585 tests): phone calls round two, slot shooting, a computer trade falls through when the buyer has filled the place, Steam page fixes. Slot shots still above the NHL (20 against 12).
- Next: smoother skating (measuring), empty net (tuning), expansion-club mode, sounds round two, playoff nights, ice time tiring players

- [x] Small: leaving the home office while its programs are still being built logs "reading 'isReady'" (three's compileAsync polls a material that dispose() has thrown away; compileSeen in src/render3d/office/officeViewer.ts). Seen on a busy PC in 6e05df03 and c946c2fd; the game carries on. Poll the programs ourselves and stop when `gone`. DONE 2026-12-28: old code fails 3 of 3 under forced conditions, new 0 of 3; in the normal game (f72433d8).
- Frame rate, 27 Dec, old (6e05df03) and new (c946c2fd) turn about on a busy PC: 37.5 and 40.7 against 43.9 and 64.4. The Cup round costs nothing measurable; repeat on a quiet PC.
- [x] (In the normal game since 2026-12-28 14:44, 46d7bd37, 7,680 tests) (In the team base since 2026-12-28 11:10, d5bd1c73: mods/nhl-ehm/looks.json, 4,854 men, hand-correctable, `scripts/modding/read-looks.mjs`; seen in the app, fair beards and darkest skin fixed in af669d07) Max 2026-12-27: real players in a mod get the closest match in hair colour, hair length, beard, skin tone (done, skin-tones.json) and build, read from the mod's own pictures into a small list of plain words beside the mod; hand-correctable; never his photo or face shape. Built 2026-12-28 (`scripts/modding/read-looks.mjs`, `looks.json`, MODDING.md "Hair and beards"); to see on the card: Cup, handshake, bench, helmet.
- Max 2026-12-27: GitHub stays public for now. Hero art round two: like a Football Manager or NHL game cover, own look. Portraits (2,000): Max said "do the face generation"; first night started 2026-12-28 02:15 (8 h a night, about 41 h in all).

- [ ] Max 2026-12-27, spoken trailer notes (docs/handoff/MAX-TRAILER-1227.md): trailer v2 (running); an empty net is shot at, not cycled round (running); arms through the boards while the starters wait at the bench; a replay camera that pulls out and jumps; card fronts as they used to be, pack opening as it is now, with the new faces; the captain's patchy beard.

- [x] Store covers round three (Max 2026-12-28: "i dont like the color palette of the art, they look too much like some ad not a game. and i dont like old manager guy as a figure head"): lit cinematic scenes, players as heroes, the game's own blue, ice and amber. DONE 2026-12-28: approved by Max, who uploads them (due 12-31).
- [x] Sounds round two (in the normal game since 2026-12-28 04:33, 11af3584, 7,586 tests): crowd, goals, slap shot and boards from real arena recordings. Waits for Max's ears (build/next-level/sounds-2/listen.html); goal horn unchanged until Freesound 131930 arrives.
- [x] Arms through the boards at the bench (Max, trailer 0:29): job 6 has it. DONE: bench work in the normal game since 2026-12-28 (f72433d8).
- [x] Empty net (Max: "they just shoot it"): in the normal game since 2026-12-28 06:42 (ad93aa42). Leaders with the puck in the zone try the net 76% of the time (27% before), 1.8 s with the puck instead of 10; empty-net goals 0.41 a game (NHL 0.39). Film after the portraits' night; the game after a green full test run.
- [x] Expansion club mode (yes from Max 2026-12-27), in the normal game since 2026-12-28 07:15 (efa89201, 7,609 tests): merged into the team base 2026-12-28 06:05 (09a0477e), with the kept draft and honest cap numbers (58b77ea9). Joining an existing career as a new club: after release.
- [x] (In the normal game since 2026-12-28 14:44, 46d7bd37, 7,680 tests) Card fronts back to the look Max liked (Max 2026-12-27: "the old way that we did the cards, I liked more, but I do like the way that the packs look more"): in the team base with the faces; waits for Max's yes and legend A or B before the normal game.
- [x] (In the normal game since 2026-12-28 14:44, 46d7bd37, 7,680 tests) Playoff nights like the NHL's: in the team base since 2026-12-28 09:55 (b2ba5181; round one has up to four games a night, a series plays every second or third day, the draft doesn't move). Walked through on screen and Continue tidied (8ed608eb).
- Store covers round three: sheet of four sent to Max 2026-12-28 11:00 (Cup, three eras, roar, full speed); Max picked the Cup ("the image of the guy holding up the trophy is the one"), white name unless they say steel. All 11 sizes made (50f5492a, build/steam-store/final) and approved by Max 2026-12-28 ("and steam pics look good"); Max uploads them, due 12-31.
- [ ] Lurching carrier (Max 24 Dec): cause found 2026-12-28: decideCarrier ignores the time to stop and turn. Turn cost 0.5 goes in together with defending the slot (20.5 slot shots against 12.7) and the last man at an empty net (EN_LAST, off until long tries are right): a40b5bad. Dips the drawing adds (29 against 16): a17ed569. Skating half (hitters no longer freeze) in the normal game f72433d8; the carrier himself NOT cured, waits for the turn cost.
- [x] Bench arms and sticks: films of 8426015d seen, arms right; before merging: blades on shafts, sticks out of faces, coach's hair and folded arms: ad36620e. DONE: in the normal game since 2026-12-28 (f72433d8). Left: one climb in ten starts 3-7 ft from where he waited; two blades overlap in the turn film.
- [x] Replay camera that pulls out and jumps, office isReady, first Cup picture 0.94 s: aabfd989. In the team base since 2026-12-28 13:52 (02e07aa8); films, card sheet, office check in the app and the pool pictures open. DONE 2026-12-28: normal game f72433d8; the rest (first Cup picture 0.16 s, high winner falls in the net, shooter kept in his replay) in the normal game since 2026-12-28 19:50 (6cea771d). Ten overtime winners of ten stay in the net. Left: two pans just over 90 deg/s; two short stops in the Cup show.
- Portraits: 1,415 of about 8,000 pictures after the first night; next night when Max is done with the PC.
- [x] Max 2026-12-28: "faces should also be asigned based off nationality. so swedes look like sweedes etc". Cast country in faces.json, picking and skin tone by country, the rest of the pool recast to the nations the league needs, before the next portrait night: aabfd989, ahead of the replay camera. In the team base since 2026-12-28 13:52 (02e07aa8); films, card sheet, office check in the app and the pool pictures open. DONE in the normal game; the new portraits and heads follow with the pack.
- [ ] Max 2026-12-28, FIRST for the engine job: "I'm hoping it doesnt become too easy when you have a good roster. like yes we should win a lot but it shouldnt all be complete 40 shots to 10". Watched games of the champion: shots 46-32, 55-12, 42-20 (10-1) against a club nearly as strong on paper. Find what tilts it (tactics, morale, strength curve), compare with real shot shares, fix the cause; no hidden help for opponents. 2026-12-29: cause in the watched game: the system matchup paid the same edge twice, and breakaways went in only 7 % of the time. Run-and-gun v the worst club 88 -> 77 % wins, by five or more 24 -> 16 % (aim 12). Final set being tested (a40b5bad).
- [ ] Max 2026-12-28: "did we make it so defenders look like they're actively trying to take the puck away as well". Measure as drawn how much of the time a close defender goes for the puck, then fix the biggest gap (engine job, after the balance). Max 2026-12-29 on the before/now clip: "the lunge toward is better in new but the visible poke attempt in the old one is good": both together (a17ed569).
- [x] Max 2026-12-29: "for players trying to deke defenseman they should try to deke when defender is exposed". Engine job (a40b5bad), before the flipping pairs: measure, then an exposed defender invites the move to the side he left open. Film with the new poke. DONE, installed 2026-12-29 (f7bcac2f). The puck coming off the blade in 40 % of dekes: mended in e15aee81, installed 2026-12-29 (729514a6).
- [ ] Max 2026-12-29 on the missed-poke-then-deke clip: "ya thats fine, i mainly wanted so defenders dont just idly skate next to who as the puck". Poke approved. Goal now: no long spells of a defender beside the carrier doing nothing visible (spells over 1 s and 2 s a game). The poke is installed (f7bcac2f); the idle spells are open (a17ed569).
- [x] Balance of styles in watched and simulated games: the trap holds a fast team up, rough teams take their penalties in simulated games too. Installed 2026-12-29 (729514a6). Open: hard forecheck v possession 44 % watched, half of it unexplained.
- [x] Simulated power plays: penalties counted 80 s instead of 120 (16 -> 20 % scored); third man in the box waits for his clock (merged b3408c4b 29 Dec; 16.3 -> 20.0 % over 12 seasons; full test running with the shootout, 9f4ad57c).
- [ ] The points race in simulated seasons is flat at the top: leader 83 on the fictional league, 94-101 on the imported one, against 121-153 in the NHL (28-34 men with 80+; ours 1.5). Goal leaders are right, so assists look short (a40b5bad, cause first).
- [x] (in the base) Max 2026-12-29: "i'm getting messages like this when they're already signed": calls about staying or a new deal only from a man in his last year with nothing signed; wrong promises go when the save loads.
- [x] (in the base) Max 2026-12-29: "i dont even know what this means" (a call about a lower line that never said so): each reason to ring is named in the line, callVoice.test.ts guards it. "i need ability to see the guys profile that he's talking about": names in texts and calls are links; names at the end of a sentence now link everywhere (lib/findNames.ts).
- [ ] Max 2026-12-29: "is there a way we can guarantee that the text doesnt souhnd like AI": told no guarantee; blind reread of every phone line (Astra, K:/codex-lab/phone-lines.txt), then inbox, meetings, news. Offered: "this line is off" on right click, waiting for the answer.
- [ ] Max 2026-12-29 (picture: a power-play carrier alone between the red line and the blue line, the nearest killer at the circles): "look how bad the gap is for defenders. they're all the way in our zone for no reason. also i'm noticing players with the puck will glide too much instead of doing a fast break they skate upright the whole time". Gap and pace: a40b5bad (before the points race); stance and stride: a17ed569.
- [ ] Max 2026-12-29 (picture: the goalie folded over at his post, glove up over the shoulder): "fix weird stuff with goalie like him staring at puck like taht and the glove looking janky a lot" (a9d19120).
- [x] Max 2026-12-29: "helmet cam should be a clickable button to swtich to that cam" (the label over a clicked man). Bigger button, a "Back to" button, clicked 12 times running in the real app.
- [ ] Line chemistry, Max 2026-12-30: "all 3 if you think it will improve the overall experience" (asked: "is the way chemistry and system works now good or can we make it better"). 1) honest labels: red only when it really hurts, with the cost in points a season (measured: a 32/100 line loses 3 % of its points, the worst 8 %, the best gains 8 %). 2) The rating counts time together, friendships and feuds (chemistryModifier, +-3 %), and says "14 games together, still improving". 3) Reasons that happen on the ice: no digger = fewer pucks won along the wall, feeder + shooter = better looks; whole band stays about as big, calibration rechecked. System fit stays as it is.
- [ ] Retired players as staff, Max 2026-12-30: "when a player retires you shouldnt see their old playing attributes (although you should still see their history) you should now see their staff attributes" (page: done, in test). Then, next free agent: "if they choose to go staff route after retirement, they'll be on the staff free agent market and can even get staff jobs elsewhere around the world (if they start with low attributes) . Example malkin retires, wants to go into front office work. cant get his first job because he has low attributes as staff in nhl so goes and manages or coaches some lower league around the world (according to location preferences and or nationality), their staff attributes can raise from experience over time. also can have odds of a retired player being good off the rip of something or starting low"
- [ ] Text review page for Max, 2026-12-30: "after the round of testing for the ai text, i'll try to review all of htem manually if possible to flag any". One page with every line as the game shows it, by speaker, with a flag and a note; the flags come back to me as a file.
- [ ] Assistant's read on Tactics, Max 2026-12-30: "i dont think provides any value, either we rework it to be useful or remove it". Rework with the chemistry job (same screen): he names the change (who for whom, which unit, what it is worth in words), one click makes it, up to three, and no bar at all when he has nothing.
- [ ] Legends on cards, Max 2026-12-30: "I also dont like the shapes for pictures, for legends just try to find pics we dont have for legends in our DB and add them to our face pack". Free-licence photos only (Wikimedia Commons), into the local mod pack, never the repo; K:/facegen-lab/legends. Where none exists: no drawn man, a card of crest, number and name. Lawton Zacher is a real man without a photo (not a newgen).
- [ ] Card binder, Max 2026-12-30: "I also want massive additions to sets and missions for card binder, so people always have something to chase". Astra, branch astra-cards, brief K:/codex-lab/task-cards.md: 150+ album collections in chapters, 6 to 8 season sets, 80+ missions tied to playing (three open), 16 to 24 packs a season, measured over ten seasons.
- [ ] Faces for real men without a photo, Max 2026-12-30: "you should be able to find any face for any player online, even if its not just their face". K:/facegen-lab/realfaces: 80 from the NHL's own site matched on name and birthday (8,537 missing in all); next Wikidata/Commons, then league sites that allow it; crop from action shots. Local mod pack only, never in the repo or a release.
- [ ] Phone you can use, Max 2026-12-30: "i want ability to contact my coach on my phone to either set lineup rules (like always keep xyz here) , or if we want to propose a different system, and any other thing you think might be useful. Also same with the players on the team, i should be able to contact any of them on the phone to do useful things or ask them etc etc, that could give more insight as well which could give the phone more value. if you see other ways to make the phone better add that". Agent af0dc51cd109e0de4.
- [ ] AI-sounding text, Max 2026-12-30: "i think we need to plan a correct solve for this to the point you wouldnt even know we used AI anywhere in the game". Plan told to Max: 1) no false sentence: every claim of the 51 scenes checked against what the game knows (Astra, K:/codex-lab/truth), then inbox, meetings, news; 2) rewrite: blind reread as for the phone (531 lines replaced); 3) fewer lines: nothing specific to say, no line; 4) Max is the last test.
- [ ] Data Hub, Max 2026-12-30: "all the numbers as the default page" and "The thing that would actually be useful is ones specifically for our team that the data analyst uncovers". Done: tables first, one public story at the side. To build: findings about OUR club (lines and pairs that work, when goals go in, where shots come from, tired nights, special teams), each true from the games on file, with what the GM can do about it.
- [x] Card packs, Max 2026-12-30: no bronze to diamond ladder, no large name behind the card.
- [x] Goalie "Third time this month you've pulled me" after one start, Max 2026-12-30: only a struggling starter comes now, and he asks if the net is his.
- [x] "Breakout summer: He played all season" on a rookie, Max 2026-12-30: says how many games, last season, in which league.
- [ ] Max 2026-12-29: "i want blood / brusies in fights and they shouldnt last so long" (aabfd989: shorter bouts, marks from the punches that land, switch "Blood in fights"). "and the bruises should persist after this game but go away after a bit": kept in the save, fading over 1-2 weeks of game days. Steam: the content survey must then say blood in fights.
- [ ] Real prospects without a photo show initials (1,856 of 4,475 active real men; no invented face for a real man): silhouette in the club jersey, offered to Max 29 Dec, waits for the answer.
- [ ] The puck carrier in normal play: shaft or forearm goes through his own body in 29 % of the pictures in the last 2.5 s before a shot (default skater, clip-through.mjs at 0.12 ft; shaft through torso 22.5 %). The shootout handle has 7 %: K:/codex-lab/report-shootout3d.md, and swingRig.ts/dekeMove.ts on astra-shootout. Measure on the owner model first.
- [ ] Max 2026-12-29: shootouts played out in the watched game ("yes"), after the dekes: docs/handoff/shootout.md. He may pick his shooters; the coach's order is the default. Engine half and a first 3D version on branch astra-shootout (not merged); round 2 with Astra: K:/codex-lab/task-shootout3d-2.md.
- [ ] Max 2026-12-28, spoken notes on trailer cut 1 (docs/handoff/MAX-TRAILER-1228.md): cut 2 (ad7eb256). In the game: arms in the spotlight skate, a goalie's arm going behind his back, handshakes all in step (a9d19120). Also Max, with a picture: "also clipping thorugh goalie here" (Cup scene, clapping hands through the goalie in front; a9d19120, first). And: "a banner being raised could be a cool shot to add as well" (championship banner after the Cup lift; ad7eb256). The game fixes are merged 2026-12-28 20:55 (dbe921c3): light show arms, goalie arm, handshakes, room at the Cup, suit hands. Left: low glove off the stick for half a second as men set off; goalie's blade on his own pad at the Cup award. Cut 2 (75 s) went to Max 2026-12-28 21:10; open with Max: fight in or out, Cup lift 4.2 s. For cut 3: say mod support, a fuller Data Hub graph, the traded men changing sides, the deke's puck in the net, the new handshake. Balance (a40b5bad): too many slot shots come from where we choose to shoot (20-30 ft 13.0 attempts v NHL 6.8; 40-50 ft 2.8 v 5.6; tips 1.1 v 4.5), so loosen the 27 December weak-shot rule, then tips, then high blocks. DECIDED: LEAGUE_PARITY goes to 0 with the final set, one rule for watched and simulated games. The faults found while filming (freeze with the face pack, torn crest, helmet camera, draft room widths, agents' month, first offer, public rank, club rates per 60, draft grades on the board's list) are merged 2026-12-28. The story trailer's 10 s sample is with Max. Next for the balance: close out the walk-in from 30-45 ft; the kill protects the middle (5.4 slot attempts v NHL 2.2); then trim shots. INSTALLED 2026-12-28 23:15: 9c706958 (7,794 tests); club rates per 60 and the draft grades' list (744dee82) wait for the next one. Max 2026-12-28: trailer notes come tomorrow (story way, captions, fight, Cup lift all open); face pictures allowed soon, NOT now; yes to adding the young prospects missing from the real-roster mod (local data only, aabfd989). DONE 2026-12-28 night: 840 men and 32 junior clubs added (f40ff1f9; backup database.pre-prospects-2026-12-28.bak.json). Causes: junior clubs read as NHL/AHL by nickname, clubs outside our leagues, 25 a club. Next there: check in the app, staff lists swollen by the same fault, a proposal for the 15 September draft line. Staff lists, lapsed draft rights, club pages of other leagues and draft years merged 2026-12-29 (4ddca0d6; mod swapped 01:01, backup database.pre-staff-2026-12-29.bak.json). OPEN with Max: build the 15 September rule for new careers (about 29 % of a class are late birthdays and go a year early now)? Next: logos for the 32 clubs (mod folder only); a retired player's own face on the 3D coach. Defenders drawn going for the puck merged 2026-12-29 (6e954a37; passive near the carrier 38-44 -> 31-32 % in two games, no gain in a third; the rest waits for the engine's own rules). INSTALLED 2026-12-29 04:00 as 39203e19 with the coaches' own looks and club logos in World standings and on the draft board (full set 7,816 passed; saves backup 2026-12-29-before-defenders). DECIDED: the balance aims at the NHL's 2024-25 season totals (goals 3.01, empty net 0.20, shots on goal 28.3, saves .900), with our count of 204 of its games for where shots come from (slot attempts 12.7, counter-attacks 1.16 a team, ours 0.5) and penalties 3.72, not at the old 2.96 / 30.9 / .912, which came from our own games. MAX SAID YES 2026-12-29: the 15 September draft cut-off for new careers (in work), other clubs shop the staff market (in work), portraits run again from man 361. READ THE NIGHTLY BOTS EVERY MORNING (build/qa/<date>/report.md): open from 28 and 29 December: the uniform editor closed only by its Back button, which the bot did not know (FIXED 29 Dec: Esc too, and the bot knows Back); Continue stuck at the 2027 entry draft (28 Dec, check whether game or bot); sidebar items not clickable under it; ticker buttons outside a 1366x768 window; slow pages (Tactics 19 s, Transactions 14 s, on a full PC). Two windows "died" on 29 Dec at 03:13 and 03:22 with no crash logged and the game still running: most likely the VPN cutting the bots' own connection.
- [ ] Max 2026-12-28, second trailer, after the main one: "a second trailer as well thats sort of like a story, of a player getting drafted, following his career as he gets older, like a match cut of his image face to it in 3d with the nicer lens / camera up close and then finally his retirement and eventual him getting hired as a coach". Portrait-to-face test shown and REJECTED by Max 2026-12-28: "the story trailer test looks bad it shouldnt be a closeup on the faces at all it should be within the context of gameplay". So: his career told in play, one number followed, portraits only where the game shows them, cuts from those screens into real play. First step: a 10 s sample with two cuts (draft to first shift, rookie to veteran in one stride). Music (Max: "final surge or decisive lift would be good for those trailers"): main trailer decisive lift, story trailer the last 75 s of Final Surge, unless Max swaps them.
- [ ] Max 2026-12-28: "if a players number gets retired there should be a cinematic in pregame showing the banner getting raised and the retired player waving at the crowd". Next free agent slot; build on the Cup banner night (home opener). First full version in the team base (9806ce44, film build/next-level/number-night/number-night.mp4, shown to Max); second round on the man (age, suit, hair, light) with a9d19120. Max 2026-12-28 on the film: "jersey retirement is great other than legs clipping through the suit": first item of the second round. "also make his walk out in the ceremony less bow legged / robotic". Both done and merged (648a93b5: no trousers through the jacket in the full or short version, own walk in shoes, older man, slimmer suit); film sent. First version is in the normal game (f72433d8), this one too since 2026-12-28 19:50 (6cea771d, 7,767 tests). Left: the hem lifts a little over the forward leg.
- [x] Nightly bots, checked 2026-12-29 05:40: Continue "stuck" at the 2027 draft is the board's offer waiting for the GM's answer (page opens, toast says so); save/load is sound (roster, standings, money, tactics equal; the bot read the top bar a moment too early). Both mended in the bot. Real and fixed: the captain line on Dynamics cut off at 1366 px. The Offseason row scrolls to its section, so it works. Staff market merged (ee941612), birthday draft merged (c0b05a9b), Credits tab (0c1e1cea). INSTALLED 2026-12-29 06:21 as 3331cae0 (full set 7,844 passed; 124 pictures a second in the trial game; saves backup 2026-12-29-before-staff-market). Still open: slow pages on a busy PC, two windows that died at 03:13 and 03:22.
- [x] Lottery 2026-12-29: order and odds lists always show whose pick it is; the recap names the lottery winner when the pick was traded (33ee43bc, b5f7169c). Seen in the app at full size; 1366 px not seen.
- [x] Installed 2026-12-29 11:49 (2ecf3401, 7,849 tests): balance set against lopsided games, lottery owners, breakaway camera, made-up men's 3D heads (366 of 368 portraits).
- [x] Installed 2026-12-29 15:56 (1866ed23, 7,860 tests): both coaches play the score (`EASE_OFF`, 60bbc059, run-and-gun v worst club won by 5+ 11.9 %) with a line in the match view (24b91f85); see the line in a running game first. Also in: near spectators, beaten defenders come up beside the carrier, clear-steal takeaways, no foul replay in a goal celebration, a penalised man always leaves the ice (1f80fddf).
- [x] Black, featureless spectators near the glass, also likely Max's "completely black silhouette faces" of 25 Dec: a browser fault with gl_VertexID in the crowd shader, only in the app (9875ce78, merged, next install). Check crowd changes in the app. Trailer shots recorded in the app with near fans: record again.

- [x] Max, 30 Dec: "make faces for the gms in the league as well" (rival GMs and agents: `deskMen`; to look at on screen before install)
- [x] Max, 30 Dec: "wondering why my PK is so bad every year": average killers and two unlucky years, no fault in the sim; the Data Hub kill page now lists the killers.
