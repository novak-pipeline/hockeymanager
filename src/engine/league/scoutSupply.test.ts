/**
 * The rules that keep the Reports desk small (scoutSupply.ts), and the same
 * rules live in a career: a GM who never opens the tab still never faces more
 * than a desk's worth, and a second look takes the report off the desk.
 */
import { describe, expect, it } from 'vitest'
import type { ScoutAssignment } from '@domain/scouting'
import {
  DESK_ROOM,
  REPORT_SHELF_DAYS,
  WEEKLY_CAP,
  briefFindsPlayers,
  daysBetweenISO,
  departmentQuota,
  deskRoom,
  GRADE_LINES,
  SLEEPER_BONUS,
  gradeFind,
  standBehind,
  pickWeeklyFilings,
  reportExpired,
  rosterNeedGroups,
  supplyLine,
  weeklyQuota,
  type NotebookEntry,
} from './scoutSupply'

const scout = (id: string, rating: number, kind: ScoutAssignment['target']['kind'] = 'draftClass'): ScoutAssignment => ({
  scoutId: id, name: id, rating,
  target: (kind === 'player' ? { kind, playerId: 'x' } : kind === 'nation' ? { kind, nation: 'Sweden' } : { kind }) as ScoutAssignment['target'],
})

describe('how many reports a scout files', () => {
  it('one a week, two from a top scout, none from a man who is not looking for names', () => {
    expect(weeklyQuota(scout('a', 60))).toBe(1)
    expect(weeklyQuota(scout('a', 85))).toBe(2)
    expect(weeklyQuota(scout('a', 85, 'player'))).toBe(0)
    expect(weeklyQuota(scout('a', 85, 'nextOpponent'))).toBe(0)
    expect(weeklyQuota(scout('a', 85, 'ownProspects'))).toBe(0)
    expect(briefFindsPlayers({ kind: 'nation', nation: 'Sweden' })).toBe(true)
  })

  it('the department number follows from the staff, and is capped', () => {
    expect(departmentQuota([scout('a', 60), scout('b', 85), scout('c', 70, 'player')])).toBe(3)
    expect(departmentQuota(Array.from({ length: 20 }, (_, i) => scout(`s${i}`, 80)))).toBe(WEEKLY_CAP)
    expect(supplyLine([scout('a', 60), scout('c', 70, 'player')])).toEqual({ filing: 1, scouts: 2, perWeek: 1 })
  })

  it('nobody files onto a full desk', () => {
    expect(deskRoom(0)).toBe(DESK_ROOM)
    expect(deskRoom(DESK_ROOM)).toBe(0)
    expect(deskRoom(DESK_ROOM + 30)).toBe(0)
    const notebook: NotebookEntry[] = Array.from({ length: 30 }, (_, i) => ({ playerId: `p${i}`, scoutId: `s${i % 10}`, score: 90 - i }))
    const scouts = Array.from({ length: 10 }, (_, i) => scout(`s${i}`, 80))
    expect(pickWeeklyFilings({ notebook, scouts, waiting: DESK_ROOM })).toEqual([])
    expect(pickWeeklyFilings({ notebook, scouts, waiting: DESK_ROOM - 2 })).toHaveLength(2)
    expect(pickWeeklyFilings({ notebook, scouts, waiting: 0 })).toHaveLength(WEEKLY_CAP)
  })

  it('each scout files his best names up to his own number, best first', () => {
    const notebook: NotebookEntry[] = [
      { playerId: 'a1', scoutId: 'a', score: 90 }, { playerId: 'a2', scoutId: 'a', score: 88 }, { playerId: 'a3', scoutId: 'a', score: 86 },
      { playerId: 'b1', scoutId: 'b', score: 70 },
      { playerId: 'n1', score: 80 }, { playerId: 'n2', score: 79 },
      { playerId: 'gone', scoutId: 'left-the-club', score: 60 },
    ]
    const picks = pickWeeklyFilings({ notebook, scouts: [scout('a', 60), scout('b', 85)], waiting: 0 }).map((p) => p.playerId)
    // One from scout a, one shared slot for the unowned, one from b.
    expect(picks).toEqual(['a1', 'n1', 'b1'])
  })

  it('a department with nobody looking files nothing', () => {
    expect(pickWeeklyFilings({ notebook: [{ playerId: 'n1', score: 80 }], scouts: [scout('a', 90, 'player')], waiting: 0 })).toEqual([])
  })
})

