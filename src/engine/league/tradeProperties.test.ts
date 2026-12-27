/**
 * Trade acceptance PROPERTIES, over many clubs and stances (owner report
 * 2026-12-06: three 1sts, a 2nd and two players "wouldn't" buy one roster
 * player, and the assistant GM called the same offer too much).
 *
 *  - quality adds up: first-round picks worth well over a man buy him from any
 *    club willing to move him at all;
 *  - monotonic: adding a positive asset to the offer never makes it worse;
 *  - the 2026-10-31 rule stands: junk in quantity never buys a core piece;
 *  - the assistant GM's words are written for the projected answer, so a "no"
 *    never reads as a yes.
 */
import { describe, expect, it } from 'vitest'
import type { DraftPick, Player } from '@domain'
import { Rng } from '@engine/shared/rng'
import {
  clubRoleOf, evaluateProposal, marketPackageValue, packageValue, pickValue, playerValue, qualityValue,
  type ProposalEvaluation,
} from './trades'
import { agmReadPool, agmTradeRead, type ReadAnswer, type ReadBlock, type ReadNote, type ReadTone } from './tradeRead'
import { makePick, makePlayer } from './trades.test.fixtures'
import { LAB_YEAR, STANCES, labClub, labPickPool, verdictRank, type LabClub } from './tradeWorld.test.fixtures'

const CLUBS = Array.from({ length: 12 }, (_, i) => i + 1)
/** Codes that mean "he is not for sale to this offer at any price in picks". */
const NOT_FOR_SALE = new Set(['cornerstone', 'winNowCore', 'justSigned', 'noTrade'])

type Stance = (typeof STANCES)[number]

function offer(
  club: LabClub, st: Stance, target: Player, give: { players: Player[]; picks: DraftPick[] }, seed: number, farm: Player[] = [],
): ProposalEvaluation {
  const all = new Map(club.players)
  for (const p of give.players) all.set(p.id, p)
  return evaluateProposal({
    give, receive: { players: [target], picks: [] }, partnerTeam: club.team, partnerPlayers: all, rng: new Rng(seed),
    philosophy: st.philosophy, context: { posture: st.posture, deadlineProximity: st.proximity }, year: LAB_YEAR,
    ...(farm.length > 0 ? { nonRosterIds: new Set(farm.map((p) => p.id as string)) } : {}),
  })
}

/** Every skater worth a phone call on every club, under every stance. */
function* cases(): Generator<{ club: LabClub; st: Stance; target: Player; seed: number }> {
  for (const seed of CLUBS) {
    const club = labClub(seed)
    for (const st of STANCES) for (const target of club.roster) {
      if (target.position === 'G' || playerValue(target) < 10) continue
      yield { club, st, target, seed }
    }
  }
}

