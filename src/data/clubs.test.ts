import { describe, expect, it } from 'vitest'
import type { KitColour, KitSpec } from '@domain'
import { FRANCHISES, type CityName } from './clubs'

// Real NHL nicknames (2025-26), their common short forms, and AHL nicknames:
// the fictional clubs may share a real club's city but never its name.
const REAL_NICKNAMES = [
  'Bruins', 'Sabres', 'Red Wings', 'Panthers', 'Canadiens', 'Senators', 'Lightning', 'Maple Leafs', 'Hurricanes',
  'Blue Jackets', 'Devils', 'Islanders', 'Rangers', 'Flyers', 'Penguins', 'Capitals', 'Blackhawks', 'Avalanche',
  'Stars', 'Wild', 'Predators', 'Blues', 'Jets', 'Mammoth', 'Ducks', 'Flames', 'Oilers', 'Kings', 'Sharks', 'Kraken',
  'Canucks', 'Golden Knights', 'Coyotes', 'Leafs', 'Habs', 'Pens', 'Bolts', 'Canes', 'Caps', 'Sens', 'Preds', 'Knights',
  'Checkers', 'Wolf Pack', 'Bears', 'Phantoms', 'Thunderbirds', 'Monsters', 'Rocket', 'Americans', 'Crunch', 'Marlies',
  'Comets', 'Wolves', 'Griffins', 'Moose', 'Admirals', 'IceHogs', 'Condors', 'Wranglers', 'Firebirds', 'Eagles',
  'Silver Knights', 'Reign', 'Gulls', 'Barracuda', 'Roadrunners',
  // ECHL (2025-26), the WHA, and famous defunct NHL/early-pro names: never reused either.
  'Cyclones', 'Everblades', 'Fuel', 'Grizzlies', 'Gladiators', 'Heartlanders', 'Icemen', 'Komets', 'Mavericks', 'Nailers',
  'Railers', 'Royals', 'Rush', 'Solar Bears', 'Steelheads', 'Stingrays', 'Swamp Rabbits', 'Thunder', 'Walleye',
  'Ghost Pirates', 'Lions', 'Bison', 'Knight Monsters', 'Mariners', 'Aeros', 'Nordiques', 'Whalers', 'Racers', 'Crusaders',
  'Cougars', 'Fighting Saints', 'Stingers', 'Toros', 'Cowboys', 'Stags', 'Golden Blades', 'Screaming Eagles', 'Blazers',
  'Seals', 'Scouts', 'Barons', 'Thrashers', 'Quakers', 'Pirates', 'Maroons', 'Rockies', 'Millionaires', 'Metropolitans',
  'Falcons', 'Steel'
]

// Owner direction 2026-12-20: the 32 real NHL places, one each (New York twice),
// in their real division (0 Atlantic, 1 Metropolitan, 2 Central, 3 Pacific).
const REAL_DIVISION: Record<string, number> = {
  Boston: 0, Buffalo: 0, Detroit: 0, Florida: 0, Montreal: 0, Ottawa: 0, 'Tampa Bay': 0, Toronto: 0,
  Carolina: 1, Columbus: 1, 'New Jersey': 1, 'New York': 1, Philadelphia: 1, Pittsburgh: 1, Washington: 1,
  Chicago: 2, Colorado: 2, Dallas: 2, Minnesota: 2, Nashville: 2, 'St. Louis': 2, Utah: 2, Winnipeg: 2,
  Anaheim: 3, Calgary: 3, Edmonton: 3, 'Los Angeles': 3, 'San Jose': 3, Seattle: 3, Vancouver: 3, Vegas: 3
}

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
/** "Redmean" weighted RGB distance — a cheap perceptual colour difference. */
function colourDistance(a: number, b: number): number {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b)
  const rm = (r1 + r2) / 2
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2)
}
function resolve(f: CityName, kit: KitSpec, c: KitColour): number {
  const role = c === 'base' ? kit.base : c
  return role === 'primary' ? f.primary : role === 'secondary' ? f.secondary : role === 'tertiary' ? f.tertiary! : role === 'white' ? 0xffffff : 0x000000
}
const patternOf = (k: KitSpec): string => JSON.stringify([k.hem, k.sleeve, k.shoulders.style, k.collar.style, k.numbers.font])

