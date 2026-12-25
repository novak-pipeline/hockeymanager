import { describe, expect, it } from 'vitest'
import type { GameStream } from '@domain'
import { CrowdMoods } from './crowdMood'

const side = new Map([['h', 'home'], ['a', 'away']] as const)
const at = { x: 0, y: 0 }
const ev = (o: object): GameStream[number] => o as unknown as GameStream[number]
const shot = (t: number, by: string, danger = 0.3): GameStream[number] => ev({ type: 'shot', t, period: 1, shooter: by, from: at, target: at, danger })
const goal = (t: number, by: string, period = 1): GameStream[number] => ev({ type: 'goal', t, period, scorer: by, assists: [], pos: at })
const end = (period: number): GameStream[number] => ev({ type: 'periodEnd', t: 1200, period })
const moods = (...s: GameStream): CrowdMoods => new CrowdMoods(s, side)

describe('what the crowd feels', () => {
  it('a chance builds for the side that has it, and is gasped at when it is stopped', () => {
    const m = moods(ev({ type: 'faceoff', t: 0, period: 1 }), shot(100, 'h'), end(1))
    expect(m.at(90).tense).toEqual({ home: 0, away: 0 })
    expect(m.at(99.5).tense.home).toBeGreaterThan(0.6)
    expect(m.at(99.5).tense.away).toBe(0)
    expect(m.at(101).gasp).toMatchObject({ s: 1, side: 'home' })
    expect(m.at(107).gasp).toBeNull()
  })
  it('a shot that goes in is not a chance missed', () => {
    const m = moods(shot(100, 'a'), goal(100.6, 'a'), end(1))
    expect(m.at(101).gasp).toBeNull()
  })
  it('a goal is as old as the clock says: a replay from before it finds nobody cheering, the return from one finds them still up', () => {
    const m = moods(goal(100, 'h'), goal(300, 'a'), end(1))
    expect(m.goalAt(99)).toBeNull()
    expect(m.goalAt(104)).toEqual({ s: 4, side: 'home' })
    expect(m.goalAt(299)).toEqual({ s: 199, side: 'home' })
    expect(m.goalAt(301)).toEqual({ s: 1, side: 'away' })
  })
  it('depends on the clock alone: asked twice, or backwards, it says the same', () => {
    const m = moods(shot(50, 'h'), shot(80, 'a'), end(1))
    const first = m.at(50.5)
    m.at(900)
    expect(m.at(50.5)).toEqual(first)
  })
  it('people leave a lost game late, not a close one, and nobody leaves early', () => {
    const three = [1, 2, 3].flatMap((p) => [ev({ type: 'faceoff', t: 0, period: p }), end(p)])
    const lost = moods(...three, goal(10, 'a'), goal(20, 'a'), goal(30, 'a'), goal(40, 'a'), goal(50, 'a'))
    const close = moods(...three, goal(10, 'a'))
    expect(lost.at(1300).left).toBe(0)
    expect(lost.at(3590).left).toBeGreaterThan(0.3)
    expect(close.at(3590).left).toBe(0)
    expect(close.at(3590).nerves).toBeGreaterThan(0.5)
    expect(lost.at(3590).ovation).toBe(0)
  })
  it('the home side sees out a lead on its feet; overtime has everybody on edge', () => {
    const three = [1, 2, 3, 4].flatMap((p) => [ev({ type: 'faceoff', t: 0, period: p }), end(p)])
    expect(moods(...three.slice(0, 6), goal(10, 'h')).at(3590).ovation).toBeGreaterThan(0.8)
    expect(moods(...three).at(3700).nerves).toBeGreaterThan(0.7)
  })
})
