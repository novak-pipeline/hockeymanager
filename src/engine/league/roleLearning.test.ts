/**
 * Playing a role teaches it (Max 2026-12-20), but only as far as his skills
 * allow: a good fit can come to play it like his own; a man who can't shoot
 * never becomes a sniper however many games he plays there.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, SkaterRole } from '@domain'
import { creditRoleGame, fitMultiplier, naturalRole, roleFit, rolesFor } from './roles'

const data = generateLeague({ seed: 99 })
const skaters = [...data.players.values()].filter((p) => p.position !== 'G')

function played(p: Player, role: SkaterRole, games: number): Player {
  const q = structuredClone(p)
  q.lineRole = role
  for (let i = 0; i < games; i++) creditRoleGame(q)
  return q
}

/** Every (player, off-role) pair with its rating-only fit. */
const pairs = skaters.flatMap((p) =>
  rolesFor(p).filter((r) => r !== naturalRole(p)).map((r) => ({ p, r, base: roleFit(p, r).score })),
)

describe('learning a role by playing it', () => {
  it('fit only grows with games, never past 100, and his natural role does not count games', () => {
    for (const { p, r, base } of pairs.slice(0, 400)) {
      const a = roleFit(played(p, r, 10), r).score
      const b = roleFit(played(p, r, 60), r).score
      const c = roleFit(played(p, r, 300), r).score
      expect(a).toBeGreaterThanOrEqual(base)
      expect(b).toBeGreaterThanOrEqual(a)
      expect(c).toBeGreaterThanOrEqual(b)
      expect(c).toBeLessThanOrEqual(100)
    }
    const p = skaters[0]!
    const q = played(p, naturalRole(p)!, 50)
    expect(q.roleGames).toBeUndefined()
  })

  it('a good fit comes close to natural over a season; a poor fit barely moves', () => {
    const good = pairs.filter((x) => x.base >= 84)
    const poor = pairs.filter((x) => x.base < 26)
    expect(good.length).toBeGreaterThan(5)
    expect(poor.length).toBeGreaterThan(5)
    for (const { p, r, base } of good) {
      const s = roleFit(played(p, r, 82), r).score
      expect(s - base).toBeGreaterThanOrEqual(Math.floor((100 - base) * 0.75 * 0.7))
    }
    for (const { p, r, base } of poor) {
      const s = roleFit(played(p, r, 400), r).score
      // A full career in the role closes under a tenth of the gap.
      expect(s - base).toBeLessThanOrEqual(Math.ceil((100 - base) * 0.09))
      expect(s).toBeLessThan(36)
    }
  })

  it('the skill cost of the role shrinks as he learns it', () => {
    const { p, r } = pairs.find((x) => x.base >= 46 && x.base < 84)!
    const before = fitMultiplier(played(p, r, 0))
    const after = fitMultiplier(played(p, r, 120))
    expect(after).toBeGreaterThan(before)
    expect(after).toBeLessThanOrEqual(1)
  })

  it('a poor shooter played as a sniper for a career is still a poor sniper', () => {
    const fwd = pairs.filter((x) => x.r === 'sniper' && x.base < 46)
    expect(fwd.length).toBeGreaterThan(0)
    for (const { p } of fwd) {
      const s = roleFit(played(p, 'sniper', 400), 'sniper')
      // He can tidy up his game there, at most a star, but never reach a real
      // sniper's fit (4 stars, score 66+).
      expect(s.score).toBeLessThan(66)
      expect(s.stars).toBeLessThanOrEqual(roleFit(p, 'sniper').stars + 1)
    }
  })
})
