import { describe, expect, it } from 'vitest'
import { newSaveSlot, slugSlot } from './SaveManager'

const SLOT_PATTERN = /^[a-z0-9-]{1,40}$/i // src/main/saves.ts

describe('save slot names (Steam Cloud: two machines never write one file for two saves)', () => {
  it('a new save gets the slug plus a time stamp', () => {
    expect(newSaveSlot('Leafs 2031', 1_766_000_000_000)).toMatch(/^leafs-2031-[a-z0-9]{6}$/)
  })

  it('the same name saved twice gets two files', () => {
    expect(newSaveSlot('Leafs 2031', 1_766_000_000_000)).not.toBe(newSaveSlot('Leafs 2031', 1_766_000_060_000))
  })

  it('always fits the slot pattern the main process enforces', () => {
    for (const name of ['', '   ', 'A'.repeat(80), 'Öster-Väsby IK 2030/31', '---', 'x']) {
      expect(newSaveSlot(name, 1_766_000_000_000)).toMatch(SLOT_PATTERN)
    }
    expect(slugSlot('Leafs 2031')).toBe('leafs-2031')
  })
})
