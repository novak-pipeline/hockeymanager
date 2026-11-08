/**
 * Selection-day news: capped volume, every slot filled, no AI tells, and the
 * claims each story makes match the facts handed in.
 */
import { describe, expect, it } from 'vitest'
import type { IntlEventKind } from '@domain'
import { SELECTION_CAPS, SELECTION_MAX_ITEMS, selectionNews, type DeclineFact, type NationSquadFact, type SnubFact } from './intlNews'

const NATIONS = ['Canada', 'United States', 'Sweden', 'Finland', 'Russia', 'Czechia', 'Slovakia', 'Switzerland', 'Germany', 'Latvia', 'Denmark', 'Norway', 'Austria', 'France', 'Kazakhstan', 'Slovenia']
const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscore|highlight|showcase|foster|bolster|garner|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless|game-changer|elevate)\b|it's worth noting|only time will tell|remains to be seen|speaks volumes|sends a message/i

function field(n: number, opts: { nhlShare?: number; yoursEvery?: number } = {}): NationSquadFact[] {
  return NATIONS.slice(0, n).map((nation, ni) => ({
    nation,
    declinedCount: ni % 3,
    lastYearKnown: ni % 2 === 0,
    players: Array.from({ length: 25 }, (_, i) => ({
      playerId: `${nation}-${i}`, name: `${nation.slice(0, 3)} Player${i}`,
      position: i < 3 ? 'G' : i < 11 ? 'D' : i % 2 ? 'C' : 'W',
      age: 17 + (i % 3), club: `C${i}`, league: i < 25 * (opts.nhlShare ?? 0.5) ? 'NHL' : i % 2 ? 'SHL' : 'KHL',
      isYours: opts.yoursEvery !== undefined && (ni * 25 + i) % opts.yoursEvery === 0,
      returning: i % 4 === 0, firstCap: i % 7 === 0,
    })),
  }))
}

const snubs = (n: number, yoursEvery: number): SnubFact[] => Array.from({ length: n }, (_, i) => ({
  playerId: `s${i}`, name: `Snub Player${i}`, nation: NATIONS[i % 6]!, position: i % 3 ? 'C' : 'D', club: `X${i}`,
  isYours: i % yoursEvery === 0, ...(i % 2 ? { seasonLine: `${40 + i} points in 70 games` } : {}),
  tookPlace: { name: `Last Man${i}`, club: 'LST' },
}))

const declines = (n: number, yoursEvery: number): DeclineFact[] => Array.from({ length: n }, (_, i) => ({
  playerId: `d${i}`, name: `Decline Player${i}`, nation: NATIONS[i % 8]!, club: `D${i}`, age: 30 + (i % 6),
  reason: (['injury', 'fatigue', 'veteran', 'contract', 'personal'] as const)[i % 5]!, isYours: i % yoursEvery === 0,
}))

const KINDS: IntlEventKind[] = ['worldJuniors', 'olympics', 'nationsCup', 'u18Worlds', 'worldChampionship', 'u18Summer']

