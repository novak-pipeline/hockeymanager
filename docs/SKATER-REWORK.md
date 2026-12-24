# New skater: art target

One new skater, helmet to steel, on the skeleton we have (Max, 2026-12-23: a full rework, same rig). Off by default until
he approves it. Judged at three distances: 6 ft, 16 ft and the default broadcast camera.

## Course change, 2026-12-23: the bought body
Max turned down the MakeHuman head and its six faces ("weird toad like necks") and bought the skater he wants. That model is
now the body (`NEW_SKATER.body: 'bought'`, still off by default); our own is kept as `'own'` for comparing. The sections
further down describe our own body unless they say otherwise.

- **From the bought model:** head, neck, sweater, pants, socks, eyes, chin strap, and its helmet as an option
  (`&helmet=own` in the harness). **Ours:** gloves, skates, forearms, cloth weave, all paint on the kit. **Today's:** the
  helmet he wears unless told otherwise, the joints, clips and grip.
- `scripts/blender/skater/bought.py` does all of it from the shop file: swings it from its T-pose onto our rest pose, gives
  it our 24 bones, cuts the sweater onto our kit sheet so every club design works, closes holes, paints out the maker's
  mark on the helmet, and packs `cgt_*` into the git-ignored owner folder. Neither its colours nor its bones are used.
- Its licence (CGTrader Royalty Free, no AI) means: never commit the model or anything made from it, renders included, and
  never send it to an online service. Without the files today's skater plays, and without those the built-in one.
- **Sleeves** (`sleeve.py`): the model was made in a T-pose, so its sleeve bunched into rolls when he reached for the ice. The
  folds are taken out in the T-pose, the arm's turn is shared over more cloth, and the rest shape is solved to be smooth in
  20 unlike poses out of a played game (`scripts/dev/render3d-harness/pose-dump.mjs` writes them; the file stays out of git).
- **Hem:** level all round, closer to his seat and flanks, and it goes partly with his thighs, or it stands off his back like
  a skirt. **Socks** go with the thigh inside the breezers, or they come out through them. **Insides** of hem, waist and
  trouser legs are drawn, or the ice shows through.
- **Kit:** the body design ends on the armhole (`OwnerKitLayout.armhole`); the collar's ribs are drawn by the cloth shader.
- **Today's helmet** goes on without its ear loops and rivets, and the visor's four screws are plain studs (they were 3,900
  triangles). Gloves and skates are cut to 55%. He is 34,670 triangles in the game; today's skater is 45,542.
- **Stick through the body** (`mesh-through.mjs`, 200 frames each of seeds 5 and 11, 1,985 men): today's 4 shafts and 1 forearm,
  his 6 and 1, and a little deeper. Still to bring down: it comes from the wider pants and chest.

**Before release: packing the bought files.** The licence allows the model inside a game but not as a file a player can lift
out, and our owner folder is plain `.bin` and `.png` next to the code. The plan: a build step on Max's own PC takes the
finished `cgt_*` files (our cut, our bones, no source model), puts them in one archive of our own format, compresses it and
encrypts it with AES-GCM from Node's own crypto, and ships that one file in the installer, outside the readable part of
`app.asar`. At start the main process unlocks it in memory and hands the bytes to the renderer, never writing an unpacked
copy to disk; developer tools are off in the release build and the mod tools never list or export it. The key has to be in
the program, so a determined person can still get at it: this stops casual lifting, which is what games normally do, but it
is not a lock. Read the licence text once more against this plan before release, and check in the build that no `cgt_*`
file, source model or loose texture is in the installer.

## What makes it read as polished
1. **A hockey silhouette.** Square padded shoulders wider than the hips, a boxy sweater that hangs off them, wide pants,
   shin pads that make the socks thick, big gloves. He is recognisably a hockey player as a black shape.
2. **Big forms before small ones.** A few large folds where cloth really bunches (elbow, waist, armpit); calm cloth between.
3. **Every material answers the light differently.** Matte knit, slightly shiny nylon, dull leather, glossy hard plastic,
   bright steel. You can name each one from the highlight alone.
4. **Parts are separate things.** Rolls on the glove, a boot in a holder on a runner, a shell with vents over a liner,
   a strap under the chin, a collar with an edge. A dark gap where two parts meet.
5. **A living face.** Wet eyes with lids that shade them, brows, stubble, ears under the helmet, a jaw.
6. **The club owns the colours.** Everything a club can colour takes its colour from the kit; nothing is baked in.

## Built from references
Each part is made from photos of real gear, looked at and measured, never traced or put on the model. The photos (Wikimedia
Commons) and their list with source and licence stay in `build/player-model/refs/`, outside git. Read from a standing
player (about 143 pixels a foot) and built to:

