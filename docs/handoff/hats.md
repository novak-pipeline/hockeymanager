# Hats for a hat trick, and the clip of all his goals (26 December 2026)

Max: "also add if someone gets a hat trick they throw a bunch of hats on the ice, and ensure if a hat trick is posted on the
feed it shows a cut of all 3 goals and then the hats".

## On the ice
- `src/render2d/hats.ts` is the whole plan and pure: which goals (a man's third; a cut tape's goal says its number in
  `GoalEvent.tonight`), where each hat comes from, how it flies, where it lies. Seeded from the scorer and the second of the
  goal, a function of the clock. No hat is thrown where a man will skate while it lies there (`HATS.room`), none through the glass.
- Home: a shower of about 165 in three waves, most in his end. Away: up to 9.
- The ice is cleared inside the cut to the next draw, 11.4 s after the goal at the latest; `playbackDirector.ts` always cuts there
  after a third goal, and every watch level stays 11.2 s (`HATS_SHOWN_S`). Nobody is seen picking them up.
- `src/render3d/hatRain.ts`: one instanced draw, caps and toques, their shade on the ice in the same draw. `hats2d.ts`: the 2D rink.
- Camera: `hats` in `directorCams.ts` (`HATS_SHOT`). At home from 3.6 s after the goal (the first wave), away from 5.35 s, until the
  ride along the bench with the scorer, or to 10.7 s if there is none; also when the goal ends the game. Seen on film on 27 December:
  the wide shot up into the crowd hid the first two waves, and the scorer's eyes after the hats showed empty boards; both are gone here.

## The clip
- `src/engine/highlights/parts.ts`: a clip in parts. Each goal has its own short tape and the sheet's score and clock; the hats
  are the third goal's tape played on. `HighlightClip.parts`, `DeskTape.others`, `HighlightMoment.goals` and
  `SavedReplay.parts` are additive: without them a clip is the one goal it always was.
- `src/renderer/components/playback/reel.ts` plays them (score corner, wipe); the highlight player, the inline Feed video, the
  milestone mail and My Replays all go through it.
- Quick-simmed games: each goal is re-created from its own line of the sheet, one goal at a time so that the worker answers
  other questions in between (`Career.warmHighlight`). One that will not come is left out. A third goal into an empty net is now
  offered too: the re-creation starts a goal behind, so their coach pulls his goalie (`reenact.ts`).
- A player's or a club's own post about a hat trick now brings the same clip.
- The re-creation helps his finish from the first try (`loadFrom: 0`): 82 tries against 225 for the 16 goals of five real hat tricks
  (matched assists 7 against 9).

## Measured (27 December, a very busy PC)
- Frame, 1600x900, 169 hats: 17.7 ms with and without them in their own shot, 18.9 against 18.4 at the broadcast camera; the plan 0.1 ms.
- A game seed is not the same game in Chrome and in Node: look for hat tricks in the browser that films them (league 3: home 40 at
  3676.80, away 42 at 3856.50), and never hang a test on one.

## Still weak
- The fans who throw have no throwing motion and keep their own caps. Nobody is seen picking the hats up.
- "Save as video" in My Replays has neither the score corner nor the wipe.
