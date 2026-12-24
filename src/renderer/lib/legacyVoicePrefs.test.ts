/**
 * Voices and the local LLM writer were removed 2026-12-13. A GM who used them
 * still has their old preferences in localStorage; those keys must simply be
 * ignored — every setting that survives still reads cleanly next to them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readPresentation } from './broadcastPresentation'
import { readArtStyle, render3dPrefs } from './matchGraphics'
import { DEFAULT_MATCH_AUDIO, readMatchAudio } from './matchAudio'

function memoryStorage(seed: Record<string, string>): Storage {
  const m = new Map<string, string>(Object.entries(seed))
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}

/** What a pre-removal install could have left behind. */
const OLD_PREFS: Record<string, string> = {
  'hockey.voice.autoNeural': 'true',
  'hockey.voice.autoplay': 'false',
  'hockey.voice.forceNeural': 'true',
  'hockey.voice.mainThreadSynth': 'true',
  'hockey.voice.measuredRealtime': '0.640',
  hockeyVoiceQuality: 'ultra',
  'hockey.feed.localWriter': 'true',
  'hockey.broadcast.commentary': 'true',
  'hockey.broadcast.commentaryVolume': '0.8',
  'hockey.broadcast.boothPair': 'dia2',
  press_model: 'claude-haiku-4-5',
  hockeyMatchMocap: 'on',
}

describe('stored voice / writer preferences from before the removal', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('are ignored: the surviving settings read their defaults', () => {
    vi.stubGlobal('localStorage', memoryStorage(OLD_PREFS))
    expect(readPresentation()).toBe('full')
    expect(readArtStyle()).toBe('arenaLights')
    expect(render3dPrefs()).not.toHaveProperty('mocap')
    expect(readMatchAudio()).toEqual(DEFAULT_MATCH_AUDIO)
  })

  describe('next to a real choice', () => {
    beforeEach(() => {
      vi.stubGlobal('localStorage', memoryStorage({ ...OLD_PREFS, 'hockey.broadcast.presentation': 'compact' }))
    })
    it('keeps the GM\'s broadcast-presentation choice (same key as before)', () => {
      expect(readPresentation()).toBe('compact')
    })
  })
})
