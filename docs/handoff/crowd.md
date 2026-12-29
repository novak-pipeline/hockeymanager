# The crowd (job 9)

## What EA and the NHL do, why ours cannot, what I chose (24 December 2026)

**What they do.** In EA's wide picture the stands are not dark and not bright: a dense, mid-dim mass where you pick out faces,
hands and sweaters, seven in ten in the club's colour. A visitors' block is a patch of the other colour. Low cameras show real
modelled people behind the glass, each doing something else: filming, clapping over their heads, leaning on the glass, arms
crossed, talking to the man beside them. On a goal they do not rise together; it goes through the building. On real
television you also see faces turn with the puck, people in the aisles with cups, gaps where somebody went for a beer.

**Why ours cannot.** The figures are good (modelled by us, clothes hung by a real cloth solver) but there are only eight, all
grown-up, in five kinds of top, and only the two rows at the glass are bodies. Everybody else is a card with one straight-ahead face, so
nobody up the bowl ever looks at the puck. Visitors are sprinkled one here, one there. Between goals and big hits nothing
in the building knows what is happening on the ice. And the light leaves a fifth at the lap, on purpose, to hide all that.

**Ways to rebuild it.**
1. *Better cards only.* Cheap, but a low camera ten rows from a card always shows it is flat.
2. *Bodies for everybody.* Ten thousand people of a few hundred triangles: honest, but several milliseconds on a modest card.
3. **Chosen: bodies follow the camera.** One cast (fourteen people, 27 poses, with cups, phones, scarves and signs in their
   hands), drawn three ways from the same tables: full bodies for whoever is close to the lens, light bodies (a third of the
   triangles) out to where a man is about 17 pixels a foot, cards beyond that. Who is a body is picked again as the camera moves, for ANY
   seat, so a replay from the corner or a crowd shot up in row 12 gets real people. The cards carry the same light, and
   faces turned left, ahead and right, so the whole bowl follows the puck.
   What the crowd feels comes from the game's own events (`crowdMood.ts`), worked out from the clock alone, so a jump or a replay
   always finds it in the right mood.

**The riskiest part:** that a body and its card look the same when they swap.

## What is built (round 1)

| File | What it does |
|---|---|
| `scripts/blender/arena/people.py`, `people.sh`, `people_pack.py` | The cast: 14 people, 27 poses, cups, phones, signs, scarves. `POSES=cross,xstand people.sh <out> <parts>` remakes a few poses in minutes; the whole cast takes about 25. Keep the parts directory. |
| `src/render3d/people.ts` | Reads the file (PPL2), paint, light (`FAN_LIGHT`), the card sheet, the light bodies' triangle lists. |
| `src/render3d/crowdImpostor.ts` | Who sits where (`castCrowd`, `visitorsAt`, `emptySeats`), what each does (`FAN_GLSL`), the cards, `setPregame`. |
| `src/render3d/crowdBodies.ts` | Whoever is near the lens as a body, for any camera; crests, sign lettering, mouths. |
| `src/render3d/crowdMood.ts` | What the building feels, from the event stream and the clock. |
| `scripts/dev/render3d-harness/crowd-film.mjs` | The crowd through a goal, the visitors' goal, a hit, the dark house, as a silent film. |

**For the pregame show (job 8):** `arena.setCrowdPregame({ dim, phones, rim, rimLevel })`, every frame while it runs, `null` to give the
house back. `dim` 1 = the stands' own light is gone; `phones` = the share of people holding a phone up with its light on;
`rim` = a colour along heads and shoulders. It touches the people only: seats, stairs and ribbons are the house's.

**For the light (job 4):** the values stay in `artStyle.ts` `crowd`. With the people as they are now, the picture I judged by is
`dimCrowd(0.55, 0xffffff, 0.5, 0.35)`: brighter, white, far less light from the ice alone, laps open.

**Rules worth keeping.** A pose returned by `fanGoal` must stay in step with `fanAfterGoal` (tested). A body and a card share
`FAN_GLSL`, `PAINT` and `FAN_LIGHT`: change what a fan does there, never in one of the two. Between the wide camera and the
ice nobody stands (`sits`).

**Cost of the whole crowd on the graphics card** (switched on and off every 12 frames, median, both render slots, 1920 wide):

| ms | wide | net | closeglass | crowd (long lens) |
|---|---|---|---|---|
| high, before | 0.17 | 0.74 | 0.21 | 0.29 |
| high, now | 0.06 | 0.25 | 0.33 | 0.42 |
| low, before | 0.20 | 0.65 | 0.20 | 0.29 |
| low, now | 0.10 | 0.06 | 0.03 | 0.06 |

(The wide numbers are within the noise. Low was timed before the reach of the bodies was trimmed; it draws no bodies.) Processor: 0.04 ms a frame.

