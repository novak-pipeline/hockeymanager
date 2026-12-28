import { describe, expect, it } from 'vitest'
import { cutBackdrop } from './backdrop'

const N = 120
/** A dark-haired head and a shirt on a grey backdrop that falls off towards the corners. */
function portrait(o: { shirt?: [number, number, number]; busy?: boolean; hair?: (y: number) => number[] } = {}): { d: Uint8ClampedArray; mask: Uint8ClampedArray } {
  const d = new Uint8ClampedArray(N * N * 4), mask = new Uint8ClampedArray(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, fall = 14 * Math.hypot(x / N - 0.5, y / N - 0.4)
    let c = [66 - fall, 74 - fall, 77 - fall]
    // the studio light glows behind his neck, nowhere near the edges
    const glow = Math.hypot((x - 60) / 45, (y - 92) / 26)
    if (glow < 1) c = c.map((v) => v + 48 * (1 - glow) ** 0.8)
    if (o.busy) c = (x >> 3) % 2 ? [200, 60, 40] : [30, 120, 190]
    const head = Math.hypot((x - 60) / 26, (y - 52) / 34) < 1
    if (head) c = y < 34 ? [20, 16, 14] : [214, 170, 148]
    // grey in his beard, the very colour of the backdrop
    if (Math.hypot(x - 60, y - 74) < 6) c = [62, 70, 73]
    if (o.hair && head && y < 34) c = o.hair(y)
    if (y > 96) { c = o.shirt ?? [12, 20, 60]; mask[i] = 255 }
    d.set([...c, 255] as number[], i)
  }
  return { d, mask }
}
const alpha = (d: Uint8ClampedArray, x: number, y: number): number => d[(y * N + x) * 4 + 3]!

describe('cutBackdrop', () => {
  it('clears the backdrop and keeps the man, a grey patch in his beard included', () => {
    const { d, mask } = portrait()
    const cut = cutBackdrop(d, N, N, mask)
    expect(cut).not.toBeNull()
    for (const [x, y] of [[2, 2], [117, 3], [60, 4], [10, 60], [112, 88], [30, 84], [92, 86]] as const) expect(alpha(d, x, y)).toBeLessThan(20)
    for (const [x, y] of [[60, 25], [60, 52], [60, 74], [60, 110], [4, 110]] as const) expect(alpha(d, x, y)).toBe(255)
    expect(cut!.top).toBeGreaterThan(0.12)
    expect(cut!.top).toBeLessThan(0.2)
  })
  it('keeps a sweater in the backdrop’s own grey', () => {
    const { d, mask } = portrait({ shirt: [60, 68, 71] })
    cutBackdrop(d, N, N, mask)
    for (const x of [1, 30, 60, 118]) expect(alpha(d, x, 112)).toBe(255)
  })
  it('does not walk into hair that is nearly as light, or gets there by grey', () => {
    // brown as light as the backdrop; and grey at the edge of black hair, a step at a time
    for (const hair of [() => [78, 70, 62], (y: number) => { const v = 70 - Math.min(52, (y - 18) * 7); return [v - 6, v + 1, v + 4] }]) {
      const { d, mask } = portrait({ hair })
      expect(cutBackdrop(d, N, N, mask)).not.toBeNull()
      for (const y of [28, 30, 32]) expect(alpha(d, 60, y)).toBe(255)
      expect(alpha(d, 60, 4)).toBeLessThan(20)
    }
  })
  it('leaves a busy photo and a cut-out picture as they are', () => {
    const busy = portrait({ busy: true }).d, was = busy.slice()
    expect(cutBackdrop(busy, N, N)).toBeNull()
    expect(busy).toEqual(was)
    const cutOut = portrait().d
    for (let i = 0; i < N * 6; i++) cutOut[i * 4 + 3] = 0
    const before = cutOut.slice()
    expect(cutBackdrop(cutOut, N, N)).toBeNull()
    expect(cutOut).toEqual(before)
  })
})