describe('the grade is a recommendation, and A is rare', () => {
  const f = (ceiling: number, knowledge: number, sleeper = false) => gradeFind({ ceiling, knowledge, sleeper })

  it('a thin file marks the projection down', () => {
    expect(standBehind({ ceiling: 90, knowledge: 100, sleeper: false })).toBe(90)
    expect(standBehind({ ceiling: 90, knowledge: 60, sleeper: false })).toBe(82)
    expect(standBehind({ ceiling: 90, knowledge: 60, sleeper: true })).toBe(85)
  })

  it('A+ needs a franchise projection the scout can stand behind', () => {
    expect(f(89, 100)).toBe('A+')
    // The same five-star guess the week he turned up is a B, and even the best
    // projection in the class is an A at most until the file is thicker.
    expect(f(89, 55)).toBe('B')
    expect(f(96, 55)).toBe('A')
    expect(f(96, 100)).toBe('A+')
  })

  it('a top-six projection off a new file is a C; a second look can make it a B', () => {
    expect(f(78, 55)).toBe('C')
    expect(f(78, 95)).toBe('B')
    expect(f(84, 55)).toBe('B')
    expect(f(84, 95)).toBe('A')
  })

  it('being ahead of the public lists is worth a little, never a whole grade band', () => {
    expect(f(74, 55, true)).toBe('C')
    expect(f(80, 55, true)).toBe('B')
    expect(SLEEPER_BONUS).toBeLessThan(GRADE_LINES.A - GRADE_LINES.B)
  })

  it('over a season\'s worth of flagged names, A and A+ are the minority', () => {
    // The ceilings our scouts gave the 79 names they flagged in one imported
    // season (seed 2029), every one filed the week it turned up (knowledge 55).
    const pool = [96, 95, 95, 94, 94, 93, 92, 89, 89, 89, 88, 87, 87, 87, 86, 85, 84, 84, 83, 83, 82, 82, 82, 81, 80, 80, 80, 80, 80, 79, 79, 79, 78, 78, 78, 78, 77, 77, 77, 77, 77, 77, 76, 76, 76, 76, 76, 76, 76, 76, 76, 75, 75, 75, 74, 74, 74, 73, 73, 73, 73, 73, 72, 72, 72, 72, 72, 72, 72, 72, 71, 71, 71, 71, 69, 68, 66, 66, 65]
    const count: Record<string, number> = {}
    for (const c of pool) { const g = f(c, 55); count[g] = (count[g] ?? 0) + 1 }
    expect((count['A+'] ?? 0) / pool.length).toBeLessThan(0.06)
    expect(((count['A+'] ?? 0) + (count.A ?? 0)) / pool.length).toBeLessThan(0.2)
    expect((count.C ?? 0) / pool.length).toBeGreaterThan(0.5)
    expect(count.B ?? 0).toBeGreaterThan(count.A ?? 0)
  })
})

describe('a report nobody answers leaves on its own', () => {
  it('the better the grade, the longer it waits', () => {
    expect(REPORT_SHELF_DAYS.C).toBeLessThan(REPORT_SHELF_DAYS.B)
    expect(REPORT_SHELF_DAYS.B).toBeLessThan(REPORT_SHELF_DAYS.A)
    expect(REPORT_SHELF_DAYS.A).toBeLessThan(REPORT_SHELF_DAYS['A+'])
    expect(reportExpired('C', 14)).toBe(false)
    expect(reportExpired('C', 15)).toBe(true)
    expect(reportExpired('A+', 50)).toBe(false)
  })

  it('days between dates', () => {
    expect(daysBetweenISO('2026-12-23', '2027-01-02')).toBe(10)
    expect(daysBetweenISO('2026-10-01', '2026-10-01')).toBe(0)
    expect(daysBetweenISO('junk', '2026-10-01')).toBe(0)
  })
})

describe('roster needs', () => {
  it('thin groups are the ones short of NHL-quality bodies', () => {
    const roster = [
      ...Array.from({ length: 3 }, () => ({ position: 'C', overall: 75 })),
      ...Array.from({ length: 5 }, () => ({ position: 'LW', overall: 72 })),
      ...Array.from({ length: 4 }, () => ({ position: 'D', overall: 74 })),
      { position: 'D', overall: 60 },
      { position: 'G', overall: 80 }, { position: 'G', overall: 70 },
    ]
    expect([...rosterNeedGroups(roster)]).toEqual(['D'])
  })
})