describe('quality adds up', () => {
  it('first-round picks worth three times a man buy him from every club that would move him', () => {
    let n = 0, accepted = 0, notForSale = 0, sellers = 0, sellersAccepted = 0
    const wrong: string[] = []
    const codes: Record<string, number> = {}
    for (const { club, st, target, seed } of cases()) {
      const firsts: DraftPick[] = []
      let sum = 0
      for (let i = 0; sum < playerValue(target) * 3 && i < 40; i++) {
        const pk = makePick(LAB_YEAR, 1, `u${i}`)
        firsts.push(pk)
        sum += pickValue(pk, { year: LAB_YEAR })
      }
      const ev = offer(club, st, target, { players: [], picks: firsts }, seed * 31 + 7)
      n++
      codes[st.posture + '/' + ev.code] = (codes[st.posture + '/' + ev.code] ?? 0) + 1
      if (st.posture !== 'contend') { sellers++; if (ev.verdict === 'accept') sellersAccepted++ }
      if (ev.verdict === 'accept') accepted++
      else if (NOT_FOR_SALE.has(ev.code ?? '')) notForSale++
      else if (wrong.length < 8) wrong.push(`${st.posture}/${st.philosophy} ${target.name} ${ev.verdict} ${ev.code}: ${ev.message}`)
    }
    // Every answer is a yes, or a named reason he is not for sale for futures.
    expect(wrong).toEqual([])
    expect(accepted + notForSale).toBe(n)
    // And the reasons are the exception. A contender will not sell its core for
    // futures; away from contenders nearly every man has a price in picks.
    // (Measured 2026-12: every seller's no is a cornerstone, 327 of 2160.)
    expect(sellersAccepted / sellers).toBeGreaterThan(0.8)
    for (const k of Object.keys(codes)) if (!k.startsWith('contend/')) expect(['accept', 'cornerstone']).toContain(k.split('/')[1])
    expect(accepted / n).toBeGreaterThan(0.6)
  })

  it("the owner's offer: three 1sts, a 2nd and two depth players for an everyday roster player", () => {
    let n = 0
    const wrong: string[] = []
    for (const seed of CLUBS) {
      const club = labClub(seed)
      for (const st of STANCES) for (const target of club.roster) {
        if (target.position === 'G') continue
        if (clubRoleOf(target, club.team, club.players) !== 'regular') continue
        const fringe = makePlayer('fringeG', 64, { position: 'D', age: 25, salary: 900_000, years: 1 })
        const depth = makePlayer('depthD', 70, { position: 'D', age: 27, salary: 1_500_000, years: 2 })
        const picks = [makePick(LAB_YEAR, 2, 'u'), makePick(LAB_YEAR, 1, 'u'), makePick(LAB_YEAR + 1, 1, 'u'), makePick(LAB_YEAR + 2, 1, 'u')]
        const ev = offer(club, st, target, { players: [fringe, depth], picks }, seed * 11 + 5, [fringe])
        n++
        if (ev.verdict !== 'accept' && !NOT_FOR_SALE.has(ev.code ?? '') && ev.code !== 'cap' && wrong.length < 8) {
          wrong.push(`${st.posture}/${st.philosophy} ${target.name} ${ev.verdict} ${ev.code}: ${ev.message}`)
        }
      }
    }
    expect(n).toBeGreaterThan(300)
    expect(wrong).toEqual([])
  })

  it('a first-round pick is quality in its own class; a day-two pick is not', () => {
    const three = [{ value: 20, quality: true }, { value: 20, quality: true }, { value: 20, quality: true }]
    expect(packageValue(three)).toBeCloseTo(20 * (1 + 0.9 + 0.8), 6)
    expect(qualityValue(three)).toBeCloseTo(54, 6)
    const junk = [{ value: 5, quality: false }, { value: 5, quality: false }, { value: 5, quality: false }, { value: 5, quality: false }]
    expect(qualityValue(junk)).toBe(0)
    expect(packageValue(junk)).toBeLessThan(5 * 2.7)
    // On the market's book three 1sts read as nearly three 1sts, not two-and-a-bit.
    const r1 = pickValue(makePick(LAB_YEAR, 1, 'u'), { year: LAB_YEAR })
    expect(marketPackageValue([1, 2, 3].map(() => ({ value: r1, pickRound: 1 })))).toBeGreaterThan(r1 * 2.6)
  })
})

describe('monotonic: adding a positive asset never makes acceptance less likely', () => {
  it('a pick of any round, a farm prospect, or a lineup player the club has room for', () => {
    let n = 0
    const bad: string[] = []
    for (const { club, st, target, seed } of cases()) {
      const rng = new Rng(seed * 1000 + club.roster.indexOf(target) * 10 + STANCES.indexOf(st))
      const pool = labPickPool()
      const base: DraftPick[] = []
      const nBase = 1 + rng.int(4)
      for (let i = 0; i < nBase; i++) base.push(pool[rng.int(pool.length)]!)
      const kid = makePlayer('kid', 62 + rng.int(8), { position: 'C', age: 19 + rng.int(3), potential: 78 + rng.int(8), years: 3, salary: 900_000 })
      const vet = makePlayer('vet', 74 + rng.int(8), { position: target.position, age: 26 + rng.int(4), years: 2, salary: 1_500_000 })
      const run = (picks: DraftPick[], players: Player[]): number =>
        verdictRank(offer(club, st, target, { players, picks }, seed * 7 + 1, [kid]).verdict)
      const before = run(base, [])
      const check = (after: number, what: string, from = before): void => {
        n++
        if (after < from && bad.length < 8) bad.push(`${st.posture}/${st.philosophy} ${target.name} +${what}`)
      }
      for (const extra of pool) if (!base.includes(extra)) check(run([...base, extra], []), `R${extra.round}`)
      check(run(base, [kid]), 'prospect')
      check(run(base, [vet]), 'lineup player')
      check(run(base, [kid, vet]), 'lineup player on top of a prospect', run(base, [kid]))
    }
    expect(n).toBeGreaterThan(50_000)
    expect(bad).toEqual([])
  })
})

