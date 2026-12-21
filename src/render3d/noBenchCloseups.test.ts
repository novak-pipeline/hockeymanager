// The owner, 2026-12-21: "remove that cut to people on bench, anything close up on bench looks bad".
// The bench figures do not hold up at close range, so no camera may frame them up close.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BENCH_CLOSEUPS } from './rink3dRenderer'

describe('no bench close-ups', () => {
  it('the renderer has bench and coach close-ups switched off', () => {
    expect(BENCH_CLOSEUPS).toBe(false)
  })
  it('the director never cuts to the bench or the coach', () => {
    const src = readFileSync(new URL('./camera/director.ts', import.meta.url), 'utf8')
    expect(src).not.toMatch(/cam:\s*'(bench|coach)'\s*,/)
    expect(src).not.toMatch(/bag\(\[[^\]]*'(bench|coach)'/)
  })
})
