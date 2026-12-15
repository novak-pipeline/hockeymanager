# Motion from video: the plan to end the jank (2026-12-15)

Owner's goal: "the end of jank as we know it". Owner's route: pull the hockey tutorial videos we need off the
internet and have Astra (Codex) copy the movement from them. The owner will not film (no ice nearby).

**Status (2026-12-15):** the owner said yes. GEM-X runs here; the pilot stride and wrist shot track the real skater closely in 3D.
Astra is carrying both onto the owner's skater (`codex/mocap1`). Use GEM-X's raw result: its contact step pins feet as if walking.

## What we learned first

- About 89% of skater-frames in open play (4,689 of 5,254 arm samples, seed 3) show one held upper-body pose,
  `hold_two`, over separately moving legs. Its arms vary by only a few degrees. This is the biggest source of
  "robotic", bigger than any single celebration.
- Upper and lower body come from different sources (clip masks in `animCatalog.ts`), so hips, trunk and arms never
  work together the way they do in one real take.
- Elbows bent backward: 0%. Upper arm turned past human range: about 1% of `skate_start`, 0% elsewhere. Both checks
  pass while the owner sees wrong arms, so limits are not a test of "looks right". The new test is a side-by-side
  with the real take.
- The bench cheer is one frozen pose per man with sine waves on the arms (`benchPeople.ts` `cellyLook`).
- Hand-keyed celebrations failed five rounds. Stop keying by hand.

## Downloads needed (owner's yes required)

| What | Source | Size | Terms |
|---|---|---|---|
| GEM-X, video to body motion | github.com/NVlabs/GEM-X, huggingface.co/nvidia/GEM-X, SOMA-X assets, YOLOX person detector | 7.1 GB models, 2 to 5 GB runtime | code Apache-2.0 (per-file exceptions), weights NVIDIA Open Model License, card says commercial use OK |
| yt-dlp, video downloader | github.com/yt-dlp/yt-dlp releases | 24 MB | Unlicense (confirm on the release) |
| About 35 tutorial clips | YouTube, list below | about 2 GB (estimate) | none of the picks is Creative Commons; YouTube's terms do not allow downloading. Only the movement is copied, never picture, sound or a person's look |

Already here: RTX 5090, Blender 5.1, ffmpeg, MediaPipe (`K:\mocap-lab`), the import step that puts clips on the owner's
model. Everything stays in `K:\mocap-lab`, outside the repo. Videos are silent at all times.

## Moves and best candidates

Picked from titles, length and channel only; each still has to be watched for: one skater, whole body, few cuts,
camera steady, real speed or a known slow-motion rate. Backups are in `K:\codex-lab\yt-candidates.json`.

