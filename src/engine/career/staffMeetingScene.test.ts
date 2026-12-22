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

describe('buildStaffMeetingScene', () => {
  it('produces a proposal per finding, attributed to the right staff voice', () => {
    const s = scene([
      { kind: 'coldTopSix', playerId: 'p1', name: 'Nyberg', lineIdx: 0, form: 20 },
      { kind: 'injuryRisk', playerId: 'p2', name: 'Larsson', risk: 72, ltirEligible: false },
      { kind: 'prospectReady', playerId: 'p3', name: 'Halonen', overall: 74, weakestName: 'Dobbs' },
    ])
    expect(s.proposals).toHaveLength(3)
    const byPlayer = Object.fromEntries(s.proposals.map((p) => [p.title, p]))
    expect(byPlayer['Nyberg has gone cold'].speakerId).toBe('ac') // assistant coach
    expect(byPlayer['Larsson is an injury risk'].speakerId).toBe('py') // physio
    expect(byPlayer['Halonen is ready'].speakerId).toBe('agm') // assistant GM
  })

  it('cold-scorer proposal offers a real line move to the 3rd line as its aggressive option', () => {
    const s = scene([{ kind: 'coldTopSix', playerId: 'p1', name: 'Nyberg', lineIdx: 0, form: 15 }])
    const opt = s.proposals[0]!.options.find((o) => o.id === 'drop')!
    expect(opt.action).toEqual({ type: 'moveLine', playerId: 'p1', toLine: 2 })
    expect(s.proposals[0]!.defaultOptionId).toBe('keep') // AGM leaves it
  })

  it('injury-risk proposal defaults to REST (the AGM protects the asset) and offers LTIR only when eligible', () => {
    const noLtir = scene([{ kind: 'injuryRisk', playerId: 'p2', name: 'Larsson', risk: 80, ltirEligible: false }])
    expect(noLtir.proposals[0]!.defaultOptionId).toBe('rest')
    expect(noLtir.proposals[0]!.options.some((o) => o.id === 'ltir')).toBe(false)

    const ltir = scene([{ kind: 'injuryRisk', playerId: 'p2', name: 'Larsson', risk: 80, ltirEligible: true }])
    const ltirOpt = ltir.proposals[0]!.options.find((o) => o.id === 'ltir')!
    expect(ltirOpt.action).toEqual({ type: 'ltir', playerId: 'p2' })
  })

  it('orders by severity (injury risk first) and caps at 6', () => {
    const many: StaffFinding[] = [
      { kind: 'tacticMisfit', coachFit: 40, direction: 'fitRoster' },
      { kind: 'coldTopSix', playerId: 'a', name: 'A', lineIdx: 1, form: -5 },
      { kind: 'injuryRisk', playerId: 'b', name: 'B', risk: 90, ltirEligible: false },
      { kind: 'fatigued', playerId: 'c', name: 'C', condition: 30 },
      { kind: 'prospectReady', playerId: 'd', name: 'D', overall: 70 },
      { kind: 'hotDepth', playerId: 'g', name: 'G', lineIdx: 2, form: 6 },
      { kind: 'coldTopSix', playerId: 'e', name: 'E', lineIdx: 0, form: -8 },
      { kind: 'coldTopSix', playerId: 'f', name: 'F', lineIdx: 0, form: -6 },
    ]
    const s = scene(many)
    expect(s.proposals).toHaveLength(6) // capped
    expect(s.proposals[0]!.title).toBe('B is an injury risk') // highest severity first
  })

  it('a hot depth forward gets a promotion proposal (move up to the 2nd line)', () => {
    const s = scene([{ kind: 'hotDepth', playerId: 'h', name: 'Halonen', lineIdx: 2, form: 5 }])
    expect(s.proposals[0]!.title).toBe('Halonen is heating up')
    const opt = s.proposals[0]!.options.find((o) => o.id === 'promote')!
    expect(opt.action).toEqual({ type: 'moveLine', playerId: 'h', toLine: 1 })
  })

  it('empty findings → no proposals (career layer then skips convening)', () => {
    expect(scene([]).proposals).toHaveLength(0)
  })

  it('every option carries an executable action and a receipt detail', () => {
    const s = scene([
      { kind: 'fatigued', playerId: 'p', name: 'Q', condition: 28 },
      { kind: 'tacticMisfit', coachFit: 45, direction: 'defensive' },
    ])
    for (const p of s.proposals) {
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
      { kind: 'injuryRisk', playerId: 'p2', name: 'Larsson', risk: 95, ltirEligible: false },
      FORM,
    ])
    expect(s.proposals[0]!.title).toBe('Where we stand') // form info opens
    expect(s.proposals[0]!.info).toBe(true)
    expect(s.proposals[1]!.title).toBe('Larsson is an injury risk') // decision follows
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
      { kind: 'injuryRisk', playerId: 'b', name: 'B', risk: 90, ltirEligible: false },
      { kind: 'fatigued', playerId: 'c', name: 'C', condition: 30 },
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
      { kind: 'coldTopSix', playerId: 'p1', name: 'Nyberg', lineIdx: 0, form: 20 },
      { kind: 'injuryRisk', playerId: 'p2', name: 'Larsson', risk: 75, ltirEligible: false },
    ])
    const d = delegatedChoices(s)
    expect(Object.keys(d)).toHaveLength(2)
    for (const p of s.proposals) expect(d[p.id]).toBe(p.defaultOptionId)
  })
})

