# New skater: art target

One new skater, helmet to steel, on the skeleton we have (Max, 2026-12-23: a full rework, same rig). Off by default until
he approves it. Judged at three distances: 6 ft, 16 ft and the default broadcast camera.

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

## Budgets (per skater; today's is 45,542 triangles)
| Part | Triangles | Texture |
|---|---|---|
| Sweater | 9,000 | 2048 cloth sheet (normal, shade), shared by sweater, pants, socks |
| Pants | 3,500 | same |
| Socks over shin pads | 2,500 | same |
| Gloves, both | 7,000 | 2048 gear sheet (colour, normal, mask, roughness), shared by all gear |
| Skates, both | 8,000 | same |
| Helmet, liner, strap | 6,000 | same |
| Head, eyes, brows | 8,000 | same |
| Visor | 500 | none |
| Stick | 600 | drawn by stickMesh.ts |
| **All** | **about 45,000** | frame time no worse than today's |

## Where each part comes from
| Part | Source |
|---|---|
| Sweater, pants, socks, forearm sleeve, helmet, visor, strap, blade holder, steel, stick | our own scripts (`scripts/blender/skater/`) |
| Head and its six faces | MakeHuman / MPFB base mesh and shape targets, CC0; skin picture `young_caucasian_male`, CC0, repainted by us |
| Eyes, brows, stubble, hair | our own scripts |
| Glove, skate boot | our own text prompts in Tripo (no picture uploaded), then posed, re-meshed, unwrapped and painted by our scripts |
| Skin weights | worked out from our own shapes and the joints, not copied |

**Still taken from the bought skater:** the joints' places, the clips, the stick length and the grip line are read from it
at run time, and the numbers for where stripes, numbers and crests lie on the kit sheet were measured on its unwrap (the
new clothes are cut to the same layout so every club design works). No bought mesh, weight or picture is in the new one.

NHL footage and photos are looked at for proportion only. No logos, makers' marks or real players.

## Building him
All scripts run with `blender -b --factory-startup -P <script> -- <args>` (arguments are in each file's header): `head`,
`helmet`, `glove`, `skate`, `sweater`, `pants`, then `gear` (bakes the gear sheet), then `cloth` (hems, collar, cloth
sheet, packs `new_skater.bin`). The results go to `src/render3d/assets/owner/new_*` (git-ignored; copies in
`build/player-model/rework/`). `NEW_SKATER` in `src/render3d/newSkater.ts` is the switch; in the 3D harness `?skater=new`
puts him on the home team, `&teams=both` on both, `&maps=1024` is the lighter setting.
