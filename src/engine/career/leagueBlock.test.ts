/**
 * The league-wide block (owner, 2026-12-06): "none of these asks are accurate
 * if you try to trade for them, and the ask is way below value. so many
 * franchise players on the block for no reason as well."
 *
 * Over simulated seasons, at several points of each: every row has a reason
 * the game can state; nobody at the top of a lineup is listed without one of
 * the rare real reasons; the stated ask, offered exactly, is accepted by that
 * club; and the block stays a believable size.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { MIN_SHOP_VALUE, availabilityOf, blockReasonOf, clubDepthOf, clubRoleOf, rosterCapUsed, type ClubLens } from '@engine/league/trades'
import { Career } from './career'

const clearCalls = (c: Career): void => { (c as unknown as { gmRep: { contacts: unknown[] } }).gmRep.contacts = [] }
const world = (c: Career) => (c as unknown as { data: { players: Map<PlayerId, Player>; teams: Map<TeamId, Team> } }).data

/** Step to a day of the regular season, answering the gates a GM would. */
function stepTo(c: Career, day: number): void {
  for (let guard = 0; guard < 400; guard++) {
    const d = c.getDashboard()
    if (d.phase !== 'regularSeason' || d.day >= day) return
    if (d.captainsPending) c.nameCaptainByCoach()
    const gate = c.counterOfferGate()
    if (gate) c.rejectTrade(gate.offerId)
    try { c.step() } catch { c.signEmergencyCover(); c.step() }
  }
}

