import { describe, expect, it } from 'vitest'
import { GOALIE_REACTIONS, GOALIE_REACT_S, goalieReactPose, reactionsFor } from './goalieReact'

describe('the beaten goalie', () => {
  const goals = Array.from({ length: 200 }, (_, i) => ({ t: 40 + i * 131.7, atNet: i % 5 !== 0 }))

  it('never does the same thing twice running, does the same thing for the same goal every time, and uses them all', () => {
    const r = reactionsFor(goals)
    expect(r).toEqual(reactionsFor(goals))
    r.forEach((k, i) => { if (i) expect(k).not.toBe(r[i - 1]) })
    for (const k of GOALIE_REACTIONS) expect(r.filter((q) => q === k).length).toBeGreaterThan(25)
    // all of them come round before any one is seen a third time
    const near = reactionsFor(goals.slice(0, 12).map((g) => ({ ...g, atNet: true })))
    expect(new Set(near.slice(0, 6)).size).toBe(6)
  })

  it('only reaches for the net when he is standing at it', () => {
    reactionsFor(goals).forEach((k, i) => { if (!goals[i]!.atNet) expect(['net', 'board', 'ahead', 'circle']).toContain(k) })
  })

  it('moves slowly: nothing jumps from one picture to the next, and it is all gone at the end', () => {
    const dt = 1 / 30
    for (const k of GOALIE_REACTIONS) {
      for (let s = 0; s < GOALIE_REACT_S.out[1] + 1; s += dt) {
        const a = goalieReactPose(k, s)
        const b = goalieReactPose(k, s + dt)
        // rad a second, on the trunk, the head and the turn
        for (const q of ['spine', 'chest', 'headPitch', 'shake', 'sway'] as const) expect(Math.abs(b[q] - a[q]) / dt).toBeLessThan(1.4)
        for (const q of ['trunkTurn', 'headTurn', 'bodyTurn', 'hand', 'lift', 'tall', 'rest'] as const) expect(Math.abs(b[q] - a[q]) / dt).toBeLessThan(2.2)
      }
      const end = goalieReactPose(k, GOALIE_REACT_S.out[1] + 0.1)
      expect([end.spine, end.chest, end.headPitch, end.trunkTurn, end.headTurn, end.bodyTurn, end.shake, end.hand, end.holds, end.tall, end.rest].every((v) => Math.abs(v) < 1e-9)).toBe(true)
    }
  })

  it('is never held still while the Director may show him: in any second of it something of him moves', () => {
    for (const k of GOALIE_REACTIONS) for (let s = 2.4; s < 10.7; s += 0.25) {
      const p = goalieReactPose(k, s), far = (['spine', 'chest', 'headPitch', 'headTurn', 'trunkTurn', 'sway', 'shake', 'hand', 'lift', 'pat', 'tall', 'rest'] as const)
      let most = 0
      for (let u = 0.1; u <= 1; u += 0.1) { const q = goalieReactPose(k, s + u); most = Math.max(most, far.reduce((n, f) => n + Math.abs(q[f] - p[f]), 0)) }
      expect(most, `${k} ${s}`).toBeGreaterThan(0.1)
    }
  })

  it('is well into it whenever the Director may cut to him', () => {
    for (const k of GOALIE_REACTIONS) for (const s of [4, 6, 8]) {
      const p = goalieReactPose(k, s)
      expect(Math.abs(p.headPitch) + p.hand + p.headTurn + p.bodyTurn + 0.7 * p.tall).toBeGreaterThan(0.6)
    }
  })
})