describe('selection-day news', () => {
  it('caps the volume however big the field and however many of yours are in it', () => {
    for (const kind of KINDS) {
      const size = kind === 'worldChampionship' ? 16 : kind === 'olympics' ? 12 : kind === 'nationsCup' ? 4 : 10
      // Worst case: your men on every nation, dozens of snubs and declines.
      const items = selectionNews({ kind, eventLabel: `2026 ${kind}`, dates: 'May 15 – May 31', squads: field(size, { yoursEvery: 7 }), snubs: snubs(40, 2), declines: declines(60, 2) })
      expect(items.length).toBeLessThanOrEqual(SELECTION_MAX_ITEMS)
      const nationStories = items.filter((d) => d.kind === 'nation')
      expect(nationStories.length).toBeLessThanOrEqual(SELECTION_CAPS.majorNations + SELECTION_CAPS.yourNations)
      expect(items.filter((d) => d.kind === 'roundup').length).toBeLessThanOrEqual(1)
      expect(items.filter((d) => d.kind === 'snubs').length).toBeLessThanOrEqual(1)
      expect(items.filter((d) => d.kind === 'yourSnub').length).toBeLessThanOrEqual(SELECTION_CAPS.yourSnubs)
      expect(items.filter((d) => d.kind === 'yourDecline').length).toBeLessThanOrEqual(SELECTION_CAPS.yourDeclines)
      expect(items.filter((d) => d.kind === 'declines').length).toBe(kind === 'worldChampionship' ? 1 : 0)
    }
  })

  it('a typical day with none of yours: five nation stories, a roundup, the snubs — all digest wire', () => {
    const items = selectionNews({ kind: 'worldJuniors', eventLabel: '2026 World Juniors', dates: 'Dec 26 – Jan 5', squads: field(10), snubs: snubs(6, 1000).slice(1), declines: [] })
    expect(items.map((d) => d.kind)).toEqual(['nation', 'nation', 'nation', 'nation', 'nation', 'roundup', 'snubs'])
    expect(items.every((d) => d.digest)).toBe(true)
    // The roundup names every nation outside the top five.
    for (const n of NATIONS.slice(5, 10)) expect(items[5]!.body).toContain(n)
  })

  it('your men get their own high-salience stories, never folded away', () => {
    const items = selectionNews({ kind: 'worldJuniors', eventLabel: '2026 World Juniors', dates: 'Dec 26 – Jan 5', squads: field(10, { yoursEvery: 60 }), snubs: snubs(4, 2), declines: [] })
    const named = items.find((d) => d.kind === 'yoursNamed')!
    expect(named.salience).toBeGreaterThanOrEqual(55)
    expect(named.digest).toBe(false)
    const cut = items.filter((d) => d.kind === 'yourSnub')
    expect(cut.length).toBe(2)
    for (const c of cut) {
      expect(c.digest).toBe(false)
      expect(c.body).toMatch(/The last (forward|defenceman|goalie) taken was Last Man\d+ \(LST\)\./)
    }
    // A nation outside the top five carrying your man still gets its own story.
    const yourNations = new Set(field(10, { yoursEvery: 60 }).filter((s) => s.players.some((p) => p.isYours)).map((s) => s.nation))
    for (const n of yourNations) expect(items.some((d) => d.kind === 'nation' && d.headline.includes(n) || (d.kind === 'nation' && d.body.includes(n)))).toBe(true)
  })

  it('fills every slot, avoids the banned words, and tells the NHL share truthfully', () => {
    for (const kind of KINDS) for (const share of [0, 0.4, 1]) {
      const items = selectionNews({ kind, eventLabel: `2026 ${kind}`, dates: 'May 15 – May 31', squads: field(12, { nhlShare: share, yoursEvery: 13 }), snubs: snubs(5, 3), declines: declines(7, 4) })
      for (const d of items) {
        const text = `${d.headline} ${d.body}`
        expect(text).not.toMatch(/[{}]|undefined|NaN|\.\./)
        expect(text).not.toMatch(BANNED)
        if (share === 1) expect(text).not.toMatch(/the rest play in|The others come from|No big-leaguer/)
        if (share === 0) expect(text).not.toMatch(/\d+ of the \d+ play in the league|come from league clubs/)
      }
    }
  })

  it('says nothing about last year when this save has no record of it', () => {
    for (const kind of ['worldJuniors', 'u18Worlds', 'u18Summer'] as const) {
      const squads = field(5)
      const items = selectionNews({ kind, eventLabel: `2026 ${kind}`, dates: 'Dec 26 – Jan 5', squads, snubs: [], declines: [] })
      for (const sq of squads) {
        const story = items.find((d) => d.kind === 'nation' && (d.headline.includes(sq.nation) || d.body.startsWith(sq.nation) || d.body.includes(`${sq.nation}'`)))
        if (!story || sq.lastYearKnown) continue
        expect(story.body).not.toMatch(/last year/)
      }
    }
  })

  it('is stable: the same day reads the same', () => {
    const a = selectionNews({ kind: 'olympics', eventLabel: '2026 Winter Olympics', dates: 'Feb 8 – Feb 24', squads: field(12), snubs: snubs(3, 9), declines: [] })
    const b = selectionNews({ kind: 'olympics', eventLabel: '2026 Winter Olympics', dates: 'Feb 8 – Feb 24', squads: field(12), snubs: snubs(3, 9), declines: [] })
    expect(a).toEqual(b)
    // …and the five nation stories do not all open the same way.
    const ledes = new Set(a.filter((d) => d.kind === 'nation').map((d) => d.body.split(' ').slice(0, 3).join(' ').replace(/^(Canada|United States|Sweden|Finland|Russia)/, 'X')))
    expect(ledes.size).toBeGreaterThanOrEqual(2)
  })
})
