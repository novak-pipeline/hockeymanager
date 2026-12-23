import { describe, expect, it } from 'vitest'
import {
  buildStaffMeetingScene,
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
 * and the playoffs' in playoffRoom.ts. What is composed here: the briefings. */
describe('buildStaffMeetingScene', () => {
  it('empty findings → no proposals (career layer then skips convening)', () => {
    expect(scene([]).proposals).toHaveLength(0)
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

  it('info briefings honour the cap, and the form report opens', () => {
    const findings: StaffFinding[] = [
      FORM,
      { kind: 'injuryOutlookInfo', count: 1, items: [{ name: 'A', weeks: 2, desc: 'x' }] },
      { kind: 'toughStretchInfo', games: 4, oppNames: ['BOS', 'TOR', 'TBL', 'FLA'], toughCount: 3, avgRank: 6, totalTeams: 32 },
      { kind: 'lineChemistryInfo', bestLine: 'Top line', bestScore: 78, bestReason: 'balanced', worstLine: '4th line', worstScore: 40, worstReason: 'no scorer' },
      { kind: 'capRosterInfo', capSpaceM: 4.2, usedPct: 91, rosterSize: 23 },
    ]
    const s = scene(findings)
    // at most MAX_INFO=3 info items survive, capped at 7 total
    const infoCount = s.proposals.filter((p) => p.info).length
    expect(infoCount).toBeLessThanOrEqual(3)
    expect(s.proposals.length).toBeLessThanOrEqual(7)
    // the form briefing still opens
    expect(s.proposals[0]!.title).toBe('Where we stand')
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
