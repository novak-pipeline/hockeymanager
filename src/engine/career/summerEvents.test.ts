/**
 * The summer's two event screens read the sim and never write it: the draft
 * lottery show reveals the draw that was made, and the combine screen shows the
 * tests, the movers and the knowledge the week really added.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { COMBINE_INTERVIEW_SLOTS, knowledgeGains, moveReason, testRanks } from '@engine/league/combineEvent'
import { LOTTERY_ODDS } from '@engine/league/tentpoles'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function toSummer(seed: number): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[5]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
  return { career, c }
}

describe('the draft lottery show', () => {
  it('opens on the lottery press and shows exactly the draw the sim made', () => {
    const { career, c } = toSummer(7301)
    expect(career.getDashboard().lotteryPending).toBeUndefined()
    career.step() // the season closes; the lottery is drawn
    expect(career.getDashboard().lotteryPending).toBe(true)
    const view = career.getDraftLottery()!
    // The same order the draft is built from.
    expect(view.order.map((x) => x.abbr)).toEqual(c.lastLottery.orderAbbrs)
    expect(view.order[0]!.teamId).toBe(view.winnerTeamId)
    expect(view.order.map((x) => x.pick)).toEqual(view.order.map((_, i) => i + 1))
    // One ball for the first pick: the winner jumps, the clubs it passed drop one.
    const w = view.order[0]!.seed
    expect(w).toBeLessThanOrEqual(LOTTERY_ODDS.length)
    for (const club of view.order.slice(1)) expect(club.seed).toBe(club.pick <= w ? club.pick - 1 : club.pick)
    // The draw's shares are the sim's own odds, worst record first.
    expect(view.pool.map((x) => x.seed)).toEqual(view.pool.map((_, i) => i + 1))
    expect(view.pool.map((x) => x.odds)).toEqual(LOTTERY_ODDS.slice(0, view.pool.length).map((o) => Math.round((o / LOTTERY_ODDS.slice(0, view.pool.length).reduce((a, b) => a + b, 0)) * 1000) / 10))
    expect(view.order.filter((x) => x.isUser).length).toBeLessThanOrEqual(1)
    // Watching it changes nothing.
    const again = JSON.stringify(career.getDraftLottery())
    for (let i = 0; i < 5; i++) career.getDraftLottery()
    expect(JSON.stringify(career.getDraftLottery())).toBe(again)
    // The draft that follows picks in that order (picks that were not traded).
    const first = view.order[0]!
    const snap = career.exportSnapshot('t', new Date(0).toISOString())
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(loaded.getDraftLottery()?.winnerTeamId).toBe(first.teamId)
  }, 240_000)

  it('the combine press follows, and the lottery stands down', () => {
    const { career } = toSummer(7302)
    career.step()
    career.step()
    const d = career.getDashboard()
    expect(d.lotteryPending).toBeUndefined()
    expect(d.combinePending).toBe(true)
    // The lottery can still be looked at afterwards.
    expect(career.getDraftLottery()).not.toBeNull()
    career.step()
    expect(career.getDashboard().combinePending).toBeUndefined()
  }, 240_000)
})

describe('the scouting combine screen', () => {
  it('every number is the sim\'s: tests, movers, and knowledge really gained', () => {
    const { career, c } = toSummer(7303)
    career.step()
    career.step()
    const view = career.getCombine()!
    expect(view.rows.length).toBe(view.attendees)
    expect(view.attendees).toBeGreaterThan(50)
    const stored = new Map<string, any>(c.tentpoles.combine.rows.map((r: any) => [r.playerId, r]))
    const known = new Map<string, number>(c.scouting.knowledge)
    for (const row of view.rows) {
      const raw = stored.get(row.playerId)
      expect([row.sprint, row.agility, row.strength]).toEqual([raw.sprint, raw.agility, raw.strength])
      expect(row.knowAfter).toBeGreaterThanOrEqual(row.knowBefore)
      // What the screen calls "after" is what the scouting model holds.
      expect(Math.abs(row.knowAfter - Math.round(known.get(row.playerId) ?? 0))).toBeLessThanOrEqual(1)
      if (row.riser || row.faller) {
        expect(row.moveWhy).toContain(`of ${view.attendees}`)
        expect(row.moveWhy).not.toMatch(/undefined|NaN/)
      } else {
        expect(row.moveWhy).toBeUndefined()
      }
    }
    expect(view.gains.players).toBeGreaterThan(0)
    expect(view.gains.avgGain).toBeGreaterThanOrEqual(10)
    expect(view.gains.avgGain).toBeLessThanOrEqual(20)
    expect(view.rows.some((r) => r.riser)).toBe(true)
  }, 240_000)

  it('a sit-down spends a slot, asks real questions and thickens the file', () => {
    const { career, c } = toSummer(7304)
    career.step()
    career.step()
    const before = career.getCombine()!
    expect(before.interviewsLeft).toBe(COMBINE_INTERVIEW_SLOTS)
    const man = before.rows.find((r) => r.knowAfter <= 85)!
    const k0 = new Map<string, number>(c.scouting.knowledge).get(man.playerId) ?? 0
    expect(career.combineInterview(man.playerId).ok).toBe(true)
    const after = career.getCombine()!
    expect(after.interviewsLeft).toBe(COMBINE_INTERVIEW_SLOTS - 1)
    const row = after.rows.find((r) => r.playerId === man.playerId)!
    expect(row.answers!.length).toBe(3)
    expect(row.answers![0]!.answer.length).toBeGreaterThan(5)
    expect(new Map<string, number>(c.scouting.knowledge).get(man.playerId)).toBe(Math.min(100, k0 + 10))
    // The profile carries the same answers.
    expect(career.getPlayer(man.playerId).interview?.answers.length).toBe(3)
    // Once each, and only as many as the week allows.
    expect(career.combineInterview(man.playerId).ok).toBe(false)
    const others = after.rows.filter((r) => r.playerId !== man.playerId).slice(0, COMBINE_INTERVIEW_SLOTS)
    const results = others.map((r) => career.combineInterview(r.playerId).ok)
    expect(results.filter(Boolean).length).toBe(COMBINE_INTERVIEW_SLOTS - 1)
    expect(career.getCombine()!.interviewsLeft).toBe(0)
    // It survives a save.
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString()))))
    expect(loaded.getCombine()!.interviewsLeft).toBe(0)
  }, 240_000)
})

describe('reading the combine', () => {
  const row = (over: object) => ({ playerId: 'p', sprint: 5, agility: 5, strength: 5, interview: 'solid' as const, riser: false, faller: false, ...over })

  it('places in the testing, ties sharing the better place', () => {
    const ranks = testRanks([
      { playerId: 'a', sprint: 9, agility: 9, strength: 9 },
      { playerId: 'b', sprint: 7, agility: 7, strength: 7 },
      { playerId: 'c', sprint: 7, agility: 7, strength: 7 },
      { playerId: 'd', sprint: 2, agility: 2, strength: 2 },
    ])
    expect([...ranks]).toEqual([['a', 1], ['b', 2], ['c', 2], ['d', 4]])
  })

  it('a mover\'s reason is the numbers that moved him', () => {
    expect(moveReason({ row: row({}), publicRank: 10, testRank: 10, field: 200 })).toBeNull()
    expect(moveReason({ row: row({ riser: true, sprint: 9, interview: 'impressive' }), publicRank: 41, testRank: 3, field: 217 }))
      .toBe('Tested 3rd of 217; the lists had him 41st. 9 out of 10 in the sprint. Clubs liked him in the room as well.')
    expect(moveReason({ row: row({ faller: true, strength: 2, interview: 'concerning' }), publicRank: 12, testRank: 190, field: 217 }))
      .toBe('Tested 190th of 217; the lists had him 12th. 2 out of 10 in the strength tests. His interviews left questions.')
  })

  it('knowledge gained is counted, not claimed', () => {
    const g = knowledgeGains([
      { before: 5, after: 20, bandBefore: 'unscouted', bandAfter: 'glimpse' },
      { before: 20, after: 38, bandBefore: 'glimpse', bandAfter: 'partial' },
      { before: 100, after: 100, bandBefore: 'exact', bandAfter: 'exact' },
    ])
    expect(g).toEqual({ players: 2, avgGain: 16.5, movedUpABand: 2, firstRealRead: 1 })
  })
})
