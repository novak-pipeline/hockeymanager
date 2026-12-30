# Faces and crests: study (2026-12-20)

Max asked for face images for the fictional database's players and staff and for every newgen, made either with an
image generator he connects through an MCP or locally, plus better logos for the 32 fictional clubs. This is a study
with a sample, not a build. Nothing was downloaded, installed, bought or generated with a paid tool.

**Recommendation in short.** Faces: a hybrid. Pre-generate one pool of about 2,400 fictional men, each drawn at four
ages, with a hosted image model Max connects (an approval step, budget below), ship it as the game's built-in face pack,
and give every generated player and staff member a pool identity matched to his skin tone. A procedural SVG face, like
the sample here, is the free fallback for overflow, for mod newgens and for offline play, and it can ship first.
Crests: we draw all 32 by hand as clean SVG from the identity specs, as the sample does for three clubs; AI images may
be used as mood boards only, never traced. Before launch, Max should decide whether the fictional clubs keep the real
NHL clubs' exact brand colours (section 2.3).

Sample sheets (git-ignored, regenerate from the scratch scripts described in section 3):

- `build/faces-study/crests-sheet.png`: three clubs, today's crest vs the hand-drawn one, at 128/48/24/16 px on light
  and dark, at centre ice, and in one colour.
- `build/faces-study/faces-sheet.png`: 12 procedural faces of different ages and tones, two identities aged from 18
  into a coaching job, and today's card silhouettes and list avatars for comparison.
- The hand-drawn crest SVGs are committed in `docs/faces-study/` (`pit-*`, `min-*`, `fla-*`; full, small, mono).

---

## 1. Faces

### 1.1 What the game shows today

| Surface | File | With a face image | Without |
|---|---|---|---|
| Lists, profiles, inbox | `src/renderer/components/PlayerFace.tsx` | `<img>` from `getFace(faceId)` | coloured circle with initials |
| Cards | `src/renderer/components/cards/CardPortrait.tsx` | the mod face | `DrawnPlayer.tsx`: a helmeted silhouette in club colours, picked from the player id |
| Broadcast | `BroadcastOverlays.tsx` (`FaceCutout`) | the mod face | none |

Face images come only from mods: `faces/<faceId>.png` in any running mod, last in the load order first
(`src/main/mods.ts` `readFace`, faceId allowlist `[A-Za-z0-9._'-]`). Generated players have **no faceId**. The 3D game
already gives every player a skin tone 0 to 7 (`src/domain/skinTone.ts`); real players' tones come from the mod's
hand-corrected `skin-tones.json`.

**A trap for whoever builds this:** `resolveSkinTone()` returns tone 2 for any player that has a faceId and no stored
`skinTone`. If we hand a fictional player a pool faceId, we must also write his `skinTone` (the pool identity's tone),
or every pool face turns the 3D player into swatch 2.

### 1.2 How many faces

Counted from a generated career (seed 7, `generateLeague` + `new Career`):

| Who | Count | Source |
|---|---|---|
| Players at start | 1,376 | 32 NHL clubs × 23 + 32 AHL affiliates × 20 (`src/data/generate.ts`); ages 18 to 39 |
| Club staff at start | 305 | head coach, 3 assistants, AGM, 2 scouts, 2 physios, owner per club (`engine/league/staff.ts`) |
| Rival GMs, coach market, the user | about 50 to 80 | `gmPersona.ts`, `coachCarousel.ts` |
| **Fictional start total** | **about 1,750** | |
| Newgens per season, fictional league | **254** | the synthesised draft class: 32 clubs × 7 rounds + 30 (`career.ts`, `classCount`) |
| Newgens per season, real-roster mod | **about 1,100** | youth intake into every junior club (`world/youthIntake.ts`, docs/LIVING-WORLD-RENEWAL.md); the world holds 12k to 16k players |

A 20-season fictional save meets about 1,750 + 20 × 254 ≈ 6,800 people, but only about 1,700 to 2,000 are alive in
the league or recently retired at any time. Retired players move into staff jobs (`retireeJobs.ts`), so a face must
survive the move: same identity, older.

### 1.3 Routes compared

| | a) Pre-generated pool | b) Model inside the game | c) Procedural faces | d) Hybrid: pool + ageing + procedural fallback |
|---|---|---|---|---|
| Look | Best: painted or photo-style portraits | Variable; small models make weak faces | Clean vector illustration (see sample); clearly drawn, not a photo | Pool look for everyone the GM sees; vector for overflow |
| One man from 17 to 40 | Good if each identity is generated at several ages from one master with an edit model ("same man, ten years older") | Poor without an identity adapter (see licences) | Exact: the seed fixes the face, age only adds hairline, grey, lines, jowls | Pool stages + procedural for staff ages if needed |
| Skin tone matches the record | Yes: the pool is tagged with tone 0 to 7, the pick is by tone | Prompted, unreliable | Exact: uses the game's own swatches | Yes |
| Licence for a commercial game | Depends on the generator (below); outputs from the hosted models are usable commercially | Model licence passes to every buyer; use-restriction clauses (OpenRAIL) must be passed on | Ours | Generator's terms + ours |
| Cost | $0 locally, or about $250 to $850 hosted (1.4) | $0 per image, large engineering cost | $0 | Pool cost + about 2 sessions for the fallback |
| Disk | About 100 to 250 MB for 9,600 small WebP images (estimate; measure in the pilot) | 2 to 7 GB of weights | 0 (a seed per player) | Pool size |
| Time to make | 1 to 3 days of unattended batch, plus review | Seconds to minutes per face on the buyer's PC, GPU needed | Instant | Pool batch + instant fallback |
| New faces offline on a buyer's PC | No new pool faces; recycle | Yes, but heavy, slow on CPU, and it is **live-generated AI** on Steam | Yes, unlimited | Yes, through the fallback |
| Verdict | Good core | **No**: breaks RELEASE-PLAN M2 ("no live AI in 1.0"), adds GBs, a GPU need and Steam's live-AI guardrail and player-report duties | Good floor, ships first | **Recommended** |

### 1.4 Candidate generators (licences checked 2026-12-20 on the pages cited)

