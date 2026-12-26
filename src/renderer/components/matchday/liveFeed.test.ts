import { describe, expect, it } from 'vitest'
import { atFoot } from './LiveFeed'

describe('the feed at the live line', () => {
  it('is live at the foot, and while it has nothing to scroll', () => {
    expect(atFoot({ scrollHeight: 900, clientHeight: 300, scrollTop: 600 })).toBe(true)
    expect(atFoot({ scrollHeight: 900, clientHeight: 300, scrollTop: 590.4 })).toBe(true)
    expect(atFoot({ scrollHeight: 200, clientHeight: 300, scrollTop: 0 })).toBe(true)
  })
  it('holds still once he has scrolled a line or more up', () => {
    expect(atFoot({ scrollHeight: 900, clientHeight: 300, scrollTop: 560 })).toBe(false)
  })
})