/* ── Staff V2: memory, follow-ups, a second voice, no repeats ── */
import * as LINES from './staffMeetingLines'

describe('staff V2', () => {
  const FOLLOW: StaffFinding = {
    kind: 'followUpInfo', key: 'k1', speaker: 'asstCoach', name: 'Kasper Ulmer',
    what: 'moved Kasper Ulmer up to the second line', whatHim: 'moved him up', stat: '5 points in 7 games',
    team: false, hurtNow: false, verdict: 'worked', backed: true, weeksAgo: 3, lastMeeting: true, facts: ['Ulmer: 5 points in 7 games since'],
  }

  it('a follow-up says what we did, what happened since, and who called it, in the voice of the man who raised it', () => {
    const s = scene([FOLLOW])
    const p = s.proposals[0]!
    expect(p.speakerId).toBe('ac')
    expect(p.info).toBe(true)
    expect(p.followKey).toBe('k1')
    const text = p.intro[0]!.text
    expect(text).toContain('5 points in 7 games')
    expect(text).toMatch(/at the last meeting|At the last meeting|Back to Kasper Ulmer|On Kasper Ulmer/)
  })

  it('when the GM went the other way and was right, the staff member says so (no penalty, just credit)', () => {
    const s = scene([{ ...FOLLOW, backed: false }])
    expect(s.proposals[0]!.intro[0]!.text).toMatch(/right|loss on it|answered it/)
  })

  it('a head coach wary of kids pushes back on a call-up; one who plays them backs it', () => {
    const f: StaffFinding = { kind: 'prospectReady', playerId: 'p3', name: 'Halonen', overall: 74, weakestName: 'Dobbs', ahlPoints: 20, ahlGames: 25 }
    const wary = buildStaffMeetingScene({ findings: [f], cast: CAST, day: 100, year: 2025, record: REC, leanings: { hcYouth: 7, hcPatience: 11, hcPlaysHurt: false, agmCaution: 11 } })
    const keen = buildStaffMeetingScene({ findings: [f], cast: CAST, day: 100, year: 2025, record: REC, leanings: { hcYouth: 17, hcPatience: 11, hcPlaysHurt: false, agmCaution: 11 } })
    expect(wary.proposals[0]!.replies?.[0]?.speakerId).toBe('hc')
    expect(keen.proposals[0]!.replies?.[0]?.speakerId).toBe('hc')
    expect(wary.proposals[0]!.replies![0]!.text).not.toBe(keen.proposals[0]!.replies![0]!.text)
    expect(wary.proposals[0]!.intro[0]!.text).toContain('20 points in 25 games')
  })

  it('the room picks around lines it used at recent meetings', () => {
    const findings: StaffFinding[] = [{ kind: 'teamFormInfo', record: '10-6-2', points: 22, lastTen: '6-3-1', gfPer: 3.2, gaPer: 2.7, streakText: 'won 3 straight', trend: 'up' }]
    const ctx = { streak: { kind: 'W' as const, n: 3 }, gp: 18 }
    const a = buildStaffMeetingScene({ findings, cast: CAST, day: 100, year: 2025, record: REC, context: ctx })
    const b = buildStaffMeetingScene({ findings, cast: CAST, day: 100, year: 2025, record: REC, context: ctx, recentLines: a.usedLines ?? [] })
    expect(b.opening[0]!.text).not.toBe(a.opening[0]!.text)
    expect(b.proposals[0]!.intro[0]!.text).not.toBe(a.proposals[0]!.intro[0]!.text)
  })

  it('a goalie item flips the net for real and cites both save percentages with their leading point', () => {
    const s = scene([{ kind: 'goalieStruggle', playerId: 'g1', name: 'Dmitri Anderson', gp: 14, svText: '.881', backupId: 'g2', backupName: 'Hayden Anderson', backupGp: 5, backupSvText: '.923', backupBetter: true }])
    const p = s.proposals[0]!
    expect(p.options.find((o) => o.id === 'swap')!.action).toEqual({ type: 'swapGoalies' })
    expect(p.defaultOptionId).toBe('keep')
    expect(p.intro[0]!.text).toMatch(/ \.881|^\.881/)
    expect(p.intro[0]!.text).toContain('.923')
  })

  it('every pool keeps equal-specificity siblings and renders no unfilled slot or banned tell', () => {
    for (const [name, pool] of Object.entries(LINES)) {
      if (!Array.isArray(pool)) continue
      const bySpec = new Map<string, number>()
      for (const v of pool as Array<{ conditions?: Record<string, unknown> }>) {
        const k = JSON.stringify(v.conditions ?? {})
        bySpec.set(k, (bySpec.get(k) ?? 0) + 1)
      }
      // REPLY_POOL's goalie 'for' line is backed by real numbers only; one is enough there.
      for (const [k, n] of bySpec) if (!(name === 'REPLY_POOL' && k.includes('goalie') && k.includes('"for"'))) expect(n, `${name} ${k}`).toBeGreaterThanOrEqual(2)
      for (const v of pool as Array<{ text: string }>) {
        expect(v.text).not.toMatch(/\b(?:delve|testament|showcase|underscore|pivotal|crucial|robust|it's worth noting|quietly)\b/i)
      }
    }
    const s = scene([
      FOLLOW,
      { kind: 'deadlineInfo', days: 9, stance: 'hold', raceText: '2 points back of a playoff spot (9th in the conference)', capSpaceM: 3.1, expiring: ['A', 'B'] },
      { kind: 'moraleInfo', playerId: 'm', name: 'Nyberg', why: 'scratched', note: 'Healthy-scratched twice since Nov 12' },
      { kind: 'coldTopSix', playerId: 'p1', name: 'Nyberg', lineIdx: 1, form: -3, points: 2, games: 13 },
    ])
    const all = [s.opening[0]!.text, ...s.proposals.flatMap((p) => [...p.intro.map((l) => l.text), ...(p.replies ?? []).map((r) => r.text), ...(p.facts ?? [])])].join(' ')
    expect(all).not.toMatch(/\{[a-zA-Z]+\}|undefined|NaN/)
  })
})

/* ── Round 2: track record, more traits, cap windows, new follow-ups ── */
describe('staff V2 round 2', () => {
  const COLD: StaffFinding = { kind: 'coldTopSix', playerId: 'p1', name: 'Nyberg', lineIdx: 0, form: -3, points: 2, games: 13 }
  const PROSPECT: StaffFinding = { kind: 'prospectReady', playerId: 'p3', name: 'Halonen', overall: 74, weakestName: 'Dobbs', ahlPoints: 20, ahlGames: 25 }
  const base = { cast: CAST, day: 100, year: 2025, record: REC }

  it('a voice that was right leans on it; one that was wrong owns it', () => {
    const hot = buildStaffMeetingScene({ ...base, findings: [COLD], trackRecord: { asstCoach: { score: 2, lastName: 'Kasper Ulmer' } } })
    const cold = buildStaffMeetingScene({ ...base, findings: [COLD], trackRecord: { asstCoach: { score: -2, lastName: 'Kasper Ulmer' } } })
    const even = buildStaffMeetingScene({ ...base, findings: [COLD] })
    expect(hot.proposals[0]!.intro[0]!.text).toContain('Kasper Ulmer')
    expect(cold.proposals[0]!.intro[0]!.text).toContain('Kasper Ulmer')
    expect(hot.proposals[0]!.intro[0]!.text).not.toBe(cold.proposals[0]!.intro[0]!.text)
    expect(even.proposals[0]!.intro[0]!.text).not.toContain('Kasper Ulmer')
  })

  it('a head coach whose last calls went wrong stops arguing; one who was right argues past his usual line', () => {
    const lean = { hcYouth: 11, hcPatience: 11, hcPlaysHurt: false, agmCaution: 11 }
    const quiet = buildStaffMeetingScene({ ...base, findings: [PROSPECT], leanings: { ...lean, hcYouth: 7 }, trackRecord: { headCoach: { score: -3 } } })
    expect(quiet.proposals[0]!.replies ?? []).toHaveLength(0)
    const loud = buildStaffMeetingScene({ ...base, findings: [PROSPECT], leanings: { ...lean, hcYouth: 12 }, trackRecord: { headCoach: { score: 3 } } })
    expect(loud.proposals[0]!.replies?.[0]?.speakerId).toBe('hc')
    const usual = buildStaffMeetingScene({ ...base, findings: [PROSPECT], leanings: { ...lean, hcYouth: 12 } })
    expect(usual.proposals[0]!.replies ?? []).toHaveLength(0)
  })

  it('a firm physio answers a coach who wants a flagged man in; a systems-minded assistant weighs in on the system', () => {
    const lean = { hcYouth: 11, hcPatience: 11, hcPlaysHurt: true, agmCaution: 11, physioFirm: 16, acTactics: 16 }
    const s = buildStaffMeetingScene({ ...base, findings: [
      { kind: 'injuryRisk', playerId: 'b', name: 'Bergeron', risk: 70, ltirEligible: false },
      { kind: 'tacticMisfit', coachFit: 45, direction: 'fitRoster' },
    ], leanings: lean })
    const ir = s.proposals.find((p) => p.title.includes('injury risk'))!
    expect(ir.replies?.map((r) => r.speakerId)).toEqual(['hc', 'py'])
    const sys = s.proposals.find((p) => p.title.includes('system'))!
    expect(sys.replies?.[0]?.speakerId).toBe('ac')
  })

  it('before re-signing season the AGM puts next year\'s cap on the table', () => {
    const s = scene([{ kind: 'capRosterInfo', capSpaceM: 2.1, usedPct: 97, rosterSize: 23, why: 'resign', expiring: ['A Guy', 'B Guy'], nextYearSpaceM: 6.4 }])
    const p = s.proposals[0]!
    expect(p.title).toBe("Next year's cap")
    expect(p.intro[0]!.text).toMatch(/\$6\.4 million/)
    expect(p.facts!.some((f) => f.includes('A Guy'))).toBe(true)
  })

  it('a development plan and a one-game scratch that became several both come back', () => {
    const plan: StaffFinding = { kind: 'followUpInfo', key: 'd1', speaker: 'asstCoach', name: 'Lane Hutson', what: "put Lane Hutson's practice on his skating", whatHim: 'pointed his practice at his skating', stat: '', team: false, hurtNow: false, verdict: 'worked', backed: true, weeksAgo: 5, lastMeeting: false, facts: [], plan: true }
    const bench: StaffFinding = { kind: 'followUpInfo', key: 'd2', speaker: 'asstCoach', name: 'Samu Berg', what: 'sat Samu Berg for a game', whatHim: 'sat him', stat: '1 of our 7 games', team: false, hurtNow: false, verdict: 'mixed', backed: true, weeksAgo: 3, lastMeeting: true, facts: [], benched: true }
    const s = scene([plan, bench])
    const texts = s.proposals.map((p) => p.intro[0]!.text)
    expect(texts.some((t) => /skating/.test(t) && /step|better player|showing|paying off/.test(t))).toBe(true)
    expect(texts.some((t) => t.includes('1 of our 7 games'))).toBe(true)
    expect(s.proposals[0]!.followMeta).toBeTruthy()
  })
})
