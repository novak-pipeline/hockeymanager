/**
 * Series stories (docs/PLAYOFFS.md §1): the state machine of a best-of-seven,
 * storylines that exist only when the series lines show them, and the prose
 * gates from the game-writing skill (no unfilled slots, no regular-season
 * talk, no banned tells, no one sentence shape dominating).
 */
import { describe, expect, it } from 'vitest'
import type { ContentUse } from './contentEngine'
import { REGULAR_SEASON_TALK } from './prose'
import {
  memoryCallback,
  memoryHeadline,
  memoryOf,
  lastSpringLine,
  seriesLabel,
  seriesLeaders,
  seriesNotes,
  seriesState,
  seriesStorylines,
  stakesLabel,
  writeCupMail,
  writeHandshake,
  writeSeriesDecided,
  writeSeriesGameNote,
  writeSeriesPreview,
  type PlayoffMemoryKind,
  type PreviewFacts,
  type SeriesFacts,
  type SeriesGameFact,
} from './seriesStory'

const HIGH = { id: 'col', name: 'Colorado Avalanche', short: 'Colorado', abbr: 'COL', seed: 1 }
const LOW = { id: 'stl', name: 'St. Louis Blues', short: 'St. Louis', abbr: 'STL', seed: 8 }

/** Games from a W/L string, from the high seed's side ('H' = high seed won). */
function games(seq: string, ot = ''): SeriesGameFact[] {
  return [...seq].map((c, i) => {
    const n = i + 1
    const highHome = n <= 2 || (n > 4 && n % 2 === 1)
    const homeId = highHome ? 'col' : 'stl'
    const awayId = highHome ? 'stl' : 'col'
    const winner = c === 'H' ? 'col' : 'stl'
    return { n, homeId, awayId, homeGoals: winner === homeId ? 3 : 2, awayGoals: winner === homeId ? 2 : 3, ot: ot[i] === 'o' }
  })
}

function facts(seq: string, extra: Partial<SeriesFacts> = {}, ot = ''): SeriesFacts {
  return {
    seriesId: `po-2025-r1-s${seq.length}${seq}`,
    round: 1,
    roundName: 'First Round',
    toWin: 4,
    high: HIGH,
    low: LOW,
    games: games(seq, ot),
    players: [],
    otGoals: [],
    seasonLeaders: { col: { id: 'mack', name: 'Nathan MacKinnon', pts: 110 }, stl: { id: 'kyrou', name: 'Jordan Kyrou', pts: 70 } },
    ...extra,
  }
}

const nr = (): { ledger: ContentUse[]; year: number; day: number } => ({ ledger: [], year: 2025, day: 200 })

const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscor\w*|showcas\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message|game-changer|not just\b/i
const UNFILLED = /\{[a-zA-Z.]+\}|undefined|NaN|\bnull\b/

describe('series state', () => {
  it('reads the score, the stakes and the next home side', () => {
    expect(seriesState(facts('')).next).toMatchObject({ n: 1, stakes: 'opener', homeId: 'col' })
    expect(seriesState(facts('HH')).next).toMatchObject({ n: 3, stakes: 'normal', homeId: 'stl' })
    const s31 = seriesState(facts('HHLH'))
    expect(s31.next).toMatchObject({ n: 5, stakes: 'elimination', homeId: 'col', facingElimination: 'stl' })
    expect(seriesState(facts('HHLLHL')).next).toMatchObject({ n: 7, stakes: 'game7', homeId: 'col' })
    expect(seriesState(facts('HHHH'))).toMatchObject({ finished: true, winnerId: 'col' })
  })

  it('knows a 3-1 comeback in progress and completed', () => {
    expect(seriesState(facts('HHLH')).comebackId).toBeNull()
    expect(seriesState(facts('HHLHLL')).comebackId).toBe('stl')
    expect(seriesState(facts('HHLHLLL'))).toMatchObject({ finished: true, winnerId: 'stl', comebackId: 'stl' })
    // A 3-1 lead held is no comeback.
    expect(seriesState(facts('HHLHH')).comebackId).toBeNull()
  })

  it('labels the bracket', () => {
    expect(seriesLabel(facts(''))).toBe('Game 1 next')
    expect(seriesLabel(facts('HL'))).toBe('Tied 1-1')
    expect(seriesLabel(facts('HHL'))).toBe('Colorado lead 2-1')
    expect(seriesLabel(facts('HHHH'))).toBe('Colorado sweep')
    expect(seriesLabel(facts('LLHLL'))).toBe('St. Louis win 4-1')
    expect(stakesLabel(facts('HHLH'))).toBe('Game 5 · Colorado can close it out')
    expect(stakesLabel(facts('HHLLHL'))).toBe('Game 7')
    expect(stakesLabel(facts('HHHH'))).toBe('')
  })
})

