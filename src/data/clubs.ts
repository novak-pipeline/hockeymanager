/**
 * The 32 fictional clubs of the default league (Continental Hockey League).
 * Owner direction 2026-12-20: each club takes the PLACE NAME and colours of one
 * real NHL club, sits in that club's conference/division, but carries an
 * original nickname, crest and kit design (never the real nickname, a variant
 * or pun on it, or any real logo/crest motif). Clubs whose real palettes are
 * near-identical are told apart by their jersey patterns. Pure black is stored
 * as 0x0b0b0b: a 0 colour reads as "unset" to `colors.primary || fallback`. Each also has an
 * AHL-style affiliate (fictional town) and a full identity (character note,
 * crest, home/away/alternate kit specs). Pure data, never drawn from the Rng.
 */
import type {
  AlternateConcept,
  ClubCharacter,
  ClubIdentity,
  CollarStyle,
  CrestShape,
  HemShape,
  KitColour,
  KitSpec,
  NumberFont,
  ShoulderStyle,
  StripeBand,
  SweaterPattern
} from '@domain'
import { AFFILIATE_ART } from './affiliates'

export interface AffiliateName {
  city: string
  nickname: string
  abbreviation: string
  /** Its own crest and sweaters on the parent's colours (affiliates.ts). */
  identity?: ClubIdentity
}

export interface CityName {
  city: string
  nickname: string
  abbreviation: string
  /** Jersey colors, 0xRRGGBB. Static per franchise — never drawn from the Rng. */
  primary: number
  secondary: number
  tertiary?: number
  /** Division slot in the 32-club NHL-shape layout: 0 Atlantic, 1 Metro (Eastern), 2 Central, 3 Pacific (Western). */
  division?: 0 | 1 | 2 | 3
  /** Minor-league affiliate. */
  affiliate?: AffiliateName
  identity?: ClubIdentity
}

/* ── kit builder ──────────────────────────────────────────────────────────── */

const COLOUR_CODE: Record<string, KitColour> = {
  p: 'primary', s: 'secondary', t: 'tertiary', w: 'white', k: 'black', b: 'base'
}

/** "s4 b1 w2" → bands (colour code + width in cm), outer edge first. */
function bands(dsl: string): StripeBand[] {
  if (!dsl.trim()) return []
  return dsl.trim().split(/\s+/).map((tok) => {
    const colour = COLOUR_CODE[tok[0]!]
    const width = Number(tok.slice(1))
    if (!colour || !(width > 0)) throw new Error(`bad stripe token "${tok}"`)
    return { colour, width }
  })
}

type ColourMap = Partial<Record<KitColour, KitColour>>
const remap = (b: StripeBand[], m: ColourMap): StripeBand[] => b.map((x) => ({ colour: m[x.colour] ?? x.colour, width: x.width }))
const rc = (c: KitColour, m: ColourMap): KitColour => m[c] ?? c

interface Look {
  /** Hem / sleeve / sock stripes as seen on the HOME kit. */
  hem: string
  sleeve: string
  socks: string
  /** Line the hem stripes follow. */
  hemShape?: HemShape
  /** The sweater's own pattern: style, colour, edging. */
  pattern?: [SweaterPattern, KitColour, KitColour?]
  shoulders: ShoulderStyle
  shoulderColour?: KitColour
  collar: CollarStyle
  font: NumberFont
  /** Home number fill (default secondary) and outline. */
  numberFill?: KitColour
  outline?: KitColour
  pants?: KitColour
  helmet?: KitColour
  alt: AlternateConcept
  /** Body colour of a heritage alternate (default tertiary). */
  heritageBase?: KitColour
}

function buildKits(l: Look, pal: Palette): ClubIdentity['kits'] {
  const lightSecondary = luminance(pal.secondary) > 0.85
  const home: KitSpec = {
    base: 'primary',
    hem: bands(l.hem),
    ...(l.hemShape ? { hemShape: l.hemShape } : {}),
    ...(l.pattern ? { pattern: { style: l.pattern[0], colour: l.pattern[1], ...(l.pattern[2] ? { trim: l.pattern[2] } : {}) } } : {}),
    sleeve: bands(l.sleeve),
    shoulders: l.shoulders === 'none' ? { style: 'none' } : { style: l.shoulders, colour: l.shoulderColour ?? 'secondary' },
    collar: { style: l.collar, colour: l.shoulderColour ?? 'secondary' },
    socks: { base: 'primary', stripes: bands(l.socks) },
    numbers: { font: l.font, fill: l.numberFill ?? 'secondary', ...(l.outline ? { outline: l.outline } : {}) },
    pants: l.pants ?? 'primary',
    helmet: l.helmet ?? 'primary'
  }
  // Away: white body; anything white on the home kit becomes the primary.
  // A white secondary (a blue-and-white club) would vanish on white too.
  const away = withMap(home, lightSecondary ? { white: 'primary', secondary: 'primary' } : { white: 'primary' }, 'white', 'primary', lightSecondary ? 'tertiary' : 'secondary')
  let alternate: KitSpec
  switch (l.alt) {
    case 'black':
      alternate = withMap(home, {}, 'black', 'primary', 'white')
      break
    case 'colourSwap':
      alternate = withMap(home, { secondary: 'primary' }, 'secondary', 'primary', 'white')
      break
    case 'third':
      alternate = withMap(home, { tertiary: 'primary' }, 'tertiary', 'primary', 'white')
      break
    case 'heritage': {
      const base = l.heritageBase ?? 'tertiary'
      // Vintage: wide classic bands in the primary, lace-up collar, serif numbers.
      alternate = {
        base,
        hem: bands('p6 b2 p6'),
        sleeve: bands('p6 b2 p6'),
        shoulders: { style: 'none' },
        collar: { style: 'laceUp', colour: 'primary' },
        socks: { base, stripes: bands('p5 b2 p5') },
        numbers: { font: 'serif', fill: 'primary' },
        pants: 'primary',
        helmet: 'primary'
      }
      break
    }
  }
  return { home: legible(home, pal), away: legible(away, pal), alternate: legible(alternate, pal) }
}

