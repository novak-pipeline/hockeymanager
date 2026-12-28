/**
 * Club identity spec: colours, character, crest and the three kits of a club, as
 * plain DATA. The fictional default league authors one per franchise
 * (src/data/clubs.ts); mods may supply their own. Optional on `Team` — absent
 * means the renderers fall back to today's one-colour kit from `Team.colors`.
 *
 * Renderer contract (2D/3D kits and crests read this; the sim never does):
 *  - Colours are referenced by ROLE (`KitColour`), resolved against the club's
 *    `Team.colors` (primary / secondary / tertiary) plus fixed white and black.
 *    `'base'` inside a stripe list means "the kit's own body colour" (a gap).
 *  - Stripe lists run from the OUTER edge inward: hem bands from the bottom
 *    edge upward, sleeve bands from the cuff toward the elbow, sock bands from
 *    the top of the sock downward. Widths are centimetres on a real sweater
 *    (a typical hem stripe is 3–8 cm); scale them to the mesh.
 *  - Empty stripe list = plain.
 */

/** A colour slot on a kit. `base` = the kit's body colour (used for gaps). */
export type KitRole = 'primary' | 'secondary' | 'tertiary' | 'white' | 'black' | 'base'
/** A slot, or a colour of its own as "#rrggbb" (uniforms made by players and modders, domain/uniform.ts). */
export type KitColour = KitRole | `#${string}`

export interface StripeBand {
  colour: KitColour
  /** Band width in centimetres. */
  width: number
}

export type ShoulderStyle =
  /** Plain body, no shoulder treatment. */
  | 'none'
  /** A solid yoke across the chest/shoulders down to a straight line. */
  | 'yoke'
  /** Contrast-coloured shoulders and top of the sleeves only. */
  | 'contrastShoulders'
  /** A pointed cape yoke that dips to a V at front and back. */
  | 'capeYoke'

export type CollarStyle = 'crew' | 'vNeck' | 'laceUp' | 'crossover' | 'vNeckInsert'

export type NumberFont =
  /** Square athletic block (the classic). */
  | 'block'
  /** Collegiate serif. */
  | 'serif'
  /** Soft rounded corners. */
  | 'rounded'
  /** Angular, chamfered modern athletic. */
  | 'angular'
  /** Condensed, tall and narrow. */
  | 'condensed'

/**
 * What a sweater carries besides stripes: the one thing that names the club from the far side of the rink.
 * Chest patterns (band, sash, cross belts, rays) sit on the front only, so the number on the back stays clear.
 */
export type SweaterPattern =
  /** A broad band across the chest, edged in the trim colour. */
  | 'chestBand'
  /** A diagonal sash from one shoulder to the other hip. */
  | 'sash'
  /** A broad V from the shoulders to under the crest. */
  | 'chevron'
  /** A soldier's crossed belts. */
  | 'crossBelts'
  /** Contrast panels down both flanks. */
  | 'sidePanels'
  /** Fine vertical lines all round. */
  | 'pinstripes'
  /** Even bands from hem to collar (a point blanket). */
  | 'blanket'
  /** Thin beams of light fanning out from behind the crest. */
  | 'rays'
  /** Contrast sleeves cut to the collar. */
  | 'raglan'
  /** Checked flannel sleeves. */
  | 'checkSleeves'
  /* The uniform editor's further patterns (Max, 2026-12-27: "different patterns"). */
  /** Two narrow bands, over and under the crest. */
  | 'twinBands'
  /** A chest band with a saw-tooth edge. */
  | 'jaggedBand'
  /** One broad stripe from collar to hem. */
  | 'centreStripe'
  /** Two halves, two colours. */
  | 'halves'
  /** Four quarters, two colours. */
  | 'quarters'
  /** Split from shoulder to hip. */
  | 'diagonal'
  /** Broad vertical stripes. */
  | 'bars'
  /** Fine lines round the body. */
  | 'hoops'
  /** The hem's colour fading into the body. */
  | 'fade'
  /** Three slanted strokes under the crest. */
  | 'slashes'
  /** Splinters rising from the hem. */
  | 'shards'
  /** Claw marks from both flanks. */
  | 'claws'
  /** A bolt from shoulder to hip. */
  | 'bolt'
  /** A cross set off the middle, like a northern flag. */
  | 'cross'
  /** A row of diamonds across the chest. */
  | 'diamonds'
  /** A checked belt over the hem. */
  | 'checker'
  /** Stars scattered over the hem. */
  | 'stars'
  /** Camouflage. */
  | 'camo'

