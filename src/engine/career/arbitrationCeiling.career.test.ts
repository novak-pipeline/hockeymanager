/**
 * Arbitration in the room (docs/CONTRACTS-AUDIT.md, What's left #2).
 *
 * A restricted man with arbitration rights can only threaten his club with a
 * hearing, so his ask of the club is capped near what an arbitrator would award
 * him: the median of comparable men's cap hits. And the club may take him to a
 * hearing itself in the June window (club-elected arbitration).
 */
import { describe, expect, it } from 'vitest'
import { asPlayerId, type Player, type Team } from '@domain'
import { generateLeague } from '@data/generate'
import { leagueMinSalary, ownClubAsk, yearsToUnrestricted } from '@engine/league/contracts'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

/** A career at the top of the June window with one expiring 24-year-old RFA
 *  (the user's best man), every other NHL deal cut to near the league minimum
 *  so comparable men earn far less than his market price. */
function setup(seed: number, cheapComps: boolean): { career: Career; pid: string } {
  const data = generateLeague({ seed })
  const userId = data.league.teams[0]!
  const team = data.teams.get(userId)!
  const best = team.roster.map((id) => data.players.get(id)!).filter((p) => p.position !== 'G')
    .sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]!
  best.age = 24
  best.stats = []
  const { entryLevel: _elc, ...deal } = best.contract
  best.contract = { ...deal, salary: 2_000_000, yearsRemaining: 0 }
  if (cheapComps) {
    for (const p of data.players.values()) if (p.id !== best.id) p.contract = { ...p.contract, salary: Math.min(p.contract.salary, 1_000_000) }
  }
  const career = new Career(data, seed, userId)
  career.startAtOffseason()
  let guard = 0
  while (career.getOffseason()!.stage === 'resign' && (career.getOffseason()!.resignDay ?? 0) === 0 && guard++ < 12) {
    const before = career.getOffseason()!.resignDay ?? 0
    career.advanceOffseason()
    if ((career.getOffseason()!.resignDay ?? 0) > before) break
  }
  ;(career as unknown as { userTeam: { finances: { salaryCap: number } } }).userTeam.finances.salaryCap = 400_000_000
  return { career, pid: best.id as string }
}

const playerOf = (career: Career, pid: string): Player =>
  (career as unknown as { data: { players: Map<unknown, Player> } }).data.players.get(asPlayerId(pid))!

describe('the arbitration ceiling', () => {
  it("caps an arbitration-eligible RFA's ask of his club near the comparables award", () => {
    const { career, pid } = setup(41, true)
    const row = career.getOffseason()!.expiring.find((r) => r.playerId === pid)!
    expect(row.rights).toBe('RFA')
    expect(row.arbitrationAward).toBeDefined()
    const market = ownClubAsk(playerOf(career, pid), career.year).salary
    // Comparable men earn about $1M: the award (floored at his $2M qualifying
    // offer) sits far under his own-club price.
    expect(row.arbitrationAward!).toBeLessThan(market * 0.6)
    // His restricted years are capped at the award + 5%; only the years that
    // buy his free seasons are paid at his price.
    const p = playerOf(career, pid)
    const restricted = Math.min(row.askYears, yearsToUnrestricted(p))
    const ceiling = Math.round((row.arbitrationAward! * 1.05) / 25_000) * 25_000
    const blended = (restricted * ceiling + (row.askYears - restricted) * market) / row.askYears
    expect(row.askSalary).toBeLessThan(market * 0.8)
    expect(Math.abs(row.askSalary - blended)).toBeLessThanOrEqual(25_000)
    // The room opens at that price, and heat cannot lift it past it.
    const v = career.startNegotiation(pid)
    expect(v.askSalary).toBeLessThanOrEqual(row.askSalary)
    expect(v.askSalary).toBeGreaterThanOrEqual(leagueMinSalary())
  })

  it('never raises an ask: with a normal league the ceiling does not bind a fairly priced man', () => {
    const { career, pid } = setup(41, false)
    const row = career.getOffseason()!.expiring.find((r) => r.playerId === pid)!
    // What he thinks of the club moves his price (engine/mind); the ceiling adds nothing to that.
    const p = playerOf(career, pid)
    const his = (career as unknown as { junePrice(p: Player): { price: number } }).junePrice(p).price
    expect(row.askSalary).toBeLessThanOrEqual(ownClubAsk(p, career.year).salary * Math.max(1, his) + 25_000)
  })

  it('the club can take him to a hearing: he skips the market and the award binds at the chosen term', () => {
    const { career, pid } = setup(43, false)
    const res = career.electArbitration(pid, 2)
    expect(res.ok).toBe(true)
    expect(career.electArbitration(pid, 1).ok).toBe(false) // already filed
    const row = career.getOffseason()!.expiring.find((r) => r.playerId === pid)!
    expect(row.arbitrationElected).toBe(true)
    expect(row.qoStatus).toBe('tendered')
    let guard = 0
    while (career.getOffseason()!.stage === 'resign' && guard++ < 40) career.advanceOffseason()
    expect(career.getOffseason()!.stage).toBe('freeAgency')
    const internals = career as unknown as { faPool: unknown[] }
    expect(internals.faPool.map(String)).not.toContain(pid)
    const cases = career.getArbitrationCases()
    const c = cases.find((x) => x.playerId === pid)!
    expect(c.elected).toBe(true)
    expect(c.years).toBe(2)
    const accepted = career.acceptArbitration(pid)
    expect(accepted.ok).toBe(true)
    const p = playerOf(career, pid)
    expect(p.contract.yearsRemaining).toBeGreaterThanOrEqual(2)
    expect(career.getArbitrationCases().some((x) => x.playerId === pid)).toBe(false)
  })

  it('an award that fits only on injured-reserve relief signs, as the cap desk says it does', () => {
    const { career, pid } = setup(43, false)
    expect(career.electArbitration(pid, 2).ok).toBe(true)
    let guard = 0
    while (career.getOffseason()!.stage === 'resign' && guard++ < 40) career.advanceOffseason()
    const inner = career as unknown as { userTeam: Team; data: { players: Map<unknown, Player> }; userCapUsed: () => number; userDeadCap: number; arbitrationCases: Array<{ playerId: string; salary: number }> }
    // The sealed award itself: the desk shows the settlement figure until the hearing.
    const award = inner.arbitrationCases.find((x) => x.playerId === pid)!.salary
    const hurt = inner.userTeam.roster.map((id) => inner.data.players.get(id)!)
      .filter((p) => (p.id as string) !== pid && p.contract.yearsRemaining > 0)
      .sort((a, b) => b.contract.salary - a.contract.salary)[0]!
    hurt.ltir = true
    hurt.injuryStatus = { kind: 'knee', description: 'torn knee ligament', gamesRemaining: 60 } as unknown as NonNullable<Player['injuryStatus']>
    // Room for the award only because his hit is off the books.
    inner.userTeam.finances.salaryCap = inner.userCapUsed() + inner.userDeadCap + award
    expect(career.acceptArbitration(pid)).toMatchObject({ ok: true })
    expect(playerOf(career, pid).contract.salary).toBe(award)
  })

  it('a man too young for arbitration cannot be taken to a hearing', () => {
    const { career, pid } = setup(43, false)
    playerOf(career, pid).age = 21
    expect(career.electArbitration(pid, 1).ok).toBe(false)
  })
})