interface Palette { primary: number; secondary: number; tertiary: number }

const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
/** "Redmean" weighted RGB distance — a cheap perceptual colour difference. */
export function colourDistance(a: number, b: number): number {
  const [r1, g1, b1] = rgbOf(a), [r2, g2, b2] = rgbOf(b)
  const rm = (r1 + r2) / 2
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2)
}
const hexOf = (role: KitColour, base: KitColour, pal: Palette): number => {
  const r = role === 'base' ? base : role
  return r === 'primary' ? pal.primary : r === 'secondary' ? pal.secondary : r === 'tertiary' ? pal.tertiary : r === 'white' ? 0xffffff : 0x000000
}
/** Below this colour distance a stripe or number would not read on the body. */
const LEGIBLE = 60

/**
 * Real palettes put some colours on top of near-identical bodies (white trim on
 * a white away, a black number on a black alternate). Swap any trim that would
 * not show for the first role that does, so every kit reads.
 */
function legible(k: KitSpec, pal: Palette): KitSpec {
  const body = hexOf(k.base, k.base, pal)
  const ok = (c: KitColour): boolean => c === 'base' || colourDistance(hexOf(c, k.base, pal), body) >= LEGIBLE
  const fix = (c: KitColour): KitColour =>
    ok(c) ? c : (['primary', 'secondary', 'tertiary', 'black', 'white'] as KitColour[]).find((x) => x !== k.base && ok(x))!
  const fb = (b: StripeBand[]): StripeBand[] => b.map((x) => ({ colour: fix(x.colour), width: x.width }))
  return {
    ...k,
    hem: fb(k.hem),
    ...(k.pattern ? { pattern: { style: k.pattern.style, colour: fix(k.pattern.colour), ...(k.pattern.trim ? { trim: fix(k.pattern.trim) } : {}) } } : {}),
    sleeve: fb(k.sleeve),
    shoulders: k.shoulders.colour ? { style: k.shoulders.style, colour: fix(k.shoulders.colour) } : k.shoulders,
    collar: { style: k.collar.style, colour: fix(k.collar.colour) },
    socks: { base: k.socks.base, stripes: fb(k.socks.stripes) },
    numbers: { ...k.numbers, fill: fix(k.numbers.fill), ...(k.numbers.outline ? { outline: fix(k.numbers.outline) } : {}) }
  }
}

/** Re-colour a kit onto a new body colour. */
function withMap(k: KitSpec, m: ColourMap, base: KitColour, fill: KitColour, outline: KitColour): KitSpec {
  // Stripes that matched the new body would vanish; the old body colour takes their place.
  const mm: ColourMap = { ...m, [base]: m[base] ?? (k.base === base ? base : k.base) }
  if (base === 'white' && m.white === undefined) mm.white = 'primary'
  const sh = k.shoulders.colour ? { style: k.shoulders.style, colour: rc(k.shoulders.colour, mm) } : { style: k.shoulders.style }
  return {
    base,
    hem: remap(k.hem, mm),
    ...(k.hemShape ? { hemShape: k.hemShape } : {}),
    ...(k.pattern ? { pattern: { style: k.pattern.style, colour: rc(k.pattern.colour, mm), ...(k.pattern.trim ? { trim: rc(k.pattern.trim, mm) } : {}) } } : {}),
    sleeve: remap(k.sleeve, mm),
    shoulders: sh,
    collar: { style: k.collar.style, colour: rc(k.collar.colour, mm) },
    socks: { base, stripes: remap(k.socks.stripes, mm) },
    numbers: { font: k.numbers.font, fill, outline },
    pants: k.pants,
    helmet: base === 'white' ? k.helmet : base
  }
}

interface ClubDef {
  city: string
  nickname: string
  abbreviation: string
  colours: [number, number, number]
  division: 0 | 1 | 2 | 3
  affiliate: AffiliateName
  character: ClubCharacter
  founded: number
  note: string
  crest: [CrestShape, string, string, KitColour[]]
  look: Look
}

/** Relative luminance 0..1 of a 0xRRGGBB colour (sRGB weights, no gamma). */
const luminance = (c: number): number => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255

let farmIndex = 0

function club(d: ClubDef): CityName {
  const farm = farmIdentity(d, farmIndex++)
  return {
    city: d.city,
    nickname: d.nickname,
    abbreviation: d.abbreviation,
    primary: d.colours[0],
    secondary: d.colours[1],
    tertiary: d.colours[2],
    division: d.division,
    affiliate: farm ? { ...d.affiliate, identity: farm } : d.affiliate,
    identity: {
      character: d.character,
      note: d.note,
      founded: d.founded,
      crest: { shape: d.crest[0], motif: d.crest[1], description: d.crest[2], colours: d.crest[3] },
      kits: buildKits(d.look, { primary: d.colours[0], secondary: d.colours[1], tertiary: d.colours[2] }),
      alternateConcept: d.look.alt
    }
  }
}

