import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, Uint16BufferAttribute } from 'three'
import { BONE_NAMES } from './athlete'
import { clothWeights, hemHeight, sweaterVerts } from './jerseyCloth'

/** A sweater strip from hem to shoulder, and a separate pair of pants under it. */
function body(): BufferGeometry {
  const tri = (y0: number, y1: number, z: number): number[] => [-0.3, y0, z, 0.3, y0, z, -0.3, y1, z, 0.3, y0, z, 0.3, y1, z, -0.3, y1, z]
  const pos = [...tri(3.4, 4.2, -0.5), ...tri(4.2, 5.4, -0.5), ...tri(1, 3.8, -0.4)]
  const n = pos.length / 3, g = new BufferGeometry()
  const hips = BONE_NAMES.indexOf('hips')
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0, 0, -1]).flat()), 3))
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(Array.from({ length: n }, () => [hips, 0, 0, 0]).flat()), 4))
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [1, 0, 0, 0]).flat()), 4))
  g.addGroup(0, n, 0)
  return g
}

describe('loose jersey cloth', () => {
  it('knows the sweater from the pants', () => {
    const g = body()
    const s = sweaterVerts(g.getAttribute('position') as BufferAttribute, 0, 18)
    expect([...s.slice(0, 12)].every((x) => x === 1)).toBe(true)
    expect([...s.slice(12)].every((x) => x === 0)).toBe(true)
  })
  it('at rest moves no point, even one already on four bones', () => {
    const g = body(), first = BONE_NAMES.length, own = ['hips', 'spine', 'thigh_L', 'thigh_R'].map((n) => BONE_NAMES.indexOf(n as never)), share = [0.5, 0.2, 0.18, 0.12]
    const I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), P = g.getAttribute('position')
    for (let i = 0; i < 18; i++) {
      if (i % 2) P.setX(i, 0.4)
      for (let c = 0; c < 4; c++) { I.setComponent(i, c, own[c]!); W.setComponent(i, c, share[c]!) }
    }
    const w = clothWeights(g, first)
    // the cloth bones in order: four on the hips, one on the spine, two on the forearms
    const home = [own[0]!, own[0]!, own[0]!, own[0]!, own[1]!]
    let loose = 0
    for (let i = 0; i < 18; i++) {
      const sum = new Map<number, number>()
      for (let c = 0; c < 4; c++) { const b = w.skinIndex.getComponent(i, c), x = w.skinWeight.getComponent(i, c); if (b >= first) loose += x; const k = b >= first ? home[b - first]! : b; sum.set(k, (sum.get(k) ?? 0) + x) }
      own.forEach((b, c) => expect(sum.get(b)).toBeCloseTo(share[c]!, 5))
    }
    expect(loose).toBeGreaterThan(1)
  })
  it('finds the end of a longer hem, and keeps the set height for the bought one', () => {
    const g = body(), P = g.getAttribute('position')
    expect(hemHeight(g, 0, new Uint8Array(18).fill(0))).toBe(3.45)
    P.setY(0, 3.1)
    expect(hemHeight(g, 0, sweaterVerts(P as BufferAttribute, 0, 18))).toBeCloseTo(3.1, 5)
  })
  it('loosens the hem, not the waist or the pants, and every weight still sums to one', () => {
    const g = body(), first = BONE_NAMES.length, w = clothWeights(g, first), P = g.getAttribute('position')
    for (let i = 0; i < 18; i++) {
      let sum = 0, loose = 0
      for (let c = 0; c < 4; c++) { const x = w.skinWeight.getComponent(i, c); sum += x; if (w.skinIndex.getComponent(i, c) >= first) loose += x }
      expect(sum).toBeCloseTo(1, 5)
      if (i >= 12 || P.getY(i) > 4.25) expect(loose).toBe(0)
      else if (P.getY(i) < 3.5) expect(loose).toBeGreaterThan(0.9)
    }
  })
})
