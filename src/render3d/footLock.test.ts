import { describe, expect, it } from 'vitest'
import { Euler, Quaternion, Vector3 } from 'three'
import { followSpring, skateContact } from './footLock'

it('levels a planted runner without straightening the edge or replacing a free foot', () => {
  const clip = new Quaternion().setFromEuler(new Euler(0.65, 0.8, 0.3, 'YXZ'))
  const forward = (q: Quaternion) => new Vector3(0, 0, 1).applyQuaternion(q)
  const planted = clip.clone()
  skateContact(planted, 0, 1)
  expect(forward(planted).y).toBeCloseTo(0)
  expect(forward(planted).z).toBeCloseTo(Math.cos(0.8))
  expect(new Euler().setFromQuaternion(planted, 'YXZ').z).toBeCloseTo(0.3)
  const free = clip.clone()
  skateContact(free, 0, 0)
  expect(free.angleTo(clip)).toBeCloseTo(0)
  skateContact(free, 0.7, 1)
  expect(forward(free).y).toBeLessThan(0)
  expect(forward(free).y).toBeGreaterThan(forward(clip).y)
})

describe('footLock hips spring', () => {
  it('rounds a V-shaped bob (no one-frame velocity flip) and keeps most of a slow move', () => {
    const DT = 1 / 60
    // the owner stride's hips: down 0.4 ft over 0.25 s, then straight back up (a V)
    const v = (t: number) => 3 - 0.4 * (t < 0.25 ? t / 0.25 : Math.max(0, 1 - (t - 0.25) / 0.25))
    const s: [number, number] = [3, 0]
    const out: number[] = []
    for (let i = 0; i < 60; i++) { followSpring(s, v(i * DT), 0.07, DT); out.push(s[0]) }
    let worstIn = 0, worstOut = 0
    for (let i = 2; i < 60; i++) {
      worstIn = Math.max(worstIn, Math.abs(v(i * DT) - 2 * v((i - 1) * DT) + v((i - 2) * DT)))
      worstOut = Math.max(worstOut, Math.abs(out[i]! - 2 * out[i - 1]! + out[i - 2]!))
    }
    expect(worstOut).toBeLessThan(worstIn * 0.5)
    // still dips most of the way
    expect(Math.min(...out)).toBeLessThan(2.8)
  })
})
