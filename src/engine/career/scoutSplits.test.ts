/**
 * The staff board built from the scouts' views: the room's lean moves a kid
 * the scouts like, a split between two scouts is named in a line with each
 * man's reason, leaning on one scout moves the board his way, and the war room
 * argues the biggest split (go with the high man = up, the low man = down).
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { validateModDatabase, loadModDatabase } from '@data'
import { Career } from './career'
import { addKnowledge, knowledgeOf } from '@engine/league/scouting'
import { SINK_PLACES, SPLIT_GAP, SPLIT_POOLS, splitLine } from './scoutSplits'
import { applyPreDraftChoices, buildPreDraftScene, planOrder, type PreDraftInput, type PreDraftProspect } from './preDraftMeeting'

const REAL_DB = 'K:/Hockey Game/mods/nhl-ehm/database.json'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('split line and pools', () => {
  it('names both men by surname with ordinals', () => {
    expect(splitLine({ scoutName: 'Ollie Lindqvist', rank: 9 }, { scoutName: 'Jan Bergstrom', rank: 31 })).toBe('Lindqvist has him 9th, Bergstrom 31st')
    expect(splitLine({ scoutName: 'A B', rank: 12 }, { scoutName: 'C D', rank: 22 })).toBe('B has him 12th, D 22nd')
  })
  it('pools are deep and clean', () => {
    for (const pool of Object.values(SPLIT_POOLS)) {
      expect(pool.length).toBeGreaterThanOrEqual(5)
      for (const v of pool) expect(v.text).not.toMatch(/\b(delve|showcase|pivotal|crucial|elevate|testament)\b|—/i)
    }
  })
})

const sp = (id: string, name: string, title: string) => ({ id, name, title })
function prospect(i: number, over: Partial<PreDraftProspect> = {}): PreDraftProspect {
  return {
    playerId: `p${i}`, name: `Kid Number${i}`, position: 'C', group: 'F', age: 18,
    club: 'London (OHL)', ourRank: i, consensusRank: i, seen: true, watchedBy: ['Al Area', 'Bo Bergstrom'],
    statLine: `${10 + i} goals, ${30 + i} points in 60 games`, role: 'a top-six forward', ...over,
  }
}
function input(board: PreDraftProspect[]): PreDraftInput {
  return {
    draftYear: 2026, year: 2025, day: 200,
    headScout: sp('hs', 'Hank Head', 'Head Scout'),
    areaScouts: [{ ...sp('as0', 'Al Area', 'Ontario Scout'), region: 'Ontario' }, { ...sp('as1', 'Bo Bergstrom', 'Sweden Scout'), region: 'Sweden' }],
    agm: sp('agm', 'Andy Agm', 'Assistant GM'), coach: sp('hc', 'Carl Coach', 'Head Coach'),
    picks: [{ overall: 8, round: 1 }], lottery: null, board,
    depth: { F: 9, D: 6, G: 2 }, deficit: { F: 0, D: 0, G: 0 }, coachLean: 'F',
    slotValues: Array.from({ length: 96 }, (_, i) => Math.max(1, 100 - i * 1.5)),
  }
}

describe('the war room argues the biggest split', () => {
  const split = {
    hi: { speakerId: 'as0', name: 'Al Area', rank: 6, reason: 'He wins every board battle and keeps the puck.' },
    lo: { speakerId: 'as1', name: 'Bo Bergstrom', rank: 29, reason: 'His feet are heavy and the league gets faster.' },
    readers: 2,
  }
  const board = Array.from({ length: 12 }, (_, i) => prospect(i + 1, i === 9 ? { split } : {}))

  it('both men speak with their own reason; the facts carry the ranks', () => {
    const s = buildPreDraftScene(input(board))
    const item = s.items.find((x) => x.title.startsWith('Where we split'))!
    expect(item).toBeTruthy()
    expect(item.speakerId).toBe('as0')
    expect(item.intro[0]!.text).toContain(split.hi.reason)
    expect(item.replies![0]!.speakerId).toBe('as1')
    expect(item.replies![0]!.text).toContain(split.lo.reason)
    expect(item.facts![0]).toMatch(/Area has him 6th, Bergstrom 29th/)
    for (const l of [...item.intro, ...item.replies!]) expect(l.text).not.toMatch(/\{|\}|undefined/)
    expect(item.defaultOptionId).toBe('room')
  })

  it('going with the low man sinks him on draft day; the high man boosts him', () => {
    const s = buildPreDraftScene(input(board))
    const item = s.items.find((x) => x.title.startsWith('Where we split'))!
    const lo = applyPreDraftChoices(s, { [item.id]: 'lo' }, false).plan
    expect(lo.sunk).toEqual(['p10'])
    const cands = board.map((p) => ({ id: p.playerId, boardRank: p.ourRank, group: p.group }))
    const order = planOrder(cands, lo).map((c) => c.id)
    // 10th + SINK_PLACES sorts behind the 11th and 12th: last on a 12-man board.
    expect(order.indexOf('p10')).toBe(Math.min(board.length - 1, 9 + SINK_PLACES))
    const hi = applyPreDraftChoices(s, { [item.id]: 'hi' }, false).plan
    expect(hi.boosted).toContain('p10')
  })

  it('no split item when nobody in the room is far apart', () => {
    const s = buildPreDraftScene(input(Array.from({ length: 12 }, (_, i) => prospect(i + 1))))
    expect(s.items.some((x) => x.title.startsWith('Where we split'))).toBe(false)
  })
})

describe('the staff board from the scouts (real class)', () => {
  it.skipIf(!existsSync(REAL_DB))('the room moves kids, names splits, and leaning on a scout moves the board his way', () => {
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(REAL_DB, 'utf8'))), { seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3]!) as any
    const first = c.getDraftRankings()
    const pool: string[] = first.rankings.slice(0, 60).map((r: any) => r.playerId)
    const scouts = first.scoutBoards.slice(0, 3)
    expect(scouts.length).toBeGreaterThanOrEqual(2)
    // Every scout saw the whole top 60; make the department know them well.
    c.scouting.scoutHistory = scouts.map((b: any) => [b.scoutId, pool])
    for (const id of pool) addKnowledge(c.scouting, id, Math.max(0, 80 - knowledgeOf(c.scouting, id)))
    c.draftRankCache = null
    const ranks = c.getDraftRankings()
    const rows = ranks.scoutBoard.filter((r: any) => pool.includes(r.playerId))
    expect(rows.every((r: any) => (r.splits?.length ?? 0) === scouts.length)).toBe(true)
    const split = rows.filter((r: any) => r.split)
    expect(split.length).toBeGreaterThan(0)
    for (const r of split) {
      const hi = r.splits[0], lo = r.splits[r.splits.length - 1]
      expect(lo.rank - hi.rank).toBeGreaterThanOrEqual(SPLIT_GAP)
      expect(r.split).toContain(hi.scoutName.split(' ').slice(-1)[0])
    }
    expect(rows.some((r: any) => Math.abs(r.roomLean ?? 0) >= 1)).toBe(true)

    // Lean on the scout with the most love for one split kid: that kid moves up.
    const kid = split[0]
    const hiId = kid.splits[0].scoutId
    const before = ranks.scoutBoard.find((r: any) => r.playerId === kid.playerId).rank
    expect(c.setBoardLean(hiId).ok).toBe(true)
    const leaned = c.getDraftRankings()
    expect(leaned.scoutBoards.find((b: any) => b.scoutId === hiId).leanedOn).toBe(true)
    const after = leaned.scoutBoard.find((r: any) => r.playerId === kid.playerId)?.rank ?? 999
    expect(after).toBeLessThanOrEqual(before)
    // Saved with the career.
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01T00:00:00Z')))
    expect(snap.boardLeanScoutId).toBe(hiId)
  }, 240_000)
})
