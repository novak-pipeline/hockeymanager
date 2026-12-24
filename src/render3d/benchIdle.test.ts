import { describe, expect, it } from 'vitest'
import { benchIdles, easeFace, idleFace, type IdleMan } from './benchIdle'
import { manShare, markFade } from './camera/markFade'

const men: IdleMan[] = Array.from({ length: 13 }, (_, i) => ({ x: -44 + i * 2.7, id: `p${100 + i * 7}`, free: i % 3 !== 0 }))
/** The puck going end to end along the ice, as a man at x sees it. */
const face = (m: IdleMan, t: number) => {
  const px = 80 * Math.sin(t * 0.35)
  return idleFace(m.id, benchIdles(men, t).get(m.id)!, Math.atan2(-(px - m.x), 40), Math.hypot(px - m.x, 40), 0, -1, t)
}

describe('the bench while nothing happens', () => {
  it('most follow the play with their heads up; some talk, drink or look down, and every man does something in a period', () => {
    const n = { play: 0, mate: 0, ice: 0, drink: 0 }
    const did = new Set<string>()
    let all = 0
    let down = 0
    for (let t = 0; t < 1200; t += 1) for (const m of men) {
      const i = benchIdles(men, t).get(m.id)!
      n[i.kind]++
      all++
      if (i.kind !== 'play') did.add(m.id)
      if (i.kind === 'drink') expect(m.free).toBe(true)
      if (face(m, t).pitch > 0.35) down++
    }
    expect(n.play / all).toBeGreaterThan(0.55)
    for (const k of ['mate', 'ice', 'drink'] as const) expect(n[k] / all, k).toBeGreaterThan(0.02)
    expect(down / all).toBeLessThan(0.2)
    expect(did.size).toBe(men.length)
  })

  it('a word takes two: whoever turns to a neighbour has one there turning to him', () => {
    for (let t = 0; t < 600; t += 0.5) {
      const now = benchIdles(men, t)
      men.forEach((m, i) => {
        const k = now.get(m.id)!
        if (k.kind !== 'mate' || k.w < 1) return
        // (one of them starts, the other is with him inside a second)
        const other = men[i + k.toward]!.id
        expect([-1, 0, 1].some((d) => { const him = benchIdles(men, t + d).get(other)!; return him.kind === 'mate' && him.toward === -k.toward })).toBe(true)
      })
    }
  })

  it('no jump in any face, and no two men in step', () => {
    // (a quick turn of the head is about 5 rad/s)
    for (const m of men) for (let t = 0, a = easeFace(null, face(m, 0), 0, 0); t < 200; t += 1 / 30) {
      const b = easeFace(a, face(m, t), 0, 1 / 30)
      expect(Math.abs(b.yaw - a.yaw)).toBeLessThan(5 / 30 + 0.02)
      expect(Math.abs(b.pitch - a.pitch)).toBeLessThan(5 / 30)
      a = b
    }
    const line = (m: IdleMan): string => Array.from({ length: 200 }, (_, t) => benchIdles(men, t).get(m.id)!.kind[0]).join('')
    expect(new Set(men.map(line)).size).toBe(men.length)
  })
})

describe('the yellow rings', () => {
  it('are all there from the wide camera, gone in a close shot, a replay and a shot of one man, and fade in between', () => {
    // (the wide camera: 95 to 130 ft off, 20 to 30 degrees; a man at the near side fills 0.23 of it, measured on film)
    expect(markFade(0.23, false)).toBe(1)
    // (the follow camera beside him, as the review filmed it)
    expect(markFade(0.43, false)).toBe(0)
    for (const [d, fov] of [[95, 26], [110, 24], [130, 20]] as const) expect(markFade(manShare(d, fov), false)).toBe(1)
    expect(markFade(manShare(28, 30), false)).toBe(0)
    expect(markFade(0.1, true)).toBe(0)
    let last = 1
    for (let d = 100; d > 25; d -= 0.5) {
      const f = markFade(manShare(d, 28), false)
      expect(f).toBeLessThanOrEqual(last)
      expect(last - f).toBeLessThan(0.1)
      last = f
    }
    expect(last).toBe(0)
  })
})
