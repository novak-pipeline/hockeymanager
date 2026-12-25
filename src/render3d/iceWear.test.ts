import { describe, expect, it } from 'vitest'
import { IceWear, marksOf, type Mark } from './iceWear'

const skate = (path: Array<[number, number]>, goalie = false, dt = 0.2): Mark[] => {
  const out: Mark[] = []
  let m: ReturnType<typeof marksOf> | null = null
  for (const [x, z] of path) m = marksOf(m, x, z, dt, goalie, 'a', (k) => out.push(k))
  return out
}

describe('skate marks', () => {
  it('a glide leaves two thin cuts under the man and no snow', () => {
    const k = skate(Array.from({ length: 20 }, (_, i) => [i * 4, 0]))
    expect(k.length).toBeGreaterThan(30)
    expect(k.every((m) => m.width < 0.3 && m.snow === 0 && Math.abs(m.z1) < 1.5)).toBe(true)
  })
  it('a hard stop scrapes the ice and leaves snow', () => {
    expect(skate([[0, 0], [5, 0], [10, 0], [10.6, 0]]).some((m) => m.snow > 0.1 && m.width > 1)).toBe(true)
  })
  it('a man who stands still or is put somewhere else leaves nothing', () => {
    expect(skate([[0, 0], [0, 0], [0, 0]])).toHaveLength(0)
    expect(skate([[0, 0], [60, 10]])).toHaveLength(0)
  })
  it('a change of player does not join two paths', () => {
    const out: Mark[] = []
    const m = marksOf(null, 0, 0, 0.2, false, 'a', (k) => out.push(k))
    marksOf(m, 3, 0, 0.2, false, 'b', (k) => out.push(k))
    expect(out).toHaveLength(0)
  })
  it('a goalie marks his crease only when he moves', () => {
    expect(skate([[88, 0], [88.05, 0]], true)).toHaveLength(0)
    expect(skate([[88, 0], [88, 1]], true)).toHaveLength(1)
  })
})

it('gets coarser with the shader text it was built with', () => {
  const w = new IceWear(20, 4), m = (w as unknown as { mat: { vertexShader: string; uniforms: { uFinest: { value: number } } } }).mat, text = m.vertexShader, wide = w.target.width
  w.resize(12)
  expect((w as unknown as { mat: unknown }).mat).toBe(m)
  expect(m.vertexShader).toBe(text)
  expect(new IceWear(12, 4)).toMatchObject({ finest: { value: m.uniforms.uFinest.value } })
  expect(w.target.width / wide).toBeCloseTo(0.6)
})