/* The rules live in a career. */
describe('the desk in a live career', () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  async function career(): Promise<any> {
    const { generateLeague } = await import('@data/generate')
    const { Career } = await import('@engine/career/career')
    const data = generateLeague({ seed: 5150 })
    return new Career(data, 5150, data.league.teams[1]!)
  }
  const youths = (c: any, n: number): string[] => {
    const own = c.ownOrgIds() as Set<string>
    const out: string[] = []
    for (const p of c.data.players.values()) {
      if (out.length >= n) break
      if (!own.has(p.id) && p.age <= 20) out.push(p.id)
    }
    return out
  }
  const rec = (id: string, grade: 'A+' | 'A' | 'B' | 'C', foundDate: string) => ({ playerId: id, scoutName: 'Test Scout', foundDate, reason: 'r', grade })

  it('a pile from an old save is cut to a desk, and the rest go back to the notebook', async () => {
    const c = await career()
    const ids = youths(c, 40)
    c.scouting.recommendations = ids.map((id: string) => rec(id, 'A', '2026-10-05'))
    c.scouting.shortlist = [ids[0]]
    c.scouting.notebook = []
    c.migrateScoutSupply()
    const waiting = c.getScouting().recommendations.filter((r: any) => !r.shortlisted)
    expect(waiting.length).toBeLessThanOrEqual(DESK_ROOM)
    expect(c.getScouting().recommendations.some((r: any) => r.playerId === ids[0] && r.shortlisted)).toBe(true)
    expect(c.scouting.notebook.length).toBe(40 - 1 - waiting.length)
  })

  it('an idle GM never faces more than a desk, and stale reports leave', async () => {
    const c = await career()
    const ids = youths(c, 60)
    c.scouting.recommendations = []
    c.scouting.notebook = ids.map((id: string) => ({ playerId: id }))
    // Every name clears the bar in this test: the rule under test is the desk.
    c.evaluateForRecommendation = (p: any, day: number) => rec(p.id, 'C', c.constructor ? new Date(Date.UTC(c.year, 9, day)).toISOString().slice(0, 10) : '')
    let peak = 0
    let filed = 0
    let expired = 0
    for (let week = 1; week <= 12; week++) {
      const r = c.fileScoutReports(week * 7)
      filed += r.filed
      expired += r.expired
      peak = Math.max(peak, c.scouting.recommendations.length)
      expect(r.filed).toBeLessThanOrEqual(WEEKLY_CAP)
    }
    expect(peak).toBeLessThanOrEqual(DESK_ROOM)
    expect(filed).toBeGreaterThan(DESK_ROOM)
    expect(expired).toBeGreaterThan(0)
  })

  it('take another look takes the report off the desk and brings it back updated', async () => {
    const c = await career()
    const [id] = youths(c, 1)
    const today = new Date(Date.UTC(c.year, 9, Math.max(1, c.currentDay))).toISOString().slice(0, 10)
    c.scouting.recommendations = [rec(id!, 'B', today)]
    c.evaluateForRecommendation = (p: any) => rec(p.id, 'A', 'later')
    expect(c.getScouting().recommendations.map((r: any) => r.playerId)).toContain(id)
    expect(c.rescoutProspect(id).ok).toBe(true)
    const view = c.getScouting()
    expect(view.recommendations.map((r: any) => r.playerId)).not.toContain(id)
    expect(view.reportSupply.secondLooks.map((r: any) => r.playerId)).toEqual([id])
    // Not back while the scout is still out.
    c.fileScoutReports(c.currentDay + 3)
    expect(c.getScouting().recommendations.map((r: any) => r.playerId)).not.toContain(id)
    const back = c.fileScoutReports(c.currentDay + 14)
    expect(back.returned).toBe(1)
    const row = c.getScouting().recommendations.find((r: any) => r.playerId === id)
    expect(row?.secondLook).toBe(true)
    expect(row?.grade).toBe('A')
    expect(c.getScouting().reportSupply.secondLooks).toEqual([])
  })

  it('the new state survives a save and a reload', async () => {
    const c = await career()
    const { Career } = await import('@engine/career/career')
    const ids = youths(c, 3)
    c.scouting.notebook = [{ playerId: ids[0] }]
    c.scouting.relook = [{ playerId: ids[1], sent: '2026-10-09' }]
    const snap = c.exportSnapshot('t', new Date(0).toISOString())
    expect(snap.scoutSupplyRule).toBe(true)
    const loaded = Career.fromSnapshot(JSON.parse(JSON.stringify(snap))) as any
    expect(loaded.scouting.notebook).toEqual([{ playerId: ids[0] }])
    expect(loaded.scouting.relook).toEqual([{ playerId: ids[1], sent: '2026-10-09' }])
  })
})
