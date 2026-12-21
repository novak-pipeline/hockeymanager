# Club crest art

One crest per default-league club (`src/data/clubs.ts`), named by the club's abbreviation in lower case:
`<abbr>-256.webp` (full) and `<abbr>-64.webp` (badges under 40 px). Transparent, square, the crest centred.

- **Made with:** Qwen-Image 2512 (Apache-2.0), run locally through ComfyUI on the owner's PC, from our own prompts
  (one per club, written from the club's crest brief in `clubs.ts`; job file `K:\facegen-lab\jobs\make_crests1.py`,
  outside the repo). Two candidates per club; the best picked by eye for readability and for looking like no real
  club's mark. No prompt names a real team, league or logo.
- **Post-processing:** `scripts/dev/faces/crest-cutout.py` (white background flood-filled to transparency, edge
  un-matted, squared, resized).
- **Used by:** `src/render2d/clubArt/crestImages.ts`. A club gets its image only while its identity's crest is the
  one the art was drawn for; mod clubs and clubs in saves from before a rename keep the procedural crest.
- To replace one: generate, cut out with the script under the same stem, check it on the crest sheet
  (`node scripts/dev/kit-sheet.mjs --views=crests`) at 64 and 24 px on dark and light.
