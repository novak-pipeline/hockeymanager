# The game's sounds

What plays, where it comes from, how loud it is, and what is still weak. Measured 2026-12-27.

- **Recordings:** all CC0 1.0 from Freesound (pages and authors in `K:/sfx-lab/ASSETS.md` and `scripts/sfx/sources.json`). The rest is made by `scripts/sfx/process.py`.
- **Files:** `K:/sfx-lab/export-r2` (git-ignored, ships through `electron-builder.yml`). The set before this one is untouched in `K:/sfx-lab/export`.
- **Build:** `npm run build:sfx`. **Listening page:** `npm run build:sfx -- --demo`. Neither plays a sound.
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
| `shot_slap` | slap shots, one-timers | [416981](https://freesound.org/s/416981/) | 5 | 0.7 | -17 to -16 | **weak**: no close slap shot |
| `save_pad` | saves by pad and chest | [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 4 | 0.3 to 0.5 | -18 to -16 | **weak**: a body thud, not foam and leather |
| `save_glove` | glove saves | [432502](https://freesound.org/s/432502/) [164499](https://freesound.org/s/164499/) [816984](https://freesound.org/s/816984/) | 5 | 0.1 to 0.2 | -22 to -18 | baseball glove, close enough |
| `save_blocker` | blocker and stick saves | [481921](https://freesound.org/s/481921/) [813394](https://freesound.org/s/813394/) [432502](https://freesound.org/s/432502/) | 5 | 0.1 to 0.2 | -19 to -16 | fine |
| `post` | post and crossbar | [406490](https://freesound.org/s/406490/) [336000](https://freesound.org/s/336000/) [734237](https://freesound.org/s/734237/) | 5 | 0.4 to 1.2 | -16 | fine |
| `boards_puck` | dump-ins, misses, bench door | [450719](https://freesound.org/s/450719/) [521010](https://freesound.org/s/521010/) | 5 | 0.2 to 0.6 | -17 | fine |
| `glass_puck` | high misses | [446253](https://freesound.org/s/446253/) [406261](https://freesound.org/s/406261/) [483499](https://freesound.org/s/483499/) | 5 | 0.2 to 0.5 | -19 to -16 | window glass, not rink glass |
| `boards_body` | hits at the wall, by force | [161996](https://freesound.org/s/161996/) [521010](https://freesound.org/s/521010/) [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 5 | 0.4 to 1.0 | -18 to -16 | fine |
| `glass_body` | big hits at the wall | [446253](https://freesound.org/s/446253/) [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [521010](https://freesound.org/s/521010/) | 4 | 0.4 | -18 to -16 | **weak**: a cabin window over the body |
| `check` | open-ice hits, blocks, net front | [614064](https://freesound.org/s/614064/) [519262](https://freesound.org/s/519262/) [481921](https://freesound.org/s/481921/) | 5 | 0.3 to 0.4 | -18 to -16 | fine |
| `fight_punch` | fights | [816107](https://freesound.org/s/816107/) [348241](https://freesound.org/s/348241/) [770176](https://freesound.org/s/770176/) | 6 | 0.2 to 0.3 | -19 to -16 | fine |
| `fight_scuffle` | fights | [427211](https://freesound.org/s/427211/) | 3 | 1.6 | -17 to -16 | fine |
| `whistle` | whistles, penalties | [218318](https://freesound.org/s/218318/) [568995](https://freesound.org/s/568995/) [538422](https://freesound.org/s/538422/) | 5 | 0.3 to 1.2 | -16 | fine |
| `puck_drop` | faceoffs | [154778](https://freesound.org/s/154778/) | 4 | 0.1 | -17 to -16 | fine |
| `horn_goal` | home goals, Cup won at home, a diamond card | synthesised air horns over [507471](https://freesound.org/s/507471/) | 3 | 5.9 to 6.9 | -14 | better, still not a real arena horn |
| `horn_period` | end of a period | synthesised | 3 | 3.8 to 3.9 | -15 | fine |
| `organ` | some stoppages | synthesised, own phrases | 5 | 2.1 to 2.6 | -18 | sounds like a toy organ |
| `crowd_roar` | home goals, wins, fights, the anthem's end | [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) [480765](https://freesound.org/s/480765/) | 4 | 12.0 | -18 | good |
| `crowd_cheer` | big hits, the home goalie robs somebody, names called, their penalties | [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) [480765](https://freesound.org/s/480765/) | 4 | 5.0 | -19 | good |
| `crowd_swell` | home chances | [480725](https://freesound.org/s/480725/) [678541](https://freesound.org/s/678541/) | 4 | 3.2 | -20 | good, no "ooh" in it |
| `crowd_groan` | goals against, chances missed | [764215](https://freesound.org/s/764215/) [619007](https://freesound.org/s/619007/) | 4 | 3.6 | -19 | good |
| `crowd_boo` | home penalties, a rout | [764142](https://freesound.org/s/764142/) [678539](https://freesound.org/s/678539/) [678538](https://freesound.org/s/678538/) | 4 | 6.0 | -19 | good |
| `crowd_away` | visitors' goals | [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) | 3 | 5.0 | -20 | the few who travelled |
| `crowd_clap` | close games at a stoppage, shows | synthesised | 3 | 8.0 | -20 | dry; a real building would be better |
| `bed_calm` | always | [506454](https://freesound.org/s/506454/) | 1 | 37.0 | -26 | good |
| `bed_murmur` | always | [506454](https://freesound.org/s/506454/) [260123](https://freesound.org/s/260123/) | 1 | 33.0 | -26 | some single voices |
| `bed_hot` | play in the visitors' end, late and close | [480725](https://freesound.org/s/480725/) | 1 | 37.0 | -26 | good |
| `bed_roar` | after goals and big plays | [763829](https://freesound.org/s/763829/) [678541](https://freesound.org/s/678541/) [480765](https://freesound.org/s/480765/) | 1 | 33.0 | -26 | good |
| `bed_boo` | after a home penalty | [764142](https://freesound.org/s/764142/) [678539](https://freesound.org/s/678539/) [678538](https://freesound.org/s/678538/) | 1 | 27.0 | -26 | good |
| `bed_room` | always, low | [148175](https://freesound.org/s/148175/) | 1 | 28.5 | -30 | an empty rink |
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

## Shopping list (nothing downloaded)

Best first. All on Freesound; size is the original file, which needs a login. Without one, the free previews (what we use now) are smaller and good enough.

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

Licences and sizes were read from the pages on 2026-12-27; nobody has listened to these files yet.
