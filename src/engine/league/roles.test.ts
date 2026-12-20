/**
 * Roles and duties (docs/ROLES.md): fit, the neutral default, the behaviour
 * shape both sims read, the one-swap fix, and how players take a role change.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { quickSimGame } from '@engine/quick/quickSim'
import { agentSimGame } from '@engine/agent/agentSim'
import { lineSynergy, pairSynergy } from './archetypes'
import {
  applyRoleLayer, bestRoleFix, fitMultiplier, naturalRole, NEUTRAL_SHAPE, roleFit, roleFits, roleShape, rolesFor, actsAsEnforcer,
} from './roles'
import { resolveRoleTalk, roleChangeReaction, roleTalkMessage, roleRefusalLine, ROLE_TALK } from './roleTalk'

const data = generateLeague({ seed: 99 })
const all = [...data.players.values()]
const skaters = all.filter((p) => p.position !== 'G' && data.teams.get(data.league.teams[0]!)!.roster.includes(p.id))
const forwards = all.filter((p) => p.position === 'C' || p.position === 'W')
const clone = (p: Player): Player => structuredClone(p)

describe('role fit', () => {
  it('his natural role is the best fit, and every other role costs something', () => {
    for (const p of skaters) {
      const fits = roleFits(p)
      expect(fits[0]!.natural).toBe(true)
      expect(fits[0]!.score).toBe(100)
      for (const f of fits.slice(1)) expect(f.score).toBeLessThan(100)
      expect(rolesFor(p)).toContain(naturalRole(p)!)
    }
  })

  it('an untouched player is exactly neutral: shape, fit, composites', () => {
    for (const p of skaters) {
      expect(roleShape(p)).toBe(NEUTRAL_SHAPE)
      expect(fitMultiplier(p)).toBe(1)
      expect(applyRoleLayer(p, p, 1)).toBe(p)
    }
  })

  it('setting his natural role explicitly changes nothing', () => {
    const p = clone(forwards[0]!)
    p.lineRole = naturalRole(p)!
    expect(fitMultiplier(p)).toBe(1)
    const s = roleShape(p)
    for (const k of ['shoot', 'pass', 'hit', 'pen', 'fight'] as const) expect(s[k]).toBeCloseTo(1, 10)
  })

  it('off-role play costs effectiveness, more the worse the fit', () => {
    const p = clone(forwards.find((q) => naturalRole(q) === 'sniper')!)
    const fits = roleFits(p).filter((f) => !f.natural)
    const mults = fits.map((f) => { p.lineRole = f.role; return fitMultiplier(p) })
    for (const m of mults) expect(m).toBeLessThan(1)
    for (let i = 1; i < mults.length; i++) expect(mults[i]!).toBeLessThanOrEqual(mults[i - 1]! + 1e-12)
  })
})

describe('role shape', () => {
  it('a sniper made a playmaker shoots less and passes more; an enforcer hits and fights', () => {
    const p = clone(forwards.find((q) => naturalRole(q) === 'sniper')!)
    p.lineRole = 'playmaker'
    expect(roleShape(p).shoot).toBeLessThan(0.7)
    expect(roleShape(p).pass).toBeGreaterThan(1.4)
    const e = clone(forwards.find((q) => naturalRole(q) === 'playmaker')!)
    e.lineRole = 'enforcer'
    expect(roleShape(e).hit).toBeGreaterThan(2)
    expect(roleShape(e).fight).toBeGreaterThan(5)
    expect(actsAsEnforcer(e)).toBe(true)
  })

  it('a role the GM changes or clears is never read stale', () => {
    const p = clone(forwards.find((q) => naturalRole(q) === 'sniper')!)
    p.lineRole = 'enforcer'
    const tonight = applyRoleLayer(p, p, 1.01)
    expect(roleShape(tonight).fight).toBeGreaterThan(5)
    delete p.lineRole
    expect(roleShape(p)).toBe(NEUTRAL_SHAPE)
    expect(roleShape(applyRoleLayer(p, p, 1.01))).toBe(NEUTRAL_SHAPE)
    p.lineRole = 'playmaker'
    expect(roleShape(p).pass).toBeGreaterThan(1.4)
  })

  it('duty trades offence for defence on the composites', () => {
    const p = clone(skaters[0]!)
    p.duty = 'attack'
    const a = applyRoleLayer(p, p, 1)
    expect(a.composites.scoring).toBeGreaterThanOrEqual(p.composites.scoring)
    expect(a.composites.defensiveZone).toBeLessThan(p.composites.defensiveZone)
    p.duty = 'defend'
    const d = applyRoleLayer(p, p, 1)
    expect(d.composites.defensiveZone).toBeGreaterThan(p.composites.defensiveZone)
  })
})

describe('line chemistry reads the set roles and duties', () => {
  it('three snipers is poor chemistry and the reason says so', () => {
    const line = forwards.slice(0, 3).map(clone)
    for (const p of line) p.lineRole = 'sniper'
    const r = lineSynergy(line)
    expect(r.score).toBeLessThan(40)
    expect(r.why.key).toBe('threeSnipers')
    expect(r.why.delta).toBeLessThan(0)
  })

  it('all three told to attack costs; D pair both jumping costs', () => {
    const line = forwards.slice(3, 6).map(clone)
    const base = lineSynergy(line).score
    for (const p of line) p.duty = 'attack'
    expect(lineSynergy(line).score).toBeLessThan(base)
    const ds = all.filter((p) => p.position === 'D').slice(0, 2).map(clone)
    const pb = pairSynergy(ds).score
    for (const p of ds) p.duty = 'attack'
    expect(pairSynergy(ds).why.key).toBe('bothJump')
    expect(pairSynergy(ds).score).toBeLessThan(pb)
  })

  it('the one-swap fix improves a broken line and never asks for a bad fit', () => {
    let tried = 0
    for (let i = 0; i + 3 <= 60; i += 3) {
      const line = forwards.slice(i, i + 3).map(clone)
      for (const p of line) p.lineRole = 'sniper'
      const fix = bestRoleFix(line, 'F', lineSynergy)
      if (!fix) continue
      tried++
      expect(fix.toScore).toBeGreaterThan(fix.fromScore)
      expect(fix.stars).toBeGreaterThanOrEqual(3)
    }
    expect(tried).toBeGreaterThan(5)
  })
})

describe('both sims stay deterministic with roles set', () => {
  const teams = data.league.teams
  const home = data.teams.get(teams[0]!)!
  const away = data.teams.get(teams[1]!)!
  const players = new Map(all.map((p) => [p.id, clone(p)]))
  for (const id of home.lines.forwards[0]!) players.get(id)!.lineRole = 'grinder'
  for (const id of home.lines.defensePairs[0]!) players.get(id)!.duty = 'attack'
  const resolve = (id: PlayerId): Player => { const p = players.get(id)!; return applyRoleLayer(p, p, 1) }

  it('quick sim: same seed, same game', () => {
    const a = quickSimGame(home, away, resolve, { seed: 4242 })
    const b = quickSimGame(home, away, resolve, { seed: 4242 })
    expect(a.stream).toEqual(b.stream)
  })

  it('agent engine: same seed, same game', () => {
    const a = agentSimGame(home, away, resolve, { seed: 4243 })
    const b = agentSimGame(home, away, resolve, { seed: 4243 })
    expect(a.homeGoals).toBe(b.homeGoals)
    expect(a.awayGoals).toBe(b.awayGoals)
    expect(a.stream.length).toBe(b.stream.length)
  }, 120000)
})

describe('players react to a role change', () => {
  it('moving up pleases, sideways is accepted, the answer is stable per season', () => {
    const g = clone(forwards.find((q) => naturalRole(q) === 'grinder')!)
    expect(roleChangeReaction(g, 'sniper', 2026).reaction).toBe('pleased')
    const s = clone(forwards.find((q) => naturalRole(q) === 'sniper')!)
    expect(roleChangeReaction(s, 'playmaker', 2026).reaction).toBe('accepts')
    expect(roleChangeReaction(s, 'enforcer', 2026)).toEqual(roleChangeReaction(s, 'enforcer', 2026))
  })

  it('a refused role asked again the same season is an order; next season it is a fresh ask', () => {
    const s = clone(forwards.find((q) => naturalRole(q) === 'sniper')!)
    s.roleRefusal = { role: 'enforcer', year: 2026 }
    expect(roleChangeReaction(s, 'enforcer', 2026).reaction).toBe('forced')
    expect(roleChangeReaction(s, 'enforcer', 2027).reaction).not.toBe('forced')
  })

  it('most accept; proud men push back more than kids; some refuse outright', () => {
    const count = (pred: (p: Player) => boolean) => {
      const out = { n: 0, talk: 0, refuses: 0 }
      for (const q of forwards.filter((p) => ['sniper', 'playmaker'].includes(naturalRole(p)!)).filter(pred)) {
        for (const to of ['grinder', 'enforcer'] as const) {
          const r = roleChangeReaction(q, to, 2026)
          out.n++
          if (r.reaction === 'talk') out.talk++
          if (r.reaction === 'refuses') out.refuses++
        }
      }
      return out
    }
    const kids = count((p) => p.age <= 23)
    const vets = count((p) => p.age >= 30)
    const allSkill = count(() => true)
    expect((kids.talk + kids.refuses) / kids.n).toBeLessThan((vets.talk + vets.refuses) / vets.n)
    expect((allSkill.talk + allSkill.refuses) / allSkill.n).toBeLessThan(0.6)
    expect(allSkill.refuses).toBeGreaterThan(0)
  })

  it('the talk resolves forgivingly and its words are filled', () => {
    const s = clone(forwards.find((q) => naturalRole(q) === 'sniper' && q.age >= 28) ?? forwards[0]!)
    expect(resolveRoleTalk(s, 'grinder', 2026, 'backOff', 0.5)).toEqual({ applied: false, refused: false, moraleDelta: 1 })
    expect(resolveRoleTalk(s, 'grinder', 2026, 'insist', 0.5).applied).toBe(true)
    expect(resolveRoleTalk(s, 'grinder', 2026, 'insist', 0.5).moraleDelta).toBeGreaterThanOrEqual(-4)
    for (const reason of ['star', 'veteran', 'contractYear', 'unprofessional', 'badFit', 'pride'] as const) {
      const m = roleTalkMessage(s, 'grinder', reason, 2026)
      expect(m).not.toMatch(/undefined|\{|\}/)
      expect(m.length).toBeGreaterThan(10)
    }
    expect(roleRefusalLine(s, 'enforcer', 2026)).toContain(s.name)
    expect(ROLE_TALK.forcedMorale).toBeLessThan(0)
  })
})

void roleFit