**Next (as written then; round 2 below did most of it):** faces (more than one mould, hair that goes with the skin), a second set of clapping and talking hands, steps on the
stairs that meet the treads, mouths and phones on the cards, the hit at the glass seen in a real replay.

**From job 4 (24 December 2026):** the violet in dark clothes was a blue rim light that never went out: `uPre` started as `new THREE.Vector4()`,
which ends in 1. It starts at 0 now (tested). The light is `crowd` 0.85, white, 0.5, 0.25, and cards and bodies no longer take the scene's haze (`arena.ts`).

## Round 2: faces, hands, postures, real events, stairs

- **Heads.** One plain head is the canonical one: `rest` in the file keeps its positions, so the paint (eyes, brows, beard,
  hairline) lies right on everybody. Each person's own shape is a smooth bend of space (`own_face` in people.py, numbers in
  `f=dict(...)`), put on the hair, hat and glasses as well. Fourteen faces, invented. Glasses and hair are real geometry; the
  hairline is one curve known to both the mesh (`LINE`) and the paint (`hairline()` in people.ts). Hair colour goes by skin tone.
- **Shoulders and hands.** Sloping shoulders; every finger bends at two joints, each hand has its own curl.
- **39 poses.** New: chin in hand, arm round a neighbour, half turned, legs crossed two ways, slouching, four steps up and four down.
  Half the seated people are mirrored (`fanSide`), so 13 seated poses look like 26. Crests and signs are turned back.
- **Stairs.** The stride is locked to the distance walked and to the tread (`STAIRS`), so the foot that is down stays on its step:
  tested for every grown-up, within 0.08 ft. Nobody walks a flight that a way in cuts through; up and down keep to their own side of the rail.
- **Time.** The crowd runs on `crowdTime`: it slows with a slow replay. The age of a goal comes from `CrowdMoods.goalAt(clock)`, so a
  replay finds the crowd in the state it was in, instead of sitting it down.
- **A hit has a side.** The thrower's fans cheer it, the other side shouts or stands with its hands on its head. People further off take
  longer. While somebody is up, what he does changes every two seconds or so; nobody holds his arms up for ever.

**Timed in a real game** (`crowd-real.mjs --seed=3`, seconds from the event in the stream): hit, crowd told at +0.03, each fan
0.12 to about 1.5 later; penalty +0.03, each fan 0.25 to 1.75 later; goal: on edge from 1.4 before, told at +0.03; the same goal in a
0.6x replay +0.01; fight: on their feet over two seconds
(half way at +0.9), standing until it ends.

**A crowd you can name (`clubCrowd.ts`).** An imported league has clubs without an identity, so no sweater art, so the building only
ever heard of the home sweater: Pittsburgh was black, its fans black, white and whatever coats they own. The clubs' own colours now
come along (`RinkColors.homeClub`, `awayClub`, additive). Colourful sweater: 62% of its fans in it. Black or white sweater: the second
colour leads with about half. Navy and maroon lead but are lifted until they read as a colour. Other people's clothes are dull, because a red
or blue coat here and there looked like another club. Test page: `?home=0x000000&home2=0xfcb514&away=..&away2=..` (without `kits=1`).
Their players' sweaters: round 3.

**Cost, round 2** (whole crowd on and off, both slots, busy PC, ms: median, then the quietest tenth). Heads and hands made each body heavier (4,300 to
5,600 triangles), so bodies now reach 26 ft full and 72 ft light, 40 and 300 at most. `people.bin` is 7.8 MB (was 4.5).

| ms | wide | net | closeglass | crowd (long lens) |
|---|---|---|---|---|
| high | 0.29 / 0.50 | 0.56 / 0.37 | 0.31 / 0.30 | 0.35 / 0.34 |
| low | -0.09 / -0.05 | 0.05 / 0.06 | 0.02 / 0.00 | 0.05 / 0.06 |

The net view sits ON the 0.5 limit (0.49 and 0.56 in two runs). If it must come down, lower `BODIES.light` first.

**Next:** eyes that move and mouths on the still faces, hair ends in wool-hat flaps (long hair under a tuque hangs like ear flaps), pointed ears
under caps, a third arm-up pose, the second colour on the players of an imported league.

## Round 3: two-colour sweaters, front rows, eyes, hats

- **Players of a club without its own sweater** (`palette.clubKit`, reached by `kitFor(colour, side, club)`): a plain sweater, a broad stripe
  in the second colour, a thin one in the third (or white), numbers edged in the second, pants in the club's dark colour. Nobody plays at
  home in white or silver: that club wears its first dark colour, because the visitors are always in white. A visiting black club leads
  with the colour it is known by. Tested over 14 clubs against each other: numbers, outlines, stripes, home against away.