| # | Move (what it replaces) | First picks (YouTube id) |
|---|---|---|
| **A. On screen nearly all the time** | | |
| 1 | Forward stride, two hands and one hand on the stick (`skate_stride`, `hold_two`) | lp9UytYV33E, j-7ijQ39WA0, CYZFUxT975o |
| 2 | Glide and coast with the stick (`skate_glide`, `hold_two`) | cut from the same takes |
| 3 | Crossovers, both ways (`skate_crossover_*`) | 2KVaV6VZfoo, tqICXjFdeXA |
| 4 | Backward skating, backward crossover, pivot (`skate_back`) | v4C13JUfN7o, xUc0_3ab4uc, yf3T8WNUk20 |
| 5 | Stops and starts (`hockey_stop`, `skate_start`) | E3feO9psiOM (slow motion), VEEyfIMEoiU |
| 6 | Tight turns with the puck (new) | o7TrmZqMNLE, 4RYb3JA9uRo, jsOvwLHNjf0 |
| 7 | Carrying and stickhandling on the move (`hold_carry`, `stickhandle`) | Qn2i_m2iuXA, Kriz9FlrxWI |
| **B. Every few seconds** | | |
| 8 | Pass and receive, forehand and backhand (`pass`) | 5_XIwTMalEY, tQSaHGT2yY4, zrhRv-OEhI0 |
| 9 | Wrist and snap shot (`shot_wrist*`, `shot_snap*`) | vEDfHA4HK9Y, v1HUUJxZtJU, YmTelf_QK6k, C5gl160uqW4 |
| 10 | Slap shot, one-timer (`shot_slap*`, `shot_onetimer*`) | IsCdywftyok, s_ZeQvHHPT8, LYazLovH7Ok, NjZPyIkWDnI |
| 11 | Backhand, tip (`shot_backhand`, `shot_tip`) | xCKPANNS8iY, g80bxdbeTe0 |
| 12 | Dekes: toe drag, forehand-backhand, fake (`deke_*`) | zMu5s_ZYIB8, Vnv0BqoQ1SI, SX_p8USbRj0 |
| 13 | Poke check, stick lift (`poke`) | JHM6So3B9Dw, DTAz8CpS-yk |
| 14 | Protecting the puck and digging on the boards (new) | lU1gabZTddI, 8XiEZtk2_A8, 2U2QqgZ7nsA |
| **C. Big moments** | | |
| 15 | Giving and taking a check (`check*`, `hit_*`, `pinned_boards`) | oko5FTyoeYA, Rl-rCA9fao0 |
| 16 | Falls and getting up (`hit_fall*`, `getup*`) | ukqb5Db8A9c, db_soyslPwM, ZR8gMURK4hs |
| 17 | Faceoff stance, draw, tie-up (`faceoff_*`) | NwKIZfh8s6c, knWxfhnXl2c |
| 18 | Goalie: stance, shuffle, butterfly, slide, glove, blocker (`g_*`) | s1OVExNsuLQ, nRKje1GBdI4, CRWQFN3n95U |
| 19 | One-knee slide, fist pump, arms out (`celly_*`) | no tutorial found. Real ones in `K:\mocap-lab\work\nhl-ref\celly\study.md`; those are NHL broadcast: reference only under the owner's rule |
| 20 | Bench cheer, group hug, fist bumps (bench code, `celly_hug`) | no clean single-person footage. Best source: Mixamo recorded motion (free Adobe sign-in by the owner) |
| 21 | Referee signals (`official_*`) | GBZY-zLIL3I, 3FdQiJxHEfo |
| 22 | Fights | keep for last |

## How one move is copied

1. Choose the window: whole body in view, no cut. Note the real speed if it is slow motion.
2. GEM-X gives 3D body and feet, with its ground contact step.
3. Put it on the owner's skater as ONE full-body take. No splitting at the waist.
4. The stick is not tracked by GEM-X. Astra marks butt, hands and blade on key frames of the video; the stick is solved
   through both gloves, blade on the ice.
5. Skates and knees are held to the ice, and slide with the skater's real speed.
6. Side-by-side: the video next to ours, same angle, same moment, full speed. If ours looks different, it is wrong.
7. In the game: whole takes chained by speed and turn, so an arm never comes from a different take than the legs.

## Order and gates

1. **Pilot:** forward stride and wrist shot. The owner watches video-next-to-game at full speed and says yes or no.
   If GEM-X is not good enough, try SAM 3D Body (Meta, commercial use allowed under its licence) before anything else.
2. **Group A**, then switch off the frozen `hold_two` pose. Most of the jank should go here.
3. **Group B**, then **C**.
4. A move ships only after its side-by-side passes. The old clip stays available as a switch until then.

## Fix later

- Wrist-shot follow-through (owner, 2026-12-15): the real blade finishes toe-up, vertical, at the end of a higher shaft; ours lies flat and lower. Max (2026-12-15): "at the end of a shot the wrist rolls over so the blade points at the target." Roll the wrists and stick through the release, for every shot type.
- Live play: the arms look bent next to the isolated take. Compare the same take and frame alone and in game first.

## Risks

- One camera cannot see depth or a hidden arm: expect clean-up, worst on shots seen from behind and on the stick arm.
- The author of a tool that wraps GEM-X (toyxyz RGBMocap) calls its motion quality "relatively low". Hence the pilot.
- EA holds patents on motion-matching animation selection: chain takes with our own simple rules (see the EA notes).
- Tutorials stop and talk: usable motion per video may be only seconds.
