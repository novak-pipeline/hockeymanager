/**
 * The summer's two event screens read the sim and never write it: the draft
 * lottery show reveals the draw that was made, and the combine screen shows the
 * tests, the movers and the knowledge the week really added.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { COMBINE_INTERVIEW_SLOTS, knowledgeGains, moveReason, testRanks } from '@engine/league/combineEvent'
import { lotteryOdds } from '@engine/league/tentpoles'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function toSummer(seed: number, teamIdx = 5): { career: Career; c: any } {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[teamIdx]!)
  const c = career as any
  c.trainingCamp = null
  c.boardMeetingYear = null
  for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
  return { career, c }
}

describe('the draft lottery show', () => {
  // Several seasons and several clubs in the user's chair, so the show is
  // checked both for a club in the lottery and for one that made the playoffs.
  for (const [seed, teamIdx] of [[7301, 5], [7304, 0], [7305, 11], [7306, 8]] as const) {
    it(`holds only the clubs that missed the playoffs, and reveals the draw the sim made (seed ${seed})`, () => {
      const { career, c } = toSummer(seed, teamIdx)
      expect(career.getDashboard().lotteryPending).toBeUndefined()
      const playoffClubs = new Set<string>()
      for (const s of c.playoffs.rounds[0].series) { playoffClubs.add(s.highSeedTeamId); playoffClubs.add(s.lowSeedTeamId) }
      expect(playoffClubs.size).toBeGreaterThan(0)
      career.step() // the season closes; the lottery is drawn
      expect(career.getDashboard().lotteryPending).toBe(true)
      const view = career.getDraftLottery()!
      const allClubs = (c.data.league.teams as string[]).map(String)
      const missed = allClubs.filter((id) => !playoffClubs.has(id)).sort()

      // The drum, the odds table and the board are the same clubs: every club
      // that missed the playoffs and nobody else.
      expect(view.pool.map((x) => x.teamId).sort()).toEqual(missed)
      expect(view.order.map((x) => x.teamId).sort()).toEqual(missed)
      for (const x of [...view.pool, ...view.order]) expect(playoffClubs.has(x.teamId)).toBe(false)
      for (const d of view.draws!) {
        expect(playoffClubs.has(d.teamId)).toBe(false)
        const club = view.order.find((x) => x.teamId === d.teamId)!
        expect([club.seed, club.pick]).toEqual([d.seed, d.pick])
        expect(d.seed - d.pick).toBeLessThanOrEqual(view.maxJump!)
        // (the worst record, jumped by the first winner, can win the second draw and pick second)
        expect(d.seed - d.pick).toBeGreaterThanOrEqual(d.seed === 1 ? -1 : 0)
      }
      expect(view.draws![0]!.teamId).toBe(view.winnerTeamId)

      // The same order the draft is built from.
      expect(view.order.map((x) => x.abbr)).toEqual(c.lastLottery.orderAbbrs)
      expect(view.order.map((x) => x.pick)).toEqual(view.order.map((_, i) => i + 1))
      for (const club of view.order) expect(club.pick - club.seed).toBeLessThanOrEqual(2)
      const firstRound = c.offseason.draft.order.filter((p: any) => p.round === 1).map((p: any) => p.originalTeamId as string)
      expect(firstRound.slice(0, view.order.length)).toEqual(view.order.map((x) => x.teamId))
      for (const id of firstRound.slice(view.order.length)) expect(playoffClubs.has(id)).toBe(true)
      // The lottery moves first-round picks only: round two runs by record.
      const secondRound = c.offseason.draft.order.filter((p: any) => p.round === 2).map((p: any) => p.originalTeamId as string)
      expect(secondRound.slice(0, view.pool.length)).toEqual(view.pool.map((x) => x.teamId))

      // The stated odds are the sim's own, worst record first, and sum to 100%.
      expect(view.pool.map((x) => x.seed)).toEqual(view.pool.map((_, i) => i + 1))
      const odds = lotteryOdds(view.pool.length)
      expect(view.pool.map((x) => x.odds)).toEqual(odds.draw)
      expect(view.pool.map((x) => x.oddsFirst)).toEqual(odds.first)
      expect(view.pool.map((x) => x.oddsSecond)).toEqual(odds.second)
      expect(Math.round(view.pool.reduce((s, x) => s + x.odds!, 0) * 10) / 10).toBe(100)

      // The user's club is marked whether it is in the lottery or not.
      const uid = c.userTeamId as string
      if (playoffClubs.has(uid)) {
        expect(view.order.some((x) => x.isUser)).toBe(false)
        expect(view.userOutside).toBeDefined()
        expect(view.userOutside!.slot).toBe(firstRound.indexOf(uid) + 1)
        expect(view.userOutside!.slot).toBeGreaterThan(view.order.length)
      } else {
        expect(view.order.filter((x) => x.isUser)).toHaveLength(1)
        expect(view.pool.filter((x) => x.isUser)).toHaveLength(1)
        expect(view.userOutside).toBeUndefined()
      }

      // Watching it changes nothing, and it survives a save.
      const again = JSON.stringify(career.getDraftLottery())
      for (let i = 0; i < 5; i++) career.getDraftLottery()
      expect(JSON.stringify(career.getDraftLottery())).toBe(again)
      const snap = career.exportSnapshot('t', new Date(0).toISOString())
      const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
      expect(JSON.stringify(loaded.getDraftLottery())).toBe(again)
    }, 240_000)
  }

  it('a save from before the two-draw lottery still opens: the show gets the eight clubs that were in that draw', () => {
    const { career, c } = toSummer(7301, 5)
    career.step()
    const l = c.lastLottery
    // The old shape: an eight-club pool, one winner first, no draws on file.
    const seeds: string[] = l.seedTeamIds
    const winner = seeds[3]!
    c.lastLottery = {
      orderAbbrs: l.orderAbbrs, movedUp: null, year: l.year, seedTeamIds: seeds,
      orderTeamIds: [winner, ...seeds.filter((id) => id !== winner)],
      winnerTeamId: winner,
      pool: seeds.slice(0, 8).map((teamId, i) => ({ teamId, odds: [25, 19.5, 15.6, 11.5, 8.5, 6.2, 4.5, 3.2][i]! })),
    }
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', new Date(0).toISOString()))))
    const view = loaded.getDraftLottery()!
    expect(view.pool).toHaveLength(8)
    expect(view.order.map((x) => x.teamId).sort()).toEqual(view.pool.map((x) => x.teamId).sort())
    expect(view.draws).toEqual([{ teamId: winner, seed: 4, pick: 1 }])
    expect(view.order[0]!.teamId).toBe(winner)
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
    // Nobody of ours was booked for the combine: the published numbers only
    // (scoutTrips.COMBINE_TV_SHARE of a scout's week).
    expect(view.attendedBy ?? []).toEqual([])
    expect(view.gains.avgGain).toBeGreaterThanOrEqual(6)
    expect(view.gains.avgGain).toBeLessThanOrEqual(14)
    expect(view.rows.some((r) => r.riser)).toBe(true)
  }, 240_000)

  it('a scout booked for the combine sits in all week: full reads, every kid on his board, a report', () => {
    const data = generateLeague({ seed: 7303 })
    const career = new Career(data, 7303, data.league.teams[5]!)
    const c = career as any
    c.trainingCamp = null
    c.boardMeetingYear = null
    c.syncScoutRoster()
    const scout = c.userScoutStaff()[0]
    expect(career.bookScoutTrip(scout.id, 'combine').ok).toBe(true)
    for (let i = 0; i < 900 && career.getDashboard().phase !== 'offseason'; i++) career.step()
    career.step()
    career.step()
    const view = career.getCombine()!
    expect(view.attendedBy).toEqual([scout.name])
    expect(view.gains.avgGain).toBeGreaterThanOrEqual(10)
    const hist = new Set((c.scouting.scoutHistory ?? []).find(([sid]: [string]) => sid === scout.id)?.[1] ?? [])
    for (const r of view.rows) expect(hist.has(r.playerId)).toBe(true)
    const mail = c.news.find((n: any) => n.category === 'scouting' && n.headline.includes(scout.name) && n.headline.includes('Combine'))
    expect(mail, 'combine trip report').toBeTruthy()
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

describe('one public list', () => {
  it('the war room and the draft board give a boy the same public rank, whoever joins the class on June 1', () => {
    const { career, c } = toSummer(7301)
    for (let i = 0; i < 6 && !(c.offseason?.stage === 'awards' && c.offseason.summerBeat === 2); i++) career.step()
    expect(c.offseason.summerBeat).toBe(2)
    const cls = c.data.league.draftClasses.find((d: any) => d.year === c.year + 1)
    // a good boy whose club lets him go that day: until then he is not in the class
    const boy = cls.prospects[5].playerId as string
    cls.prospects.splice(5, 1)
    cls.prospects.forEach((x: any, i: number) => { x.rank = i + 1 })
    c.getDraftRankings()
    expect(c.draftRankCache).not.toBeNull()
    const rights = c.resolveRightsDeadlines.bind(c)
    c.resolveRightsDeadlines = (...a: any[]) => { rights(...a); if (a[1] !== 'june') return; c.addToOpenDraftClass(c.data.players.get(boy)); expect(c.draftRankCache).toBeNull() }
    career.step()
    expect(cls.prospects.some((x: any) => x.playerId === boy)).toBe(true)
    const room = c.preDraftScene.board as Array<{ playerId: string; consensusRank: number }>
    expect(room.length).toBeGreaterThan(3)
    const list = (): Map<string, number> => new Map(cls.prospects.map((x: any) => [x.playerId, x.rank]))
    for (const k of room) expect(list().get(k.playerId)).toBe(k.consensusRank)
    career.step()
    expect(career.draftPending()).toBe(true)
    for (const k of room) expect(list().get(k.playerId)).toBe(k.consensusRank)
  })
})
