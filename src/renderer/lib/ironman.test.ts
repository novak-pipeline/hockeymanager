/** Ironman: one career, one file, whoever asks for the write (work queue 14). */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data'
import { Career } from '@engine/career/career'
import { isIronmanSlot, newIronmanId, slotFor } from './ironman'

describe('Ironman', () => {
  it('sends every write of the career to its own file, and leaves normal careers alone', () => {
    const id = newIronmanId(1_800_000_000_000, () => 0.5)
    for (const asked of ['autosave', 'career', 'my-save-1']) {
      expect(slotFor(asked, { ironman: { id } })).toBe(`ironman-${id}`)
      expect(slotFor(asked, {})).toBe(asked)
    }
    expect(isIronmanSlot(slotFor('x', { ironman: { id } }))).toBe(true)
    expect(isIronmanSlot('ironman-../../x')).toBe(false)
  })

  it('is part of the career: through a save, onto the dashboard, and gone for good once left', () => {
    const data = generateLeague({ seed: 5 })
    const c = new Career(data, 5, data.league.teams[0]!)
    expect(c.getDashboard().ironman).toBeUndefined()
    expect('ironman' in c.exportSnapshot('t', '2026-10-01')).toBe(false)
    c.setIronman(newIronmanId())
    const back = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-10-01'))))
    expect(back.getDashboard().ironman).toBe(true)
    expect(back.exportSnapshot('t', '2026-10-01').ironman).toEqual(c.exportSnapshot('t', '2026-10-01').ironman)
    back.setIronman(null)
    expect('ironman' in back.exportSnapshot('t', '2026-10-01')).toBe(false)
    back.setIronman('../autosave')
    expect('ironman' in back.exportSnapshot('t', '2026-10-01')).toBe(false)
  })
})