| Candidate | What it is | Licence / terms (verified) | Cost | Fit |
|---|---|---|---|---|
| **Gemini 3.1 Flash Image ("Nano Banana 2")**, Gemini API | Hosted, strong edits with reference images (the ageing step) | Google "won't claim ownership" of generated content; you are responsible for its use ([AI Studio terms](https://aistudio.google.com/docs/terms)). Every image carries an invisible SynthID watermark ([image docs](https://ai.google.dev/gemini-api/docs/image-generation)) | $0.045 per 512 px image, $0.067 per 1K, standard tier, no batch price listed ([pricing](https://aistudio.google.com/docs/pricing)) | **Best fit** for masters + ageing edits. Needs Max's own personal Google account and key; never the KS work accounts or Vertex projects (work and life stay separate) |
| Gemini 3 Pro Image ("Nano Banana Pro") | Same family, higher quality | as above | $0.134 per 1K/2K image ([pricing](https://aistudio.google.com/docs/pricing)) | Only for the pilot's hero test |
| **Magnific (Freepik) MCP**, already connected in Max's Claude | Hosted catalogue: Nano Banana 3, GPT 2.6, MAI Image 2.7, Magnific One, Ideogram Vector | Paid plans include a commercial licence for AI output; copyright ownership "may not be guaranteed"; AI content is excluded from the merchandise licence; plan pages disagree on attribution for the Essential tier ([AI content and copyright](https://www.freepik.com/ai/docs/ai-content-and-copyright), [legal FAQ](https://www.freepik.com/ai/faq/legal-aspects-and-usage-rights)) | Credits; read the price with the connector's cost simulation before any run | Easiest route (no new account) **if** Max's plan is a paid one and he accepts the Freepik AI terms. Read the current Terms of Use for AI Products first |
| **FLUX.1 [schnell]**, local | 12B open-weights model | Apache-2.0: "personal, scientific, and commercial purposes" ([model page](https://huggingface.co/black-forest-labs/FLUX.1-schnell)); download needs a Hugging Face account and sharing contact info | $0 per image; download about 24 GB (fp16), less quantised; needs a big GPU | Free masters on Max's PC. Ageing is weaker: plain img2img from the master, no identity adapter (next row) |
| Face-identity adapters (PuLID, InstantID, IP-Adapter FaceID) | Lock one face across images | The InsightFace models they rely on are "non-commercial research purposes only"; commercial use needs a licence ([InsightFace README](https://github.com/deepinsight/insightface)) | n/a | **Avoid** for shipping art |
| SDXL base 1.0, local | 3B model | CreativeML Open RAIL++-M ([model page](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0)); the card says "intended for research purposes only"; the licence text itself must be read before relying on commercial use | $0 | Older look; not needed |
| Stable Diffusion 3.5, local | Stability Core Model | Community License: free commercial use under $1M annual revenue, Enterprise licence above ([Stability licences](https://stability.ai/license)); output terms not confirmed on the page | $0 | Possible, but the revenue clause is one more thing to track |
| FLUX.1 [dev] | Open weights | Non-commercial weights licence (not re-checked today) | | Avoid |
| facesjs | Procedural SVG cartoon faces | Apache-2.0 ([repo](https://github.com/zengm-games/facesjs)) | $0 | Licence is fine, but it is the ZenGM author's library and the Basketball GM look. CLAUDE.md principle 3 keeps ZenGM out; we draw our own (the sample) |

Budget for the recommended pool (Nano Banana 2 prices above, 30% rejects assumed):

| Tier | Identities × ages | Images | Estimate |
|---|---|---|---|
| Pilot | 24 × 4 | 96 | under $10 |
| Lean | 1,600 × 3 (21, 30, 55) | 4,800 | about $250 to $300 |
| Full (recommended) | 2,400 × 4 (20, 28, 36, 55) | 9,600 | about $550 at 512 px, $850 at 1K |

The masters (one per identity) can be made free on a local FLUX.1 [schnell] if Max has the GPU, which cuts the hosted
part to the ageing edits only, about 7,200 images. Prices change; re-read the pricing page before spending.

**Style.** My lean is a painted, semi-realistic studio portrait (head and shoulders, plain charcoal training top, no
logos, neutral grey backdrop, cut out to transparency). It reads as "a person", sits next to the drawn cards and the
vector fallback, and lowers the chance that a face passes for a real athlete. Photo-style is possible too; it matches
real-roster facepacks better but makes any chance lookalike more serious. This is Max's call (decision D2).

**Likeness.** No prompt names a real person, team or league. Prompts describe a fictional man by build, hair and
features only. Every batch goes through a contact-sheet review (the `ks-quality-gate` way of judging, done in this
repo's own scripts; KS skills are not copied in), and any face someone flags is replaced by faceId in a patch. We do
not run face recognition against real players: it would mean collecting real people's biometrics and the usual models
are non-commercial anyway.

### 1.5 The recommended design

**Identity and storage.**

- A pool identity is `dhm-0001` … `dhm-2400`. Its files live in a built-in face pack that is just a mod folder bundled
  with the game (read-only, first in the load order, so any Workshop or local pack overrides it):

  ```
  resources/mods/dhm-faces/
    mod.json                 kind: "facepack"
    faces/dhm-0423.a20.webp  # one file per age stage
    faces/dhm-0423.a28.webp
    faces/dhm-0423.a36.webp
    faces/dhm-0423.a55.webp
    faces.json               # dhm-0423: { tone: 3, hair: "dark-brown", stages: [20, 28, 36, 55] }
  ```

- The player keeps one `faceId` for life (`dhm-0423`). `readFace(faceId, age)` picks the stage at or below his age
  (with a two-year lead), then falls back to `faces/<faceId>.png` (today's single-file layout), so every existing
  facepack keeps working unchanged. The faceId allowlist already permits the dot.
- `skinTone` is written on the player from `faces.json` at the moment the face is assigned (see the trap in 1.1).
- WebP 256 × 256 with alpha; lists draw it down to 40 px, cards and profiles at full size. `PlayerFace` and
  `CardPortrait` already take a faceId; they gain an `age` prop.

**Assignment.**

- League generation and every newgen (draft class, youth intake, staff hire from outside) call
  `pickFace({ tone, age, seed, taken })`: filter the pool by tone, drop identities in use, pick deterministically from
  the player id hash (same as `DrawnPlayer`'s picker, so a seed gives the same league).
- **Country** (Max, 2026-12-28). `cast.py` casts every invented man for a country, and `faces.json` says which (`from`, a second
  choice after it: a Canadian of Ukrainian family also fits Ukraine). A made-up player gets a face of his country, then of a
  neighbour (`src/domain/roots.ts`), and shares one of those before he takes a stranger's. His skin tone follows his country
  too (`src/domain/skinTone.ts`, the one place for it). Canada and the USA have every background, and some men of other
  countries have parents from elsewhere: no country has only one look. This describes our invented portraits only. Nothing is
  read off, stored about or guessed for a real person or a mod's photo.
- **Old saves.** A man keeps the face he has unless it is plainly from the wrong part of the world (`outOfPlace`); then he gets
  another, once. Hall members, record holders, men on a card or with 400 games keep theirs whatever it is.
- **Greats from before the career** (the invented record book) have faces for good too: `pastFaces` in the save, by name, shown
  on legend cards, in the Hall and under Legends. Men of an imported book are real: no invented face; a mod's faces.json can hold his photo as `legend_<name>`, e.g. `legend_testman_oldbook` (small letters, no accents, everything else an underscore).
- The pool is stratified by tone with a floor per tone, not only by `FICTIONAL_SWATCH_PERCENT` (17/28/27/21/3/2/1/1),
  so the darker swatches still have at least about 60 distinct men each.
- **Recycling.** An identity returns to the pool when its last holder has been retired 8+ seasons and is not notable
  (no Hall, no retired number, no legend card, under 400 games, not on any staff). 254 newgens a year against ~250
  departures keeps a 2,400 pool comfortable for a fictional save of any length.
- **Fallback.** If no identity fits (a thin tone in a long save, or the ~1,100 yearly mod newgens), the player gets a
  procedural face: `faceId = "gen-<seed>"`, drawn in code by the sample's drawer. It works offline, costs no disk and
  ages the same way. Real players in a mod keep their photo facepack; only their newgens use pool or procedural faces.

**Staff and retirees.** Staff generated at start get a pool identity at their age (the a36 and a55 stages cover
40 to 70; the procedural pass can add extra grey above 60). A player who retires into a coaching or scouting job keeps
his faceId, so the fans' old captain walks behind the bench older, not as a stranger. The user's own GM avatar can be
picked from the pool on the new-career screen.

**Workshop.** A face pack still means `faces/<faceId>.png`. A pack may now also ship age stages
(`<faceId>.a28.png`). A "fictional faces" pack can restyle the whole league by shipping the same `dhm-*` names.
MODDING.md and WORKSHOP.md get one paragraph each when this is built.

**Steam.** Pre-generated faces are disclosed in the content survey's pre-generated AI section (docs/STEAM-PAGE.md
already has the paragraph to extend). Nothing is live-generated, so RELEASE-PLAN M2 holds.

---

## 2. Crests for the 32 fictional clubs

### 2.1 What exists

`src/render2d/clubArt/crest.ts` builds every crest from the club's `CrestSpec` (`src/data/clubs.ts`): one of nine
outline shapes, a rim, the field, a glyph from `emblems.ts` (one small glyph per motif keyword), and the abbreviation
in a system font. One pipeline feeds the UI (`ClubArt.tsx`), the 3D jersey painter (`kitPaint.ts`, via Path2D) and the
2D rink. It is consistent and safe, and it has two LODs, but the glyphs are simple and the abbreviation does most of
the work. A crest reads as "PIT in a box", not as a club. The descriptions in `clubs.ts` are already good art briefs;
the emblems do not reach them (the Tarpons' "gold-scaled tarpon leaping clear of a navy wave" is a feather-like curve
over two wave lines).

### 2.2 Options

| Option | Quality | Consistency across 32 | Licence | Cost | Notes |
|---|---|---|---|---|---|
| **Hand-drawn SVG by us** (the sample) | Good to very good; improves with an art pass | High: one hand, one rule set | Ours, original | Agent sessions only | Fits the existing `CrestArt` layer format, so 3D and centre ice keep working |
| AI concept art, then redrawn as vector | Concepts can be strong | Low without heavy art direction | Generator terms (1.4); the redraw is ours | Credits | Use only as mood boards. Never trace: image models have seen every NHL logo and drift toward them |
| AI vector tool (Ideogram Vector through the Magnific MCP) | Fast drafts | Low; messy paths, many nodes | Freepik AI terms; AI content excluded from merchandise | Credits | Output needs a full redraw to be usable at 16 px and on a jersey |
| Commissioned artist | Best | High | Work-for-hire with full assignment of rights | Needs quotes (not researched) | Worth it for a few hero marks or a final polish pass after launch, not for all 32 now |

### 2.3 Trademark caution

- No crest may resemble a real NHL, AHL or junior mark: no penguins, Steelmark-style hypocycloids, spoked wheels,
  leaves, flaming C's, lightning bolts, bear-head forests and so on. The sample avoids them (a blast furnace on a
  swallowtail banner, a pine with a double-bit axe in an oval, a leaping tarpon over a wave).
- **Bigger finding:** the fictional clubs use **the real NHL clubs' exact brand colours in the same cities**, to the
  hex code: Florida `#C8102E / #041E42 / #B9975B`, Minnesota `#154734 / #A6192E / #DDCBA4`, Pittsburgh `#FCB514`,
  Buffalo `#003087 / #FFB81C`, Boston `#FFB81C`, Detroit `#CE1126`, and others (`src/data/clubs.ts`). City name +
  identical colour scheme + hockey is the trade-dress territory a league could object to, whatever the crest looks
  like. Decision D6: keep (and accept the risk), shift each palette to a nearby but distinct set, or get an IP lawyer's
  opinion before launch. The sample crests keep today's colours so they can be compared with today's crests.

### 2.4 What a crest must do

- Read at 16 px (standings, schedule, scorebug): bold outline, one big charge, no lettering. That is the `small` LOD.
- Work on the 3D sweater chest (`kitPaint.ts` paints the layers with Path2D) and on centre ice under a translucent
  wash: flat colours, no gradients, no filters.
- Exist in one colour for embossing, the centre-ice line art and the press-room backdrop: every crest needs a mono
  version where the field becomes white and charges black, with knock-out lines in the field colour (the sample has it).
- Lettering is converted to paths in the shipped art; the study uses live `<text>` for speed.

### 2.5 Recommendation

Draw all 32 by hand as SVG layer data, in a new `src/render2d/clubArt/crests/<abbr>.ts` per club with `full`, `small`
and `mono` layer lists in the existing `CrestArt` shape. `crestArt()` returns the hand crest when one exists and today's
procedural crest otherwise, so mod clubs and the AHL affiliates keep working. Check each with the existing
`scripts/dev/kit-sheet.mjs` (crests + kits) and `kit-closeups.mjs` (3D chest), then Max scores the 32 on one sheet.
Mod logo packs still override everything (`Crest.tsx` already prefers a mod's logo).

---

## 3. The sample

Made with no downloads, no paid tools and no AI images. Scripts live in the session scratchpad (not committed): a
crest module, a face drawer, a sheet builder bundled with the repo's esbuild, and an offscreen, muted Electron capture.

- **Crests** (`build/faces-study/crests-sheet.png`): Pittsburgh Forgemen, Minnesota Woodsmen, Florida Tarpons, each
  drawn by hand from its `clubs.ts` description, next to today's crest at 128, 48, 24 and 16 px on light and dark,
  at centre ice, plus one colour. My read: all three read as real club marks at 128 and 48; at 16 px the Woodsmen and
  Tarpons hold, the Forgemen furnace turns into a gold block (its small LOD needs a simpler stack). The Forgemen rivers
  could read as crossed blades; a final pass would widen them into water. SVGs: `docs/faces-study/*.svg`.
- **Faces** (`build/faces-study/faces-sheet.png`): 12 procedural portraits across tones 0 to 7 and ages 18 to 61, two
  identities aged from 18 to 58/64, and today's `DrawnPlayer` busts and initials avatars. My read: a clear step up from
  a helmeted silhouette and initials, tone-true, and the ageing reads (lines, grey, receding hair, a bald head at 58).
  It is a clean vector look, not FM's photo faces; heads are a little samey in silhouette (one head template), and
  partly greyed short hair looks thin at 40. As a fallback and a first ship it is good enough; as the main look the
  pool is better.

---

## 4. Plan

| Step | What | Sessions | Needs from Max |
|---|---|---|---|
| F1 | Procedural faces in the game: port the sample drawer into `src/render2d/faces/`, `gen-<seed>` faceIds, `PlayerFace` / `CardPortrait` age prop, `skinTone` written with the face, sheet harness | 2 | nothing (no spend) |
| F2 | Pool plumbing: built-in face pack folder, age-stage lookup in `readFace`, `faces.json` index, `pickFace` with tone filter and recycling, staff and retiree reuse, save field, tests | 2 | nothing |
| F3 | Pilot: 24 identities × 4 ages with the chosen generator, contact sheet, Max scores look and ageing | 1 | D1, D2, D3, D4 (pilot budget under $10) |
| F4 | Full pool batch in chunks, quality gate per chunk, rejects regenerated, contact sheets kept outside the repo | 2 to 3 (mostly unattended) | D4 (full budget) |
| F5 | Docs: MODDING.md and WORKSHOP.md face pack stages; Steam survey wording | 0.5 | approve the survey line |
| C1 | 32 hand crests (full, small, mono), `crestArt` override, kit sheet and 3D chest checks | 3 to 4 | D6 first, then score the sheet |
| C2 | Centre-ice and press-backdrop uses of the mono crest | 0.5 | |

About 11 to 13 sessions in all. F1 and C1 need no approvals beyond D6 and can start now.

### Decisions and approvals for Max

- **D1 Generator.** (a) Gemini API with Nano Banana 2 on a new personal Google account and key (cheapest per image,
  best edits; never the KS work accounts), (b) the Magnific (Freepik) MCP already connected (no new account; check your
  plan is paid and accept Freepik's AI terms), or (c) local FLUX.1 [schnell] masters (free per image; needs your OK to
  download about 24 GB from Hugging Face, an HF account, and a GPU check) plus one of (a)/(b) for the ageing edits.
- **D2 Style.** Painted semi-realistic (my lean) or photo-style studio headshots.
- **D3 Licence acceptance.** Read and accept the chosen service's output terms (links in 1.4) and the Steam
  pre-generated AI disclosure for faces.
- **D4 Budget.** Pilot under $10; full pool about $550 (512 px) to $850 (1K), or the lean pool about $250 to $300.
- **D5 Pool size.** 2,400 identities × 4 ages (recommended) or 1,600 × 3 (lean).
- **D6 Club colours.** Keep the real clubs' exact colours, shift them, or ask an IP lawyer first.
- **D7 Crests.** Hand-drawn SVG for all 32 (recommended), and whether any hero marks later go to a paid artist.

## Local Qwen pilot (2026-12-20)

Run on the owner's RTX 5090 with ComfyUI 0.49 portable in `K:\facegen-lab` (outside the repo; nothing ships):
Qwen-Image-2512 fp8 for text-to-image, Qwen-Image-Edit-2511 fp8 for edits, both Apache-2.0. The model files were
checked against Hugging Face's published SHA-256. Driver: `K:\facegen-lab\scripts\comfy.py`; jobs in
`K:\facegen-lab\jobs\pilot1.json`; sheets in `build/faces-study/qwen-pilot1-*.png` (git-ignored).

- Portraits: about 45 s each at 40 steps. Believable, varied faces; consistent framing and kit.
  The "painted" prompts came out photographic: the style words need work, or a style LoRA.
- Ageing by edit (19 → 28 → 36): keeps the same face. 55-as-coach drifted in identity and turned illustrated;
  age in two steps from the 36 image instead.
- Crests: clean, readable concepts with a wordmark. They use real club colours, so D6 (colours) is still open.
- Next: a fixed style prompt for the D2 choice, a batch for the fictional DB (players, staff, newgens) at the
  game's portrait size, and crests in the chosen colours, all kept as dev-time art in `K:\facegen-lab`.

**Decided 2026-12-21 (Max): D2 = photographic portraits** ("those are perfect other than the aged up versions making them look less photoreal"). Ageing edits must stay photographic: the pilot prompts said "keep the painting style", which pulled the older faces toward illustration; age2 reruns them with photo wording and ages 55 in steps (36 -> 46 -> 55).

**Decided 2026-12-21 (Max): D6 = exact NHL colours; D7 = the emblem-with-name crest direction from the pilot; every club gets an interesting name and its own unique crest.**

## Built 2026-12-21: names, crests and portraits in the club's jersey

Overnight work on D6/D7 and Max's ask that portraits "dynamically" wear the jersey of the player's club.

- **Names.** Twelve clubs and eleven affiliates renamed, one line of reasoning each in `docs/CLUB-NAMES.md`. Old saves
  keep the names they started with (`src/main/clubRename.oldSave.test.ts`).
- **Colours (D6).** Checked against the clubs' published palettes: all 32 already used the exact NHL hex values
  except Calgary (now red `#D2001C`, gold `#FAAF19`) and the near-blacks (Boston, Los Angeles, Detroit's kit third),
  now stored as `0x0b0b0b`. Kit-only thirds that the real club no longer lists (Buffalo silver, Toronto silver, Tampa
  Bay and Detroit black) stay, because the alternate sweaters need a third colour.
- **Crests (D7).** One emblem-with-name crest per club, generated locally with Qwen-Image 2512 (Apache-2.0) on the
  owner's GPU from our own prompts (`K:\facegen-lab\jobs\make_crests1.py`), two candidates per club (rerolls for Florida and Tampa Bay, whose first tries read as a marlin and a hippo), the best picked
  by eye (Calgary: the model kept spelling "CHINOCKS", so its pick went through one Qwen-Image-Edit pass that fixed the word), cut out to transparency (`scripts/dev/faces/crest-cutout.py`), shipped at 256 and 64 px WebP in
  `src/render2d/clubArt/crests/` (see its README). `crestImages.ts` gives a club its image only when its identity's
  crest is the one the art was drawn for, so mod clubs and old-save clubs keep the procedural crest; `crestArt()`
  carries the image URL and every painter prefers it (UI SVG, jersey swatches, the 3D sweater chest via `drawCrest`,
  and centre ice / boards / video board through `clubLogoUrl` when no mod logo pack is installed).
- **Portraits in the club's jersey.** Built and proven on the 12 pilot portraits (demo sheet
  `build/portrait-jerseys/kit-portraits.png`, git-ignored, from `node scripts/dev/kit-sheet.mjs
  --out=build/portrait-jerseys --views=portraits`). Every portrait is generated in one plain navy base shirt;
  `scripts/dev/faces/shirt-mask.py` finds the shirt at generation time (navy over the grey backdrop, walked up through
  deep shadow, holes filled) and writes `<face>.mask.png` beside it: R shirt, G collar band, B shoulder band.
  `src/render2d/faces/jerseyTint.ts` repaints the shirt in a club's colours keeping the fabric's own light, and
  `src/renderer/components/JerseyPortrait.tsx` draws it on a canvas from the club's home kit (body, collar trim, and
  the yoke when the kit has one). Colours are props, so a trade re-renders the new club's sweater at once.

### How portraits ship (plan)

| | Decision |
|---|---|
| Generator | Local Qwen-Image 2512 + Qwen-Image-Edit 2511 (both Apache-2.0) on the owner's GPU; free per image. Prompts never name a real person, team or league. |
| Base shirt | One fixed prompt fragment for every portrait: a plain navy crew-neck training top, no logo, on a charcoal studio backdrop. The mask script is tuned to it; changing it means re-tuning `shirt-mask.py`. |
| Size | 256 x 256 WebP (quality ~85, about 12 to 20 KB) plus a 256 px mask PNG (about 2 to 4 KB). Lists draw it down to 40 px, cards and the profile at full size. |
| Count | The pool of section 1.5: 2,400 identities x 4 age stages (20, 28, 36, 55; the 55 stage aged in steps from 36) = 9,600 portraits, about 150 to 230 MB with masks. Lean option 1,600 x 3 = 4,800, about 80 to 115 MB. |
| Throughput | About 45 s per portrait and about 5 min per ageing edit when the GPU is free: the full pool is several unattended nights, in chunks, each chunk gated by a contact sheet and the mask check (shirt 15 to 35 % of the frame, a collar band present), rejects regenerated. |
| Layout | `resources/mods/dhm-faces/faces/<id>.a<age>.webp` + `<id>.a<age>.mask.png` + `faces.json` (tone, hair, stages), section 1.5. |
| Runtime | `readFace(faceId, age)` also returns the mask URL when one sits beside the face; `PlayerFace` and `CardPortrait` take the player's current club (palette + home kit) and draw `JerseyPortrait` when a mask exists, the plain image otherwise (mod facepacks of real players have no mask and keep their photo as is). |
| Newgens | Draft classes, youth intake and outside staff hires take a pool identity by skin tone (`pickFace`, section 1.5); a player with no club (free agent, retired) wears the base shirt untinted; staff wear the same shirt tinted in their club's colours. Overflow uses the procedural fallback face. |
| Not yet built | The faces themselves. The folder, who gets which face and the age stages are built, see "Built 2026-12-23". |

## Built 2026-12-21 (second pass): a sweater per club, portraits wired in, farm crests

- **A sweater per club.** `KitSpec` gained an optional `pattern` (chest band, sash, chevron, crossed belts, side panels,
  pinstripes, blanket stripes, rays, raglan and check sleeves) and `hemShape` (wave, ridge, zigzag, arch, vee, slant,
  skyline, scallops), chosen per club in `src/data/clubs.ts` to suit it: Toronto's crossed belts, New York's skyline,
  Minnesota's buffalo check, Vancouver's ridge, Vegas's rays. `src/render2d/clubArt/pattern.ts` turns them into flat
  shapes once, and the 2D swatch, the procedural 3D sweater, the owner skater's sweater and the portraits all paint
  those. No two home layouts match with the colours left out, and back numbers sit on plain cloth
  (`pattern.test.ts`). Crests are bigger and carry a stitched edge on dark cloth.
- **Portraits follow the player.** A face with `faces/<id>.mask.png` beside it is drawn in the home sweater of the club
  he plays for today: `mods:faceMask` finds the mask, `getFaceClubs` on the worker says who is where, and
  `FaceClubs.tsx` joins them, so all `PlayerFace` call sites, the match graphics and the cards follow with no change of
  their own. The list is asked for only once a masked portrait is on screen, and again whenever the career moves on. A
  card keeps the club printed on it. No mask (every real-photo pack): the photo as it is. No club, or a club without
  colours here: the plain base shirt. No face: the old initials circle or drawn player.
- **Farm crests.** All 32 affiliates have their own emblem (`farmEmblems.ts`, drawn in code), a ribbon with the name at
  full size, a note, and home and away sweaters on the parent's colours (`src/data/affiliates.ts`). Careers already
  under way get them by club name, and today's sweaters too (`liveIdentity.ts`); renamed and mod clubs keep their own.
- **Sheets.** `node scripts/dev/kit-sheet.mjs --views=sheet,farm`; portraits as above; the trade in the real app with
  `faceSnapSaves.harness.test.ts` + `scripts/dev/face-snap.mjs`; 3D with `scripts/dev/kit-closeups.mjs`.
- **Left.** Goalies in 3D still wear the sheet's baked sweater design in club colours, and all owner skaters wear white
  helmets. Staff portraits stay in the base shirt. **Utah's colours are unverified**: nothing in the repo gives a source for `#6CACE4` or the near-black
  (the paragraph on D6 above should be read as 31 of 32). Check them against the club's published palette.

## Built 2026-12-23: the plumbing for made-up men's portraits

- **The pack.** `faces.json` names every identity (`dhm-0001`...) with its skin tone, hair class and age stages (20, 28,
  36, 55); beside it `faces/<id>.a<age>.webp` at 256 px and `faces/<id>.a<age>.mask.png`, and the same men in `large/` at 640 px (mask
  `.mask.webp`, 512 px) for cards and anything drawn over 256 real pixels: a 330 px card shows him 620 px wide on a 2x screen. It lives outside this public repo in
  `K:/facegen-lab/export` (`FACE_LAB` moves the lab, `HOCKEY_FACES_ART` points at any pack). The packager copies it to
  `resources/art/faces`, and `check-package.mjs` fails a build in which a promised picture or mask is missing.
  `src/main/facesArt.ts` finds it. Without a pack the game looks as before.
- **Mods first.** `readPortrait` in `src/main/mods.ts` asks every mod before the built-in pack, and the picture and its mask
  always come from the same pack.
- **Who gets which face.** `src/engine/career/faceDesk.ts` hands faces to made-up players, newgens and staff only; a real
  player in a mod never gets one. One living man per face in the whole league, so no two on a club or in a scene can
  share (true until 2026-12-27: see "Always a face" below). The GM's own club is served first, then the league by ability. Skin tone is written with the face, so the 3D
  player matches. The match is by tone, and Nordic and Baltic men lean to fair hair.
- **Ageing.** `faceStage` in `src/domain/facePool.ts` moves a man to the next picture two years before its age.
- **After retirement** a face rests 8 seasons, or 3 when the pool is dry. A player who goes behind the bench keeps his.
- **Saves.** `faceId` and `skinTone` on the player as before, `born` on staff and `staffFaces` on the snapshot, all optional.
- **Making them.** `scripts/faces/make-pool.py` (its header has the commands) generates unattended, stops and continues, and
  keeps every full-size original with its prompt, seed and settings in `K:/facegen-lab/pool`. `cast.py` decides who
  each man is, `pack.py` makes the contact sheets, checks the masks, measures the skin tone and exports.
- **Proof.** `src/engine/career/facePoolSaves.harness.test.ts` writes the saves, `scripts/dev/face-pool-snap.mjs` takes the
  pictures and times the roster screen.

### The recipe and the size of the pool (worked out on paper 2026-12-23, nothing below has been run)

**Decided by Max: scars and broken noses are rare, and never a fresh wound.** `cast.py` gives each to 1 man in 100 (55 of
2,400 have either), always small and long healed; wounds are in everyone's negative prompt, scars in that of all the others.

What was measured: 45 s for a 1024 px picture at 40 steps with the negative prompt (80 passes, 0.56 s each), and 118 to
154 s for an edit at the same settings (1.5 to 1.9 s a pass, because the reference counts as a second picture).

| | `full` | `light` (default) |
|---|---|---|
| Size (the game shows 256 px) | 1024 | 768; the reference also at 768, the stock node would blow it up to 1024 |
| Steps, first picture / age | 24 / 20 | 20 / 16 |
| Negative prompt | every step | first half only, which saves a quarter of the passes |
| Edits a man | 4 (20, 36, 46 on the way, 55), two references for the old ones | 3 (20 and 36 from 28, 55 from 36), one reference |
| Estimate a man | about 340 s | about 80 s |

- No distilled or Lightning variant is in the lab, and none is downloaded without Max's yes. A 4 or 8 step LoRA would be the
  next big saving.
- Test on 4 to 6 men before any batch: `light` against `full`, looking at skin (few steps go waxy) and at 55 (the pilot
  drifted when it jumped too far; if it does again, put 46 back for about 22 s a man).

A smaller pool never makes twins, because one living man holds a face; it leaves men without one. Opening day, seed 7:

| Pool | Without a face: NHL (736) | Farm (640) | Staff (307) | `light` | `full` |
|---|---|---|---|---|---|
| 800 | 21 | 617 | 245 | 18 h | 76 h |
| 1,200 | 0 | 485 | 23 | 27 h | 113 h |
| 1,600 | 0 | 152 | 0 | 36 h | 151 h |
| 2,000 | 0 | 0 | 0 | 44 h | 189 h |
| 2,400 | 0 | 0 | 0 | 53 h | 227 h |

Add about 15 % for rejects. Proposal: make 1,200 first and go on to 1,600 or 2,000 later; men keep their numbers, so a pool
only ever grows. Later seasons are not measured: a full pool frees faces only as men retire, so with 1,200 a newgen can
stand without one for some years.

**Skin tone.** `pack.py` measured the shine on dark skin and read it too light. It now takes the skin without hair, shade or
shine and has its own steps for the studio light, set by eye on the 16 portraits at hand; 13 match that reading and 3 are one tone
off. Tone 7 has no picture yet, so its step is a guess. Export lists every man more than one tone from his cast.

**Stopping.** On 2026-12-23 a run killed in the middle of a picture left a dead ComfyUI that held the GPU. The script now
interrupts, waits until it is idle, unloads and only then ends it; it never kills a leftover, and refuses to start beside one.

## One face in both: how the 3D man gets the face on his portrait (plan, 2026-12-27; pilot of eight, nothing proven yet)

**Route: his shape bent into the bought head, his colouring as a light-free picture laid over the front of it, his hair grown by
the shader.** The two pure routes lose. A photo projected as it is carries the studio's light with it: bright nose, dark
jaw, painted catchlights, which fight the arena lamps. Simple traits alone (tone, beard, hair colour) react well to light but
give a cousin, not the man.

1. **Pictures.** From his portrait the local editor makes a flat front view with shadowless light and cropped hair, a
   three-quarter and a side view (`make-pool.py fronts`). A view that is not plainly the same man is thrown away.
2. **Shape.** `landmarks.py` measures 468 points on the front view; the side view gives the depth of nose, brow and chin, which one
   picture cannot. About 70 of the points have their place on the bought head, set **by hand** on its own unwrap (no AI tool ever
   sees that head). The head is bent to them smoothly, and the bend fades out before the ears' backs, the skull and the neck, so
   helmet, strap and collar still fit. Eyeballs move and grow with their lids. A full beard also stands off the jaw.
   The mesh has 523 points in the face, 7 mm apart at eyes, nose and mouth: enough for the form, not for wrinkles.
3. **Colour.** The front view goes onto the bent head by our own script. The light left in it is worked out from the head's own
   slopes and divided away; what stays is brows, lashes, lips, beard, freckles, blemishes. It covers the face only and runs out
   into his plain skin tone well inside the hairline and before the ears, so no seam falls where a lamp can find it.
   Whites and iris are not taken from the photo: the real eyeballs stay, with his iris colour.
4. **Light.** Pores, shine, sweat and warm edges stay the game's own shader work, so the face answers every lamp.
5. **Hair** without a helmet: the scalp hair of the old-time look (`classic/oldGear.ts`), with his colour, hairline and length.

**What goes wrong with projecting, and the answer:** baked light (flat light asked for, the rest divided out, then a lamp turned
round him as the test); eyes (own eyeballs); ears and jaw sides stretched (the picture stops before them); nostrils and lip line
shifted (points on both edges); visor (it covers brow to nose tip, so jaw, beard and mouth carry the likeness in play).

**Cost.** One small table of bends for all men on the ice, read in the vertex shader for the head's points only, and one
512 px picture a man (about 1.4 MB on the card with its small copies, 55 MB for 40 men). No new draw call. Beyond the distance at which a
face is a few pixels the plain tone does. To be measured with `man-cost.mjs` against the same men without faces.

**Licence.** The bends are differences measured on the bought head and the colour pictures lie on its unwrap, so both are treated as
made from it: git-ignored, and shipped only inside the sealed pack. The generator only ever sees its own pictures.

**Men of a real-roster mod** keep their own photo in the menus. It is never given to a generator and never goes on the 3D head. The
man on the ice is the general head with plain traits: skin tone (`skin-tones.json`), hair colour, hair kind and beard
(`looks.json`, words read off the mod's pictures by `scripts/modding/read-looks.mjs` or written by hand; no face shape is read or
kept), and his build from height and weight. That is no likeness of a
real person, and none is claimed. Missing traits: chosen by id, the same man for good.

**The eight** are in `cast.py` (`PILOT`): ages 19 to 38, tones 0 to 7, four with beard or moustache and two with stubble, a goalie, lean to very big. Run `make-pool.py run --pilot`, then
`fronts --who p1,p2,p3,p4,p5,p6,p7,p8`. The full pool waits until Max likes them.

## The pilot's result and what the game does now (2026-12-27)

**Shape: Google GNM.** GNM's small reader finds 729 points on a man's portrait and side view (`read_gnm.py`), GNM's identity is fitted
to them, and its difference from GNM's own mean head is laid on ours by our own arithmetic (`shape.py`). That gave a more natural shape
than bending our head straight to the points. MediaPipe's 468 points (`landmarks.py`) place his colouring. `gnm_marks.json` says which of
GNM's points each hand-set mark is. The bought head never went into any model. The scripts moved here on 2026-12-28 and
give the approved pilot heads again to the last bit (three of the eight compared).

**The order for the pool**: `make-pool.py run`, `check` (and `reject`, never while a run is going), `fronts --views side`, `heads`, `export`, then a build.
`heads` needs no graphics card, about 35 s a man at low priority on a busy PC. A smile in a portrait leaves dark folds on the 3D
face; the pool's prompts keep mouths at rest.

**A head for each age (2026-12-29).**
- *Bone* is read where no beard hides it: from 28, or from 20 when the picture at 28 is bearded (`bone_age`). So a side view at 20 is
  needed for those men (`fronts --who 8:20,14:28`), and `heads` leaves a man out until it is there. The beard is a layer on top, only at
  the ages that have one; the pack holds the shape at 28 and the small differences of the other ages (`<id>.a<age>.shape.gz`).
- *The picture decides, not the words it was made from*: beard (`bearded.py`), bald crown (`bare_top`), hair colour (from the
  sides). On the two darkest tones a hollow cheek is as dark as a beard; only hair has grain (`grain`, `chin_hair`). A dark bald crown is told from hair by its warmth. Bare skin is never let greener than his own.
- *The measure* (`measure.py`, run by `heads`): jaw, chin and mouth against the portrait at the ages without a beard, and the throat
  under the chin against the side view (`throat.py`), which the fit does not use. Men over the limit are in `pool/heads/held.json`, and
  `export` ships their portraits without a head. It sees wrong shapes, not wrong paint: look at a sheet of every batch.
- *Hair kind and colour* are words and numbers in `<id>.a<age>.head.json`; new hair shapes need no new fit.

**Before anything made with GNM ships** (its `LICENSE` read 2026-12-27; not legal advice):
- The model and code are Apache-2.0. Put the full licence text and a line such as "Head shapes made with GNM (Google), Apache License 2.0,
  modified" in the game's third-party notices, and say that the shapes were changed. There is no NOTICE file to carry along.
- The same file also holds an MIT notice (Copyright (c) 2022 Salvador Medina) for the tongue meshes. We use no tongue, but
  take the whole file over and the question never comes up.
- No Google name or mark in the store text beyond that credit. `scripts/release/notices.mjs` lists npm packages only, so this
  entry is written there by hand, with GNM's whole licence file from `scripts/release/licences/`. **Done 2026-12-28.**
- The 3D heads are measured on the bought head, so they ship **sealed** like the skater (done 2026-12-28): `sealHeads.ts` makes
  one `<id>.head` a man in every build, `facesArt.ts` opens only the ones it needs, and `check-package.mjs` fails a package with a loose or open one.

**Hair** (`src/render3d/manHair.ts`): six kinds (shaved, buzz, short, curly, medium, long) in thin layers grown from the man's own
scalp, picked by his portrait's hair, with the hairline measured on the portrait. Mouths are at rest in every new prompt.

**Skin** is taken down to what skin can reflect (`manFace.ts`): the studio made it up to 0.9 bright and the rink's lamps turned fair men white.

**In the app.** `WatchedGame.playerHeads` (also in clips and saved replays) names each made-up man's head and age, `lib/heads.ts` asks the
main process, `facesArt.ts` reads `heads/<id>.shape.gz`, `<id>.a<age>.webp`, `<id>.json`. About 96 KB a man on top of 153 KB of
portraits (measured on 165 men, 123 KB of it the large pictures), so 1,200 men are about 300 MB and 2,000 about 510 MB; portraits alone 188 and 313 MB. No head in the pack: the general head in his own tone.
`scripts/dev/face-3d-snap.mjs` photographs it in the real app. **Judge faces there or with `man-faces.mjs` in the `tvBroadcast` look**, the only
one the game offers: the harness once used another, and a shader fault that took every skater's head off went unseen.

### Always a face

The fictional world has about 10,600 made-up men and 530 staff, so no pool gives each his own. `faceDesk.ts`:
1. A free face, NHL and farm first, then drafted and draft-eligible men, then the rest.
2. Retired men's faces after 8 seasons, or 3, or 1 when the pool is short. Hall of Famers, retired numbers and long careers keep theirs.
3. Else he shares one. Never with a man of the same club if any other will do, then not with the GM's men, not two who may
   both reach the NHL, not two of one draft class, and near his own skin tone. The second man is `dhm-0423a`, the next `b`; every other one
   has the picture mirrored (not in 3D).

A man keeps his face, with one exception (2026-12-27). Men who share from far away can meet later, through a draft, a signing, a call-up or a
trade. `partTwins` then gives the one fewer people know another face, **once in his life**, and looks for one that nobody who matters wears.
Two may not look alike when they are at one club, when both matter (in the NHL, or a farm hand or drafted man likely to get there), or when
they are in one draft class and neither is far down the list.

He keeps it when the GM knows him: on his club or in his system, his page opened, his game or clip watched, scouted, listed, on a card, in
the news or the feed, a Hall of Famer or long career. If both are fixed they stay alike. Who was seen and who was changed is saved
(`faceMemory`, optional). `faceSeasons.harness.test.ts` measures it, with a GM who opens four players' pages a day:

18 seasons, a pool of 2,000, counted at each new season and draft day (2026-12-27):

| | Fictional world | Real-roster mod |
|---|---|---|
| Made-up men | 10,350 to 11,040 | 3, growing to 10,750 |
| Without a face | 0 at every count | 0 at every count |
| Most men to one face | 9 | 9 |
| Lookalike pairs at one NHL club | 0 at most counts, 1 or 2 at four | 0 at most counts, 1 or 2 at four |
| Lookalike pairs in the whole NHL | 0 to 12 until 2035, then 19 to 44; 38 at the end | 0 or 1 until 2040, then 4 to 31; 31 at the end |
| Pairs in one coming draft | 0 | 1 at two counts, else 0 |
| Men given another face | 3,403 | 1,708 |

**Not good enough yet across the NHL.** Most pairs that stay are men who are both fixed (page opened, or changed once already). In some, one could
still change by the rule and did not; the likely reason, not checked, is that no face near his tone was free of men who matter.

**Tried and dropped (2026-12-28):** keeping three faces in five for men who matter, with the one change on the day a man first matters. It gave
25 NHL pairs by 2031, where the rule above had 4. In most pairs left over, one man had used up his one change, so changing early makes it worse.

Also tried and dropped (18 seasons in both worlds): letting a man change again as long as the GM has never seen him. Fictional world: 45 NHL pairs at the
end against 38; mod: 25 against 31; no clear gain. Both rules end with men the GM knows, whose faces are fixed. A larger pool is the next step, not another rule.

The hair (`manHair.ts`) is drawn only in the scenes after a game, so a game pays nothing for it. `hair-cost.mjs` measures those scenes:
on an RTX 5090, 0.3 to 0.7 ms of graphics a frame (median of three scenes, busy PC). Men in helmets have since been given only the hair that
shows, a third fewer triangles in the one scene compared; the time after that is not measured cleanly yet.

