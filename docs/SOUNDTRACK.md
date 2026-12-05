# Soundtrack

Original music for the menus, in the style of the hockey video games of 2001 to 2009, generated
locally with an open model, plus the player that shuffles it between games.

Status (2026-12-05): **no tracks exist yet.** The work was stopped (usage limit) before the
first song was generated. What is done and what is not:

| Piece | State |
|---|---|
| Style research and brief | Done (below). |
| Tool choice and licence evidence | Done (below). |
| Model installed at pinned versions in `K:\music-lab` | Done: checkout, locked environment, ~29 GB of weights. Torch sees the GPU. |
| Prompts for 12 tracks (`scripts/music/tracks.json`) | Written. Never run to completion, so untested. |
| `scripts/music/generate.py` | Written. **Never completed a run.** First attempt loaded the 4B model, then the process crashed (segmentation fault) while the planner LM was starting, right after the model's own fallback from its `vllm` backend to PyTorch (`vllm` is not available on Windows). The retry with `--lm-backend pt` was still loading weights when work stopped, so whether that fixes it is unknown. |
| `scripts/music/master.py` (pick, master, measure, manifest) | Written. Only its tempo estimator was tried (synthetic click tracks, correct to within 0.25 bpm, with the usual double-time reading at 100 bpm). The ffmpeg mastering and the gates have never seen a real file. |
| Tracks, measurements | **None.** The manifest is empty; `K:\music-lab\export` does not exist. |
| The music player in the game | Done and committed. Unit tests pass (20). With no audio it stays hidden, which is the state today. |
| `scripts/dev/music-check.mjs` (player in the real app) | Written, **never run** (it needs tracks). The player has therefore never played a file. |

One practical finding: `K:` is a USB hard disk shared with the repo, and loading the 19 GB
model from it took over 15 minutes when the disk was busy. Run every track in ONE
`generate.py` process, and expect the first load to be slow.

The sections below describe the pipeline as designed. Where they say what a script does,
read "is written to do".

