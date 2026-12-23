/**
 * The one-line "System Fit" verdict (systemFit.ts systemFitVerdict): it says what the sims do
 * to him. Checked against the composites the career's resolver hands both engines, on the
 * shipped fictional world, and the same words on the profile and the lines board.
 */
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from '@engine/career/career'
import { applyRoleLayer, rolesFor } from './roles'
import { applySystemFit, SYSTEM_SKILLS, systemFitVerdict } from './systemFit'
import { en } from '../../renderer/i18n/en'

const data = generateFictionalWorld({ seed: 2029 })
const skaters = data.league.teams.flatMap((t) => data.teams.get(t)!.roster.map((id) => data.players.get(id)!)).filter((p) => p.position !== 'G')
const KEYS = ['scoring', 'playmaking', 'puckControl', 'hitting', 'blocking', 'takeaway', 'skating', 'defensiveZone'] as const
const total = (p: Player): number => KEYS.reduce((s, k) => s + p.composites[k], 0)

describe('System Fit verdict', () => {
  it('says above, level or below his rating exactly when the sims play him that way', () => {
    const seen: Record<string, number> = {}
    for (const sys of Object.keys(SYSTEM_SKILLS)) for (const p of skaters) {
      const roles = rolesFor(p)
      // his own job, and one he was handed
      for (const role of [undefined, roles[(p.age + p.name.length) % roles.length]!]) {
        const q: Player = role ? { ...p, lineRole: role } : p
        const v = systemFitVerdict(q, sys)!
        seen[v.tier] = (seen[v.tier] ?? 0) + 1
        const change = total(applySystemFit(applyRoleLayer(q, q, 1), q, sys)) / total(q)
        // composites are whole numbers, so allow their rounding
        if (v.plays === 'above') expect(change).toBeGreaterThan(1.005)
        else if (v.plays === 'below') expect(change).toBeLessThan(0.995)
        else expect(Math.abs(change - 1)).toBeLessThan(0.03)
      }
    }
    for (const t of ['great', 'good', 'ok', 'poor', 'bad']) expect(seen[t] ?? 0).toBeGreaterThan(50)
  })

  it('a specialist in the wrong job loses the verdict he would have had in his own', () => {
    const S = 'structuredTwoWay'
    const own = skaters.filter((x) => { const v = systemFitVerdict(x, S)!; return v.tier === 'good' && v.skills === 'specialist' })
    const worst = own.flatMap((p) => rolesFor(p).map((r) => systemFitVerdict({ ...p, lineRole: r }, S)!)).find((v) => v.job === 'miscast')
    expect(worst).toBeDefined()
    expect(worst!.tier).not.toBe('good')
    expect(worst!.skills).toBe('specialist')
  })

  it('the profile and the lines board give the same man the same verdict, and no rating is printed', () => {
    const w = generateFictionalWorld({ seed: 7 })
    const career = new Career(w, 7, w.league.teams[2]!)
    const lines = career.getTactics().lines
    const slots = [...lines.forwards.flat(), ...lines.defensePairs.flat()].filter((s) => s.player)
    expect(slots.length).toBe(18)
    for (const s of slots) {
      const card = career.getPlayer(s.player!.playerId).systemFit
      expect(s.systemFit).toBeDefined()
      expect(card?.verdict).toEqual(s.systemFit)
    }
    expect(lines.goalies.every((g) => !g.systemFit)).toBe(true)
    expect(career.getSquad().rows.filter((r) => r.position !== 'G').every((r) => !!r.systemFit)).toBe(true)
    expect(en['sysfit.title']).toBe('System Fit')
    for (const [k, v] of Object.entries(en)) if (k.startsWith('sysfit.')) expect(String(v)).not.toMatch(/\d/)
  })

  it("another club's man is called only once we know what he is", () => {
    const w = generateFictionalWorld({ seed: 7 })
    const career = new Career(w, 7, w.league.teams[2]!)
    let known = 0
    for (const t of w.league.teams.slice(3, 7)) for (const id of w.teams.get(t)!.roster) {
      const v = career.getPlayer(id as string)
      if (v.position === 'G') continue
      expect(!!v.systemFit?.verdict).toBe(!!v.archetype)
      if (v.systemFit?.verdict) { known++; expect(v.systemFit.forUs).toBe(true) }
    }
    expect(known).toBeGreaterThan(0)
  })
})
