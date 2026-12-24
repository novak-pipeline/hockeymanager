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

## Where it stands (round 2, 24 December 2026)

- `iceWear.ts`: every man's path since the period began, cut into one picture of the sheet (R cuts, G snow), 20 px a foot at
  the top step, 12 at the next, off below. It comes from the timeline, so a jump lands on the right ice, and it is wiped at
  the next period. `iceLook.ts` reads it (`tSheet`): the paint sits an inch down, cuts and snow dull the shine, lines keep
  more of their colour than bare ice. The mirror in `arena.ts` smears more the steeper you look and the more the ice is cut.
  The sheet's average brightness did not change (199.2 before, 199.0 after, at one spot in the wide view).
- Playback seconds include stoppages: period 2 of seed 3 starts at 1400.75, not 1200.
- `manLight.ts`: ice bounce and an edge from the far lamps, patched onto every man's material. The numbers are
  `manLight` in `artStyle.ts`; `R.manLight.set({...})` in the harness changes them live. A proposal, not settled.
- `scoreboard.ts`: replaces the old box and `paintJumbotron`. Three draw calls, real score, clock, period and crests; a club
  in black or white is lit in its second colour. The office still hides it by its place (y 62, x 0).
- Near fans wear the club's crest (`PeopleNear.setCrests`); the cards up the bowl keep the plain badge.
- Harness: `arena-stills.mjs --js=name:code;;name:code` shoots several looks of the same moment; `--perf=1` now gives `cpu`.
- Cost of round 2 over round 1 (two rounds back to back, median graphics time): wide +1.0 and +0.8 ms, net +1.7 and -1.0,
  close +1.5 and -0.3. Draw calls: wide 634 to 625, net 486 to 470. Processor time swung more between rounds than between
  versions, so no difference is shown either way.
- Open: which light on the men, which grading (`grades.jpg`), better faces in the first two rows, merging more draw calls.

## Where it stands (round 3, 24 December 2026)

- Settled: "middle" light on the men, grading A. Exposure barely moves the ice (it sits on the flat end of the tone curve),
  so the sheet itself is darker (`iceSurface.tone` 0.6). At 1100 s in the wide view the ice reads 196.1 (199.1 after round 2, 197.4 at b2161f61) and the crowd 7.2 (8.8 and 3.9).
- `footShade.ts`: a multiplying quad under each man instead of the old blobs. Eight lamps' worth of faint shadow from a
  slanted post between his skates and his chest, and a dark line under each blade that goes as the skate lifts. Strong
  numbers on purpose: bright ice squeezes a 40% drop to a few levels. Other looks keep the blobs.
- `houseLights.ts`: a ring of suites, doors and exit signs over the upper deck, light up the outer wall, phones in the stands
  (none in the first rows). `nearSide.ts`: walkway, backs of the boxes and back of the near boards; the last goes
  see-through with the boards (`softenNearBoards`).
- `goalShow.ts`: a home goal turns the ribbon, bands, outer wall and stands to the club's colour for 7.5 s; no strobe. The lamp
  behind the net lights the marks on the glass (`uGoalLamp`) for either side. The board shouts GOAL and the club's name,
  then shows the scorer until 13 s. Names come through `RinkColors.homeName` / `awayName` (new, optional).
- Glass: wet snow lies in bursts, low, on some panes, mostly at the corners; what is on glass well behind the man the camera
  is close on fades (`Rink3dRenderer.focusGlass`, `Arena.glassFocus`).
- `arena-stills.mjs`: views `lowwide`, `feet`, `faces`, `closeglass`.
- Cost against b2161f61, two rounds back to back, median graphics time (this includes what the rest of the team merged):
  wide +0.2 and +0.3 ms, net +2.2 and +2.3, close +2.4 and +0.8. Draw calls wide 549 to 470, net 416 to 469, close 540 to 582.
  Processor time: wide +1.0 and +5.6, net -2.8 and +3.1, close +4.8 and +8.6. Close is higher both times and not yet explained.
