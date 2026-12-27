import { describe, expect, it } from 'vitest'
import { DOCK, OFFICE_PINS, dockStep, pinsFrom, spread } from './officePins'
import { OFFICE_SHOTS } from './officeGlide'

describe('what can be pressed in the office', () => {
  it('every view but the desk is reachable from the dock, and every pin hangs in a view the dock has', () => {
    for (const s of OFFICE_SHOTS) if (s !== 'computer') expect(DOCK, s).toContain(s)
    for (const p of OFFICE_PINS) for (const s of p.from) expect(DOCK, `${p.id} from ${s}`).toContain(s)
  })
  it('each pin is listed once and stands inside the room', () => {
    expect(new Set(OFFICE_PINS.map((p) => p.id)).size).toBe(OFFICE_PINS.length)
    for (const p of OFFICE_PINS) {
      expect(Math.abs(p.at[0]), p.id).toBeLessThanOrEqual(3.5)
      expect(Math.abs(p.at[1]), p.id).toBeLessThanOrEqual(3)
      expect(p.at[2], p.id).toBeLessThan(2.85)
    }
    expect(pinsFrom('hero').map((p) => p.id)).toContain('mail')
  })
  it('the whiteboard: the schedule under the games on the left, the lines under the lines on the right', () => {
    const y = (id: string): number => OFFICE_PINS.find((p) => p.id === id)!.at[1]
    expect(y('boardGames')).toBeLessThan(y('boardLines')) // facing that wall, +y is to the right
  })
  it('steps along the dock, over views an old art build lacks, and round the end', () => {
    expect(dockStep('hero', 1, () => true)).toBe('phone')
    expect(dockStep('hero', -1, () => true)).toBe('lounge')
    expect(dockStep('window', 1, (s) => s !== 'board' && s !== 'tv')).toBe('door')
  })
  it('two labels never sit on each other', () => {
    const p = spread([{ x: 100, y: 100, w: 120 }, { x: 150, y: 106, w: 120 }, { x: 120, y: 110, w: 90 }, { x: 600, y: 100, w: 90 }], 34)
    expect(p[3]!.y).toBe(100)
    for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) {
      expect(Math.abs(p[i]!.y - p[j]!.y) >= 34 || Math.abs(p[i]!.x - p[j]!.x) >= (p[i]!.w + p[j]!.w) / 2).toBe(true)
    }
  })
})
