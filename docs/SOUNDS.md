# The game's sounds

What plays, where it comes from, how loud it is, and what is still weak. Measured 2026-12-28. **Nobody has listened to the new set**: it was judged by loudness, spectra and a speech check only.

- **Recordings:** all CC0 1.0 from Freesound; three of them are whole files Max downloaded, in `K:/sfx-lab/raw` as `fs<id>.wav` (pages and authors in `K:/sfx-lab/ASSETS.md` and `scripts/sfx/sources.json`). The rest is made by `scripts/sfx/process.py`.
- **Files:** `K:/sfx-lab/export-r3` (git-ignored, ships through `electron-builder.yml`). The set before it is untouched in `export-r2`; a game run from the source uses that one if `export-r3` is missing (or set `HOCKEY_SFX` to its folder). The first set is in `export`.
- **Build:** `npm run build:sfx`. **Listening page:** `npm run build:sfx -- --demo`. Neither plays a sound. **Speech check:** `python -I scripts/sfx/words.py --cuts` or `--export` (slow: up to an hour at idle priority).
- **Code:** `sfxPlan.ts` (which sound for which event), `crowdModel.ts` (the building), `matchSoundscape.ts` (runs both), `showSounds.ts` (before the game, after a series), `momentSounds.ts` (phone, cards, lottery, awards), `sfx.ts` (the player and the mix).

## Every sound

Length in seconds, level in LUFS as stored. The mix sets the level in the game.