describe('the league block', () => {
  it('every row has a reason, the top of a lineup needs a rare one, and the ask is a deal', () => {
    const totals: number[] = []
    const reasons: Record<string, number> = {}
    let rows = 0, priced = 0, warm = 0, keyRows = 0
    const wrong: string[] = []
    for (const seed of [616, 909]) {
      const data = generateLeague({ seed })
      const c = new Career(data, seed, data.league.teams[0]!)
      const deadline = (c as unknown as { deadlineDay: number }).deadlineDay
      // Early season was day 15 of a ~90-day run to the deadline (the 60-game
      // calendar); the 82-game calendar reaches its deadline later, so the same
      // point of the season scales with it.
      for (const day of [Math.round(deadline * 15 / 90), Math.round(deadline * 0.5), deadline - 6, deadline - 1]) {
        stepTo(c, day)
        if (c.getDashboard().phase !== 'regularSeason') break
        const block = c.getLeagueBlock()
        // A shut market (the holiday freeze) has no block at all.
        if (!c.getTrades().tradingOpen) { expect(block.length).toBe(0); continue }
        totals.push(block.length)
        const perClub = new Map<string, number>()
        for (const r of block) {
          rows++
          perClub.set(r.teamId, (perClub.get(r.teamId) ?? 0) + 1)
          expect(r.reason, r.name).toBeTruthy()
          expect(r.reasonLabel, r.name).toBeTruthy()
          expect(r.reasonLine ?? '', r.name).not.toMatch(/\{|\}|undefined|%/)
          expect(r.asking, r.name).not.toMatch(/\{|\}|undefined|%/)
          reasons[r.reason!] = (reasons[r.reason!] ?? 0) + 1
          // The top of a lineup is only ever out there because he wants out,
          // or as a pending free agent on a rebuilding club.
          const w = world(c)
          const team = w.teams.get(r.teamId as TeamId)!
          const man = w.players.get(r.playerId as PlayerId)!
          if (clubRoleOf(man, team, w.players) === 'key') {
            keyRows++
            expect(['unhappy', 'expiring'], `${r.name}: ${r.reason}`).toContain(r.reason)
          }
          if (r.askGive) {
            priced++
            expect(r.askPayable).toBe(true)
            clearCalls(c)
            const g = c.gaugeTradeInterest({
              partnerTeamId: r.teamId, givePlayerIds: r.askGive.playerIds, givePickIds: r.askGive.pickIds,
              receivePlayerIds: [r.playerId], receivePickIds: [],
            })
            const lean = g.lean
            if (lean === 'warm') warm++
            else if (wrong.length < 6) wrong.push(`${r.name} (${r.teamAbbr}) asking "${r.asking}" -> ${lean}`)
          } else {
            expect(r.askPayable).toBe(false)
            expect(r.asking).toMatch(/cap room first|more than you can put together/)
          }
        }
        // A believable size: a few names a club, a couple of dozen in the league.
        for (const n of perClub.values()) expect(n).toBeLessThanOrEqual(Career.BLOCK_PER_CLUB)
        expect(block.length).toBeLessThanOrEqual(Career.BLOCK_MAX)
      }
    }
    expect(wrong).toEqual([])
    expect(warm).toBe(priced)
    expect(rows).toBeGreaterThan(20)
    expect(priced).toBeGreaterThan(rows * 0.5)
    // Measured 2026-12 on the two generated leagues: 2 to 9 names at a time, 32 rows, 32 of 32 asks taken.
    expect(Math.min(...totals)).toBeGreaterThanOrEqual(1)
    expect(Object.keys(reasons).length).toBeGreaterThanOrEqual(2)
    // The asks scale with the man: the block does not carry one string.
    expect(keyRows).toBeLessThan(rows * 0.25)
  }, 240_000)

  it('the block floor is read off the league, so 16-club and 32-club worlds both list depth men with no job', () => {
    // The floor is a low percentile of the league's own asset values, not a
    // fixed number: in an NHL-even 32-club league every depth man is worth less
    // than the old fixed floor of 2, and the block lost its "no job for him" rows.
    for (const teamCount of [16, 32]) {
      const data = generateLeague({ seed: 616, teamCount })
      const c = new Career(data, 616, data.league.teams[0]!)
      const deadline = (c as unknown as { deadlineDay: number }).deadlineDay
      const floor = (c as unknown as { blockFloorValue(): number }).blockFloorValue()
      expect(floor, `${teamCount} clubs`).toBeGreaterThan(0)
      expect(floor, `${teamCount} clubs`).toBeLessThanOrEqual(2)
      let logjam = 0, rows = 0
      for (const day of [Math.round(deadline * 0.3), Math.round(deadline * 0.5), deadline - 6]) {
        stepTo(c, day)
        if (c.getDashboard().phase !== 'regularSeason' || !c.getTrades().tradingOpen) continue
        const block = c.getLeagueBlock()
        rows += block.length
        logjam += block.filter((r) => r.reason === 'logjam').length
      }
      expect(rows, `${teamCount} clubs`).toBeGreaterThan(0)
      expect(logjam, `${teamCount} clubs list depth men`).toBeGreaterThan(0)
    }
  }, 240_000)

  it('one string does not fit a star and a depth man', () => {
    // Read the board in two leagues at several points of the season: one
    // league's board can be one to three names a day (AI clubs now clear
    // their surpluses on need), too few to show whether the asks scale.
    // Measured 2026-12-13: seed 616 carries 1-3 names, seed 909 4-6.
    const asks = new Set<string>()
    for (const seed of [616, 909]) {
    const data = generateLeague({ seed })
    const c = new Career(data, seed, data.league.teams[0]!)
    for (const day of [20, 40, 70]) {
      stepTo(c, day)
      const block = c.getLeagueBlock().filter((r) => r.askPayable)
      if (block.length < 2) continue
      for (const r of block) asks.add(r.asking)
      // Dearer men cost more: the top of the board is not cheaper than the bottom.
      const first = block[0]!, last = block[block.length - 1]!
      expect(first.value).toBeGreaterThanOrEqual(last.value)
      // A real trade chip at the top does not cost what the cheapest man costs.
      // (Depth men worth 1 to 4 with no job all go for a late pick, the floor of
      // any ask, so two of them can share one; that is not the star-and-depth
      // case this test is about.)
      if (first.value >= MIN_SHOP_VALUE && first.value - last.value >= 1) expect(first.asking).not.toBe(last.asking)
    }
    }
    expect(asks.size).toBeGreaterThan(2)
  }, 240_000)

  it('nobody a club would refuse to move is ever listed', () => {
    const data = generateLeague({ seed: 909 })
    const c = new Career(data, 909, data.league.teams[0]!)
    stepTo(c, 50)
    const w = world(c)
    let checked = 0
    for (const tid of data.league.teams.slice(1)) {
      const team = w.teams.get(tid)!
      const posture = c.clubPostureFor(tid).posture
      const lens: ClubLens = {
        philosophy: 'Balanced', posture, depth: clubDepthOf(team, w.players),
        capSpace: team.finances.salaryCap - rosterCapUsed(team, w.players), deadlineProximity: 0,
      }
      for (const pid of team.roster) {
        const p = w.players.get(pid)!
        checked++
        if (availabilityOf(p, team, w.players, lens) !== 'open') expect(blockReasonOf(p, team, w.players, lens)).toBeNull()
      }
    }
    expect(checked).toBeGreaterThan(200)
  })
})
