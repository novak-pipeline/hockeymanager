/** Accessibility settings: the text scale stays inside 90–140%, bad stored values fall back, and a change reaches the page. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { A11Y_EVENT, TEXT_SCALES, clampScale, readA11y, writeA11y } from './accessibility'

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

describe('accessibility settings', () => {
  let classes: Set<string>
  let zoom: number | null
  let events: string[]
  beforeEach(() => {
    classes = new Set()
    zoom = null
    events = []
    vi.stubGlobal('localStorage', memoryStorage())
    vi.stubGlobal('document', { documentElement: { classList: { toggle: (c: string, on: boolean) => { if (on) classes.add(c); else classes.delete(c) } }, style: {} } })
    vi.stubGlobal('window', { hockey: { setZoom: (f: number) => { zoom = f } }, dispatchEvent: (e: Event) => { events.push(e.type); return true } })
    vi.stubGlobal('CustomEvent', class { type: string; constructor(t: string) { this.type = t } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the text scale between 90% and 140%', () => {
    expect(clampScale(2)).toBe(1.4)
    expect(clampScale(0.5)).toBe(0.9)
    expect(clampScale('big')).toBe(1)
    expect(clampScale(Number.NaN)).toBe(1)
    for (const s of TEXT_SCALES) expect(clampScale(s)).toBe(s)
  })

  it('reads defaults from nothing or junk', () => {
    expect(readA11y()).toEqual({ colorSafe: false, textScale: 1, reducedMotion: false })
    localStorage.setItem('hm.a11y', '{not json')
    expect(readA11y()).toEqual({ colorSafe: false, textScale: 1, reducedMotion: false })
    localStorage.setItem('hm.a11y', JSON.stringify({ colorSafe: 'yes', textScale: 9, reducedMotion: 1 }))
    expect(readA11y()).toEqual({ colorSafe: false, textScale: 1.4, reducedMotion: false })
  })

  it('saves a change, puts it on the page and tells the screens', () => {
    writeA11y({ colorSafe: true, textScale: 1.2, reducedMotion: true })
    expect(readA11y()).toEqual({ colorSafe: true, textScale: 1.2, reducedMotion: true })
    expect([...classes].sort()).toEqual(['cb-safe', 'reduce-motion'])
    expect(zoom).toBe(1.2)
    expect(events).toEqual([A11Y_EVENT])
    writeA11y({ colorSafe: false, textScale: 1, reducedMotion: false })
    expect(classes.size).toBe(0)
    expect(zoom).toBe(1)
  })
})