/* ── farm clubs ───────────────────────────────────────────────────────────── */

/** Farm sweaters are plain stripe kits: eight cuts dealt round the table. */
const FARM_LOOKS: ReadonlyArray<Pick<Look, 'hem' | 'sleeve' | 'socks' | 'shoulders' | 'collar'>> = [
  { hem: 's6', sleeve: 's6', socks: 's6', shoulders: 'yoke', collar: 'crew' },
  { hem: 's2 b2 s2', sleeve: 's2 b2 s2', socks: 's2 b2 s2', shoulders: 'none', collar: 'laceUp' },
  { hem: 's4 b1 t2', sleeve: 's4 b1 t2', socks: 's4 b1 t2', shoulders: 'none', collar: 'vNeck' },
  { hem: 's3 t3 s3', sleeve: 's3 t3 s3', socks: 's3 t3', shoulders: 'none', collar: 'crossover' },
  { hem: 's5', sleeve: 's2 b1 s2', socks: 's5', shoulders: 'contrastShoulders', collar: 'vNeck' },
  { hem: 't2 s4', sleeve: 't2 s4', socks: 't2 s4', shoulders: 'capeYoke', collar: 'vNeckInsert' },
  { hem: 's9', sleeve: 's9', socks: 's9', shoulders: 'none', collar: 'crew' },
  { hem: 's1 b1 s1 b1 s4', sleeve: 's1 b1 s1 b1 s2', socks: 's1 b1 s4', shoulders: 'none', collar: 'laceUp' }
]

/** The same kit with the primary and secondary roles exchanged. */
function swapRoles(k: KitSpec): KitSpec {
  const r = (c: KitColour): KitColour => (c === 'primary' ? 'secondary' : c === 'secondary' ? 'primary' : c)
  const b = (x: StripeBand[]): StripeBand[] => x.map((s) => ({ colour: r(s.colour), width: s.width }))
  return {
    ...k,
    base: r(k.base),
    hem: b(k.hem),
    sleeve: b(k.sleeve),
    shoulders: k.shoulders.colour ? { style: k.shoulders.style, colour: r(k.shoulders.colour) } : k.shoulders,
    collar: { style: k.collar.style, colour: r(k.collar.colour) },
    socks: { base: r(k.socks.base), stripes: b(k.socks.stripes) },
    numbers: { ...k.numbers, fill: r(k.numbers.fill), ...(k.numbers.outline ? { outline: r(k.numbers.outline) } : {}) },
    pants: r(k.pants),
    helmet: r(k.helmet)
  }
}

/**
 * A farm club's identity: its own crest and note, and sweaters on the parent's colours turned round (generate.ts gives
 * the team the parent's secondary as its primary). A parent whose second colour is white would send its farm out in
 * white at home too, so that farm keeps the parent's dark sweater.
 */
function farmIdentity(d: ClubDef, index: number): ClubIdentity | undefined {
  const art = AFFILIATE_ART[d.affiliate.abbreviation]
  if (!art) return undefined
  const [parent1, parent2, tertiary] = d.colours
  const light = luminance(parent2) > 0.85
  const body = light ? parent1 : parent2
  const trim = light ? parent2 : parent1
  const number: KitColour = Math.abs(luminance(trim) - luminance(body)) >= 0.35 ? 'secondary' : luminance(body) < 0.5 ? 'white' : 'black'
  const look: Look = { ...FARM_LOOKS[index % FARM_LOOKS.length]!, font: d.look.font, numberFill: number, alt: 'colourSwap' }
  const kits = light
    ? buildKits({ ...look, alt: 'third' }, { primary: parent1, secondary: parent2, tertiary })
    : buildKits(look, { primary: parent2, secondary: parent1, tertiary })
  return {
    character: d.character,
    note: art.note,
    founded: art.founded,
    crest: { shape: art.shape, motif: art.motif, description: art.description, colours: light ? ['secondary', 'primary', 'tertiary'] : ['primary', 'secondary', 'tertiary'], name: d.affiliate.nickname },
    kits: light ? { home: swapRoles(kits.home), away: swapRoles(kits.away), alternate: swapRoles(kits.alternate) } : kits,
    alternateConcept: light ? 'third' : 'colourSwap'
  }
}

/* ── the 32 clubs ─────────────────────────────────────────────────────────── */
/* Order matters: the first 16 are the first four of each division, so a legacy
 * 16-club league still gets a balanced 4×4; then the remaining four of each.
 * A 32-club league seats every club by `division`. */

