# The pregame show (job 8)

## The choice, before building (2026-12-24)

**What EA and a real broadcast do.** The house is black. The whole sheet is one projected picture in the home club's
colours, and the men skate over it as dark shapes with a lit edge. The camera starts high in the bowl, then drops to
ice level among them. One card at a time comes up over the action (a goalie's season, a scorer). The lights come up on
men who are already at the dot. Before that, a real building has twenty minutes of warm-up: laps, shooting lines,
three-man rushes, pairs passing, somebody stretching on the red line, a rookie sent out alone for his first lap.

**What ours lacks.** Everything behind the cards. The cues are good (title, banner, rookie lap, stories, line-ups,
anthem) but in 3D the opening is a frozen faceoff and a few camera spots. The rookie lap is a crowd shot.

**Ways to build it**

1. *A second scene* with its own men, played before the match. Clean, but it doubles the rigs and shaders, hitches at
   the change and jumps at the faceoff.
2. *Keyed clips on paths*, played on the match rigs. Cheap to stage, but it is not our skating: men slide, everyone
   moves alike, and every fix the skating and arm jobs make is missed.
3. *Time before zero.* The match clock runs from minus T to 0. A planner writes the show as the same kind of data the
   engine writes (places, passes, shots, saves), and the renderer draws it with everything it uses in play: skating
   core, stick holds, shot and pass moves, the goalie's planned night. At 0 the real game is simply next.

**The pick: 3.** The men, the arms and the goalies are the ones from the game and get better as the other jobs do. No
new meshes (each club already has 16 skater bodies), and no jump into the faceoff, because the last moment of the show
is the first moment of the game. The price: the planner has to keep a dozen men a side apart by itself, and the
renderer knows one puck, so the show draws its own.

**Light.** Warm-up in house light a little down, because it is where the numbers are read and sticks and hands have to
be seen. The dark and the light show belong to the entrance and the introductions, which is where a real building
spends them; coming after the bright warm-up it also reads much darker.
