import { expect, it } from 'vitest'
import { fistsOn, forearmsOn } from './fightGear'
import { handSkin } from './handSkin'
import { handShape } from './officialHands'

const bones = ['Hand', 'LowerArm', 'LowerArm_twist_01', 'MiddleProximal', 'IndexProximal', 'LittleProximal'], spot = [[2.3, 5, 0], [1.55, 5, 0], [1.9, 5, 0], [2.7, 5, 0], [2.7, 5, 0.1], [2.7, 5, -0.1]]
const f = { names: ['Left', 'Right'].flatMap((s) => bones.map((b) => s + b)), joints: [1, -1].flatMap((s) => spot.map(([x, y, z]) => [s * x!, y!, z!] as [number, number, number])) }

it('fist and forearm carry their place in the hand\'s own space, the same on both sides, and it runs on from one to the other', () => {
  for (const g of [fistsOn(f), forearmsOn(f)!]) {
    const P = g.getAttribute('position'), H = g.getAttribute('hand'), half = P.count / 2
    expect(H.count).toBe(P.count)
    // out along the arm is down the hand's own -y, at the fist's size, thumb side to thumb side
    for (const k of [0, 7, half - 1, half, half + 7]) {
      expect(2.3 + 0.13 - H.getY(k) * 1.12).toBeCloseTo(Math.abs(P.getX(k)), 4)
      expect(H.getX(k) * 1.12).toBeCloseTo(P.getZ(k), 4)
    }
  }
})

it('the clefts between the fingers of a fist are darker and redder than its knuckles; an open hand keeps its paint', () => {
  const dark = (g: ReturnType<typeof handShape>): number => { const C = g.getAttribute('color'); let n = 0; for (let i = 0; i < C.count; i++) if (C.getY(i) < 0.6 && C.getX(i) > C.getY(i)) n++; return n / C.count }
  expect(dark(handShape('fist'))).toBeGreaterThan(0.02)
  expect(dark(handShape('fist'))).toBeLessThan(0.4)
  expect(dark(handShape('open'))).toBe(0)
})

it('finds every place it writes into the shader', () => {
  const at = ['common', 'begin_vertex', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'].map((n) => `#include <${n}>`).join('\n')
  const s = { uniforms: {}, vertexShader: at, fragmentShader: at } as unknown as Parameters<ReturnType<typeof handSkin>['onBeforeCompile']>[0]
  handSkin().onBeforeCompile(s, undefined as never)
  expect(s.vertexShader).toContain('vHand = hand;')
  for (const w of ['float skNoise', 'float skinNail', 'roughnessFactor = mix', 'normal = normalize']) expect(s.fragmentShader).toContain(w)
})
