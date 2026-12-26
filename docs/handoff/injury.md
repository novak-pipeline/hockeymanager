# A man hurt and helped off

- Engine: who, where and when (`INJURY_PLAY`). Drawn: `injuryScene.ts` (times), `injuryPose.ts` (bodies), `rink3dRenderer.ts` `injury*` (places, hands, stick).
- The ragdoll has only the fall (1.5 s). Then `himPose`: elbows and knees, head down, back on his heels, over again, onto one knee 1.1 s before `rise`, up over
  all of `rise` to `go`, off on one leg. It never holds still. Tests in `injuryPose.test.ts`.
- Helpers: the first one there bends over him with a hand on his back, the other stands by; from `go` short pushes, one skate and then the other. Each knows from the
  start which side of him he will take (`helperSide`): changing sides on the way swapped his legs and hands in one picture.
- `injuryArms` runs after every man is posed, since each arm ends on another man. Badly hurt: his stick stays on the ice (`hurtStick`). Lightly: he keeps it.
- Traps: `stickInGlove` reads where the stick points from where its heel is, so set the heel too. `stickOffBoards` flips any blade within 0.6 ft of the boards:
  point it inward before that.
- Film: `scripts/dev/render3d-harness/injury-film.mjs --seed=117` (views `game`, `close`, `behind`; `--choppy=1`).
