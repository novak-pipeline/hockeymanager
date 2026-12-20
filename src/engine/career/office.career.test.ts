/**
 * The Office against the real career engine: a full autopilot season earns real collectibles,
 * their text is clean, and the office survives a save/load round trip (additive snapshot field).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

describe('the office over a real season', () => {
  it('earns items from real events, writes clean plaques, and persists in the save', () => {
    const data = generateLeague({ seed: 7171 })
    const career = new Career(data, 7171, data.league.teams[0]!)
    runAutopilot(career, { seasons: 1, source: 'office test' })
    const view = career.getOfficeView()
    // the user's own draft always lands a photo (a first-rounder, or the first pick of the draft)
    expect(view.items.some((i) => i.kind === 'draftPhoto')).toBe(true)
    for (const it of view.items) {
      expect(it.plaque + it.card, it.id).not.toMatch(/\{[a-zA-Z.]+\}|undefined|NaN/)
      expect(it.plaque + it.card, it.id).not.toMatch(/Stanley|Conn Smythe|Presidents'? Trophy|\bNHL\b/)
    }
    expect(view.challenges).toHaveLength(22)
    expect(view.evolution.seasons).toBe(1)
    expect(view.evolution.boxes).toBe(0)
    const snap = career.exportSnapshot('t', '2026-01-01')
    expect(snap.office).toBeDefined()
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(snap)))
    const v2 = back.getOfficeView()
    expect(v2.items.map((i) => i.plaque)).toEqual(view.items.map((i) => i.plaque))
    expect(v2.slots).toEqual(view.slots)
  }, 600_000)
})