describe('storylines are receipts', () => {
  it('a hot goalie, a quiet star, a hitter, an overtime winner', () => {
    const f = facts('LLH', {
      players: [
        { id: 'binn', name: 'Jordan Binnington', teamId: 'stl', pos: 'G', gp: 3, g: 0, a: 0, hits: 0, sa: 110, sv: 105 },
        { id: 'mack', name: 'Nathan MacKinnon', teamId: 'col', pos: 'C', gp: 3, g: 0, a: 0, hits: 2, sa: 0, sv: 0 },
        { id: 'faulk', name: 'Justin Faulk', teamId: 'stl', pos: 'D', gp: 3, g: 0, a: 1, hits: 14, sa: 0, sv: 0 },
      ],
      otGoals: [{ n: 2, scorerId: 'kyrou', name: 'Jordan Kyrou', teamId: 'stl', period: 5 }],
    })
    const kinds = seriesNotes(f).map((n) => n.kind)
    expect(kinds).toEqual(expect.arrayContaining(['hotGoalie', 'starQuiet', 'hitter', 'otHero']))
    const lines = seriesStorylines(f, 4)
    expect(lines.join(' ')).toMatch(/Binnington/)
    expect(lines.join(' ')).toMatch(/double overtime/)
    for (const l of lines) expect(l).not.toMatch(UNFILLED)
  })

  it('nothing is claimed that the lines do not show', () => {
    const f = facts('HL', {
      players: [
        { id: 'g1', name: 'Goalie One', teamId: 'col', pos: 'G', gp: 2, g: 0, a: 0, hits: 0, sa: 60, sv: 58 }, // 2 GP: too few
        { id: 'mack', name: 'Nathan MacKinnon', teamId: 'col', pos: 'C', gp: 2, g: 0, a: 0, hits: 1, sa: 0, sv: 0 }, // 2 GP: too few
      ],
    })
    expect(seriesNotes(f)).toEqual([])
  })

  it('leaders for the screen', () => {
    const f = facts('H', { players: [
      { id: 'a', name: 'A Skater', teamId: 'col', pos: 'C', gp: 1, g: 2, a: 1, hits: 3, sa: 0, sv: 0 },
      { id: 'g', name: 'A Goalie', teamId: 'stl', pos: 'G', gp: 1, g: 0, a: 0, hits: 0, sa: 30, sv: 27 },
    ] })
    const l = seriesLeaders(f)
    expect(l.find((x) => x.label === 'Points')).toMatchObject({ name: 'A Skater', line: '2G 1A' })
    expect(l.find((x) => x.label === 'STL goal')).toMatchObject({ line: '.900 (1 GP)' })
  })
})

