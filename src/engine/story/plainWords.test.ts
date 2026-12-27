/**
 * The classes of nonsense the 4d read-through found in lines a player sees every night, each caught at its generator:
 * labels used as clauses, club codes in speech, numbers that cannot follow a slot, and a clock past the period.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { StaffMember } from '@engine/league/staff'
import { buildStaffRead } from '@engine/career/theWeek'
import { buildScoutReport, reportProsCons, traitClauses } from '@engine/career/scoutReport'
import type { ScoutingState } from '@domain/scouting'
import { buildScoutSummary } from '@engine/career/scoutSummary'
import { classifyArchetype } from '@engine/league/archetypes'
import { quickSimGame } from '@engine/quick/quickSim'
import { clockPhrase } from '@engine/highlights/captions'
import { coachHeadline, coachQuote, type CoachSituation } from './coachQuotes'
import { reportWhyLine, type GameWhy } from './gameWhy'
import { beatTeaser } from './beatDesk'
import { buildMatchReport } from './matchReport'
import { spokenLeague } from './prose'
import { WIRE_DONE_POOL, WIRE_RECORD_POOL } from './wire'

const data = generateLeague({ seed: 7 })
const players = [...data.players.values()].slice(0, 400)

describe('scouting prose is made of sentences (4d)', () => {
  it('every archetype chip has a verb phrase, so nothing follows "who" as a bare label', () => {
    for (const p of players) {
      const { descriptors } = classifyArchetype(p)
      const said = traitClauses(descriptors, 'a skilled forward')
      expect(said.length, descriptors.join()).toBe(descriptors.length)
      for (const c of said) expect(c).toMatch(/^(has|can|is|reads|controls|gets|moves|skates|blocks|takes|plays|sets|never|wins) ?/)
    }
    expect(traitClauses(['two-way'], 'a two-way forward')).toEqual([])
  })

  it('an edge is told of the men who have one, not of everybody', () => {
    const edge = players.filter((p) => reportProsCons(p, 90, '', 20, 20).pros.some((x) => /mean|whistle|with an edge|talks about it/i.test(x)))
    expect(edge.length).toBeGreaterThan(0)
    expect(edge.length / players.length).toBeLessThan(0.4)
  })

  it('the summary says the role in words, never the table label', () => {
    for (const p of players.slice(0, 80)) {
      const text = buildScoutSummary({ player: p, knowledge: 80, gamesPlayed: 20, goals: 5, assists: 6, leagueName: 'OHL', ceilingRole: '3rd-pair D' }).paragraphs.join(' ')
      expect(text).toContain('a third-pair defenceman')
      expect(text).not.toMatch(/3rd-pair D|impressionistic|swing factor|throughline/)
    }
  })

  it('a write-up is sentences with a subject; the notes on a find card stay clipped', () => {
    let clipped = 0
    for (const p of players) for (const k of [30, 90]) {
      const text = buildScoutReport(p, { knowledge: [[p.id as string, k]] } as unknown as ScoutingState, 3).generalImpressions
      const name = p.name.replace(/\./g, '')
      for (const line of text.replaceAll(p.name, name).split(/(?<=[.!?]) /)) {
        expect(line, text).toMatch(new RegExp(`^(He|His|We|Send|Nothing|From|Early|It|${name.replace(/[^\p{L}\p{N} ]/gu, '.')})\\b`, 'u'))
        expect(line, text).not.toMatch(/\b[Hh]e (a|an|the|not|very|hard|rarely caught|calm|loyal)\b|\bis is\b/)
      }
      if (reportProsCons(p, k, '', 20, 20).cons.some((c) => /^(Does|Can|Gets|Has|Is)/.test(c))) clipped++
    }
    expect(clipped).toBeGreaterThan(0)
  })
})

describe('people name clubs the way people do (4d)', () => {
  const sits: CoachSituation[] = ['postBigWin', 'postBadLoss', 'postWin', 'postLoss', 'winStreak', 'losingStreak']
  it('a coach and his headline never say the scoreboard code', () => {
    for (const demeanor of ['fiery', 'calm', 'analytical', 'motivator', 'pragmatic'] as const) {
      const coach: StaffMember = { id: 'c', name: 'Coach', role: 'headCoach', rating: 60, judgment: 60, demeanor }
      for (const s of sits) for (let seed = 0; seed < 60; seed++) {
        const facts = { opponentAbbr: 'OTT', opponentNick: 'Senators', score: '5-1', goalDiff: 4, streakCount: 4 }
        for (const line of [coachQuote(coach, s, facts, seed), coachHeadline(coach, s, facts, seed)]) {
          expect(line).not.toMatch(/\bOTT\b|\{|the the |The the /)
          expect(line).not.toMatch(/(^|[.!?] )the /)
        }
      }
    }
  })

  it('the report line on what decided it gives the club its article', () => {
    const why = (favours: 'us' | 'them'): GameWhy => {
      const f = { kind: 'specialTeams', favours, size: 1, facts: { ppg: '1', ppc: '3', oppPpg: '2', oppPpc: '4' } }
      return { decisive: f, factors: [f] } as unknown as GameWhy
    }
    for (const side of ['us', 'them'] as const) for (let i = 0; i < 30; i++) {
      const line = reportWhyLine(why(side), `g${i}`, 'Boston Bruins', 'Washington Capitals')
      expect(line).not.toMatch(/(?<![Tt]he )Washington Capitals|[Tt]he the/)
    }
  })

  it('a database title is not a league name', () => {
    expect(spokenLeague('NHL (EHM import, dev) - 2026-27')).toBe('NHL')
    expect(spokenLeague('Liiga')).toBe('Liiga')
  })
})

describe('slots and numbers read as English (4d)', () => {
  it('"three days ago" is never followed by "after"', () => {
    for (const v of WIRE_DONE_POOL) expect(v.text).not.toMatch(/\{ago\} (after|before)/)
    for (const v of WIRE_RECORD_POOL) expect(v.text).not.toMatch(/\{(right|wrong)\} (hits|misses)/)
  })

  it('a Feed line does not tell its own headline again', () => {
    expect(beatTeaser('Lines shuffled; Matthew Tkachuk lands on the top line', 'Matthew Tkachuk to the top line.')).toBe('Lines shuffled; Matthew Tkachuk lands on the top line.')
    expect(beatTeaser('Panthers grades', 'Top mark: Seth Jones, A.')).toBe('Panthers grades. Top mark: Seth Jones, A.')
  })

  it('a shorthanded winner is told once', () => {
    const goal = { period: 3, t: 540, scorerName: 'Brady Tkachuk', scorerPosition: 'W', strength: 'sh' as const, byUser: true, assistNames: [], assistPositions: [] }
    const text = buildMatchReport({
      gameId: 'sh1', userAbbr: 'Panthers', oppAbbr: 'Oilers', won: true, playoff: false, decidedBy: 'regulation',
      userGoals: 1, oppGoals: 0, userShots: 30, oppShots: 28, goals: [goal],
    })
    expect(text.split('9:00').length - 1, text).toBe(1)
    expect(text).toContain('killing a penalty')
  })

  it('one point in a week-old league is not a scoring title', () => {
    const p = players.find((x) => x.position === 'C')!
    const text = buildScoutSummary({ player: p, knowledge: 80, gamesPlayed: 14, goals: 0, assists: 1, leagueName: 'WHL', leagueScoringRank: 1 }).paragraphs.join(' ')
    expect(text).not.toMatch(/1st in|Hardly anybody|as good as it gets/)
  })

  it('the weekly read handles one game and a gap of nothing', () => {
    for (const inSpot of [true, false]) for (const wk of [['W'], ['L'], ['L', 'L']] as Array<Array<'W' | 'L'>>) {
      const text = buildStaffRead({ coachName: 'C', lastWeek: wk, injuredCount: 0, load: 'standard', gamesAhead: 3, race: { inSpot, gap: 0 } }).lines.join(' ')
      expect(text).not.toMatch(/1 for 1|All 2 games|\b0 (back|points|clear)|coin|cushion/)
    }
  })

  it('every quick-sim event keeps its clock inside the period', () => {
    const teams = [...data.teams.values()].filter((t) => t.tier !== 'ahl').slice(0, 2)
    for (let seed = 1; seed <= 150; seed++) {
      const res = quickSimGame(teams[0]!, teams[1]!, (id) => data.players.get(id)!, { seed })
      for (const e of res.stream) expect(e.t, `${e.type} p${e.period}`).toBeLessThan(1260)
      // The late empty-net goal answers the score as it stood, so it may not be stamped before an earlier goal.
      const third = res.stream.flatMap((e) => (e.type === 'goal' && e.period === 3 ? [e] : []))
      const last = third[third.length - 1]
      if (last?.strength === 'en') expect(last.t, `seed ${seed}`).toBe(Math.max(...third.map((e) => e.t)))
    }
    expect(clockPhrase(3, 1225)).toBe('at 19:59 of the third')
  })

  it('quick-sim goals in one period come in order, with time for a faceoff between them', () => {
    const teams = [...data.teams.values()].filter((t) => t.tier !== 'ahl').slice(0, 2)
    let pairs = 0, tight = 0
    for (let seed = 1; seed <= 400; seed++) {
      const goals = quickSimGame(teams[0]!, teams[1]!, (id) => data.players.get(id)!, { seed }).stream.flatMap((e) => (e.type === 'goal' && e.period <= 3 ? [e] : []))
      for (let i = 1; i < goals.length; i++) {
        if (goals[i]!.period !== goals[i - 1]!.period) continue
        const gap = goals[i]!.t - goals[i - 1]!.t
        expect(gap, `seed ${seed}`).toBeGreaterThanOrEqual(0)
        pairs++
        if (gap < 9) tight++
      }
    }
    expect(tight / pairs).toBeLessThan(0.01)
  })

  it('a goalie whose night the report told is not the reason again', () => {
    const goalie = { kind: 'oppGoalie', favours: 'them', weight: 3, facts: { goalie: 'Sam Weir', saves: 38, stopped: 38 } }
    const why = { decisive: goalie, factors: [goalie] } as unknown as GameWhy
    expect(reportWhyLine(why, 'g1', 'Boston Bruins', 'Washington Capitals', 'Sam Weir made 38 saves.')).toBe('')
  })
})