- **The rows behind the near boards** are down in a well so that they never hide the ice from the wide camera. Every other camera now
  sees them at the glass, where the rows across the ice sit (`nearRowUp` in `NEAR_ROWS`; cards, bodies, seats and the floor share it). The wide
  picture is unchanged. Anything new that stands on that side must ask `wideCam(cam)` too.
- **Eyes and heads.** Head turned part of the way to the puck, the eyes do the rest (`vGaze`, painted), with small jumps, a glance elsewhere now
  and then, and blinks. He swings a little in his seat with it. The first rows (floor under 9 ft): phones and drinks for about one in eight, and
  pairs talk a third of the time, looking at each other and back at the ice.
- **Heads.** The wool hat is knitted over the skull with its cuff turned up; ears lie close and are round; hair is pressed flat under any hat and long
  hair falls down the back as well (without that the sides hung like ear flaps).
- **One-colour clubs.** Every fan's sweater has its own depth of the colour and one in five is washed out (`Wardrobe.dress`).

**Cost, round 3** (as in round 2; bodies now reach 24 ft full and 68 ft light, 36 and 270 at most, to pay for the eyes and the livelier rows):

| ms | wide | net | closeglass | crowd (long lens) | nearrows (new) |
|---|---|---|---|---|---|
| high | -0.09 / 0.24 | 0.40 / 0.26 | 0.31 / 0.30 | 0.37 / 0.35 | 0.29 / 0.28 |
| low (before that trim) | -0.29 / -0.11 | 0.06 / 0.07 | 0.01 / 0.01 | 0.05 / 0.05 | |

(The wide number is noise: the PC was busy.)

**Next:** the shoulders and upper arms at the glass are still broad and round, so a close front row looks padded; mouths that move while two people talk;
a cup that moves with the hand (it stays put when the shoulders turn).

## Round 4: human measures, light, cup, talking

- **Bodies** (`people.py`, all 14 rebuilt): upper arm 1.06 ft and thinner at the top, a shoulder line that falls from the neck, hands .62 by .28, a
  shorter neck (`DROP`), its root staying in the collar when the head goes forward. `shoulders(P)` hangs the arms from each person's own shoulders;
  `round_him` takes a wrist round his own belly and hips. After the cloth is simulated the garment is smoothed at the shoulder, where skinning leaves
  an edge. Softer cloth, sleeves cut to the arm.
- **Light on near bodies** (`crowdBodies.ts` FRAGMENT): small folds the mesh is too coarse for, deeper cloth away from the lamps, a soft shine and a warm
  shadow edge on skin. The skin colours are less orange (`Wardrobe.dress`).
- **Cup and phone** follow the mean of the four pose samples, as the hand does, and show only while all four hold one (`HOLDS`, tested against the
  file). The cheering pose has no cup any more: it came and went as a man changed from one cheer to the next.
- **Talking:** `fanTalk` in FAN_GLSL is 1 while it is his turn of the two; the mouth opens with it (bodies only).
- **Trap: a pose built apart.** Blender's remesh orders the corners by the number of threads. A pose spliced in from a run on another number
  of threads, or after a change to the body, tears the person to pieces in that pose only. `people_pack.py --splice` now refuses it, and
  `crowdCast.test.ts` holds that every face stays whole in every pose. `people.sh` uses two threads; keep to that for a single person too.
- **The referee shot** at a near-board penalty (seed 7, 2422.1 s; seed 3, 3445.8 s): full front rows behind him. Job 5's own second (seed 5, 2829) is open play now.
- **Reach:** 26/72 ft compared with 24/68 on the same views: no difference to be seen, so it stays at 24/68.

**Cost** (crowd on minus off, high, median / quietest tenth, ms; the PC was busy): net .18 / .08, by the glass .44 / .29, long lens .36 / .35, near rows
.28 / .28; the wide camera is lost in noise there (.17 / .46). A quieter run an hour before, same shaders at 26/72 ft: wide .04 / .08, by the glass .31 / .31. Low: .03 to .05.

**Close shots:** ice level and the referee shot can be shown. A shot of fans' faces cannot yet: job 5 keeps those out of focus.

**Next (the last piece):** faces and long hair of the nearest rows. Long hair is a smooth hood; the faces are gaunt and the women's look like men's.
Folded arms on thin people still crumple the sleeve at the cuffs.

## Round 5 (the last): women, children, ages, long hair

- **Faces** (`own_face` in `people.py`): a woman's has a narrow jaw and small chin, a round forehead without a ridge, a small short nose, full cheeks, larger
  eyes; a child's is shorter and rounder still. `full` fills the hollow between cheekbone and jaw on everybody. Ages: grown, `mid`
  (lighter folds, grey hair on three in ten), `old`, `kid`. The paint knows them by `kindOf(...).w` = woman + 2 x age (0 grown, 1 old, 2 child, 3 mid): softer
  shades, thinner brows, a stronger lash line and coloured lips on women.
