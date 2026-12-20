import { beforeEach, describe, expect, it } from 'vitest'
import { HINTS, hintState, markHintSeen, pickHint, resetHints, setHintsEnabled } from './hints'
import { en } from '../i18n/en'
import { de } from '../i18n/de'

const present = (): boolean => true
const absent = (): boolean => false

describe('contextual hints', () => {
  beforeEach(() => resetHints())

  it('offers the screen\'s hint once, then never again', () => {
    expect(pickHint('inbox', hintState(), present)?.id).toBe('needsMe')
    markHintSeen('needsMe')
    expect(pickHint('inbox', hintState(), present)).toBeNull()
  })

  it('waits for the real control when the hint points at a decision', () => {
    expect(pickHint('trainingCamp', hintState(), absent)).toBeNull()
    expect(pickHint('trainingCamp', hintState(), present)?.id).toBe('cuts')
  })

  it('goes quiet with one switch and comes back with "show again"', () => {
    setHintsEnabled(false)
    expect(pickHint('tactics', hintState(), present)).toBeNull()
    resetHints()
    expect(hintState().enabled).toBe(true)
    expect(pickHint('tactics', hintState(), present)?.id).toBe('lines')
  })

  it('every hint is one line in both languages', () => {
    const ids = new Set<string>()
    for (const h of HINTS) {
      expect(ids.has(h.id)).toBe(false)
      ids.add(h.id)
      for (const table of [en, de] as Array<Record<string, unknown>>) {
        const text = table[h.text]
        expect(typeof text).toBe('string')
        expect((text as string).length).toBeLessThanOrEqual(130)
        expect(text as string).not.toMatch(/\n/)
      }
    }
  })
})
