/**
 * Trade acceptance realism (owner complaint 2026-10-31): "if a GM wouldn't do
 * the trade in real life it shouldn't be possible."
 *
 * The REFUSE block is the probe battery (tradeRealism.probe.test.ts) in
 * miniature — quantity for quality, picks piles, prospects for stars, cap dumps
 * — plus the owner's own case (two fringe defencemen and a 2nd for Buffalo's
 * young core defenceman). The ACCEPT block is the fair, everyday NHL trade that
 * must still go through (fun over realism: a fair or slightly-over offer works).
 */
import { describe, expect, it } from 'vitest'
import { Rng } from '@engine/shared/rng'
import type { Player, PlayerId, Team } from '@domain'
import {
  clubRoleOf,
  consolidatedValue,
  contractBurden,
  evaluateProposal,
  pickValue,
  playerValue,
  shortfallWords,
} from './trades'
import { agmTradeRead, deskLineFor, deskVerdictFor, lensLineFor, marketLineFor, type ReadReason, type ReadTone } from './tradeRead'
import { makePick, makePlayer, makeTeam } from './trades.test.fixtures'

/** An NHL-shaped club: 13 F, 7 D (one a young core piece), 2 G, ~22 bodies. */
function club(posture: 'contend' | 'retool' | 'rebuild' = 'retool'): {
  team: Team
  players: Map<PlayerId, Player>
  youngCoreD: Player
  topLine: Player
  regular: Player
  depthF: Player
  rentalVet: Player
  vetTopLine: Player
} {
  const roster: Player[] = []
  // Forwards: a top line, a middle six, a bottom six.
  const fOvr = [86, 82, 80, 78, 77, 76, 74, 73, 72, 70, 69, 68, 66]
  fOvr.forEach((v, i) => roster.push(makePlayer(`f${i}`, v, { position: i % 3 === 0 ? 'C' : 'W', age: 24 + (i % 7), salary: 700_000 + v * 25_000, years: 3 })))
  // Defence: the young core D is the 2nd-best on the blue line.
  const dOvr = [80, 76, 74, 72, 70, 68, 66]
  dOvr.forEach((v, i) => roster.push(makePlayer(`d${i}`, v, {
    position: 'D', age: i === 1 ? 23 : 26 + i, potential: i === 1 ? 82 : v,
    salary: i === 1 ? 3_100_000 : 700_000 + v * 20_000, years: i === 1 ? 3 : 2,
  })))
  roster.push(makePlayer('g0', 80, { position: 'G', age: 28 }))
  roster.push(makePlayer('g1', 70, { position: 'G', age: 30 }))
  // A veteran rental and a top-line veteran (both forwards).
  const rentalVet = makePlayer('rv', 74, { position: 'W', age: 32, years: 1, salary: 3_000_000 })
  const vetTopLine = makePlayer('vt', 79, { position: 'C', age: 29, years: 3, salary: 6_500_000 })
  roster.push(rentalVet, vetTopLine)
  const team = makeTeam('par', roster)
  const players = new Map(roster.map((p) => [p.id, p]))
  void posture
  return {
    team, players,
    youngCoreD: players.get('d1' as PlayerId)!,
    topLine: players.get('f0' as PlayerId)!,
    regular: players.get('f6' as PlayerId)!,
    depthF: players.get('f9' as PlayerId)!,
    rentalVet, vetTopLine,
  }
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

function verdicts(
  c: ReturnType<typeof club>,
  give: { players: Player[]; picks: ReturnType<typeof makePick>[] },
  receive: { players: Player[]; picks: ReturnType<typeof makePick>[] },
  opts: { posture?: 'contend' | 'retool' | 'rebuild'; farm?: Player[] } = {},
): string[] {
  const ids = new Set((opts.farm ?? []).map((p) => p.id as string))
  const all = new Map(c.players)
  for (const p of [...give.players]) all.set(p.id, p)
  return SEEDS.map((seed) => evaluateProposal({
    give, receive, partnerTeam: c.team, partnerPlayers: all, rng: new Rng(seed), year: 2026,
    ...(ids.size > 0 ? { nonRosterIds: ids } : {}),
    ...(opts.posture ? { context: { posture: opts.posture, deadlineProximity: 0.5 } } : {}),
  }).verdict)
}

describe('REFUSE: deals no real GM makes', () => {
  it("the owner's case — two fringe D and a 2nd for a young core defenceman", () => {
    const c = club('contend')
    expect(['key', 'core']).toContain(clubRoleOf(c.youngCoreD, c.team, c.players))
    const carlile = makePlayer('carlile', 61, { position: 'D', age: 26, salary: 1_500_000, years: 2 })
    const clifton = makePlayer('clifton', 68, { position: 'D', age: 31, salary: 775_000, years: 1 }) // AHL
    const v = verdicts(c, { players: [carlile, clifton], picks: [makePick(2028, 2, 'u')] }, { players: [c.youngCoreD], picks: [] }, { posture: 'contend', farm: [clifton] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })

  it('three depth bodies plus a 2nd and a 3rd never buy a top-line forward', () => {
    const c = club()
    const depth = [70, 69, 68].map((v, i) => makePlayer(`ud${i}`, v, { position: 'W', age: 27 }))
    const v = verdicts(c, { players: depth, picks: [makePick(2026, 2, 'u'), makePick(2026, 3, 'u')] }, { players: [c.topLine], picks: [] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })

  it('a 2nd, 3rd, 4th and 5th do not add up to a young core piece', () => {
    const c = club()
    const picks = [2, 3, 4, 5].map((r) => makePick(2026, r, 'u'))
    const v = verdicts(c, { players: [], picks }, { players: [c.youngCoreD], picks: [] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })


  it('three farm prospects do not buy a star', () => {
    const c = club()
    const kids = [0, 1, 2].map((i) => makePlayer(`k${i}`, 58 + i, { position: 'C', age: 19, potential: 72 }))
    const v = verdicts(c, { players: kids, picks: [] }, { players: [c.topLine], picks: [] }, { farm: kids })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })

  it('four spare forwards do not buy a middle-six regular (no room for the bodies)', () => {
    const c = club()
    const spares = [68, 67, 66, 66].map((v, i) => makePlayer(`s${i}`, v, { position: 'W', age: 28 }))
    const v = verdicts(c, { players: spares, picks: [] }, { players: [c.regular], picks: [] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })

  it('a bad contract plus a 4th is not a dump anyone takes for a useful player', () => {
    const c = club()
    const anchor = makePlayer('anchor', 64, { position: 'W', age: 31, salary: 6_000_000, years: 4 })
    expect(contractBurden(anchor)).toBeGreaterThan(10)
    const v = verdicts(c, { players: [anchor], picks: [makePick(2026, 4, 'u')] }, { players: [c.depthF], picks: [] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })

  it('a bad contract plus a 3rd does not even fetch a 7th', () => {
    const c = club()
    const anchor = makePlayer('anchor', 64, { position: 'W', age: 31, salary: 6_000_000, years: 4 })
    const v = verdicts(c, { players: [anchor], picks: [makePick(2026, 3, 'u')] }, { players: [], picks: [makePick(2026, 7, 'par')] })
    expect(v.every((x) => x === 'reject')).toBe(true)
  })
})

describe('ACCEPT: fair NHL-style trades still go through', () => {
  it('a straight hockey trade with a slight overpay', () => {
    const c = club()
    const target = c.players.get('f7' as PlayerId)! // 73, a middle-six winger
    const mine = makePlayer('mine', 74, { position: target.position, age: target.age, salary: target.contract.salary, years: 3 })
    expect(playerValue(mine)).toBeGreaterThan(playerValue(target))
    expect(verdicts(c, { players: [mine], picks: [] }, { players: [target], picks: [] }).every((x) => x === 'accept')).toBe(true)
  })

  it('a seller moves an expiring veteran for a pick worth a little more', () => {
    const c = club('rebuild')
    const v = playerValue(c.rentalVet)
    const pick = [makePick(2026, 2, 'u'), makePick(2026, 3, 'u'), makePick(2026, 1, 'u')]
      .filter((p) => pickValue(p, { year: 2026 }) >= v * 1.1)
      .sort((a, b) => pickValue(a, { year: 2026 }) - pickValue(b, { year: 2026 }))[0]!
    expect(verdicts(c, { players: [], picks: [pick] }, { players: [c.rentalVet], picks: [] }, { posture: 'rebuild' }).every((x) => x === 'accept')).toBe(true)
  })

  it('a 1st and a real prospect for a top-line veteran (seller)', () => {
    const c = club('rebuild')
    const kid = makePlayer('kid', 70, { position: 'C', age: 20, potential: 82 })
    const first = makePick(2026, 1, 'u')
    expect(pickValue(first, { year: 2026 }) + playerValue(kid)).toBeGreaterThan(playerValue(c.vetTopLine) * 1.15)
    expect(verdicts(c, { players: [kid], picks: [first] }, { players: [c.vetTopLine], picks: [] }, { posture: 'rebuild', farm: [kid] }).every((x) => x === 'accept')).toBe(true)
  })

  it('two good players for one better one', () => {
    const c = club()
    const target = c.vetTopLine
    const t = playerValue(target)
    const a = makePlayer('ga', 80, { position: 'C', age: 27, salary: 5_500_000 })
    const b = makePlayer('gb', 77, { position: 'W', age: 26, salary: 4_000_000 })
    expect(playerValue(a)).toBeGreaterThan(t * 0.7)
    expect(playerValue(a) + playerValue(b)).toBeGreaterThan(t * 1.4)
    expect(verdicts(c, { players: [a, b], picks: [] }, { players: [target], picks: [] }).every((x) => x === 'accept')).toBe(true)
  })

  it('a 1st for two 2nds and a 4th', () => {
    const c = club()
    const v = verdicts(c, { players: [], picks: [makePick(2026, 2, 'u'), makePick(2026, 2, 'u2'), makePick(2026, 4, 'u')] }, { players: [], picks: [makePick(2026, 1, 'par')] })
    expect(v.every((x) => x === 'accept')).toBe(true)
  })
})


describe('desk headline follows the partner, not the market', () => {
  it('a projected no is never headlined fair, close or overpaying', () => {
    for (const get of [5, 10, 20, 40, 80]) for (const give of [10, 20, 40]) {
      for (const pv of ['reject', 'blocked'] as const) {
        expect(['wellShort', 'short']).toContain(deskVerdictFor(get, give, pv))
      }
      expect(['wellShort', 'short', 'close']).toContain(deskVerdictFor(get, give, 'counter'))
      expect(['fair', 'overpay']).toContain(deskVerdictFor(get, give, 'accept'))
    }
  })
  it('the AGM misread can move the state a step near a boundary, never across the caps', () => {
    // Exact book: 10.2 for 10 → 'fair'. A pessimistic read lands it 'close';
    // an optimistic read of 9.6 for 10 ('close') lands it 'fair'.
    expect(deskVerdictFor(10.2, 10, 'empty')).toBe('fair')
    expect(deskVerdictFor(10.2, 10, 'empty', 0.95)).toBe('close')
    expect(deskVerdictFor(9.6, 10, 'empty')).toBe('close')
    expect(deskVerdictFor(9.6, 10, 'empty', 1.05)).toBe('fair')
    let differed = 0
    for (let get = 5; get <= 16; get += 0.25) for (const m of [0.84, 0.92, 0.96, 1.04, 1.08, 1.16]) {
      if (deskVerdictFor(get, 10, 'empty', m) !== deskVerdictFor(get, 10, 'empty')) differed++
      // The hard caps hold whatever the read.
      for (const pv of ['reject', 'blocked'] as const) expect(['wellShort', 'short']).toContain(deskVerdictFor(get, 10, pv, m))
      expect(['fair', 'overpay']).toContain(deskVerdictFor(get, 10, 'accept', m))
      expect(['wellShort', 'short', 'close']).toContain(deskVerdictFor(get, 10, 'counter', m))
    }
    expect(differed).toBeGreaterThan(0)
  })

  it('the headline words never carry a percentage', () => {
    for (const v of ['wellShort', 'short', 'close', 'fair', 'overpay', 'empty'] as const) {
      for (let k = 0; k < 6; k++) expect(deskLineFor(v, 'Buffalo Sabres', `k${k}`)).not.toMatch(/%|\{/)
    }
  })
})

describe('package consolidation', () => {
  it('values the best piece in full and the rest steeply less', () => {
    expect(consolidatedValue([20])).toBe(20)
    expect(consolidatedValue([10, 20])).toBeCloseTo(20 + 10 * 0.8, 6)
    expect(consolidatedValue([5, 5, 5, 5])).toBeLessThan(5 * 2.7)
  })
  it('counts a bad contract in full, never discounted', () => {
    expect(consolidatedValue([20, -8])).toBe(12)
  })
})

describe('no percentages in the trade desk or the AGM read', () => {
  const tones: ReadTone[] = ['love', 'good', 'fair', 'caution', 'lopsided']
  const reasons: Array<ReadReason | undefined> = [undefined, 'theirCore', 'quantity', 'noRole', 'deadMoney', 'ourCore']
  it('every AGM read, market line and lens line is free of "%"', () => {
    for (const tone of tones) for (const reason of reasons) for (let k = 0; k < 12; k++) {
      const line = agmTradeRead({ tone, ...(reason ? { reason } : {}), team: 'Buffalo Sabres', target: 'Olen Zellweger', piece: 'Declan Carlile' }, `k${k}`)
      expect(line).not.toMatch(/%/)
      expect(line).not.toMatch(/\{|\}|undefined/)
    }
    for (const v of ['fair', 'overpay', 'fleece', 'empty'] as const) for (const wide of [true, false]) {
      expect(marketLineFor(v, wide, 'x')).not.toMatch(/%/)
    }
    for (const d of [-0.5, -0.1, 0, 0.1, 0.5]) expect(lensLineFor('Buffalo Sabres', 'rebuilding', d)).not.toMatch(/%/)
    for (const pts of [1, 6, 14, 25, 40, 90]) expect(shortfallWords(pts)).not.toMatch(/%/)
  })
  it('evaluateProposal never answers in percentages', () => {
    const c = club()
    const packages: Array<[Player[], Player[]]> = [
      [[makePlayer('x1', 60, { age: 27 })], [c.topLine]],
      [[makePlayer('x2', 72, { age: 27 })], [c.regular]],
      [[makePlayer('x3', 76, { age: 27 })], [c.players.get('f7' as PlayerId)!]],
    ]
    for (const [give, receive] of packages) for (const seed of SEEDS) {
      const all = new Map(c.players)
      for (const p of give) all.set(p.id, p)
      const r = evaluateProposal({ give: { players: give, picks: [] }, receive: { players: receive, picks: [] }, partnerTeam: c.team, partnerPlayers: all, rng: new Rng(seed) })
      expect(r.message).not.toMatch(/%/)
    }
  })
})