describe('fictional franchises', () => {
  it('has the 32 NHL places in their real divisions, 8 per division, unique names and abbreviations', () => {
    expect(FRANCHISES).toHaveLength(32)
    for (const d of [0, 1, 2, 3]) expect(FRANCHISES.filter((f) => f.division === d)).toHaveLength(8)
    for (const f of FRANCHISES) expect(f.division, f.city).toBe(REAL_DIVISION[f.city])
    expect(FRANCHISES.filter((f) => f.city === 'New York')).toHaveLength(2)
    expect(new Set(FRANCHISES.map((f) => f.city)).size).toBe(31)
    expect(new Set(FRANCHISES.map((f) => `${f.city} ${f.nickname}`)).size).toBe(32)
    expect(new Set(FRANCHISES.map((f) => f.nickname)).size).toBe(32)
    const abbrs = [...FRANCHISES.map((f) => f.abbreviation), ...FRANCHISES.map((f) => f.affiliate!.abbreviation)]
    expect(new Set(abbrs).size).toBe(64)
    expect(new Set(FRANCHISES.map((f) => `${f.affiliate!.city} ${f.affiliate!.nickname}`)).size).toBe(32)
  })

  it('never uses a real NHL or AHL nickname', () => {
    for (const f of FRANCHISES) {
      for (const real of REAL_NICKNAMES) {
        expect(f.nickname.toLowerCase(), f.city).not.toContain(real.toLowerCase())
        expect(f.affiliate!.nickname.toLowerCase()).not.toBe(real.toLowerCase())
      }
    }
  })

  it('clubs with near-identical real palettes are told apart by their kit pattern', () => {
    // The colours follow the real clubs, so some pairs (the black-and-gold ones,
    // the blue-and-white ones) are close; their sweaters must differ instead.
    for (let i = 0; i < FRANCHISES.length; i++) {
      for (let j = i + 1; j < FRANCHISES.length; j++) {
        const a = FRANCHISES[i]!, b = FRANCHISES[j]!
        const same = colourDistance(a.primary, b.primary) + colourDistance(a.secondary, b.secondary)
        const swapped = colourDistance(a.primary, b.secondary) + colourDistance(a.secondary, b.primary)
        if (Math.min(same, swapped) >= 150) continue
        const ka = a.identity!.kits, kb = b.identity!.kits
        expect(ka.home.hem, `${a.nickname}/${b.nickname}`).not.toEqual(kb.home.hem)
        expect(ka.home.shoulders.style === kb.home.shoulders.style && ka.home.collar.style === kb.home.collar.style,
          `${a.nickname}/${b.nickname} share shoulders and collar`).toBe(false)
        const altClose = colourDistance(resolve(a, ka.alternate, 'base'), resolve(b, kb.alternate, 'base')) < 60
        expect(altClose && a.identity!.alternateConcept === b.identity!.alternateConcept,
          `${a.nickname}/${b.nickname} share an alternate`).toBe(false)
      }
    }
  })

  it('every club has a full identity with three distinct, visible kits', () => {
    const homeSigs = new Set<string>()
    for (const f of FRANCHISES) {
      const id = f.identity!
      expect(f.tertiary).toBeTypeOf('number')
      expect(id.note.length).toBeGreaterThan(40)
      expect(id.crest.description.length).toBeGreaterThan(20)
      const { home, away, alternate } = id.kits
      expect(home.base).toBe('primary')
      expect(away.base).toBe('white')
      // The alternate is its own sweater: not the home colour, not a white away.
      expect(colourDistance(resolve(f, alternate, 'base'), f.primary), `${f.nickname} alternate vs home`).toBeGreaterThan(60)
      expect(colourDistance(resolve(f, alternate, 'base'), 0xffffff), `${f.nickname} alternate vs away`).toBeGreaterThan(60)
      for (const [name, k] of [['home', home], ['away', away], ['alternate', alternate]] as const) {
        const body = resolve(f, k, 'base')
        // Every stripe and the numbers must actually show on the body colour.
        for (const band of [...k.hem, ...k.sleeve, ...k.socks.stripes]) {
          if (band.colour === 'base') continue
          expect(colourDistance(resolve(f, k, band.colour), body), `${f.nickname} ${name} stripe ${band.colour}`).toBeGreaterThan(60)
        }
        expect(colourDistance(resolve(f, k, k.numbers.fill), body), `${f.nickname} ${name} numbers`).toBeGreaterThan(60)
      }
      homeSigs.add(patternOf(home))
    }
    expect(homeSigs.size).toBe(32)
  })
})
