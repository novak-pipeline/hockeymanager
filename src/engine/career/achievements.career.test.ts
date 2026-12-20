/**
 * Achievements inside a real Career: checked as the calendar moves, saved with the career, and an old save (no
 * achievements block) records what it had already earned without announcing it.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { ACHIEVEMENTS } from './achievements'

type Internals = {
  office: { keys: string[]; gamesManaged: number }
  standings: Map<string, { wins: number; points: number }>
}

describe('achievements in a career', () => {
  it('a day of the calendar runs the check, and the list round-trips through a save', () => {
    const data = generateLeague({ seed: 777 })
    const career = new Career(data, 777, data.league.teams[0]!)
    career.advance(2)
    const v = career.getAchievementsView()
    expect(v.total).toBe(ACHIEVEMENTS.length)
    expect(v.rows).toHaveLength(ACHIEVEMENTS.length)

    // A title in the office ledger unlocks and is announced.
    ;(career as unknown as Internals).office.keys.push(`cup:${career.year}`)
    const after = career.getAchievementsView()
    expect(after.rows.find((r) => r.id === 'cup')?.unlocked).toBe(true)
    expect(after.fresh).toContain('cup')

    const snap = career.exportSnapshot('t', '2026-12-20T00:00:00.000Z')
    expect(snap.achievements?.unlocked.map((u) => u.id)).toContain('cup')
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    const restored = back.getAchievementsView()
    expect(restored.rows.find((r) => r.id === 'cup')?.unlocked).toBe(true)
    expect(restored.fresh).toContain('cup')
    back.markAchievementsSeen()
    expect(back.getAchievementsView().fresh).toEqual([])
  })

  it('an old save without achievements loads, records what it earned, and announces none of it', () => {
    const data = generateLeague({ seed: 778 })
    const career = new Career(data, 778, data.league.teams[0]!)
    career.advance(1)
    const c = career as unknown as Internals
    c.office.keys.push(`cup:${career.year}`, `division:${career.year}`)
    c.office.gamesManaged = 120
    const snap = career.exportSnapshot('old', '2026-12-20T00:00:00.000Z')
    delete (snap as { achievements?: unknown }).achievements
    const old = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    const v = old.getAchievementsView()
    expect(v.rows.find((r) => r.id === 'cup')?.unlocked).toBe(true)
    expect(v.rows.find((r) => r.id === 'divisionTitle')?.unlocked).toBe(true)
    expect(v.fresh).toEqual([])
  })
})
