import { describe, expect, it } from 'vitest'
import {
  agreePlan,
  climbTargetFor,
  hotSeatNow,
  judgePlanSeason,
  planBlocksRaise,
  planLetter,
  PLAN_LETTER_POOLS,
  type PlanFacts,
  type PlanLetterKind,
  type RebuildPlan,
} from './rebuildPlan'

const N = 32
const ord = (n: number): string => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

function plan(over: Partial<Parameters<typeof agreePlan>[0]> = {}): RebuildPlan {
  return agreePlan({ teamId: 'FLA', startYear: 2026, teamsInLeague: N, strengthRank: 29, lastRank: 27, lastPoints: 70, firstSeasonHere: false, priorPlansHere: 0, ...over })
}

/** A bottom season: no marks, no climb. */
function facts(year: number, rank: number, points: number, over: Partial<PlanFacts> = {}): PlanFacts {
  return { year, rank, points, madePlayoffs: false, youngCore: 1, picks: 3, capShare: 0.9, teamsInLeague: N, ...over }
}

function run(p: RebuildPlan, seasons: Array<[number, number, number, Partial<PlanFacts>?]>, canFire = true): string[] {
  const out: string[] = []
  let cur: RebuildPlan | null = p
  for (const [year, rank, pts, over] of seasons) {
    if (!cur) break
    const r = judgePlanSeason({ plan: cur, facts: facts(year, rank, pts, over), tenureOk: true, canFire })
    out.push(r.outcome)
    cur = r.plan
  }
  return out
}

describe('rebuild plan: agreeing one', () => {
  it('gives an inherited roster or a bottom-five club three seasons, a second plan two', () => {
    expect(plan().length).toBe(3) // base 29 of 32: bottom five
    expect(plan({ strengthRank: 22, lastRank: 24 }).length).toBe(2)
    expect(plan({ strengthRank: 22, lastRank: 24, firstSeasonHere: true }).length).toBe(3)
    expect(plan({ priorPlansHere: 1 }).length).toBe(2)
  })

  it('sets a climb six places up, out of the bottom quarter, never above the playoff line', () => {
    expect(climbTargetFor(32, N)).toBe(24)
    expect(climbTargetFor(27, N)).toBe(21)
    expect(climbTargetFor(14, N)).toBe(16)
    expect(plan().baseRank).toBe(29)
    expect(plan().climbTarget).toBe(23)
  })
})

