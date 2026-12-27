/**
 * "He is tired" was asked at a fatigue of 45, which nobody in a season ever reaches, and a rest was only a label:
 * the man played every night of it. One level now (TIRED_FATIGUE), and a rested man sits.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { TIRED_FATIGUE } from '@engine/league/condition'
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
    let asked = 0, noted = 0, weeks = 0, lastWeek = -1, springMen = 0, springTired = 0
    for (let i = 0; i < 900 && c.phase !== 'offseason'; i++) {
      step(c)
      if (c.phase === 'playoffs') {
        for (const t of c.data.teams.values()) for (const id of c.playoffs?.rounds.length ? t.lines.forwards.flat() : []) {
          springMen++
          if ((c.data.players.get(id)?.fatigue ?? 0) >= TIRED_FATIGUE) springTired++
        }
        continue
      }
      for (const p of regulars(c)) {
        if (!on.has(p.id) && p.fatigue >= TIRED_FATIGUE) { on.add(p.id); spells.set(p.id, (spells.get(p.id) ?? 0) + 1) } else if (p.fatigue < TIRED_FATIGUE / 2) on.delete(p.id)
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
    expect(springTired).toBeGreaterThan(0)
    expect(springTired).toBeLessThan(springMen / 2)
  }, 600_000)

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
