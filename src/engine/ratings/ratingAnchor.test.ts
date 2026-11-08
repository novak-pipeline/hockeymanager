import { describe, expect, it } from 'vitest'
import type { CompositeRatings, Position } from '@domain'
import { closeYouthAnchor, fadeRatingLift, moveRatingAnchor, overall, ratedOverall } from './composites'

/** Composites that read as `v` for a goalie, the one position overall() reads off one number. */
const at = (v: number): CompositeRatings => ({ goaltending: v }) as unknown as CompositeRatings
const man = (computed: number, baseOverall?: number, basePotential?: number) => ({
  composites: at(computed),
  position: 'G' as Position,
  ...(baseOverall !== undefined ? { baseOverall } : {}),
  ...(basePotential !== undefined ? { basePotential } : {}),
})

describe('the rating anchor follows development', () => {
  it('a man with no DB rating is left alone', () => {
    const p = man(60)
    const before = overall(p.composites, p.position)
    p.composites = at(64)
    moveRatingAnchor(p, before)
    closeYouthAnchor(p)
    expect(p).not.toHaveProperty('baseOverall')
  })

  it('a step in the composites moves the rated number one for one, keeping his lift', () => {
    const p = man(70, 80, 90)
    p.composites = at(73)
    moveRatingAnchor(p, 70)
    expect(p.baseOverall).toBe(83)
    expect(ratedOverall(p)).toBe(Math.round(0.7 * 83 + 0.3 * 73))
  })

  it('a veteran falls out of his import-day number as his body goes', () => {
    const p = man(70, 88)
    for (let c = 70; c > 55; c -= 5) {
      p.composites = at(c - 5)
      moveRatingAnchor(p, c)
    }
    expect(p.baseOverall).toBe(73)
    expect(ratedOverall(p)).toBeLessThan(70)
  })

  it('growth stops at his ceiling', () => {
    const p = man(60, 69, 70)
    p.composites = at(66)
    moveRatingAnchor(p, 60)
    expect(p.baseOverall).toBe(70)
  })

  it('an anchor already over his ceiling is not pulled down by growth', () => {
    const p = man(60, 75, 70)
    p.composites = at(62)
    moveRatingAnchor(p, 60)
    expect(p.baseOverall).toBe(75)
  })

  it('a young man whose game runs ahead of his DB number closes the gap over a few summers', () => {
    const p = man(63, 42, 75)
    const readings = [ratedOverall(p)]
    for (let i = 0; i < 4; i++) { closeYouthAnchor(p); readings.push(ratedOverall(p)) }
    expect(readings[1]).toBeGreaterThan(readings[0]!)
    expect(readings[4]).toBeGreaterThanOrEqual(60)
    expect(readings[4]).toBeLessThanOrEqual(63)
  })

  it('closing the gap never lowers an anchor that reads above the composites', () => {
    const p = man(60, 72, 80)
    closeYouthAnchor(p)
    expect(p.baseOverall).toBe(72)
  })
})

describe('the imported lift fades', () => {
  it('a veteran reading above his game loses part of the lead each summer, never all at once', () => {
    const p = man(80, 90, 90)
    const readings = [ratedOverall(p)]
    for (let i = 0; i < 6; i++) { fadeRatingLift(p); readings.push(ratedOverall(p)) }
    expect(readings[0]! - readings[1]!).toBeGreaterThan(0)
    expect(readings[0]! - readings[1]!).toBeLessThanOrEqual(3)
    for (let i = 1; i < readings.length; i++) expect(readings[i]!).toBeLessThanOrEqual(readings[i - 1]!)
    expect(readings[6]).toBeGreaterThanOrEqual(80)
    expect(readings[6]).toBeLessThanOrEqual(81)
  })

  it('never takes an anchor below the composites, and leaves a man with no DB rating alone', () => {
    const p = man(80, 80.5, 90)
    for (let i = 0; i < 20; i++) fadeRatingLift(p)
    expect(p.baseOverall!).toBeGreaterThanOrEqual(80)
    const generated = man(70)
    fadeRatingLift(generated)
    expect(generated).not.toHaveProperty('baseOverall')
  })

  it('does not act on a young import reading below his composites, so the two closers never both move a man', () => {
    const under = man(63, 42, 75)
    fadeRatingLift(under)
    expect(under.baseOverall).toBe(42)
    closeYouthAnchor(under)
    const afterYouth = under.baseOverall!
    expect(afterYouth).toBeGreaterThan(42)
    fadeRatingLift(under)
    expect(under.baseOverall).toBe(afterYouth)

    const over = man(60, 72, 80)
    closeYouthAnchor(over)
    expect(over.baseOverall).toBe(72)
    fadeRatingLift(over)
    expect(over.baseOverall!).toBeLessThan(72)
    expect(over.baseOverall!).toBeGreaterThan(60)
  })
})