describe('junk in quantity still buys nothing (the 2026-10-31 rule)', () => {
  it('two fringe players and a 2nd never get a young core player', () => {
    let n = 0, notRefused = 0
    for (const { club, st, target, seed } of cases()) {
      const role = clubRoleOf(target, club.team, club.players)
      if ((role !== 'key' && role !== 'core') || target.age > 25 || playerValue(target) < 22) continue
      const f1 = makePlayer('fr1', 62, { position: 'D', age: 26, salary: 1_200_000, years: 2 })
      const f2 = makePlayer('fr2', 66, { position: 'D', age: 30, salary: 800_000, years: 1 })
      const ev = offer(club, st, target, { players: [f1, f2], picks: [makePick(LAB_YEAR + 1, 2, 'u')] }, seed * 17 + 3)
      n++
      if (ev.verdict !== 'reject') notRefused++
    }
    expect(n).toBeGreaterThan(300)
    expect(notRefused).toBe(0)
  })

  it('day-two picks worth one and a half times a core piece never buy him', () => {
    let n = 0, accepted = 0
    for (const { club, st, target, seed } of cases()) {
      const role = clubRoleOf(target, club.team, club.players)
      if ((role !== 'key' && role !== 'core') || playerValue(target) < 22) continue
      const picks: DraftPick[] = []
      let sum = 0
      for (const pk of labPickPool().filter((p) => p.round >= 3)) {
        if (sum >= playerValue(target) * 1.5) break
        picks.push(pk)
        sum += pickValue(pk, { year: LAB_YEAR })
      }
      n++
      if (offer(club, st, target, { players: [], picks }, seed * 13 + 5).verdict === 'accept') accepted++
    }
    expect(n).toBeGreaterThan(800)
    expect(accepted).toBe(0)
  })
})

describe("the assistant GM's words follow the projected answer", () => {
  const tones: ReadTone[] = ['love', 'good', 'fair', 'caution', 'lopsided']
  const answers: Array<ReadAnswer | undefined> = [undefined, 'accept', 'counter', 'reject']
  const blocks: Array<ReadBlock | undefined> = [undefined, 'class', 'cornerstone', 'winNowCore', 'justSigned', 'rental']
  const notes: Array<ReadNote | undefined> = [undefined, 'youngForRental', 'noRole', 'deadMoney', 'ourCore']
  /** Words that promise a yes. None may appear when he expects a no. */
  const YES_WORDS = /would take this|take it|say yes|they take|robbing|nobody would ask|gets him|gets done|sign it|send it today|expect a yes/i

  it('a projected no never sounds like a yes, whatever the paper says', () => {
    for (const line of agmReadPool('reject')) expect(line).not.toMatch(YES_WORDS)
    for (const tone of tones) for (const block of blocks) for (const note of notes) for (let k = 0; k < 12; k++) {
      const line = agmTradeRead({
        tone, answer: 'reject', ...(block ? { block } : {}), ...(note ? { note } : {}),
        team: 'Washington Capitals', target: 'Oliver Suvanto', piece: 'Joel Blomqvist',
      }, `k${k}`)
      expect(line).not.toMatch(YES_WORDS)
      expect(agmReadPool('accept').some((yes) => line.includes(yes))).toBe(false)
    }
  })

  it('a projected yes never says they will refuse or want more', () => {
    for (const line of agmReadPool('accept')) expect(line).not.toMatch(/say no|is a no|still a no|not enough|will want|want more|come back/i)
  })

  it('a hard fact (cap, clause, roster) is said in place of a price', () => {
    const line = agmTradeRead({ tone: 'love', answer: 'reject', fact: 'Washington Capitals cannot fit those contracts.', team: 'Washington Capitals' }, 'k')
    expect(line).toMatch(/Washington Capitals cannot fit those contracts\.$/)
    expect(line).not.toMatch(YES_WORDS)
  })

  it('every line is free of percentages and unfilled slots', () => {
    for (const tone of tones) for (const answer of answers) for (const block of blocks) for (const note of notes) for (let k = 0; k < 6; k++) {
      const line = agmTradeRead({
        tone, ...(answer ? { answer } : {}), ...(block ? { block } : {}), ...(note ? { note } : {}),
        team: 'Buffalo Sabres', target: 'Olen Zellweger', piece: 'Declan Carlile',
      }, `k${k}`)
      expect(line).not.toMatch(/%|\{|\}|undefined/)
    }
  })
})
