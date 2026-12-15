# Soundtrack

Original music for the menus, in the style of the hockey video games of 2001 to 2009, generated
locally with an open model, plus the player that shuffles it between games.

Status (2026-12-05): **11 tracks exist, and nobody has listened to any of them.** They were
generated, picked and mastered by measurement and by the model's own description of what it
made (see [What is and is not verified](#what-is-and-is-not-verified)). The owner's ears are
the missing gate. The audio is in `K:\music-lab\export`, not in git.

| Piece | State |
|---|---|
| Style research and brief | Done (below). |
| Tool choice and licence evidence | Done (below). |
| Model installed at pinned versions in `K:\music-lab` | Done; every weight file matches the hub's SHA-256 (`scripts/music/verify_models.py`). |
| Generation | Done: 12 tracks x 3 candidates in one run, 31 to 63 s each on the RTX 5090. |
| Mastering and measurement | Done: 11 tracks pass every gate. |
| The twelfth track, "Dump and Chase" (Celtic punk) | **Held out.** None of its three candidates matched the brief (the model's listener hears rock, pop punk and chiptune; no whistle, accordion or pipes). It needs new seeds or a reworked prompt. |
| The music player in the game | Done. Unit tests pass (20). |
| The player in the real built app | Done: `scripts/dev/music-check.mjs` passes 15 of 15 (a track decodes and its clock advances, next, previous, pause, play, volume, the stored setting, off from Settings). Chromium was muted for the run, so this proves the pipeline, not the sound. It also caught a real bug: the page's content security policy had no `media-src`, so every track was refused; `media-src 'self' blob:` was added in `src/renderer/index.html`. |

Two things learned the hard way, both about the disk and not the model:

- `K:` is a USB hard disk shared with the repo. Loading the 19 GB model from it took 28
  minutes. Run every track in ONE `generate.py` process.
- Twice the process died with a segmentation fault while reading weights (once just after the
  4B model, once in the middle of it). The files were not corrupt: all checksums match. The
  loader memory-maps the files, and a slow or failed read under a memory map kills the process
  instead of raising. Running `verify_models.py` first (it reads every file end to end) and
  then generating straight away worked. The planner LM was never the problem; it only needs
  `--lm-backend pt` on Windows, which is now the default.

- [Style brief](#style-brief)
- [Tool and licence](#tool-and-licence)
- [The tracks](#the-tracks)
- [How to regenerate or add tracks](#how-to-regenerate-or-add-tracks)
- [The player](#the-player)
- [What is and is not verified](#what-is-and-is-not-verified)
- [Options the owner could set up](#options-the-owner-could-set-up)
- [Sources](#sources)

## The title theme

"Octane Riff" (the owner's own track, 2026-12-15) loops on the title and new-career menus and fades out when a
career opens. It is `THEME` in `src/renderer/lib/soundtrack.ts`, outside the shuffled list. Audio:
`assets/music/octane-riff.ogg` (git-ignored like the rest; made from the owner's mp3, silent tail trimmed, tags
removed). **Before release:** it was made with Suno, so confirm it was generated on a plan that grants commercial use.

## Hard rules

1. **Original music only.** The research below sets a style. It is never a list of things to
   copy. No real song title, lyric, melody, band or artist name goes into a prompt, a file name,
   the game or this repo. Prompts describe sound in plain musical terms.
2. **No real league, team, player or game-franchise names** in titles, files or UI.
3. **Commercially usable outputs only.** The game ships on Steam. A model whose weights are
   non-commercial is out, however good it sounds.
4. **The audio stays out of git** until the owner decides otherwise (`assets/music/` is
   ignored; the build writes to `K:/music-lab/export`). The track list is tracked.

## Style brief

What "the OG hockey game soundtrack" means, from the fan rankings and song-by-song reviews
listed under Sources, restated in our own words.

**The era.** The yearly hockey game moved from a handful of mostly instrumental electronic
menu loops at the turn of the millennium to licensed guitar music around 2002, and stayed
there through the decade. The years fans rank highest are the mid-2000s ones. A soundtrack
then was 5 songs at first, about 18 by the middle of the decade, each a short single. What
people remember is not one genre but a mix that always sat inside loud, fast, hook-first
guitar rock, and that deliberately avoided the arena "jock jam" standards.

**The genre mix**, roughly in order of how much of a typical track list it filled:

| Lane | What it sounds like | Tempo |
|---|---|---|
| Pop punk and power pop | Palm-muted power-chord verses, a chorus that opens up, octave-chord lead lines, tight bright drums | 150 to 190 bpm; power pop 120 to 140 |
| Skate and melodic punk | Double-time drums, fast downstrokes, harmonised lead guitar, busy bass | 180 to 210 bpm |
| Alternative metal with a bounce | Down-tuned syncopated riffs, hip-hop weight in the drums, quiet tense verse and loud chorus, studio ear candy | 85 to 110 bpm |
| Melodic metalcore | Galloping riffs, twin-guitar harmonies, double kick, a half-time breakdown, a solo | 160 to 190 bpm |
| Emo and alternative rock | Clean arpeggios into a wall of guitars, big quiet-to-loud dynamics, aching lead melody | 140 to 165 bpm |
| Post-hardcore | Two interlocking jagged guitars, urgent drums, sudden stops, a spacious half-time middle | 150 to 175 bpm |
| Garage rock revival | One swaggering fuzzy riff, loose stomping drums, tambourine and handclaps, room sound | 125 to 145 bpm |
| Dance punk and indie | Four-on-the-floor kick, disco hi-hats, octave bass, choppy clean guitar, cowbell | 115 to 130 bpm |
| Celtic punk | Punk rhythm section under tin whistle, accordion, mandolin, pipes | 160 to 180 bpm |
| Hard rock for the arena | A huge mid-tempo riff, cowbell, pick slides, a wah solo, unison hits | 115 to 135 bpm |
| Big beat (the 2000 and 2001 menus) | Sampled breakbeat, distorted synth bass, acid line, guitar stabs, filter builds | 125 to 140 bpm |

**What makes a song work in a hockey game menu** (the reviewers agree on this more than on
any single track):

- The riff or hook lands inside the first ten seconds. Menus get skipped; there is no slow intro.
- An anthemic chorus with a pre-chorus that climbs into it. It should work over a highlight reel.
- Energy first. Most of the list is up-tempo and aggressive; one or two breezy songs give the
  ear a rest between them.
- Conviction over polish, but the production is radio-rock of its day: compressed punchy
  drums, double-tracked guitars panned wide, bass locked to the kick, loud masters.
- Short. Verse, chorus, verse, chorus, bridge or solo, last chorus, out. 2:30 to 3:30.
- Parts that loop well, because a menu plays the same eight bars many times.

**What we took from it for this soundtrack:**

- Twelve songs, one per lane above (pop punk gets the slot the era gave it: the opener),
  so a shuffled session moves around the way those track lists did.
- 2:30 to 3:10 each, hook first, standard verse/chorus form with a bridge, breakdown or solo.
- Tempo and key set per song, in the lane's range.
- **Instrumental**, with the lead guitar (or whistle, or synth) carrying the tune a singer
  would. The era's songs were sung, and that is the largest gap between this set and the
  real thing. It is deliberate: a machine-sung vocal nobody has heard is the fastest way to
  make the game sound fake, and instrumentals sit under reading and menu work better.
  Vocal versions are an owner decision after a listen (see Options).

## Tool and licence

**Chosen: ACE-Step 1.5, run locally.** One tool was evaluated in full. The other candidates
were checked on licence only, and that was enough to rule most of them out.

### ACE-Step 1.5: the evidence

| Item | Value |
|---|---|
| Code | https://github.com/ace-step/ACE-Step-1.5 at commit `ca1e85fe9430179831e6bc6be790c332190a3866` (2026-08-29). Newest release tag at the time: v0.1.8. |
| Code licence | **MIT.** `LICENSE` in the repo root: "MIT License, Copyright (c) 2026 ACEStep", the standard text, including the right to "use, copy, modify, merge, publish, distribute, sublicense, and/or sell". `pyproject.toml`: `license = {text = "MIT"}`. |
| Weights, main | https://huggingface.co/ACE-Step/Ace-Step1.5 at revision `19671f406d603126926c1b7e2adc169acbcade22`: the VAE, the text encoder, the 1.7B planner LM and the 2B turbo DiT. Public, ungated. |
| Weights, the DiT used | https://huggingface.co/ACE-Step/acestep-v15-xl-turbo at revision `d4a0b288b83ebb7e25a8c0b32c573c22e134e8ee` (4B, 8 steps). Public, ungated. |
| Weights licence | Model card metadata on both repos: `license: mit`. Model card text: "License: MIT". |
| Commercial use of outputs | Model card, main repo: "Commercial-Ready: ... You can strictly use the generated music for commercial purposes." XL turbo card: "Trained on legally compliant datasets. Generated music can be used for commercial purposes." |
| Training data, as stated | Model card: licensed music, royalty-free and public-domain music, and synthetic MIDI-to-audio data. This is the authors' statement; it is not independently audited. |
| Where it is installed | `K:\music-lab\ACE-Step-1.5` (checkout + `.venv` from the repo's own `uv.lock` + `checkpoints/`). Nothing from it is in this repo. |
| Accounts, keys, money | None. No token, no sign-up, no terms click-through, no credits. |

**Verdict: usable for a commercial game, with three caveats the owner should know.**

1. **No licence file in the weights repos.** The MIT grant for the weights rests on the
   model-card tag and text, and on a maintainer's reply in the weights repo's discussion #27
   (they said an MIT licence file would be added and that the model can be used commercially).
   When this was written the file was still missing. The statement is clear; the paperwork is thin.
2. **Mixed headers.** Two Python files shipped with the weights carry Apache-2.0 headers
   rather than MIT. Both licences allow commercial use, so this does not change the verdict.
3. **The repo's own disclaimer.** The authors ask users to check generated works for
   originality and to disclose AI involvement, and take no responsibility for misuse. A
   generator can land near an existing tune by accident. Nobody has screened these tracks for
   that (see What is not verified). The Steam store page has an AI-content disclosure to fill in.

### The other candidates

Licence checks only; none of these was installed. Read each licence again before using one,
they change.

| Model | Why it was not used |
|---|---|
| MusicGen (AudioCraft) | The released weights are tagged CC-BY-NC 4.0 on the model hub (`facebook/musicgen-large`): non-commercial. Out. |
| Stable Audio Open | Hub tag: `other`, licence name `stable-audio-community`, and the repo is gated: the weights sit behind terms that must be accepted with an account. An agent may not do that, and the community licence ties commercial use to conditions the owner would have to read. Also built for sound design and short loops more than songs. |
| YuE | Hub tag Apache 2.0, ungated (`m-a-p/YuE-s1-7B-anneal-en-cot`). A real option for sung songs, built around lyrics. Second choice if the owner wants vocals. Not installed or tried. |
| DiffRhythm | Hub tag Apache 2.0, but the same card also names the `stable-audio-community` licence (`ASLP-lab/DiffRhythm-base`). Two licences on one card is not "clearly commercial", so it was set aside. Not installed or tried. |
| Hosted generators (web apps) | Need an account and accepted terms, and commercial rights usually come only with a paid plan. Owner-only; see Options. |

## The tracks

Eleven instrumentals, 30 minutes 50 seconds in all, about 42 MB. Titles are hockey terms,
written for the game. The full prompt (caption and section tags) for every track is in
`scripts/music/tracks.json`, the source of truth. Numbers are measured on the encoded
`.ogg` files by `master.py`; the full record, with every candidate's numbers, is
`K:/music-lab/export/stats.json`.

| Title | File | Lane | Length | Loudness (LUFS) | True peak (dBTP) | RMS (dBFS) | Clipped | Silence start / end (s) | Tempo asked / estimated | Seed | Gain / limited (dB) | Ending |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Last Change | `last-change.ogg` | Pop punk | 2:41 | -14.0 | -1.7 | -15.94 | 0 | 0.0 / 0.2 | 176 / 88.0 (reads half-time) | 4102 | -0.62 / 0.0 | its own |
| Short Side | `short-side.ogg` | Skate punk | 2:26 | -14.1 | -1.6 | -17.14 | 0 | 0.0 / 0.25 | 198 / 195.0 (matches) | 4202 | +0.4 / 1.18 | its own |
| Bag Skate | `bag-skate.ogg` | Melodic metal | 3:02 | -14.0 | -2.3 | -16.39 | 0 | 0.1 / 0.25 | 172 / 86.0 (reads half-time) | 4300 | -1.51 / 0.0 | its own |
| Barn Burner | `barn-burner.ogg` | Garage rock | 2:35 | -14.3 | -1.3 | -16.52 | 0 | 0.0 / 0.15 | 138 / 137.0 (matches) | 4402 | +2.58 / 3.49 | its own |
| Five Hole | `five-hole.ogg` | Dance punk | 2:52 | -14.1 | -1.5 | -16.04 | 0 | 0.0 / 0.2 | 124 / 61.5 (reads half-time) | 4502 | +1.53 / 2.17 | 3 s fade |
| Bus League | `bus-league.ogg` | Emo rock | 3:09 | -14.0 | -2.8 | -16.32 | 0 | 0.05 / 0.25 | 152 / 152.0 (matches) | 4600 | -1.84 / 0.0 | 3 s fade |
| Too Many Men | `too-many-men.ogg` | Heavy groove | 2:49 | -14.0 | -1.5 | -15.98 | 0 | 0.0 / 0.15 | 100 / 100.0 (matches) | 4702 | +0.42 / 0.96 | 3 s fade |
| Morning Skate | `morning-skate.ogg` | Power pop | 2:45 | -14.0 | -1.6 | -16.04 | 0 | 0.0 / 0.25 | 132 / 66.5 (reads half-time) | 4901 | -0.69 / 0.0 | its own |
| Line Brawl | `line-brawl.ogg` | Post-hardcore | 2:53 | -14.0 | -1.7 | -15.68 | 0 | 0.0 / 0.25 | 160 / 80.0 (reads half-time) | 5001 | -0.62 / 0.0 | its own |
| Glass and Out | `glass-and-out.ogg` | Arena rock | 2:40 | -14.0 | -1.6 | -16.13 | 0 | 0.0 / 0.3 | 126 / 126.0 (matches) | 5102 | +1.44 / 1.97 | 3 s fade |
| Empty Netter | `empty-netter.ogg` | Big beat | 2:58 | -14.1 | -1.0 | -16.73 | 0 | 0.0 / 0.25 | 136 / 136.0 (matches) | 5201 | +0.99 / 1.99 | its own |

How to read it:

- **Loudness** is EBU R128 integrated; the target is -14. **True peak** is after the lossy
  encode; the gate is -0.3. **Clipped** counts samples at full scale.
- **Silence** is time below -50 dBFS at each end. The 0.15 to 0.3 s at the end is the tail
  of the closing fade.
- **Tempo**: "reads half-time" means the estimator locked onto every second beat (88 for
  176). That is a known habit of autocorrelation tempo estimators on fast rock and is counted
  as a match; the model's own listener heard 176 on that track. No track is off its brief by
  more than 2 %.
- **Gain / limited**: the one static gain applied, and how much of it the limiter had to take
  back off the peaks. 0.0 means no limiter at all. "Barn Burner" is the heaviest at 3.5 dB;
  if any track sounds squashed, it will be that one.
- **Ending**: five tracks were still playing at the cut and got a 3 s fade; six end on their own.
- Ogg Vorbis quality 6, 48 kHz stereo, 169 to 200 kbps.

How each was picked from its three candidates: nine by `master.py`'s measurements alone. Two
("Last Change", "Five Hole") were pinned in `tracks.json` because the model's listener
described the measured winner as the wrong style (generic rock; synthwave) and another
candidate as the right one. Nobody's ears were involved in either.

What the model's listener said it heard on the picked candidates, for what that is worth: no
sung words on any; tempo within 2 bpm of the brief on eight, and 188 for 198 ("Short Side"),
176 for 172 ("Bag Skate"), 158 for 160 ("Line Brawl"); the key asked for on six of eleven
(the others landed on a related key: "Barn Burner" A minor for A major, "Five Hole" D major
for B minor, "Bus League" D for G, "Too Many Men" C# major for C# minor, "Glass and Out"
A major for E minor).

### Generation settings (all tracks, from `tracks.json`)

- DiT `acestep-v15-xl-turbo` (4B), 8 inference steps, guidance 1.0 (turbo is distilled, no
  CFG), timestep shift 3.0 (the model docs' value for turbo).
- Planner LM `acestep-5Hz-lm-1.7B`, PyTorch backend, thinking on; it plans the audio and does
  not rewrite the caption, language or metadata.
- Text-to-music, time signature 4, tempo, key and length per track, lyrics field holding
  section tags only (no words).
- 3 candidates per track, seeds `4100 + 100 * track index + candidate`; the seed used is in
  the table.
- `HF_HUB_OFFLINE=1` when running, so nothing unpinned is fetched.

## How to regenerate or add tracks

Everything lives outside the repo in `K:\music-lab` (override with `MUSIC_LAB`). Three steps,
each a script in `scripts/music/`.

```bash
# 0. once: the model, at the pinned commit, with its own locked environment (Python 3.12, uv)
git clone https://github.com/ace-step/ACE-Step-1.5.git K:/music-lab/ACE-Step-1.5
git -C K:/music-lab/ACE-Step-1.5 checkout ca1e85fe9430179831e6bc6be790c332190a3866
cd K:/music-lab/ACE-Step-1.5 && uv sync --frozen --python 3.12      # ~10 GB, CUDA 12.8 torch
python -I scripts/music/download_models.py                          # ~29 GB of weights, pinned revisions
python -I scripts/music/verify_models.py                            # SHA-256 against the hub; also warms the file cache

# 1. generate candidates (GPU): 3 seeds per track into K:/music-lab/out/raw/<id>/
HF_HUB_OFFLINE=1 K:/music-lab/ACE-Step-1.5/.venv/Scripts/python.exe -I scripts/music/generate.py
#    one track only, more seeds:   ... generate.py --only bag-skate --candidates 6 --seed-offset 10

# 2. pick, master, measure, list: writes K:/music-lab/export/*.ogg + stats.json and the manifest
python -I scripts/music/master.py
#    after a LISTEN, pin the candidate you liked:   ... master.py --listened --pick bag-skate=bag-skate-s4302

# 3. check the player against the real app (muted, off screen, scratch user data)
npx electron-vite build && node scripts/dev/music-check.mjs
```

**To add a track:** add an entry to `scripts/music/tracks.json` (id, title, mood, bpm, key,
length, caption, structure), then run steps 1 and 2 with `--only <id>`. Rules for the entry:

- `id` is a lower-case slug with hyphens; the file is `<id>.ogg`.
- The caption describes instruments, playing, production and feel. No tempo or key in the
  caption (they have their own fields). No names of people, bands, songs, leagues or games.
- `structure` is section tags only (`[Intro - ...]`, `[Verse]`, `[Chorus - ...]`,
  `[Outro - ...]`), one short descriptor each. No lyric lines.
- The title is a hockey term that is not a real song anyone would think of, and follows the
  `game-writing` skill.

**To replace a track after listening:** generate more seeds for it, listen to
`K:/music-lab/out/raw/<id>/*.flac`, and run `master.py --listened --pick <id>=<stem>`
(or set `"pick"` on the track in `tracks.json` to make it stick). `stats.json` then records
it as picked by a listener. A track with `"hold": "<why>"` in `tracks.json` is left out of the
game; delete the field to bring it back. Run `master.py` without `--only` when you want the
manifest rewritten in full.

**What master.py does**, so the numbers in the table mean something: trims silence
(below -50 dBFS) from both ends, fades in over 15 ms, fades out (0.4 s if the song ends on
its own, 3 s if it is still playing at the cut), brings the track to -14 LUFS integrated
with one static gain (a look-ahead limiter at -1.8 dBTP catches the peaks only when that gain
would push them over; nothing rides the level), encodes Ogg Vorbis at quality 6, then decodes
the result and measures it. A track that misses a gate (loudness within 1 LU, true peak under
-0.3 dBTP, no clipped samples, no more than 0.35 s of silence at either end, no dead air over
1.5 s, 1:50 to 3:35 long, last sample at silence) is deleted and left out of the manifest.

## The player

| Piece | File |
|---|---|
| Track list (tracked) | `src/renderer/lib/soundtrackManifest.json`, written by `master.py` |
| Shuffle order, settings (pure, tested) | `src/renderer/lib/soundtrack.ts`, `soundtrack.test.ts` |
| Playback | `src/renderer/lib/musicPlayer.ts` (one `<audio>` element, one track in memory) |
| Sidebar transport | `src/renderer/components/MusicMini.tsx` |
| Settings panel | `SoundtrackPanel` in `src/renderer/screens/SettingsScreen.tsx` |
| Audio files (main process, read-only) | `src/main/musicArt.ts`, `musicArt.test.ts`; bridge `window.hockey.music` |

Behaviour:

- Shuffled. Every song plays once before any repeats, and never twice in a row across the
  reshuffle. Previous restarts a song that is more than 3 s in, otherwise goes back through
  what was actually heard.
- Previous / pause / next and a volume slider sit at the foot of the sidebar; Settings has
  the same controls plus the on/off switch.
- On/off and volume persist (`localStorage.hockeyMusic`). Pause does not: it is for now.
- **A watched game holds the music** (0.5 s fade). The match has its own soundscape, crowd
  and booth, with its own volume settings; music under it would fight all three. It comes
  back when the viewer closes.
- It starts when the career shell opens, not on the title screen: the title screen has no
  volume control to reach.
- **No audio, no player.** The main process looks for `.ogg` files in, in order,
  `$HOCKEY_MUSIC` (or `off`), `<userData>/music`, `<app>/assets/music`, and in unpackaged
  builds `$MUSIC_LAB/export`. If none holds a track the sidebar shows nothing and the Settings
  panel says the songs are not on this machine. A listed track whose file is missing or will
  not decode is dropped from the session and the next one plays.

To ship the audio later: copy `K:/music-lab/export/*.ogg` into `assets/music/`, remove that
folder from `.gitignore`, and confirm `electron-builder` picks the folder up. That is the
owner's call, after a listen.

## What is and is not verified

Verified by measurement on the encoded files (the table above):

- length, loudness, true peak, clipped-sample count, silence at both ends, no dead air over
  1.5 s in the middle, last sample at silence: all eleven pass every gate;
- a tempo estimate (onset autocorrelation) against the tempo asked for;
- the generating model's own listener pass on each candidate (audio to codes to text):
  whether it hears sung words, the tempo and key it hears, and a description of the style;
- the weights against the hub's checksums;
- the player's logic by unit test (20 tests); web and node type-check counts unchanged
  (177 and 157);
- the player in the real built app: Done: `scripts/dev/music-check.mjs` passes 15 of 15 (a track decodes and its clock advances, next, previous, pause, play, volume, the stored setting, off from Settings). Chromium was muted for the run, so this proves the pipeline, not the sound. It also caught a real bug: the page's content security policy had no `media-src`, so every track was refused; `media-src 'self' blob:` was added in `src/renderer/index.html`.

Not verified, and the measurements cannot stand in for it:

- **Whether any of it is good.** Nobody has heard a note. A track can pass every gate and
  still be dull, ugly, or have a section that falls apart.
- **Whether a track is really instrumental.** The model's listener reports no words on any
  of them; a wordless vocal or a mumbled line would not show as words.
- **Whether a track resembles an existing song.** No similarity screen was run. Listen for it.
- **Whether the style lands.** The prompts aim at each lane, and the model's description of
  its own output is the only style check there has been. It is the same model marking its own
  homework. Its descriptions also lean harder and more modern than the briefs in places
  ("djent", "video game boss music"), which is exactly what a listener should check.
- Artefacts typical of generated audio: smeared cymbals, a warbling guitar tone, a tempo that
  drifts, an ending that just stops (the fade covers it but does not fix it).

## Options the owner could set up

Things an agent may not do (accounts, terms, payment) or should not decide alone.

- **Listen, then keep or replace.** The one step that matters. All 36 candidates (three per
  track, FLAC) are in `K:/music-lab/out/raw/`; the 11 picks are in `K:/music-lab/export/`.
- **The Celtic track.** "Dump and Chase" needs another go: more seeds, or a prompt that leads
  with the folk instruments. `generate.py --only dump-and-chase --candidates 6 --seed-offset 10`,
  then remove its `"hold"`. `generate.py --no-lm` and `--dit acestep-v15-turbo` exist as
  fallbacks and were not needed.
- **Vocals.** The era's songs were sung. ACE-Step sings from written lyrics (we would write
  original ones); YuE (Apache 2.0) is the other local option. Either needs ears on every take.
- **A hosted generator** (the well-known web apps). Usually stronger vocals. They need an
  account, accepted terms and, for commercial rights, a paid plan; read the plan's licence for
  games before using any output. Outputs would drop into `K:/music-lab/out/raw/<id>/` and go
  through `master.py --pick` like any other candidate.
- **A human pass.** A mixing engineer, or a session guitarist replaying the leads, would lift
  generated tracks more than any prompt change.
- **Committing the audio**, and the Steam AI-content disclosure that goes with shipping it.

## Sources

Style research (read for genre and structure; no titles, lyrics or names were carried over):

- The Hockey News, ranking of the ten best soundtracks of the yearly hockey game: https://thehockeynews.com/news/ranking-the-10-best-ea-nhl-soundtracks
- JFresh, the soundtrack review project (introduction): https://jfresh.substack.com/p/introducing-the-nhl-soundtrack-project
- JFresh, song-by-song review of the 2004 edition: https://jfresh.substack.com/p/soundtrack-review-nhl-2004
- Daily Faceoff, the best song in each year's game: https://dailyfaceoff.com/news/best-song-every-ea-sports-nhl-video-game
- Search results also surfaced, not read in full: https://nextimpulsesports.com/gaming/these-sports-video-game-soundtracks-will-make-you-incredibly-nostalgic/ and https://wkbw.com/sports/sabres/bove-ranking-the-best-songs-from-the-ea-sports-nhl-video-games

Tool and licence:

- ACE-Step 1.5 code and `LICENSE`: https://github.com/ace-step/ACE-Step-1.5
- ACE-Step 1.5 weights and model card: https://huggingface.co/ACE-Step/Ace-Step1.5
- ACE-Step 1.5 XL turbo weights and model card: https://huggingface.co/ACE-Step/acestep-v15-xl-turbo
- Weights-licence discussion (#27) on the main weights repo: https://huggingface.co/ACE-Step/Ace-Step1.5/discussions/27
- ACE-Step 1.5 technical report: https://arxiv.org/abs/2602.00744
- In the checkout: `docs/en/INFERENCE.md`, `docs/en/Tutorial.md`, `docs/en/GPU_COMPATIBILITY.md`, `docs/en/ALT_VAE.md`
