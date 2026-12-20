/**
 * The 32 fictional franchises of the default league (Continental Hockey League):
 * city, nickname, colours, conference/division slot, AHL-style affiliate and a
 * full club identity (character note, crest, home/away/alternate kit specs).
 * Fictional by design (docs/DATA-SOURCES.md): no real NHL/AHL names or
 * nicknames. Pure data, never drawn from the Rng, so it cannot move a sim.
 */
import type {
  AlternateConcept,
  ClubCharacter,
  ClubIdentity,
  CollarStyle,
  CrestShape,
  KitColour,
  KitSpec,
  NumberFont,
  ShoulderStyle,
  StripeBand
} from '@domain'

export interface AffiliateName {
  city: string
  nickname: string
  abbreviation: string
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

function buildKits(l: Look): ClubIdentity['kits'] {
  const home: KitSpec = {
    base: 'primary',
    hem: bands(l.hem),
    sleeve: bands(l.sleeve),
    shoulders: l.shoulders === 'none' ? { style: 'none' } : { style: l.shoulders, colour: l.shoulderColour ?? 'secondary' },
    collar: { style: l.collar, colour: l.shoulderColour ?? 'secondary' },
    socks: { base: 'primary', stripes: bands(l.socks) },
    numbers: { font: l.font, fill: l.numberFill ?? 'secondary', ...(l.outline ? { outline: l.outline } : {}) },
    pants: l.pants ?? 'primary',
    helmet: l.helmet ?? 'primary'
  }
  // Away: white body; anything white on the home kit becomes the primary.
  const away = withMap(home, { white: 'primary' }, 'white', 'primary', 'secondary')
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
  return { home, away, alternate }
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

function club(d: ClubDef): CityName {
  return {
    city: d.city,
    nickname: d.nickname,
    abbreviation: d.abbreviation,
    primary: d.colours[0],
    secondary: d.colours[1],
    tertiary: d.colours[2],
    division: d.division,
    affiliate: d.affiliate,
    identity: {
      character: d.character,
      note: d.note,
      founded: d.founded,
      crest: { shape: d.crest[0], motif: d.crest[1], description: d.crest[2], colours: d.crest[3] },
      kits: buildKits(d.look),
      alternateConcept: d.look.alt
    }
  }
}

/* ── the 32 clubs ─────────────────────────────────────────────────────────── */
/* Order matters: the first 16 are the original franchises in their original
 * order (a 16-club league still draws them), then the 16 added for the 32-club
 * default. A 32-club league seats them by `division`. */

export const FRANCHISES: readonly CityName[] = [
  club({
    city: 'Riverside', nickname: 'Rapids', abbreviation: 'RIV', colours: [0x1565c0, 0xd32f2f, 0xffffff], division: 1,
    affiliate: { city: 'Riverside Valley', nickname: 'Rapids', abbreviation: 'RVA' },
    character: 'river', founded: 1921,
    note: 'Named for the white water below the old mill dam that built the town. A founding club with a working-class crowd and a long memory.',
    crest: ['roundel', 'three white-water chevrons', 'A blue roundel with three stacked white chevrons for the rapids and a red ring lettered RIVERSIDE.', ['primary', 'white', 'secondary']],
    look: { hem: 'w2 s4 w2', sleeve: 'w2 s4 w2', socks: 'w2 s4 w2', shoulders: 'none', collar: 'crew', font: 'block', numberFill: 'white', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'Granite Bay', nickname: 'Miners', abbreviation: 'GRB', colours: [0x3e2723, 0xffb300, 0x9e9e9e], division: 0,
    affiliate: { city: 'Granite Hills', nickname: 'Miners', abbreviation: 'GRH' },
    character: 'industrial', founded: 1924,
    note: 'Quarry and mine town on a cold bay; the nickname honours the men who cut the granite. Grinding, heavy hockey is the house style.',
    crest: ['shield', "crossed pick and miner's lamp", "A brown shield with a crossed pick and shovel under a lit amber miner's lamp.", ['primary', 'secondary', 'tertiary']],
    look: { hem: 's5 b1 t2', sleeve: 's5 b1 t2', socks: 's5 b1 t2', shoulders: 'none', collar: 'laceUp', font: 'serif', alt: 'black' }
  }),
  club({
    city: 'Cedar Falls', nickname: 'Lumberjacks', abbreviation: 'CED', colours: [0x2e7d32, 0xefebe9, 0xb71c1c], division: 1,
    affiliate: { city: 'Cedarwood', nickname: 'Loggers', abbreviation: 'CDW' },
    character: 'forest', founded: 1926,
    note: 'Sawmill town at the foot of the falls; the logging crews were the first fans. Red-and-cream plaid shows up all over the barn.',
    crest: ['oval', 'double-bit axe over a cedar', 'A green oval with a cream cedar tree and a red double-bit axe across the trunk.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 t4 s2', sleeve: 's2 t4 s2', socks: 's2 t4 s2', shoulders: 'none', collar: 'laceUp', font: 'serif', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Port Haven', nickname: 'Mariners', abbreviation: 'PHV', colours: [0x0d2b52, 0x80deea, 0xb0bec5], division: 0,
    affiliate: { city: 'Port Haven', nickname: 'Clippers', abbreviation: 'PHC' },
    character: 'coastal', founded: 1919,
    note: 'The oldest club in the league, from a deep-water port of shipyards and sailors. Proud, a little stiff, and never short of history.',
    crest: ['roundel', 'ship’s wheel and anchor', 'A navy roundel with a seafoam ship’s wheel and an anchor through its hub, ringed in silver rope.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 b1 w2 b1 s3', sleeve: 's3 b1 w2 b1 s3', socks: 's3 b1 w2 b1 s3', shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  club({
    city: 'Summit', nickname: 'Highlanders', abbreviation: 'SUM', colours: [0x0b3d2e, 0xa71930, 0xe0b12a], division: 3,
    affiliate: { city: 'Summit Lake', nickname: 'Ospreys', abbreviation: 'SML' },
    character: 'mountain', founded: 1952,
    note: 'High mountain town settled by Scots herders; the club plays to pipes before puck drop. Fast, thin-air skaters.',
    crest: ['shield', 'stag’s head over a peak', 'A pine-green shield with a gold stag’s head in front of a snowcapped peak, red tartan band at the foot.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 s2 t2', sleeve: 't2 s2 t2', socks: 's2 t2 s2', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'vNeck', font: 'condensed', alt: 'black' }
  }),
  club({
    city: 'Iron Lake', nickname: 'Forge', abbreviation: 'IRL', colours: [0x37474f, 0xff7043, 0x111111], division: 1,
    affiliate: { city: 'Ironside', nickname: 'Steel', abbreviation: 'IRS' },
    character: 'industrial', founded: 1931,
    note: 'Steel town on an ore lake; the Forge was the mill’s works team before it turned pro. Fans bang on the boards like hammers.',
    crest: ['hexagon', 'hammer on an anvil with sparks', 'A steel-grey hexagon with a black anvil, a raised hammer and orange sparks.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'k2 s5', sleeve: 'k2 s5', socks: 'k2 s5', shoulders: 'contrastShoulders', shoulderColour: 'black', collar: 'vNeck', font: 'angular', numberFill: 'secondary', outline: 'black', alt: 'black' }
  }),
  club({
    city: 'Aurora', nickname: 'Northern Lights', abbreviation: 'AUR', colours: [0x00838f, 0xaeea00, 0x4a148c], division: 1,
    affiliate: { city: 'Aurora Falls', nickname: 'Lights', abbreviation: 'AUF' },
    character: 'northern', founded: 1967,
    note: 'Far-north city where the sky burns green in winter. The club leans into it: a light show at every home goal.',
    crest: ['diamond', 'curtain of aurora over a pine', 'A teal diamond with lime and purple aurora ribbons over a black pine silhouette.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's1 b1 s2 b1 t3', sleeve: 's1 t2 s1', socks: 's1 b1 t3', shoulders: 'none', collar: 'vNeck', font: 'rounded', numberFill: 'white', outline: 'tertiary', alt: 'third' }
  }),
  club({
    city: 'Maple Ridge', nickname: 'Timberwolves', abbreviation: 'MPR', colours: [0x6d1b2f, 0xc9a227, 0x111111], division: 1,
    affiliate: { city: 'Maple Valley', nickname: 'Badgers', abbreviation: 'MPV' },
    character: 'forest', founded: 1934,
    note: 'Hardwood-ridge town where the sugar maples turn deep red; the wolves still run the ridge. Old money and old rivalries.',
    crest: ['shield', 'howling wolf on a maple leaf', 'A maroon shield with a gold maple leaf and a black wolf howling over it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 b2 s3', sleeve: 's6', socks: 's3 b2 s3', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'crew', font: 'condensed', alt: 'black' }
  }),
  club({
    city: 'Bayfront', nickname: 'Breakers', abbreviation: 'BAY', colours: [0x00695c, 0xffd54f, 0x0b2545], division: 3,
    affiliate: { city: 'Bayshore', nickname: 'Terns', abbreviation: 'BYS' },
    character: 'coastal', founded: 1972,
    note: 'Surf town on a warm bay, named for the big winter swells off the point. Loud, young, laid-back crowd.',
    crest: ['roundel', 'breaking wave under a sun', 'A teal roundel with a curling navy-edged wave and a yellow half-sun behind it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 s4 t1', sleeve: 's4', socks: 't1 s4 t1', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'rounded', numberFill: 'tertiary', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Frost Harbor', nickname: 'Icebreakers', abbreviation: 'FRH', colours: [0x0a1f44, 0xe0f7fa, 0xc8102e], division: 0,
    affiliate: { city: 'Frostburg', nickname: 'Polars', abbreviation: 'FBG' },
    character: 'northern', founded: 1945,
    note: 'Ice-locked harbour kept open by its icebreaker fleet; the ships’ horns sound after every win. Tough, patient hockey.',
    crest: ['shield', 'icebreaker bow splitting a floe', 'A navy shield with the red-hulled bow of an icebreaker cutting an ice-white floe in two.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 b1 s2 b1 s2', sleeve: 's2 b1 s2 b1 s2', socks: 's2 b1 s2', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  club({
    city: 'Capitol City', nickname: 'Sentinels', abbreviation: 'CAP', colours: [0xb71c1c, 0x1a237e, 0xeceff1], division: 0,
    affiliate: { city: 'Capitol Pines', nickname: 'Guards', abbreviation: 'CPG' },
    character: 'capital', founded: 1928,
    note: 'The seat of government; the Sentinels are named for the guard that stands at the capitol steps. Formal, buttoned-up, expected to win.',
    crest: ['shield', 'sentry helm over a dome', 'A red shield with a navy sentry’s helmet above a silver capitol dome.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 'w2 s5 w2', sleeve: 'w2 s5 w2', socks: 'w2 s5 w2', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'vNeckInsert', font: 'block', numberFill: 'white', outline: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Thunder Mesa', nickname: 'Storm', abbreviation: 'THM', colours: [0xc75b12, 0x00897b, 0xf2d7a6], division: 3,
    affiliate: { city: 'Thunder Ridge', nickname: 'Bolts', abbreviation: 'TRB' },
    character: 'desert', founded: 1993,
    note: 'Desert boom city where the monsoon storms roll off the mesa every summer. A sunbelt club that built its fan base one rink at a time.',
    crest: ['triangle', 'lightning fork over a mesa', 'A terracotta triangle with a turquoise lightning fork striking a flat-topped sand mesa.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 t1 s3', sleeve: 's3 t1 s3', socks: 's3 t1', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'Silverpeak', nickname: 'Lynx', abbreviation: 'SLV', colours: [0x8a9ba8, 0x111111, 0xd4af37], division: 3,
    affiliate: { city: 'Silver Creek', nickname: 'Foxes', abbreviation: 'SLC' },
    character: 'mountain', founded: 1979,
    note: 'Old silver-mining camp turned ski town; the lynx is the cat that hunts the high forest. Quick, opportunistic teams.',
    crest: ['diamond', 'lynx head over silver peaks', 'A silver diamond with a black lynx head, tufted ears, above two gold-edged peaks.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's4 b1 t1', sleeve: 's4 b1 t1', socks: 's4', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crossover', font: 'condensed', numberFill: 'black', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Harbor Point', nickname: 'Anchors', abbreviation: 'HBP', colours: [0x283593, 0xffc107, 0xc62828], division: 0,
    affiliate: { city: 'Harborview', nickname: 'Seals', abbreviation: 'HBV' },
    character: 'coastal', founded: 1938,
    note: 'Navy town on a rocky point; the anchor stands for the fleet that docks there. Steady, defensive, hard to move.',
    crest: ['shield', 'fouled anchor', 'A royal-blue shield with a gold fouled anchor, its rope red.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's8', sleeve: 's8', socks: 's8', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'block', alt: 'black' }
  }),
  club({
    city: 'Birchwood', nickname: 'Stags', abbreviation: 'BIR', colours: [0x795548, 0xfff8e1, 0x33691e], division: 1,
    affiliate: { city: 'Birch Falls', nickname: 'Caribou', abbreviation: 'BIF' },
    character: 'forest', founded: 1930,
    note: 'Quiet birch-forest town where the rutting stags bugle every fall. A small-market club with a big heart and a tiny barn.',
    crest: ['oval', 'stag’s antlers framing a birch', 'A brown oval with cream antlers framing a white birch trunk on a green field.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 b1 s4 b1 t2', sleeve: 's4', socks: 't2 s4 t2', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'laceUp', font: 'serif', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Crystal Bay', nickname: 'Stingrays', abbreviation: 'CRB', colours: [0x00acc1, 0xff6f61, 0x1a237e], division: 3,
    affiliate: { city: 'Crystal Cove', nickname: 'Rays', abbreviation: 'CYC' },
    character: 'coastal', founded: 1991,
    note: 'Clear-water resort bay full of rays in the shallows. A sunbelt expansion side with a flashy, skating identity.',
    crest: ['roundel', 'stingray gliding', 'A cyan roundel with a coral stingray seen from above, its tail curling round the rim.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 b1 s5', sleeve: 's5 b1 t1', socks: 's5', shoulders: 'capeYoke', shoulderColour: 'tertiary', collar: 'crossover', font: 'rounded', numberFill: 'tertiary', outline: 'secondary', alt: 'third' }
  }),

  /* ── added for the 32-club default ────────────────────────────────────── */
  club({
    city: 'Port Ardent', nickname: 'Privateers', abbreviation: 'PTA', colours: [0x1b1b1b, 0xd4af37, 0xc62828], division: 0,
    affiliate: { city: 'Gullwing Cove', nickname: 'Skippers', abbreviation: 'GWC' },
    character: 'coastal', founded: 1936,
    note: 'Rough old smuggling port; the Privateers are named for the licensed raiders who sailed from its docks. Dirty, fun, short-tempered hockey.',
    crest: ['banner', 'gold skull and crimson sabres on a black flag', 'A black swallowtail banner with a gold skull over crossed crimson sabres.', ['primary', 'tertiary', 'secondary']],
    look: { hem: 't1 s6 t1', sleeve: 't1 s6 t1', socks: 't1 s6 t1', shoulders: 'none', collar: 'crossover', font: 'condensed', numberFill: 'secondary', outline: 'tertiary', alt: 'heritage' }
  }),
  club({
    city: 'Cape Merrow', nickname: 'Gales', abbreviation: 'CMW', colours: [0x3d5a80, 0xbfd7ea, 0xee6c4d], division: 0,
    affiliate: { city: 'Merrow Sound', nickname: 'Squalls', abbreviation: 'MSS' },
    character: 'coastal', founded: 1958,
    note: 'Windswept fishing cape where the autumn gales close the harbour for days. The club plays like the weather: in waves.',
    crest: ['roundel', 'wind-swept lighthouse', 'A storm-blue roundel with a mist-blue lighthouse and coral wind lines streaming past it.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 b1 s4 b1 t1', sleeve: 's4', socks: 't1 s4 t1', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'vNeck', font: 'rounded', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Brinewater', nickname: 'Trawlers', abbreviation: 'BRW', colours: [0x004d40, 0xd7c49e, 0xbf360c], division: 0,
    affiliate: { city: 'Dory Harbor', nickname: 'Netmen', abbreviation: 'DHN' },
    character: 'coastal', founded: 1940,
    note: 'Salt-cod town whose trawler fleet still sails before dawn. Blue-collar fans in oilskins, a team that grinds the cycle.',
    crest: ['oval', 'trawler under a net', 'A deep-green oval with a rust-red trawler riding a swell under a sand-coloured net.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 b1 s5 b1 t2', sleeve: 't2 s3 t2', socks: 't2 s3', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'laceUp', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Coalridge', nickname: 'Stokers', abbreviation: 'CRG', colours: [0x1a1a1a, 0x43a047, 0xffd600], division: 1,
    affiliate: { city: 'Slate Hollow', nickname: 'Pitmen', abbreviation: 'SHP' },
    character: 'industrial', founded: 1927,
    note: 'Coal country; the stokers fed the furnaces of the rail yards and the power plant. A hard-hitting, unglamorous club fans would bleed for.',
    crest: ['shield', 'coal shovel and flame', 'A black shield with a yellow flame rising from a green coal shovel crossed with a poker.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's6 b1 s1', sleeve: 's1 b1 s6', socks: 's6 b1 s1', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Kettleburg', nickname: 'Smelters', abbreviation: 'KET', colours: [0x4e2a84, 0xff8f00, 0xb0bec5], division: 1,
    affiliate: { city: 'Bellows Creek', nickname: 'Ingots', abbreviation: 'BCI' },
    character: 'industrial', founded: 1948,
    note: 'Copper-smelting town under a purple haze of stack smoke; the club wears the colours of the furnace sky at dusk.',
    crest: ['hexagon', 'ladle pouring molten metal', 'A purple hexagon with a silver ladle tipping a stream of orange molten metal.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 t1 s2 t1 s2', sleeve: 't1 s3 t1', socks: 's2 t1 s2', shoulders: 'none', collar: 'vNeckInsert', font: 'angular', numberFill: 'secondary', outline: 'tertiary', alt: 'black' }
  }),
  club({
    city: 'Wheatonvale', nickname: 'Harvesters', abbreviation: 'WHV', colours: [0xe8b923, 0x1e4d2b, 0x5b2c06], division: 2,
    affiliate: { city: 'Haystack Junction', nickname: 'Threshers', abbreviation: 'HJT' },
    character: 'prairie', founded: 1955,
    note: 'Grain-elevator city on the open plains, named for the combine crews of the August harvest. Earnest, patient, very loyal fans.',
    crest: ['roundel', 'wheat sheaf and sickle', 'A gold roundel with a brown wheat sheaf bound by a sickle above a green field band.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's4 b1 t2 b1 s4', sleeve: 's4 b1 t2', socks: 's4 t2 s4', shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'secondary', alt: 'colourSwap' }
  }),
  club({
    city: 'Copper Bluff', nickname: 'Outlaws', abbreviation: 'CPB', colours: [0x7f3b1d, 0x101010, 0xe8dcc0], division: 2,
    affiliate: { city: 'Red Mesa', nickname: 'Rustlers', abbreviation: 'RMR' },
    character: 'prairie', founded: 1961,
    note: 'Cattle-and-copper town on a red bluff where train robbers once hid out. The club embraces the villain role on the road.',
    crest: ['shield', 'bandana-masked rider', 'A copper shield with a black masked rider on a rearing horse, bone-white outline.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 b1 t1 b1 s3', sleeve: 's3 t1', socks: 's3 t1 s3', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'laceUp', font: 'serif', numberFill: 'tertiary', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'Kestrel Lake', nickname: 'Voyageurs', abbreviation: 'KES', colours: [0xa8322d, 0xf1e4c3, 0x23395b], division: 2,
    affiliate: { city: 'Loon Narrows', nickname: 'Paddlers', abbreviation: 'LNP' },
    character: 'lakeside', founded: 1925,
    note: 'Fur-trade lake town; the voyageurs paddled freight canoes through its narrows. A heritage club with a red-sash tradition.',
    crest: ['roundel', 'freight canoe with two paddlers', 'A red roundel with a navy freight canoe and two paddlers, an arrow-sash band below.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 b1 t3 b1 s2', sleeve: 's2 t3 s2', socks: 's2 t3 s2', shoulders: 'none', collar: 'laceUp', font: 'serif', numberFill: 'secondary', outline: 'tertiary', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Confluence City', nickname: 'Ferrymen', abbreviation: 'CON', colours: [0x1f6f8b, 0xf2a541, 0x0b0b0b], division: 2,
    affiliate: { city: 'Lower Ferry', nickname: 'Pilots', abbreviation: 'LFP' },
    character: 'river', founded: 1944,
    note: 'Big river city where two rivers meet; the ferrymen carried everything across before the bridges came. Easy-going, all about the ride.',
    crest: ['diamond', 'ferry over two joining rivers', 'A river-blue diamond with two gold streams merging into one, a black ferry crossing at the join.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's3 b2 s1', sleeve: 's1 b2 s3', socks: 's3 b2 s1', shoulders: 'contrastShoulders', shoulderColour: 'secondary', collar: 'crossover', font: 'rounded', numberFill: 'white', outline: 'secondary', alt: 'black' }
  }),
  club({
    city: 'Halvard', nickname: 'Locomotives', abbreviation: 'HAL', colours: [0x3c3c3c, 0x2f8fce, 0xc0c0c0], division: 2,
    affiliate: { city: 'Roundhouse', nickname: 'Brakemen', abbreviation: 'RHB' },
    character: 'railway', founded: 1922,
    note: 'Railway junction city of roundhouses and switching yards; the Locomotives began as the railroad shop team. Heavy and relentless.',
    crest: ['wordmark', 'steam engine front with headlamp', 'A gunmetal wordmark over the front of a steam engine, silver headlamp and a blue cowcatcher.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't1 s3 t1 s3 t1', sleeve: 't1 s3 t1', socks: 's3 t1 s3', shoulders: 'yoke', shoulderColour: 'tertiary', collar: 'vNeck', font: 'block', numberFill: 'secondary', outline: 'tertiary', alt: 'heritage' }
  }),
  club({
    city: 'Westmark', nickname: 'Drifters', abbreviation: 'WMK', colours: [0x6b4e9b, 0x00c2a8, 0x0a0a0a], division: 2,
    affiliate: { city: 'Tumbleweed Flats', nickname: 'Mavericks', abbreviation: 'TFM' },
    character: 'expansion', founded: 2004,
    note: 'Newest club in the league, from a fast-growing high-plains city; drifters are the snow that piles across its highways. Restless and modern.',
    crest: ['pennant', 'snow drift swirl over a highway marker', 'A purple pennant with a teal drift swirl curling over a black highway shield.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's1 k3 s1', sleeve: 'k3 s1', socks: 's1 k3 s1', shoulders: 'capeYoke', shoulderColour: 'black', collar: 'vNeckInsert', font: 'angular', numberFill: 'secondary', outline: 'black', alt: 'black' }
  }),
  club({
    city: 'Ore Harbor', nickname: 'Prospectors', abbreviation: 'ORE', colours: [0x6d4c41, 0x5bc0eb, 0xfaa916], division: 2,
    affiliate: { city: 'Taconite Bay', nickname: 'Drillers', abbreviation: 'TCB' },
    character: 'lakeside', founded: 1933,
    note: 'Iron-ore shipping town on a great cold lake; prospectors found the ore that built its docks. Stubborn, defensive, proud of it.',
    crest: ['shield', 'gold pan and pickaxe', 'An ore-brown shield with a gold prospector’s pan held over a lake-blue pickaxe.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 s3 t2', sleeve: 's3 t2', socks: 't2 s3 t2', shoulders: 'none', collar: 'crew', font: 'block', numberFill: 'secondary', outline: 'white', alt: 'third' }
  }),
  club({
    city: 'Ravenmoor', nickname: 'Twisters', abbreviation: 'RVM', colours: [0x5a6b2f, 0xe5e059, 0x101820], division: 2,
    affiliate: { city: 'Hailstone', nickname: 'Thunderheads', abbreviation: 'HST' },
    character: 'prairie', founded: 1983,
    note: 'Tornado-alley town that rebuilt after the big storm of its founding year. The club celebrates every win with the siren.',
    crest: ['triangle', 'funnel cloud over a barn', 'An olive triangle with a yellow funnel cloud twisting down to a small black barn.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's1 b1 s1 b1 s1 b1 s1', sleeve: 's1 b1 s1', socks: 's1 b1 s1 b1 s1', shoulders: 'contrastShoulders', shoulderColour: 'tertiary', collar: 'vNeck', font: 'condensed', numberFill: 'secondary', outline: 'tertiary', alt: 'colourSwap' }
  }),
  club({
    city: 'Kingfir', nickname: 'Timberjacks', abbreviation: 'KFR', colours: [0x1b4d3e, 0x8fb8de, 0xf26b38], division: 3,
    affiliate: { city: 'Fernglen', nickname: 'Sawyers', abbreviation: 'FGS' },
    character: 'forest', founded: 1966,
    note: 'Rain-forest logging town of giant firs on the north coast; the timberjacks top the tallest trees. Rugged, outdoorsy, rain-soaked crowd.',
    crest: ['shield', 'climbing spurs and a fir', 'A fir-green shield with a pale-blue fir tree and orange climbing spurs crossed at its base.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's2 t2 s2', sleeve: 's2 t2 s2', socks: 's2 t2', shoulders: 'yoke', shoulderColour: 'tertiary', collar: 'laceUp', font: 'serif', numberFill: 'secondary', outline: 'tertiary', alt: 'heritage', heritageBase: 'secondary' }
  }),
  club({
    city: 'Sundown Springs', nickname: 'Scorpions', abbreviation: 'SUN', colours: [0xd1495b, 0x2b2d42, 0xedae49], division: 3,
    affiliate: { city: 'Dry Wash', nickname: 'Gilas', abbreviation: 'DWG' },
    character: 'desert', founded: 1999,
    note: 'Resort-desert city of hot springs and red sunsets, scorpions under every rock. An expansion-era club that sells the sunset.',
    crest: ['diamond', 'scorpion with raised tail', 'A sunset-red diamond with a charcoal scorpion, its tail raised over an amber sun.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 't2 s3', sleeve: 's3 t2', socks: 't2 s3', shoulders: 'capeYoke', shoulderColour: 'secondary', collar: 'vNeck', font: 'angular', numberFill: 'white', outline: 'secondary', alt: 'third' }
  }),
  club({
    city: 'Cinderpeak', nickname: 'Embers', abbreviation: 'CIN', colours: [0x2b2118, 0xe4572e, 0x76b041], division: 3,
    affiliate: { city: 'Ashfall Basin', nickname: 'Magma', abbreviation: 'ABM' },
    character: 'mountain', founded: 1975,
    note: 'Town on the slopes of a smoking volcano, rebuilt in its ash. Embers glow long after the fire; so do the club’s comebacks.',
    crest: ['triangle', 'volcano with glowing embers', 'A dark-ash triangle with an orange volcano cone throwing embers, a green slope at the base.', ['primary', 'secondary', 'tertiary']],
    look: { hem: 's5 t1', sleeve: 't1 s5', socks: 's5 t1', shoulders: 'yoke', shoulderColour: 'secondary', collar: 'crew', font: 'angular', numberFill: 'secondary', outline: 'white', alt: 'colourSwap' }
  })
]

export const CONFERENCE_NAMES: readonly string[] = ['Eastern', 'Western']
export const DIVISION_NAMES: readonly string[] = ['Atlantic', 'Metro', 'Central', 'Pacific']
