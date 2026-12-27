import { describe, expect, it, vi } from 'vitest'
import { takeTurn } from './idlePace'

describe('taking turns with the game', () => {
  const now = (go: () => void): void => go()
  it('waits while the game is busy and goes on when it is quiet', async () => {
    vi.useFakeTimers()
    let quiet = false, done = false
    void takeTurn({ hurry: () => false, quiet: () => quiet }, now).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(5000)
    expect(done).toBe(false)
    quiet = true
    await vi.advanceTimersByTimeAsync(150)
    expect(done).toBe(true)
    vi.useRealTimers()
  })
  it('does not wait once the GM has opened the door, busy or not', async () => {
    vi.useFakeTimers()
    let hurry = false, done = false
    void takeTurn({ hurry: () => hurry, quiet: () => false }, now).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(300)
    expect(done).toBe(false)
    hurry = true
    await vi.advanceTimersByTimeAsync(150)
    expect(done).toBe(true)
    vi.useRealTimers()
  })
})
