import { describe, expect, it } from 'vitest'
import { CELLY_AFTER_GOAL_S } from './choreo'
import { GOAL_SEQ } from './rink3dRenderer'

describe('goal sequence', () => {
  it("the scorer's celebration starts after the broadcast has cut to him", () => {
    expect(CELLY_AFTER_GOAL_S).toBeGreaterThan(GOAL_SEQ.celly)
    // ...and leaves the close-up time to play out before the cut to the bench
    expect(GOAL_SEQ.bench - CELLY_AFTER_GOAL_S).toBeGreaterThan(1.5)
  })
})
