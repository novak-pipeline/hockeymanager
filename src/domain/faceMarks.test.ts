import { describe, expect, it } from 'vitest'
import type { FightBeat } from './events'
import { addMarks, blowsOn, bruiseLook, cutLook, healDays, keepMarks, knucklesOf, wornOn, type FaceMark, type MarkPlace } from './faceMarks'

const punch = (at: number, by: 'home' | 'away', hand: 'L' | 'R', more: Partial<FightBeat> = {}): FightBeat => ({ at, kind: 'punch', by, hand, landed: true, ...more }) as FightBeat
const many = (heavy: boolean, hand: 'L' | 'R' = 'R') => Array.from({ length: 2000 }, (_, i) => blowsOn([punch(i * 0.37, 'home', hand, { heavy })], 'away')[0]!)

describe('what a fight leaves on a face', () => {
  it('only punches that landed mark him, and they mark the man who was hit', () => {
    const beats = [punch(1, 'home', 'R'), punch(1.6, 'away', 'R', { landed: false }), punch(2.2, 'home', 'R', { heavy: true })]
    expect(blowsOn(beats, 'away').map((b) => b.at)).toEqual([1, 2.2])
    expect(blowsOn(beats, 'home')).toEqual([])
    expect(knucklesOf(beats, 'home')).toEqual({ L: 0, R: 3 })
    expect(knucklesOf(beats, 'home', 1.5)).toEqual({ L: 0, R: 1 })
    expect(blowsOn(beats, 'away')).toEqual(blowsOn(beats, 'away'))
  })

  it('a right hand lands on his left, mostly', () => {
    const left = (hand: 'L' | 'R'): number => many(false, hand).filter((b) => b.side === 'L').length / 2000
    expect(left('R')).toBeGreaterThan(0.75)
    expect(left('L')).toBeLessThan(0.25)
  })

  it('a heavy one opens the skin far more often, and only at the brow, the nose or the lip', () => {
    const cut = (heavy: boolean): number => many(heavy).filter((b) => b.cut).length / 2000
    expect(cut(true)).toBeGreaterThan(0.3)
    expect(cut(false)).toBeLessThan(0.08)
    for (const b of [...many(true), ...many(false)]) if (b.cut) expect(['brow', 'nose', 'lip']).toContain(b.place)
  })
})

describe('healing', () => {
  const m = (place: MarkPlace, force: number, cut?: boolean): FaceMark => ({ place, side: 'L', force, ...(cut ? { cut } : {}) })

  it('a red cheek is gone in a day or two, a bruise in about a week, a bad black eye in about two', () => {
    expect(healDays(m('cheek', 0.2))).toBe(1)
    expect(healDays(m('cheek', 0.4))).toBe(2)
    expect(healDays(m('cheek', 0.7))).toBeGreaterThan(6)
    expect(healDays(m('cheek', 0.7))).toBeLessThan(8)
    expect(healDays(m('eye', 0.8))).toBeGreaterThan(12)
    expect(healDays(m('eye', 1))).toBe(14)
    expect(healDays(m('brow', 0.3, true))).toBe(8)
  })

  it('dark first, then yellow and paler, then nothing', () => {
    const eye = m('eye', 0.85), on = (d: number) => bruiseLook(eye, d)
    expect(on(1).dark).toBeGreaterThan(0.8)
    expect(on(1).yellow).toBeLessThan(0.05)
    expect(on(7).yellow).toBeGreaterThan(on(7).dark)
    expect(on(12).yellow).toBeLessThan(on(7).yellow)
    expect(on(14)).toEqual({ red: 0, dark: 0, yellow: 0, swell: 0 })
    for (let d = 1; d < 14; d++) expect(on(d + 1).dark).toBeLessThanOrEqual(on(d).dark)
  })

  it('on the night: red at once, dark and swollen later', () => {
    const eye = m('eye', 0.85)
    expect(bruiseLook(eye, 0, 1).red).toBeGreaterThan(0.5)
    expect(bruiseLook(eye, 0, 1).dark).toBe(0)
    expect(bruiseLook(eye, 0, 1200).dark).toBeGreaterThan(0.8)
    expect(bruiseLook(eye, 0, 1200).swell).toBeGreaterThan(0.8)
  })

  it('a cut bleeds on the night, dries once it is wiped, and is only a line in later games', () => {
    const cut = m('brow', 0.85, true)
    expect(cutLook(cut, 0, 20, -1).wet).toBe(1)
    expect(cutLook(cut, 0, 20, -1).run).toBeGreaterThan(0.8)
    expect(cutLook(cut, 0, 400, 60)).toMatchObject({ wet: 0, run: 0, dry: 1 })
    expect(cutLook(cut, 2)).toMatchObject({ wet: 0, run: 0, dry: 0 })
    expect(cutLook(cut, 2).line).toBeGreaterThan(0.5)
    expect(cutLook(cut, 8).line).toBe(0)
  })

  it('a second fight on top of an old mark makes it worse and starts it over; the others go on healing', () => {
    const first = keepMarks(undefined, [m('eye', 0.7), m('cheek', 0.3)], '2026-11-01')
    const second = keepMarks(first, [m('eye', 0.3)], '2026-11-02')
    const eye = second.find((q) => q.place === 'eye')!
    expect(eye.on).toBe('2026-11-02')
    expect(eye.force).toBeGreaterThan(0.7)
    expect(eye.force).toBeLessThanOrEqual(1)
    expect(second.find((q) => q.place === 'cheek')?.on).toBe('2026-11-01')
    // (healed by the 20th: not carried into a third)
    expect(keepMarks(second, [m('jaw', 0.2)], '2026-11-20')).toEqual([{ place: 'jaw', side: 'L', force: 0.2, on: '2026-11-20' }])
  })

  it('a game sees them by the date, never one that has not happened yet', () => {
    const kept = keepMarks(undefined, [m('eye', 0.85)], '2026-12-30')
    expect(wornOn(kept, '2026-12-29')).toEqual([])
    expect(wornOn(kept, '2027-01-02')).toMatchObject([{ place: 'eye', days: 3 }])
    expect(wornOn(kept, '2027-01-14')).toEqual([])
    expect(wornOn(undefined, '2027-01-14')).toEqual([])
  })

  it('two on one spot are one mark', () => {
    expect(addMarks([m('lip', 0.3, true), m('lip', 0.3)])).toEqual([{ place: 'lip', side: 'L', force: 0.51, cut: true }])
  })
})
