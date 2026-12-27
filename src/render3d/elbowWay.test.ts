import { describe, expect, it } from 'vitest'
import { ELBOW_WAY, elbowTurn } from './elbowWay'

/** As the arm does it: a share of the turn each picture, never more than 6 rad/s, and never into his chest. */
function run(from: number, goal: (t: number) => number, limit: number, secs = 2): number[] {
  const dt = 1 / 60, out = [from]
  for (let t = 0; t < secs; t += dt) {
    const at = out.at(-1)!, step = elbowTurn(at, goal(t), limit) * (1 - Math.exp(-dt / 0.065))
    out.push(Math.max(-limit, Math.min(limit, at + Math.max(-6 * dt, Math.min(6 * dt, step)))))
  }
  return out
}

ELBOW_WAY.on = true
describe('the way round for an elbow', () => {
  it('gets to a place near the far end, though the short way there leads through his chest', () => {
    expect(run(2, () => -1.8, 2).at(-1)).toBeCloseTo(-1.8, 2)
    expect(run(-2, () => 1.8, 2).at(-1)).toBeCloseTo(1.8, 2)
  })
  it('stays at the end he is at when the place is just past it', () => {
    for (const a of run(2, () => 2.3, 2)) expect(a).toBeCloseTo(2, 6)
    for (const a of run(-1.9, () => -2.3, 2)) expect(a).toBeLessThanOrEqual(-1.9)
  })
  it('does not swing to and fro when the place wanders round the middle of his chest', () => {
    for (const a of run(2, (t) => (Math.sin(20 * t) > 0 ? 1 : -1) * (Math.PI - 0.2), 2)) expect(a).toBeCloseTo(2, 6)
  })
  it('goes the short way when nothing is in it', () => {
    expect(elbowTurn(3, -3, Math.PI)).toBeCloseTo(2 * Math.PI - 6, 6)
    expect(elbowTurn(0.5, 0.2, 2)).toBeCloseTo(-0.3, 6)
  })
})