export const FRANCHISES: readonly CityName[] = [
  /* ── Atlantic (first four) ─────────────────────────────────────────────── */
  club({
    city: 'Boston', nickname: 'Ironsides', abbreviation: 'BOS', colours: [0x0b0b0b, 0xffb81c, 0xffffff], division: 0,
    affiliate: { city: 'Granite Hills', nickname: 'Cutters', abbreviation: 'GRH' },
    character: 'heritage', founded: 1924,
    note: 'Named for the old oak-hulled frigate moored in the harbour that never lost a fight. A founding club: proud, stubborn, and loud in the cheap seats.',
    crest: ['roundel', 'three-masted frigate bow-on', 'A black roundel with a gold three-masted frigate seen bow-on under full sail, ringed in white rope.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's5 b1 t2', sleeve: 's5 b1 t2', socks: 's5 b1 t2', pattern: ['chestBand', 'secondary', 'tertiary'], shoulders: 'none', collar: 'laceUp', font: 'serif', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Buffalo', nickname: 'Canalers', abbreviation: 'BUF', colours: [0x003087, 0xffb81c, 0xa2aaad], division: 0,
    affiliate: { city: 'Lockport Junction', nickname: 'Bargemen', abbreviation: 'LPJ' },
    character: 'industrial', founded: 1970,
    note: 'The canal ended here and the grain boats with it; the Canalers are named for the crews who worked the locks. Snowbound, blue-collar and loyal.',
    crest: ['shield', 'canal lock gate and grain elevator', 'A royal-blue shield with a gold canal lock gate in front of a silver grain elevator.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's8', sleeve: 's8', socks: 's8', pattern: ['chevron', 'secondary', 'white'], shoulders: 'none', collar: 'vNeckInsert', font: 'block', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  club({
    city: 'Detroit', nickname: 'Motormen', abbreviation: 'DET', colours: [0xce1126, 0xffffff, 0x0b0b0b], division: 0,
    affiliate: { city: 'Rouge River', nickname: 'Stampers', abbreviation: 'RRS' },
    character: 'industrial', founded: 1926,
    note: 'Motor town; the Motormen are named for the assembly-line crews who built the city. Old-school, puck-possession hockey and a long memory.',
    crest: ['hexagon', 'piston and gear', 'A red hexagon with a white gear wheel and a black piston driving up through its hub.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 s4 t2', sleeve: 't2 s4 t2', socks: 't2 s4 t2', pattern: ['sidePanels', 'tertiary', 'secondary'], shoulders: 'none', collar: 'crew', font: 'block', numberFill: 'white', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Florida', nickname: 'Tarpons', abbreviation: 'FLA', colours: [0xc8102e, 0x041e42, 0xb9975b], division: 0,
    affiliate: { city: 'Crystal Cove', nickname: 'Snappers', abbreviation: 'CYC' },
    character: 'coastal', founded: 1993,
    note: 'The silver king of the flats; a sunbelt club named for the big tarpon that roll in the channels each spring. Fast, young, and here to stay.',
    crest: ['oval', 'leaping tarpon over a wave', 'A red oval with a gold-scaled tarpon leaping clear of a navy wave line.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's6 t1.5 s1.5 b1 t1', sleeve: 's3 t1 s3', socks: 's3 t1', hemShape: 'scallops', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  /* ── Metropolitan (first four) ─────────────────────────────────────────── */
  club({
    city: 'Carolina', nickname: 'Wreckers', abbreviation: 'CAR', colours: [0xce1126, 0x0b0b0b, 0xa2aaad], division: 1,
    affiliate: { city: 'Outer Banks', nickname: 'Surfmen', abbreviation: 'OBS' },
    character: 'coastal', founded: 1997,
    note: 'Named for the wreckers of the barrier islands, who rowed out into the Graveyard of the Atlantic to salvage what the storms left on the shoals. A tobacco-road crowd that tailgates like it is football season.',
    crest: ['diamond', 'anchor and salvage hook over a breaking wave', 'A red diamond with a black ship’s anchor crossed by a silver salvage hook over a breaking wave.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's8 t2 s1.5', sleeve: 's1 b1 s1', socks: 's1 b1 s1 b1 s1', hemShape: 'wave', shoulders: 'none', collar: 'vNeck', font: 'condensed', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  club({
    city: 'Columbus', nickname: 'Archers', abbreviation: 'CLB', colours: [0x002654, 0xce1126, 0xa4a9ad], division: 1,
    affiliate: { city: 'Scioto Falls', nickname: 'Fletchers', abbreviation: 'SCF' },
    character: 'expansion', founded: 2000,
    note: 'Arch City: the lit iron arches over High Street gave the town its nickname, and the club took the name and the arch for its crest. A young club building its own traditions.',
    crest: ['roundel', 'drawn bow under a lit street arch', 'A navy roundel with a red longbow drawn to full under a silver street arch studded with lights.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's4 t2 s1.5', sleeve: 't1 s3 t1', socks: 's2 t1 s2', hemShape: 'arch', shoulders: 'none', collar: 'vNeckInsert', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'New Jersey', nickname: 'Riptide', abbreviation: 'NJE', colours: [0xce1126, 0x0b0b0b, 0xffffff], division: 1,
    affiliate: { city: 'Palisade Bluffs', nickname: 'Ferrymen', abbreviation: 'PBF' },
    character: 'industrial', founded: 1982,
    note: 'Named for the pull under the surf that the lifeguards of the long Atlantic shore warn about every summer. A defensive, hard-working side that drags you under and wins ugly.',
    crest: ['shield', 'curling breaker and ring buoy', 'A red shield with a black curling breaker and a white lifeguard ring buoy riding its crest.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'k2 t2 k2', sleeve: 'k2 t2 k2', socks: 'k2 t2', pattern: ['raglan', 'black', 'tertiary'], shoulders: 'none', collar: 'crossover', font: 'block', numberFill: 'tertiary', outline: 'black', alt: 'heritage', heritageBase: 'black' }
  }),
  club({
    city: 'New York', nickname: 'Sandhogs', abbreviation: 'NYE', colours: [0x0038a8, 0xce1126, 0xffffff], division: 1,
    affiliate: { city: 'Hudson Heights', nickname: 'Brownstones', abbreviation: 'HHB' },
    character: 'heritage', founded: 1926,
    note: 'Named for the sandhogs, the tunnel crews who dug the subways, the bridge caissons and the water tunnels under the city. A big-city club with a demanding crowd and a working man’s pride.',
    crest: ['diamond', 'pick and hard hat before a tunnel arch under the skyline spire', 'A blue diamond with a red tunnel worker’s hard hat and crossed pick in a white tunnel arch, the skyline above.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's8', sleeve: 't2 s3 t2', socks: 't2 s3 t2', hemShape: 'steps', shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'tertiary', outline: 'secondary', alt: 'heritage', heritageBase: 'secondary' }
  }),
  /* ── Central (first four) ──────────────────────────────────────────────── */
  club({
    city: 'Chicago', nickname: 'Reapers', abbreviation: 'CHI', colours: [0xcf0a2c, 0x0b0b0b, 0xffd100], division: 2,
    affiliate: { city: 'Lake Calumet', nickname: 'Stokers', abbreviation: 'LKC' },
    character: 'heritage', founded: 1926,
    note: 'The reaper works on the river made the city’s first fortune, sending machines out to cut the prairie wheat; the club took the name. An old club with a roaring building and a long rivalry list.',
    crest: ['banner', 'scythe across a wheat sheaf', 'A red swallowtail banner with a black scythe blade sweeping across a gold sheaf of wheat.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'k6 t3 k1.5', sleeve: 'k2 t3 k2', socks: 'k2 t3 k2', hemShape: 'slant', shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'black', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Colorado', nickname: 'Bighorns', abbreviation: 'COL', colours: [0x6f263d, 0x236192, 0xa2aaad], division: 2,
    affiliate: { city: 'Silver Creek', nickname: 'Foxes', abbreviation: 'SLC' },
    character: 'mountain', founded: 1979,
    note: 'Named for the bighorn rams of the high country, who settle things head-on and win on the steep ground. Fast, thin-air skaters who come at you in waves.',
    crest: ['shield', 'bighorn ram head with curled horns', 'A burgundy shield with a silver bighorn ram’s head, its blue horns curled full round, over a mountain ridge.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's4 b1 t1', sleeve: 's4 b1 t1', socks: 's4', pattern: ['chevron', 'secondary', 'tertiary'], shoulders: 'none', collar: 'crossover', font: 'condensed', numberFill: 'white', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Dallas', nickname: 'Roughnecks', abbreviation: 'DAL', colours: [0x006847, 0x8f8f8c, 0x111111], division: 2,
    affiliate: { city: 'Red Mesa', nickname: 'Rustlers', abbreviation: 'RMR' },
    character: 'prairie', founded: 1967,
    note: 'Named for the rig crews of the oil fields. A big-sky club that likes its hockey heavy and its building loud.',
    crest: ['triangle', 'derrick on a lone ridge', 'A green triangle with a silver oil derrick standing on a black ridge line.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'k2 s5', sleeve: 'k2 s5', socks: 'k2 s5', pattern: ['chestBand', 'secondary', 'black'], shoulders: 'contrastShoulders', shoulderColour: 'black', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'black', alt: 'black' }
  }),
  club({
    city: 'Minnesota', nickname: 'Woodsmen', abbreviation: 'MIN', colours: [0x154734, 0xa6192e, 0xddcba4], division: 2,
    affiliate: { city: 'Loon Narrows', nickname: 'Paddlers', abbreviation: 'LNP' },
    character: 'forest', founded: 2000,
    note: 'Lake-and-pine state where every kid grows up on an outdoor rink; the club is named for the north-woods loggers. Earnest, hard-skating, loyal.',
    crest: ['oval', 'double-bit axe across a pine', 'A forest-green oval with a wheat-coloured pine and a red double-bit axe across its trunk.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 t4 s2', sleeve: 't4', socks: 's2 t4 s2', pattern: ['checkSleeves', 'secondary', 'black'], shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'tertiary', outline: 'secondary', alt: 'heritage' }
  }),
  /* ── Pacific (first four) ──────────────────────────────────────────────── */
  club({
    city: 'Anaheim', nickname: 'Vaqueros', abbreviation: 'ANA', colours: [0xfc4c02, 0x0b0b0b, 0xb9975b], division: 3,
    affiliate: { city: 'Santa Ana Flats', nickname: 'Smudgers', abbreviation: 'SAF' },
    character: 'expansion', founded: 1993,
    note: 'Named for the vaqueros who worked the cattle across the old ranchos a century before the orange groves and the freeways. A sunny, family crowd and a club that plays fast.',
    crest: ['roundel', 'lariat looped around a spur rowel', 'An orange roundel with a black lariat coiled in a ring around a gold spur rowel.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 t2 s3 b1 s1.5', sleeve: 's1 b2 s3', socks: 's3 b2 s1', hemShape: 'zigzag', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'crossover', font: 'rounded', numberFill: 'secondary', outline: 'tertiary', alt: 'third' }
  }),
  club({
    city: 'Calgary', nickname: 'Chinooks', abbreviation: 'CAL', colours: [0xd2001c, 0xfaaf19, 0x0b0b0b], division: 3,
    affiliate: { city: 'Foothills', nickname: 'Drovers', abbreviation: 'FTH' },
    character: 'prairie', founded: 1972,
    note: 'Named for the warm winter wind that pours over the mountains and melts the snow in an afternoon. Cattle-town grit with a hot streak.',
    crest: ['pennant', 'cloud arch over the foothills', 'A red pennant with a gold arch of cloud sweeping over black foothills.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't7 s5 t1.5', sleeve: 't1 s6 t1', socks: 't1 s6 t1', hemShape: 'arch', shoulders: 'none', collar: 'crossover', font: 'condensed', numberFill: 'secondary', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Edmonton', nickname: 'Klondikers', abbreviation: 'EDM', colours: [0x041e42, 0xff4c00, 0xffffff], division: 3,
    affiliate: { city: 'Taconite Bay', nickname: 'Drillers', abbreviation: 'TCB' },
    character: 'northern', founded: 1972,
    note: 'The gateway the gold-seekers set out from on the trail north; the club is named for them. A northern city that lives and breathes the game.',
    crest: ['shield', 'pack sled under the north star', 'A navy shield with an orange pack sled on the trail beneath a white north star.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's7 t2', sleeve: 's2 b1 s2 b1 s2', socks: 's2 b1 s2', hemShape: 'slant', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Los Angeles', nickname: 'Moguls', abbreviation: 'LOS', colours: [0x0b0b0b, 0xa2aaad, 0xffffff], division: 3,
    affiliate: { city: 'Bayshore', nickname: 'Terns', abbreviation: 'BYS' },
    character: 'coastal', founded: 1967,
    note: 'Named for the studio moguls who turned a farm town into the picture capital of the world. A hockey club in a beach town, with a celebrity crowd and an underdog streak.',
    crest: ['oval', 'crossed searchlights over a film reel', 'A black oval with two silver searchlight beams crossing above a white film reel.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 b1 s5', sleeve: 's5 b1 t1', socks: 's5', pattern: ['pinstripes', 'secondary'], shoulders: 'none', collar: 'crossover', font: 'rounded', numberFill: 'tertiary', outline: 'secondary', alt: 'heritage', heritageBase: 'secondary' }
  }),

  /* ── Atlantic (second four) ────────────────────────────────────────────── */
  club({
    city: 'Montreal', nickname: 'Coureurs', abbreviation: 'MTL', colours: [0xaf1e2d, 0x192168, 0xffffff], division: 0,
    affiliate: { city: 'Riverside Valley', nickname: 'Rapids', abbreviation: 'RVA' },
    character: 'heritage', founded: 1917,
    note: 'Named for the coureurs des bois, the fur runners who paddled out of the island city into the interior. The oldest club in the league and the most decorated.',
    crest: ['roundel', 'birchbark canoe and paddle', 'A red roundel with a navy birchbark canoe and a single white paddle laid across it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 t2 s3 t1.5', sleeve: 's3 b1 t2 b1 s3', socks: 's3 b1 t2 b1 s3', hemShape: 'zigzag', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'laceUp', font: 'serif', numberFill: 'tertiary', outline: 'secondary', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Ottawa', nickname: 'Shiners', abbreviation: 'OTT', colours: [0x0b0b0b, 0xda1a32, 0xb79257], division: 0,
    affiliate: { city: 'Cedarwood', nickname: 'Loggers', abbreviation: 'CDW' },
    character: 'capital', founded: 1992,
    note: 'Before it was a capital it was Bytown, a timber town run in the 1830s by the Shiners, the brawling Irish raftsmen of the log drives; a shiner is also what you go home with. The club honours the raftsmen.',
    crest: ['shield', 'lantern on a peavey hook over a log raft', 'A black shield with a red log raft on gold river lines and a raftsman’s lantern hung from a peavey hook above it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's5 t1 s5 t1 s5', sleeve: 's5 t1 s5', socks: 's2 t3 s2', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'vNeck', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Tampa Bay', nickname: 'Manatees', abbreviation: 'TBY', colours: [0x002868, 0xffffff, 0x0b0b0b], division: 0,
    affiliate: { city: 'Harborview', nickname: 'Mullets', abbreviation: 'HBV' },
    character: 'coastal', founded: 1992,
    note: 'Named for the gentle giants that winter in the warm bay. Do not let the name fool you: a skilled, ruthless club in the spring.',
    crest: ['roundel', 'manatee over seagrass', 'A blue roundel with a white manatee gliding over black blades of seagrass.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's6 b2 s2', sleeve: 's4', socks: 's1 b1 s4', hemShape: 'wave', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'vNeck', font: 'rounded', numberFill: 'secondary', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Toronto', nickname: 'Grenadiers', abbreviation: 'TOR', colours: [0x00205b, 0xffffff, 0x8a8d8f], division: 0,
    affiliate: { city: 'Port Haven', nickname: 'Fusiliers', abbreviation: 'PHC' },
    character: 'heritage', founded: 1917,
    note: 'Named for the city’s old grenadier regiment that drilled on the parade square. The biggest market in the league, and the most impatient.',
    crest: ['shield', 'flaming grenade over crossed sabres', 'A blue shield with a white flaming grenade over two crossed grey sabres.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 b2 s2', sleeve: 's2 b2 s2', socks: 's2 b2 s2', pattern: ['crossBelts', 'secondary', 'tertiary'], shoulders: 'none', collar: 'vNeckInsert', font: 'condensed', numberFill: 'secondary', outline: 'tertiary', alt: 'third' }
  }),
  /* ── Metropolitan (second four) ────────────────────────────────────────── */
  club({
    city: 'New York', nickname: 'Baymen', abbreviation: 'NYB', colours: [0x00539b, 0xf47d30, 0xffffff], division: 1,
    affiliate: { city: 'Gullwing Cove', nickname: 'Skippers', abbreviation: 'GWC' },
    character: 'coastal', founded: 1972,
    note: 'The island club, named for the baymen who clam and fish the sound. A suburban fan base that has always felt like the underdog.',
    crest: ['oval', 'clam rake over a sound skiff', 'A royal-blue oval with an orange clam rake over a white sound skiff.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 b1 s4 b1 t1', sleeve: 's4', socks: 't1 s4 t1', pattern: ['sidePanels', 'secondary', 'tertiary'], shoulders: 'none', collar: 'vNeck', font: 'rounded', numberFill: 'tertiary', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Philadelphia', nickname: 'Liberty', abbreviation: 'PHI', colours: [0xf74902, 0x0b0b0b, 0xffffff], division: 1,
    affiliate: { city: 'Brandywine', nickname: 'Powdermen', abbreviation: 'BWP' },
    character: 'heritage', founded: 1967,
    note: 'The cradle city, named for the bell and the declaration. Rough, rowdy and unapologetic: the crowd boos its own when it has to.',
    crest: ['shield', 'cracked bell under thirteen stars', 'An orange shield with a black bell, its crack in white, under an arc of thirteen small stars.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's6 b1 s1', sleeve: 's1 b1 s6', socks: 's6 b1 s1', pattern: ['chevron', 'secondary', 'tertiary'], shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Pittsburgh', nickname: 'Forgemen', abbreviation: 'PIT', colours: [0x0b0b0b, 0xfcb514, 0xffffff], division: 1,
    affiliate: { city: 'Slate Hollow', nickname: 'Pitmen', abbreviation: 'SHP' },
    character: 'industrial', founded: 1967,
    note: 'Three-rivers mill city; the forgemen worked the furnaces that lit the valley at night. A club of stars and hard men in equal measure.',
    crest: ['banner', 'blast furnace where three rivers meet', 'A black swallowtail banner with a gold blast furnace where three white river lines meet.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 s3 t1 s3 t1', sleeve: 't1 s3 t1', socks: 's3 t1 s3', pattern: ['raglan', 'secondary', 'tertiary'], shoulders: 'none', collar: 'vNeck', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Washington', nickname: 'Envoys', abbreviation: 'WAS', colours: [0xc8102e, 0x041e42, 0xffffff], division: 1,
    affiliate: { city: 'Potomac Pines', nickname: 'Couriers', abbreviation: 'PPC' },
    character: 'capital', founded: 1974,
    note: 'A city of embassies; the Envoys are named for the diplomats who carry the country’s word abroad. Buttoned-up off the ice, expected to win on it.',
    crest: ['roundel', 'sealed dispatch and quill', 'A red roundel with a white rolled dispatch tied in navy ribbon, closed with a wax seal, a quill behind it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 s5 t2', sleeve: 't2 s5 t2', socks: 't2 s5 t2', pattern: ['sash', 'tertiary', 'secondary'], shoulders: 'yoke', shoulderColour: 'secondary', collar: 'vNeckInsert', font: 'block', numberFill: 'tertiary', outline: 'secondary', alt: 'colourSwap' }
  }),
  /* ── Central (second four) ─────────────────────────────────────────────── */
  club({
    city: 'Nashville', nickname: 'Pickers', abbreviation: 'NAS', colours: [0xffb81c, 0x041e42, 0xffffff], division: 2,
    affiliate: { city: 'Harpeth Bend', nickname: 'Fiddlers', abbreviation: 'HBF' },
    character: 'expansion', founded: 1998,
    note: 'Music city; the pickers are the session guitarists who play on every record in town. A party in the stands every night.',
    crest: ['pennant', 'guitar headstock and tuning pegs', 'A gold pennant with a navy guitar headstock, six white tuning pegs fanned out.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's4 b1 t2 b1 s4', sleeve: 's4 b1 t2', socks: 's4 t2 s4', pattern: ['pinstripes', 'secondary'], shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'serif', numberFill: 'secondary', outline: 'white', alt: 'black' }
  }),
  club({
    city: 'St. Louis', nickname: 'Pilots', abbreviation: 'STL', colours: [0x002f87, 0xfcb514, 0x041e42], division: 2,
    affiliate: { city: 'Lower Ferry', nickname: 'Deckhands', abbreviation: 'LFD' },
    character: 'river', founded: 1967,
    note: 'Big-river city; the pilots steered the steamboats through the snags and sandbars. A patient, defensive club that grinds you down.',
    crest: ['diamond', 'paddle wheel under twin smokestacks', 'A blue diamond with a gold paddle wheel under the twin navy smokestacks of a riverboat.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's7 t2 s2', sleeve: 's3 t1', socks: 's3 t1 s3', hemShape: 'wave', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'laceUp', font: 'serif', numberFill: 'white', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Utah', nickname: 'Canyoneers', abbreviation: 'UTA', colours: [0x0b0b0b, 0x6cace4, 0xffffff], division: 2,
    affiliate: { city: 'Salt Flats', nickname: 'Hotrods', abbreviation: 'SFH' },
    character: 'expansion', founded: 2024,
    note: 'The newest club in the league, from red-rock country; canyoneers drop into the slot canyons on ropes. Young, modern and restless.',
    crest: ['hexagon', 'slot canyon with a rope line', 'A black hexagon with two mountain-blue canyon walls and a white rope line dropping between them.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's1 t3 s1', sleeve: 't3 s1', socks: 's1 t3 s1', pattern: ['sidePanels', 'secondary', 'tertiary'], hemShape: 'vee', shoulders: 'capeYoke', shoulderColour: 'tertiary', collar: 'vNeckInsert', font: 'angular', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Winnipeg', nickname: 'Brigade', abbreviation: 'WIN', colours: [0x041e42, 0x004c97, 0xac162c], division: 2,
    affiliate: { city: 'Hailstone', nickname: 'Haymakers', abbreviation: 'HST' },
    character: 'northern', founded: 1972,
    note: 'Where the rivers fork on the open prairie; the club is named for the fur brigades that wintered here before the long haul west. The coldest rink in the league and the loudest.',
    crest: ['shield', 'york boat under the pole star', 'A navy shield with a blue York boat under sail, a red pole star above the mast.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'w1 s3 w1', sleeve: 'w1 s3 w1', socks: 'w1 s3', pattern: ['blanket', 'secondary'], shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'block', numberFill: 'white', outline: 'tertiary', alt: 'third' }
  }),
  /* ── Pacific (second four) ─────────────────────────────────────────────── */
  club({
    city: 'San Jose', nickname: 'Quicksilvers', abbreviation: 'SJO', colours: [0x006d75, 0x0b0b0b, 0xea7200], division: 3,
    affiliate: { city: 'Almaden Ridge', nickname: 'Assayers', abbreviation: 'ALR' },
    character: 'mountain', founded: 1991,
    note: 'The valley’s first fortune came from the quicksilver mines in the hills, long before the chips. Quick, skilled, a little mercurial.',
    crest: ['diamond', 'mine headframe and a falling droplet', 'A teal diamond with a black mine-shaft headframe and an orange droplet falling from it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 b1 s5 b1 t2', sleeve: 't2 s3 t2', socks: 't2 s3', pattern: ['raglan', 'secondary', 'tertiary'], shoulders: 'none', collar: 'laceUp', font: 'block', numberFill: 'white', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'Seattle', nickname: 'Sockeyes', abbreviation: 'SEA', colours: [0x001628, 0x99d9d9, 0xe9072b], division: 3,
    affiliate: { city: 'Fernglen', nickname: 'Sawyers', abbreviation: 'FGS' },
    character: 'coastal', founded: 2021,
    note: 'Named for the red salmon that run up the rivers every summer. A rain-soaked, coffee-fuelled crowd that sold out before the club had a player.',
    crest: ['oval', 'salmon leaping a waterfall', 'A deep-navy oval with a red sockeye leaping a pale-blue waterfall.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's9 t2 s2', sleeve: 's4', socks: 't1 s4 t1', hemShape: 'wave', shoulders: 'none', collar: 'crew', font: 'rounded', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Vancouver', nickname: 'Rainmakers', abbreviation: 'VAN', colours: [0x00205b, 0x00843d, 0xffffff], division: 3,
    affiliate: { city: 'Kingfir', nickname: 'Timberjacks', abbreviation: 'KFR' },
    character: 'forest', founded: 1970,
    note: 'Rain City: the clouds roll in off the Pacific and stay, so the club named itself for the man who brings the weather. A passionate crowd still waiting on its first title.',
    crest: ['shield', 'rain cloud over a cedar between the mountains', 'A blue shield with a white rain cloud over a green cedar standing between two mountain peaks.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's6 t2', sleeve: 's2 t2 s2', socks: 's2 t2', hemShape: 'peaks', shoulders: 'yoke', shoulderColour: 'tertiary', collar: 'laceUp', font: 'serif', numberFill: 'tertiary', outline: 'secondary', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Vegas', nickname: 'Neon', abbreviation: 'VEG', colours: [0x333f42, 0xb4975a, 0xc8102e], division: 3,
    affiliate: { city: 'Dry Wash', nickname: 'Gilas', abbreviation: 'DWG' },
    character: 'desert', founded: 2017,
    note: 'Named for the lights of the strip that glow over the desert all night. A showbiz club that turned a casino town into a hockey town.',
    crest: ['diamond', 'neon starburst over desert dunes', 'A steel-grey diamond with a gold neon starburst over red desert dunes.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's5 t1', sleeve: 't1 s5', socks: 's5 t1', pattern: ['rays', 'secondary', 'tertiary'], shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'angular', numberFill: 'secondary', outline: 'white', alt: 'third' }
  })
]

export const CONFERENCE_NAMES: readonly string[] = ['Eastern', 'Western']
export const DIVISION_NAMES: readonly string[] = ['Atlantic', 'Metro', 'Central', 'Pacific']
