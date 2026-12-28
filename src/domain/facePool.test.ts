/** The face pool's rules: which stage a man shows, who may get which face, and what a broken index does. */
import { describe, expect, it } from 'vitest'
import { FACE_STAGES, faceBase, faceMirrored, faceStage, FreeFaces, isPoolFace, nextShare, readFacePool, type PoolFace } from './facePool'

const face = (n: number, tone: number, more: Partial<PoolFace> = {}): PoolFace => ({ id: `dhm-${String(n).padStart(4, '0')}`, tone, stages: [...FACE_STAGES], ...more })

describe('age stages', () => {
  it('moves on two years early and never runs out at either end', () => {
    const at = (age: number): number | undefined => faceStage(FACE_STAGES, age)
    expect([16, 20, 25, 26, 33, 34, 52, 53, 80].map(at)).toEqual([20, 20, 20, 28, 28, 36, 36, 55, 55])
    expect(faceStage([], 30)).toBeUndefined()
    expect(faceStage([36], 20)).toBe(36)
  })
})

describe('the index', () => {
  it('keeps good entries in id order and drops the rest', () => {
    expect(readFacePool({ faces: { 'dhm-0002': { tone: 3, hair: 'red', stages: [36, 20] }, 'dhm-0001': { tone: 0, stages: [20] }, 'dhm-0003': { tone: 9, stages: [20] }, 'dhm-0004': { tone: 1, stages: [] }, '../x': { tone: 1, stages: [20] } } }))
      .toEqual([{ id: 'dhm-0001', tone: 0, stages: [20] }, { id: 'dhm-0002', tone: 3, hair: 'red', stages: [20, 36] }])
    for (const bad of [null, 1, 'x', {}, { faces: [] }]) expect(readFacePool(bad)).toEqual([])
    expect(isPoolFace('nhl-8478402')).toBe(false)
  })
})

describe('sharing', () => {
  it('writes each man who shares a face in his own way, every other one mirrored, and leaves a photo from a mod alone', () => {
    expect(['dhm-0012', 'dhm-0012a', 'dhm-0012b', 'dhm-0012c'].map(faceMirrored)).toEqual([false, true, false, true])
    expect(['dhm-0012', 'dhm-0012b', 'nhl-77a'].map(faceBase)).toEqual(['dhm-0012', 'dhm-0012', 'nhl-77a'])
    expect(nextShare('dhm-0012', new Set(['dhm-0012', 'dhm-0012a']))).toBe('dhm-0012b')
    expect(readFacePool({ faces: { 'dhm-0002a': { tone: 3, stages: [20] } } })).toEqual([])
  })
})

describe('picking', () => {
  it('gives the same man the same face, never one face twice, and his own tone', () => {
    const pool = [1, 2, 3, 4, 5, 6].map((n) => face(n, n % 2))
    const round = (): string[] => {
      const free = new FreeFaces(pool, new Set(['dhm-0002']))
      return ['a', 'b', 'c'].map((key) => free.pick({ key, tone: 1, toneFixed: true, age: 25 })?.id ?? '-')
    }
    expect(round()).toEqual(round())
    expect(new Set(round()).size).toBe(3)
    expect(round().every((id) => ['dhm-0001', 'dhm-0003', 'dhm-0005'].includes(id))).toBe(true)
  })

  it('takes a neighbouring tone only when his own is not on record, and never from the other half', () => {
    const free = (): FreeFaces => new FreeFaces([face(1, 3)], new Set())
    expect(free().pick({ key: 'x', tone: 2, age: 25 })?.id).toBe('dhm-0001')
    expect(free().pick({ key: 'x', tone: 2, toneFixed: true, age: 25 })).toBeUndefined()
    expect(free().pick({ key: 'x', tone: 4, age: 25 })).toBeUndefined()
  })

  it('does not put a face without an old stage on an old man', () => {
    const free = new FreeFaces([face(1, 1, { stages: [20, 28] })], new Set())
    expect(free.pick({ key: 'x', tone: 1, age: 60 })).toBeUndefined()
    expect(free.pick({ key: 'x', tone: 1, age: 22 })?.id).toBe('dhm-0001')
  })

  it('leans to fair hair for the northern countries', () => {
    let fair = 0
    for (let i = 0; i < 200; i++) {
      const free = new FreeFaces([1, 2, 3, 4, 5, 6, 7, 8].map((n) => face(n, 1, { hair: n === 1 ? 'fair' : 'dark' })), new Set())
      if (free.pick({ key: `p${i}`, tone: 1, age: 22, nation: 'Finland' })?.hair === 'fair') fair++
    }
    expect(fair).toBeGreaterThan(100)
    expect(fair).toBeLessThan(160)
  })
})