describe('the writing', () => {
  const SEQS = ['H', 'L', 'HH', 'LL', 'HL', 'HHL', 'LLH', 'HHH', 'LLL', 'HHLL', 'HHLH', 'LLHL', 'HHLHL', 'LLHLH', 'HHLLHL', 'HHLHLL']

  it('the game note: every series state, from both sides, filled and true to the playoffs', () => {
    const shapes = new Map<string, number>()
    let total = 0
    for (const seq of SEQS) {
      for (const us of ['col', 'stl']) {
        const ledger: ContentUse[] = []
        const out = writeSeriesGameNote(facts(seq), us, { ledger, year: 2025, day: 200 })
        expect(out.body.length).toBeGreaterThan(0)
        expect(out.body).not.toMatch(UNFILLED)
        expect(out.body).not.toMatch(BANNED)
        expect(out.body).not.toMatch(REGULAR_SEASON_TALK)
        const first = out.body.split('. ')[0]!.replace(/\d/g, '#').replace(/\b[A-Z][a-zA-Z.]+\b/g, 'N')
        shapes.set(first, (shapes.get(first) ?? 0) + 1)
        total++
      }
    }
    // Dominance gate: no one sentence shape carries more than a third of the states.
    for (const [, n] of shapes) expect(n / total).toBeLessThan(0.34)
  })

  it('the note says what the next game means', () => {
    expect(writeSeriesGameNote(facts('HHLH'), 'stl', null).body).toMatch(/Game 5|over|go home|lockers|elimination/i)
    expect(writeSeriesGameNote(facts('HHLLHL'), 'col', null).body).toMatch(/Game 7|One game|distance/)
    expect(writeSeriesGameNote(facts('HHL'), 'col', null).tag).toBe('Lead 2-1')
    expect(writeSeriesGameNote(facts('HHL'), 'stl', null).tag).toBe('Trail 1-2')
  })

  it('series decided: comeback, Game 7 in overtime, sweep, upset, ordinary', () => {
    const cases: Array<[string, Partial<SeriesFacts>, string, RegExp]> = [
      ['HHLHLLL', {}, '', /3-1|1-3|comeback/i],
      ['HHLLHLH', { otGoals: [{ n: 7, scorerId: 'x', name: 'Cale Makar', teamId: 'col', period: 4 }] }, '      o', /Game 7|overtime/],
      ['HHHH', {}, '', /sweep|Four straight|swept/i],
      ['LLHLL', {}, '', /upset|seed|out/i],
      ['HHLHH', {}, '', /Colorado|St\. Louis/],
    ]
    for (const [seq, extra, ot, re] of cases) {
      const d = writeSeriesDecided(facts(seq, extra, ot), nr())!
      expect(d).not.toBeNull()
      const text = `${d.headline} ${d.body}`
      expect(text).toMatch(re)
      expect(text).not.toMatch(UNFILLED)
      expect(text).not.toMatch(BANNED)
    }
  })

  it('the handshake line rotates through the ledger', () => {
    const ledger: ContentUse[] = []
    const seen = new Set<string>()
    for (let i = 0; i < 4; i++) {
      const t = writeHandshake({ won: true, ourCaptain: 'Nathan MacKinnon', theirCaptain: 'Brayden Schenn', oppName: 'St. Louis Blues', games: '4–1', key: `s${i}` }, { ledger, year: 2025, day: 200 + i })
      expect(t).not.toMatch(UNFILLED)
      seen.add(t)
    }
    expect(seen.size).toBe(4)
  })

  it('the preview: lede, season series, goalies, injuries, history and the picks', () => {
    const p: PreviewFacts = {
      seriesId: 'po-2025-r1-s1', roundName: 'First Round', round: 1,
      us: { ...HIGH, points: 112, gf: 290, ga: 220, gp: 82 },
      them: { ...LOW, points: 92, gf: 250, ga: 245, gp: 82 },
      seasonSeries: { w: 2, l: 1, otl: 0 },
      ourGoalie: { name: 'Mackenzie Blackwood', gp: 50, svPct: 0.914 },
      theirGoalie: { name: 'Jordan Binnington', gp: 58, svPct: 0.902 },
      ourStar: { name: 'Nathan MacKinnon', pts: 110 },
      theirStar: { name: 'Jordan Kyrou', pts: 70 },
      ourInjured: ['Devon Toews'], theirInjured: [],
      history: [{ year: 2022, winnerShort: 'Colorado', games: '4-2' }],
      memory: null, fights: 2,
      pundit: { name: 'Sam Carver', outlet: 'The Daily Gazette' }, model: { name: 'PuckModel' },
    }
    const out = writeSeriesPreview(p, nr())
    expect(out.headline).toBe('Series preview: Colorado vs St. Louis')
    for (const re of [/home ice|at home|host/i, /2-1/, /Blackwood/, /Binnington/, /Toews/, /2022/, /Sam Carver/, /PuckModel/, /two fights/]) expect(out.body).toMatch(re)
    expect(out.body).not.toMatch(UNFILLED)
    expect(out.body).not.toMatch(BANNED)
    // A memory replaces the plain history line.
    const withMem = writeSeriesPreview({ ...p, memory: { year: 2024, kind: 'collapse', games: '3-4' } }, null)
    expect(withMem.body).toMatch(/3-1 series lead/)
  })
})

