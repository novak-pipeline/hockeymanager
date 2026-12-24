# Arena and picture (job 4)

## What EA does, why ours cannot, what I chose (24 December 2026)

EA's building is carried by four things. **People**: real modelled fans behind the glass, in club colours, clapping and
filming; further up a dense, dark, coloured mass. **Glass**: clear, thin, seen by its seams, posts, puck smears and faint
reflections, never by a grey veil. **Boards and ice as one lit set**: glossy boards whose lettering stands in the ice below
them, sharp at the foot of the wall and gone a few yards out. **Depth behind the glass**: ledges, aisles, rails, doors.

Ours cannot get there by tuning. The fans are 28 pixels a foot, painted once in Blender, three views, no real folds or
faces; at the glass they are smudges and up the bowl black cut-outs. The glass adds a constant grey to whatever is behind
it. The boards are one flat strip with a painted picture. Behind the glass there is one grey step and nothing on it.

Options for the people (everything else depends on them):
1. Render a bigger atlas. Cheapest; still flat cards two metres from the lens, still no movement between poses.
2. Buy or generate people. Not allowed (bought model may not ship as crowd art), and the Tripo plan refuses modelling.
3. **Chosen: one cast of our own people, two ways of drawing them.** Eight people modelled by script in Blender, their
   sweaters and coats hung on them with a real cloth simulation in each of 14 poses. The rows near the ice are drawn as
   real meshes from a table of poses on the graphics card (they move from one to the next); the bowl uses cards that the
   game itself draws from the same people when a match opens. So near and far match, a club change recolours all of them,
   and the art is one small file of ours in git instead of an optional folder outside it.

Glass, boards, ice, benches and bowl are rebuilt around that in `arena.ts` and new files beside it.

## Where it stands (round 1, 24 December 2026)

- `people.ts` + `assets/people.bin` (2.6 MB, `scripts/blender/arena/people.py`): the cast, `PeopleNear` (rows at the glass
  and the staff) and `bakePeopleCards` (the bowl). What a fan does is one shader text for both, `FAN_GLSL` in
  `crowdImpostor.ts`; the light on both is `FAN_LIGHT`. A club's second colour reaches the stands through `accentOf`.
- `rinkWall.ts`: the glass and the boards' wear. `arenaFit.ts`: aisles, ways in, suites, roof steel, benches, staff.
- The lower bowl is 17 rows, not 20, so no seated head reaches the ribbon board.
- Quality: `people: false` on the two lower steps draws the front rows on cards too.
- Measure with `arena-stills.mjs --perf=1` and read `gpu`; wall time on a shared PC moves by 20 ms by itself. Cost over the
  base, two rounds back to back: wide 0 and +2.0 ms, over the net +0.9 and +2.8, along the glass -0.1 and +1.2, bowl +0.2 and -0.3.
