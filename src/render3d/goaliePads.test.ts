import { describe, expect, it } from 'vitest'
import { BONE_NAMES } from './athlete'
import { PAD, stiffPads } from './goaliePads'

const thigh = BONE_NAMES.indexOf('thigh_L'), shin = BONE_NAMES.indexOf('shin_L'), hand = BONE_NAMES.indexOf('hand_L'), KNEE = 1.95

/** One point of his gear: where it is, what it hangs on, and its spot on the sheet; back come its new place and what hangs on each bone. */
function one(at: [number, number, number], on: Array<[number, number]>, u = 0.7): { at: number[]; on: (b: number) => number } {
  const p = new Float32Array(at), w = new Float32Array(4), b = new Uint16Array(4)
  on.forEach(([bone, share], k) => { b[k] = bone; w[k] = share })
  stiffPads(p, w, b, 0, 1, KNEE, [u, 0])
  return { at: [...p], on: (bone) => [0, 1, 2, 3].reduce((s, k) => s + (b[k] === bone ? w[k]! : 0), 0) }
}

describe('stiff leg pads', () => {
  it('hangs the top of the pad on the shin, and keeps the shares whole', () => {
    for (const q of [one([0.4, 2.9, 0.5], [[thigh, 1]]), one([0.4, 2.0, 0.5], [[thigh, 0.7], [shin, 0.3]])]) {
      expect(q.on(shin)).toBeGreaterThan(0.9)
      expect(q.on(shin) + q.on(thigh)).toBeCloseTo(1, 5)
    }
  })
  it('shortens it above the knee only', () => {
    expect(one([0.4, KNEE + PAD.was, 0.5], [[thigh, 1]]).at[1]).toBeCloseTo(KNEE + PAD.rise, 5)
    expect(one([0.4, 1.2, 0.5], [[shin, 1]]).at).toEqual([...new Float32Array([0.4, 1.2, 0.5])])
  })
  it('folds the flaps behind the knee onto the slab, and brings the thigh strap down to the others', () => {
    expect(one([0.1, 2.2, -0.4], [[thigh, 1]]).at[2]).toBeCloseTo(PAD.wing[2]!, 5)
    expect(one([0.1, 2.1, -0.4], [[thigh, 1]], 0.95).at[1]).toBeCloseTo(2.1 + PAD.strap, 5)
  })
  it('leaves everything that is not on his legs alone', () => {
    const q = one([0.6, 2.4, -0.4], [[hand, 1]])
    expect(q.at).toEqual([...new Float32Array([0.6, 2.4, -0.4])])
    expect(q.on(hand)).toBe(1)
  })
})