describe('memories', () => {
  it('are dated by the spring they were played in', () => {
    const m = { year: 2026, kind: 'sweptBy' as const, games: '0-4' }
    expect(memoryCallback(m, 'Buffalo', 'Detroit', 2027)).toBe('Last spring Buffalo swept Detroit out in four.')
    expect(memoryCallback(m, 'Buffalo', 'Detroit', 2028)).toBe('In 2027 Buffalo swept Detroit out in four.')
  })

  it('a finished series of ours leaves the memory it earned', () => {
    expect(memoryOf(facts('HHLHLLL'), 'col', 2025, false)?.kind).toBe('collapse')
    expect(memoryOf(facts('HHLHLLL'), 'stl', 2025, false)?.kind).toBe('comebackWin')
    expect(memoryOf(facts('HHHH'), 'stl', 2025, false)?.kind).toBe('sweptBy')
    expect(memoryOf(facts('HHLHH'), 'col', 2025, false)).toBeNull()
    expect(memoryOf(facts('HHLHH'), 'col', 2025, true)?.kind).toBe('cup')
    const g7 = memoryOf(facts('HHLLHLH', { otGoals: [{ n: 7, scorerId: 'm', name: 'Cale Makar', teamId: 'col', period: 4 }] }, '      o'), 'stl', 2025, false)
    expect(g7).toMatchObject({ kind: 'game7OtLoss', playerName: 'Cale Makar' })
  })

  it('every memory reads back as a filled sentence', () => {
    const kinds: PlayoffMemoryKind[] = ['comebackWin', 'collapse', 'game7OtWin', 'game7OtLoss', 'game7Win', 'game7Loss', 'sweepWin', 'sweptBy', 'cup', 'finalLoss']
    for (const kind of kinds) {
      const m = { year: 2025, round: 2, roundName: 'Second Round', oppId: 'dal', oppShort: 'Dallas', kind, games: '4-3', playerName: 'Miro Heiskanen' }
      for (const t of [memoryCallback(m, 'Dallas', 'Colorado', 2026), lastSpringLine(m, 'Colorado'), memoryHeadline(m)]) {
        expect(t).not.toMatch(UNFILLED)
        expect(t.length).toBeGreaterThan(10)
      }
    }
  })
})

describe('the Cup', () => {
  it('ours carries the GM on the engraving; theirs says how our spring ended', () => {
    const ours = writeCupMail({ year: 2026, ours: true, champ: 'Colorado Avalanche', games: '4-2', finalOpp: 'Washington Capitals', captain: 'Gabriel Landeskog', second: 'Nathan MacKinnon', gmName: 'Jordan Reyes', dressed: 24, priorTitles: [2022] }, nr())
    expect(ours.body).toMatch(/Jordan Reyes, General Manager/)
    expect(ours.body).toMatch(/second title; the last was 2022/)
    const theirs = writeCupMail({ year: 2026, ours: false, champ: 'Carolina Hurricanes', games: '4-3', finalOpp: 'Minnesota Wild', captain: 'Jordan Staal', ourSpring: 'went out in the First Round' }, null)
    expect(theirs.body).toMatch(/Your club went out in the First Round/)
    for (const t of [ours.headline, ours.body, theirs.headline, theirs.body]) expect(t).not.toMatch(UNFILLED)
  })
})
