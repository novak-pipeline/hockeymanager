import { describe, expect, it } from 'vitest'
import { PadReader, REPEAT_DELAY_MS, REPEAT_MS, heldDir, nextTab, pickSpatial, type Box, type PadFrame } from './padNav'

const box = (left: number, top: number, w = 100, h = 30): Box => ({ left, top, right: left + w, bottom: top + h })

describe('pickSpatial', () => {
  // A sidebar column at x=0 and a two-column body to its right.
  const side = [box(0, 0), box(0, 40), box(0, 80)]
  const body = [box(200, 0), box(320, 0), box(200, 40), box(320, 40)]
  const all = [...side, ...body]

  it('moves down and up a column', () => {
    expect(pickSpatial(side[0]!, all, 'down')).toBe(1)
    expect(pickSpatial(side[1]!, all, 'up')).toBe(0)
  })

  it('moves right into the row beside it, not to a nearer box above or below', () => {
    expect(pickSpatial(side[1]!, all, 'right')).toBe(all.indexOf(body[2]!))
    expect(pickSpatial(body[0]!, all, 'right')).toBe(all.indexOf(body[1]!))
  })

  it('moves left back to the sidebar row', () => {
    expect(pickSpatial(body[2]!, all, 'left')).toBe(1)
  })

  it('prefers a control straight ahead over a closer one off to the side', () => {
    const from = box(0, 0)
    const ahead = box(0, 200)
    const offside = box(300, 40)
    expect(pickSpatial(from, [offside, ahead], 'down')).toBe(1)
  })

  it('returns -1 at an edge', () => {
    expect(pickSpatial(side[0]!, all, 'up')).toBe(-1)
    expect(pickSpatial(side[0]!, all, 'left')).toBe(-1)
    expect(pickSpatial(body[3]!, all, 'right')).toBe(-1)
  })

  it('ignores the box it starts from', () => {
    expect(pickSpatial(side[0]!, [side[0]!], 'down')).toBe(-1)
  })
})

const frame = (pressed: number[] = [], axes: number[] = [0, 0, 0, 0]): PadFrame => {
  const buttons = Array.from({ length: 17 }, (_, i) => pressed.includes(i))
  return { buttons, axes }
}

describe('PadReader', () => {
  it('fires a button once per press', () => {
    const r = new PadReader()
    expect(r.update(frame([0]), 0)).toEqual(['a'])
    expect(r.update(frame([0]), 16)).toEqual([])
    expect(r.update(frame([]), 32)).toEqual([])
    expect(r.update(frame([0]), 48)).toEqual(['a'])
  })

  it('maps the face, shoulder and menu buttons', () => {
    const r = new PadReader()
    expect(r.update(frame([1, 4, 5, 6, 7, 8, 9]), 0)).toEqual(['b', 'lb', 'rb', 'lt', 'rt', 'select', 'start'])
  })

  it('a held D-pad direction fires, waits, then repeats', () => {
    const r = new PadReader()
    expect(r.update(frame([13]), 0)).toEqual(['down'])
    expect(r.update(frame([13]), REPEAT_DELAY_MS - 1)).toEqual([])
    expect(r.update(frame([13]), REPEAT_DELAY_MS)).toEqual(['down'])
    expect(r.update(frame([13]), REPEAT_DELAY_MS + REPEAT_MS - 1)).toEqual([])
    expect(r.update(frame([13]), REPEAT_DELAY_MS + REPEAT_MS)).toEqual(['down'])
    expect(r.update(frame([]), 2000)).toEqual([])
  })

  it('the left stick counts as a direction past its threshold, the bigger axis wins', () => {
    expect(heldDir(frame([], [0.3, 0.2]))).toBeNull()
    expect(heldDir(frame([], [0.9, 0.4]))).toBe('right')
    expect(heldDir(frame([], [-0.2, -0.8]))).toBe('up')
    // the D-pad wins over the stick
    expect(heldDir(frame([14], [0.9, 0]))).toBe('left')
  })

  it('changing direction fires the new one at once', () => {
    const r = new PadReader()
    r.update(frame([12]), 0)
    expect(r.update(frame([15]), 20)).toEqual(['right'])
  })

  it('right stick scroll has a dead zone and grows with tilt', () => {
    expect(PadReader.scrollDelta(frame([], [0, 0, 0.1, 0.15]), 16)).toEqual({ dx: 0, dy: 0 })
    const half = PadReader.scrollDelta(frame([], [0, 0, 0, 0.6]), 16).dy
    const full = PadReader.scrollDelta(frame([], [0, 0, 0, 1]), 16).dy
    expect(half).toBeGreaterThan(0)
    expect(full).toBeGreaterThan(half)
    expect(PadReader.scrollDelta(frame([], [0, 0, -1, 0]), 16).dx).toBeLessThan(0)
  })
})

describe('nextTab', () => {
  it('wraps both ways and handles no active tab', () => {
    expect(nextTab(3, 0, 1)).toBe(1)
    expect(nextTab(3, 2, 1)).toBe(0)
    expect(nextTab(3, 0, -1)).toBe(2)
    expect(nextTab(3, -1, 1)).toBe(0)
    expect(nextTab(0, 0, 1)).toBe(-1)
  })
})

describe('padGlyph', () => {
  it('shows pad buttons for the keyboard legends', async () => {
    const { padGlyph } = await import('./padNav')
    expect(padGlyph('Enter')).toBe('A')
    expect(padGlyph('Esc')).toBe('B')
    expect(padGlyph('↑↓')).toBe('D-pad')
    expect(padGlyph('←↑↓→')).toBe('D-pad')
    expect(padGlyph('F')).toBe('F')
  })
})
