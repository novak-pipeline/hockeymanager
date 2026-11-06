import { describe, expect, it } from 'vitest'
import { gradeDraftClass, regradeClass, type DraftClassRecord, type DraftClubFacts, type GradedPick, type PickOutcome } from '@engine/career/draftGrades'
import type { ContentUse } from './contentEngine'
import { DRAFT_GRADE_POOLS, writeOwnPiece, writeRegrade, writeReportCard, writeReview, type DraftDesk } from './draftGradeWriter'

const NAMES = ['Ryan Hill', 'Mikko Saari', 'Jake Tanner', 'Oskar Lind', 'Liam Ward', 'Pavel Dorn', 'Theo Marsh', 'Carl Nyberg']
const POS = ['C', 'LW', 'D', 'RW', 'D', 'C', 'G', 'LW']

function wobble(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

function classFacts(spin: number, clubs = 32): DraftClubFacts[] {
  const out: DraftClubFacts[] = []
  for (let i = 0; i < clubs; i++) {
    const picks: GradedPick[] = []
    for (let r = 0; r < 7; r++) {
      const overall = r * clubs + i + 1
      const u = wobble(spin * 977 + overall)
      const rank = u > 0.94 ? null : Math.max(1, Math.round(overall + (u - 0.5) * (14 + overall * 0.9)))
      picks.push({
        playerId: `p${overall}`, name: `${NAMES[overall % 8]!.split(' ')[0]} ${NAMES[(overall * 3 + spin) % 8]!.split(' ')[1]}${overall}`,
        pos: POS[overall % 8]!, overall, round: r + 1, rank,
      })
    }
    if (i % 11 === 3) picks.length = 2
    if (i % 13 === 5) picks.length = 1
    out.push({
      teamId: `t${i}`, abbr: `T${i}`, name: `City${i} Club${i}s`, nick: `Club${i}s`, picks,
      thin: i % 3 === 0 ? 'D' : i % 3 === 1 ? 'C' : null,
    })
  }
  return out
}

const desk = (ledger: ContentUse[], key: string): DraftDesk => ({ seasonYear: 2030, day: 0, ledger, key })

const outcome = (id: string, gp: number, pts: number, rating: number, status: PickOutcome['status'] = 'league'): PickOutcome => ({
  playerId: id, gp, pts, wins: gp > 0 ? Math.floor(gp / 3) : 0, rating, role: rating >= 76 ? 'Top-six F' : 'Bottom-six F', status,
})

function record(spin: number, boardKind: 'analyst' | 'proxy' = 'analyst'): { rec: DraftClassRecord; outcomes: Map<string, PickOutcome> } {
  const g = gradeDraftClass(classFacts(spin))
  const rec: DraftClassRecord = {
    year: 2030, boardKind, userTeamId: 't0', writer: 'Sam Carver', byline: 'Sam Carver — The Daily Gazette', clubs: g.clubs,
    storylines: { stealId: g.stealId, reachId: g.reachId, argued: g.argued }, scoutReads: [], regrades: [], pieces: [],
  }
  const outcomes = new Map<string, PickOutcome>()
  for (const c of g.clubs) {
    for (const p of c.picks) {
      const u = wobble(spin * 31 + p.overall * 7)
      const played = u > 0.55 + Math.min(0.4, p.overall / 400)
      const statuses: PickOutcome['status'][] = ['farm', 'amateur', 'unsigned', 'lapsed', 'retired', 'gone']
      outcomes.set(p.playerId, played
        ? outcome(p.playerId, Math.round(u * 260), Math.round(u * u * 200), 60 + Math.round(u * 26))
        : outcome(p.playerId, 0, 0, 55, statuses[p.overall % 6]))
    }
  }
  return { rec, outcomes }
}

/** Reduce a sentence to its shape: names and numbers blanked. */
const shapeOf = (s: string): string => s.replace(/\b\d+(st|nd|rd|th)?\b/g, '#').replace(/\b[A-Z][a-z]+\d*\b/g, 'N').replace(/City\d+|Club\d+s/g, 'N')

const sentences = (t: string): string[] => t.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)

const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscore|highlight|showcase|foster|bolster|garner|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless|game-changer|elevate|notably|moreover|truly)\b|it's worth noting|only time will tell|remains to be seen|speaks volumes|sends a message|at the end of the day|a reminder that|not just|isn't about/i

