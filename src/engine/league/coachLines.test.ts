/**
 * Coach-built forward lines and the truthful chemistry read (docs/ROLES.md
 * "Coach-built lines"): every top-nine line gets a man who can finish when the
 * dressed twelve hold three, the read never says "nobody to finish" with a
 * finisher on the line, and the roles the GM set count.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import type { StaffMember } from '@engine/league/staff'
import { Rng } from '@engine/shared/rng'
import { ratedOverall } from '@engine/ratings/composites'
import { FINISH_ROLE_SLACK, finishBarOf, isFinisher, lineRoleOf, lineSynergy } from './archetypes'
import { coachSetLineup } from './lineup'
import { systemFitMultiplier } from './systemFit'

const coach = (over: Partial<StaffMember> = {}): StaffMember => ({ id: 'hc', name: 'Coach', role: 'headCoach', rating: 75, judgment: 80, ...over })

function league(seed: number) {
  const data = generateLeague({ seed })
  const fwds: Player[] = []
  for (const tid of data.league.teams) for (const l of data.teams.get(tid)!.lines.forwards) for (const id of l) fwds.push(data.players.get(id)!)
  return { data, bar: finishBarOf(fwds) }
}

const lineOf = (ids: PlayerId[], players: Map<PlayerId, Player>): Player[] => ids.map((id) => players.get(id)!).filter(Boolean)

describe('finishers: the sims\' read, not the label', () => {
  it('the league bar puts about 37% of dressed forwards over it (the real NHL share)', () => {
    const { data, bar } = league(31)
    let n = 0
    let over = 0
    for (const tid of data.league.teams) for (const l of data.teams.get(tid)!.lines.forwards) for (const id of l) {
      n++
      if (data.players.get(id)!.composites.scoring >= bar) over++
    }
    expect(over / n).toBeGreaterThan(0.3)
    expect(over / n).toBeLessThan(0.45)
  })

  it('a playmaker with a finisher\'s shot is a finisher; a GM-set sniper counts a notch lower', () => {
    const { data, bar } = league(32)
    const fwd = [...data.players.values()].find((p) => p.position === 'W')!
    const pm: Player = { ...fwd, lineRole: 'playmaker', composites: { ...fwd.composites, scoring: Math.ceil(bar) + 2 } }
    expect(isFinisher(pm, bar)).toBe(true)
    const near: Player = { ...fwd, lineRole: 'playmaker', composites: { ...fwd.composites, scoring: Math.ceil(bar) - FINISH_ROLE_SLACK + 1 } }
    expect(isFinisher(near, bar)).toBe(false)
    expect(isFinisher({ ...near, lineRole: 'sniper' }, bar)).toBe(true)
    expect(isFinisher({ ...near, lineRole: 'powerForward' }, bar)).toBe(true)
  })
})

describe('the chemistry read is truthful', () => {
  it('never says "nobody to finish" (or "nobody shoots", "no finish") with a finisher on the line', () => {
    for (const seed of [41, 42, 43]) {
      const { data, bar } = league(seed)
      const fwds = [...data.players.values()].filter((p) => p.position === 'C' || p.position === 'W')
      const rng = new Rng(seed)
      for (let k = 0; k < 400; k++) {
        const line = [fwds[rng.int(fwds.length)]!, fwds[rng.int(fwds.length)]!, fwds[rng.int(fwds.length)]!]
        const keys = lineSynergy(line, { finishBar: bar }).reasons.map((r) => r.key)
        if (line.some((p) => isFinisher(p, bar))) {
          expect(keys).not.toContain('noScorer')
          expect(keys).not.toContain('checkingLine')
          expect(keys).not.toContain('thinFinish')
          expect(keys).not.toContain('threePlaymakers')
          expect(keys).not.toContain('threeGrinders')
        } else {
          expect(keys.includes('noScorer') || keys.includes('checkingLine') || keys.includes('thinFinish')).toBe(true)
          // "Nobody to finish" only when nobody even shoots for a living.
          if (keys.includes('noScorer')) expect(line.some((p) => ['sniper', 'powerForward'].includes(lineRoleOf(p)))).toBe(false)
        }
      }
    }
  })

  it('three passers where one can shoot are not "nobody shoots"', () => {
    const { data, bar } = league(44)
    const ws = [...data.players.values()].filter((p) => p.position === 'W').slice(0, 3)
    const line = ws.map((p, i) => ({ ...p, lineRole: 'playmaker' as const, composites: { ...p.composites, scoring: i === 0 ? Math.ceil(bar) + 5 : Math.floor(bar) - 15 } }))
    const keys = lineSynergy(line, { finishBar: bar }).reasons.map((r) => r.key)
    expect(keys).not.toContain('noScorer')
    expect(keys).not.toContain('threePlaymakers')
    const none = line.map((p) => ({ ...p, composites: { ...p.composites, scoring: Math.floor(bar) - 15 } }))
    expect(lineSynergy(none, { finishBar: bar }).why.key).toMatch(/noScorer|threePlaymakers/)
  })
})

describe('the coach builds real lines', () => {
  it('a dressed twelve with 3+ finishers never leaves a top-nine line without one', () => {
    let clubs = 0
    for (const seed of [51, 52, 53]) {
      const { data, bar } = league(seed)
      for (const tid of data.league.teams) {
        const team = data.teams.get(tid)!
        const roster = team.roster.map((id) => data.players.get(id)!).filter(Boolean)
        const res = coachSetLineup({ roster, coach: coach(), rng: new Rng(seed), finishBar: bar, system: team.coachSystem ?? null })
        const lines = res.lines.forwards.map((l) => lineOf(l, data.players))
        if (lines.flat().filter((p) => isFinisher(p, bar)).length < 3) continue
        clubs++
        for (let i = 0; i < 3; i++) {
          expect(lines[i]!.some((p) => isFinisher(p, bar))).toBe(true)
          expect(lineSynergy(lines[i]!, { finishBar: bar }).reasons.map((r) => r.key)).not.toContain('noScorer')
        }
      }
    }
    expect(clubs).toBeGreaterThan(80)
  })

  it('the best men still play the most: the two best forwards are in the top six', () => {
    for (const seed of [61, 62]) {
      const { data, bar } = league(seed)
      for (const tid of data.league.teams) {
        const team = data.teams.get(tid)!
        const roster = team.roster.map((id) => data.players.get(id)!).filter(Boolean)
        const res = coachSetLineup({ roster, coach: coach({ judgment: 99, rating: 85 }), rng: new Rng(seed), finishBar: bar })
        const dressed = res.lines.forwards.flat().map((id) => data.players.get(id)!)
        const top2 = [...dressed].sort((a, b) => ratedOverall(b) - ratedOverall(a)).slice(0, 2).map((p) => p.id)
        const top6 = new Set([...res.lines.forwards[0]!, ...res.lines.forwards[1]!])
        for (const id of top2) expect(top6.has(id)).toBe(true)
      }
    }
  })

  it('reads the roles the GM set: a set sniper is the finisher a line was missing', () => {
    const { data, bar } = league(71)
    // A club whose twelve hold exactly two finishers and a man just under the bar.
    for (const tid of data.league.teams) {
      const team = data.teams.get(tid)!
      const roster = team.roster.map((id) => data.players.get(id)!).filter(Boolean)
      const base = coachSetLineup({ roster, coach: coach(), rng: new Rng(1), finishBar: bar })
      const twelve = base.lines.forwards.flat().map((id) => data.players.get(id)!)
      const fin = twelve.filter((p) => isFinisher(p, bar))
      const candidate = twelve.find((p) => !isFinisher(p, bar) && p.composites.scoring >= bar - FINISH_ROLE_SLACK)
      if (fin.length !== 2 || !candidate) continue
      const before = base.lines.forwards.slice(0, 3).filter((l) => !lineOf(l, data.players).some((p) => isFinisher(p, bar))).length
      expect(before).toBe(1)
      const set = roster.map((p) => (p.id === candidate.id ? { ...p, lineRole: 'sniper' as const } : p))
      const byId = new Map(set.map((p) => [p.id, p]))
      const res = coachSetLineup({ roster: set, coach: coach(), rng: new Rng(1), finishBar: bar })
      for (const l of res.lines.forwards.slice(0, 3)) expect(lineOf(l, byId).some((p) => isFinisher(p, bar))).toBe(true)
      return
    }
    throw new Error('no club with exactly two finishers and a near-finisher in this league')
  })
})

describe('one builder for the whole league: the GM\'s coach runs his lines like every AI coach', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const toUpdate = (v: any) => ({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    forwards: v.forwards.map((l: any[]) => l.map((s) => s.player?.playerId ?? '')),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    defensePairs: v.defensePairs.map((l: any[]) => l.map((s) => s.player?.playerId ?? '')),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    goalies: v.goalies.map((s: any) => s.player?.playerId ?? ''),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    powerPlayUnits: v.powerPlayUnits.map((l: any[]) => l.map((s) => s.player?.playerId ?? '')),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    penaltyKillUnits: v.penaltyKillUnits.map((l: any[]) => l.map((s) => s.player?.playerId ?? '')),
  })

  it('taking the coach\'s lines keeps them his; any change of the GM\'s is never rebuilt', async () => {
    const { Career } = await import('@engine/career/career')
    const data = generateLeague({ seed: 81 })
    const c = new Career(data, 81, data.league.teams[0]!)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const self = c as any
    expect(self.coachOwnsLines).toBe(true)
    c.setLines(toUpdate(c.coachSetLines()))
    expect(self.coachOwnsLines).toBe(true)
    // The GM swaps his first two left wings: his board now.
    const mine = toUpdate(c.coachSetLines())
    const t = mine.forwards[0][0]
    mine.forwards[0][0] = mine.forwards[1][0]
    mine.forwards[1][0] = t
    c.setLines(mine)
    expect(self.coachOwnsLines).toBe(false)
    for (let d = 0; d < 9; d++) c.advanceDay()
    // The two wings he swapped are where he put them (injury repairs aside, the coach never rebuilt it).
    const now = self.userTeam.lines.forwards
    const healthy = (id: string): boolean => data.players.get(id as never)?.injuryStatus === null
    if (healthy(mine.forwards[0][0])) expect(String(now[0][0])).toBe(mine.forwards[0][0])
    if (healthy(mine.forwards[1][0])) expect(String(now[1][0])).toBe(mine.forwards[1][0])
    // ...and the flag survives a save.
    const back = Career.fromSnapshot(c.exportSnapshot('t', new Date(0).toISOString()))
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((back as any).coachOwnsLines).toBe(false)
  })
})

describe('a new coach with a new system picks a different lineup (Max, 2026-12-21)', () => {
  it('system fit decides who dresses and who plays with whom, not only the line shuffle', () => {
    const { data, bar } = league(31)
    const A = 'speedTransition', B = 'defensiveShell'
    let teams = 0, differ = 0, fitA = 0, fitAunderB = 0, fitB = 0, fitBunderA = 0
    for (const tid of data.league.teams) {
      const team = data.teams.get(tid)!
      const roster = team.roster.map((id) => data.players.get(id)!).filter(Boolean)
      const run = (system: string) => coachSetLineup({ roster, coach: coach(), rng: new Rng(7), finishBar: bar, system })
      const a = run(A), b = run(B)
      teams++
      const key = (r: ReturnType<typeof run>) => r.lines.forwards.map((l) => [...l].sort().join(',')).join('|') + '/' + r.lines.defensePairs.map((l) => [...l].sort().join(',')).join('|')
      if (key(a) !== key(b)) differ++
      const dressed = (r: ReturnType<typeof run>) => [...r.lines.forwards.flat(), ...r.lines.defensePairs.flat()].map((id) => data.players.get(id)!).filter(Boolean)
      const mean = (ps: Player[], s: string) => ps.reduce((x, p) => x + systemFitMultiplier(p, s), 0) / ps.length
      fitA += mean(dressed(a), A); fitAunderB += mean(dressed(b), A)
      fitB += mean(dressed(b), B); fitBunderA += mean(dressed(a), B)
    }
    // the lines change for most clubs when the system does
    expect(differ / teams).toBeGreaterThan(0.6)
    // each system's lineup fits that system at least as well as the other system's lineup does
    expect(fitA).toBeGreaterThanOrEqual(fitAunderB)
    expect(fitB).toBeGreaterThanOrEqual(fitBunderA)
  })
})
