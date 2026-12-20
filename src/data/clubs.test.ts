import { describe, expect, it } from 'vitest'
import { FRANCHISES } from './clubs'

// Real NHL and AHL nicknames (2025-26) — the fictional DB must never use one.
const REAL_NICKNAMES = [
  'Bruins', 'Sabres', 'Red Wings', 'Panthers', 'Canadiens', 'Senators', 'Lightning', 'Maple Leafs', 'Hurricanes',
  'Blue Jackets', 'Devils', 'Islanders', 'Rangers', 'Flyers', 'Penguins', 'Capitals', 'Blackhawks', 'Avalanche',
  'Stars', 'Wild', 'Predators', 'Blues', 'Jets', 'Mammoth', 'Ducks', 'Flames', 'Oilers', 'Kings', 'Sharks', 'Kraken',
  'Canucks', 'Golden Knights', 'Coyotes',
  'Checkers', 'Wolf Pack', 'Bears', 'Phantoms', 'Thunderbirds', 'Monsters', 'Rocket', 'Americans', 'Crunch', 'Marlies',
  'Comets', 'Wolves', 'Griffins', 'Moose', 'Admirals', 'IceHogs', 'Condors', 'Wranglers', 'Firebirds', 'Eagles',
  'Silver Knights', 'Reign', 'Gulls', 'Barracuda', 'Roadrunners'
]

const rgb = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
/** "Redmean" weighted RGB distance — a cheap perceptual colour difference. */
function colourDistance(a: number, b: number): number {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b)
  const rm = (r1 + r2) / 2
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2)
}

describe('fictional franchises', () => {
  it('has 32 clubs, 8 per division, unique names and abbreviations', () => {
    expect(FRANCHISES).toHaveLength(32)
    for (const d of [0, 1, 2, 3]) expect(FRANCHISES.filter((f) => f.division === d)).toHaveLength(8)
    const names = FRANCHISES.map((f) => `${f.city} ${f.nickname}`)
    expect(new Set(names).size).toBe(32)
    expect(new Set(FRANCHISES.map((f) => f.nickname)).size).toBe(32)
    expect(new Set(FRANCHISES.map((f) => f.city)).size).toBe(32)
    const abbrs = [...FRANCHISES.map((f) => f.abbreviation), ...FRANCHISES.map((f) => f.affiliate!.abbreviation)]
    expect(new Set(abbrs).size).toBe(64)
    expect(new Set(FRANCHISES.map((f) => `${f.affiliate!.city} ${f.affiliate!.nickname}`)).size).toBe(32)
  })

  it('never uses a real NHL or AHL nickname', () => {
    for (const f of FRANCHISES) {
      expect(REAL_NICKNAMES).not.toContain(f.nickname)
      expect(REAL_NICKNAMES).not.toContain(f.affiliate!.nickname)
    }
  })

  it('no two clubs wear near-identical primary + secondary colours', () => {
    let min = Infinity, pair = ''
    for (let i = 0; i < FRANCHISES.length; i++) {
      for (let j = i + 1; j < FRANCHISES.length; j++) {
        const a = FRANCHISES[i]!, b = FRANCHISES[j]!
        const same = colourDistance(a.primary, b.primary) + colourDistance(a.secondary, b.secondary)
        const swapped = colourDistance(a.primary, b.secondary) + colourDistance(a.secondary, b.primary)
        const d = Math.min(same, swapped)
        if (d < min) { min = d; pair = `${a.nickname}/${b.nickname}` }
      }
    }
    expect(min, `closest pair ${pair}`).toBeGreaterThanOrEqual(150)
  })

  it('every club has a full identity with three distinct, distinctive kits', () => {
    const homeSigs = new Set<string>()
    for (const f of FRANCHISES) {
      const id = f.identity!
      expect(f.tertiary).toBeTypeOf('number')
      expect(id.note.length).toBeGreaterThan(40)
      expect(id.crest.description.length).toBeGreaterThan(20)
      const { home, away, alternate } = id.kits
      expect(home.base).toBe('primary')
      expect(away.base).toBe('white')
      expect(alternate.base).not.toBe('primary')
      expect(alternate.base).not.toBe('white')
      // A stripe the same colour as its own body would be invisible.
      for (const k of [home, away, alternate]) {
        for (const band of [...k.hem, ...k.sleeve, ...k.socks.stripes]) expect(band.colour).not.toBe(k.base)
        expect(k.numbers.fill).not.toBe(k.base)
      }
      homeSigs.add(JSON.stringify([home.hem, home.sleeve, home.shoulders.style, home.collar.style, home.numbers.font]))
    }
    expect(homeSigs.size).toBe(32)
  })
})
