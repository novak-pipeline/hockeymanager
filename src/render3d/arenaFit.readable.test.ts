import { describe, expect, it } from 'vitest'
import { readable } from './arenaFit'

describe('the second colour on a club cloth', () => {
  it('stays when it can be read, and gives way to dark or light when it cannot', () => {
    expect(readable('#0a1f5c', '#f2b01e')).toBe('#f2b01e')
    expect(readable('#e0a010', '#e0a010')).toBe('#14181f')
    expect(readable('#101820', '#1a2a3a')).toBe('#f4f4f2')
  })
})
