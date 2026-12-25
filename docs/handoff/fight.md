# The fight: bare fists and dropped gloves (job 9, 2026-12-25)

**What a viewer sees.** Both men drop their stick, then their own gloves (club colours, real shape), out of their hands. They fight with bare fists
until each is led off. The gear lies where it fell until the next faceoff.

- `fightGear.ts`: `bareFists` cuts the gloves off his mesh and shows both fists as one skinned mesh on HIS hand bones (not ours: the sleeves hang on his,
  and fists on our bones sank into the cuffs). `lyingGlove` / `lyingGear`: the same glove triangles laid on the ice, made in memory, never in a file.
- **`CUFF` must stay under 0.5.** From 0.5 to 0.9 `sleeves.ts` takes a man for a goalie and pins his sleeves to a chest protector: a raised arm tore
  into a glassy sleeve. A test holds it.
- The fists share the body's fixed bounding sphere. Left null, three.js skins them on the CPU and crashes on bones that are not in its list.
- `fightChoreo.ts`: stick off at 0.1 s, gloves at 0.4 s. `dropGlove` starts both from the hands as drawn, because the drawn man glides some feet past the
  spot where the sim stops him. After a jump past that moment they lie at the sim's spot, up to about 6 ft away.
- `rink3dRenderer.ts` `fightMen`: each man is looked at alone, so the second keeps his fists when the first is already off the ice.
- Film: `scripts/dev/render3d-harness/fight-film.mjs` (`--seed`, `--from`, `--views=game,side,ice`, `--choppy=1`). Fights: seeds 42 and 7; seed 3 has none.

**Falls short**
- The dropped stick turns level in one picture as it leaves his hands, and falls flat.
- Skates pass through gear on the ice.
- At the end of the walk off (seed 42, +33.7 to +34 s) the men go out of the picture on open ice, and dark patches stay on the ice there. Not looked into.
- The older bodies still drop blocks.