describe('rebuild plan: the clock', () => {
  it('a club stuck at the bottom: on plan, warned, hot seat, fired', () => {
    expect(run(plan(), [[2026, 31, 66], [2027, 32, 64], [2028, 32, 63], [2029, 31, 65], [2030, 32, 62]]))
      .toEqual(['onPlan', 'onPlan', 'overdue', 'hotSeat', 'fire'])
  })

  it('one bad year is never a firing', () => {
    expect(run(plan(), [[2026, 32, 60]])).toEqual(['onPlan'])
  })

  it('a climb ends the plan as a success at any point, even overdue', () => {
    expect(run(plan(), [[2026, 31, 66], [2027, 20, 88]])).toEqual(['onPlan', 'climbed'])
    expect(run(plan(), [[2026, 31, 66], [2027, 32, 64], [2028, 32, 63], [2029, 23, 80]])).toEqual(['onPlan', 'onPlan', 'overdue', 'climbed'])
    expect(run(plan(), [[2026, 31, 66], [2027, 26, 82, { madePlayoffs: true }]])).toEqual(['onPlan', 'climbed'])
  })

  it('marks met at the end buy one season; a high pick alone does not', () => {
    const good = { youngCore: 4, picks: 5, capShare: 0.7 }
    expect(run(plan(), [[2026, 31, 66, good], [2027, 30, 70, good], [2028, 27, 78, good], [2029, 27, 79, good]]))
      .toEqual(['onPlan', 'onPlan', 'extended', 'overdue'])
    // Every mark met and the points up, but still last: no extension.
    expect(run(plan(), [[2026, 31, 54, good], [2027, 32, 54, good], [2028, 32, 59, good]]))
      .toEqual(['onPlan', 'onPlan', 'overdue'])
    // Picks and cap kept, kids playing, but the points never rose: no extension.
    expect(run(plan(), [[2026, 31, 66, good], [2027, 31, 66, good], [2028, 31, 66, good]]))
      .toEqual(['onPlan', 'onPlan', 'overdue'])
  })

  it('real progress in an overdue year holds the clock once', () => {
    expect(run(plan(), [[2026, 31, 66], [2027, 32, 64], [2028, 32, 63], [2029, 27, 75], [2030, 27, 76], [2031, 28, 74]]))
      .toEqual(['onPlan', 'onPlan', 'overdue', 'held', 'hotSeat', 'fire'])
  })

  it('no hold from the bottom three, however many points came back', () => {
    expect(run(plan(), [[2026, 31, 66], [2027, 32, 64], [2028, 31, 54], [2029, 30, 64]]))
      .toEqual(['onPlan', 'onPlan', 'overdue', 'hotSeat'])
  })

  it('job security off: the board spares him and keeps the plan', () => {
    expect(run(plan(), [[2026, 31, 66], [2027, 32, 64], [2028, 32, 63], [2029, 31, 65], [2030, 32, 62]], false))
      .toEqual(['onPlan', 'onPlan', 'overdue', 'hotSeat', 'spared'])
  })

  it('the in-season hot seat: overdue, past halfway, off the climb pace, once', () => {
    const p = { ...plan(), stage: 'overdue' as const }
    expect(hotSeatNow(p, 2029, 0.4, 31)).toBe(false)
    expect(hotSeatNow(p, 2029, 0.55, 24)).toBe(false) // within two of 23
    expect(hotSeatNow(p, 2029, 0.55, 31)).toBe(true)
    expect(hotSeatNow({ ...p, hotSeatYear: 2029 }, 2029, 0.6, 31)).toBe(false)
    expect(hotSeatNow({ ...plan() }, 2026, 0.6, 32)).toBe(false) // on plan: no hot seat
  })

  it('budget raises stop past the plan and in a thin plan year; a climb is paid', () => {
    expect(planBlocksRaise('climbed', 0)).toBe(false)
    expect(planBlocksRaise('onPlan', 3)).toBe(false)
    expect(planBlocksRaise('onPlan', 1)).toBe(true)
    expect(planBlocksRaise('overdue', 4)).toBe(true)
    expect(planBlocksRaise('held', 4)).toBe(true)
    expect(planBlocksRaise(null, 0)).toBe(false)
  })
})

describe('rebuild plan: the letters', () => {
  const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscore|showcase|foster|bolster|garner|pivotal|crucial|robust|vibrant|enduring|only time will tell|remains to be seen|sends a message)\b/i

  it('every variant fills every slot and avoids the banned words', () => {
    const p: RebuildPlan = { ...plan(), seasons: [] }
    for (const kind of Object.keys(PLAN_LETTER_POOLS) as PlanLetterKind[]) {
      for (const v of PLAN_LETTER_POOLS[kind]) expect(v.text).not.toMatch(BANNED)
      for (let k = 0; k < 24; k++) {
        const text = planLetter(kind, p, { year: 2028, rank: 31, points: 66, metCount: 3, lastRank: 32, lastPoints: 60 }, ord, `t${k}`)
        expect(text.length).toBeGreaterThan(20)
        expect(text).not.toMatch(/[{}]|undefined|NaN/)
      }
    }
  })

  it('pools carry at least three siblings', () => {
    for (const kind of Object.keys(PLAN_LETTER_POOLS) as PlanLetterKind[]) expect(PLAN_LETTER_POOLS[kind].length).toBeGreaterThanOrEqual(3)
  })

  it('the letters say true numbers', () => {
    const p = plan()
    const t = planLetter('overdue', { ...p, stage: 'overdue' }, { year: 2028, rank: 32 }, ord, 'x')
    expect(t).toMatch(/32nd/)
    expect(t).toMatch(/23rd/)
  })
})
