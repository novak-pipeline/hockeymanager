import { describe, expect, it } from 'vitest'
import {
  buildStaffMeetingScene,
  delegatedChoices,
  type StaffCast,
  type StaffFinding,
} from './staffMeetingScene'

const CAST: StaffCast = {
  headCoach: { id: 'hc', name: 'Mike Sorel', title: 'Head Coach' },
  asstCoach: { id: 'ac', name: 'Dave Reid', title: 'Assistant Coach' },
  physio: { id: 'py', name: 'Dr. Lang', title: 'Head Physio' },
  asstGM: { id: 'agm', name: 'Tom Vance', title: 'Assistant GM' },
}

const REC = { w: 10, l: 6, otl: 2 }

function scene(findings: StaffFinding[]) {
  return buildStaffMeetingScene({ findings, cast: CAST, day: 100, year: 2025, record: REC })
}

/* The regular meeting's questions are built in staffRoom.ts (staffRoom.test.ts).
 * What is composed here: the playoff meeting's calls and the briefings. */
const NET: StaffFinding = { kind: 'playoffGoalie', starterId: 'g1', starterName: 'Anders Holm', starterLine: '.879 in 3 games', backupId: 'g2', backupName: 'Ilya Berg', backupLine: '.921 in 1 game', lean: 'switch' }
const HURT: StaffFinding = { kind: 'playoffPlayHurt', playerId: 'p2', name: 'Larsson', games: 3, injury: 'sprained ankle', elimination: false }
const SHADOW: StaffFinding = { kind: 'playoffMatchup', star: 'Nyberg', starLine: '80 points in 82 games', opp: 'Boston', home: true, on: false, lean: 'on' }

describe('buildStaffMeetingScene', () => {
  it('produces a proposal per finding, attributed to the right staff voice', () => {
    const s = scene([NET, HURT, SHADOW])
    expect(s.proposals.map((p) => p.speakerId)).toEqual(['hc', 'py', 'ac']) // the net first, by severity
  })

  it('the net flips for real, and only when the staff lean that way by default', () => {
    const p = scene([NET]).proposals[0]!
    expect(p.options.find((o) => o.id === 'switch')!.action).toEqual({ type: 'swapGoalies' })
    expect(p.defaultOptionId).toBe('switch')
    expect(scene([{ ...NET, lean: 'ride' } as StaffFinding]).proposals[0]!.defaultOptionId).toBe('ride')
  })

  it('nobody is rushed back hurt by default', () => {
    const p = scene([HURT]).proposals[0]!
    expect(p.defaultOptionId).toBe('hold')
    expect(p.options.find((o) => o.id === 'dress')!.action).toEqual({ type: 'playThrough', playerId: 'p2' })
  })

  it('empty findings → no proposals (career layer then skips convening)', () => {
    expect(scene([]).proposals).toHaveLength(0)
  })

  it('every option carries an executable action and a receipt detail', () => {
    for (const p of scene([NET, HURT, SHADOW]).proposals) {
      for (const o of p.options) {
        expect(o.action).toBeTruthy()
        expect(o.detail.length).toBeGreaterThan(0)
      }
      // the default option must exist in the option set
      expect(p.options.some((o) => o.id === p.defaultOptionId)).toBe(true)
    }
  })
})

describe('info briefings', () => {
  const FORM: StaffFinding = {
    kind: 'teamFormInfo', record: '10-6-2', points: 22, lastTen: '6-3-1', gfPer: 3.2, gaPer: 2.7, streakText: 'won 3 straight', trend: 'up',
  }

  it('a team-form briefing is an INFO item: no options, cited facts, headache coach voice', () => {
    const s = scene([FORM])
    const p = s.proposals[0]!
    expect(p.info).toBe(true)
    expect(p.options).toHaveLength(0)
    expect(p.speakerId).toBe('hc') // head coach opens
    expect(p.facts).toBeTruthy()
    expect(p.facts!.some((f) => f.includes('10-6-2') && f.includes('22 pts'))).toBe(true)
    expect(p.facts!.some((f) => f.includes('Last 10: 6-3-1'))).toBe(true)
    expect(p.facts!.some((f) => f.includes('3.2') && f.includes('2.7'))).toBe(true)
  })

  it('the state-of-the-team briefing always opens the meeting, ahead of urgent decisions', () => {
    const s = scene([
      NET,
      FORM,
    ])
    expect(s.proposals[0]!.title).toBe('Where we stand') // form info opens
    expect(s.proposals[0]!.info).toBe(true)
    expect(s.proposals[1]!.title).toBe('The net: Ilya Berg or Anders Holm?') // decision follows
  })

  it('injury-outlook briefing lists hurt players with a return-timeline phrase', () => {
    const s = scene([{
      kind: 'injuryOutlookInfo', count: 2,
      items: [{ name: 'Kane', weeks: 3, desc: 'MCL sprain' }, { name: 'Toews', weeks: 0, desc: 'Upper body' }],
    }])
    const p = s.proposals[0]!
    expect(p.info).toBe(true)
    expect(p.speakerId).toBe('py') // physio
    expect(p.facts!.some((f) => f.includes('Kane') && f.includes('out ~3 weeks'))).toBe(true)
    expect(p.facts!.some((f) => f.includes('Toews') && f.includes('day-to-day'))).toBe(true)
  })

  it('injury outlook: day-to-day only for a game or two, a back-by date past that', () => {
    const s = scene([{
      kind: 'injuryOutlookInfo', count: 3,
      items: [
        { name: 'Kane', weeks: 4, desc: 'grade 2 MCL sprain', games: 14, back: 'Jan 9' },
        { name: 'Hall', weeks: 1, desc: 'sprained ankle', games: 4, back: 'Dec 2' },
        { name: 'Toews', weeks: 1, desc: 'charley horse', games: 2 },
      ],
    }])
    const f = s.proposals[0]!.facts!
    expect(f.find((x) => x.includes('Kane'))).toContain('out ~4 weeks, back around Jan 9')
    expect(f.find((x) => x.includes('Hall'))).toContain('out 4 games, back around Dec 2')
    expect(f.find((x) => x.includes('Toews'))).toContain('day-to-day')
    expect(f.find((x) => x.includes('Hall'))).not.toContain('day-to-day')
  })

  it('info briefings and decisions ride together and honour the caps', () => {
    const findings: StaffFinding[] = [
      FORM,
      { kind: 'injuryOutlookInfo', count: 1, items: [{ name: 'A', weeks: 2, desc: 'x' }] },
      { kind: 'toughStretchInfo', games: 4, oppNames: ['BOS', 'TOR', 'TBL', 'FLA'], toughCount: 3, avgRank: 6, totalTeams: 32 },
      { kind: 'lineChemistryInfo', bestLine: 'Top line', bestScore: 78, bestReason: 'balanced', worstLine: '4th line', worstScore: 40, worstReason: 'no scorer' },
      { kind: 'capRosterInfo', capSpaceM: 4.2, usedPct: 91, rosterSize: 23 },
      NET,
      HURT,
    ]
    const s = scene(findings)
    // at most MAX_INFO=3 info items survive, alongside the decisions, capped at 7 total
    const infoCount = s.proposals.filter((p) => p.info).length
    expect(infoCount).toBeLessThanOrEqual(3)
    expect(s.proposals.length).toBeLessThanOrEqual(7)
    // the form briefing still opens
    expect(s.proposals[0]!.title).toBe('Where we stand')
    // decisions still carry executable actions
    for (const p of s.proposals.filter((pp) => !pp.info)) {
      expect(p.options.length).toBeGreaterThan(0)
      expect(p.options.some((o) => o.id === p.defaultOptionId)).toBe(true)
    }
  })
})