- **Sixteen people:** two more children, a girl with long hair (k2) and an older child in a wool hat (k3).
- **Long hair** (`locks_mesh`, `ribbon`): two layers of flat locks, each from the parting over the skull, then down over the shoulder in front or down the back, no two
  the same width or length, each ending in a point. The cap of hair under them is thin. `over_clothes` lifts a lock that ends inside a collar, scarf or
  shirt out through it, in every pose. The painted strands fall to both sides of the parting (`kind.z` = 3).
- **File:** `people.bin` 9.4 MB (was 7.7): two people more, and the locks. A full rebuild takes about 45 minutes on a busy PC.

**Cost, round 5** (crowd on minus off, high, median / quietest tenth, ms, busy PC): net .45 / .25, by the glass .32 / .29, near rows .39 / .30; wide .19 / .46 and the
long lens were lost in noise. Low, quiet PC: wide .03 / .02, net .06 / .06.

**Close shots:** the front rows hold up at the glass, sharp, at the size of the `faces` view (a head about 100 pixels high in a 1080 picture). A single face filling the
picture still does not: skin is one colour with painted features, hands are coarse. Keep those out of focus.

**Left as they are:** sleeves of folded arms crumple on thin people; a lock on the chest seen from the side is one flat strip with a point.

## The near stand from the main camera (2026-12-25, Max: "completely black silhouette faces")

Those rows are seen from behind and above. Two causes: their backs only had the fill light (the lamps stood over the ice, in front of them), and the hair colours were
nearly black. `fanLight` (people.ts) has a third term, the lamps behind them (`BEHIND`), on crowns and shoulders; hair, black caps, coats and suits are the colour they
have under a lamp. The far side, seen from the front, does not change.

Measure: `near-stand.mjs <prefix> [--q=homeClub=VAN]` (stills left, right and middle; dark tenth / middle / bright tenth of the near heads, the ice).
Gold club, share of near heads that are black: left .17 -> .11, right .06 -> .03, middle .28 -> .21 (what is left is chair backs and dark sweaters); ice 186 to 194 as before.
Left dark on purpose: the walkway between the boards and the first row, and the chair backs.

## Faces near the lens (2026-12-27, C5)

How near the game's own cameras come (`near-faces.mjs`, one game, 1080 picture): largest fan head 64 px in the action camera, 40 in goal replays, 20 in the end zone.

- `fanSkin` (people.ts, cards and bodies alike): skin gets light of its own (`SKIN_LIFT`), hair, beards and hats 0.7 of it.
- `FACE_NEAR` (crowdBodies.ts): lids, nose wings, lips and folds as heights, uneven skin, a point of light in the eye. Fades in between about 45 and 110 px, so nothing far off
  flickers. Work the heights out for the WHOLE face, not only its skin: a slope is a difference with the next pixel, and a skipped one made black specks along brows and hairlines.
- A flat cap lay lower than its wearer's skull and showed a hole of scalp from above: what comes through is painted as cap (`kind.z` 2.3). Hair strands are softer and no longer parallel.

Same moments, before -> after (brightness of 255): skin in the replay 85 -> 92, action camera 71 -> 75 and 75 -> 80, end zone 98 -> 99; the stands as a whole +1; ice 176 to 192, unchanged.
Crowd on minus off on the graphics card stayed in the noise before and after (quietest tenth, ms: by the glass .00 / -.02, front rows .01 / .01).
**Still weak:** the change is small at the size replays show; black chair backs and dark sweaters still make the near stand dark from the action camera; hands are coarse; collars and
sleeves tear on some sweaters. One replay pair differed in lens blur between runs, so it is left out.

## Black fans in the app, right on the test page (2026-12-29)

The bodies near the camera had black skin, hair, hats and trousers; sweaters were right. Only in the app: its Chromium (Electron 42 = Chrome 148, Direct3D) lists `gl_VertexID`
second among the attributes and reads the float after it as a whole number. That was `aRegion`, so 1 to 9 became huge and everything but region 0 (the sweater) was painted as
the last branch, near-black cloth. Chrome 159, which the test page runs in, lists it last. The person tables are now read by an attribute of our own, `aVertex`.
**Never use `gl_VertexID` ahead of another attribute**, and look at crowd changes in the app too: `heads-in-app.mjs <user data> <pack> --games=t3-t0,t1-t2 --crowd=<dir>`
compares every body's head with the same man's card and fails when they are black or when a shader has an attribute after `gl_VertexID`.
