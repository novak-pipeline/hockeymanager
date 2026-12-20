/**
 * The shortcut table has no clashes: no two shortcuts share a key, none takes a key the controller sends into the
 * page (docs/STEAM-DECK.md §Controls) without a modifier, every label reads in every language, and matching works.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { GLOBAL_SHORTCUTS, PAD_KEYS, SCREEN_SHORTCUTS, matchShortcut } from './shortcuts'
import { LANGUAGES, setLanguage, t } from '../i18n'

afterEach(() => setLanguage('en'))

const combo = (s: { key: string; ctrl?: boolean; alt?: boolean }): string => `${s.ctrl ? 'C+' : ''}${s.alt ? 'A+' : ''}${s.key.toLowerCase()}`

describe('keyboard shortcuts', () => {
  it('gives every key one meaning', () => {
    const seen = new Map<string, string>()
    for (const s of GLOBAL_SHORTCUTS) {
      const c = combo(s)
      expect(seen.has(c), `${c} used twice`).toBe(false)
      seen.set(c, s.label)
    }
  })

  it('leaves the keys the controller sends alone (Space and Esc are listed, not taken)', () => {
    for (const s of GLOBAL_SHORTCUTS) {
      if (s.ctrl || s.alt || s.action.kind === 'builtin') continue
      expect((PAD_KEYS as readonly string[]).includes(s.key), s.key).toBe(false)
    }
  })

  it('matches presses to the right shortcut', () => {
    expect(matchShortcut({ key: '?', shiftKey: true })?.action.kind).toBe('help')
    expect(matchShortcut({ key: 'F1' })?.action.kind).toBe('encyclopedia')
    expect(matchShortcut({ key: 's', ctrlKey: true })?.action.kind).toBe('save')
    expect(matchShortcut({ key: 's' })?.action).toEqual({ kind: 'go', screen: 'standings' })
    expect(matchShortcut({ key: 'S', shiftKey: true })).toBeNull() // Shift+letter is left alone
    expect(matchShortcut({ key: 'ArrowLeft' })).toBeNull() // plain arrows move focus
    expect(matchShortcut({ key: 'ArrowLeft', altKey: true })?.action.kind).toBe('back')
    expect(matchShortcut({ key: ']' })?.action).toEqual({ kind: 'tab', step: 1 })
    expect(matchShortcut({ key: '}', shiftKey: true })?.action).toEqual({ kind: 'side', step: 1 })
    expect(matchShortcut({ key: 'r', altKey: true })).toBeNull()
  })

  it('reads in every language', () => {
    for (const lang of LANGUAGES) {
      setLanguage(lang.id)
      const labels = [...GLOBAL_SHORTCUTS.map((s) => s.label), ...Object.values(SCREEN_SHORTCUTS).flatMap((l) => (l ?? []).map((s) => s.label))]
      for (const k of [...labels, 'keys.title', 'keys.everywhere', 'keys.thisScreen', 'keys.foot'] as const) {
        const v = t(k)
        expect(v, `${lang.id} ${k}`).not.toBe(k)
        expect(v.length).toBeGreaterThan(2)
      }
    }
  })
})