describe('delegatedChoices', () => {
  it('maps each proposal to its safe default (the AGM-handles-it path)', () => {
    const s = scene([
      NET,
      HURT,
    ])
    const d = delegatedChoices(s)
    expect(Object.keys(d)).toHaveLength(2)
    for (const p of s.proposals) expect(d[p.id]).toBe(p.defaultOptionId)
  })
})

/* ── Staff V2: no repeats, clean pools ── */
import * as LINES from './staffMeetingLines'

describe('staff V2', () => {
  it('the room picks around lines it used at recent meetings', () => {
    const findings: StaffFinding[] = [{ kind: 'teamFormInfo', record: '10-6-2', points: 22, lastTen: '6-3-1', gfPer: 3.2, gaPer: 2.7, streakText: 'won 3 straight', trend: 'up' }]
    const ctx = { streak: { kind: 'W' as const, n: 3 }, gp: 18 }
    const a = buildStaffMeetingScene({ findings, cast: CAST, day: 100, year: 2025, record: REC, context: ctx })
    const b = buildStaffMeetingScene({ findings, cast: CAST, day: 100, year: 2025, record: REC, context: ctx, recentLines: a.usedLines ?? [] })
    expect(b.opening[0]!.text).not.toBe(a.opening[0]!.text)
    expect(b.proposals[0]!.intro[0]!.text).not.toBe(a.proposals[0]!.intro[0]!.text)
  })

  it('every pool keeps equal-specificity siblings and renders no unfilled slot or banned tell', () => {
    for (const [name, pool] of Object.entries(LINES)) {
      if (!Array.isArray(pool)) continue
      const bySpec = new Map<string, number>()
      for (const v of pool as Array<{ conditions?: Record<string, unknown> }>) {
        const k = JSON.stringify(v.conditions ?? {})
        bySpec.set(k, (bySpec.get(k) ?? 0) + 1)
      }
      for (const [k, n] of bySpec) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(2)
      for (const v of pool as Array<{ text: string }>) {
        expect(v.text).not.toMatch(/\b(?:delve|testament|showcase|underscore|pivotal|crucial|robust|it's worth noting|quietly)\b/i)
      }
    }
    const s = scene([
      { kind: 'deadlineInfo', days: 9, stance: 'hold', raceText: '2 points back of a playoff spot (9th in the conference)', capSpaceM: 3.1, expiring: ['A', 'B'] },
      { kind: 'moraleInfo', playerId: 'm', name: 'Nyberg', why: 'scratched', note: 'Healthy-scratched twice since Nov 12' },
      NET,
    ])
    const all = [s.opening[0]!.text, ...s.proposals.flatMap((p) => [...p.intro.map((l) => l.text), ...(p.replies ?? []).map((r) => r.text), ...(p.facts ?? [])])].join(' ')
    expect(all).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN/)
  })
})

/* ── Round 2: cap windows ── */
describe('staff V2 round 2', () => {
  it('before re-signing season the AGM puts next year\'s cap on the table', () => {
    const s = scene([{ kind: 'capRosterInfo', capSpaceM: 2.1, usedPct: 97, rosterSize: 23, why: 'resign', expiring: ['A Guy', 'B Guy'], nextYearSpaceM: 6.4 }])
    const p = s.proposals[0]!
    expect(p.title).toBe("Next year's cap")
    expect(p.intro[0]!.text).toMatch(/\$6\.4 million/)
    expect(p.facts!.some((f) => f.includes('A Guy'))).toBe(true)
  })
})
