/**
 * The highlight camera (work queue R): every camera the match viewer offers is on the highlight switch, plus the 2D
 * rink and the replay angles; the GM's pick is remembered; until he picks, it follows the match setting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HIGHLIGHT_CAMERAS, readHighlightCamera, writeHighlightCamera } from './matchCamera'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}

describe('highlight camera', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('offers every match viewer camera, the 2D rink and the replay angles', () => {
    const ids = HIGHLIGHT_CAMERAS.map((c) => c.id)
    for (const c of ['director', 'broadcast', 'action', 'helmet', 'overhead', 'endzone', 'follow', '2d', 'replay', 'behindNet']) expect(ids).toContain(c)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('follows the match setting until the GM picks, then remembers his pick', () => {
    expect(readHighlightCamera()).toBe('2d')
    localStorage.setItem('hockeyMatchRenderer', '3d')
    expect(readHighlightCamera()).toBe('broadcast')
    writeHighlightCamera('helmet')
    expect(readHighlightCamera()).toBe('helmet')
    localStorage.setItem('hockeyMatchRenderer', '2d')
    expect(readHighlightCamera()).toBe('helmet')
    localStorage.setItem('hockeyHighlightCamera', 'nonsense')
    expect(readHighlightCamera()).toBe('2d')
  })
})
