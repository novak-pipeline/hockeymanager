import { describe, expect, it } from 'vitest'
import {
  gradeBand, gradeDraftClass, isReach, isSteal, letterFor, letterIndex, outcomeValue, pickHit, pickMissed, regradeClass, slotValue,
  type DraftClubFacts, type GradedPick, type PickOutcome,
} from './draftGrades'

const pick = (overall: number, rank: number | null, pos = 'C', id = `p${overall}`): GradedPick => ({
  playerId: id, name: `Man ${overall}`, pos, overall, round: Math.ceil(overall / 32), rank,
})

/** A league of clubs picking in order, each a little off the board. */
function league(n = 32, spin = 0): DraftClubFacts[] {
  const clubs: DraftClubFacts[] = []
  for (let i = 0; i < n; i++) {
    const picks: GradedPick[] = []
    for (let r = 0; r < 7; r++) {
      const overall = r * n + i + 1
      const wobble = Math.round(Math.sin((i + 1) * (r + 2) * 1.7 + spin) * (6 + overall * 0.3))
      picks.push(pick(overall, Math.max(1, overall + wobble)))
    }
    clubs.push({ teamId: `t${i}`, abbr: `T${i}`, name: `Club ${i}`, nick: `Nick${i}`, picks, thin: null })
  }
  return clubs
}

describe('the day-one grade', () => {
  it('spreads the letters across seeds of a class', () => {
    for (let spin = 0; spin < 6; spin++) {
      const { clubs } = gradeDraftClass(league(32, spin))
      const counts = new Map<string, number>()
      for (const c of clubs) counts.set(c.letter, (counts.get(c.letter) ?? 0) + 1)
      expect(counts.size).toBeGreaterThanOrEqual(6)
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(11)
    }
  })

  it('a flat class stays flat: no failing marks for a rounding error', () => {
    const flat = league().map((c) => ({ ...c, picks: c.picks.map((p) => ({ ...p, rank: p.overall })) }))
    // Equal in everything but slot, so the spread comes from pick position only.
    const { clubs } = gradeDraftClass(flat)
    expect(clubs.map((c) => c.letter)).not.toContain('F')
  })

  it('takes no input a writer could not see', () => {
    // The grader's whole world is DraftClubFacts: slots, board ranks, roster
    // need. Changing a man's name or id changes nothing but the name.
    const a = gradeDraftClass(league())
    const renamed = league().map((c) => ({ ...c, picks: c.picks.map((p) => ({ ...p, name: 'X' })) }))
    const b = gradeDraftClass(renamed)
    expect(b.clubs.map((c) => c.letter)).toEqual(a.clubs.map((c) => c.letter))
  })

  it('rewards value and punishes a reach, all else equal', () => {
    const base = league()
    base[5]!.picks[0] = pick(6, 1) // fell five spots to them
    base[6]!.picks[0] = pick(7, 60) // a reach
    const { clubs } = gradeDraftClass(base)
    const of = (id: string) => clubs.find((c) => c.teamId === id)!
    expect(letterIndex(of('t5').letter)).toBeLessThan(letterIndex(of('t6').letter))
    expect(of('t6').reachId).toBe('p7')
  })

  it('a club with no picks is incomplete, sorts last, and does not skew the curve', () => {
    const facts = league()
    facts[3] = { ...facts[3]!, picks: [] }
    const { clubs } = gradeDraftClass(facts)
    const empty = clubs.find((c) => c.teamId === 't3')!
    expect(empty.letter).toBe('INC')
    expect(clubs[clubs.length - 1]).toBe(empty)
    expect(JSON.parse(JSON.stringify(empty)).score).toBeTypeOf('number')
  })

  it('credits answering the thin spot early', () => {
    const met = league()
    const missed = league()
    met[10] = { ...met[10]!, thin: 'D', picks: [{ ...met[10]!.picks[0]!, pos: 'D' }, ...met[10]!.picks.slice(1)] }
    missed[10] = { ...missed[10]!, thin: 'D' }
    const a = gradeDraftClass(met).clubs.find((c) => c.teamId === 't10')!
    const b = gradeDraftClass(missed).clubs.find((c) => c.teamId === 't10')!
    expect(a.score).toBeGreaterThan(b.score)
    expect(a.needId).toBe(met[10]!.picks[0]!.playerId)
    expect(b.needId).toBeNull()
  })

  it('names the storylines: steal, reach, and the argument', () => {
    const facts = league()
    facts[2]!.picks[0] = pick(3, 30, 'C', 'reacher')
    facts[20]!.picks[0] = pick(21, 1, 'D', 'faller')
    facts[8]!.picks[0] = pick(9, 12, 'G', 'tender')
    const s = gradeDraftClass(facts)
    expect(s.reachId).toBe('reacher')
    expect(s.stealId).toBe('faller')
    expect(s.argued).toEqual({ playerId: 'tender', kind: 'goalie' })
  })

  it('steal and reach bars scale with the slot', () => {
    expect(isSteal({ overall: 12, rank: 5 })).toBe(true)
    expect(isSteal({ overall: 200, rank: 190 })).toBe(false)
    expect(isReach({ overall: 3, rank: 12 })).toBe(true)
    expect(isReach({ overall: 150, rank: 170 })).toBe(false)
    expect(isReach({ overall: 150, rank: null })).toBe(true)
    expect(isSteal({ overall: 150, rank: null })).toBe(false)
  })

  it('curve helpers hold their order', () => {
    expect(slotValue(1)).toBeGreaterThan(slotValue(2))
    expect(letterFor(3)).toBe('A+')
    expect(letterFor(-3)).toBe('F')
    expect(gradeBand('A')).toBe('high')
    expect(gradeBand('C')).toBe('mid')
    expect(gradeBand('D')).toBe('low')
  })
})

