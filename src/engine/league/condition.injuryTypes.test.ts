/**
 * Injury lengths match the injury (WORK-QUEUE V, 2026-12-22): each type has
 * its own range, graded where medicine grades it, and the games out are drawn
 * from the range the description names.
 */
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { Rng } from '@engine/shared/rng'
import { INJURY_TYPES, INJURY_NOUN_BY_DESCRIPTION, injureNow } from './condition'
import { injuryNoun } from '@engine/story/inboxBeats'

const rangeOf = new Map(INJURY_TYPES.flatMap((t) => t.grades.map((g) => [g.text, g] as const)))
/** Concussion texts share three grades — any of them. */
const bounds = (desc: string): [number, number] => {
  const gs = INJURY_TYPES.flatMap((t) => t.grades.filter((g) => g.text === desc))
  return [Math.min(...gs.map((g) => g.lo)), Math.max(...gs.map((g) => g.hi))]
}

function sample(n: number, seed: number, medical?: number, cause?: Parameters<typeof injureNow>[3]): Array<{ kind: string; desc: string; games: number }> {
  const rng = new Rng(seed)
  const out: Array<{ kind: string; desc: string; games: number }> = []
  for (let i = 0; i < n; i++) {
    const p = { injuryStatus: null } as unknown as Player
    const inj = injureNow(p, rng, medical, cause)
    out.push({ kind: inj.kind, desc: inj.description, games: inj.gamesRemaining })
  }
  return out
}
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)

describe('injury types and lengths', () => {
  const rolls = sample(20_000, 11)

  it('every description is a known type and its games sit inside that type\'s range', () => {
    for (const r of rolls) {
      expect(rangeOf.has(r.desc)).toBe(true)
      const [lo, hi] = bounds(r.desc)
      expect(r.games).toBeGreaterThanOrEqual(lo)
      expect(r.games).toBeLessThanOrEqual(hi)
    }
  })

  it('lengths read right: a charley horse is days, illness 1–3 games, MCL grades escalate', () => {
    const of = (re: RegExp): number[] => rolls.filter((r) => re.test(r.desc)).map((r) => r.games)
    expect(Math.max(...of(/charley horse/))).toBeLessThanOrEqual(3)
    for (const r of rolls.filter((x) => x.kind === 'illness')) expect(r.games).toBeLessThanOrEqual(3)
    const g1 = mean(of(/grade 1 MCL/)), g2 = mean(of(/grade 2 MCL/)), g3 = mean(of(/grade 3 MCL/))
    expect(g1).toBeGreaterThanOrEqual(3)
    expect(g2).toBeGreaterThan(g1)
    expect(g3).toBeGreaterThan(g2)
    expect(Math.min(...of(/broken finger/))).toBeGreaterThanOrEqual(10) // three weeks, at least
    expect(Math.min(...of(/separated shoulder/))).toBeGreaterThanOrEqual(5)
  })

  it('keeps the league mean absence where it was tuned (~4.5 games), concussions longest on average', () => {
    const m = mean(rolls.map((r) => r.games))
    expect(m).toBeGreaterThan(4.2)
    expect(m).toBeLessThan(4.9)
    const byKind = (k: string): number => mean(rolls.filter((r) => r.kind === k).map((r) => r.games))
    expect(byKind('concussion')).toBeGreaterThan(byKind('lowerBody'))
    expect(byKind('concussion')).toBeGreaterThan(byKind('upperBody'))
    expect(byKind('illness')).toBeLessThan(2)
  })

  it('a good physio still brings men back sooner than a poor one', () => {
    const good = mean(sample(8000, 5, 1).map((r) => r.games))
    const poor = mean(sample(8000, 5, 0).map((r) => r.games))
    expect(good).toBeLessThan(poor * 0.85)
  })

  it('an injury seen on the ice fits what happened', () => {
    for (const r of sample(2000, 3, undefined, 'block')) {
      expect(/slash|fight|\bhit\b|knee-on-knee|rut|awkward fall|blindside|to the head|flu|virus|food poisoning/.test(r.desc)).toBe(false)
      expect(r.kind).not.toBe('illness')
    }
  })

  it('the inbox has a noun phrase for every description, naming the grade where there is one', () => {
    for (const desc of Object.keys(INJURY_NOUN_BY_DESCRIPTION)) {
      const noun = injuryNoun(desc)
      expect(noun).toBe(INJURY_NOUN_BY_DESCRIPTION[desc])
      const grade = /grade (\d)/.exec(desc)?.[1]
      if (grade) expect(noun).toContain(`grade ${grade}`)
    }
    // An old save's description still reads.
    expect(injuryNoun('knee-on-knee collision — sprained MCL')).toBe('a sprained MCL from a knee-on-knee hit')
  })
})
