# Handoff: the new player model (2026-12-24, round 2)

Branch `worktree-agent-acbe7cf56be7d4d4a`, worktree `K:\Hockey Game\.claude\worktrees\agent-acbe7cf56be7d4d4a`.
Background and licence: `docs/SKATER-REWORK.md` (not yet updated for this round). The bought model and everything made from it,
pictures too, never go into git, online or into a generator. `scripts/blender/drape_sweater.py` (untracked) is not ours: leave it.

## Finished and committed, not merged into the session branch
- New man on by default where his files are; today's man where they are not (`?skater=today` in the harness).
- Files sealed into one pack for a release, with a package check. Two lighter versions for distance.
- Coaches: new head, hair, shirt cuffs, bare hands. Goalies: arms, front hem and stripe joins.
- Officials' posture and skates belong to another agent (`updateOfficials`, `officialPosture`). A patch for the floating skates
  is in `wip/pm/w4/officials-skates.patch`.
- The full `src/render3d` suite last ran mid-round: 723 passed, 3 failed. Those 3 were fixed; the full run was not repeated.

## Round 1 (overnight team, job 1): loose sleeves, smaller head, swinging sweater - in the game
**Why rebuilt.** Real and EA sweaters hang off the arm by gravity and move after it. Ours was skinned: cloth glued to bones, a tube
at the wrist, no swing. Ways: (a) fatter skinned sleeve: loose, but no belly or folds that belong to the pose; (b) live cloth for
every point: right, far too slow for 20 men; (c) cloth hung beforehand in 20 real arm poses and blended, plus a few live weights
for the swing. Chosen: (c).
- `sleeve_poses.py` -> `sleeves.py prep` -> `sleeve_sim.py` (`HANG="150 0 7"`: stiff, no self collision, big soft folds; all 20
  took about 11 minutes, 3 at a time) -> `sleeves.py bake` (irons out folds that went through themselves) -> `relight.mjs`
  (lighter versions cut with the folds). `sleeves.ts` blends the 4 nearest poses; shadow and motion blur do the same.
- `swing.ts`: 14 x 3 weights round the skirt, 3 a sleeve, on springs, written to spare bone slots. Socks do not swing yet.
- Head, helmet and visor x0.9 (`HEAD` in `whole.py`). Goalie arm squeeze: `GOALIE_FIT.arm` 0, `cuff` 0.12.
- The dark inside of the cloth is only drawn at cuffs, hem and collar (`vShut` in `wholeSkater.ts`).

## Round 1b and the first part of round 2 - in the game
- Sleeve reaches the glove and tapers (`WIDE`, `END` in `sleeves.py`); cuffs have a turned edge (`EDGE`; his hem came with one); officials' cuffs
  are snug (`SNUG`, `snugCuffs`), goalies' partly. Black cloth has a soft sheen on the ridges.
- The hem hangs over the seat (`Swing.hang`). The top of his pants and the back of his glove are drawn in under the sweater
  (`TUCK`, `GRASP` in `sleeves.py bake`), or they came through it. The cloth rests half way back out (`TUCK` in `swing.ts`).
  Check any change here on many men from behind (`pm/seats.mjs`, 24 shots): one man's video hid two faults.
- Socks swing, one weight each behind the shin (`SWING.sock*`). At most .07 ft: gentle.
- Visor: the shader mirrors ice, boards' line, dark stands and four banks of lamps (`wholeVisor`). They are drawn by formula, not
  taken from the real arena. Gloves: grain, wear and shaded seams (`wholeGear`), by formula too.
