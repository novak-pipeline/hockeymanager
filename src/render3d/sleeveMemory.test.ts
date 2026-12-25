import { expect, it } from 'vitest'
import { SETTLE, SleeveMemory } from './sleeves'

/** All of a pose's share in the eight numbers: four poses, four shares. */
const share = (a: ArrayLike<number>, pose: number): number => [0, 1, 2, 3].reduce((v, i) => v + (a[i] === pose ? a[4 + i]! : 0), 0)
const all = (a: ArrayLike<number>): number => a[4]! + a[5]! + a[6]! + a[7]!
const ask = (pose: number, much = 1): Float32Array => new Float32Array([pose, (pose + 1) % 9, (pose + 2) % 9, (pose + 3) % 9, much, 0, 0, 0])

it('takes the first shape at once, sets off gently for the next, and gets there', () => {
  const m = new SleeveMemory(9), dt = 1 / 60
  let a = ask(2); m.go(a, 0, dt)
  expect(share(a, 2)).toBeCloseTo(1, 5)
  let was = 0, most = 0
  for (let i = 0; i < 40; i++) {
    a = ask(6); m.go(a, 0, dt)
    const now = share(a, 6)
    expect(now).toBeGreaterThanOrEqual(was - 1e-6)
    expect(all(a)).toBeCloseTo(1, 5)
    most = Math.max(most, now - was)
    if (i === 0) expect(now).toBeLessThan(0.15)
    was = now
  }
  expect(most).toBeLessThan(0.2)
  expect(was).toBeGreaterThan(0.99)
})

it('goes as far in one long picture as in the short ones it stands for, nearly, and nowhere in none', () => {
  const run = (dt: number, n: number): number => { const m = new SleeveMemory(9); m.go(ask(1), 0, 0); let a = ask(1); for (let i = 0; i < n; i++) { a = ask(5); m.go(a, 0, dt) } return share(a, 5) }
  expect(Math.abs(run(0.05, 3) - run(1 / 60, 9))).toBeLessThan(0.15)
  expect(run(0, 5)).toBe(0)
  expect(run(20 * SETTLE, 1)).toBeCloseTo(1, 3)
})

it('forgets at a cut, and keeps how much a strange arm has left of the hung cloth', () => {
  const m = new SleeveMemory(9)
  m.go(ask(1), 0, 1 / 60); m.forget()
  const a = ask(5, 0.3); m.go(a, 0, 1 / 60)
  expect(share(a, 5)).toBeCloseTo(0.3, 5)
  expect(all(a)).toBeCloseTo(0.3, 5)
})

it('one invalid number does not outlive a cut', () => {
  const m = new SleeveMemory(9)
  m.go(ask(1, NaN), 0, 1 / 60); m.forget()
  const a = ask(5); m.go(a, 0, 1 / 60)
  expect(share(a, 5)).toBeCloseTo(1, 5)
})