/** The line the hem stripes follow round the sweater. */
export type HemShape =
  | 'straight' | 'wave' | 'peaks' | 'zigzag' | 'arch' | 'vee' | 'slant' | 'steps' | 'scallops'

export interface KitSpec {
  /** Body colour of the sweater. */
  base: KitColour
  hem: StripeBand[]
  /** Line the hem stripes follow; absent = straight. */
  hemShape?: HemShape
  /** The club's sweater pattern, `trim` its edging; absent = stripes only. */
  pattern?: { style: SweaterPattern; colour: KitColour; trim?: KitColour }
  sleeve: StripeBand[]
  shoulders: { style: ShoulderStyle; colour?: KitColour }
  collar: { style: CollarStyle; colour: KitColour }
  socks: { base: KitColour; stripes: StripeBand[] }
  numbers: { font: NumberFont; fill: KitColour; outline?: KitColour }
  pants: KitColour
  helmet: KitColour
  /** The helmet colour was chosen for this sweater, so it is worn with a white one too (else white goes with white). */
  helmetOwn?: true
  /* What a made uniform may set besides (domain/uniform.ts); absent = as the game has always dressed them. */
  /** The band at the very edge of the sleeve. */
  cuffs?: KitColour
  gloves?: KitColour
  /** The name bar's own letters; absent = the block face in the number's colours. */
  name?: { font?: NumberFont; fill?: KitColour; outline?: KitColour }
  /** What is sewn on the shoulders: the club's crest (absent), nothing, or a picture (an id in customUniforms.ts). */
  patch?: 'crest' | 'none' | `image:${string}`
  /** A painted sheet laid over the whole outfit (an id in customUniforms.ts). */
  sheet?: string
}

/** How the third (alternate) sweater departs from the home look. */
export type AlternateConcept =
  /** Vintage/heritage throwback: cream or secondary body, lace-up, serif. */
  | 'heritage'
  /** A black alternate. */
  | 'black'
  /** Home kit with primary and secondary swapped. */
  | 'colourSwap'
  /** A tertiary-colour third jersey. */
  | 'third'

export type CrestShape =
  | 'shield' | 'roundel' | 'diamond' | 'pennant' | 'hexagon' | 'oval' | 'wordmark' | 'triangle' | 'banner'

export interface CrestSpec {
  shape: CrestShape
  /** Short motif key, e.g. "crossed pick and miner's lamp". */
  motif: string
  /** Fill order: field, charge, outline. */
  colours: KitColour[]
  /** One-sentence description for an artist or a procedural crest. */
  description: string
  /** The name lettered on the crest (else the abbreviation). */
  name?: string
}

export type ClubCharacter =
  | 'heritage' | 'industrial' | 'coastal' | 'mountain' | 'prairie' | 'northern'
  | 'capital' | 'desert' | 'expansion' | 'lakeside' | 'river' | 'forest' | 'railway'

export interface ClubIdentity {
  character: ClubCharacter
  /** What the nickname refers to and the club's character, true to its city. */
  note: string
  /** Founding year (fictional history; display only). */
  founded: number
  crest: CrestSpec
  kits: { home: KitSpec; away: KitSpec; alternate: KitSpec }
  alternateConcept: AlternateConcept
}