- [Style brief](#style-brief)
- [Tool and licence](#tool-and-licence)
- [The tracks](#the-tracks)
- [How to regenerate or add tracks](#how-to-regenerate-or-add-tracks)
- [The player](#the-player)
- [What is and is not verified](#what-is-and-is-not-verified)
- [Options the owner could set up](#options-the-owner-could-set-up)
- [Sources](#sources)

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

Twelve instrumentals are specified; **none has been generated.** Titles are hockey terms,
written for the game. The full prompt (caption and section tags) for every track is in
`scripts/music/tracks.json`, the source of truth; this table is a summary. There are no
measured stats to show.

| Title | File | Lane | Tempo asked | Key asked | Length asked |
|---|---|---|---|---|---|
| Last Change | `last-change.ogg` | Pop punk | 176 | E major | 2:45 |
| Short Side | `short-side.ogg` | Skate punk | 198 | D major | 2:30 |
| Bag Skate | `bag-skate.ogg` | Melodic metal | 172 | D minor | 3:05 |
| Barn Burner | `barn-burner.ogg` | Garage rock | 138 | A major | 2:40 |
| Five Hole | `five-hole.ogg` | Dance punk | 124 | B minor | 2:55 |
| Bus League | `bus-league.ogg` | Emo rock | 152 | G major | 3:10 |
| Too Many Men | `too-many-men.ogg` | Heavy groove | 100 | C# minor | 2:50 |
| Dump and Chase | `dump-and-chase.ogg` | Celtic punk | 168 | D major | 2:35 |
| Morning Skate | `morning-skate.ogg` | Power pop | 132 | C major | 2:50 |
| Line Brawl | `line-brawl.ogg` | Post-hardcore | 160 | F# minor | 2:55 |
| Glass and Out | `glass-and-out.ogg` | Arena rock | 126 | E minor | 2:45 |
| Empty Netter | `empty-netter.ogg` | Big beat | 136 | A minor | 3:00 |

### Generation settings (all tracks, as specified in `tracks.json`)

- DiT `acestep-v15-xl-turbo` (4B), 8 inference steps, guidance 1.0 (turbo is distilled, no
  CFG), timestep shift 3.0 (the model docs' value for turbo).
- Planner LM `acestep-5Hz-lm-1.7B` with thinking on; it plans the audio and does not rewrite
  the caption, language or metadata.
- Text-to-music, time signature 4, tempo, key and length per track, lyrics field holding
  section tags only (no words).
- 3 candidates per track, seeds `4100 + 100 * track index + candidate`.
- `HF_HUB_OFFLINE=1` when running, so nothing unpinned is fetched.

## How to regenerate or add tracks

Everything lives outside the repo in `K:\music-lab` (override with `MUSIC_LAB`). Three steps,
each a script in `scripts/music/`.

```bash
# 0. once: the model, at the pinned commit, with its own locked environment (Python 3.12, uv)
git clone https://github.com/ace-step/ACE-Step-1.5.git K:/music-lab/ACE-Step-1.5
git -C K:/music-lab/ACE-Step-1.5 checkout ca1e85fe9430179831e6bc6be790c332190a3866
cd K:/music-lab/ACE-Step-1.5 && uv sync --frozen --python 3.12      # ~10 GB, CUDA 12.8 torch
python -I scripts/music/download_models.py                          # ~24 GB of weights, pinned revisions

# 1. generate candidates (GPU): 3 seeds per track into K:/music-lab/out/raw/<id>/
K:/music-lab/ACE-Step-1.5/.venv/Scripts/python.exe -I scripts/music/generate.py
#    one track only, more seeds:   ... generate.py --only bag-skate --candidates 6 --seed-offset 10

# 2. pick, master, measure, list: writes K:/music-lab/export/*.ogg + stats.json and the manifest
python -I scripts/music/master.py
#    after a LISTEN, pin the candidate you liked:   ... master.py --pick bag-skate=bag-skate-s4202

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
`K:/music-lab/out/raw/<id>/*.flac`, and run `master.py --only <id> --pick <id>=<stem>`.
`stats.json` then records it as picked by a listener.

**What master.py does**, so the numbers in the table mean something: trims silence
(below -50 dBFS) from both ends, fades in over 15 ms, fades out (0.4 s if the song ends on
its own, 3 s if it is still playing at the cut), normalises to -14 LUFS integrated with a
-1.5 dBTP ceiling (two-pass EBU R128), encodes Ogg Vorbis at quality 6, then decodes the
result and measures it. A track that misses a gate (loudness within 1 LU, true peak under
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

Verified today:

- the player's shuffle, previous/next, settings and file whitelist, by unit test (20 tests);
- the app builds with the player in it, and the web and node type-check counts did not move
  (177 and 157);
- the model's environment installs and its weights are on disk at the pinned revisions.

Not verified today, because no track exists: everything about audio. That means the
generation run, the mastering chain, every gate, and the player actually playing a file in
the built app (`scripts/dev/music-check.mjs` is written for that and has not been run).

Once tracks exist, `master.py` is written to measure, on the encoded files: length, loudness
(EBU R128 integrated), true peak, clipped samples, silence at both ends, dead air, a tempo
estimate against the tempo asked for, and the generating model's own listener pass (whether
it hears sung words). Even then, the following stays unverified until someone listens:

- **Whether any of it is good.** Nobody has heard a note. A track can pass every gate and
  still be dull, ugly, or have a section that falls apart.
- **Whether a track is really instrumental.** The model's listener says so; a wordless vocal
  or a mumbled line would not show as words.
- **Whether a track resembles an existing song.** No similarity screen was run. Listen for it.
- **Whether the style lands.** The prompts aim at each lane; only a listener who knows the
  era can say if "Last Change" sounds like 2003 or like a stock-music imitation of it.
- Artefacts typical of generated audio: smeared cymbals, a warbling guitar tone, a tempo that
  drifts, an ending that just stops (the fade covers it but does not fix it).

## Options the owner could set up

Things an agent may not do (accounts, terms, payment) or should not decide alone.

- **Finish the run.** Steps 1 to 3 under How to regenerate, starting with
  `generate.py --lm-backend pt`. If the crash at LM start comes back, the next things to try
  are `"thinking": false` in `tracks.json` together with skipping the LM (the DiT can run
  without it), or the smaller 2B `acestep-v15-turbo` that is already downloaded.
- **Listen, then keep or replace.** The one step that matters. The script keeps three
  candidates per track in `K:/music-lab/out/raw/` and picks by numbers until told otherwise.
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
