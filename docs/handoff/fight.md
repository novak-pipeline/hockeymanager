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

**The way to the box** (`penaltyBox.ts` `toBox`, `wayRound.ts` `leaveStep`), for fighters and everybody sent off
- He comes in along the boards and turns in square to his door. Straight at it, the second fighter ran through the boards beside it and came back.
- A led man goes at 10 ft/s with his linesman beside him, others at 14; both faster only if the stoppage is short (it was 21 for all).
- Seeds 42 and 7: 15 men, each through his own door within 0.2 ft of its middle, 12 to 18 ft/s at the top.
- He faces the way he skates (`pose.ts` `facingTarget`, `ahead`). The rule for a defender backing up in front of the puck held for him too, and he
  went backwards in 67% of his moving frames; now 2%, while he turns. Men changing at the bench: 11% to 3%. Film: `fight-film.mjs --pen=<s of play>`.
- Sometimes nobody goes: the call was delayed and he changed before the whistle (seed 42, 567.8 s; 2 of 236 minors in 30 games). The hockey is right;
  the picture shows no man skating from the bench to the box.
- **A trap for test cameras:** the game does not draw the bodies of men its own camera does not see (`lessWork.ts` `Parked`), only their shadows on the
  ice. A second camera then shows dark patches and no men. Call `R.parked.sort(cam, R.menOnIce())` first, as `fight-film.mjs` does.

## Shorter fights and marks (2026-12-29)

**Length** (`engine/agent/fight.ts`, 2,000 planned fights): gloves off to linesmen 28.3 s before, 12.1 s now (p90 14.9, longest 19.4); the whole stoppage 36.3 to 20.1 s.
Fewer flurries, shorter circling and clinches; the gap between two punches is as it was. Landed share, endings, helmets and injuries are held by `SHORT`, which makes gas
and damage count more per punch. A game is the same up to its fight and goes its own way after it, since the stoppage is shorter.

**Marks.** `domain/faceMarks.ts` is the one place that says which punch marks him where (`blowsOn`, from the punch's own time, no random stream), how marks add up, and
how they heal. `render3d/faceMarks.ts` paints them in the head's own material, at places on the undressed body (`vRest`), so they sit right on every head.
- `engine/shared/fightMarks.ts`: a simulated game has only two majors, so the fight is planned there off its own stream. No result reads it.
- Career: `fightMarks` (additive in the save, healed ones dropped). `WatchedGame.playerMarks`, highlight clips and saved replays carry the older ones; tonight's come from the stream.
- "Blood in fights" (Settings, match graphics) off: `fightBlood: false`, bruises only.
- Pictures: `scripts/dev/render3d-harness/face-marks.mjs`. A fight with a cut: seed 15, the first one.
- **Trap:** `new THREE.Vector4()` has w = 1. Left so, every empty place counted as swollen and dried, and the whole face went out of shape as soon as he had one mark.

## The fight can be seen (2026-12-30)

- The officials wait beyond the two men as the lens sees them (`fightChoreo.ts` `linesmenSpots`, `beyondThem`; `rink3dRenderer.ts` `toFightLens`). They stood on a side fixed at the drop,
  and when the pair came round one had his back in a third of the picture. The lens also leaves a stand from which somebody hides one of the two (`cuts.ts` `lensBlocked`).
- The lens stands on the side the worst mark is on (`fightSide`), and moves in once they have hold of each other (`FIGHT_PUSH`): a head is about 180 pixels high at 1080p, 93 before.
- After it, if there is a cut or a bad mark: the man close as he is led off (often short, or not at all when the box is near), and again in the box once nobody stands at the glass.
- Measure: `fight-view.mjs` (share of the close picture's frames with somebody in front of either man).

**Falls short**
- The game's camera waits at the next faceoff circle while the two are led off (seed 42, about 32.6 s after the drop on): nobody sees it.
- An ordinary penalty: the camera is at the next dot too, and he is seen for the first 2 to 3 s only.
- The linesman waits 10 ft from a box door somebody is on his way to (`officials.ts` `clearOfDoor`); he goes on past it only while the man is far off.
- The dropped stick turns level in one picture as it leaves his hands, and falls flat.
- Skates pass through gear on the ice.
- The older bodies still drop blocks.
