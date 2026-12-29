/**
 * Picks wait for draft day, and the war room meets over the whole class.
 *
 * QA seed 61222 (2026-12-22): a summer-start fictional career, club #13. On May 5, with the lottery just drawn,
 * the Draft tab's "Sim entire draft" ran all seven rounds; on June 18 the war room then met over the 30 kids
 * nobody took and put the public's 208th-238th at our 1st-15th. Picks now wait for draft day, and the room
 * reads the full class.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

describe('the draft waits for draft day', () => {
  it('a GM who never scouted: Sim entire draft on May 5 does nothing, and the war room board is the class', () => {
    const data = generateLeague({ seed: 61222 })
    const career = new Career(data, 61222, data.league.teams[12]!)
    career.startAtOffseason()
    let triedEarly = false
    let picksAfterEarlyTry = -1
    let seasonStarted = false
    try {
      runAutopilot(career, {
        seasons: 2, source: 'draftDayOnly',
        onStep: (c) => {
          if (c.seasonPhase !== 'offseason') { seasonStarted = true; return }
          if (!seasonStarted) return
          const d = c.getDraft()
          if (!triedEarly && d && c.getOffseason()?.stage === 'awards') {
            triedEarly = true
            c.autoDraft()
            c.simNextPick()
            picksAfterEarlyTry = c.getDraft()!.board.filter((b) => b.selection).length
            expect(c.getDraft()!.notOpenYet).toBe(true)
            expect(c.getDraft()!.userIsOnClock).toBe(false)
          }
          if (c.getPreDraftMeeting()) throw new Error('war room')
        },
      })
    } catch (e) { if (!/war room/.test(String(e))) throw e }
    expect(triedEarly).toBe(true)
    expect(picksAfterEarlyTry).toBe(0)

    const view = career.getPreDraftMeeting()
    expect(view).not.toBeNull()
    const board = view!.board
    // Our top 15: a kid nobody of ours has seen sits about where the public has him.
    for (const r of board.filter((b) => b.ourRank <= 15 && !b.seen)) {
      expect(Math.abs(r.consensusRank - r.ourRank), `${r.name} ours ${r.ourRank}, public ${r.consensusRank}`).toBeLessThanOrEqual(15)
    }
    // The public's top 10 never vanish: each is on the board (marked by where he'll go).
    const onBoard = new Set(board.map((b) => b.playerId))
    const cls = career.data.league.draftClasses.find((c) => c.year === view!.draftYear)!
    for (const p of cls.prospects.filter((x) => x.rank <= 10)) expect(onBoard.has(p.playerId as string)).toBe(true)
    // Nothing was picked before draft day.
    expect(career.getDraft()!.board.some((b) => b.selection)).toBe(false)

    // On the clock, "first on our list" is said of one man only: the first name left on it. And nobody projects
    // a kid none of ours has watched. (The room and the plan line used to name different men first.)
    career.delegatePreDraftMeeting()
    for (let i = 0; i < 6 && career.getDraft()!.notOpenYet; i++) career.step()
    for (let i = 0; i < 250 && !career.getDraft()!.userIsOnClock; i++) career.simNextPick()
    const dv = career.getDraft()!
    expect(dv.userIsOnClock).toBe(true)
    const ours = new Map(career.getDraftRankings().scoutBoard.map((r) => [r.playerId, r.rank]))
    const left = dv.prospects.filter((r) => r.takenAt === undefined)
      .sort((a, b) => (ours.get(a.playerId) ?? 1e5) - (ours.get(b.playerId) ?? 1e5) || a.rank - b.rank)
    expect(dv.advice!.length).toBeGreaterThan(2)
    for (const a of dv.advice!) {
      const saysFirst = /(?<!isn't |Not )(first on our list|well clear on our list|tops our board)/i.test(a.reason)
      if (saysFirst || a.isConsensus) expect(a.playerId, `${a.staffName}: ${a.reason}`).toBe(left[0]!.playerId)
      if (!ours.has(a.playerId)) expect(a.reason).not.toMatch(/by our read|the reports say|projection is/i)
    }
  }, 240_000) // plays a whole season first
})