describe('the pools', () => {
  it('carry no AI tells, no percentages and no raw ratings', () => {
    for (const [name, pool] of Object.entries(DRAFT_GRADE_POOLS)) {
      for (const v of pool) {
        expect(`${name}:${v.text}`).not.toMatch(BANNED)
        expect(v.text).not.toMatch(/%|—/)
      }
    }
  })

  it('ids are unique', () => {
    const ids = Object.values(DRAFT_GRADE_POOLS).flat().map((v) => v.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('siblings sit at equal specificity: no lone dominant variant', () => {
    for (const [name, pool] of Object.entries(DRAFT_GRADE_POOLS)) {
      const byCond = new Map<string, number>()
      for (const v of pool) {
        const k = JSON.stringify(v.conditions ?? {})
        byCond.set(k, (byCond.get(k) ?? 0) + 1)
      }
      for (const [k, n] of byCond) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('the report card', () => {
  it('reads clean across many classes, on both kinds of board', () => {
    for (let spin = 1; spin <= 12; spin++) {
      for (const kind of ['analyst', 'proxy'] as const) {
        const g = gradeDraftClass(classFacts(spin))
        const card = writeReportCard({ year: 2030, boardKind: kind, ...g }, desk([], `c${spin}${kind}`))
        expect(card.headline + card.body).not.toMatch(/\{|\}|undefined|NaN|\bnull\b|  |\.\.|th on the board at $/)
        expect(card.body).not.toMatch(/ ,| \./)
        for (const c of g.clubs) expect(card.body).toContain(`${c.name}: `)
        if (kind === 'proxy') expect(card.body).toMatch(/my own list/i)
        else expect(card.body).not.toMatch(/\bmy list\b|my own list/i)
      }
    }
  })

  it('no sentence shape dominates the club lines', () => {
    const shapes = new Map<string, number>()
    let total = 0
    for (let spin = 1; spin <= 6; spin++) {
      const ledger: ContentUse[] = []
      const g = gradeDraftClass(classFacts(spin))
      const card = writeReportCard({ year: 2030, boardKind: 'analyst', ...g }, desk(ledger, `d${spin}`))
      const lines = card.body.split('\n\n').filter((l) => /^City\d+ Club\d+s: /.test(l))
      for (const line of lines) {
        for (const s of sentences(line.replace(/^[^:]+: \S+ /, ''))) {
          const k = shapeOf(s)
          shapes.set(k, (shapes.get(k) ?? 0) + 1)
          total++
        }
      }
    }
    expect(total).toBeGreaterThan(200)
    expect(Math.max(...shapes.values()) / total).toBeLessThan(0.1)
  })

  it('adjacent clubs in one card do not share a sentence shape', () => {
    const g = gradeDraftClass(classFacts(3))
    const card = writeReportCard({ year: 2030, boardKind: 'analyst', ...g }, desk([], 'adj'))
    const lines = card.body.split('\n\n').filter((l) => /^City\d+ Club\d+s: /.test(l))
    const leads = lines.map((l) => shapeOf(sentences(l.replace(/^[^:]+: \S+ /, ''))[0] ?? ''))
    const repeats = leads.filter((l, i) => i > 0 && l === leads[i - 1]).length
    expect(repeats).toBeLessThanOrEqual(1)
  })

  it('never calls a graded club by a letter it did not get', () => {
    const g = gradeDraftClass(classFacts(4))
    const card = writeReportCard({ year: 2030, boardKind: 'analyst', ...g }, desk([], 'L'))
    for (const c of g.clubs) {
      if (c.letter === 'INC') continue
      expect(card.body).toContain(`${c.name}: ${c.letter}. `)
    }
  })
})

describe("the GM's piece", () => {
  it('reads clean for every club shape, with and without unsigned men', () => {
    for (let spin = 1; spin <= 6; spin++) {
      const g = gradeDraftClass(classFacts(spin))
      const graded = g.clubs.filter((c) => c.letter !== 'INC')
      graded.forEach((club, i) => {
        const unsigned = i % 3 === 0 ? [] : club.picks.slice(0, i % 3).map((p) => p.name)
        const piece = writeOwnPiece({
          year: 2030, boardKind: spin % 2 ? 'analyst' : 'proxy', club, place: i + 1, clubs: graded.length, writer: 'Sam Carver',
          unsigned, rightsTo: 'May 1, 2032',
        }, desk([], `o${spin}${i}`))
        expect(piece.headline + piece.body).not.toMatch(/\{|\}|undefined|NaN|\bnull\b|  |\.\./)
        expect(piece.headline + piece.body).toContain(club.letter)
        for (const p of club.picks) expect(piece.body).toContain(p.name)
        for (const n of unsigned) expect(piece.body).toContain(n)
      })
    }
  })

  it('says what is true of a club with no picks', () => {
    const facts = classFacts(1)
    facts[0] = { ...facts[0]!, picks: [] }
    const club = gradeDraftClass(facts).clubs.find((c) => c.teamId === 't0')!
    const piece = writeOwnPiece({ year: 2030, boardKind: 'analyst', club, place: 0, clubs: 31, writer: 'Sam Carver', unsigned: [] }, desk([], 'none'))
    expect(piece.body).not.toMatch(/\{|undefined|\bled by\b/)
    expect(piece.body.length).toBeGreaterThan(40)
  })
})

describe('the re-grade and the review', () => {
  it('read clean at three and five years, whatever became of the men', () => {
    for (let spin = 1; spin <= 10; spin++) {
      for (const years of [3, 5]) {
        const { rec, outcomes } = record(spin, spin % 2 ? 'analyst' : 'proxy')
        const regrade = regradeClass(rec, outcomes, years)
        const piece = writeRegrade({ record: rec, regrade, outcomes }, desk([], `g${spin}${years}`))
        expect(piece.headline + piece.body).not.toMatch(/\{|\}|undefined|NaN|\bnull\b|  |\.\.|\bhe has has\b/)
        expect(piece.body).toMatch(/ then, /)
        // The first-person voice and the old letter are the point of the piece.
        expect(piece.body).toMatch(/\bI\b/)
        rec.scoutReads = rec.clubs.find((c) => c.teamId === 't0')!.picks.map((p, i) => ({
          playerId: p.playerId, name: p.name, scoutName: i % 2 ? 'Nils Lund' : null, role: i % 2 ? 'Top-six F' : 'Top-pair D', high: true,
        }))
        const review = writeReview({ record: rec, regrade, outcomes, teamId: 't0' }, desk([], `v${spin}${years}`))!
        expect(review.headline + review.body).not.toMatch(/\{|\}|undefined|NaN|\bnull\b|  |\.\./)
        expect(review.body).toMatch(/Nils Lund|The department|the department/)
      }
    }
  })

  it('never prints a rating', () => {
    const { rec, outcomes } = record(2)
    const regrade = regradeClass(rec, outcomes, 5)
    const piece = writeRegrade({ record: rec, regrade, outcomes }, desk([], 'r'))
    for (const o of outcomes.values()) {
      if (o.rating >= 60) expect(piece.body).not.toContain(`rated ${o.rating}`)
    }
    expect(piece.body).not.toMatch(/overall|potential/i)
  })

  it('has no review for a club with no picks in the class', () => {
    const facts = classFacts(1)
    facts[0] = { ...facts[0]!, picks: [] }
    const g = gradeDraftClass(facts)
    const rec: DraftClassRecord = {
      year: 2030, boardKind: 'analyst', userTeamId: 't0', writer: 'Sam Carver', byline: 'x', clubs: g.clubs,
      storylines: { stealId: null, reachId: null, argued: null }, scoutReads: [], regrades: [], pieces: [],
    }
    const regrade = regradeClass(rec, new Map(), 3)
    expect(writeReview({ record: rec, regrade, outcomes: new Map(), teamId: 't0' }, desk([], 'n'))).toBeNull()
  })
})

describe('the review names the scouts whichever way it went', () => {
  function scene(): { rec: DraftClassRecord; outcomes: Map<string, PickOutcome>; first: GradedPick; other: GradedPick } {
    const { rec, outcomes } = record(5)
    const first = rec.clubs.find((c) => c.teamId === 't0')!.picks[0]!
    const other = rec.clubs.filter((c) => c.teamId !== 't0').flatMap((c) => c.picks).find((p) => p.overall === first.overall + 3)!
    for (const c of rec.clubs) for (const p of c.picks) outcomes.set(p.playerId, outcome(p.playerId, 0, 0, 55, 'farm'))
    return { rec, outcomes, first, other }
  }

  it('a big read on a man we left alone, who came to nothing', () => {
    const { rec, outcomes, other } = scene()
    rec.scoutReads = [{ playerId: other.playerId, name: other.name, scoutName: 'Nils Lund', role: 'Franchise F', high: true }]
    const review = writeReview({ record: rec, regrade: regradeClass(rec, outcomes, 3), outcomes, teamId: 't0' }, desk([], 'dodge'))!
    expect(review.body).toContain('Nils Lund')
    expect(review.body).toContain(other.name)
    expect(review.body).toContain('a franchise forward')
  })

  it('a modest read on our man who beat it', () => {
    const { rec, outcomes, first } = scene()
    rec.scoutReads = [{ playerId: first.playerId, name: first.name, scoutName: 'Ada Kerr', role: 'Bottom-six F', high: false }]
    outcomes.set(first.playerId, outcome(first.playerId, 200, 90, 74))
    const review = writeReview({ record: rec, regrade: regradeClass(rec, outcomes, 3), outcomes, teamId: 't0' }, desk([], 'beat'))!
    expect(review.body).toContain('Ada Kerr')
    expect(review.body).toContain('a bottom-six forward')
  })
})