| What | On the photo | On him |
|---|---|---|
| Pants leg at the hem, wide | .85 to .90 ft | .67 ft at the hem, .73 at the thigh (today's: .49 and .66); still slimmer than the photo |
| Sock at the knee / shin / above the skate | .66 / .60 / .44 ft | .57 / .52 / .41 ft (today's: .49 / .48 / .43) |
| Glove hanging, long x wide | .73 x .59 ft | set by the settled grip and hand bones |
| Sleeve | runs onto the glove cuff | ends on the cuff, above the backhand roll |
| Sleeve number | upper arm, just under the shoulder cap | same |
| Visor | from the brow to just under the nose tip | today's visor, brow and an inch of forehead showing |

## Budgets (per skater; today's is 45,542 triangles)
| Part | Triangles | Texture |
|---|---|---|
| Sweater, pants, socks, collar | 17,768 | 2048 cloth sheet (normal, shade) |
| Head, eyes, gloves, skates, strap | 24,638 | 2048 gear sheet (colour, normal, mask, roughness); the six skins on one 3072 x 2048 sheet |
| Our own helmet and visor (only without today's) | 5,844 | gear sheet |
| Today's helmet and visor | about 8,200 | today's own sheet |
| **All, wearing today's helmet** | **50,606** | |

Measured 2026-12-23 against today's skater, both teams wearing him, 1920 x 1080 on an RTX 5090, the two alternating in one
run: 18.6 to 19.9 ms in one run, 18.5 to 18.2 ms in the next, so about level within that noise. The 1024 maps gained
nothing on this card. In 1,482 poses the stick shaft passes through the drawn body in 0.5% (today's 0.2%) and a forearm in
0.1% (today's 0.0%), most likely from the fuller pants.

## Where each part comes from
| Part | Source |
|---|---|
| Helmet and visor | **today's, the one bought part on him** (Max's pick). Read at run time from the skater being played and fitted to the new head; nothing of it is saved, committed or sent anywhere |
| Our own helmet and visor, worn when today's is not there | our own script |
| Sweater, pants, socks, forearm sleeve, gloves, strap, blade holder, steel, stick | our own scripts (`scripts/blender/skater/`) |
| Head and its six faces | MakeHuman / MPFB base mesh and shape targets, CC0 |
| Skins | MPFB `young_caucasian_male`, `young_caucasian_male2`, `middleage_caucasian_male`, `young_african_male`, `middleage_african_male`, `young_asian_male`, CC0; tone evened, light stubble added |
| Brows, lashes, eyes | MPFB `eyebrow001`, `008`, `009`, `012`, `eyelashes01`, `low-poly` eyes with `blue_eye`, CC0; brows and lashes are laid into the skin |
| Skate boot | our own text prompt in Tripo (no picture uploaded), then posed, re-meshed, unwrapped and painted by our scripts |
| Skin weights | worked out from our own shapes and the joints, not copied |

Every MPFB file above says CC0 in its own header ("released as CC0 in september 2020") or in the pack's
`makehuman_system_assets.json`. The hair meshes are CC0 too but are not used: what shows under the helmet is painted.

**Also taken from the bought skater, at run time:** the joints' places, the clips, the stick length and the grip line. The
numbers for where stripes, numbers and crests lie on the kit sheet were measured on its unwrap (the new clothes are cut to
the same layout so every club design works).

No logos, makers' marks or real players.

## Building him
All scripts run with `blender -b --factory-startup -P <script> -- <args>` (arguments are in each file's header): `head`,
`helmet`, `glove`, `skate`, `sweater`, `pants`, then `gear` (bakes the gear sheet), then `cloth` (hems, collar, cloth
sheet, packs `new_skater.bin`). The results go to `src/render3d/assets/owner/new_*` (git-ignored; copies in
`build/player-model/rework/`). `NEW_SKATER` in `src/render3d/newSkater.ts` is the switch; in the 3D harness `?skater=new`
puts him on the home team, `&teams=both` on both, `&maps=1024` is the lighter setting, `&helmet=own` shows our own helmet.

## The whole bought model (2026-12-23, off until Max says yes)
The current route. The bought man is used as delivered (head, helmet, visor, sweater, pants, socks, gloves, skates, his own
weights and 61 bones) and `src/render3d/follow.ts` turns his bones after ours just before he is drawn: hands and feet ride on
our hand and foot bones, elbows and knees are solved with his own lengths, elbows are kept outside his chest, his shoulder
follows a far glove, and the wrist's turn is shared along the forearm. Clips, grip and skates on the ice are untouched.

- Build (only on a PC with the bought file; nothing it makes is ever committed): `bought.py ... --sheet` in Blender writes
  where the club sheet lies on him, then `python scripts/blender/skater/whole.py <rig.glb> <sheet.npz> <out>` packs
  `whole_*`, copied to `src/render3d/assets/owner/`. Without those files today's skater plays.
- `src/render3d/wholeSkater.ts`: plain standard materials with his maps. Our own lines do only this: the club's kit over the
  cloth's fine detail, club colours on helmet, gloves and skates, skin tone, a matt knit, a visor whose reflection is not
  thinned. Shade painted in his cloth only dims the room's light, never the lamps.
- Look at him: `scripts/dev/render3d-harness/studio.mjs` (alone, copied Blender lamps, poses kept from games) and
  `player-shots.mjs --v=new:skater=new&teams=both` (arena). `&body=bought` and `&body=own` are the two older bodies.
  `rush-video.mjs` records one rush from the broadcast camera and close up; `mesh-through.mjs` counts sticks through him.
- Where we leave his mesh, and why: the rings round his sleeves were sculpted by the seller, so `sleeve.py` redraws the sleeve
  smooth and narrower with long folds; crest, name and number lie by the length of the cloth and are stiff (`sewn()`); the
  sock inside the pants is drawn in; the glove's fingers are closed round the shaft (`shopgear.py`) and the whole glove turns
  onto the shaft as it lies in the hand (`follow.ts`, never our grip). The helmet's shell mirrors the rig's lamps sharp.
- Stick and body: `src/render3d/press.ts` presses his cloth in under the shaft, and lifts the hem over a raised thigh, in the
  vertex shader. The hold is never touched. `follow.ts` works out each frame which way each limb gives.
- Officials, benches and goalies wear him too once both teams do. Officials keep today's bare hands (`officialHands.ts`, wrists
  drawn in). Goalies (`wholeGoalie.ts`, joined at load) are his head, sweater and legs in today's goalie gear;
  `NEW_SKATER.goalies` or `&goalies=0` gives today's back.
- Known: the crest dents a little in the hardest reach; the shadow pass does not press the cloth.
