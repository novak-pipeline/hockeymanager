import { describe, expect, it } from 'vitest'
import { fmtHeight, fmtWeight } from './units'

describe('body units', () => {
  it('prints metric and imperial the way hockey does', () => {
    expect(fmtHeight(185, 'metric')).toBe('185 cm')
    expect(fmtHeight(185, 'imperial')).toBe(`6'1"`)
    expect(fmtHeight(182.9, 'imperial')).toBe(`6'0"`)
    expect(fmtHeight(175, 'imperial')).toBe(`5'9"`)
    expect(fmtWeight(88, 'metric')).toBe('88 kg')
    expect(fmtWeight(88, 'imperial')).toBe('194 lb')
  })
  it('never prints 12 inches', () => {
    for (let cm = 150; cm < 215; cm += 0.1) expect(fmtHeight(cm, 'imperial')).not.toMatch(/'12"/)
  })
})