| Sound | Plays at | Source | Variants | Length | Level | Verdict |
|---|---|---|---|---|---|---|
| `skate_stride` | strides near the puck, the rookie lap | [655958](https://freesound.org/s/655958/) [379329](https://freesound.org/s/379329/) [450717](https://freesound.org/s/450717/) | 6 | 0.3 to 0.4 | -18 to -16 | fine |
| `skate_stop` | hard stops | [249833](https://freesound.org/s/249833/) [593623](https://freesound.org/s/593623/) | 5 | 0.7 | -19 to -16 | fine |
| `skate_cross` | crossovers, tight turns | [249833](https://freesound.org/s/249833/) | 5 | 0.3 | -18 to -17 | fine |
| `stick_handle` | dekes, carries | [655873](https://freesound.org/s/655873/) | 6 | 0.1 | -17 to -16 | street ball, not a puck |
| `stick_pass` | passes, louder with length and pace | [707784](https://freesound.org/s/707784/) | 5 | 0.2 | -20 to -19 | **weak**: a field-hockey ball, not a puck |
| `stick_receive` | pass received | [154778](https://freesound.org/s/154778/) | 5 | 0.1 | -17 to -16 | fine |
| `shot_wrist` | wrist, snap, backhand, tip | [422610](https://freesound.org/s/422610/) | 5 | 0.4 | -20 to -18 | fine |
| `shot_slap` | slap shots, one-timers | [542620](https://freesound.org/s/542620/) with [416981](https://freesound.org/s/416981/) close by | 5 | 0.7 to 0.8 | -16 | a real rink; the microphone stood far off |
| `save_pad` | saves by pad and chest | [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 4 | 0.3 to 0.5 | -18 to -16 | **weak**: a body thud, not foam and leather |
| `save_glove` | glove saves | [432502](https://freesound.org/s/432502/) [164499](https://freesound.org/s/164499/) [816984](https://freesound.org/s/816984/) | 5 | 0.1 to 0.2 | -22 to -18 | baseball glove, close enough |
| `save_blocker` | blocker and stick saves | [481921](https://freesound.org/s/481921/) [813394](https://freesound.org/s/813394/) [432502](https://freesound.org/s/432502/) | 5 | 0.1 to 0.2 | -19 to -16 | fine |
| `post` | post and crossbar | [406490](https://freesound.org/s/406490/) [336000](https://freesound.org/s/336000/) [734237](https://freesound.org/s/734237/) | 5 | 0.4 to 1.2 | -16 | fine |
| `boards_puck` | dump-ins, misses, bench door | [542620](https://freesound.org/s/542620/) [450719](https://freesound.org/s/450719/) | 6 | 0.6 to 0.9 | -17 to -16 | four real rink booms, two close knocks |
| `glass_puck` | high misses | [446253](https://freesound.org/s/446253/) [406261](https://freesound.org/s/406261/) [483499](https://freesound.org/s/483499/) | 5 | 0.2 to 0.5 | -19 to -16 | window glass, not rink glass |
| `boards_body` | hits at the wall, by force | [542620](https://freesound.org/s/542620/) pitched down, [161996](https://freesound.org/s/161996/) [521010](https://freesound.org/s/521010/) [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 5 | 1.0 to 1.2 | -16 | the wall is real, the body is still a layered thud |
| `glass_body` | big hits at the wall | [446253](https://freesound.org/s/446253/) [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [521010](https://freesound.org/s/521010/) | 4 | 0.4 | -18 to -16 | **weak**: a cabin window over the body |
| `check` | open-ice hits, blocks, net front | [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 5 | 0.3 to 0.4 | -18 to -16 | fine |
| `fight_punch` | fights | [816107](https://freesound.org/s/816107/) [348241](https://freesound.org/s/348241/) [770176](https://freesound.org/s/770176/) | 6 | 0.2 to 0.3 | -19 to -16 | fine |
| `fight_scuffle` | fights | [427211](https://freesound.org/s/427211/) | 3 | 1.6 | -17 to -16 | fine |
| `whistle` | whistles, penalties | [218318](https://freesound.org/s/218318/) [568995](https://freesound.org/s/568995/) [538422](https://freesound.org/s/538422/) | 5 | 0.3 to 1.2 | -16 | fine |
| `puck_drop` | faceoffs | [154778](https://freesound.org/s/154778/) | 4 | 0.1 | -17 to -16 | fine |
| `horn_goal` | home goals, Cup won at home, a diamond card | synthesised air horns over [507471](https://freesound.org/s/507471/) | 3 | 5.9 to 6.9 | -14 | **weak**: still built, no real air horn yet (131930 never arrived) |
| `horn_period` | end of a period | synthesised | 3 | 3.8 to 3.9 | -15 | fine |
| `organ` | some stoppages | synthesised, own phrases | 5 | 2.1 to 2.6 | -18 | sounds like a toy organ |
| `crowd_roar` | home goals, wins, fights, the anthem's end | [398258](https://freesound.org/s/398258/) | 3 | 12.0 | -18 | three real goals |
| `crowd_cheer` | big hits, the home goalie robs somebody, names called, their penalties | [398258](https://freesound.org/s/398258/) | 5 | 5.0 | -19 | real reactions |
| `crowd_swell` | home chances | [398258](https://freesound.org/s/398258/) [268932](https://freesound.org/s/268932/) | 4 | 2.9 to 4.4 | -20 | a building seeing it come |
| `crowd_groan` | goals against, chances missed | [398258](https://freesound.org/s/398258/) [268932](https://freesound.org/s/268932/) | 5 | 3.6 | -19 | the "oh" of a full building |
| `crowd_boo` | home penalties, a rout | [764142](https://freesound.org/s/764142/) [678539](https://freesound.org/s/678539/) [678538](https://freesound.org/s/678538/) | 4 | 6.0 | -19 | good |
| `crowd_away` | visitors' goals | [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) | 3 | 5.0 | -20 | the few who travelled |
| `crowd_clap` | close games at a stoppage, shows | synthesised | 3 | 8.0 | -20 | dry; a real building would be better |
| `bed_calm` | always | [398258](https://freesound.org/s/398258/) | 1 | 69.8 | -26 | real play, no music |
| `bed_murmur` | always | [268932](https://freesound.org/s/268932/) | 1 | 52.7 | -26 | real play |
| `bed_hot` | play in the visitors' end, late and close | [398258](https://freesound.org/s/398258/) | 1 | 29.5 | -26 | real rushes |
| `bed_roar` | after goals and big plays | [398258](https://freesound.org/s/398258/) over [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) [480765](https://freesound.org/s/480765/) | 1 | 33.0 | -26 | the real roar is short, the old one gives it length |
| `bed_boo` | after a home penalty | [764142](https://freesound.org/s/764142/) [678539](https://freesound.org/s/678539/) [678538](https://freesound.org/s/678538/) | 1 | 27.0 | -26 | good |
| `bed_room` | always, low | [542620](https://freesound.org/s/542620/) | 1 | 30.0 | -30 | four clean seconds of an empty rink, drawn out |
| `bed_chant` | with the clapping | [678542](https://freesound.org/s/678542/) | 1 | 27.0 | -26 | clapping, no singing |
| `phone_ring` | incoming call | synthesised | 3 | 1.5 | -22 | now obeys the volume |
| `phone_text` | a text lands | synthesised | 3 | 0.5 | -24 | new |
| `lights_out` | the lamps go out before the game, a big card | synthesised | 3 | 1.6 to 1.7 | -16 | new |
| `drum_air` | draft lottery drum | synthesised | 3 | 6.0 | -26 | new |
| `ball_pop` | lottery ball, a card charging | synthesised | 3 | 0.1 | -19 | new |
| `reveal` | first pick, awards, banner, gold card | synthesised, own phrases | 3 | 2.5 to 2.6 | -20 | new |
| `pack_tear` | opening a pack | synthesised | 3 | 0.6 | -20 | new |
| `card_flip` | cards, lottery picks turning | synthesised | 4 | 0.2 | -22 | new |
| `hat_land` | hat trick at home, handshakes | synthesised | 5 | 0.1 | -22 | new |

## Two real arenas (2026-12-28)

The old crowd was 20 to 200 people laid over each other until they sounded like many. The new one is two full buildings, cut and left alone (`scripts/sfx/arena.py` has every cut with its seconds):

- **Cuts** lie between the music, horn, organ and announcer, found on spectrograms. Each reaction leads one sound only, so a chance and the groan after it are never the same moment.
- **Taken down:** claps and shouts next to the microphone, and any pitch that stands out. Goal roars stop where the building's own music starts.
- **Speech check:** faster-whisper hears every cut three times. It always writes something over a crowd ("Thank you."), so a cut fails when an unusual word comes back, or when it is sure. Dropped: five stretches with words in them (one was a man swearing), two cheers it was nearly sure of, one goal under the announcer.
- **Not used:** the whole of [702099](https://freesound.org/s/702099/). After the horn there is a goal song under the crowd to the end.
- **Beds** are made even over seconds, so the recording does not pump against the game's own levels. In the mix they sit 2 dB higher than before.
- **Variants:** with four or more, the game never plays one of the last two.

New in the game: a home shot that goes past the net from in close gets the jump and the groan. Only posts and saves did before.

## The building

Seven beds run all game, each at its own level. Each is played as overlapping stretches of 7 to 12 s from anywhere in the recording, so nothing loops.

| What happens | What the crowd does |
|---|---|
| Home side deep in the visitors' end | the buzz comes up over some seconds, and lets go when the puck is out |
| A real home chance | a jump, gone in a second or two |
| Home goal | roar at once, horn over it at 0.55 s, held, then many seconds of falling; longest in overtime |
| Goal against | groan, the building drops, a few cheers far off |
| Home penalty / their penalty | boos / a cheer |
| A man down | hush; they clap him off |
| Late and close, playoffs, bad blood, overtime | the whole bed sits higher |
| Weak club, big lead or deficit | the bed sits lower |

The "wooo" was a recording of a crowd singing one note (33 dB over everything around it), looped every 8 s after whistles, and a set of "oohs" on every chance. Both are out. `check.py` now fails the build if any crowd sound has a pitch standing more than 14 dB out, or if a bed has turned into plain noise.

## Moments that had no sound

| Moment | Now |
|---|---|
| Pregame light show, names, anthem | lamps, cheers per name, silence for the anthem, then a roar |
| Overtime winner, last horn | they were planned but never heard: the picture's clock stops with the last event. Fixed |
| Penalty | whistle, boos or a cheer |
| Hat trick at home | hats landing, a second roar |
| Handshakes, Cup night | gloves, applause, roar at the lift, horn if won at home |
| Banner night, ovations, tributes | roar, clapping |
| Card packs | own tear, flip and reveal (they borrowed hockey sounds) |
| Phone and texts | ring and a text tone, at the volume in Settings (the ring ignored it) |
| Draft lottery, awards | drum, ball, picks turning, a sting |
| The office | still silent |
| The entry draft's own picks | still silent |

## Shopping list

398258, 268932, 542620 and 702099 are downloaded (all but the last are in the game). Best first of the rest: 131930 for the horn, then 172619 for body checks and glass. All on Freesound; size is the original file, which needs a login. Without one, the free previews (what we use now) are smaller and good enough.

| For | Page | Author | Licence | Size | Why, and what to watch |
|---|---|---|---|---|---|
| Real hockey crowd | [398258](https://freesound.org/people/nyseagull/sounds/398258/) | nyseagull | CC0 | 295.5 MB, 27 min | a full big-league building: chants, clapping, cheers. Cut around music, organ tunes and the announcer |
| Real hockey crowd | [706497](https://freesound.org/people/SEF7/sounds/706497/) | SEF7 | CC0 | 20.4 MB, 56 s | game atmosphere in a big arena |
| Goal: horn and crowd | [702099](https://freesound.org/people/SEF7/sounds/702099/) | SEF7 | CC0 | 11.0 MB, 30 s | the real thing. It is one real club's horn: use the crowd, keep our own horn |
| Oohs and misses | [268932](https://freesound.org/people/icmusic/sounds/268932/) | icmusic | CC0 | 41.3 MB, 3:45 | real reactions to missed goals. Music in the breaks |
| Air horn | [131930](https://freesound.org/people/mcpable/sounds/131930/) | mcpable | CC0 | 0.7 MB, 2.6 s | an industrial air horn: a real body for the goal horn |
| Slap shot, boards, echo of a rink | [542620](https://freesound.org/people/fi2lcallpeace/sounds/542620/) | fi2lcallpeace | CC0 | 53.1 MB, 3:13 | a game in an empty indoor rink, from behind the goal |
| Same | [542621](https://freesound.org/people/fi2lcallpeace/sounds/542621/) | fi2lcallpeace | CC0 | 27.9 MB, 1:42 | same rink; echoing voices in it |
| Body checks, glass | [172619](https://freesound.org/people/Eelke/sounds/172619/) | Eelke | CC BY 4.0 | 2.1 MB, 55 s | body checks at a real game. Needs a credit line |
| Sticks, whistle | [172617](https://freesound.org/people/Eelke/sounds/172617/) | Eelke | CC BY 4.0 | 1.5 MB, 38 s | same game. Needs a credit line |
| Skate turns | [826202](https://freesound.org/people/AudioAlchemyDesigns/sounds/826202/) | AudioAlchemyDesigns | CC BY 4.0 | 0.3 MB, 2 s | a hard edge, close microphone. Needs a credit line |
| Stickhandling | [826199](https://freesound.org/people/AudioAlchemyDesigns/sounds/826199/) | AudioAlchemyDesigns | CC BY 4.0 | 0.4 MB, 3 s | a real puck on a real blade. Needs a credit line |
| Boos in a building | [557189](https://freesound.org/people/Julien_Matthey/sounds/557189/) | Julien_Matthey | CC0 | 9.0 MB, 16 s | boos at a sports event |
| Rhythmic clapping, chants | [406214](https://freesound.org/people/giddster/sounds/406214/) | giddster | CC0 | 14.3 MB, 52 s | a hockey cheering section. A real club's chant: clapping only |

No good free file found for rink glass or goalie pads. Skipped: [151373](https://freesound.org/people/treblebooster/sounds/151373/), a ballpark organ (somebody's recorded performance; ours are original).

Licences and sizes were read from the pages on 2026-12-27.

## Credits for the new recordings

All three are CC0 1.0, so no credit is owed; authors and licences were read again from the pages on 2026-12-27. The in-game notices list every author.

| Recording | Author | Licence | Used for |
|---|---|---|---|
| [398258](https://freesound.org/people/nyseagull/sounds/398258/) | nyseagull | CC0 1.0 | beds, chances, groans, cheers, goals |
| [268932](https://freesound.org/people/icmusic/sounds/268932/) | icmusic | CC0 1.0 | murmur, chances, groans |
| [542620](https://freesound.org/people/fi2lcallpeace/sounds/542620/) | fi2lcallpeace | CC0 1.0 | slap shot, boards, room tone |
