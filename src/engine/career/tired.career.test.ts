/**
 * "He is tired" was asked at a fatigue of 45, which nobody in a season ever reaches, and a rest was only a label:
 * the man played every night of it. One level now (TIRED_FATIGUE), and a rested man sits.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { isTired, TIRED_FATIGUE } from '@engine/league/condition'
import { coachSetLineup } from '@engine/league/lineup'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'
import { askDefault } from './staffRoom'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const make = (seed: number, team = 3): Any => { const data = generateLeague({ seed }); return new Career(data, seed, data.league.teams[team]!) }
const step = (c: Any): void => { if (c.getDashboard().captainsPending) c.nameCaptainByCoach(); c.step() }
const regulars = (c: Any): Any[] => [...c.userTeam.lines.forwards.flat(), ...c.userTeam.lines.defensePairs.flat()].map((id: string) => c.data.players.get(id)).filter(Boolean)

describe('a tired man', () => {
  it('comes up in a played season: the staff question, the week note, and the spring', () => {
    const c = make(4242)
    const spells = new Map<string, number>(), on = new Set<string>()
    let asked = 0, noted = 0, weeks = 0, lastWeek = -1, springMen = 0, springTired = 0, springNoise = 0
    let nights = 0, flagNights = 0, thoughts = 0, menSeen = 0, fresh = 0, labels = 0, sat = 0, most = 0
    for (let i = 0; i < 900 && c.phase !== 'offseason'; i++) {
      step(c)
      if (c.phase === 'playoffs') {
        const live = new Set<string>()
        for (const round of c.playoffs?.rounds ?? []) for (const x of round.series) if (!x.winnerTeamId) { live.add(x.highSeedTeamId); live.add(x.lowSeedTeamId) }
        for (const t of live) {
          const f = [...c.data.teams.get(t).lines.forwards.flat(), ...c.data.teams.get(t).lines.defensePairs.flat()].map((id: string) => c.data.players.get(id)?.fatigue ?? 0)
          springMen += f.length
          springNoise += f.filter((x) => isTired(x)).length
          springTired += f.filter((x) => isTired(x, f)).length
        }
        continue
      }
      for (const p of regulars(c)) {
        if (!on.has(p.id) && p.fatigue >= TIRED_FATIGUE) { on.add(p.id); spells.set(p.id, (spells.get(p.id) ?? 0) + 1) } else if (p.fatigue < TIRED_FATIGUE / 2) on.delete(p.id)
      }
      if (c.phase === 'regularSeason') {
        nights++
        const flags = c.getStaffMeetingSummary().flagged.filter((f: Any) => f.issue === 'tired')
        for (const f of flags) expect(f.detail).toMatch(/^Heavy legs\. (Three|Four|Five|Six|Seven|He could use a night off)/)
        if (flags.length > 0) flagNights++
        most = Math.max(most, flags.length)
        if (nights % 9 === 0) for (const p of regulars(c)) {
          menSeen++
          const lines: string[] = c.getPlayer(p.id)?.mindset?.lines ?? []
          if (lines.some((l) => /legs are heavy|is worn down/.test(l))) thoughts++
          if (lines.some((l) => l.startsWith('Rested and ready'))) fresh++
        }
        const roster = c.userTeam.roster.map((id: string) => c.data.players.get(id))
        const res = coachSetLineup({ roster, coach: c.getTeamStaff(c.userTeamId).headCoach, rng: new Rng(1) })
        sat += res.scratchIds.length
        labels += Object.values(res.scratchReasons ?? {}).filter((x) => x === 'tired').length
      }
      if (c.staffQuestionPool().some((q: Any) => q.facts.kind === 'rest')) asked++
      if (c.weekRead && c.weekRead.week !== lastWeek) { lastWeek = c.weekRead.week; weeks++; if (c.weekRead.lines.some((l: string) => l.includes(' is tired.'))) noted++ }
    }
    const per = [...spells.values()].sort((a, b) => a - b)
    // A few times a season for a man, never every week.
    expect(per.length).toBeGreaterThanOrEqual(10)
    expect(per[per.length >> 1]).toBeLessThanOrEqual(8)
    expect(asked).toBeGreaterThan(0)
    expect(noted).toBeGreaterThan(0)
    expect(noted).toBeLessThan(weeks / 2)
    console.log('TIRED', JSON.stringify({ nights, flagNights, most, thoughts, fresh, menSeen, labels, sat, springMen, springNoise, springTired }))
    // The meeting's flag: some nights, never half of them, and the worst two at most.
    expect(flagNights).toBeGreaterThan(0)
    expect(flagNights).toBeLessThan(nights / 5)
    expect(most).toBeLessThanOrEqual(2)
    // What a player's page says about his legs.
    expect(thoughts).toBeGreaterThan(0)
    expect(thoughts).toBeLessThan(menSeen / 10)
    // In the spring everybody is tired; only the man who stands out is called so.
    expect(springTired).toBeGreaterThan(0)
    expect(springTired).toBeLessThan(springNoise / 5)
    expect(springTired).toBeLessThan(springMen / 10)
  }, 600_000)

  it('in a tired lineup only the man clearly above the rest is tired', () => {
    const all = [18, 18, 19, 20, 20, 21, 34]
    expect(all.filter((f) => isTired(f, all))).toEqual([34])
    expect(all.filter((f) => isTired(f))).toHaveLength(7)
    expect(isTired(14, [0, 0, 0, 14])).toBe(false)
  })

  it('is not sat by a question nobody answered', () => {
    expect(askDefault({ kind: 'rest', takes: [{ speakerId: 'py', stance: 'for' }] } as Any)).toBe('against')
  })

  it('who is rested really misses the next game, comes back fresh, and holds nothing against you', () => {
    const c = make(808, 4)
    for (let i = 0; i < 400 && c.userGamesPlayed() < 10; i++) step(c)
    const p = c.data.players.get(c.userTeam.lines.forwards[0][0])
    const games = (): number => (c.playerGameLog.get(p.id) ?? []).filter((e: Any) => e.toi > 0).length
    p.fatigue = TIRED_FATIGUE + 2
    const grudges = JSON.stringify(c.exportSnapshot('a', 'b').worldActions ?? null)
    expect(c.applyStaffAction({ type: 'rest', playerId: p.id })).toContain('is being rested')
    const roster = c.userTeam.roster.map((id: string) => c.data.players.get(id))
    expect(coachSetLineup({ roster, coach: c.getTeamStaff(c.userTeamId).headCoach, rng: new Rng(1) }).scratchReasons?.[p.id]).toBe('tired')
    const before = games(), gp = c.userGamesPlayed()
    for (let i = 0; i < 40 && c.userGamesPlayed() === gp; i++) step(c)
    expect(games()).toBe(before)
    expect(p.fatigue).toBeLessThanOrEqual(8)
    expect(JSON.stringify(c.exportSnapshot('a', 'b').worldActions ?? null)).toBe(grudges)
    const back = c.userGamesPlayed()
    for (let i = 0; i < 40 && c.userGamesPlayed() < back + 2; i++) step(c)
    expect(p.resting).toBeFalsy()
    expect(games()).toBeGreaterThan(before)
  }, 300_000)
})