const out = (id: string, gp: number, pts: number, rating = 60, over: Partial<PickOutcome> = {}): PickOutcome => ({
  playerId: id, gp, pts, wins: 0, rating, role: 'Top-six F', status: 'league', ...over,
})

describe('the re-grade', () => {
  const input = () => {
    const graded = gradeDraftClass(league())
    return { graded, outcomes: new Map<string, PickOutcome>() }
  }

  it('moves a club on what happened, and stores no change to the old letters', () => {
    const { graded, outcomes } = input()
    const low = [...graded.clubs].reverse().find((c) => c.letter !== 'INC')!
    const before = low.letter
    outcomes.set(low.picks[3]!.playerId, out(low.picks[3]!.playerId, 240, 180, 84))
    for (const c of graded.clubs) if (c !== low) outcomes.set(c.picks[0]!.playerId, out(c.picks[0]!.playerId, 20, 4, 62))
    const r = regradeClass(graded, outcomes, 3)
    const now = r.clubs.find((c) => c.teamId === low.teamId)!
    expect(letterIndex(now.letter)).toBeLessThan(letterIndex(before))
    expect(r.riserId).toBe(low.teamId)
    expect(r.bestId).toBe(low.picks[3]!.playerId)
    expect(low.letter).toBe(before)
  })

  it('finds who was passed over', () => {
    const { graded, outcomes } = input()
    const top = graded.clubs.flatMap((c) => c.picks).find((p) => p.overall === 1)!
    const later = graded.clubs.flatMap((c) => c.picks).find((p) => p.overall === 40)!
    outcomes.set(top.playerId, out(top.playerId, 0, 0, 55, { status: 'farm' }))
    outcomes.set(later.playerId, out(later.playerId, 320, 260, 86))
    const r = regradeClass(graded, outcomes, 5)
    expect(r.passedOver).toEqual({ pickId: top.playerId, laterId: later.playerId })
  })

  it('keeps a no-pick club incomplete and counts the class', () => {
    const facts = league()
    facts[0] = { ...facts[0]!, picks: [] }
    const graded = gradeDraftClass(facts)
    const r = regradeClass(graded, new Map(), 3)
    expect(r.clubs.find((c) => c.teamId === 't0')!.letter).toBe('INC')
    expect(r.played).toBe(0)
    expect(r.picks).toBe(31 * 7)
    expect(r.bestId).toBeNull()
    expect(r.passedOver).toBeNull()
  })

  it('values goalies on wins, and discounts the level of a man who has not played', () => {
    expect(outcomeValue('G', { ...out('g', 100, 0, 80), wins: 50 })).toBeGreaterThan(outcomeValue('G', out('g', 100, 0, 80)))
    expect(outcomeValue('C', out('c', 0, 0, 72))).toBeLessThan(outcomeValue('C', out('c', 20, 0, 72)))
    expect(outcomeValue('C', out('c', 0, 0, 55))).toBe(0)
  })

  it('hit and miss bars rise with the years', () => {
    expect(pickHit('C', out('a', 90, 30, 70), 3)).toBe(true)
    expect(pickHit('C', out('a', 90, 30, 70), 5)).toBe(false)
    expect(pickMissed(out('a', 20, 3), 3)).toBe(false)
    expect(pickMissed(out('a', 20, 3), 5)).toBe(true)
  })
})

describe('the re-grade spread', () => {
  it('one star does not flatten every other club onto a single letter', () => {
    const graded = gradeDraftClass(league())
    const outcomes = new Map<string, PickOutcome>()
    const all = graded.clubs.flatMap((c) => c.picks)
    const star = all.find((p) => p.overall === 3)!.playerId
    outcomes.set(star, out(star, 330, 400, 90))
    for (const p of all.filter((x) => x.overall % 9 === 0)) outcomes.set(p.playerId, out(p.playerId, 30 + (p.overall % 40), 10, 66))
    const r = regradeClass(graded, outcomes, 5)
    const counts = new Map<string, number>()
    for (const c of r.clubs) counts.set(c.letter, (counts.get(c.letter) ?? 0) + 1)
    expect(counts.size).toBeGreaterThanOrEqual(5)
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(16)
  })
})