- Speed: pants patches worked out once a column; men further than 55 ft from the camera swing every other frame.
- `sleeve-through.mjs` counts shaft and glove through the hung sleeves (live swing left out). Since the sleeves were cut it counts only the part of the glove that belongs inside: 28 arms of 2,384 with more than 15% of it out (older counts used the part from 2.1 to 2.4 ft and don't compare). Tapering that part more (0.35 and up) gave 27, so it was left out: the cause was that the glove's hidden edge ended at his elbow and came out there when he bent it (now it reaches half as far, `UP` in cuff.py: still 28 arms, but about two thirds as much of the glove on the worst ones). The open end now rests on the glove's cuff (`REST`, `KEEP`) instead of standing round it 65 cm wide. Files: owner-round13.

## Round 2, second part - in the game
- **Speed.** Far cloth takes turns (over 55 ft every 2nd picture, over 110 ft every 4th), his bones are worked out once a picture
  (`FollowSkeleton.drawing`). Measure with `man-cost.mjs` (old and new alternating, medians).
- **Folds over back and chest** (`trunk.py`, same way as the sleeves): the sweater's body cut with cloth to spare, hung over his pads
  in 16 ways he bends and twists, appended to `whole_sleeves.bin`. `sleeves.ts` blends the nearest 4 (`readTrunk`). Run
  `trunk.py ... poses 16`, `prep`, `sleeve_sim.py` with `HANG="130 0 7"`, then after EVERY `sleeves.py bake`: `trunk.py ... bake`
  and `relight.mjs` (a sleeve bake writes the file anew, without the trunk).
- **Pants' legs** keep the maker's weights, evened out round the leg (`EVEN` in `sleeves.py`), inner corners lifted, the back one most. Weights
  set by hand from thigh to shin were tried and dropped: steps behind, gaps over the knee.
- **Body sizes** (`build.ts`): height +-6 %, width +-8 %, from `heightCm`/`weightKg` on the player's label; a man without them gets
  a size from his id. Goalies and officials stay one size.
- **Wear** (`manWear.ts`): snow on boots after hard stops, on clothes after lying on the ice, sweat late in periods.
- **Visor** mirrors one picture of the real arena (`arenaMirror.ts`, `visor` on the quality ladder), skates have grain and scuffs,
  skin has pores and a warm edge where light runs into shade.

### Agreed with job 2 (skating): how sizes work
His size lives only in `FollowSkeleton`. **Our hidden skeleton stays one size**: skates, hands, stick length, puck and every contact
are where the motion puts them, so nothing in `motion/` or the clips has to know. A tall man's hips are carried higher over the same
skates and his longer legs bend as much as ours do; his arms are longer to the same gloves. The stick is one length for all.
For the skating style use `rig.build.tall` (1 = middle man): `styleFor(id, rig.build.tall)`. It is set when a man is bound to a
rig. Please do not scale the root or our bones for height: it would then count twice.

## Still weak (after 2b)
- Folds on white backs stay faint; crest dents in the hardest reaches; a small pants corner behind a bent knee; hem on deeply bent men.
- The tongue of the skate shows as a dark speck through the front of the sock on a few men.
- Bench men, fights and the helmet camera with the new sizes: wired up, not looked at.

## Files
Kept in `K:\Hockey Game\build\player-model\wip\` (never add to git):
- `owner-round3\` (newest), `owner-round2\` and `owner-round1\`: the seven `whole_*` files (no sealed pack exists here; a build makes one). Working copies are in the worktree's `src/render3d/assets/owner/`. The main
  checkout needs them in its own owner folder to show the new man.
- `pm\`: scratch tools. `pm\w4`: `base.bin` (small head), `arms.json` (arms from real games), `poses.npz`, `sim\` (job, `out7.npy`),
  `peek.py`/`peek.sh` (look at a hung sleeve), `hang.sh`, `arms.mjs`. `pm\w2\whole.sh` builds him; `pm\w3` has the picture scripts.
  Several scripts have the old scratch path written in them: replace it with the wip path first.
- The bought model: `K:\Hockey Game\assets\3d\incoming\cgt-skater\GODOT RIG.glb`. Kit sheet: `pm\cgt\out\sheet.npz`.
- Pictures shown to Max: `K:\Hockey Game\build\player-model\whole\` (`fourth-*` is the "before" for the sleeves).

## Commands (Git Bash, in the worktree)
```
export PATH="/c/Program Files/nodejs:$PATH" PYTHONUTF8=1 S="K:/Hockey Game/build/player-model/wip/pm"
node "K:/Hockey Game/node_modules/vite/bin/vite.js" --config scripts/dev/render3d-harness/vite.config.mjs --port 5201 --strictPort
bash "$S/w2/whole.sh" --mesh            # builds and installs him (fix the paths in it); then copy whole/whole_skater.bin to w4/base.bin
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" prep     # rewrites the .pc2 files (left out of wip)
HANG="150 0 7" nice -n 19 "/c/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup \
  --python scripts/blender/skater/sleeve_sim.py -- "$S/w4/sim" 0 20                              # or first last, a few at a time
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" bake src/render3d/assets/owner
```
Bake takes whichever poses are done, so 3 or 4 are enough for a first look.

## Watch out
- `sealSkater` now wants `whole_sleeves.bin` too: with the loose files but no sleeves it makes no new pack (an old pack is still used).
- Do not merge the sleeves for Max to see before they have been looked at.
- One Blender or browser at a time, `nice`, silent; stop only your own processes, by PID.

## Round 11

- **Club logo pictures on the sweaters** (`sewnLogo.ts`, `setTeamLogos` in the renderer, `Kit.logo`). A picture is cut to its own shape once
  (a flat box round it is taken off), gets a thin sewn edge on dark cloth and is worn instead of the crest: 28 cm on the chest, small on the
  shoulders only when it is about as wide as high. When it comes late, `repaintCrests` redoes only the crest patches, one man a frame, those on
  the ice first. A club whose picture is the crest it already wears is left alone. Nothing of a real club is in the repo; tests draw their own.
- **Goalie's front hem**: hangs from his chest (`hangFront`, `GOALIE_FIT.breast`), and the lift over a raised thigh is made for his slimmer
  thigh (`SLIM` in `press.ts`). It was the lift at a skater's size that made the lip under the crest.
- **An arm unlike every hung one** (`STRANGE` in `sleeves.ts`) loses the hung cloth between 0.6 and 0.85 away: the goalie's bent resting arm drooped
  like a trunk. Skaters are nearer than 0.53 nineteen times out of twenty.
- **Glove cuffs** are drawn in a little more (`GRASP` 0.27 in `sleeves.py`): showing through the sleeve on 1 arm of 2,384, was 3.
- **Glove's laced web** (`WEB`, `LACED` in `goalieWeb.ts`): wider, so no arena shows through beside it, and still inside the rim.
- **Folded back**: looked at in nine of the Director's own low shots (faceoff, box door, scorer, bench ride) beside the smooth one, same frames.
  No clear gain at those sizes, so it stays off. The files are kept (`wip/owner-round10-folds`).
- **Torn chest bands and a kinked crest on a reaching man** (`trunk.py still <folder>`, last step of a bake). Two causes. The hung cloth was
  pushed along itself where it is sewn down beside the arm: that slide is now spread evenly over his chest. And a point keeps four bones: the
  fifth that was dropped was the left shoulder on one point and the right on the next; now each shoulder lets go evenly toward the middle.
  Tried and wrong: taking the slide away (a chevron folds in at the belly), or only above a line (the line kinks the crest).
- **Wavy band edges** (same step, files in `wip/owner-round12`): the sleeve's share on his chest is evened like the trunk's, the belly only across.
  It stops at 0.66 to 0.52 ft from his middle: further out it turned the armpit's cloth inside out (85 bits an armpit instead of 13).
- **Sleeves too long** (Max: they cover most of the glove; files in `wip/owner-round12b`). Measured on 1,556 arms of a match: 56% of the
  glove's length covered, and it hardly rides (0.03 ft from straight to bent), it was cut long. `cuff.py` cuts them on the baked files, nothing
  is hung again: 14% covered now, hem 0.09 ft short of the wrist joint, no bare arm (the glove's edge reaches up inside the sleeve).
  Bake order: `trunk.py still`, `cuff.py`, `relight.mjs`. Officials wear the same cloth: `SNUG.longer` keeps their cuff on the wrist, so
  `sleeves.ts` and the cut files belong together.
- **Cone of cloth over a resting goalie's pad**: the sleeve's cloth on his chest lies taut like the trunk's (`held_` in `sleeves.ts`).

## From job 4: speed (24 December 2026)

- Changed in your files, same result to 0.09 ft at most: `athlete.ts` (the hold's search and arm solver in plain numbers; `legCost` is
  skipped while `SEAT.legW` is 0), `pose.ts` (two-bone solver), `follow.ts` (`FollowSkeleton.begin/end`: bones once a picture).
- Round 5 (24 December, by job 4): the 5 ms given here before for `apply` came from a loaded PC; quiet it was about 2.7 ms with all it
  calls. The hold's search (`seatTop`) went from 0.8 to 1.0 ms a frame to 0.2 to 0.3 with the same result: `holdCost.ts` weighs in plain
  numbers, and seats that have already lost are not weighed to the end. Men out of the picture are weighed one frame in four.
- Every second or third frame for men far off was tried and is OFF: at the broadcast camera everyone is far off, it saved 0.2 ms, and
  now and then a stick went another way by feet.
- Bones are `RigBone` (`rigBone.ts`): matrices only when something moved, same numbers to the last bit. Never write a bone's `matrix` or
  `matrixWorld` yourself; set position, quaternion, scale. To hang a mesh on a bone after the match has started, call `wakeBone`
  first (`lessWork.ts`), or it is not drawn. `Swing.away()`: a man out of the picture has no cloth steps and starts from hanging still.

## Round 4 (24 December 2026): cuffs, folds on white, black cloth

- Owner files: `build/player-model/wip/owner-round4` (only `whole_skater.bin` and `whole_sleeves.bin` changed).
- Stick through sleeve stood at 25% on the new skating core; the 0.8% reported before was counted on the old layers. `pressCuff`
  (press.ts, slots 13/14 from follow.ts) moves the cuff's rim off the shaft at the fist. Always count on the default core.
- Folds: the `.w` of each cloth texel is how deep in a fold the point lies (-1 deep, 1 high); `vFold` in wholeSkater.ts holds back light
  by it. The normals are drawn steeper than the cloth hangs (`KEEN`). `trunk.py give()` frees the middle of the back only: with
  the sides free too, the chest stripe came through the back beside the armpit.
- Black cloth: `material.diffuseColor += 0.02`, broad sheen. A strong knit pattern on the shine made it a flat black shape.
- Judge all 24 shots of a part (`wip/pm/w7/sheet24.py`), not a chosen four: the stripe fault hid that way.
- Speed against `skater=today`, alternating: normal graphics -0.22 ms, low +0.36 (middle half -0.14 to 0.67), processor +0.2 / +0.1.
- Weak: a ragged edge in the crease over the chest stripe on deeply bent white men, one cuff with a ragged rim, a soft smear low on some
  black backs, the middle of the back still fairly smooth in some poses. A black shape filled one helmet view once (seed 3, 400 s, p26,
  before the last bakes); not repeated, not explained.
- Next: sock speck, crest dents, pants (seams, wear, fold shading).

## Round 5 (24 December 2026): torn scraps and smears gone, smooth back

- Owner files: `build/player-model/wip/owner-round5` (smooth back, for the base) and `owner-round5-folds` (folded back, not for the base).
- `trunk.py ... prep|bake ... plain` makes the smooth back; without the word it makes the folded one. Each needs its own work folder:
  smooth = `wip/pm/w6/sim`, folded = `wip/pm/w7/sim`. `trunk.py bake` runs after every sleeve bake, then `relight.mjs`.
- `sleeves.py`: the armpit is ironed flat (32 passes, no steeper normals, no fold shade), and `calm()` holds every normal within about
  `TILT` = 34 degrees of the lie of the cloth. A normal turned further off was the bright smear with a black notch on black cloth.
- Folded back: `held` keeps the old shape beside the armpits, `PIT` fills deep dents. The smears are gone, but Wallin 44's armpit still shows a
  small ragged white bit. The old back has a small tear at the same place, so the smooth one is not perfect there either.
- To compare the same frames after a merge has changed play, render the new cloth with the code from before the merge (`wip/pm/w7/sameframe.sh`).
- `hitPhysics.test.ts` "budget" fails when the PC is busy and passes alone.
- Next: that armpit, one cuff's ragged rim, sock speck, crest dents, pants (seams, wear, fold shading).

## Round 6 (24 December 2026): armpits, pants, cloth for the new arms

- **Whenever the arms or the trunk move differently, the cloth has to be hung again.** Job 6's longer arm took the usual elbow bend from 20 to
  55 degrees; the old 20 poses were then twice as far from the real arms (0.23 to 0.53) and the elbows looked crushed. Check with
  `wip/pm/w9/cover.py`; below about 0.25 is fine. The chain, with work folder `wip/pm/w9`:
  `arms.mjs` (two games, about 4 minutes, draws nothing) -> `sleeve_poses.py ... 30` -> `sleeves.py prep` -> `sleeve_sim.py`
  with `HANG="150 0 7"` -> `trunk.py poses 30`, `prep plain` -> `sleeve_sim.py` with `HANG="130 0 7"` -> `bake.sh`.
- Order of a bake: `sleeves.py bake`, `trunk.py bake ... plain`, `pits.py`, `trunk.py still`, `cuff.py`, `belly.py`, `relight.mjs`.
- A lump beside the head for a few pictures (seed 12, p18, 34.02): poses are chosen by where the arm points, not by its twist, and the two hardest-folded ones (6, 31) moved the cloth 1.6 ft to undo their own. `cuff.py` now holds every move under half a foot (`FOLD`, `FURTHEST`) and leaves pose 31 out (`PLAIN`; the number belongs to THIS hanging). Arms standing more than 0.35 ft further out than the plain sleeve: 84 -> 0 of 21,290 in play. Files: owner-round14.
- `belly.py`: men leaning on the boards bend 68 degrees and their front went through itself (torn bands). It takes the slack out of the one hung pose that is badly crossed (27: 135 triangles, now 0). Doing the same to all strongly bent poses was tried and dropped: skaters use those in play and lost half their crest. Files: owner-round13b.
- `pits.py`: sleeve and trunk are hung apart and added up in the shader; under the arm the sum went through itself. It takes the sum in 900
  real poses, irons it there, and fits the stored poses to that. It also sews his armhole's seam, which is open by a hair.
- `trunk.py`: the sewn crest is stiff (`CREST`), no fold runs through it.
- Pants (`src/render3d/legs.ts`): shade from the other thigh, the trunk and the hem, creases at hip and knee, a sewn lower edge, light scuffs.
  All in the shader; the relief fades with distance.
- Tools with a camera of their own must switch off job 4's rule for men out of the picture: `R.parked.frustum.intersectsSphere = () => true`.
- Sock speck: 23 ankle close-ups, not seen again; closed.
- Owner files: `build/player-model/wip/owner-round6` (smooth back; 32 sleeve and 30 trunk poses, 7.8 MB of folds). The folded back has not
  been hung for the new arms: `owner-round5-folds` is stale. It needs its own trunk run (without `plain`).
- Counts: turned bits per armpit 92.8 -> 11.1 on 118 armpits; shaft through a sleeve 0 of 2382 arms, glove through the cuff 0.
- Weak: a small frill on a cuff's rim where the shaft pushes it (`pressCuff`); two men pushed into each other show the one through the other's
  hem, that is contact and not cloth.
- Speed against `skater=today`, both slots, alternating (medians of pairs): normal graphics -0.12 ms, processor 0.0; low +0.23 and +0.2; his
  bones +0.3 (was +0.6). `wip/pm/w9/both.sh` waits for both render slots without blocking the others.

## Round 7 (24 December 2026): shade that lasts to the wide camera, officials' trousers

- `legs.ts`: beside the fine creases there are a few broad folds, as shade only (`legBroad` pants, `bodyBroad` sweater). They come in as a pixel covers more cloth, so the close look is as in round 6. Arms and trunk now shade each other (`BODY_SHADE`), thighs shade each other more (`LEG_SHADE`), pants have a dull nylon shine.
- `trousers.ts` (new): an official's shorts are drawn in to one long trouser leg, the socks let out under them, over the boot. In the shader before the bones, for his looks, his shadow (`sleeves.ts`) and motion blur. On through `snugCuffs`' flag, so only officials.
- Tried and dropped: a softer cuff push (`press.ts`: wall 1.0, a rounded start). The crinkles at the rim were the same with and without it, so they sit in the hung cloth, not in the push. Patch: `build/player-model/wip/pm/w10/cuff-soft.patch`. Look at the rim when the cloth is hung again.
- Waiting: the folded back and any new hanging, until the coordinator says the arms (jobs 3 and 6) are final. Then hang sleeves, smooth trunk and folded trunk together, once.
- Still weak: white sweaters stay pale on pale ice, the gain at the wide camera is small; the back of a black sweater has few folds until the folded back is hung; faint sock lines on an official's lower legs.
- Speed is NOT settled: on a busy PC (today's skater 8.1 and 10.8 ms at normal) the new man measured +0.37 and +0.93 ms graphics at normal, +0.37 and +0.36 at low; round 6 was -0.12 and +0.23. Measure again when the PC is quiet; first suspect is the arm and trunk shade in the vertex shader (`legs.ts`, the `else` part of `legVert`).
- Pictures: `build/next-level/1/round7-*`. Tools: `build/player-model/wip/pm/w10` (`wide.mjs`, `crops.py`, `crowd.mjs`).

## Round 8 (24 December 2026): Low without the shade, white cloth on white ice

- `QUALITY_LADDER.shade` (off in the last two steps) drives one uniform, `uShade` (`menShade` in the renderer): off, none of `legs.ts` is worked out.
- Fault from round 7, fixed: a goalie's snug cuffs (0.7) also drew his pants in to trousers. Only a full 1 does now (`sleeves.ts`).
- Officials' trousers ignore the seams and sock ribs of the clothes under them. Checked in a full stride, backwards, at a stop and at their most bent in the frames sampled (77 degrees at the knee). None was seen kneeling.
- White cloth (`PALE` in `legs.ts`) takes lamps and room light cooler, its shaded side and edge darker. Measured against the VIP-HTD broadcast clips (look only): white cloth there is 12 to 33 levels bluer than the ice, ours was 1 to 4 and is now 6 to 11. What still differs is the ice: about 205 to 235 on TV, 175 to 212 here (the coordinator's and job 4's).
- Stripes: they are paint on the kit sheet, found by UV, so hanging the cloth cannot move them. Told job 9 to keep the existing places (hem, above the cuff, side of the pants, socks).
- Tools: `build/player-model/wip/pm/w11` (`off.mjs` officials in motion, `crops.py` and `tone.py` white against ice).

## Round 9 (24 December 2026): stiff goalie pads

- Least real on our goalie beside the NHL clips, worst first: (1) his leg pads bent round the knee like a hose; (2) his chest and shoulders are a skater's, theirs are a broad square block; (3) blocker, glove and pads carry one swirl and stitch pattern for every club, and the inside of the glove is plain white plastic. Only (1) is done.
- `goaliePads.ts`, called at load by `wholeGoalie.ts`: what hung on the thigh goes to the shin, the top stands 0.95 ft above the knee, the flaps behind the knee fold onto the slab, the thigh strap joins the other three. No file of the model changes. His sock tops are drawn in further (`GOALIE_FIT.sock`): the old pad hid them coming through the pants.
- The slab in the shin's frame (ft): x -0.42 to 0.46 (left leg), z 0.20 to 0.54, up to y 0.95.
- Pads cross in none of the 27 shapes (control: a pad laid over itself reads 76%). Gloves inside pads are counted by points, so a glove passing right through the slab can read 0: REST does. Look at the picture too.
- Open, with job 6: the catching glove goes through the pad in REST and COVER; `onPad` in the renderer aims inside the slab; the pads leave a gap between the knees in FLY.
- `goalie-gym.mjs` drew an empty crease since the parked rule; fixed.
- Tools: `build/player-model/wip/pm/w12` (`gym.mjs` with near, low and rear cameras, `--away=1`, and the counts).

## Round 10 (24 December 2026): the goalie's block, his pads' height, his gear per club

- `goalieChest.ts` (new): moves the points of the sweater at load, flanks 0.19 ft out, corners and breast forward, shoulders up, upper sleeve thicker, normals turned along. Nothing moves in the middle, so crest and number stay true. The bones do not move.
- `sleeves.ts`: `goalieHere()` in the shader (cuff value 0.7). A goalie's hung trunk lies nearly flat over the protector, there is no fold shade under the collar bones, and the cuff of the catching hand stays inside the gauntlet (it came through the pocket as a pale crescent).
- `goaliePads.ts`: `PAD.rise` 1.24. Drawn, the top is at about 1.16 (rounded corners). Measured on the drawn points the pads cross in none of the 27 shapes; nearest points in the butterfly 0.06 ft. A plain box of 1.24 ft says 1.5%, which is the box, not the pad.
- `goalieGear.ts` (new): four designs of our own (bands, edge, chevron, panel) painted in the gear shader over the old sheet, picked by the club's colour, same set at home and on the road. White base for most, about a quarter in full colour. The glove's inside is leather. The old relief is flattened where we paint.
- `goalieWeb.ts` (new): two laced ovals in the glove's open gaps. They belong to the group `helmet`, which on a goalie means everything he wears of today's gear.
- `sleeves.py`: the open edge at the wrist is evened out along itself in the bake (`CALM`, `HEM`): neighbouring points stood in and out like a frill.
- **Cloth hung once more, for the arms of base 4529540c**: sleeves, smooth trunk (in the game) and folded trunk (kept off). Work folder `wip/pm/w14`: `poses30.npz`, `sim`, `trunk`, `fold`, `fin.sh` = the whole bake in order. Owner files: `build/player-model/wip/owner-round10`, folded set `owner-round10-folds`; before it was `owner-round6`'s cloth.
- After EVERY bake run `far.py` (in `w14`): the most a stored pose moves a point should be under about 1.6 ft. Three of the new poses twist the forearm so far that the blend of bones is nearly flat, and its plain inverse stored moves of 17 ft; `sleeves.back()` (`THIN`) now bounds it, `pits.py` uses it too and leaves a point alone where it still runs away (`WILD`, `FAR`).
- Numbers on today's arms, old cloth -> new: distance from a player's arm to the nearest hung pose 0.39 -> 0.31, turned bits per armpit 13.2 -> 11.2, shaft through a sleeve 0 -> 0 of 2,384 arms, glove cuff more than 15% out 0 -> 3 arms.
- Still weak: the front hem of a crouching goalie is folded unevenly (the stripes there look torn on the dark kit); the glove's rim shows a thin pale line beside the web; REST's glove goes through the pad (job 6 told).

## From job 4 (24 December 2026)
- `wholeVisor` and `wholeGear`: the lamps and the building that visor and shell mirror are multiplied by `mirror.level`, so they go dark with the lamps (`renderer.setHouse`). At 1 nothing changes.

## Bare wrists in a fight (25 December 2026)
- What was wrong: a fighter's sleeves stood open and you looked into an empty tube. Two causes: his cuff number (`fightGear.ts` `CUFF` 0.45, kept under 0.5 so he is not taken for a goalie) closed the sleeve less than half way, and the bare fist ended at the wrist with no arm behind it.
- Now `sleeves.ts` reads a number under 0.5 as twice that, with a lengthening of its own (`SNUG.fighter`), and `forearmsOn` puts a bare forearm up the sleeve: a child of the fists, so it comes and goes with them, one small draw more per fighter.
- Seen on seed 42, 799.1 to 807.6, p35, from both sides and in the game's own picture. Officials, goalies, play and celebrations look the same as before. No new owner files.

## Folded arms (25 December 2026, owner-round15)
- What was wrong: on tightly folded arms the sleeve was a wrung rag beside the arm and the glove's edge stood up out of it as two prongs. In five of the 32 hung poses (6, 7, 12, 22, 31) the arm had come out of the sleeve while the cloth was hung: straight out from the forearm there was no cloth on most sides.
- `cuff.py` now finds such poses itself (`beside`, share `BESIDE`) and gives them the plain sleeve; the hand-written list is gone. After a new hanging read its line "hung beside the arm, left out".
- Counted over 2,398 arms (`sleeve-through.mjs`, seeds 5 and 21): glove more than 15% out 23 -> 20, the worst arm 40% -> 23%, shaft through a sleeve 0 -> 0. What is left is edge inside the cuff that no close picture showed.
- Weak: those arms have no hung folds, so from the front the sleeve is smoother than its neighbours.

## Bare fists seen close (25 December 2026)
- `officialHands.ts`: the fist is cut finer (48 instead of 36 steps), its fingers are apart, it has knuckles, the thumb lies across the first two fingers, and the clefts are painted dark and red by how closed in the skin lies there. The open, pointing and puck hands are unchanged.
- `handSkin.ts` (new): the skin of a fighter's fists and forearms, reckoned in the shader from the attribute `hand` (the point in the hand's own space): uneven tone, red knuckles, grain, cords on the back, a thumbnail. No pictures. Fine detail fades as it gets too small to draw.
- Officials still wear the plain skin; they would need the attribute on `handShape` and this material.

## Sleeves that changed shape from one picture to the next (25 December 2026)
- What was wrong: `sleeveShares` looked the four nearest hung poses up afresh every picture, with nothing kept from the one before. When an arm crossed from one pose's ground into another's, the cloth went over at once, up to half a foot in a sixtieth.
- `sleeves.ts` `SleeveMemory`: a share for every hung pose and arm, which follows the lookup in two steps of `SETTLE` (0.04 s) each. One step of 0.07 s was tried first: the jumps got shorter but no rarer, because it set off at full speed.
- `Swing.step` gives the time (`FollowSkeleton.pass`) in EVERY picture, also for far men whose swing waits its turn. Men without a `Swing` keep the plain lookup. A cut, a seek (`forgetBody`), or being out of sight forgets (`FollowSkeleton.forget`), and the next picture has the right shape at once, also with the game held.

## The hem of men far off (25 December 2026)
- What was wrong: to save time a man's swinging cloth is worked out only every second (55 ft) or fourth picture (110 ft). In between it stood still, then jumped by up to 0.39 ft. The broadcast camera stands that far off with a long lens, so that was most men.
- `swing.ts` still takes its turns, but the drawn weights glide to each result (`goal`, `glide`) over as many pictures as the last turn took; his cloth is that much late (at most four pictures). Near men are drawn as before.

## Creases in the bent plain sleeve (26 December 2026)
- What was wrong: the five poses without hung cloth (see "Folded arms") wear the plain sleeve, and bent it was a smooth pipe.
- `creases.ts` (new): one height over the resting cloth, folds fanning out over the crook of the elbow and drag lines round its tip and up towards the shoulder. The vertices move by it (also in shadow and motion blur), the pixels take light and shade from it. No new owner files.
- Strength = how far the elbow is bent (`CREASED`) times how much of the plain sleeve he wears after `SleeveMemory`, so it comes and goes with that fade. `follow.ts` writes way and strength of both arms into the last free vec4 of the sleeves' slots: there is no spare one left. `readSleeves` finds the plain poses itself (no fold in any point).
- Do not let the wander of the drag lines grow: at 0.8 the lines closed into a ring on the back of the upper arm.
- Weak: from the Director's cameras the difference is small; arms with hung cloth are unchanged.
